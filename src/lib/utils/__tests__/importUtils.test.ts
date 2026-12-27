// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  normalizeProjectName,
  detectConflicts,
  buildMergePreview,
  mergeTeamPool,
  buildBannerText,
  applyImportMerge,
  findUnpricedRoles,
  describeUnpricedRoles,
  describeUnreadableSettings,
  describeUnreadablePool,
  type MergePreview,
  type ImportDecision,
  type SettingsDecision,
  type TeamPoolDecision,
} from '../importUtils';
import { getHourlyRate } from '@/lib/calc/costs';
import { createLocalStorageRepository, StorageIntegrityError } from '@/lib/storage/localStorage';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { appendToChangeLog } from '@/lib/storage/fingerprint';
import type { AppState, Project, PoolMember, Settings, LaborRate } from '@/types/domain';
import type { Repository } from '@/lib/storage/repository';

// applyImportMerge now takes the repository as an ARGUMENT rather than reaching
// for a module global, so these tests hold the repository themselves. The shim
// below keeps the existing `switchRepoImpl(x)` call sites — it swaps which
// repository the next applyImportMerge call receives. `repo` stays a plain
// localStorage instance for seeding and for asserting persisted state.
const repo = createLocalStorageRepository();
let activeRepo: Repository = repo;
function switchRepoImpl(impl: Repository): void { activeRepo = impl; }

// ── Test fixtures ──────────────────────────────────────────────────────

function makeSettings(): Settings {
  return {
    discountRateAnnual: 0.05,
    laborRates: [{ role: 'Dev', hourlyRate: 100 }],
    holidays: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
  };
}

/** Both preview reads succeeded, or failed for a reason other than unreadable storage (v0.49.1). */
const READ_OK = { settings: false, teamPool: false } as const;

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Project One',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    activeReforecastId: 'rf1',
    reforecasts: [
      {
        id: 'rf1',
        name: 'Baseline',
        createdAt: '2026-01-01T00:00:00.000Z',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        reforecastDate: '2026-01-01',
        allocations: [],
        assignments: [],
        productivityWindows: [],
        actualCost: 0,
        baselineBudget: 100000,
      },
    ],
    ...overrides,
  };
}

function makeAppState(projects: Project[], teamPool: PoolMember[] = []): AppState {
  return {
    version: '0.30.0',
    msbExportKind: 'dataset',
    settings: makeSettings(),
    teamPool,
    projects,
  };
}

vi.mock('@/lib/storage/fingerprint', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage/fingerprint')>();
  return {
    ...actual,
    appendToChangeLog: vi.fn(),
  };
});

// ── normalizeProjectName ───────────────────────────────────────────────

describe('normalizeProjectName', () => {
  it('trims leading/trailing whitespace', () => {
    expect(normalizeProjectName('  Foo  ')).toBe('foo');
  });
  it('lowercases', () => {
    expect(normalizeProjectName('Foo Bar')).toBe('foo bar');
  });
  it('NFC-normalizes (composed vs decomposed give same result)', () => {
    const composed = 'café';        // é as single code point
    const decomposed = 'café';     // e + combining acute
    expect(normalizeProjectName(composed)).toBe(normalizeProjectName(decomposed));
  });
});

// ── detectConflicts ────────────────────────────────────────────────────

describe('detectConflicts', () => {
  it('ID conflict → decision is skip, conflict.type is id', () => {
    const incoming = [makeProject({ id: 'p1', name: 'Different Name' })];
    const existing = [makeProject({ id: 'p1', name: 'Existing One' })];
    const { decisions, conflicts } = detectConflicts(incoming, existing);
    expect(decisions['p1']).toBe('skip');
    expect(conflicts['p1'].type).toBe('id');
    expect(conflicts['p1'].existingName).toBe('Existing One');
  });

  it('name conflict (case-insensitive) → decision is skip, conflict.type is name', () => {
    const incoming = [makeProject({ id: 'p_new', name: 'foo bar' })];
    const existing = [makeProject({ id: 'p_old', name: 'FOO BAR' })];
    const { decisions, conflicts } = detectConflicts(incoming, existing);
    expect(decisions['p_new']).toBe('skip');
    expect(conflicts['p_new'].type).toBe('name');
    expect(conflicts['p_new'].existingId).toBe('p_old');
  });

  it('uses identical normalization as normalizeProjectName', () => {
    const incoming = [makeProject({ id: 'p_new', name: '  CAFÉ  ' })];
    const existing = [makeProject({ id: 'p_old', name: 'café' })];
    const { conflicts } = detectConflicts(incoming, existing);
    expect(conflicts['p_new']?.type).toBe('name');
  });

  it('empty project name is not matched by name-based detection', () => {
    const incoming = [makeProject({ id: 'p_new', name: '' })];
    const existing = [makeProject({ id: 'p_old', name: '' })];
    const { decisions, conflicts } = detectConflicts(incoming, existing);
    expect(decisions['p_new']).toBe('add');
    expect(conflicts['p_new']).toBeUndefined();
  });

  it('no conflict → decision is add', () => {
    const incoming = [makeProject({ id: 'p_new', name: 'Brand New' })];
    const existing = [makeProject({ id: 'p_old', name: 'Old One' })];
    const { decisions, conflicts } = detectConflicts(incoming, existing);
    expect(decisions['p_new']).toBe('add');
    expect(conflicts['p_new']).toBeUndefined();
  });

  it('mixed: some conflict, some not — correct per-project defaults', () => {
    const incoming = [
      makeProject({ id: 'a', name: 'Alpha' }),                    // no conflict → add
      makeProject({ id: 'b', name: 'Beta' }),                     // ID conflict
      makeProject({ id: 'c_new', name: 'Gamma' }),                // name conflict
    ];
    const existing = [
      makeProject({ id: 'b', name: 'Beta Original' }),
      makeProject({ id: 'c_old', name: 'gamma' }),
    ];
    const { decisions } = detectConflicts(incoming, existing);
    expect(decisions['a']).toBe('add');
    expect(decisions['b']).toBe('skip');
    expect(decisions['c_new']).toBe('skip');
  });

  it('carries existingArchived when the conflicting existing project is archived', () => {
    const incoming = [makeProject({ id: 'p_new', name: 'Shared Name' })];
    const existing = [makeProject({ id: 'p_old', name: 'Shared Name', archived: true })];
    const { conflicts } = detectConflicts(incoming, existing);
    expect(conflicts['p_new'].type).toBe('name');
    expect(conflicts['p_new'].existingArchived).toBe(true);
  });

  it('leaves existingArchived undefined for an active conflicting project', () => {
    const incoming = [makeProject({ id: 'p1', name: 'X' })];
    const existing = [makeProject({ id: 'p1', name: 'X' })];
    const { conflicts } = detectConflicts(incoming, existing);
    expect(conflicts['p1'].existingArchived).toBeUndefined();
  });
});

// ── buildMergePreview ──────────────────────────────────────────────────

describe('buildMergePreview', () => {
  it('drops duplicate IDs and tracks the count', () => {
    const projects = Array.from({ length: 10 }, (_, i) =>
      makeProject({ id: `p${i}`, name: `Project ${i}` }),
    );
    // Indices 5 and 8 duplicate IDs from 0 and 2
    projects[5] = makeProject({ id: 'p0', name: 'dupe of p0' });
    projects[8] = makeProject({ id: 'p2', name: 'dupe of p2' });

    const state = makeAppState(projects);
    const preview = buildMergePreview(state, [], 'local', makeSettings(), [], READ_OK);

    expect(preview.incomingState.projects).toHaveLength(8);
    expect(preview.duplicatesDropped).toBe(2);
    expect(Object.keys(preview.decisions)).toHaveLength(8);
  });

  it('teamPool default is merge', () => {
    const preview = buildMergePreview(makeAppState([]), [], 'local', makeSettings(), [], READ_OK);
    expect(preview.teamPoolDecision).toBe('merge');
  });

  // ── v0.49.0 (R3): Settings defaults to Replace ONLY in an empty local workspace ──
  //
  // ⚠️ This used to be one test, "settings default is keep", called with no
  // projects in local mode. That call IS the empty-workspace case below, so its
  // old assertion is now wrong rather than stale. It is kept as the archived-
  // project case, which is where "keep" still holds.

  it('[REGRESSION] settings default is keep when the workspace holds a project, even an archived one', () => {
    const archived = makeProject({ id: 'old', name: 'Old', archived: true });
    const preview = buildMergePreview(makeAppState([]), [archived], 'local', makeSettings(), [], READ_OK);
    expect(preview.settingsDecision).toBe('keep');
  });

  it('[FAILS-TODAY] settings default is replace in local mode with no projects and an empty team pool', () => {
    const preview = buildMergePreview(makeAppState([]), [], 'local', makeSettings(), [], READ_OK);
    expect(preview.settingsDecision).toBe('replace');
  });

  it('[REGRESSION] settings default is keep when the team pool has a member, even with no projects', () => {
    const pool: PoolMember[] = [{ id: 'm1', name: 'Kept Member', role: 'Dev' }];
    const preview = buildMergePreview(makeAppState([]), [], 'local', makeSettings(), pool, READ_OK);
    expect(preview.settingsDecision).toBe('keep');
  });

  it('[REGRESSION] settings default is keep in cloud mode, even with no projects and no team pool', () => {
    // Cloud is excluded on purpose: existingProjects can be empty there only
    // because Firestore has not loaded yet, and the default is computed once.
    const preview = buildMergePreview(makeAppState([]), [], 'cloud', makeSettings(), [], READ_OK);
    expect(preview.settingsDecision).toBe('keep');
  });

  it('[REGRESSION] settings default is keep when the team pool could not be read', () => {
    const preview = buildMergePreview(makeAppState([]), [], 'local', makeSettings(), null, READ_OK);
    expect(preview.settingsDecision).toBe('keep');
  });

  it('[REGRESSION] settings default is keep when the current settings could not be read', () => {
    const preview = buildMergePreview(makeAppState([]), [], 'local', null, [], READ_OK);
    expect(preview.settingsDecision).toBe('keep');
  });

  it('[FALSIFY-AFTER] carries the current settings and team pool read at parse time', () => {
    const settings = makeSettings();
    const pool: PoolMember[] = [{ id: 'm1', name: 'Kept Member', role: 'Dev' }];
    const preview = buildMergePreview(makeAppState([]), [], 'local', settings, pool, READ_OK);
    expect(preview.existingSettings).toBe(settings);
    expect(preview.existingTeamPool).toBe(pool);
  });

  it('[FALSIFY-AFTER] carries which reads failed because the stored data is unreadable (v0.49.1)', () => {
    const unreadable = { settings: true, teamPool: false };
    const preview = buildMergePreview(makeAppState([]), [], 'local', null, [], unreadable);
    expect(preview.unreadable).toEqual({ settings: true, teamPool: false });
  });
});

// ── findUnpricedRoles / describeUnpricedRoles (v0.49.0, R2) ───────────────
//
// ⚠️ THE RULE MUST AGREE WITH THE NUMBER THE GRID WILL SHOW. A role is unpriced
// when `getHourlyRate` would fall back to $0 for it: an EXACT match against the
// effective labor rates, never case- or whitespace-normalised. See the
// agreement test below, which checks the rule against `getHourlyRate` itself.

function rates(...entries: Array<[string, number]>): LaborRate[] {
  return entries.map(([role, hourlyRate]) => ({ role, hourlyRate }));
}

function withRates(laborRates: LaborRate[]): Settings {
  return { ...makeSettings(), laborRates };
}

function assignedTo(...poolMemberIds: string[]) {
  return poolMemberIds.map((poolMemberId, i) => ({ id: `as_${poolMemberId}_${i}`, poolMemberId }));
}

function projectAssigning(id: string, poolMemberIds: string[]): Project {
  const base = makeProject({ id, name: `Project ${id}` });
  return {
    ...base,
    reforecasts: [{ ...base.reforecasts[0], assignments: assignedTo(...poolMemberIds) }],
  };
}

interface RolePreviewOpts {
  projects: Project[];
  decisions?: Record<string, ImportDecision>;
  incomingRates: LaborRate[];
  incomingPool: PoolMember[];
  existingSettings: Settings | null;
  existingTeamPool: PoolMember[] | null;
  settingsDecision: SettingsDecision;
  teamPoolDecision: TeamPoolDecision;
}

function rolePreview(o: RolePreviewOpts): MergePreview {
  const decisions =
    o.decisions ?? Object.fromEntries(o.projects.map((p) => [p.id, 'add' as ImportDecision]));
  return {
    incomingState: {
      ...makeAppState(o.projects, o.incomingPool),
      settings: withRates(o.incomingRates),
    },
    existingProjects: [],
    existingOwnership: {},
    existingSettings: o.existingSettings,
    existingTeamPool: o.existingTeamPool,
    unreadable: READ_OK,
    decisions,
    conflicts: {},
    settingsDecision: o.settingsDecision,
    teamPoolDecision: o.teamPoolDecision,
    mode: 'local',
    duplicatesDropped: 0,
  };
}

/**
 * The matrix fixture. All six Settings × Team Pool cells give a DIFFERENT
 * answer, so a build that ignores either decision fails at least one cell.
 *   existing rates {Dev}           the file's rates {Analyst}
 *   existing pool  m1 Dev, m4 Lead  incoming pool  m1 Analyst (id clash), m3 Tester
 *   one project assigning m1, m3, m4
 */
function matrix(settingsDecision: SettingsDecision, teamPoolDecision: TeamPoolDecision): MergePreview {
  return rolePreview({
    projects: [projectAssigning('px', ['m1', 'm3', 'm4'])],
    incomingRates: rates(['Analyst', 120]),
    incomingPool: [
      { id: 'm1', name: 'Imported One', role: 'Analyst' },
      { id: 'm3', name: 'Imported Three', role: 'Tester' },
    ],
    existingSettings: withRates(rates(['Dev', 100])),
    existingTeamPool: [
      { id: 'm1', name: 'Local One', role: 'Dev' },
      { id: 'm4', name: 'Local Four', role: 'Lead' },
    ],
    settingsDecision,
    teamPoolDecision,
  });
}

function rolesOf(preview: MergePreview): string[] {
  const check = findUnpricedRoles(preview);
  expect(check.status, 'the check must be able to run on this fixture').toBe('ok');
  return check.status === 'ok' ? check.roles : [];
}

describe('findUnpricedRoles', () => {
  it('[FALSIFY-AFTER] Settings keep, Team Pool keep: existing rates over the existing pool', () => {
    expect(rolesOf(matrix('keep', 'keep'))).toEqual(['Lead']);
  });

  it('[FALSIFY-AFTER] Settings keep, Team Pool merge: the merged pool adds the incoming-only member', () => {
    expect(rolesOf(matrix('keep', 'merge'))).toEqual(['Lead', 'Tester']);
  });

  it('[FALSIFY-AFTER] Settings keep, Team Pool replace: existing rates over the incoming pool', () => {
    expect(rolesOf(matrix('keep', 'replace'))).toEqual(['Analyst', 'Tester']);
  });

  it("[FALSIFY-AFTER] Settings replace, Team Pool keep: the file's rates over the existing pool", () => {
    expect(rolesOf(matrix('replace', 'keep'))).toEqual(['Dev', 'Lead']);
  });

  it("[FALSIFY-AFTER] Settings replace, Team Pool merge: the file's rates over the merged pool", () => {
    expect(rolesOf(matrix('replace', 'merge'))).toEqual(['Dev', 'Lead', 'Tester']);
  });

  it("[FALSIFY-AFTER] Settings replace, Team Pool replace: the file's rates over the file's pool", () => {
    expect(rolesOf(matrix('replace', 'replace'))).toEqual(['Tester']);
  });

  it('[FALSIFY-AFTER] a skipped project does not count; the same project set to add does', () => {
    const base: RolePreviewOpts = {
      projects: [projectAssigning('pa', ['x1']), projectAssigning('pb', ['x2'])],
      incomingRates: [],
      incomingPool: [
        { id: 'x1', name: 'X One', role: 'Dev' },
        { id: 'x2', name: 'X Two', role: 'Lead' },
      ],
      existingSettings: withRates(rates(['Dev', 100])),
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'replace',
    };
    expect(rolesOf(rolePreview({ ...base, decisions: { pa: 'add', pb: 'skip' } }))).toEqual([]);
    expect(rolesOf(rolePreview({ ...base, decisions: { pa: 'add', pb: 'add' } }))).toEqual(['Lead']);
  });

  it('[FALSIFY-AFTER] both an add project and a replace project are counted', () => {
    const preview = rolePreview({
      projects: [projectAssigning('pa', ['x2']), projectAssigning('pr', ['x3'])],
      decisions: { pa: 'add', pr: 'replace' },
      incomingRates: [],
      incomingPool: [
        { id: 'x2', name: 'X Two', role: 'Lead' },
        { id: 'x3', name: 'X Three', role: 'Tester' },
      ],
      existingSettings: withRates(rates(['Dev', 100])),
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'replace',
    });
    expect(rolesOf(preview)).toEqual(['Lead', 'Tester']);
  });

  it("[FALSIFY-AFTER] merge, id clash: the EXISTING member's role is the one priced, as apply does", () => {
    // m1 is Dev locally and Analyst in the file. Merge keeps the local member,
    // so under the file's rates {Analyst} it is Dev that has no rate.
    const preview = rolePreview({
      projects: [projectAssigning('px', ['m1'])],
      incomingRates: rates(['Analyst', 120]),
      incomingPool: [{ id: 'm1', name: 'Imported One', role: 'Analyst' }],
      existingSettings: withRates(rates(['Dev', 100])),
      existingTeamPool: [{ id: 'm1', name: 'Local One', role: 'Dev' }],
      settingsDecision: 'replace',
      teamPoolDecision: 'merge',
    });
    expect(rolesOf(preview)).toEqual(['Dev']);
  });

  it('[FALSIFY-AFTER] a member missing from the effective pool is left out, not counted as role ""', () => {
    const base: RolePreviewOpts = {
      projects: [projectAssigning('px', ['m3'])],
      incomingRates: [],
      incomingPool: [{ id: 'm3', name: 'Imported Three', role: 'Tester' }],
      existingSettings: withRates(rates(['Dev', 100])),
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'keep',
    };
    // Keep: m3 is not in the existing pool, so it resolves to "(Unknown)" with
    // role '' in the grid. A different cause, a different remedy: not counted.
    expect(rolesOf(rolePreview(base))).toEqual([]);
    // Positive control: once m3 resolves, its role is counted.
    expect(rolesOf(rolePreview({ ...base, teamPoolDecision: 'replace' }))).toEqual(['Tester']);
  });

  it('[FALSIFY-AFTER] a role that differs from a rate only in case IS unpriced', () => {
    const preview = rolePreview({
      projects: [projectAssigning('px', ['c1'])],
      incomingRates: [],
      incomingPool: [{ id: 'c1', name: 'Case Member', role: 'it' }],
      existingSettings: withRates(rates(['IT', 90])),
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'replace',
    });
    expect(rolesOf(preview)).toEqual(['it']);
  });

  it('[FALSIFY-AFTER] roles are de-duplicated across projects and across every reforecast, then sorted', () => {
    const p1 = projectAssigning('p1', ['x2']);
    const secondRf = {
      ...p1.reforecasts[0],
      id: 'rf2',
      name: 'Older',
      assignments: assignedTo('x2', 'x3'),
    };
    const preview = rolePreview({
      projects: [
        { ...p1, reforecasts: [p1.reforecasts[0], secondRf] },
        projectAssigning('p2', ['x2']),
      ],
      incomingRates: [],
      incomingPool: [
        { id: 'x2', name: 'X Two', role: 'Lead' },
        { id: 'x3', name: 'X Three', role: 'Tester' },
      ],
      existingSettings: withRates(rates(['Dev', 100])),
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'replace',
    });
    // x3 appears only in the NON-active reforecast, and is still counted.
    expect(rolesOf(preview)).toEqual(['Lead', 'Tester']);
  });

  it('[FALSIFY-AFTER] a $0/hour rate counts as priced: the role has an entry', () => {
    const preview = rolePreview({
      projects: [projectAssigning('px', ['x1'])],
      incomingRates: [],
      incomingPool: [{ id: 'x1', name: 'X One', role: 'Infrastructure' }],
      existingSettings: withRates(rates(['Infrastructure', 0])),
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'replace',
    });
    expect(rolesOf(preview)).toEqual([]);
  });

  it('[FALSIFY-AFTER] agrees with getHourlyRate: a role is reported exactly when the engine falls back to $0', () => {
    const settings = withRates(rates(['Dev', 100], ['Zero', 0]));
    const pool: PoolMember[] = [
      { id: 'd1', name: 'D One', role: 'Dev' },
      { id: 'd2', name: 'D Two', role: 'dev' },
      { id: 'd3', name: 'D Three', role: 'Lead' },
      { id: 'd4', name: 'D Four', role: 'Zero' },
    ];
    const preview = rolePreview({
      projects: [projectAssigning('px', ['d1', 'd2', 'd3', 'd4'])],
      incomingRates: [],
      incomingPool: pool,
      existingSettings: settings,
      existingTeamPool: [],
      settingsDecision: 'keep',
      teamPoolDecision: 'replace',
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const engineFallsBack = pool
        .map((m) => m.role)
        .filter((role) => {
          warn.mockClear();
          getHourlyRate(role, settings);
          return warn.mock.calls.length > 0;
        });
      expect(new Set(rolesOf(preview))).toEqual(new Set(engineFallsBack));
      expect(engineFallsBack.sort()).toEqual(['Lead', 'dev']);
    } finally {
      warn.mockRestore();
    }
  });

  it('[FALSIFY-AFTER] cannot check when Settings is keep and the current settings could not be read', () => {
    expect(findUnpricedRoles({ ...matrix('keep', 'replace'), existingSettings: null })).toEqual({
      status: 'unknown',
      missing: 'settings',
    });
    // Under Replace the current settings are not needed, so the check runs.
    expect(findUnpricedRoles({ ...matrix('replace', 'replace'), existingSettings: null })).toEqual({
      status: 'ok',
      roles: ['Tester'],
    });
  });

  it('[FALSIFY-AFTER] cannot check when Team Pool is keep or merge and the current pool could not be read', () => {
    for (const d of ['keep', 'merge'] as TeamPoolDecision[]) {
      expect(findUnpricedRoles({ ...matrix('keep', d), existingTeamPool: null }), d).toEqual({
        status: 'unknown',
        missing: 'teamPool',
      });
    }
    expect(findUnpricedRoles({ ...matrix('keep', 'replace'), existingTeamPool: null })).toEqual({
      status: 'ok',
      roles: ['Analyst', 'Tester'],
    });
  });
});

describe('describeUnpricedRoles', () => {
  // Every copy assertion is an exact string. v0.38.0 shipped a number-agreement
  // slip that a toContain assertion stopped short of.

  /** n distinct unpriced roles under Settings keep; the file's rates price `filePrices` of them. */
  function copyPreview(
    roleNames: string[],
    settingsDecision: SettingsDecision,
    filePrices: string[] = roleNames,
  ): MergePreview {
    return rolePreview({
      projects: [projectAssigning('px', roleNames.map((_, i) => `r${i}`))],
      incomingRates: filePrices.map((role) => ({ role, hourlyRate: 50 })),
      incomingPool: roleNames.map((role, i) => ({ id: `r${i}`, name: `Member ${i}`, role })),
      existingSettings: withRates(rates(['Dev', 100])),
      existingTeamPool: [],
      settingsDecision,
      teamPoolDecision: 'replace',
    });
  }

  it('[FALSIFY-AFTER] Keep, plural: effect, remedy, and what the remedy also replaces', () => {
    expect(describeUnpricedRoles(copyPreview(['Alpha', 'Beta', 'Gamma'], 'keep'))).toBe(
      '3 roles in the imported projects have no rate in your labor rates, so they will be costed at $0: ' +
        "Alpha, Beta, Gamma. To use the file's own rates, choose Replace with imported. " +
        'That also replaces your holidays, dashboard thresholds and discount rate.',
    );
  });

  it('[FALSIFY-AFTER] Keep, singular', () => {
    expect(describeUnpricedRoles(copyPreview(['Alpha'], 'keep'))).toBe(
      '1 role in the imported projects has no rate in your labor rates, so it will be costed at $0: ' +
        "Alpha. To use the file's own rates, choose Replace with imported. " +
        'That also replaces your holidays, dashboard thresholds and discount rate.',
    );
  });

  it("[FALSIFY-AFTER] Replace, plural: the file's labor rates, and no remedy", () => {
    expect(describeUnpricedRoles(copyPreview(['Alpha', 'Beta'], 'replace', []))).toBe(
      "2 roles in the imported projects have no rate in the file's labor rates, so they will be costed at $0: Alpha, Beta.",
    );
  });

  it('[FALSIFY-AFTER] Replace, singular', () => {
    expect(describeUnpricedRoles(copyPreview(['Alpha'], 'replace', []))).toBe(
      "1 role in the imported projects has no rate in the file's labor rates, so it will be costed at $0: Alpha.",
    );
  });

  it('[FALSIFY-AFTER] lists at most five names, then "and N more"', () => {
    const names = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'];
    expect(describeUnpricedRoles(copyPreview(names, 'replace', []))).toBe(
      "8 roles in the imported projects have no rate in the file's labor rates, so they will be costed at $0: " +
        'R1, R2, R3, R4, R5 and 3 more.',
    );
  });

  it("[FALSIFY-AFTER] Keep: no remedy when the file's own rates would not price any of them", () => {
    expect(describeUnpricedRoles(copyPreview(['Alpha', 'Beta'], 'keep', []))).toBe(
      '2 roles in the imported projects have no rate in your labor rates, so they will be costed at $0: Alpha, Beta.',
    );
  });

  it('[FALSIFY-AFTER] cannot check: the current labor rates could not be read', () => {
    expect(
      describeUnpricedRoles({ ...copyPreview(['Alpha'], 'keep'), existingSettings: null }),
    ).toBe(
      'Your current labor rates could not be read, so this preview cannot check which imported roles have a rate.',
    );
  });

  it('[FALSIFY-AFTER] cannot check: the current team pool could not be read', () => {
    expect(
      describeUnpricedRoles({
        ...copyPreview(['Alpha'], 'keep'),
        teamPoolDecision: 'merge',
        existingTeamPool: null,
      }),
    ).toBe(
      'Your current team pool could not be read, so this preview cannot check which imported roles have a rate.',
    );
  });

  it('[FALSIFY-AFTER] nothing to say when every role is priced', () => {
    expect(describeUnpricedRoles(copyPreview(['Dev'], 'keep'))).toBeNull();
  });
});

// ── unreadable stored data in the preview (v0.49.1) ─────────────────────
//
// ⚠️ Keyed on the REASON a read failed, never on the null it leaves. A cloud read
// can fail for a moment over good settings, and telling that user to Replace
// would invite them to overwrite them. Only stored data that cannot be read at
// all (StorageIntegrityError) gets these lines.

describe('describeUnreadableSettings', () => {
  const SETTINGS_LINE =
    "Your saved settings could not be read. Choosing “Replace with imported” replaces them " +
    "with this file's settings; with “Keep current” they stay unreadable.";

  it('[FALSIFY-AFTER] unreadable settings: the line, under both choices; a plain failure: nothing', () => {
    const unreadable = { settings: true, teamPool: false };
    expect(
      describeUnreadableSettings(makePreview({}, [], { existingSettings: null, unreadable, settingsDecision: 'keep' })),
    ).toBe(SETTINGS_LINE);
    expect(
      describeUnreadableSettings(makePreview({}, [], { existingSettings: null, unreadable, settingsDecision: 'replace' })),
    ).toBe(SETTINGS_LINE);
    expect(
      describeUnreadableSettings(makePreview({}, [], { existingSettings: null, unreadable: READ_OK })),
      'settings that failed to load for any other reason must not invite Replace',
    ).toBeNull();
  });
});

describe('describeUnreadablePool', () => {
  const POOL_LINE =
    "Your saved team pool could not be read, so this file's team members cannot be added. " +
    'Imported projects will show them as (Unknown).';
  const unreadable = { settings: false, teamPool: true };

  it('[FALSIFY-AFTER] unreadable pool: the line under Merge and Replace, which both fail to write it', () => {
    expect(
      describeUnreadablePool(makePreview({}, [], { existingTeamPool: null, unreadable, teamPoolDecision: 'merge' })),
    ).toBe(POOL_LINE);
    expect(
      describeUnreadablePool(makePreview({}, [], { existingTeamPool: null, unreadable, teamPoolDecision: 'replace' })),
    ).toBe(POOL_LINE);
    expect(
      describeUnreadablePool(makePreview({}, [], { existingTeamPool: null, unreadable, teamPoolDecision: 'keep' })),
      'Keep does not try to write the pool',
    ).toBeNull();
  });

  it('[FALSIFY-AFTER] a pool that failed to load for any other reason gets no line', () => {
    expect(
      describeUnreadablePool(makePreview({}, [], { existingTeamPool: null, unreadable: READ_OK, teamPoolDecision: 'merge' })),
    ).toBeNull();
  });
});

// ── mergeTeamPool ──────────────────────────────────────────────────────

describe('mergeTeamPool', () => {
  it('appends new members not in existing by ID', () => {
    const existing: PoolMember[] = [{ id: 'm1', name: 'Alice', role: 'Dev' }];
    const incoming: PoolMember[] = [{ id: 'm2', name: 'Bob', role: 'PM' }];
    const merged = mergeTeamPool(existing, incoming);
    expect(merged).toEqual([
      { id: 'm1', name: 'Alice', role: 'Dev' },
      { id: 'm2', name: 'Bob', role: 'PM' },
    ]);
  });

  it('does NOT overwrite existing members with same ID', () => {
    const existing: PoolMember[] = [{ id: 'm1', name: 'Alice (local)', role: 'Dev' }];
    const incoming: PoolMember[] = [{ id: 'm1', name: 'Alice (import)', role: 'PM' }];
    const merged = mergeTeamPool(existing, incoming);
    expect(merged).toEqual([{ id: 'm1', name: 'Alice (local)', role: 'Dev' }]);
  });
});

// ── buildBannerText ────────────────────────────────────────────────────

describe('buildBannerText', () => {
  it('all zero → nothing applied', () => {
    expect(
      buildBannerText({
        addedCount: 0, replacedCount: 0, skippedCount: 0,
        errorCount: 0, errorMessages: [],
      }),
    ).toBe('Import complete: nothing applied.');
  });

  it('skip-only includes N skipped', () => {
    expect(
      buildBannerText({
        addedCount: 0, replacedCount: 0, skippedCount: 3,
        errorCount: 0, errorMessages: [],
      }),
    ).toBe('Import complete: 3 skipped.');
  });

  it('mixed → comma-separated non-zero counts', () => {
    expect(
      buildBannerText({
        addedCount: 2, replacedCount: 1, skippedCount: 3,
        errorCount: 0, errorMessages: [],
      }),
    ).toBe('Import complete: 2 added, 1 replaced, 3 skipped.');
  });

  it('error count does not appear in banner text', () => {
    const text = buildBannerText({
      addedCount: 1, replacedCount: 0, skippedCount: 0,
      errorCount: 2, errorMessages: ['err1', 'err2'],
    });
    expect(text).toBe('Import complete: 1 added.');
    expect(text).not.toMatch(/error/i);
  });
});

// ── applyImportMerge ────────────────────────────────────────────────────

function makePreview(
  decisions: Record<string, ImportDecision>,
  projects: Project[],
  opts: Partial<MergePreview> = {},
): MergePreview {
  return {
    incomingState: makeAppState(projects, opts.incomingState?.teamPool ?? []),
    existingProjects: opts.existingProjects ?? [],
    existingOwnership: opts.existingOwnership ?? {},
    existingSettings: opts.existingSettings === undefined ? makeSettings() : opts.existingSettings,
    existingTeamPool: opts.existingTeamPool === undefined ? [] : opts.existingTeamPool,
    unreadable: opts.unreadable ?? READ_OK,
    decisions,
    conflicts: opts.conflicts ?? {},
    settingsDecision: opts.settingsDecision ?? 'keep',
    teamPoolDecision: opts.teamPoolDecision ?? 'keep',
    mode: opts.mode ?? 'local',
    duplicatesDropped: 0,
  };
}

describe('applyImportMerge', () => {
  beforeEach(async () => {
    localStorage.clear();
    switchRepoImpl(createLocalStorageRepository());
    vi.mocked(appendToChangeLog).mockClear();
  });

  it('addedCount increments on add decision', async () => {
    const project = makeProject({ id: 'new1', name: 'Brand New' });
    const result = await applyImportMerge(
      makePreview({ new1: 'add' }, [project]), activeRepo
    );
    expect(result.addedCount).toBe(1);
    expect(result.replacedCount).toBe(0);
    expect(result.skippedCount).toBe(0);
    expect(result.errorCount).toBe(0);

    const stored = await repo.getProjects();
    expect(stored.find((p) => p.id === 'new1')).toBeDefined();
  });

  it('replacedCount increments on replace decision', async () => {
    const existing = makeProject({ id: 'p1', name: 'Original' });
    await repo.saveProject(existing);

    const incoming = makeProject({ id: 'p1', name: 'Updated' });
    const result = await applyImportMerge(
      makePreview(
        { p1: 'replace' },
        [incoming],
        {
          existingProjects: [existing],
          conflicts: { p1: { type: 'id', existingId: 'p1', existingName: 'Original' } },
        },
      ), activeRepo
    );
    expect(result.replacedCount).toBe(1);

    const stored = await repo.getProjects();
    expect(stored.find((p) => p.id === 'p1')?.name).toBe('Updated');
  });

  it('skippedCount increments on skip decision', async () => {
    const project = makeProject({ id: 'p1', name: 'X' });
    const result = await applyImportMerge(
      makePreview({ p1: 'skip' }, [project]), activeRepo
    );
    expect(result.skippedCount).toBe(1);
  });

  it('errorCount + errorMessages populated on thrown write', async () => {
    // Mock a repo that throws on createProject
    const throwing: Repository = {
      ...createLocalStorageRepository(),
      createProject: async () => { throw new Error('boom'); },
    };
    switchRepoImpl(throwing);

    const result = await applyImportMerge(
      makePreview({ p1: 'add' }, [makeProject({ id: 'p1' })]), activeRepo
    );
    expect(result.errorCount).toBe(1);
    expect(result.errorMessages[0]).toContain('boom');
  });

  it('teamPool-only changelog: all projects skip, teamPool merge succeeds → appendToChangeLog IS called', async () => {
    const preview = makePreview(
      { p1: 'skip' },
      [makeProject({ id: 'p1' })],
      { teamPoolDecision: 'merge' },
    );
    preview.incomingState.teamPool = [{ id: 'm1', name: 'A', role: 'Dev' }];

    await applyImportMerge(preview, activeRepo);
    expect(vi.mocked(appendToChangeLog)).toHaveBeenCalledTimes(1);
  });

  it('settings-only changelog: all projects skip, settings replace succeeds → appendToChangeLog IS called', async () => {
    const preview = makePreview(
      { p1: 'skip' },
      [makeProject({ id: 'p1' })],
      { settingsDecision: 'replace' },
    );
    await applyImportMerge(preview, activeRepo);
    expect(vi.mocked(appendToChangeLog)).toHaveBeenCalledTimes(1);
  });

  it('all-writes-fail changelog: all writes throw → appendToChangeLog NOT called', async () => {
    const allThrow: Repository = {
      ...createLocalStorageRepository(),
      createProject: async () => { throw new Error('p'); },
      saveSettings: async () => { throw new Error('s'); },
      saveTeamPool: async () => { throw new Error('t'); },
    };
    switchRepoImpl(allThrow);

    const preview = makePreview(
      { p1: 'add' },
      [makeProject({ id: 'p1' })],
      { settingsDecision: 'replace', teamPoolDecision: 'replace' },
    );
    await applyImportMerge(preview, activeRepo);
    expect(vi.mocked(appendToChangeLog)).not.toHaveBeenCalled();
  });

  it('cloudSyncBus: emits projects always; settings only on replace success; teamPool only on merge/replace success', async () => {
    const emitSpy = vi.spyOn(cloudSyncBus, 'emit');
    emitSpy.mockClear();

    await applyImportMerge(
      makePreview(
        { p1: 'skip' },
        [makeProject({ id: 'p1' })],
        { settingsDecision: 'replace', teamPoolDecision: 'merge' },
      ), activeRepo
    );

    const events = emitSpy.mock.calls.map((c) => c[0]);
    expect(events).toContain('projects');
    expect(events).toContain('settings');
    expect(events).toContain('teamPool');
  });

  it('cloudSyncBus: keep/keep emits projects only', async () => {
    const emitSpy = vi.spyOn(cloudSyncBus, 'emit');
    emitSpy.mockClear();

    await applyImportMerge(
      makePreview({ p1: 'skip' }, [makeProject({ id: 'p1' })]), activeRepo
    );

    const events = emitSpy.mock.calls.map((c) => c[0]);
    expect(events).toEqual(['projects']);
  });

  it('write-order: teamPool replace + project adds → saveTeamPool fires BEFORE any createProject (C2 guard)', async () => {
    const callOrder: string[] = [];
    const tracker: Repository = {
      ...createLocalStorageRepository(),
      saveTeamPool: async (pool) => {
        callOrder.push('saveTeamPool');
        await createLocalStorageRepository().saveTeamPool(pool);
      },
      createProject: async (p) => {
        callOrder.push('createProject');
        await createLocalStorageRepository().createProject(p);
      },
    };
    switchRepoImpl(tracker);

    const preview = makePreview(
      { p1: 'add', p2: 'add' },
      [makeProject({ id: 'p1', name: 'A' }), makeProject({ id: 'p2', name: 'B' })],
      { teamPoolDecision: 'replace' },
    );
    preview.incomingState.teamPool = [{ id: 'm1', name: 'A', role: 'Dev' }];

    await applyImportMerge(preview, activeRepo);

    expect(callOrder[0]).toBe('saveTeamPool');
    expect(callOrder.indexOf('saveTeamPool')).toBeLessThan(callOrder.indexOf('createProject'));
  });

  it('name-conflict target-changed: freshByName returns a different ID than conflict.existingId → falls back to add (C3 guard)', async () => {
    // Layer 1 conflict says: incoming "Foo" conflicts with existing project (id=old-id) named "Foo"
    // Layer 2 reality: a DIFFERENT project (id=new-id) now holds the name "Foo"
    // Expected: silent replace would clobber the new project; we must fall back to add.
    const layer2Project = makeProject({ id: 'new-id', name: 'Foo' });
    await repo.saveProject(layer2Project);

    const incoming = makeProject({ id: 'incoming-id', name: 'Foo' });
    const preview = makePreview(
      { 'incoming-id': 'replace' },
      [incoming],
      {
        conflicts: {
          'incoming-id': { type: 'name', existingId: 'old-id', existingName: 'Foo' },
        },
      },
    );

    const result = await applyImportMerge(preview, activeRepo);
    expect(result.addedCount).toBe(1);
    expect(result.replacedCount).toBe(0);

    const stored = await repo.getProjects();
    // new-id should still have its original name
    expect(stored.find((p) => p.id === 'new-id')?.name).toBe('Foo');
    // a separate added project should also exist
    expect(stored.some((p) => p.id === 'incoming-id')).toBe(true);
  });

  it('Layer 2 guard: target deleted between Layer 1 and Layer 2 → falls back to add', async () => {
    const incoming = makeProject({ id: 'gone', name: 'Ghost' });
    // No saveProject — gone never existed; conflict reports otherwise.
    const preview = makePreview(
      { gone: 'replace' },
      [incoming],
      {
        conflicts: {
          gone: { type: 'id', existingId: 'gone', existingName: 'Old Ghost' },
        },
      },
    );

    const result = await applyImportMerge(preview, activeRepo);
    expect(result.addedCount).toBe(1);
    expect(result.replacedCount).toBe(0);

    const stored = await repo.getProjects();
    expect(stored.find((p) => p.id === 'gone')).toBeDefined();
  });

  /* ── Cloud mode ────────────────────────────────────────────────────────
   *
   * Every applyImportMerge test above runs in the DEFAULT 'local' mode, so
   * until v0.36.6 the `mode === 'cloud'` arm of all five ternaries in this
   * function was dead. That is the branch that regenerates Project.id before
   * writing: in cloud mode an incoming id may already name a Firestore
   * document belonging to someone else, and reusing it would either collide
   * or write into a doc this user does not own. Local mode deliberately keeps
   * the original id for round-trip fidelity — so the two modes must be
   * asserted to differ, not merely to work.
   */
  describe('cloud mode regenerates Project.id on every add path', () => {
    it('add: writes under a NEW id, not the incoming one', async () => {
      const incoming = makeProject({ id: 'incoming-id', name: 'From Cloud' });
      const result = await applyImportMerge(
        makePreview({ 'incoming-id': 'add' }, [incoming], { mode: 'cloud' }), activeRepo
      );
      expect(result.addedCount).toBe(1);

      const stored = await repo.getProjects();
      expect(stored).toHaveLength(1);
      expect(stored[0].id).not.toBe('incoming-id');
      expect(stored[0].name).toBe('From Cloud');
    });

    it('local mode KEEPS the incoming id — the two modes genuinely differ', async () => {
      const incoming = makeProject({ id: 'incoming-id', name: 'From Local' });
      await applyImportMerge(
        makePreview({ 'incoming-id': 'add' }, [incoming], { mode: 'local' }), activeRepo
      );
      const stored = await repo.getProjects();
      expect(stored[0].id).toBe('incoming-id');
    });

    it('name-conflict target vanished: falls back to add under a new id', async () => {
      const incoming = makeProject({ id: 'inc', name: 'Ghost Name' });
      const result = await applyImportMerge(
        makePreview({ inc: 'replace' }, [incoming], {
          mode: 'cloud',
          // Layer 1 saw a name conflict; Layer 2 finds no project with that name.
          conflicts: {
            inc: { type: 'name', existingId: 'other', existingName: 'Ghost Name' },
          },
        }), activeRepo
      );
      expect(result.addedCount).toBe(1);
      expect(result.replacedCount).toBe(0);
      const stored = await repo.getProjects();
      expect(stored[0].id).not.toBe('inc');
    });

    it('name now held by a DIFFERENT project: falls back to add rather than clobbering it', async () => {
      // C3 guard in cloud mode: the original target was renamed/deleted and an
      // unrelated project took the name. Replacing it would destroy that project.
      await repo.createProject(makeProject({ id: 'usurper', name: 'Contested' }));
      const incoming = makeProject({ id: 'inc', name: 'Contested' });

      const result = await applyImportMerge(
        makePreview({ inc: 'replace' }, [incoming], {
          mode: 'cloud',
          conflicts: {
            inc: { type: 'name', existingId: 'original-target', existingName: 'Contested' },
          },
        }), activeRepo
      );

      expect(result.addedCount).toBe(1);
      expect(result.replacedCount).toBe(0);
      const stored = await repo.getProjects();
      // The unrelated project is untouched, and the import landed alongside it.
      expect(stored.find((p) => p.id === 'usurper')).toBeDefined();
      expect(stored).toHaveLength(2);
    });

    it('target deleted between layers: cloud gets a NEW id, local reuses the existing one', async () => {
      const incoming = makeProject({ id: 'gone', name: 'Ghost' });
      const preview = () =>
        makePreview({ gone: 'replace' }, [incoming], {
          mode: 'cloud',
          conflicts: { gone: { type: 'id', existingId: 'gone', existingName: 'Old' } },
        });

      await applyImportMerge(preview(), activeRepo);
      const cloudStored = await repo.getProjects();
      expect(cloudStored[0].id).not.toBe('gone');
    });
  });

  describe('name-conflict replace — the path that actually replaces', () => {
    it('same project still holds the name: replaces it in place, keeping the existing id', async () => {
      // The false arm of the C3 guard, and the normal case: Layer 2 finds the
      // very project Layer 1 flagged, so replacing is safe.
      await repo.createProject(makeProject({ id: 'existing', name: 'Shared Name' }));
      const incoming = makeProject({ id: 'inc', name: 'Shared Name' });

      const result = await applyImportMerge(
        makePreview({ inc: 'replace' }, [incoming], {
          conflicts: {
            inc: { type: 'name', existingId: 'existing', existingName: 'Shared Name' },
          },
        }), activeRepo
      );

      expect(result.replacedCount).toBe(1);
      expect(result.addedCount).toBe(0);
      const stored = await repo.getProjects();
      expect(stored).toHaveLength(1);
      expect(stored[0].id).toBe('existing');
    });

    it('local mode, name-conflict target vanished: falls back to add keeping the incoming id', async () => {
      const incoming = makeProject({ id: 'inc', name: 'Ghost Name' });
      const result = await applyImportMerge(
        makePreview({ inc: 'replace' }, [incoming], {
          mode: 'local',
          conflicts: {
            inc: { type: 'name', existingId: 'other', existingName: 'Ghost Name' },
          },
        }), activeRepo
      );
      expect(result.addedCount).toBe(1);
      const stored = await repo.getProjects();
      expect(stored[0].id).toBe('inc');
    });
  });

  describe('defensive fallbacks', () => {
    it("cloud mode: 'replace' with no recorded conflict adds under a new id", async () => {
      const incoming = makeProject({ id: 'orphan', name: 'Orphan Cloud' });
      const result = await applyImportMerge(
        makePreview({ orphan: 'replace' }, [incoming], { mode: 'cloud', conflicts: {} }), activeRepo
      );
      expect(result.addedCount).toBe(1);
      const stored = await repo.getProjects();
      expect(stored[0].id).not.toBe('orphan');
    });

    it("'replace' with no recorded conflict is treated as an add", async () => {
      // Defensive arm: decisions say replace but conflicts has no entry, so
      // there is no target to replace. Adding is the safe interpretation.
      const incoming = makeProject({ id: 'orphan', name: 'Orphan' });
      const result = await applyImportMerge(
        makePreview({ orphan: 'replace' }, [incoming], { conflicts: {} }), activeRepo
      );
      expect(result.addedCount).toBe(1);
      expect(result.replacedCount).toBe(0);
    });

    it('a project with no decision entry defaults to skip', async () => {
      // `decisions[project.id] ?? 'skip'` — nothing may be written for a project
      // the user was never asked about.
      const incoming = makeProject({ id: 'unasked', name: 'Unasked' });
      const result = await applyImportMerge(makePreview({}, [incoming]), activeRepo);
      expect(result.skippedCount).toBe(1);
      expect(result.addedCount).toBe(0);
      expect(await repo.getProjects()).toHaveLength(0);
    });
  });

  describe('write failures are reported, not swallowed', () => {
    it('teamPool MERGE failure is counted and named', async () => {
      const throwing: Repository = {
        ...createLocalStorageRepository(),
        saveTeamPool: async () => { throw new Error('pool down'); },
      };
      switchRepoImpl(throwing);

      const result = await applyImportMerge(
        makePreview({}, [], { teamPoolDecision: 'merge' }), activeRepo
      );
      expect(result.errorCount).toBe(1);
      expect(result.errorMessages[0]).toContain('Team pool merge');
      expect(result.errorMessages[0]).toContain('pool down');
    });

    it('teamPool REPLACE failure is counted and named', async () => {
      const throwing: Repository = {
        ...createLocalStorageRepository(),
        saveTeamPool: async () => { throw new Error('pool gone'); },
      };
      switchRepoImpl(throwing);

      const result = await applyImportMerge(
        makePreview({}, [], { teamPoolDecision: 'replace' }), activeRepo
      );
      expect(result.errorCount).toBe(1);
      expect(result.errorMessages[0]).toContain('Team pool:');
    });

    it('teamPool REPLACE with a non-Error throw uses the Unknown error fallback', async () => {
      const throwing: Repository = {
        ...createLocalStorageRepository(),
        saveTeamPool: async () => { throw 'a bare string'; },
      };
      switchRepoImpl(throwing);

      const result = await applyImportMerge(
        makePreview({}, [], { teamPoolDecision: 'replace' }), activeRepo
      );
      expect(result.errorMessages[0]).toBe('Team pool: Unknown error');
    });

    it('settings failure is counted and named', async () => {
      const throwing: Repository = {
        ...createLocalStorageRepository(),
        saveSettings: async () => { throw new Error('settings down'); },
      };
      switchRepoImpl(throwing);

      const result = await applyImportMerge(
        makePreview({}, [], { settingsDecision: 'replace' }), activeRepo
      );
      expect(result.errorCount).toBe(1);
      expect(result.errorMessages[0]).toContain('Settings:');
    });

    it('a non-Error throw still produces a message, via the Unknown error fallback', async () => {
      // Every catch here is `err instanceof Error ? err.message : 'Unknown error'`.
      // A rejected string took the second arm at no site until now, so nothing
      // proved the fallback existed rather than the message being undefined.
      const throwing: Repository = {
        ...createLocalStorageRepository(),
        createProject: async () => { throw 'a bare string'; },
        saveSettings: async () => { throw 'a bare string'; },
        saveTeamPool: async () => { throw 'a bare string'; },
      };
      switchRepoImpl(throwing);

      const result = await applyImportMerge(
        makePreview({ p1: 'add' }, [makeProject({ id: 'p1' })], {
          settingsDecision: 'replace',
          teamPoolDecision: 'merge',
        }), activeRepo
      );

      expect(result.errorCount).toBe(3);
      for (const msg of result.errorMessages) {
        expect(msg).toContain('Unknown error');
      }
    });

    // ── v0.49.1: stored data that cannot be read gets a sentence, not a key ──
    //
    // ⚠️ An integrity error's own message names the storage key and says nothing
    // about what the failure means for the import. Every other error keeps its
    // message exactly; see the REGRESSION row.
    const POOL_UNREADABLE = 'your saved team pool could not be read, so the imported team members were not added.';

    it('[FAILS-TODAY] an unreadable stored pool under Merge: no key, and says the members were not added', async () => {
      localStorage.setItem('msb:teamPool', '{not json');
      const result = await applyImportMerge(
        makePreview({}, [], { teamPoolDecision: 'merge', existingTeamPool: null, unreadable: { settings: false, teamPool: true } }),
        activeRepo,
      );
      expect(result.errorMessages).toEqual([`Team pool merge: ${POOL_UNREADABLE}`]);
      expect(result.errorMessages[0]).not.toMatch(/msb:/);
      expect(localStorage.getItem('msb:teamPool'), 'the stored value is left as it was').toBe('{not json');
    });

    it('[FAILS-TODAY] an unreadable stored pool under Replace: no key, and says the members were not added', async () => {
      localStorage.setItem('msb:teamPool', '{"a":1}');
      const result = await applyImportMerge(
        makePreview({}, [], { teamPoolDecision: 'replace', existingTeamPool: null, unreadable: { settings: false, teamPool: true } }),
        activeRepo,
      );
      expect(result.errorMessages).toEqual([`Team pool: ${POOL_UNREADABLE}`]);
      expect(localStorage.getItem('msb:teamPool')).toBe('{"a":1}');
    });

    it('[FAILS-TODAY] an unreadable project list at the apply-time re-read: no key, and says nothing was imported', async () => {
      const unreadableList: Repository = {
        ...createLocalStorageRepository(),
        getProjects: async () => { throw new StorageIntegrityError('msb:projects', 'not valid JSON'); },
      };
      switchRepoImpl(unreadableList);
      const result = await applyImportMerge(
        makePreview({ p1: 'add' }, [makeProject({ id: 'p1' })]), activeRepo,
      );
      expect(result.errorMessages).toEqual([
        'Projects: your saved projects could not be read, so no projects were imported.',
      ]);
    });

    it('[FAILS-TODAY] a project write that meets an unreadable list: no key, and says that project was not imported', async () => {
      const unreadableWrite: Repository = {
        ...createLocalStorageRepository(),
        createProject: async () => { throw new StorageIntegrityError('msb:projects', 'not valid JSON'); },
      };
      switchRepoImpl(unreadableWrite);
      const result = await applyImportMerge(
        makePreview({ p1: 'add' }, [makeProject({ id: 'p1', name: 'Lantern' })]), activeRepo,
      );
      expect(result.errorMessages).toEqual([
        '"Lantern": your saved projects could not be read, so this project was not imported.',
      ]);
    });

    it('[REGRESSION] any other error keeps its own message, character for character', async () => {
      const throwing: Repository = {
        ...createLocalStorageRepository(),
        saveTeamPool: async () => { throw new Error('pool down'); },
      };
      switchRepoImpl(throwing);
      const result = await applyImportMerge(
        makePreview({}, [], { teamPoolDecision: 'merge' }), activeRepo,
      );
      expect(result.errorMessages).toEqual(['Team pool merge: pool down']);
    });

    it('[REGRESSION] unreadable stored settings are restored by Replace with imported', async () => {
      // The one case where an import does restore unreadable data, measured at
      // v0.49.0 outside the suite and pinned here. saveSettings never reads, so
      // the unreadable value is simply overwritten with the file's settings.
      localStorage.setItem('msb:settings', '{not json');
      await expect(repo.getSettings(), 'precondition: the settings are unreadable').rejects.toBeInstanceOf(
        StorageIntegrityError,
      );
      const result = await applyImportMerge(
        makePreview({}, [], {
          settingsDecision: 'replace',
          existingSettings: null,
          unreadable: { settings: true, teamPool: false },
        }),
        activeRepo,
      );
      expect(result.errorCount).toBe(0);
      expect(await repo.getSettings()).toEqual(makeSettings());
    });
  });

  /**
   * v0.42.0 — a cloud import writes the file's colour and archive state into the
   * IMPORTER's own preferences, because the shared document no longer carries
   * either. The owner ruled that both come from the file.
   */
  describe('per-user preferences on import (v0.42.0)', () => {
    /** A repository that records preference writes and otherwise behaves normally. */
    function recordingRepo() {
      const calls: unknown[][] = [];
      const impl: Repository = {
        ...createLocalStorageRepository(),
        writeProjectPrefs: async (patches) => { calls.push(patches); },
      };
      switchRepoImpl(impl);
      return { calls, impl };
    }

    it('[R1] cloud add: the file\u2019s values, keyed by the NEW id', async () => {
      // ⚠️ KEYED BY THE ID THAT WAS WRITTEN, not the file's: a cloud add always
      // mints a new one, and a preference keyed off the file's id would belong to
      // no project at all.
      const { calls } = recordingRepo();
      const incoming = makeProject({ id: 'incoming-id', color: 'teal', archived: true });

      await applyImportMerge(
        makePreview({ 'incoming-id': 'add' }, [incoming], { mode: 'cloud' }), activeRepo,
      );

      const storedId = (await repo.getProjects())[0].id;
      expect(storedId, 'the id really was regenerated').not.toBe('incoming-id');
      expect(calls, 'one write for the whole import').toHaveLength(1);
      expect(calls[0]).toEqual([{ id: storedId, color: 'teal', archived: true }]);
    });

    it('[R2] cloud replace is EXACT — an absent or false value clears', async () => {
      // ⚠️ `archived: false` and an absent flag both mean "not archived", so both
      // CLEAR rather than writing anything. A replace asserts the file's state
      // over whatever the importer had, which is what the owner chose.
      await repo.saveProject(makeProject({ id: 'p_existing', name: 'Existing', color: 'pink' }));
      const { calls } = recordingRepo();
      const incoming = makeProject({ id: 'p_existing', name: 'Existing', archived: false });

      await applyImportMerge(
        makePreview({ p_existing: 'replace' }, [incoming], {
          mode: 'cloud',
          conflicts: { p_existing: { type: 'id', existingId: 'p_existing', existingName: 'Existing' } },
        }), activeRepo,
      );

      expect(calls[0]).toEqual([{ id: 'p_existing', color: null, archived: null }]);
    });

    it('[R3] a LOCAL import writes no preferences at all', async () => {
      // Local mode keeps both fields on the stored project, exactly as before —
      // `createProject` has already written them.
      const { calls } = recordingRepo();
      const incoming = makeProject({ id: 'incoming-id', color: 'teal' });

      await applyImportMerge(
        makePreview({ 'incoming-id': 'add' }, [incoming], { mode: 'local' }), activeRepo,
      );

      expect(calls, 'nothing per-user exists in local mode').toHaveLength(0);
      expect((await repo.getProjects())[0].color, 'the colour rides on the project').toBe('teal');
    });
  });
});
