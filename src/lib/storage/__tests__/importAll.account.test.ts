// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What an upload does to the account's rates, holidays, thresholds, discount
 * rate and team pool (v0.49.3, R3).
 *
 * The REAL repository over a store that keeps what it is given
 * (`src/test/fakeFirestore.ts`), because the question each row asks is what the
 * account holds afterwards and what its projects then cost, for the uploaded
 * project and for one that was already there.
 *
 * One person full time in January 2027 is 168 hours.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { AppState, PoolMember, Project, Settings } from '@/types/domain';
import { calculateProjectMetrics } from '@/lib/calc';
import { resolveAssignments, getActiveReforecast } from '@/lib/utils/teamResolution';
import { createFakeFirestore } from '@/test/fakeFirestore';
import { flushAllAndWait, register, trackSave } from '../pendingSaveRegistry';

const h = vi.hoisted(() => ({ fire: null as null | import('@/test/fakeFirestore').FakeFirestore }));
vi.mock('@/lib/firebase/config', () => ({ db: {} }));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore: create } = await import('@/test/fakeFirestore');
  h.fire ??= create();
  return h.fire.sdk;
});
h.fire ??= createFakeFirestore();
const account = h.fire;

const { createFirestoreRepository } = await import('../firestoreRepo');

const DEFAULT_RATES = [
  { role: 'BA', hourlyRate: 75 }, { role: 'IT-SoftEng', hourlyRate: 100 }, { role: 'IT-Security', hourlyRate: 90 },
  { role: 'IT-DevOps', hourlyRate: 80 }, { role: 'Manager', hourlyRate: 150 }, { role: 'PMO', hourlyRate: 120 },
];
const THRESHOLDS = { amberPercent: 5, redPercent: 15, violetPercent: 20 };
const SHUTDOWN = { id: 'h1', name: 'Shutdown', startDate: '2027-01-04', endDate: '2027-01-08' };

const ANALYST = { role: 'Analyst', hourlyRate: 100 };
const ENGINEER = { role: 'Engineer', hourlyRate: 200 };
const ANN: PoolMember = { id: 'ann', name: 'Ann', role: 'Analyst' };
const CY: PoolMember = { id: 'cy', name: 'Cy', role: 'Engineer' };

/** This browser's own settings: every value differs from the app's defaults. */
const BROWSER: Settings = {
  discountRateAnnual: 0.07, laborRates: [ANALYST], holidays: [], trafficLightThresholds: { amberPercent: 1, redPercent: 2, violetPercent: 3 },
};

/** A project with one reforecast per list of people; the first is the active one. */
function project(id: string, name: string, ...reforecasts: string[][]): Project {
  return {
    id, name, startDate: '2027-01-01', endDate: '2027-01-31', activeReforecastId: 'rf0',
    reforecasts: reforecasts.map((people, i) => ({
      id: `rf${i}`, name: `rf${i}`, createdAt: '2026-12-01T00:00:00.000Z', reforecastDate: '2026-12-01',
      startDate: '2027-01-01', endDate: '2027-01-31', productivityWindows: [], actualCost: 0, baselineBudget: 1000,
      assignments: people.map((poolMemberId) => ({ id: `a-${poolMemberId}`, poolMemberId })),
      allocations: people.map((p) => ({ memberId: `a-${p}`, month: '2027-01', allocation: 1 })),
    })),
  };
}

const upload = (over: Partial<AppState> = {}): AppState => ({
  version: '0.16.0', settings: BROWSER, teamPool: [ANN], projects: [project('p1', 'Uploaded', ['ann'])], ...over,
});

const price = (p: Project, settings: Settings, pool: PoolMember[]) => Math.round(calculateProjectMetrics(
  p, settings, resolveAssignments(getActiveReforecast(p)?.assignments ?? [], pool, p._teamSnapshot)).etc);

async function costs(): Promise<Record<string, number>> {
  const repo = createFirestoreRepository('ada');
  const [projects, settings, pool] = [await repo.getProjects(), await repo.getSettings(), await repo.getTeamPool()];
  return Object.fromEntries(projects.map((p) => [p.name, price(p, settings, pool)]));
}

const SETTINGS = 'myscrumbudget_settings/ada';
const doc = () => account.get(SETTINGS) as Record<string, unknown>;
const rates = () => doc().laborRates as { role: string; hourlyRate: number }[] | undefined;
const pool = () => doc().teamPool as PoolMember[] | undefined;
const projects = () => Object.values(account.list('myscrumbudget_projects'));

function seed(settings: Record<string, unknown>, existing?: Project) {
  account.set(SETTINGS, settings);
  if (!existing) return;
  const { id, ...data } = existing;
  account.set(`myscrumbudget_projects/${id}`, { ...data, owner: 'ada', members: { ada: 'owner' }, _teamSnapshot: {}, createdAt: '2026-12-01' });
}
/**
 * v0.50.0 item 3 (M3; REWRITE-MAP table 3): `importAll` is deleted (G2). Its merge is the move's steps 3 and 6
 * (`mergeIntoAccount`, the same transaction), so every case here keeps its assertion and runs those steps instead, with
 * the projects created between them as the move creates them (a new id each, `createMovedProject`): a flush, the merge,
 * the creates with their prefs entries (steps 4–5), a flush, the second pass. The run's own order is held by move.run.test.ts.
 */
async function move(state: AppState = upload()): Promise<void> {
  const repo = createFirestoreRepository('ada');
  await flushAllAndWait();
  const { pool, putIn } = await repo.mergeIntoAccount(state);
  for (const p of state.projects) {
    const id = crypto.randomUUID();
    await repo.createMovedProject(id, p, pool, { originRef: 'ws', changeLog: [] });
    await repo.writeMovedPrefs(id, { color: p.color, archived: p.archived });
  }
  await flushAllAndWait();
  await repo.mergeIntoAccount(state, putIn);
}

beforeEach(() => {
  account.reset();
  account.state.uid = 'ada';
  localStorage.clear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('the move\'s merge — which fields are the account’s own (R3)', () => {
  // A field × absent / empty / present, with nobody and with somebody in the
  // account's pool. `written` is what the document holds afterwards.
  type Row = [field: string, state: string, people: boolean, stored: unknown, after: unknown];
  const OWN_HOLIDAYS = [SHUTDOWN];
  const OWN_THRESHOLDS = { amberPercent: 8, redPercent: 9, violetPercent: 10 };
  const rows: Row[] = [
    ['discountRateAnnual', 'absent', false, undefined, 0.07],
    ['discountRateAnnual', 'absent', true, undefined, undefined],
    ['discountRateAnnual', 'zero', false, 0, 0],
    ['discountRateAnnual', 'zero', true, 0, 0],
    ['discountRateAnnual', 'present', false, 0.05, 0.05],
    ['discountRateAnnual', 'present', true, 0.05, 0.05],
    ['holidays', 'absent', false, undefined, []],
    ['holidays', 'absent', true, undefined, undefined],
    ['holidays', 'empty', false, [], []],
    ['holidays', 'empty', true, [], []],
    ['holidays', 'present', false, OWN_HOLIDAYS, OWN_HOLIDAYS],
    ['holidays', 'present', true, OWN_HOLIDAYS, OWN_HOLIDAYS],
    ['trafficLightThresholds', 'absent', false, undefined, BROWSER.trafficLightThresholds],
    ['trafficLightThresholds', 'absent', true, undefined, undefined],
    ['trafficLightThresholds', 'empty', false, {}, {}],
    ['trafficLightThresholds', 'empty', true, {}, {}],
    ['trafficLightThresholds', 'present', false, OWN_THRESHOLDS, OWN_THRESHOLDS],
    ['trafficLightThresholds', 'present', true, OWN_THRESHOLDS, OWN_THRESHOLDS],
    ['laborRates', 'absent', false, undefined, [ANALYST]],
    ['laborRates', 'absent', true, undefined, [...DEFAULT_RATES, ANALYST]],
    ['laborRates', 'empty', false, [], [ANALYST]],
    ['laborRates', 'empty', true, [], [ANALYST]],
    ['laborRates', 'present', false, [ENGINEER], [ENGINEER, ANALYST]],
    ['laborRates', 'present', true, [ENGINEER], [ENGINEER, ANALYST]],
  ];

  /** 168 hours at the rate the account had for that person; a list with no such rate prices them at $0. */
  const existingCost = (field: string, stored: unknown) => {
    if (field === 'holidays' && stored === OWN_HOLIDAYS) return 128 * 150;
    if (field !== 'laborRates' || stored === undefined) return 168 * 150;
    return (stored as unknown[]).length === 0 ? 0 : 168 * 200;
  };

  it.each(rows)('%s %s, people in the account: %s', async (field, _state, people, stored, after) => {
    // Somebody there means a project there too, and what it costs must not move.
    // With no rate list of its own the account prices at the app's defaults.
    const there = field === 'laborRates' && stored !== undefined ? CY : { ...CY, role: 'Manager' };
    seed({
      ...(stored === undefined ? {} : { [field]: stored }),
      ...(people ? { teamPool: [there] } : {}),
    }, people ? project('c1', 'Existing', ['cy']) : undefined);
    const before = (await costs()).Existing;
    await move();
    expect(doc()[field]).toEqual(after);
    expect((await costs()).Existing, 'the project already there costs what it did').toBe(before);
    if (people) expect(before).toBe(existingCost(field, stored));
    expect((await costs()).Uploaded, 'the uploaded project costs what it did').toBe(field === 'holidays' && stored === OWN_HOLIDAYS ? 12800 : 16800);
  });

  it.each([['absent', undefined], ['empty', []]])('a team pool that is %s takes this browser’s whole', async (_state, stored) => {
    const unused = { id: 'zed', name: 'Zed', role: 'Tester' };
    seed({ laborRates: [ENGINEER], ...(stored ? { teamPool: stored } : {}) });
    await move(upload({
      teamPool: [ANN, unused], settings: { ...BROWSER, laborRates: [ANALYST, { role: 'Tester', hourlyRate: 50 }] },
    }));
    expect(pool()).toEqual([ANN, unused]);
    expect(rates(), 'with a rate for everyone this upload put there, used or not')
      .toEqual([ENGINEER, ANALYST, { role: 'Tester', hourlyRate: 50 }]);
  });

  it('an empty rate list takes this browser’s whole list, the unused role too', async () => {
    const tester = { role: 'Tester', hourlyRate: 50 };
    seed({ laborRates: [], teamPool: [CY] });
    await move(upload({ settings: { ...BROWSER, laborRates: [ANALYST, tester] } }));
    expect(rates()).toEqual([ANALYST, tester]);
  });

  it('an empty holiday list is the account’s own: this browser’s holidays stay out', async () => {
    seed({ holidays: [] });
    await move(upload({ settings: { ...BROWSER, holidays: [SHUTDOWN] } }));
    expect(doc().holidays).toEqual([]);
  });

  it('a brand-new account takes this browser’s everything', async () => {
    await move();
    const { projectPrefsSeed: _s, projectOrder: _o, projectPrefs: _p, ...settings } = doc();
    void [_s, _o, _p];
    expect(settings).toEqual({ ...BROWSER, teamPool: [ANN], schemaVersion: 2 });
  });

  it('this browser’s empty lists replace nothing', async () => {
    seed({ laborRates: [], teamPool: [] });
    await move(upload({ settings: { ...BROWSER, laborRates: [] }, teamPool: [], projects: [project('p1', 'Uploaded', [])] }));
    expect(doc().laborRates).toEqual([]);
    expect(doc().teamPool).toEqual([]);
  });
});

describe('the move\'s merge — the people and rates it adds (R3)', () => {
  const ACCOUNT = { discountRateAnnual: 0.03, laborRates: [ENGINEER], holidays: [], trafficLightThresholds: THRESHOLDS, schemaVersion: 2, teamPool: [CY] };
  const EXISTING = project('c1', 'Existing', ['cy']);

  it('[F] adds who is used and their rate, changes nothing else, and no existing cost moves', async () => {
    seed({ ...ACCOUNT, someOtherField: 'kept' }, EXISTING);
    expect(await costs()).toEqual({ Existing: 33600 });
    await move();
    const { projectPrefsSeed: _s, projectOrder: _o, projectPrefs: _p, ...settings } = doc();
    void [_s, _o, _p];
    expect(settings).toEqual({ ...ACCOUNT, laborRates: [ENGINEER, ANALYST], teamPool: [CY, ANN], someOtherField: 'kept' });
    expect(await costs()).toEqual({ Existing: 33600, Uploaded: 16800 });
  });

  it('writes nothing to the rates or the pool when the account already has both', async () => {
    const full = { ...ACCOUNT, laborRates: [ENGINEER, ANALYST], teamPool: [CY, ANN], projectPrefsSeed: 1 };
    seed(full, EXISTING);
    await move();
    const { projectPrefs: _p, projectOrder: _o, ...rest } = doc();
    void [_p, _o];
    expect(rest).toEqual(full);
  });

  it('[K2] an account with people that never saved its settings keeps the defaults its projects are priced with', async () => {
    seed({ teamPool: [{ ...CY, role: 'BA' }] }, EXISTING);
    expect(await costs()).toEqual({ Existing: 12600 });
    await move(upload({ settings: { ...BROWSER, laborRates: [ANALYST, { role: 'BA', hourlyRate: 999 }], holidays: [SHUTDOWN] } }));
    expect(await costs()).toEqual({ Existing: 12600, Uploaded: 16800 });
    expect(Object.keys(doc()).sort()).toEqual(['laborRates', 'projectOrder', 'projectPrefs', 'projectPrefsSeed', 'schemaVersion', 'teamPool']);
  });

  it('[K2] and the defaults are written out only when a rate is added to them', async () => {
    seed({ teamPool: [{ ...CY, role: 'BA' }] }, EXISTING);
    await move(upload({ teamPool: [{ ...ANN, role: 'Manager' }], settings: { ...BROWSER, laborRates: [{ role: 'Manager', hourlyRate: 10 }] } }));
    expect('laborRates' in doc()).toBe(false);
    expect('schemaVersion' in doc(), 'no settings field was written, so neither is this').toBe(false);
    expect(await costs()).toEqual({ Existing: 12600, Uploaded: 25200 });
  });

  it('someone no uploaded project uses is not added, and nor is their rate', async () => {
    seed(ACCOUNT, EXISTING);
    await move(upload({
      teamPool: [ANN, { id: 'zed', name: 'Zed', role: 'Tester' }],
      settings: { ...BROWSER, laborRates: [ANALYST, { role: 'Tester', hourlyRate: 50 }] },
    }));
    expect(pool()).toEqual([CY, ANN]);
    expect(rates()).toEqual([ENGINEER, ANALYST]);
  });

  it('[K5] someone used only in another reforecast is added, archived or not', async () => {
    const bob = { id: 'bob', name: 'Bob', role: 'Old', archived: true };
    seed(ACCOUNT, EXISTING);
    await move(upload({
      teamPool: [ANN, bob], projects: [project('p1', 'Uploaded', ['ann'], ['bob'])],
      settings: { ...BROWSER, laborRates: [ANALYST, { role: 'Old', hourlyRate: 10 }] },
    }));
    expect(pool()).toEqual([CY, ANN, bob]);
    expect(rates()).toEqual([ENGINEER, ANALYST, { role: 'Old', hourlyRate: 10 }]);
  });

  it('a role listed twice here adds its first rate, the one the app prices with', async () => {
    seed(ACCOUNT, EXISTING);
    await move(upload({ settings: { ...BROWSER, laborRates: [ANALYST, { role: 'Analyst', hourlyRate: 999 }] } }));
    expect(rates()).toEqual([ENGINEER, ANALYST]);
  });

  it('"analyst" in the account is not a rate for "Analyst"', async () => {
    const lower = { role: 'analyst', hourlyRate: 1 };
    seed({ ...ACCOUNT, laborRates: [ENGINEER, lower] }, EXISTING);
    await move();
    expect(rates()).toEqual([ENGINEER, lower, ANALYST]);
    expect(await costs()).toEqual({ Existing: 33600, Uploaded: 16800 });
  });

  it('a role with no rate on either side adds nothing', async () => {
    seed(ACCOUNT, EXISTING);
    await move(upload({ teamPool: [{ ...ANN, role: 'Nobody' }] }));
    expect(rates()).toEqual([ENGINEER]);
  });

  it('[M6] someone already in the account, in a role it has no rate for, gets the rate', async () => {
    seed({ ...ACCOUNT, teamPool: [ANN] });
    await move();
    expect(pool()).toEqual([ANN]);
    expect(await costs()).toEqual({ Uploaded: 16800 });
  });

  it('[K4] the same person with another role: the account’s entry stays, and it is that role that needs a rate', async () => {
    seed({ ...ACCOUNT, teamPool: [{ ...ANN, name: 'Ann (account)', role: 'Lead' }] });
    await move(upload({ settings: { ...BROWSER, laborRates: [ANALYST, { role: 'Lead', hourlyRate: 300 }] } }));
    expect(pool()).toEqual([{ ...ANN, name: 'Ann (account)', role: 'Lead' }]);
    expect(rates(), 'a rate for Lead, not for the role this browser has her in')
      .toEqual([ENGINEER, { role: 'Lead', hourlyRate: 300 }]);
    expect(projects()[0]._teamSnapshot, 'and the snapshot is built from the pool as it then stands')
      .toEqual({ ann: { name: 'Ann (account)', role: 'Lead' } });
  });
});

describe('the move\'s merge — when the account is not what was expected (R3)', () => {
  it.each([
    ['laborRates', { BA: 75 }], ['laborRates', null], ['holidays', 'none'], ['teamPool', { ann: ANN }],
    ['trafficLightThresholds', []], ['trafficLightThresholds', null], ['discountRateAnnual', '0.03'],
  ])('%s = %j: the upload fails before its first project and overwrites nothing', async (field, value) => {
    const before = { [field]: value };
    seed(before);
    await expect(move()).rejects.toThrow(field);
    expect(doc()).toEqual(before);
    expect(projects()).toEqual([]);
  });

  it('[M5] entries are not checked, and a missing violet threshold is fine', async () => {
    const old = { amberPercent: 5, redPercent: 15 };
    seed({ laborRates: [ENGINEER, { odd: true }], teamPool: [CY, { odd: true }], trafficLightThresholds: old });
    await move();
    expect(rates()).toEqual([ENGINEER, { odd: true }, ANALYST]);
    expect(pool()).toEqual([CY, { odd: true }, ANN]);
    expect(doc().trafficLightThresholds).toEqual(old);
  });

  it('a change another device makes inside the transaction is kept: the callback runs again', async () => {
    seed({ laborRates: [ENGINEER], teamPool: [CY] });
    const tester = { role: 'Tester', hourlyRate: 50 };
    account.state.beforeCommit = () => account.set(SETTINGS, { laborRates: [ENGINEER, tester], teamPool: [CY, { id: 'zed', name: 'Zed', role: 'Tester' }] });
    await move();
    expect(rates()).toEqual([ENGINEER, tester, ANALYST]);
    expect(pool()!.map((m) => m.id)).toEqual(['cy', 'zed', 'ann']);
  });
});

describe('the move\'s merge — beside this tab’s own unsaved edits (K7)', () => {
  const START = { laborRates: [ENGINEER], teamPool: [CY] };
  /** The old lists, whole, as a Settings or Team Pool save writes them. */
  const staleSave = () => createFirestoreRepository('ada').saveSettingsAndTeamPool(
    { ...BROWSER, laborRates: [ENGINEER] }, [CY]);

  it('starts every waiting save, and waits for one already on its way, before it reads the account', async () => {
    seed(START);
    const order: string[] = [];
    const unregister = register(() => {}, async () => { order.push('waiting save'); });
    let land: () => void = () => {};
    void trackSave(new Promise<void>((resolve) => { land = () => { order.push('started save'); resolve(); }; }));
    const done = move().then(() => order.push('uploaded'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(projects(), 'nothing is uploaded while a save is out').toEqual([]);
    land();
    await done;
    unregister();
    expect(order.slice(0, 2)).toEqual(['waiting save', 'started save']);
    expect(order.at(-1)).toBe('uploaded');
  });

  /**
   * Upload while an edit made after the first pass is still waiting to be saved:
   * the flush before the second pass is what sends it.
   */
  async function uploadBesideALateEdit(save: () => Promise<void>, state = upload()): Promise<void> {
    let flushes = 0;
    const unregister = register(() => {}, async () => {
      flushes += 1;
      if (flushes === 2) await save();
    });
    await move(state);
    unregister();
    expect(flushes, 'one flush before each pass').toBe(2);
  }

  it('the second pass runs after the last project, not before the first', async () => {
    seed({ laborRates: [ENGINEER], teamPool: [CY] });
    const there: number[] = [];
    const unregister = register(() => {}, async () => { there.push(projects().length); });
    await move();
    unregister();
    expect(there, 'projects in the account at each flush').toEqual([0, 1]);
  });

  it('puts back what a save made during the upload took away', async () => {
    seed(START);
    await uploadBesideALateEdit(async () => {
      expect(rates(), 'the first pass has run').toEqual([ENGINEER, ANALYST]);
      await staleSave();
      expect(rates(), 'and the save took its work away').toEqual([ENGINEER]);
    });
    expect(rates()).toEqual([ENGINEER, ANALYST]);
    expect(pool()).toEqual([CY, ANN]);
  });

  it('the second pass still covers the roles of everyone the first one put in the pool', async () => {
    // Nobody in the account at first, so the first pass takes the whole pool,
    // Zed included, whom no project uses.
    seed({ laborRates: [ENGINEER] });
    const zed = { id: 'zed', name: 'Zed', role: 'Tester' };
    const tester = { role: 'Tester', hourlyRate: 50 };
    await uploadBesideALateEdit(
      () => createFirestoreRepository('ada').saveSettings({ ...BROWSER, laborRates: [ENGINEER] }),
      upload({ teamPool: [ANN, zed], settings: { ...BROWSER, laborRates: [ANALYST, tester] } }),
    );
    expect(rates()).toEqual([ENGINEER, ANALYST, tester]);
  });
});
