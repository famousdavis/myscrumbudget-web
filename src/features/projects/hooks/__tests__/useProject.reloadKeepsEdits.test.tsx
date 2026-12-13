// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * v0.49.2 — a reload of the open project from the account must not lose an
 * edit that has not landed yet.
 *
 * At v0.49.1 any non-pending snapshot of the projects QUERY made the open
 * project page re-read the project and replace it at once. If the person's
 * last edit was still in the 500 ms save debounce, or its save had started but
 * not settled, the re-read answered with the pre-edit copy. The screen
 * reverted; the queued save landed anyway and raised no event; and the
 * person's NEXT edit was built on the reverted copy and wrote the old value
 * back. The first edit was gone from the account.
 *
 * REAL here: `useCloudSync` (its projects listener decides whether to emit),
 * `cloudSyncBus`, `useProject`, `useDebouncedSave`. MOCKED: the Firestore SDK's
 * `onSnapshot` (the test delivers the snapshots), and the repository, which is
 * an in-memory "account" with two holds:
 *   - `saveHold`: `saveProject` waits on it before writing. That is the window
 *     in which the real `saveProject` awaits its settings read and then the
 *     server's acknowledgement (the in-flight window);
 *   - `readHold`: `getProject` captures the account when the read is SENT and
 *     answers only when the hold is released, as a slow server would.
 *
 * Both triggers reach this hook the same way, as one non-pending projects
 * snapshot: (M) a membership change on the server (the claim's effect, a share,
 * a removal) and (C) a collaborator's write to ANOTHER project. The tests change
 * the account the way each trigger does, so the account side is real to the
 * trigger, but the hook cannot tell them apart. The emulator probe kept with
 * the PR as evidence ran both through the real SDK and the deployed rules.
 *
 * The screen checks inside the loss cases are `expect.soft`, so at v0.49.1 the
 * failure also reports the account-level loss the person suffers.
 *
 * Labels: [FAILS-TODAY] fails at v0.49.1 on a real assertion; [REGRESSION]
 * passes at v0.49.1 and must keep passing (the controls); [FALSIFY-AFTER]
 * pins a rule that has no v0.49.1 counterpart.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Project } from '@/types/domain';

const h = vi.hoisted(() => {
  type SnapHandler = (snap: unknown) => void;
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const state = {
    subs: [] as { onNext: SnapHandler }[],
    account: {} as Record<string, unknown>,
    saveHold: null as Promise<void> | null,
    readHold: null as Promise<void> | null,
    reads: 0,
    saves: 0,
    saveError: null as Error | null,
  };
  const repo = {
    async getProject(id: string) {
      state.reads += 1;
      const answer = state.account[id] ? clone(state.account[id]) : null;
      if (state.readHold) await state.readHold;
      return answer;
    },
    async saveProject(p: { id: string }) {
      if (state.saveHold) await state.saveHold;
      if (state.saveError) throw state.saveError;
      state.account[p.id] = clone(p);
      state.saves += 1;
    },
  };
  const repoValue = { repository: repo, mode: 'cloud' as const, isCloud: true, switchMode: () => {} };
  const user = { uid: 'u1' };
  return { state, repo, repoValue, user, clone };
});

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    onSnapshot: (_t: unknown, onNext: (s: unknown) => void) => {
      h.state.subs.push({ onNext });
      return () => {};
    },
    collection: (_db: unknown, name: string) => ({ __collection: name }),
    doc: (_db: unknown, col: string, id: string) => ({ __doc: `${col}/${id}` }),
    query: (target: unknown) => target,
    where: (field: string, op: string, val: unknown) => ({ field, op, val }),
  };
});
// Without a truthy `db` useCloudSync returns before it subscribes.
vi.mock('@/lib/firebase/config', () => ({ db: {} as unknown }));
// ONE user identity across renders, as AuthProvider's React state holds it:
// useCloudSync's effect depends on `user`, and a fresh object per render
// re-subscribes the listeners on every render.
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => h.repoValue }));
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));

import { useCloudSync } from '@/hooks/useCloudSync';
import { useProject } from '../useProject';

function projectDoc(id: string, name: string): Project {
  return {
    id,
    name,
    startDate: '2027-01-04',
    endDate: '2027-06-30',
    reforecasts: [],
    activeReforecastId: null,
  } as unknown as Project;
}
const A = () => h.state.account.A as Project;

const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

/** A non-pending projects-query snapshot: what both triggers deliver. */
async function deliverProjectsSnapshot() {
  await act(async () => {
    h.state.subs[0].onNext({ metadata: { hasPendingWrites: false } });
  });
}
type Trigger = 'membership' | 'collaborator';
async function fire(trigger: Trigger) {
  if (trigger === 'membership') {
    // The claim's server write: u1 is added to project S. A is untouched.
    h.state.account.S = { ...(h.state.account.S as object), members: { u2: 'owner', u1: 'editor' } };
  } else {
    // A collaborator renames project B (another project u1 can see).
    h.state.account.B = { ...(h.state.account.B as object), name: 'Beta renamed by u2' };
  }
  await deliverProjectsSnapshot();
}

async function mount() {
  const hook = renderHook(() => {
    useCloudSync();
    return useProject('A');
  });
  await tick(0);
  await tick(0);
  expect(hook.result.current.loading).toBe(false);
  expect(hook.result.current.project?.endDate).toBe('2027-06-30');
  expect(h.state.subs.length).toBeGreaterThan(0);
  return hook;
}
type Hook = Awaited<ReturnType<typeof mount>>;
const edit1 = (hk: Hook) => act(() => { hk.result.current.updateProject((p) => ({ ...p, endDate: '2027-09-30' })); });
const edit2 = (hk: Hook) => act(() => { hk.result.current.updateProject((p) => ({ ...p, name: 'Alpha renamed' })); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  h.state.subs = [];
  h.state.saveHold = null;
  h.state.readHold = null;
  h.state.reads = 0;
  h.state.saves = 0;
  h.state.saveError = null;
  h.state.account = {
    A: projectDoc('A', 'Alpha'),
    B: projectDoc('B', 'Beta (shared with u1)'),
    S: projectDoc('S', 'Shared plan'),
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useProject — a reload from the account keeps an unsent edit (v0.49.2)', () => {
  for (const trigger of ['membership', 'collaborator'] as Trigger[]) {
    for (const delay of [50, 250, 450]) {
      it(`[FAILS-TODAY] ${trigger} trigger ${delay} ms after the edit: kept on screen, then in the account through the next edit`, async () => {
        const hk = await mount();
        await edit1(hk);
        await tick(delay);
        await fire(trigger);
        await tick(150);
        expect.soft(hk.result.current.project?.endDate, 'screen after the trigger').toBe('2027-09-30');
        await tick(1500);
        expect(A().endDate, 'account after the save').toBe('2027-09-30');
        expect.soft(hk.result.current.project?.endDate, 'screen after the save').toBe('2027-09-30');
        await edit2(hk);
        await tick(1500);
        expect(A().endDate, 'the first edit survives the second').toBe('2027-09-30');
        expect(A().name).toBe('Alpha renamed');
      });
    }
  }

  it('[FAILS-TODAY] in flight: the save has started but not settled (the settings read, then the acknowledgement)', async () => {
    let release!: () => void;
    h.state.saveHold = new Promise<void>((r) => { release = r; });
    const hk = await mount();
    await edit1(hk);
    await tick(520); // the debounce fired; saveProject is waiting
    expect(A().endDate, 'precondition: not written yet').toBe('2027-06-30');
    await fire('membership');
    await tick(150);
    expect.soft(hk.result.current.project?.endDate, 'screen while the save is in flight').toBe('2027-09-30');
    h.state.saveHold = null;
    await act(async () => { release(); });
    await tick(50);
    expect(A().endDate).toBe('2027-09-30');
    expect.soft(hk.result.current.project?.endDate, 'screen after the deferred reload').toBe('2027-09-30');
    await edit2(hk);
    await tick(1500);
    expect(A().endDate, 'the first edit survives the second').toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[FAILS-TODAY] an edit made while a reload\'s read is out: the stale answer is not applied', async () => {
    const hk = await mount();
    let release!: () => void;
    h.state.readHold = new Promise<void>((r) => { release = r; });
    await fire('collaborator'); // nothing unsent: the read goes out at once
    await edit1(hk); // ...and the person edits before it answers
    h.state.readHold = null;
    await act(async () => { release(); });
    await tick(0);
    expect.soft(hk.result.current.project?.endDate, 'screen after the stale answer').toBe('2027-09-30');
    await tick(1500);
    await edit2(hk);
    await tick(1500);
    expect(A().endDate, 'the first edit survives the second').toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[FAILS-TODAY] an Undo that lands while a reload\'s read is out stays undone', async () => {
    // Undo flushes at once, so its save can settle BEFORE the read answers:
    // nothing is unsent when the stale answer arrives. Only the edit
    // generation tells it apart.
    const hk = await mount();
    await edit1(hk);
    await tick(1500); // edit 1 lands
    expect(A().endDate).toBe('2027-09-30');
    let release!: () => void;
    h.state.readHold = new Promise<void>((r) => { release = r; });
    await fire('membership'); // read sent: it will answer 2027-09-30
    await act(async () => { hk.result.current.undo(); }); // back to 2027-06-30, saved at once
    await tick(0);
    expect(A().endDate, 'precondition: the undo landed before the read answered').toBe('2027-06-30');
    h.state.readHold = null;
    await act(async () => { release(); });
    await tick(0);
    expect(hk.result.current.project?.endDate, 'screen after the stale answer').toBe('2027-06-30');
    await tick(50);
    expect(hk.result.current.project?.endDate, 'screen after the re-read').toBe('2027-06-30');
    await edit2(hk);
    await tick(1500);
    expect(A().endDate, 'the undo survives the next edit').toBe('2027-06-30');
  });

  it('[REGRESSION] control: no trigger, both edits kept', async () => {
    const hk = await mount();
    await edit1(hk);
    await tick(1500);
    await edit2(hk);
    await tick(1500);
    expect(A().endDate).toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[REGRESSION] boundary: a trigger after the save landed re-reads at once and keeps both edits', async () => {
    const hk = await mount();
    await edit1(hk);
    await tick(750);
    expect(A().endDate).toBe('2027-09-30');
    const before = h.state.reads;
    await fire('membership');
    await tick(0);
    expect(h.state.reads, 'nothing unsent, so the reload is not deferred').toBe(before + 1);
    expect(hk.result.current.project?.endDate).toBe('2027-09-30');
    await edit2(hk);
    await tick(1500);
    expect(A().endDate).toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[REGRESSION] heal: a second trigger after the save landed keeps both edits', async () => {
    const hk = await mount();
    await edit1(hk);
    await tick(50);
    await fire('membership');
    await tick(950);
    await fire('collaborator');
    await tick(550);
    await edit2(hk);
    await tick(1500);
    expect(A().endDate).toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[REGRESSION] a collaborator\'s change to THIS project, with nothing unsent, reaches the screen at once', async () => {
    const hk = await mount();
    h.state.account.A = { ...A(), name: 'Alpha (renamed by u2)' };
    await deliverProjectsSnapshot();
    await tick(0);
    expect(hk.result.current.project?.name).toBe('Alpha (renamed by u2)');
  });

  it('[FAILS-TODAY] a collaborator\'s change to THIS project while an edit is unsent: the screen ends equal to the account', async () => {
    // A save writes the whole project (all content fields), so the later save
    // wins the document: last write wins, as before v0.49.2. What changes is
    // that the screen no longer shows a copy the account does not hold.
    const hk = await mount();
    await edit1(hk);
    await tick(50);
    h.state.account.A = { ...A(), name: 'Alpha (renamed by u2)' };
    await deliverProjectsSnapshot();
    await tick(150);
    expect(hk.result.current.project?.endDate, 'the unsent edit stays on screen').toBe('2027-09-30');
    await tick(1500);
    expect(A().endDate).toBe('2027-09-30');
    expect(A().name, 'last write wins: this save carried "Alpha"').toBe('Alpha');
    expect(hk.result.current.project, 'screen equals the account').toEqual(A());
  });

  it('[REGRESSION] a collaborator\'s change to THIS project after the save landed reaches the screen', async () => {
    const hk = await mount();
    await edit1(hk);
    await tick(750);
    h.state.account.A = { ...A(), name: 'Alpha (renamed by u2)' };
    await deliverProjectsSnapshot();
    await tick(0);
    expect(hk.result.current.project?.name).toBe('Alpha (renamed by u2)');
    expect(hk.result.current.project?.endDate).toBe('2027-09-30');
  });

  it('[FALSIFY-AFTER] several triggers while an edit is unsent make no read until it settles, then one', async () => {
    const hk = await mount();
    const before = h.state.reads;
    await edit1(hk);
    await tick(50);
    await fire('membership');
    await tick(50);
    await fire('collaborator');
    await tick(100);
    expect(h.state.reads, 'no read while the edit is in the debounce').toBe(before);
    await tick(400);
    expect(h.state.reads, 'one read after the save settled').toBe(before + 1);
    expect(hk.result.current.project?.endDate).toBe('2027-09-30');
  });

  it('[FALSIFY-AFTER] a refused save still settles: the deferred reload then shows the account', async () => {
    h.state.saveError = Object.assign(new Error('denied'), { code: 'permission-denied' });
    const hk = await mount();
    await edit1(hk);
    await tick(50);
    await fire('membership');
    await tick(150);
    expect(hk.result.current.project?.endDate, 'kept while the save is pending').toBe('2027-09-30');
    await tick(500);
    expect(A().endDate, 'refused: the account never got it').toBe('2027-06-30');
    expect(hk.result.current.project?.endDate, 'after it settles the screen shows the account').toBe('2027-06-30');
  });
});
