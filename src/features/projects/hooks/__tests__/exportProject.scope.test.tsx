// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What the export of ONE project holds (v0.50.3): that project's people and labor rates, and nobody else's.
 *
 * REAL: the hook, both repositories (over jsdom's localStorage and the storing Firestore fake), the calculation engine
 * and the whole import chain. The file's text is searched whole, as the page writes it, never only the known fields:
 * the owner's rate card on a signed-in project (`_costSnapshot`) is a second copy of every rate.
 *
 * Every "not in the file" is paired with a control that the same words are in Export All's file, so an empty or
 * misspelled fixture cannot pass.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { AppState, PoolMember, Project, Reforecast, Settings } from '@/types/domain';
import type { Repository } from '@/lib/storage/repository';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  context: { repository: null as unknown, isCloud: false, uid: null as string | null },
}));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: null, isFirebaseAvailable: false }));
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => h.context }));
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));

import { useProjects } from '../useProjects';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import { calculateProjectMetrics } from '@/lib/calc';
import { resolveAssignments } from '@/lib/utils/teamResolution';
import { parseImportJson } from '@/lib/utils/safeJsonParse';
import { runMigrations } from '@/lib/storage/migrations';
import { validateAppState } from '@/lib/utils/validation';
import { sanitizeAppState } from '@/lib/utils/sanitizeImport';
import { applyImportMerge, buildMergePreview } from '@/lib/utils/importUtils';

const fire = () => h.fire!;

// ── A made-up workspace ──────────────────────────────────────────────────────

const ANN: PoolMember = { id: 'pm-ann', name: 'Ann Current', role: 'Engineer' };
const BOB: PoolMember = { id: 'pm-bob', name: 'Bob Sharesarole', role: 'Engineer' };
const CY: PoolMember = { id: 'pm-cy', name: 'Cy Oldforecast', role: 'Analyst' };
const DEE: PoolMember = { id: 'pm-dee', name: 'Dee Archived', role: 'Designer', archived: true };
const NED: PoolMember = { id: 'pm-ned', name: 'Ned Norate', role: 'Unpriced Role' };
const ZOE: PoolMember = { id: 'pm-zoe', name: 'Zoe Elsewhere', role: 'Outside Role' };
const POOL = [ZOE, ANN, BOB, CY, DEE, NED];

const SETTINGS: Settings = {
  discountRateAnnual: 0.04,
  laborRates: [
    { role: 'Outside Role', hourlyRate: 987.65 },
    { role: 'Engineer', hourlyRate: 100 },
    { role: 'Analyst', hourlyRate: 80.5 },
    { role: 'Idle Role', hourlyRate: 543.21 },
    { role: 'Designer', hourlyRate: 70.25 },
  ],
  holidays: [{ id: 'h1', name: 'Founders Day', startDate: '2027-04-05', endDate: '2027-04-05' }],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
};
const PROJECT_RATES = [
  { role: 'Engineer', hourlyRate: 100 },
  { role: 'Analyst', hourlyRate: 80.5 },
  { role: 'Designer', hourlyRate: 70.25 },
];

const reforecast = (id: string, people: string[]): Reforecast => ({
  id, name: `Forecast ${id}`, createdAt: '2027-01-01T00:00:00.000Z', reforecastDate: '2027-01-01',
  startDate: '2027-03-01', endDate: '2027-04-30',
  assignments: people.map((poolMemberId, i) => ({ id: `${id}-a${i}`, poolMemberId })),
  allocations: people.flatMap((_, i) => ['2027-03', '2027-04'].map((month) => ({
    memberId: `${id}-a${i}`, month, allocation: i === 0 ? 1 : 0.5,
  }))),
  productivityWindows: [], actualCost: 1000, baselineBudget: 90000,
});
const project = (id: string, name: string, reforecasts: Reforecast[]): Project => ({
  id, name, startDate: '2027-03-01', endDate: '2027-04-30', reforecasts, activeReforecastId: reforecasts[0]?.id ?? null,
});

const APOLLO = project('p-apollo', 'Apollo', [
  reforecast('now', [ANN.id, BOB.id, DEE.id, NED.id]),
  reforecast('old', [CY.id, ANN.id]),
]);
const OTHER = project('p-other', 'Other work', [reforecast('other', [ZOE.id])]);
const NOBODY = project('p-nobody', 'Nobody yet', [reforecast('empty', [])]);
const PROJECTS = [OTHER, APOLLO, NOBODY];

const BROWSER_LOG = [{ t: 1, op: 'add', entity: 'project', id: 'p-apollo' }];
const SESSION_LOG = [{ t: 2, op: 'add', entity: 'pool-member', id: 'pm-ann' }];

/** Everything in the workspace that Apollo does not use. */
const NOT_APOLLOS = ['Zoe Elsewhere', 'pm-zoe', 'Outside Role', '987.65', 'Idle Role', '543.21', 'Other work'];

function seedBrowser(settings: Settings = SETTINGS, pool: PoolMember[] = POOL, projects: Project[] = PROJECTS) {
  localStorage.setItem('msb-workspace-id', 'ws-1');
  localStorage.setItem('msb:originRef', 'ws-1');
  localStorage.setItem('msb:changeLog', JSON.stringify(BROWSER_LOG));
  localStorage.setItem('msb:acct:attribution', '{"name":"Pat Exporter","id":"team-7"}');
  localStorage.setItem('msb:version', '"0.16.0"');
  localStorage.setItem('msb:settings', JSON.stringify(settings));
  localStorage.setItem('msb:teamPool', JSON.stringify(pool));
  localStorage.setItem('msb:projects', JSON.stringify(projects));
}

const names = (people: PoolMember[]) => Object.fromEntries(people.map((m) => [m.id, { name: m.name, role: m.role }]));

function seedProjectDoc(p: Project, over: Record<string, unknown>) {
  const { id, ...fields } = p;
  fire().set(`myscrumbudget_projects/${id}`, {
    ...fields, owner: 'ada', members: { ada: 'owner' }, schemaVersion: 2, createdAt: '2027-01-01T00:00:00.000Z', ...over,
  });
}

const card = (s: Settings) => ({ laborRates: s.laborRates, holidays: s.holidays, discountRateAnnual: s.discountRateAnnual });

function seedAccount() {
  localStorage.setItem('msb:acct:session:ada', JSON.stringify(SESSION_LOG));
  fire().set('myscrumbudget_settings/ada', {
    ...SETTINGS, teamPool: POOL, schemaVersion: 2, projectPrefsSeed: 1,
    projectOrder: PROJECTS.map((p) => p.id), exportAttribution: { name: 'Pat Exporter', id: 'team-7' },
  });
  seedProjectDoc(APOLLO, { _teamSnapshot: names([ANN, BOB, CY, DEE, NED]), _costSnapshot: card(SETTINGS) });
  seedProjectDoc(OTHER, { _teamSnapshot: names([ZOE]), _costSnapshot: card(SETTINGS) });
  seedProjectDoc(NOBODY, { _teamSnapshot: {}, _costSnapshot: card(SETTINGS) });
}

// ── The two places, and the file ─────────────────────────────────────────────

const PLACES = [
  ['signed out', () => { seedBrowser(); }, false],
  ['signed in', () => { seedAccount(); }, true],
] as const;

function open(signedIn: boolean): Repository {
  const repository = signedIn ? createFirestoreRepository('ada') : createLocalStorageRepository();
  h.context = { repository, isCloud: signedIn, uid: signedIn ? 'ada' : null };
  return repository;
}

/** The file's text, exactly as the page writes it. */
const textOf = (data: unknown) => JSON.stringify(data, null, 2);

async function exportOne(id: string): Promise<{ text: string; file: AppState }> {
  const { result, unmount } = renderHook(() => useProjects());
  await waitFor(() => expect(result.current.loadState).toBe('loaded'));
  let data: AppState | null = null;
  await act(async () => { data = await result.current.exportProject(id); });
  unmount();
  if (!data) throw new Error(`${id} was not exported`);
  const text = textOf(data);
  return { text, file: JSON.parse(text) as AppState };
}

/** Every figure of every reforecast, priced from one export's own contents. */
const figures = (state: AppState, id: string) => {
  const p = state.projects.find((one) => one.id === id)!;
  return p.reforecasts.map((rf) => calculateProjectMetrics(
    { ...p, activeReforecastId: rf.id }, state.settings, resolveAssignments(rf.assignments, state.teamPool, p._teamSnapshot),
  ));
};

/** The import, from the file's text to the workspace, with the choices the preview starts on. */
async function importFile(text: string, repository: Repository) {
  const raw = parseImportJson(text) as AppState;
  const migrated = runMigrations(raw, raw.version);
  expect(validateAppState(migrated)).toEqual({ valid: true, errors: [] });
  const preview = buildMergePreview(
    sanitizeAppState(migrated), await repository.getProjects(), 'local',
    await repository.getSettings(), await repository.getTeamPool(), { settings: false, teamPool: false },
  );
  const result = await applyImportMerge(preview, repository);
  expect(result.errorMessages).toEqual([]);
  return preview;
}

beforeEach(() => {
  localStorage.clear();
  fire().reset();
  fire().state.uid = 'ada';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe.each(PLACES)('the export of one project, %s', (_place, seed, signedIn) => {
  beforeEach(() => { seed(); open(signedIn); });

  it('[FAILS-TODAY] nothing the project does not use is anywhere in the file', async () => {
    const all = textOf(await open(signedIn).exportAll());
    const { text } = await exportOne('p-apollo');
    expect(NOT_APOLLOS.filter((word) => !all.includes(word))).toEqual([]); // control: Export All has them all
    expect(NOT_APOLLOS.filter((word) => text.includes(word))).toEqual([]);
  });

  it('[FAILS-TODAY] its people are everyone in any reforecast, an archived person included, as they were', async () => {
    const { file } = await exportOne('p-apollo');
    expect(file.teamPool).toEqual([ANN, BOB, CY, DEE, NED]);
  });

  it('[FAILS-TODAY] its rates are one per role its people hold; a role with no rate gets none', async () => {
    const { file } = await exportOne('p-apollo');
    expect(file.settings.laborRates).toEqual(PROJECT_RATES);
  });

  it('[FAILS-TODAY] a project with nobody on it carries no people and no rates', async () => {
    const { file } = await exportOne('p-nobody');
    expect([file.teamPool, file.settings.laborRates]).toEqual([[], []]);
  });

  it('[FALSIFY-AFTER] everything else is what it was', async () => {
    const all = JSON.parse(textOf(await open(signedIn).exportAll())) as AppState;
    const { file } = await exportOne('p-apollo');
    const { teamPool: _p1, settings: allSettings, projects: allProjects, ...allRest } = all;
    const { teamPool: _p2, settings, projects, ...rest } = file;
    expect(rest).toEqual(allRest);
    expect(rest).toMatchObject({ msbExportKind: 'dataset', _exportedBy: 'Pat Exporter', _exportedById: 'team-7' });
    expect({ ...settings, laborRates: null }).toEqual({ ...allSettings, laborRates: null });
    const { _costSnapshot: _c1, ...before } = allProjects.find((p) => p.id === 'p-apollo')!;
    expect(projects).toHaveLength(1);
    const { _costSnapshot: _c2, ...after } = projects[0];
    expect(after).toEqual(before);
    expect(after.reforecasts).toEqual(APOLLO.reforecasts);
  });

  it('[FALSIFY-AFTER] priced from the file alone, every reforecast has the figures it had', async () => {
    const before = figures(await open(signedIn).exportAll(), 'p-apollo');
    const { file } = await exportOne('p-apollo');
    expect(figures(file, 'p-apollo')).toEqual(before);
    // By hand: March 2027 has 23 working days (184 h). Ann 184 h x $100, Bob 92 h x $100, Dee 92 h x $70.25, Ned $0.
    expect(before[0].monthlyData[0].cost).toBeCloseTo(18400 + 9200 + 6463, 6);
  });

  it('[FALSIFY-AFTER] imported into an empty workspace, it has the same ETC, EAC and monthly costs', async () => {
    const before = figures(await open(signedIn).exportAll(), 'p-apollo');
    const { text } = await exportOne('p-apollo');
    localStorage.clear();
    const target = createLocalStorageRepository();
    const preview = await importFile(text, target);
    expect([preview.settingsDecision, preview.teamPoolDecision]).toEqual(['replace', 'merge']);
    const after = figures(await target.exportAll(), 'p-apollo');
    expect(before[0].etc).toBeGreaterThan(0);
    expect(after.map((m) => [m.etc, m.eac, m.monthlyData])).toEqual(before.map((m) => [m.etc, m.eac, m.monthlyData]));
  });

  it('[FAILS-TODAY] imported into a workspace with its own rates, it lands as the whole file did, less the people it never used', async () => {
    const all = await open(signedIn).exportAll();
    const whole = textOf({ ...all, projects: all.projects.filter((p) => p.id === 'p-apollo') });
    const { text } = await exportOne('p-apollo');
    const own: Settings = { ...SETTINGS, laborRates: [{ role: 'Engineer', hourlyRate: 60 }, { role: 'Cook', hourlyRate: 20 }] };
    const KIM: PoolMember = { id: 'pm-kim', name: 'Kim Local', role: 'Cook' };
    const land = async (file: string) => {
      localStorage.clear();
      seedBrowser(own, [KIM], [project('p-kims', "Kim's", [reforecast('k', [KIM.id])])]);
      const target = createLocalStorageRepository();
      expect((await importFile(file, target)).settingsDecision).toBe('keep');
      return target.exportAll();
    };
    const [asBefore, now] = [await land(whole), await land(text)];
    expect(now.settings).toEqual(own);
    expect(now.projects).toEqual(asBefore.projects);
    expect(figures(now, 'p-apollo')).toEqual(figures(asBefore, 'p-apollo'));
    expect(now.teamPool).toEqual([KIM, ANN, BOB, CY, DEE, NED]); // before: Zoe came too
  });

  it('[FALSIFY-AFTER] nothing stored changes', async () => {
    const stored = () => [
      { ...localStorage },
      fire().list('myscrumbudget_settings'), fire().list('myscrumbudget_projects'),
    ];
    const before = structuredClone(stored());
    await exportOne('p-apollo');
    expect(stored()).toEqual(before);
  });
});

describe('the owner\'s rate card on a signed-in project (_costSnapshot)', () => {
  it('[FAILS-TODAY] is trimmed by the same rule; its holidays and discount rate stay', async () => {
    seedAccount(); open(true);
    const { file } = await exportOne('p-apollo');
    expect(file.projects[0]._costSnapshot).toEqual({ ...card(SETTINGS), laborRates: PROJECT_RATES });
  });

  /**
   * Bo owns the project; Ada, a member, exports it. Ada's own pool holds one of Bo's people under ANOTHER role, and her
   * screen prices that person at the role SHE has, from BO's card. Everyone else resolves from `_teamSnapshot`.
   */
  const BOS_CARD = {
    ...card(SETTINGS),
    laborRates: [
      { role: 'Bos Secret Role', hourlyRate: 333.33 }, { role: 'Engineer', hourlyRate: 150 },
      { role: 'Analyst', hourlyRate: 120 }, { role: 'Designer', hourlyRate: 444.44 },
    ],
  };
  const SHARED = project('p-shared', 'Shared', [reforecast('s', [ANN.id, BOB.id])]);
  const seedShared = (over: Record<string, unknown> = {}) => {
    fire().set('myscrumbudget_settings/ada', {
      ...SETTINGS, teamPool: [{ ...ANN, role: 'Analyst' }, ZOE], schemaVersion: 2, projectPrefsSeed: 1, projectOrder: [],
    });
    seedProjectDoc(SHARED, {
      owner: 'bo', members: { bo: 'owner', ada: 'editor' },
      _teamSnapshot: names([ANN, BOB]), _costSnapshot: BOS_CARD, ...over,
    });
    return open(true);
  };

  it('[FAILS-TODAY] a member\'s export does not hold the owner\'s other rates', async () => {
    const all = textOf(await seedShared().exportAll());
    const { text, file } = await exportOne('p-shared');
    const owners = ['Bos Secret Role', '333.33', '444.44'];
    expect(owners.filter((word) => !all.includes(word))).toEqual([]);
    expect(owners.filter((word) => text.includes(word))).toEqual([]);
    expect(file.projects[0]._costSnapshot!.laborRates).toEqual([
      { role: 'Engineer', hourlyRate: 150 }, { role: 'Analyst', hourlyRate: 120 },
    ]);
  });

  it('[FALSIFY-AFTER] a member\'s figures, with a person under two roles, are the same from the file', async () => {
    const before = figures(await seedShared().exportAll(), 'p-shared');
    const { file } = await exportOne('p-shared');
    expect(figures(file, 'p-shared')).toEqual(before);
    // By hand: Ann 184 h at the Analyst rate, Bob 92 h at the Engineer rate, both from Bo's card.
    expect(before[0].monthlyData[0].cost).toBeCloseTo(184 * 120 + 92 * 150, 6);
  });

  it('[FAILS-TODAY] with no card, a member\'s own rates still price the owner\'s people from the file', async () => {
    const before = figures(await seedShared({ _costSnapshot: null }).exportAll(), 'p-shared');
    const { file } = await exportOne('p-shared');
    expect(file.settings.laborRates.map((r) => r.role)).toEqual(['Engineer', 'Analyst']);
    expect(figures(file, 'p-shared')).toEqual(before);
    expect(before[0].etc).toBeGreaterThan(0);
  });

  it('[FAILS-TODAY] a former assignee still named in an old document\'s _teamSnapshot is not in the file', async () => {
    const all = textOf(await seedShared({ _teamSnapshot: names([ANN, BOB, CY]) }).exportAll());
    const { text, file } = await exportOne('p-shared');
    expect(all).toContain('Cy Oldforecast');
    expect(text).not.toContain('Cy Oldforecast');
    expect(file.projects[0]._teamSnapshot).toEqual(names([ANN, BOB]));
  });
});

describe('a role listed twice', () => {
  it('[FAILS-TODAY] a second rate under one role, which prices nothing, is not in the file', async () => {
    seedBrowser({ ...SETTINGS, laborRates: [...SETTINGS.laborRates, { role: 'Engineer', hourlyRate: 111.11 }] });
    open(false);
    const { text, file } = await exportOne('p-apollo');
    expect(file.settings.laborRates).toEqual(PROJECT_RATES);
    expect(text).not.toContain('111.11');
  });
});

/** Export All and the Settings export are backups. Both write `repository.exportAll()`, so its text is pinned whole. */
describe('Export All', () => {
  it.each(PLACES)('[FALSIFY-AFTER] is byte for byte what it was, %s', async (_place, seed, signedIn) => {
    seed();
    const repository = open(signedIn);
    const stored = (p: Project) => (signedIn
      ? { ...p, _teamSnapshot: names(p === APOLLO ? [ANN, BOB, CY, DEE, NED] : [ZOE]), _costSnapshot: card(SETTINGS), _memberCount: 1 }
      : p);
    const nobody = signedIn ? { ...NOBODY, _costSnapshot: card(SETTINGS), _memberCount: 1 } : NOBODY;
    const token = signedIn ? 'ada' : 'ws-1';
    const expected = textOf({
      version: '0.16.0', msbExportKind: 'dataset', settings: SETTINGS, teamPool: POOL,
      projects: [stored(OTHER), stored(APOLLO), nobody],
      _originRef: token, _storageRef: token,
      _changeLog: signedIn ? SESSION_LOG : BROWSER_LOG,
      _exportedBy: 'Pat Exporter', _exportedById: 'team-7',
    });
    expect(textOf(await repository.exportAll())).toBe(expected);
    await exportOne('p-apollo');
    expect(textOf(await repository.exportAll())).toBe(expected);
  });
});
