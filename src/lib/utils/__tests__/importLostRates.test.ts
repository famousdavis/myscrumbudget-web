// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The rates "Replace with imported" would take from projects already here (v0.50.4).
 *
 * Every "nothing is lost" is paired, in the same test, with the one change that makes something lost, so no test can
 * pass on a check that never speaks. The end-to-end half, which compares the check with the ETC the app then shows, is
 * `importLostRates.scope.test.tsx`.
 */
import { describe, it, expect } from 'vitest';
import type { LaborRate, PoolMember, Project, Settings } from '@/types/domain';
import { describeLostRates, findLostRates, type MergePreview } from '../importUtils';

const rate = (role: string, hourlyRate = 50): LaborRate => ({ role, hourlyRate });
const settings = (...laborRates: LaborRate[]): Settings => ({
  discountRateAnnual: 0.05, laborRates, holidays: [],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
});
const person = (id: string, role: string): PoolMember => ({ id, name: `Person ${id}`, role });

/** A project with one reforecast per list of people. */
function project(id: string, ...forecasts: string[][]): Project {
  return {
    id, name: `Project ${id}`, startDate: '2027-03-01', endDate: '2027-04-30', activeReforecastId: `${id}-0`,
    reforecasts: forecasts.map((people, n) => ({
      id: `${id}-${n}`, name: `Forecast ${n}`, createdAt: '2027-01-01T00:00:00.000Z', reforecastDate: '2027-01-01',
      startDate: '2027-03-01', endDate: '2027-04-30', allocations: [], productivityWindows: [],
      actualCost: 0, baselineBudget: 0,
      assignments: people.map((poolMemberId, i) => ({ id: `${id}-${n}-${i}`, poolMemberId })),
    })),
  };
}

const card = (...laborRates: LaborRate[]) => ({ laborRates, holidays: [], discountRateAnnual: 0.05 });
const OWNER = { ownerUid: 'ada', role: 'owner' };
const EDITOR = { ownerUid: 'bo', role: 'editor' };

/**
 * Rates here: Engineer, Designer. Rates in the file: Engineer. The file holds the project `in` (an Engineer), which is
 * also here; the other project here, `kept`, has a Designer and a role with no rate now.
 */
function preview(over: Partial<MergePreview> = {}, fileRates = [rate('Engineer')]): MergePreview {
  const pool = [person('e', 'Engineer'), person('d', 'Designer'), person('n', 'Never Priced')];
  return {
    incomingState: {
      version: '0.16.0', msbExportKind: 'dataset', settings: settings(...fileRates),
      teamPool: [person('e', 'Engineer')], projects: [project('in', ['e'])],
    },
    existingProjects: [project('in', ['e']), project('kept', ['e', 'd', 'n'])],
    existingOwnership: {},
    existingSettings: settings(rate('Engineer'), rate('Designer')),
    existingTeamPool: pool,
    unreadable: { settings: false, teamPool: false },
    decisions: { in: 'skip' },
    conflicts: { in: { type: 'id', existingId: 'in', existingName: 'Project in' } },
    settingsDecision: 'replace',
    teamPoolDecision: 'merge',
    mode: 'local',
    duplicatesDropped: 0,
    ...over,
  };
}

const lost = (p: MergePreview) => {
  const check = findLostRates(p);
  return check.status === 'ok' ? check.roles : `unknown: ${check.missing}`;
};

describe('findLostRates', () => {
  it('[FAILS-TODAY] names a role that has a rate now and would lose it, and no other; nothing under Keep', () => {
    expect(findLostRates(preview())).toEqual({ status: 'ok', roles: ['Designer'], onNextEdit: false });
    expect(findLostRates(preview({ settingsDecision: 'keep' }))).toEqual({ status: 'ok', roles: [], onNextEdit: false });
  });

  it('[FAILS-TODAY] matches the role exactly, as getHourlyRate does', () => {
    expect(lost(preview({}, [rate('Engineer'), rate('designer'), rate('Designer ')]))).toEqual(['Designer']);
    expect(lost(preview({}, [rate('Engineer'), rate('Designer')]))).toEqual([]);
  });

  it('[FAILS-TODAY] a rate of $0 is a rate: here it can be lost, in the file it prices the role', () => {
    const zero = { existingSettings: settings(rate('Engineer'), rate('Designer', 0)) };
    expect(lost(preview(zero))).toEqual(['Designer']);
    expect(lost(preview(zero, [rate('Engineer'), rate('Designer', 0)]))).toEqual([]);
  });

  it('[FAILS-TODAY] counts every reforecast, and an archived project; sorts, and lists a role once', () => {
    const p = preview({
      existingProjects: [
        project('one', ['e'], ['d']),
        { ...project('two', ['z', 'd']), archived: true },
      ],
      existingTeamPool: [person('e', 'Engineer'), person('d', 'Designer'), person('z', 'Analyst')],
      existingSettings: settings(rate('Engineer'), rate('Designer'), rate('Analyst')),
    });
    expect(lost(p)).toEqual(['Analyst', 'Designer']);
  });

  it.each(['id', 'name'] as const)('[FAILS-TODAY] a project the import replaces (%s conflict) stops counting', (type) => {
    const incoming = type === 'id' ? 'kept' : 'other-id';
    const p = preview({
      conflicts: { [incoming]: { type, existingId: 'kept', existingName: 'Project kept' } },
      decisions: { [incoming]: 'skip' },
    });
    p.incomingState.projects = [project(incoming, ['e'])];
    expect(lost(p)).toEqual(['Designer']);
    expect(lost({ ...p, decisions: { [incoming]: 'replace' } })).toEqual([]);
  });

  it('[FAILS-TODAY] Replace on a project with no conflict adds it, so every project here still counts', () => {
    expect(lost(preview({ decisions: { in: 'replace' }, conflicts: {} }))).toEqual(['Designer']);
  });

  it('[FAILS-TODAY] takes roles from the team pool as the import leaves it', () => {
    const p = preview({ existingSettings: settings(rate('Engineer'), rate('Designer'), rate('Tester')) });
    p.incomingState.teamPool = [person('d', 'Tester')]; // the same person, under another role
    expect(lost(p)).toEqual(['Designer']); // merge: the person here wins
    expect(lost({ ...p, teamPoolDecision: 'keep' })).toEqual(['Designer']);
    expect(lost({ ...p, teamPoolDecision: 'replace' })).toEqual(['Tester']);
  });

  it('[FAILS-TODAY] says nothing when there is no project here to lose a rate', () => {
    expect(lost(preview())).toEqual(['Designer']);
    expect(lost(preview({ existingProjects: [] }))).toEqual([]);
  });
});

describe('findLostRates, signed in: a project with a published rate card is priced from it', () => {
  const carded = (ownership: typeof OWNER, laborRates = [rate('Engineer'), rate('Designer')]) => preview({
    mode: 'cloud',
    existingProjects: [{ ...project('kept', ['e', 'd']), _costSnapshot: card(...laborRates) }],
    existingOwnership: { kept: ownership },
  });

  it("[FAILS-TODAY] the reader's own: lost at the next edit, which republishes the card from the account's rates", () => {
    expect(findLostRates(carded(OWNER))).toEqual({ status: 'ok', roles: ['Designer'], onNextEdit: true });
  });

  it("[FAILS-TODAY] another person's: never lost; with no card it is priced from the reader's rates, and is lost at once", () => {
    const theirs = carded(EDITOR);
    expect(lost(theirs)).toEqual([]);
    const noCard = { ...theirs, existingProjects: [project('kept', ['e', 'd'])] };
    expect(findLostRates(noCard)).toEqual({ status: 'ok', roles: ['Designer'], onNextEdit: false });
  });

  it('[FAILS-TODAY] a card whose owner is not known is never said to be lost', () => {
    expect(lost(carded(OWNER))).toEqual(['Designer']);
    expect(lost({ ...carded(OWNER), existingOwnership: {} })).toEqual([]);
  });

  it('[FAILS-TODAY] "at the next edit" is said only when a project with a card is among those that lose a rate', () => {
    const p = carded(OWNER, [rate('Engineer')]); // its Designer is not on the card, so the card's change loses nothing
    p.existingProjects = [...p.existingProjects, project('plain', ['d'])];
    expect(findLostRates(p)).toEqual({ status: 'ok', roles: ['Designer'], onNextEdit: false });
  });

  it('[FAILS-TODAY] a file with no rates at all never replaces a card (an empty one is not published)', () => {
    const p = carded(OWNER);
    expect(lost(p)).toEqual(['Designer']);
    p.incomingState.settings = settings();
    expect(lost(p)).toEqual([]);
  });

  it("[FAILS-TODAY] whether a role has a rate now is read as the owner's screens read it: the card, then the owner's own rates", () => {
    const none = { existingSettings: settings(rate('Engineer')) };
    expect(lost({ ...carded(OWNER), ...none })).toEqual(['Designer']); // only the card prices Designer
    expect(lost({ ...carded(OWNER, [rate('Engineer')]), ...none })).toEqual([]); // nothing prices Designer
    // Only the owner's settings price Designer, so the rate goes at Apply, not at the next edit.
    expect(findLostRates(carded(OWNER, [rate('Engineer')]))).toEqual({ status: 'ok', roles: ['Designer'], onNextEdit: false });
  });

  it('[REGRESSION] with the settings unreadable, the card alone answers', () => {
    expect(lost({ ...carded(OWNER), existingSettings: null })).toEqual(['Designer']);
    expect(lost({ ...carded(OWNER, [rate('Engineer')]), existingSettings: null })).toEqual([]);
  });

  it('[FAILS-TODAY] a person not in the pool is resolved from the project itself', () => {
    const shared = { ...project('kept', ['theirs']), _teamSnapshot: { theirs: { name: 'Zoe', role: 'Designer' } } };
    expect(lost(preview({ mode: 'cloud', existingProjects: [shared], existingOwnership: { kept: EDITOR } })))
      .toEqual(['Designer']);
  });
});

describe('findLostRates, when a read failed', () => {
  it('[FAILS-TODAY] the current labor rates: unknown while a role is at stake, and only then', () => {
    expect(lost(preview({ existingSettings: null }))).toBe('unknown: settings');
    expect(lost(preview({ existingSettings: null, existingProjects: [project('in', ['e'])] }))).toEqual([]);
  });

  it('[FAILS-TODAY] the current team pool: unknown unless the file replaces it', () => {
    expect(lost(preview({ existingTeamPool: null }))).toBe('unknown: teamPool');
    expect(lost(preview({ existingTeamPool: null, teamPoolDecision: 'keep' }))).toBe('unknown: teamPool');
    expect(lost(preview({ existingTeamPool: null, teamPoolDecision: 'replace' }))).toEqual([]);
    expect(lost(preview({ existingTeamPool: null, existingProjects: [] }))).toEqual([]);
  });

  it('[FAILS-TODAY] stored data that cannot be read at all prices nothing now, so nothing can be lost', () => {
    const failed = { existingSettings: null, existingTeamPool: null };
    expect(lost(preview(failed))).not.toEqual([]);
    expect(lost(preview({ ...failed, unreadable: { settings: true, teamPool: false } }))).toEqual([]);
    expect(lost(preview({ ...failed, unreadable: { settings: false, teamPool: true } }))).toEqual([]);
  });
});

/** William's words, approved 2026-12-26. Exact strings. */
describe('describeLostRates', () => {
  const losing = (...roles: string[]) => preview({
    existingProjects: [project('kept', roles.map((role) => `p-${role}`))],
    existingTeamPool: roles.map((role) => person(`p-${role}`, role)),
    existingSettings: settings(...roles.map((role) => rate(role))),
  });

  it('[FAILS-TODAY] one role', () => {
    expect(describeLostRates(losing('Designer'))).toBe(
      '1 role in your existing projects would lose its rate and be costed at $0: Designer. ' +
        'To keep your rates, choose Keep current.',
    );
  });

  it('[FAILS-TODAY] several roles, five of them listed', () => {
    expect(describeLostRates(losing('A', 'B', 'C'))).toBe(
      '3 roles in your existing projects would lose their rates and be costed at $0: A, B, C. ' +
        'To keep your rates, choose Keep current.',
    );
    expect(describeLostRates(losing('A', 'B', 'C', 'D', 'E', 'F', 'G'))).toBe(
      '7 roles in your existing projects would lose their rates and be costed at $0: A, B, C, D, E and 2 more. ' +
        'To keep your rates, choose Keep current.',
    );
  });

  it('[FAILS-TODAY] a project with a published rate card adds when it changes', () => {
    const p = losing('Designer');
    p.existingProjects = [{ ...p.existingProjects[0], _costSnapshot: card(rate('Designer')) }];
    expect(describeLostRates({ ...p, existingOwnership: { kept: OWNER } })).toBe(
      '1 role in your existing projects would lose its rate and be costed at $0: Designer. ' +
        'To keep your rates, choose Keep current. ' +
        'A project with a published rate card changes the next time you edit it.',
    );
  });

  it('[FAILS-TODAY] it cannot check', () => {
    expect(describeLostRates(preview({ existingSettings: null }))).toBe(
      'Your current labor rates could not be read, so this preview cannot check whether your existing projects would lose their rates.',
    );
    expect(describeLostRates(preview({ existingTeamPool: null }))).toBe(
      'Your current team pool could not be read, so this preview cannot check whether your existing projects would lose their rates.',
    );
  });

  it('[FAILS-TODAY] nothing to say', () => {
    expect(describeLostRates(losing('Designer'))).not.toBeNull();
    expect(describeLostRates(losing('Engineer'))).toBeNull();
  });
});
