// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * v0.49.2 — a reload of the settings or the team pool from the account must
 * not lose an edit that has not landed yet. Same defect and same rule as
 * `useProject.reloadKeepsEdits.test.tsx`; read that file's header first.
 *
 * Both live in ONE settings document, and the settings listener emits BOTH
 * `settings` and `teamPool` on any non-pending snapshot of it. Two triggers
 * reach it:
 *   (T) this person's other tab or device writes the settings document;
 *   (X) a per-user preference transaction (v0.42.0: colour, archive, the
 *       one-time seed). A transaction's own write reaches the listener as
 *       NON-pending, so this one can come from this very tab. Measured on the
 *       emulator for the PR, not assumed here.
 * At the hook both are one non-pending snapshot; the tests change the account
 * the way each trigger does.
 *
 * REAL: `useCloudSync`, `cloudSyncBus`, `useSettings` / `useTeamPool`,
 * `useDebouncedSave`. MOCKED: the SDK's `onSnapshot`, and the repository, an
 * in-memory settings document with a save hold (the in-flight window) and a
 * read hold (a read answered late, with the document as it was when sent).
 *
 * Labels as in the project file. Screen checks inside the loss cases are
 * `expect.soft`, so a failure also reports the account-level loss.
 *
 * Fix round 1 (the review's M-01): "the other tab" here changes the part of the
 * document the hook under test does NOT write (the pool for `useSettings`, the
 * settings for `useTeamPool`), so it is unrelated to the edit. When the other
 * tab changes the very data the hook writes, the hook does exactly what v0.49.1
 * did; those cases (R8 and its settings twin) assert v0.49.1's outcome for both
 * parties, and pass at v0.49.1.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, render, screen, fireEvent, act } from '@testing-library/react';
import { useEffect } from 'react';
import type { PoolMember, Settings } from '@/types/domain';

const h = vi.hoisted(() => {
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const state = {
    subs: [] as { onNext: (snap: unknown) => void }[],
    doc: {} as Record<string, unknown>,
    saveHold: null as Promise<void> | null,
    readHold: null as Promise<void> | null,
    readError: null as Error | null,
    reorderKeys: false,
    reads: 0,
    // Fix round 2: see the project file.
    ackHold: null as Promise<void> | null,
    readDelayMs: 0,
    saveError: null as Error | null,
  };
  // Firestore answers with map keys in its own order: reverse every object's.
  const reorder = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(reorder);
    if (v === null || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reorder(x)]));
  };
  const settingsOf = (d: Record<string, unknown>) => {
    const { teamPool: _pool, ...rest } = d;
    void _pool;
    return rest;
  };
  const read = async <T,>(pick: (d: Record<string, unknown>) => T): Promise<T> => {
    state.reads += 1;
    const copy = clone(pick(state.doc));
    const answer = (state.reorderKeys ? reorder(copy) : copy) as T;
    if (state.readHold) await state.readHold;
    if (state.readDelayMs) await new Promise((r) => setTimeout(r, state.readDelayMs));
    if (state.readError) throw state.readError;
    return answer;
  };
  const repo = {
    getSettings: () => read((d) => settingsOf(d)),
    getTeamPool: () => read((d) => (d.teamPool ?? []) as unknown[]),
    async saveSettings(s: Record<string, unknown>) {
      const ack = state.ackHold;
      if (state.saveHold) await state.saveHold;
      if (state.saveError) throw state.saveError;
      state.doc = { ...state.doc, ...clone(s) };
      if (ack) await ack;
    },
    async saveTeamPool(p: unknown[]) {
      const ack = state.ackHold;
      if (state.saveHold) await state.saveHold;
      if (state.saveError) throw state.saveError;
      state.doc = { ...state.doc, teamPool: clone(p) };
      if (ack) await ack;
    },
  };
  const repoValue = { repository: repo, isCloud: true };
  return { state, repoValue, user: { uid: 'u1' } };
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
vi.mock('@/lib/firebase/config', () => ({ db: {} as unknown }));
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

import { addToastGlobal } from '@/components/Toast';
import { useCloudSync } from '@/hooks/useCloudSync';
import { useSettings } from '../useSettings';
import { useTeamPool } from '@/features/team/hooks/useTeamPool';
import { DEFAULT_SETTINGS } from '@/lib/storage/localStorage';
import { ThresholdSettings } from '@/features/settings/components/ThresholdSettings';

const SETTINGS_SUB = 1; // useCloudSync subscribes projects first, then settings
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function deliverSettingsSnapshot() {
  await act(async () => { h.state.subs[SETTINGS_SUB].onNext({ metadata: { hasPendingWrites: false } }); });
}
type Trigger = 'other tab' | 'transaction';
async function fire(trigger: Trigger, sub: Subject) {
  if (trigger === 'other tab') {
    // The person's other tab changes the part of the document this hook does
    // not write.
    sub.unrelatedOtherTab();
  } else {
    // A per-user preference transaction (colour, archive, the seed).
    h.state.doc = { ...h.state.doc, projectPrefs: { P1: { color: 'teal' } } };
  }
  await deliverSettingsSnapshot();
}

/** One adapter per hook, so every case runs against both. */
interface Subject {
  name: string;
  use: () => unknown;
  edit1: (r: unknown) => void;
  edit2: (r: unknown) => void;
  screenHasEdit1: (r: unknown) => boolean;
  accountHasEdit1: () => boolean;
  accountHasEdit2: () => boolean;
  /** Another tab's change to the very thing this hook shows. */
  remoteChange: () => void;
  /** Another tab's change to the part of the document this hook does NOT write. */
  unrelatedOtherTab: () => void;
  /** An edit to yet another part, for "a third edit". */
  edit3: (r: unknown) => void;
  accountHasEdit3: () => boolean;
  screenHasRemote: (r: unknown) => boolean;
  /** Fix round 2: whether the screen shows edit 2. */
  screenHasEdit2: (r: unknown) => boolean;
  /** Fix round 2: someone else writes exactly what the hook shows now. */
  writeShownAsRemote: (r: unknown) => void;
}
type SR = ReturnType<typeof useSettings>;
type PR = ReturnType<typeof useTeamPool>;
const settingsOfDoc = () => h.state.doc as unknown as Settings;
const poolOfDoc = () => (h.state.doc.teamPool ?? []) as PoolMember[];
const SUBJECTS: Subject[] = [
  {
    name: 'useSettings',
    use: () => useSettings(),
    edit1: (r) => (r as SR).updateSettings((s) => ({ ...s, discountRateAnnual: 0.05 })),
    edit2: (r) => (r as SR).updateSettings((s) => ({ ...s, trafficLightThresholds: { ...s.trafficLightThresholds, amberPercent: 7 } })),
    screenHasEdit1: (r) => (r as SR).settings?.discountRateAnnual === 0.05,
    accountHasEdit1: () => settingsOfDoc().discountRateAnnual === 0.05,
    accountHasEdit2: () => settingsOfDoc().trafficLightThresholds.amberPercent === 7,
    remoteChange: () => { h.state.doc = { ...h.state.doc, discountRateAnnual: 0.08 }; },
    screenHasRemote: (r) => (r as SR).settings?.discountRateAnnual === 0.08,
    unrelatedOtherTab: () => { h.state.doc = { ...h.state.doc, teamPool: [...poolOfDoc(), { id: 'p8', name: 'Other tab', role: 'Developer' }] }; },
    edit3: (r) => (r as SR).updateSettings((s) => ({ ...s, trafficLightThresholds: { ...s.trafficLightThresholds, redPercent: 21 } })),
    accountHasEdit3: () => settingsOfDoc().trafficLightThresholds.redPercent === 21,
    screenHasEdit2: (r) => (r as SR).settings?.trafficLightThresholds.amberPercent === 7,
    writeShownAsRemote: (r) => { h.state.doc = { ...h.state.doc, ...JSON.parse(JSON.stringify((r as SR).settings)) }; },
  },
  {
    name: 'useTeamPool',
    use: () => useTeamPool(),
    edit1: (r) => { (r as PR).addPoolMember('Ada', 'Developer'); },
    edit2: (r) => { (r as PR).addPoolMember('Grace', 'Tester'); },
    screenHasEdit1: (r) => (r as PR).pool.some((m) => m.name === 'Ada'),
    accountHasEdit1: () => poolOfDoc().some((m) => m.name === 'Ada'),
    accountHasEdit2: () => poolOfDoc().some((m) => m.name === 'Grace'),
    remoteChange: () => { h.state.doc = { ...h.state.doc, teamPool: [...poolOfDoc(), { id: 'p9', name: 'Linus', role: 'Developer' }] }; },
    screenHasRemote: (r) => (r as PR).pool.some((m) => m.name === 'Linus'),
    unrelatedOtherTab: () => { h.state.doc = { ...h.state.doc, holidays: [{ id: 'h9', name: 'Other tab', startDate: '2027-07-05', endDate: '2027-07-05' }] }; },
    edit3: (r) => { (r as PR).addPoolMember('Edsger', 'Architect'); },
    accountHasEdit3: () => poolOfDoc().some((m) => m.name === 'Edsger'),
    screenHasEdit2: (r) => (r as PR).pool.some((m) => m.name === 'Grace'),
    writeShownAsRemote: (r) => { h.state.doc = { ...h.state.doc, teamPool: JSON.parse(JSON.stringify((r as PR).pool)) }; },
  },
];

async function mount(subject: Subject) {
  const hook = renderHook(() => {
    useCloudSync();
    return subject.use();
  });
  await tick(0);
  await tick(0);
  expect((hook.result.current as { loading: boolean }).loading).toBe(false);
  expect(h.state.subs.length).toBe(2);
  return hook;
}
const edit = (fn: (r: unknown) => void, hk: { result: { current: unknown } }) => act(() => { fn(hk.result.current); });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  h.state.subs = [];
  h.state.saveHold = null;
  h.state.readHold = null;
  h.state.readError = null;
  h.state.reorderKeys = false;
  h.state.reads = 0;
  h.state.ackHold = null;
  h.state.readDelayMs = 0;
  h.state.saveError = null;
  vi.mocked(addToastGlobal).mockClear();
  h.state.doc = JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, teamPool: [{ id: 'p1', name: 'Alan', role: 'Developer' }] }));
});
afterEach(() => {
  vi.useRealTimers();
});

for (const sub of SUBJECTS) {
  describe(`${sub.name} — a reload from the account keeps an unsent edit (v0.49.2)`, () => {
    for (const trigger of ['other tab', 'transaction'] as Trigger[]) {
      for (const delay of [50, 250, 450]) {
        it(`[FAILS-TODAY] ${trigger} trigger ${delay} ms after the edit: kept on screen, then in the account through the next edit`, async () => {
          const hk = await mount(sub);
          await edit(sub.edit1, hk);
          await tick(delay);
          await fire(trigger, sub);
          await tick(150);
          expect.soft(sub.screenHasEdit1(hk.result.current), 'screen after the trigger').toBe(true);
          await tick(1500);
          expect(sub.accountHasEdit1(), 'account after the save').toBe(true);
          await edit(sub.edit2, hk);
          await tick(1500);
          expect(sub.accountHasEdit1(), 'the first edit survives the second').toBe(true);
          expect(sub.accountHasEdit2()).toBe(true);
        });
      }
    }

    it('[FAILS-TODAY] in flight: the save has started but not settled', async () => {
      let release!: () => void;
      h.state.saveHold = new Promise<void>((r) => { release = r; });
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(520);
      expect(sub.accountHasEdit1(), 'precondition: not written yet').toBe(false);
      await fire('other tab', sub);
      await tick(150);
      expect.soft(sub.screenHasEdit1(hk.result.current), 'screen while the save is in flight').toBe(true);
      h.state.saveHold = null;
      await act(async () => { release(); });
      await tick(50);
      await edit(sub.edit2, hk);
      await tick(1500);
      expect(sub.accountHasEdit1(), 'the first edit survives the second').toBe(true);
      expect(sub.accountHasEdit2()).toBe(true);
    });

    it('[FAILS-TODAY] an edit made while a reload\'s read is out: the stale answer is not applied', async () => {
      const hk = await mount(sub);
      let release!: () => void;
      h.state.readHold = new Promise<void>((r) => { release = r; });
      await fire('transaction', sub);
      await edit(sub.edit1, hk);
      h.state.readHold = null;
      await act(async () => { release(); });
      await tick(0);
      expect.soft(sub.screenHasEdit1(hk.result.current), 'screen after the stale answer').toBe(true);
      await tick(1500);
      await edit(sub.edit2, hk);
      await tick(1500);
      expect(sub.accountHasEdit1(), 'the first edit survives the second').toBe(true);
      expect(sub.accountHasEdit2()).toBe(true);
    });

    it('[REGRESSION] control: no trigger, both edits kept', async () => {
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(1500);
      await edit(sub.edit2, hk);
      await tick(1500);
      expect(sub.accountHasEdit1()).toBe(true);
      expect(sub.accountHasEdit2()).toBe(true);
    });

    it('[REGRESSION] boundary: a trigger after the save landed re-reads at once and keeps both edits', async () => {
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(750);
      const before = h.state.reads;
      await fire('other tab', sub);
      await tick(0);
      expect(h.state.reads, 'nothing unsent, so the reload is not deferred').toBeGreaterThan(before);
      expect(sub.screenHasEdit1(hk.result.current)).toBe(true);
      await edit(sub.edit2, hk);
      await tick(1500);
      expect(sub.accountHasEdit1()).toBe(true);
      expect(sub.accountHasEdit2()).toBe(true);
    });

    it('[REGRESSION] another tab\'s change, with nothing unsent, reaches the screen at once', async () => {
      const hk = await mount(sub);
      sub.remoteChange();
      await deliverSettingsSnapshot();
      await tick(0);
      expect(sub.screenHasRemote(hk.result.current)).toBe(true);
    });

    it('[FALSIFY-AFTER] an emission while an edit is unsent reads the account at once (no deferral)', async () => {
      const hk = await mount(sub);
      const before = h.state.reads;
      await edit(sub.edit1, hk);
      await tick(50);
      await fire('other tab', sub);
      await tick(0);
      expect(h.state.reads, 'one read, sent at once').toBe(before + 1);
      expect(sub.screenHasEdit1(hk.result.current)).toBe(true);
    });

    it('[FAILS-TODAY] after a save has landed, a second unsent edit survives an unrelated trigger', async () => {
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(750);
      expect(sub.accountHasEdit1()).toBe(true);
      await edit(sub.edit2, hk);
      await tick(50);
      await fire('transaction', sub);
      await tick(0);
      await edit(sub.edit3, hk);
      await tick(1500);
      expect(sub.accountHasEdit1()).toBe(true);
      expect(sub.accountHasEdit2(), 'the second edit survives the third').toBe(true);
      expect(sub.accountHasEdit3()).toBe(true);
    });

    it('[FAILS-TODAY] an answer whose keys come back in another order is not mistaken for someone else\'s change', async () => {
      const hk = await mount(sub);
      h.state.reorderKeys = true;
      await edit(sub.edit1, hk);
      await tick(50);
      await fire('transaction', sub);
      await tick(0);
      expect.soft(sub.screenHasEdit1(hk.result.current), 'screen after the trigger').toBe(true);
      await tick(1500);
      await edit(sub.edit2, hk);
      await tick(1500);
      expect(sub.accountHasEdit1(), 'the first edit survives the second').toBe(true);
      expect(sub.accountHasEdit2()).toBe(true);
    });

    it('[FAILS-TODAY] a save that lands while a read is out: the older answer is not applied', async () => {
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(50);
      let release!: () => void;
      h.state.readHold = new Promise<void>((r) => { release = r; });
      await fire('transaction', sub); // the read answers with the pre-edit copy...
      await tick(750); // ...and the edit's save lands before it does
      expect(sub.accountHasEdit1()).toBe(true);
      h.state.readHold = null;
      await act(async () => { release(); });
      await tick(0);
      expect.soft(sub.screenHasEdit1(hk.result.current), 'screen after the older answer').toBe(true);
      await edit(sub.edit2, hk);
      await tick(1500);
      expect(sub.accountHasEdit1(), 'the first edit survives the second').toBe(true);
      expect(sub.accountHasEdit2()).toBe(true);
    });

    it('[FALSIFY-AFTER] nothing runs after the page unmounts: a refused read raises no toast', async () => {
      const hk = await mount(sub);
      let release!: () => void;
      h.state.readHold = new Promise<void>((r) => { release = r; });
      await fire('other tab', sub);
      hk.unmount();
      h.state.readError = Object.assign(new Error('gone'), { code: 'unavailable' });
      h.state.readHold = null;
      await act(async () => { release(); });
      await tick(0);
      expect(addToastGlobal).not.toHaveBeenCalled();
    });
  });
}

/**
 * The person's other tab changes the very data this hook writes while an edit
 * is unsent here. The hook does what v0.49.1 did, so these assert v0.49.1's
 * outcome for both parties, and pass at v0.49.1 (`225e622`). At the first build
 * of this PR (`339c3b1`, a deferral) the other tab's change was the one lost.
 */
describe('someone else changes the same data while an edit is unsent: as v0.49.1', () => {
  it('[REGRESSION] R8 (useTeamPool): Ann renamed here, Bob added in the other tab, a second edit here', async () => {
    h.state.doc = { ...h.state.doc, teamPool: [{ id: 'p1', name: 'Ann', role: 'Developer' }] };
    const hk = await mount(SUBJECTS[1]);
    await act(() => { (hk.result.current as PR).updatePoolMember('p1', { name: 'Ann Lee' }); });
    await tick(50);
    h.state.doc = { ...h.state.doc, teamPool: [...poolOfDoc(), { id: 'p2', name: 'Bob', role: 'Tester' }] };
    await deliverSettingsSnapshot();
    await tick(0);
    expect((hk.result.current as PR).pool.map((m) => m.name), 'the screen shows the other tab\'s pool').toEqual(['Ann', 'Bob']);
    await tick(1500);
    await act(() => { (hk.result.current as PR).addPoolMember('Grace', 'Tester'); });
    await tick(1500);
    expect(poolOfDoc().some((m) => m.name === 'Bob'), 'other tab: Bob is kept').toBe(true);
    expect(poolOfDoc().some((m) => m.name === 'Grace'), 'this tab: the second edit is kept').toBe(true);
    expect(poolOfDoc().find((m) => m.id === 'p1')?.name, 'this tab: the rename is lost, as at v0.49.1').toBe('Ann');
  });

  it('[REGRESSION] its useSettings twin: a rate change here, a holiday added in the other tab, a second edit here', async () => {
    const hk = await mount(SUBJECTS[0]);
    await edit(SUBJECTS[0].edit1, hk); // discount 0.05
    await tick(50);
    h.state.doc = { ...h.state.doc, holidays: [{ id: 'h9', name: 'Other tab', startDate: '2027-07-05', endDate: '2027-07-05' }] };
    await deliverSettingsSnapshot();
    await tick(0);
    expect((hk.result.current as SR).settings?.holidays.map((x) => x.name), 'the screen shows the other tab\'s holiday').toEqual(['Other tab']);
    await tick(1500);
    await edit(SUBJECTS[0].edit2, hk); // amber 7
    await tick(1500);
    expect(settingsOfDoc().holidays.map((x) => x.name), 'other tab: the holiday is kept').toEqual(['Other tab']);
    expect(SUBJECTS[0].accountHasEdit2(), 'this tab: the second edit is kept').toBe(true);
    expect(SUBJECTS[0].accountHasEdit1(), 'this tab: the first edit is lost, as at v0.49.1').toBe(false);
  });
});

/**
 * Fix round 2 (the review's M-10 and M-11; DISPOSITION-msbhf2 G1, G2), for both
 * hooks. Read the project file's fix-round-2 header first.
 */
describe('settings and team pool — fix round 2: own write in flight; read order and count', () => {
  for (const sub of SUBJECTS) {
    it(`[FAILS-TODAY] ${sub.name}: M-10: own save written but not acknowledged, a second edit unsent, an unrelated trigger, then a third edit`, async () => {
      let releaseAck!: () => void;
      h.state.ackHold = new Promise<void>((r) => { releaseAck = r; });
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(520); // save 1 wrote the account and waits for its acknowledgement
      expect(sub.accountHasEdit1(), 'precondition: save 1 written').toBe(true);
      h.state.ackHold = null;
      await edit(sub.edit2, hk); // in the debounce
      await tick(30);
      await fire('other tab', sub); // the read answers with the person's own first write
      await tick(0);
      expect.soft(sub.screenHasEdit2(hk.result.current), 'screen after the trigger').toBe(true);
      await act(async () => { releaseAck(); });
      await tick(1500);
      expect(sub.accountHasEdit2(), 'save 2 landed').toBe(true);
      await edit(sub.edit3, hk);
      await tick(1500);
      expect(sub.accountHasEdit2(), 'the second edit survives the third').toBe(true);
      expect(sub.accountHasEdit1()).toBe(true);
      expect(sub.accountHasEdit3()).toBe(true);
    });

    it(`[FALSIFY-AFTER] ${sub.name}: a save that failed is not the person's own copy: an answer equal to it is someone else's change (rule 5)`, async () => {
      h.state.saveError = Object.assign(new Error('refused'), { code: 'permission-denied' });
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(520); // save 1 refused
      expect(sub.accountHasEdit1(), 'precondition: save 1 refused').toBe(false);
      h.state.saveError = null;
      sub.writeShownAsRemote(hk.result.current); // someone else writes exactly edit 1's copy
      await edit(sub.edit2, hk); // in the debounce
      await tick(30);
      await deliverSettingsSnapshot();
      await tick(0);
      expect(sub.screenHasEdit2(hk.result.current), 'rule 5: the answer is applied, as v0.49.1').toBe(false);
    });

    it(`[FALSIFY-AFTER] ${sub.name}: answers that arrive out of order: an older read's answer is never applied over a newer one`, async () => {
      const hk = await mount(sub);
      let release1!: () => void;
      let release2!: () => void;
      h.state.readHold = new Promise<void>((r) => { release1 = r; });
      await deliverSettingsSnapshot(); // read 1 sent
      sub.remoteChange();
      h.state.readHold = new Promise<void>((r) => { release2 = r; });
      await deliverSettingsSnapshot(); // read 2 sent, after the change
      h.state.readHold = null;
      await act(async () => { release2(); });
      await tick(0);
      expect(sub.screenHasRemote(hk.result.current), 'read 2 applied').toBe(true);
      await act(async () => { release1(); });
      await tick(0);
      expect(sub.screenHasRemote(hk.result.current), 'read 1 is older: not applied').toBe(true);
    });

    it(`[FAILS-TODAY] ${sub.name}: a burst of 20 emissions with nothing unsent issues 20 reads`, async () => {
      await mount(sub);
      h.state.readDelayMs = 30;
      const before = h.state.reads;
      for (let i = 0; i < 20; i++) {
        h.state.doc = { ...h.state.doc, projectPrefs: { P1: { color: i % 2 ? 'teal' : 'blue' } } };
        await deliverSettingsSnapshot();
        await tick(2);
      }
      await tick(500);
      expect(h.state.reads - before, 'reads for 20 emissions').toBe(20);
    });

    it(`[FAILS-TODAY] ${sub.name}: a save that lands while 5 reads are out sends one read again, not five, and keeps the edit`, async () => {
      const hk = await mount(sub);
      await edit(sub.edit1, hk);
      await tick(50);
      let release!: () => void;
      h.state.readHold = new Promise<void>((r) => { release = r; });
      const before = h.state.reads;
      for (let i = 0; i < 5; i++) {
        await fire('transaction', sub);
        await tick(2);
      }
      await tick(750); // edit 1's save lands while the five reads are out
      expect(sub.accountHasEdit1()).toBe(true);
      h.state.readHold = null;
      await act(async () => { release(); });
      await tick(0);
      await tick(0);
      expect(h.state.reads - before, '5 reads + 1 read again').toBe(6);
      expect(sub.screenHasEdit1(hk.result.current), 'the older answers are not applied').toBe(true);
    });
  }
});

/**
 * The review's M-13 (DISPOSITION-msbhf2 G4). Since round 1 (F4), `updateSettings`
 * computes the edit from a ref and hands it to the debounce at once, outside
 * any `setState` updater. `ThresholdSettings` commits a focused field when it
 * unmounts (leaving the Settings page while typing). The review inferred that
 * at v0.49.1 this commit went through an updater React drops on unmount, so it
 * was never saved. MEASURED (fix round 2): this test PASSES at v0.49.1
 * (`225e622`) as well. The updater ran, most likely because React computes a
 * state update eagerly when the component has no other update queued. So in
 * this case nothing changed for the person: the value was saved then and is
 * saved now. What changed is that saving no longer depends on React running
 * the updater.
 */
describe('ThresholdSettings — the unmount commit (M-13)', () => {
  function SettingsLikePage() {
    const { settings, updateSettings, flush } = useSettings();
    // As the Settings page: flush on unmount.
    useEffect(() => () => { void flush(); }, [flush]);
    if (!settings) return null;
    const t = settings.trafficLightThresholds;
    return <ThresholdSettings amberPercent={t.amberPercent} redPercent={t.redPercent} violetPercent={t.violetPercent} onUpdate={updateSettings} />;
  }

  it('[REGRESSION] a value typed into a focused threshold field is saved when the page is left', async () => {
    const page = render(<SettingsLikePage />);
    await tick(0);
    await tick(0);
    fireEvent.click(screen.getByRole('button', { name: /Dashboard Thresholds/ }));
    const amber = screen.getByLabelText('Amber above (%)');
    fireEvent.focus(amber);
    fireEvent.change(amber, { target: { value: '9' } });
    expect(settingsOfDoc().trafficLightThresholds.amberPercent, 'precondition: not saved yet').not.toBe(9);
    page.unmount(); // leaving the page with the field focused
    await tick(600);
    expect(settingsOfDoc().trafficLightThresholds.amberPercent, 'saved after the page was left').toBe(9);
  });
});
