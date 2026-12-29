// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * A shared project stores only the labor rates it uses.
 *
 * The REAL repository over the storing Firestore fake, so each test reads back the document that was written. The rule:
 * the rates stored in `_costSnapshot` are those of the roles in the `_teamSnapshot` stored beside it.
 *
 * - An owner's save writes the two together.
 * - `refreshStoredRates`, run when an owner opens a project, brings an older document to the same rule.
 *
 * Money is computed by hand: one person full time in January 2027 is 21 working days, 168 hours.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { LaborRate, PoolMember, Project, Reforecast } from '@/types/domain';

const h = vi.hoisted(() => ({ fire: null as null | import('@/test/fakeFirestore').FakeFirestore }));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {} }));

import { createFirestoreRepository } from '../firestoreRepo';
import { calculateProjectMetrics } from '@/lib/calc';
import { resolveAssignments } from '@/lib/utils/teamResolution';

const fire = () => h.fire!;
const HOURS = 168;
const PATH = 'myscrumbudget_projects/p1';

const ANN: PoolMember = { id: 'ann', name: 'Ann', role: 'Developer' };
const BOB: PoolMember = { id: 'bob', name: 'Bob', role: 'Tester' };
const CY: PoolMember = { id: 'cy', name: 'Cy', role: 'Analyst' };

const DEV = { role: 'Developer', hourlyRate: 100 };
const TEST = { role: 'Tester', hourlyRate: 90 };
const ANALYST = { role: 'Analyst', hourlyRate: 80 };
const UNUSED = { role: 'Idle Role', hourlyRate: 543.21 };
const HOLIDAYS = [{ id: 'h1', name: 'Founders Day', startDate: '2027-04-05', endDate: '2027-04-05' }];
const THRESHOLDS = { amberPercent: 5, redPercent: 15, violetPercent: 20 };

const card = (...laborRates: LaborRate[]) => ({ laborRates, holidays: HOLIDAYS, discountRateAnnual: 0.04 });
const names = (...people: PoolMember[]) => Object.fromEntries(people.map((m) => [m.id, { name: m.name, role: m.role }]));

const reforecast = (id: string, people: PoolMember[]): Reforecast => ({
  id, name: id, createdAt: '2026-12-01T00:00:00.000Z', reforecastDate: '2026-12-01',
  startDate: '2027-01-01', endDate: '2027-01-31', productivityWindows: [], actualCost: 0, baselineBudget: 50000,
  assignments: people.map((m) => ({ id: `${id}-${m.id}`, poolMemberId: m.id })),
  allocations: people.map((m) => ({ memberId: `${id}-${m.id}`, month: '2027-01', allocation: 1 })),
});

/** The owner's (Ada's) account, and one project she shares with Bo (an editor) and Vi (a viewer). */
function seed(over: {
  rates?: unknown; pool?: PoolMember[]; reforecasts?: Reforecast[]; team?: PoolMember[]; stored?: unknown;
} = {}) {
  const reforecasts = over.reforecasts ?? [reforecast('now', [ANN])];
  fire().set('myscrumbudget_settings/ada', {
    discountRateAnnual: 0.04, holidays: HOLIDAYS, trafficLightThresholds: THRESHOLDS, schemaVersion: 2,
    teamPool: over.pool ?? [ANN, BOB, CY], projectPrefsSeed: 1, projectOrder: [],
    ...(over.rates === undefined ? { laborRates: [UNUSED, DEV, TEST, ANALYST] } : { laborRates: over.rates }),
  });
  for (const uid of ['bo', 'vi']) {
    fire().set(`myscrumbudget_settings/${uid}`, {
      discountRateAnnual: 0.5, holidays: [], trafficLightThresholds: THRESHOLDS, schemaVersion: 2, teamPool: [],
      laborRates: [{ role: 'Developer', hourlyRate: 1 }, { role: 'Tester', hourlyRate: 2 }, { role: 'Analyst', hourlyRate: 3 }],
      projectPrefsSeed: 1, projectOrder: [],
    });
  }
  fire().set(PATH, {
    name: 'Lantern Example', startDate: '2027-01-01', endDate: '2027-01-31', activeReforecastId: reforecasts[0].id, reforecasts,
    owner: 'ada', members: { ada: 'owner', bo: 'editor', vi: 'viewer' }, schemaVersion: 2,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z', _originRef: 'ada', _changeLog: [],
    _teamSnapshot: names(...(over.team ?? [ANN])),
    _costSnapshot: over.stored === undefined ? card(UNUSED, DEV, TEST, ANALYST) : over.stored,
  });
}

const as = (uid: string) => { fire().state.uid = uid; return createFirestoreRepository(uid); };
const storedCard = () => fire().get(PATH)!._costSnapshot as ReturnType<typeof card>;

async function ownerSaves(change: (p: Project) => Project = (p) => p) {
  const repo = as('ada');
  await repo.saveProject(change((await repo.getProject('p1'))!));
}

/** What `uid` sees for one reforecast: their own settings and team list, as the project page passes them. */
async function etcFor(uid: string, reforecastId: string): Promise<number> {
  const repo = as(uid);
  const [p, settings, pool] = [(await repo.getProject('p1'))!, await repo.getSettings(), await repo.getTeamPool()];
  const rf = p.reforecasts.find((r) => r.id === reforecastId)!;
  return calculateProjectMetrics({ ...p, activeReforecastId: rf.id }, settings, resolveAssignments(rf.assignments, pool, p._teamSnapshot)).etc;
}

beforeEach(() => {
  fire().reset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('an owner\'s save', () => {
  it('[FAILS-TODAY] stores the rates of the roles the project uses, and no other', async () => {
    seed();
    expect(JSON.stringify(fire().get(PATH))).toContain('Idle Role'); // control: the words are found when they are there
    await ownerSaves();
    expect(storedCard().laborRates).toEqual([DEV]);
    for (const word of ['Idle Role', '543.21', 'Tester', 'Analyst']) {
      expect(JSON.stringify(fire().get(PATH)), word).not.toContain(word);
    }
  });

  it('[REGRESSION] stores the holidays and the discount rate whole', async () => {
    seed({ stored: null });
    await ownerSaves();
    expect(storedCard()).toMatchObject({ holidays: HOLIDAYS, discountRateAnnual: 0.04 });
  });

  it('[FAILS-TODAY] counts every reforecast, and a person only the project itself still names', async () => {
    // Cy is not in Ada's team list: an editor assigned Cy, and the project carries Cy's name and role.
    seed({ reforecasts: [reforecast('now', [ANN, CY]), reforecast('old', [BOB])], team: [ANN, BOB, CY], pool: [ANN, BOB] });
    await ownerSaves();
    expect(storedCard().laborRates).toEqual([DEV, TEST, ANALYST]);
  });

  it('[FAILS-TODAY] of two rates under one role stores the first, which is the one that prices it', async () => {
    seed({ rates: [DEV, UNUSED, { role: 'Developer', hourlyRate: 111.11 }] });
    await ownerSaves();
    expect(storedCard().laborRates).toEqual([DEV]);
  });

  it('[FAILS-TODAY] a project that uses no role stores an empty list, in place of an older whole one', async () => {
    seed({ reforecasts: [reforecast('now', [])], team: [] });
    await ownerSaves();
    expect(storedCard()).toEqual(card());
  });

  it('[REGRESSION] an owner with an empty rate list still publishes nothing: the stored list stays', async () => {
    seed({ rates: [], stored: card(DEV) });
    await ownerSaves();
    expect(storedCard()).toEqual(card(DEV));
  });

  it('[FALSIFY-AFTER] damaged rate entries do not stop the save, and the usable one is stored', async () => {
    seed({ rates: [null, 7, { hourlyRate: 5 }, { role: 'Developer', hourlyRate: 'x' }, DEV] });
    await ownerSaves((p) => ({ ...p, name: 'Renamed' }));
    expect(fire().get(PATH)!.name).toBe('Renamed');
    expect(storedCard().laborRates.filter((r) => r?.role === 'Developer').at(-1)).toEqual(DEV);
  });

  it('[REGRESSION] owner, editor and viewer see one figure in every reforecast, the one worked out by hand', async () => {
    seed({ reforecasts: [reforecast('now', [ANN]), reforecast('old', [ANN, BOB, CY])], team: [ANN, BOB, CY], pool: [ANN, BOB] });
    await ownerSaves();
    for (const uid of ['ada', 'bo', 'vi']) {
      expect(await etcFor(uid, 'now'), `${uid}, now`).toBeCloseTo(HOURS * 100, 6);
      expect(await etcFor(uid, 'old'), `${uid}, old`).toBeCloseTo(HOURS * (100 + 90 + 80), 6);
    }
  });
});

describe('refreshStoredRates: when the owner opens the project', () => {
  it('[FAILS-TODAY] trims an older whole list, and changes nothing else in the document', async () => {
    seed();
    const before = structuredClone(fire().get(PATH)!);
    await as('ada').refreshStoredRates('p1');
    expect(fire().get(PATH)).toEqual({ ...before, _costSnapshot: card(DEV) });
  });

  it('[FAILS-TODAY] keeps a stored rate the owner has since changed, and adds a missing one from the owner\'s saved rates', async () => {
    seed({
      rates: [{ role: 'Developer', hourlyRate: 125 }, TEST, UNUSED],
      reforecasts: [reforecast('now', [ANN, BOB])], team: [ANN, BOB], stored: card(DEV),
    });
    expect(await etcFor('bo', 'now')).toBeCloseTo(HOURS * 100, 6);
    await as('ada').refreshStoredRates('p1');
    expect(storedCard().laborRates).toEqual([DEV, TEST]);
    expect(await etcFor('bo', 'now')).toBeCloseTo(HOURS * (100 + 90), 6);
  });

  it('[FAILS-TODAY] goes by the roles stored in the project, not by the owner\'s team list', async () => {
    // Ada has since made Ann a Tester. Until Ada saves the project, members still price Ann as a Developer.
    seed({ pool: [{ ...ANN, role: 'Tester' }] });
    await as('ada').refreshStoredRates('p1');
    expect(storedCard().laborRates).toEqual([DEV]);
    expect(await etcFor('bo', 'now')).toBeCloseTo(HOURS * 100, 6);
  });

  it('[FAILS-TODAY] leaves out the role of someone who is no longer assigned', async () => {
    seed({ team: [ANN, CY] });
    await as('ada').refreshStoredRates('p1');
    expect(storedCard().laborRates).toEqual([DEV]);
  });

  it('[FAILS-TODAY] writes nothing when the list is already right, or a missing role has no rate to add', async () => {
    seed({ stored: card(DEV) });
    let doc = fire().get(PATH);
    await as('ada').refreshStoredRates('p1');
    expect(fire().get(PATH), 'the same stored object: no write').toBe(doc);

    seed({ rates: [DEV, UNUSED], reforecasts: [reforecast('now', [ANN, BOB])], team: [ANN, BOB], stored: card(DEV) });
    doc = fire().get(PATH);
    await as('ada').refreshStoredRates('p1');
    expect(fire().get(PATH)).toBe(doc);
  });

  it('[FAILS-TODAY] running it twice writes once', async () => {
    seed();
    await as('ada').refreshStoredRates('p1');
    const doc = fire().get(PATH);
    expect(storedCard().laborRates).toEqual([DEV]);
    await as('ada').refreshStoredRates('p1');
    expect(fire().get(PATH)).toBe(doc);
  });

  it.each(['bo', 'vi'])('[FAILS-TODAY] writes nothing for %s, who is not the owner', async (uid) => {
    seed();
    const doc = fire().get(PATH);
    await as(uid).refreshStoredRates('p1');
    expect(fire().get(PATH)).toBe(doc);
  });

  it.each([
    ['no list yet', null],
    ['a list that cannot be used', { laborRates: [DEV, UNUSED], holidays: [], discountRateAnnual: 'x' }],
  ])('[FAILS-TODAY] never creates or repairs one: %s', async (_name, stored) => {
    seed({ stored });
    const doc = fire().get(PATH);
    await as('ada').refreshStoredRates('p1');
    expect(fire().get(PATH)).toBe(doc);
  });

  it('[FAILS-TODAY] still trims for an owner whose own rate list is now empty', async () => {
    seed({ rates: [] });
    await as('ada').refreshStoredRates('p1');
    expect(storedCard().laborRates).toEqual([DEV]);
  });

  it('[FAILS-TODAY] an edit that lands while it runs is kept, and its new role is counted', async () => {
    seed();
    fire().state.beforeCommit = () => {
      fire().set(PATH, {
        ...fire().get(PATH)!, name: 'Changed by Bo', reforecasts: [reforecast('now', [ANN, BOB])], _teamSnapshot: names(ANN, BOB),
      });
    };
    await as('ada').refreshStoredRates('p1');
    expect(fire().get(PATH)!.name).toBe('Changed by Bo');
    expect(storedCard().laborRates).toEqual([DEV, TEST]);
  });
});
