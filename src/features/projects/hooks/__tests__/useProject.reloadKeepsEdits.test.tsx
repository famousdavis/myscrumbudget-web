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
 * Fix round 1 (the review's M-01): when someone ELSE changes this project while
 * an edit is unsent, the hook does exactly what v0.49.1 did. The tests for that
 * (R1e, R2) assert v0.49.1's outcome for BOTH parties, and pass at v0.49.1.
 *
 * Labels: [FAILS-TODAY] fails at v0.49.1 on a real assertion; [REGRESSION]
 * passes at v0.49.1 and must keep passing (the controls); [FALSIFY-AFTER]
 * pins a rule that has no v0.49.1 counterpart.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, screen, fireEvent, act } from '@testing-library/react';
import type { Project } from '@/types/domain';

const h = vi.hoisted(() => {
  type SnapHandler = (snap: unknown) => void;
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  // Firestore answers with map keys in its own order: reverse every object's.
  const reorder = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(reorder);
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reorder(x)]));
  };
  const state = {
    subs: [] as { onNext: SnapHandler }[],
    account: {} as Record<string, unknown>,
    saveHold: null as Promise<void> | null,
    readHold: null as Promise<void> | null,
    readError: null as Error | null,
    reorderKeys: false,
    reads: 0,
    saves: 0,
    saveError: null as Error | null,
    // Fix round 2: `ackHold` makes `saveProject` write the account FIRST and
    // then wait (setDoc handed to the SDK, its acknowledgement not back yet);
    // `readDelayMs` makes every read answer that much later.
    ackHold: null as Promise<void> | null,
    readDelayMs: 0,
  };
  const repo = {
    async getProject(id: string) {
      state.reads += 1;
      const copy = state.account[id] ? clone(state.account[id]) : null;
      const answer = state.reorderKeys ? reorder(copy) : copy;
      if (state.readHold) await state.readHold;
      if (state.readDelayMs) await new Promise((r) => setTimeout(r, state.readDelayMs));
      if (state.readError) throw state.readError;
      return answer;
    },
    async saveProject(p: { id: string }) {
      const ack = state.ackHold;
      if (state.saveHold) await state.saveHold;
      if (state.saveError) throw state.saveError;
      state.account[p.id] = clone(p);
      state.saves += 1;
      if (ack) await ack;
    },
  };
  const repoValue = { repository: repo, isCloud: true };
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
// v0.50.0 (G37): useCloudSync is keyed by the session. ONE session object across renders, signed in as `h.user`.
vi.mock('@/features/account/lib/sessionRuntime', () => {
  const session = {
    status: 'signedIn', user: { uid: h.user.uid, displayName: null, email: null },
    generation: 0, restoreTimedOut: false, ending: null, nullDuringEnding: false,
  };
  return { useSession: () => session, useListenerKey: () => 0, isCurrentSessionUid: () => true };
});
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

import { addToastGlobal } from '@/components/Toast';
import { useCloudSync } from '@/hooks/useCloudSync';
import { useProject } from '../useProject';
import { ProjectSummary } from '@/features/projects/components/ProjectSummary';
import type { Reforecast } from '@/types/domain';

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
  h.state.readError = null;
  h.state.reorderKeys = false;
  h.state.reads = 0;
  vi.mocked(addToastGlobal).mockClear();
  h.state.saves = 0;
  h.state.saveError = null;
  h.state.ackHold = null;
  h.state.readDelayMs = 0;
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

  it('[FALSIFY-AFTER] an emission while an edit is unsent reads the account at once (no deferral)', async () => {
    const hk = await mount();
    const before = h.state.reads;
    await edit1(hk);
    await tick(50);
    await fire('membership');
    await tick(0);
    expect(h.state.reads, 'one read, sent at once').toBe(before + 1);
    expect(hk.result.current.project?.endDate).toBe('2027-09-30');
  });

  it('[FAILS-TODAY] an unrelated trigger leaves the open project untouched (the same object), so an open field\'s draft is never replaced', async () => {
    const hk = await mount();
    await edit1(hk);
    const before = hk.result.current.project;
    await tick(50);
    await fire('collaborator');
    await tick(0);
    expect(hk.result.current.project).toBe(before);
  });

  it('[FAILS-TODAY] after a save has landed, a second unsent edit survives an unrelated trigger', async () => {
    // The hook's copy of the account moves when a save lands; without that
    // the account (edit 1 in it) looks like someone else's change.
    const hk = await mount();
    await edit1(hk);
    await tick(750);
    expect(A().endDate).toBe('2027-09-30');
    await edit2(hk);
    await tick(50);
    await fire('collaborator');
    await tick(0);
    expect.soft(hk.result.current.project?.name, 'screen after the trigger').toBe('Alpha renamed');
    await act(() => { hk.result.current.updateProject((p) => ({ ...p, startDate: '2027-02-01' })); });
    await tick(1500);
    expect(A().endDate).toBe('2027-09-30');
    expect(A().name, 'the second edit survives the third').toBe('Alpha renamed');
    expect(A().startDate).toBe('2027-02-01');
  });

  it('[FAILS-TODAY] an answer whose keys come back in another order is not mistaken for someone else\'s change', async () => {
    // A reforecast, so the content has a nested map whose keys can come back
    // reordered (the top level is compared field by field).
    h.state.account.A = { ...A(), reforecasts: [{ id: 'rf1', name: 'Baseline', notes: '', actualCost: 0 }], activeReforecastId: 'rf1' };
    const hk = await mount();
    h.state.reorderKeys = true;
    await edit1(hk);
    await tick(50);
    await fire('membership');
    await tick(0);
    expect.soft(hk.result.current.project?.endDate, 'screen after the trigger').toBe('2027-09-30');
    await tick(1500);
    await edit2(hk);
    await tick(1500);
    expect(A().endDate, 'the first edit survives the second').toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[FAILS-TODAY] a save that lands while a read is out: the older answer is not applied', async () => {
    const hk = await mount();
    await edit1(hk);
    await tick(50);
    let release!: () => void;
    h.state.readHold = new Promise<void>((r) => { release = r; });
    await fire('membership'); // the read answers with the pre-edit copy...
    await tick(750); // ...and the edit's save lands before it does
    expect(A().endDate).toBe('2027-09-30');
    h.state.readHold = null;
    await act(async () => { release(); });
    await tick(0);
    expect.soft(hk.result.current.project?.endDate, 'screen after the older answer').toBe('2027-09-30');
    await edit2(hk);
    await tick(1500);
    expect(A().endDate, 'the first edit survives the second').toBe('2027-09-30');
    expect(A().name).toBe('Alpha renamed');
  });

  it('[FALSIFY-AFTER] nothing runs after the page unmounts: a refused read raises no toast', async () => {
    const hk = await mount();
    let release!: () => void;
    h.state.readHold = new Promise<void>((r) => { release = r; });
    await fire('collaborator');
    hk.unmount();
    h.state.readError = Object.assign(new Error('gone'), { code: 'not-found' });
    h.state.readHold = null;
    await act(async () => { release(); });
    await tick(0);
    expect(addToastGlobal).not.toHaveBeenCalled();
  });

  it('[FALSIFY-AFTER] nothing runs after the page unmounts: an overtaken read is not sent again', async () => {
    const hk = await mount();
    let release!: () => void;
    h.state.readHold = new Promise<void>((r) => { release = r; });
    await fire('collaborator'); // read out
    await edit1(hk);
    await tick(750); // the save lands while the read is out
    expect(A().endDate).toBe('2027-09-30');
    hk.unmount();
    const before = h.state.reads;
    h.state.readHold = null;
    await act(async () => { release(); });
    await tick(0);
    expect(h.state.reads, 'no read after unmount').toBe(before);
  });
});

/**
 * Someone ELSE changes this project while the person has an edit unsent. The
 * hook does what v0.49.1 did, so these assert v0.49.1's outcome for both
 * parties, and pass at v0.49.1 (`225e622`). At the first build of this PR
 * (`339c3b1`, a deferral) the collaborator's change was the one lost.
 */
describe('useProject — someone else changes THIS project while an edit is unsent: as v0.49.1', () => {
  it('[REGRESSION] R2: edit, a collaborator renames this project, a second edit to another field', async () => {
    const hk = await mount();
    await edit1(hk); // endDate 2027-09-30
    await tick(50);
    h.state.account.A = { ...A(), name: 'Alpha (renamed by u2)' };
    await deliverProjectsSnapshot();
    await tick(0);
    expect(hk.result.current.project?.name, 'the screen shows the collaborator\'s change').toBe('Alpha (renamed by u2)');
    await tick(1500);
    await act(() => { hk.result.current.updateProject((p) => ({ ...p, startDate: '2027-02-01' })); });
    await tick(1500);
    expect(A().name, 'collaborator: the rename is kept').toBe('Alpha (renamed by u2)');
    expect(A().startDate, 'person: the second edit is kept').toBe('2027-02-01');
    expect(A().endDate, 'person: the first edit is lost, as at v0.49.1').toBe('2027-06-30');
  });

  it('[REGRESSION] R1e: the person types Notes every 200 ms while a collaborator moves the end date; both kept', async () => {
    h.state.account.A = {
      ...A(),
      reforecasts: [{ id: 'rf1', name: 'Baseline', notes: '' }],
      activeReforecastId: 'rf1',
    };
    const hk = await mount();
    const text = 'Waiting on the vendor quote';
    const type = (n: number) => act(() => {
      hk.result.current.updateProject((p) => ({
        ...p,
        reforecasts: p.reforecasts.map((rf) => (rf.id === 'rf1' ? { ...rf, notes: text.slice(0, n) } : rf)),
      }));
    });
    for (let n = 1; n <= 12; n += 1) {
      await type(n);
      if (n === 3) {
        h.state.account.A = { ...A(), endDate: '2027-12-31' };
        await deliverProjectsSnapshot();
      }
      await tick(200);
    }
    await tick(1500);
    expect(A().endDate, 'collaborator: the new end date is kept').toBe('2027-12-31');
    expect(A().reforecasts[0].notes, 'person: the typed text is kept').toBe(text.slice(0, 12));
    expect(hk.result.current.project?.endDate, 'and the screen shows both').toBe('2027-12-31');
  });
});

/**
 * R7 through the real hook. The Actual Cost tile follows the account again, as
 * at v0.49.1 (a4477df's guard is gone), so a draft is safe from an UNRELATED
 * trigger only because the hook keeps the project untouched. Here the person
 * commits an Actual Cost (unsent), reopens the field and types again when a
 * membership change arrives. At v0.49.1 the reload reverted the figure under
 * the open field and the draft took the old value.
 */
describe('useProject + the Actual Cost tile — a draft and an unrelated trigger', () => {
  function Page() {
    useCloudSync();
    const { project, updateProject } = useProject('A');
    if (!project) return null;
    const rf = project.reforecasts[0] as Reforecast;
    return (
      <ProjectSummary
        project={project}
        activeReforecast={rf}
        metrics={null}
        actualCost={rf.actualCost}
        baselineBudget={rf.baselineBudget}
        onActualCostChange={(n) => updateProject((p) => ({ ...p, reforecasts: p.reforecasts.map((r) => ({ ...r, actualCost: n })) }))}
      />
    );
  }

  it('[FAILS-TODAY] a draft typed into Actual Cost survives an unrelated trigger and is saved', async () => {
    h.state.account.A = {
      ...A(),
      reforecasts: [{ id: 'rf1', name: 'Baseline', createdAt: '2026-12-01', startDate: '2027-01-04', endDate: '2027-06-30', reforecastDate: '2026-12-01', assignments: [], allocations: [], productivityWindows: [], actualCost: 30000, baselineBudget: 120000 }],
      activeReforecastId: 'rf1',
    };
    render(<Page />);
    await tick(0);
    await tick(0);
    const tile = () => screen.getByRole('button', { name: 'Edit Actual Cost' });
    const input = () => screen.getByRole('spinbutton') as HTMLInputElement;
    fireEvent.click(tile());
    fireEvent.change(input(), { target: { value: '41000' } });
    fireEvent.keyDown(input(), { key: 'Enter' }); // committed, not yet saved
    await tick(50);
    fireEvent.click(tile());
    fireEvent.change(input(), { target: { value: '45000' } });
    await fire('membership');
    await tick(150);
    expect(input().value, 'the draft is untouched by the unrelated change').toBe('45000');
    fireEvent.blur(input());
    await tick(1500);
    expect((A().reforecasts[0] as Reforecast).actualCost).toBe(45000);
  });
});


/**
 * Fix round 2 (the review's M-10 and M-11; DISPOSITION-msbhf2 G1, G2).
 *
 * M-10: between `setDoc` being handed to the SDK and its acknowledgement, a
 * read answers with the person's OWN write. Round 1 compared the answer with
 * `base` only, which moves when the save resolves, so it took the answer for
 * someone else's change (rule 5) and applied it over a second edit still in
 * the debounce. The round-1 "in flight" test held the save BEFORE the account
 * was written, so its read saw the pre-edit copy and could not show this;
 * `ackHold` writes first and then waits.
 *
 * M-11: every applied answer moved the version rule 2 checks, so every other
 * read still out was sent again: a burst of n emissions cost n(n+1)/2 reads.
 */
describe('useProject — fix round 2: own write in flight; read order and count', () => {
  const edit3 = (hk: Hook) => act(() => { hk.result.current.updateProject((p) => ({ ...p, startDate: '2027-02-01' })); });

  it('[FAILS-TODAY] M-10: own save written but not acknowledged, a second edit unsent, an unrelated trigger, then a third edit', async () => {
    let releaseAck!: () => void;
    h.state.ackHold = new Promise<void>((r) => { releaseAck = r; });
    const hk = await mount();
    await edit1(hk);
    await tick(520); // the debounce fired: save 1 wrote the account and waits for its acknowledgement
    expect(A().endDate, 'precondition: save 1 written').toBe('2027-09-30');
    h.state.ackHold = null;
    await edit2(hk); // in the debounce
    await tick(30);
    await fire('collaborator'); // the read answers with the person's own first write
    await tick(0);
    expect.soft(hk.result.current.project?.name, 'screen after the trigger').toBe('Alpha renamed');
    await act(async () => { releaseAck(); });
    await tick(1500);
    expect(A().name, 'save 2 landed').toBe('Alpha renamed');
    await edit3(hk);
    await tick(1500);
    expect(A().name, 'the second edit survives the third').toBe('Alpha renamed');
    expect(A().endDate).toBe('2027-09-30');
    expect(A().startDate).toBe('2027-02-01');
  });

  it("[FALSIFY-AFTER] a save that failed is not the person's own copy: an answer equal to it is someone else's change (rule 5, v0.49.1's outcome)", async () => {
    // Edit 1's save is refused, so the account never held it. A collaborator
    // then sets the same end date; the answer equals edit 1's copy but is
    // THEIR write. A refused copy leaves the set in `finally`, so the hook
    // treats the answer as someone else's change and does what v0.49.1 did
    // (rule 5: apply it). The edit waiting in the debounce is then LOST, as in
    // any same-project concurrent edit: its save lands, and the next edit is
    // built on the applied copy and writes the old name back. This test pins
    // that outcome on the screen and in the account (v0.49.1's, at 225e622
    // too).
    h.state.saveError = Object.assign(new Error('refused'), { code: 'permission-denied' });
    const hk = await mount();
    await edit1(hk);
    await tick(520); // save 1 refused
    expect(A().endDate, 'precondition: save 1 refused').toBe('2027-06-30');
    h.state.saveError = null;
    h.state.account.A = { ...A(), endDate: '2027-09-30' }; // the collaborator's write
    await edit2(hk); // in the debounce
    await tick(30);
    await deliverProjectsSnapshot();
    await tick(0);
    expect(hk.result.current.project?.name, 'rule 5: the answer is applied, as v0.49.1').toBe('Alpha');
    await tick(1500);
    expect(A().name, "edit 2's save landed").toBe('Alpha renamed');
    await edit3(hk);
    await tick(1500);
    expect(A().name, "v0.49.1's outcome: edit 2 lost, written back by edit 3").toBe('Alpha');
    expect(A().endDate, "the collaborator's end date kept").toBe('2027-09-30');
    expect(A().startDate).toBe('2027-02-01');
  });

  it("[FALSIFY-AFTER] answers that arrive out of order: an older read's answer is never applied over a newer one", async () => {
    const hk = await mount();
    let release1!: () => void;
    let release2!: () => void;
    h.state.readHold = new Promise<void>((r) => { release1 = r; });
    await fire('collaborator'); // read 1 sent: A is "Alpha"
    h.state.account.A = { ...A(), name: 'Alpha (newer)' };
    h.state.readHold = new Promise<void>((r) => { release2 = r; });
    await deliverProjectsSnapshot(); // read 2 sent: A is "Alpha (newer)"
    h.state.readHold = null;
    await act(async () => { release2(); });
    await tick(0);
    expect(hk.result.current.project?.name, 'read 2 applied').toBe('Alpha (newer)');
    await act(async () => { release1(); });
    await tick(0);
    expect(hk.result.current.project?.name, 'read 1 is older: not applied').toBe('Alpha (newer)');
  });

  it('[FAILS-TODAY] a burst of 20 emissions with nothing unsent issues 20 reads', async () => {
    const hk = await mount();
    h.state.readDelayMs = 30;
    const before = h.state.reads;
    for (let i = 0; i < 20; i++) {
      h.state.account.B = { ...(h.state.account.B as object), name: `Beta ${i}` };
      await deliverProjectsSnapshot();
      await tick(2);
    }
    await tick(500);
    expect(h.state.reads - before, 'reads for 20 emissions').toBe(20);
    expect(hk.result.current.project?.name).toBe('Alpha');
  });

  it('[FAILS-TODAY] a save that lands while 5 reads are out sends one read again, not five, and keeps the edit', async () => {
    const hk = await mount();
    await edit1(hk);
    await tick(50);
    let release!: () => void;
    h.state.readHold = new Promise<void>((r) => { release = r; });
    const before = h.state.reads;
    for (let i = 0; i < 5; i++) {
      await fire('membership');
      await tick(2);
    }
    await tick(750); // edit 1's save lands while the five reads are out
    expect(A().endDate).toBe('2027-09-30');
    h.state.readHold = null;
    await act(async () => { release(); });
    await tick(0);
    await tick(0);
    expect(h.state.reads - before, '5 reads + 1 read again').toBe(6);
    expect(hk.result.current.project?.endDate, 'the older answers are not applied').toBe('2027-09-30');
  });
});
