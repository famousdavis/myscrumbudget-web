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
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { PoolMember, Settings } from '@/types/domain';

const h = vi.hoisted(() => {
  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const state = {
    subs: [] as { onNext: (snap: unknown) => void }[],
    doc: {} as Record<string, unknown>,
    saveHold: null as Promise<void> | null,
    readHold: null as Promise<void> | null,
    reads: 0,
  };
  const settingsOf = (d: Record<string, unknown>) => {
    const { teamPool: _pool, ...rest } = d;
    void _pool;
    return rest;
  };
  const read = async <T,>(pick: (d: Record<string, unknown>) => T): Promise<T> => {
    state.reads += 1;
    const answer = clone(pick(state.doc));
    if (state.readHold) await state.readHold;
    return answer;
  };
  const repo = {
    getSettings: () => read((d) => settingsOf(d)),
    getTeamPool: () => read((d) => (d.teamPool ?? []) as unknown[]),
    async saveSettings(s: Record<string, unknown>) {
      if (state.saveHold) await state.saveHold;
      state.doc = { ...state.doc, ...clone(s) };
    },
    async saveTeamPool(p: unknown[]) {
      if (state.saveHold) await state.saveHold;
      state.doc = { ...state.doc, teamPool: clone(p) };
    },
  };
  const repoValue = { repository: repo, mode: 'cloud' as const, isCloud: true, switchMode: () => {} };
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
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));

import { useCloudSync } from '@/hooks/useCloudSync';
import { useSettings } from '../useSettings';
import { useTeamPool } from '@/features/team/hooks/useTeamPool';
import { DEFAULT_SETTINGS } from '@/lib/storage/localStorage';

const SETTINGS_SUB = 1; // useCloudSync subscribes projects first, then settings
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function deliverSettingsSnapshot() {
  await act(async () => { h.state.subs[SETTINGS_SUB].onNext({ metadata: { hasPendingWrites: false } }); });
}
type Trigger = 'other tab' | 'transaction';
async function fire(trigger: Trigger) {
  if (trigger === 'other tab') {
    // The person's other tab adds a holiday (a field neither test edits).
    h.state.doc = { ...h.state.doc, holidays: [{ id: 'h9', name: 'Other tab', startDate: '2027-07-05', endDate: '2027-07-05' }] };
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
  screenHasRemote: (r: unknown) => boolean;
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
  h.state.reads = 0;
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
          await fire(trigger);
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
      await fire('other tab');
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
      await fire('transaction');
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
      await fire('other tab');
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

    it('[FALSIFY-AFTER] a trigger while an edit is unsent makes no read until the save settles, then one', async () => {
      const hk = await mount(sub);
      const before = h.state.reads;
      await edit(sub.edit1, hk);
      await tick(50);
      await fire('other tab');
      await tick(100);
      expect(h.state.reads, 'no read while the edit is in the debounce').toBe(before);
      await tick(450);
      expect(h.state.reads, 'one read after the save settled').toBe(before + 1);
      expect(sub.screenHasEdit1(hk.result.current)).toBe(true);
    });
  });
}
