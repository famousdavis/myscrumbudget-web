// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What the Charter Budget panel says about a plan, case by case: which state it is in, the new budget, the table that
 * explains it, how likely the current budget is to be enough, and the label on the tile.
 *
 * Every expected amount is a literal, worked out apart from this code. The question asked is P80 on a Normal with the
 * default answers unless a case says otherwise, whatever record the project holds; which record's answers the panel
 * offers is asserted separately (`from`). The cases are numbered so that they can refer to one another, here and in the
 * panel's own tests.
 */
import { describe, it, expect } from 'vitest';
import type { Project, Settings } from '@/types/domain';
import { computeCharterBudget } from '@/lib/calc/charterBudget';
import { calculateProjectMetrics } from '@/lib/calc';
import { resolveAssignments } from '@/lib/utils/teamResolution';
import {
  charterIsStale, charterState, describeChange, describeCharter, wholeBudget, type CharterQuestion,
} from '../charterChange';
import {
  DAY, POOL, SETTINGS, baseline, changeRecord, charterRecord, copyOf, extended, halfWay, olderRecord, projectOf, staffed, withoutRecord,
} from '@/test/charterFixture';

const P80: CharterQuestion = { profile: charterRecord().riskProfile, distribution: 'normal', percentile: 80, etcIsP80Schedule: false };

/** The page's own steps: the live metrics of the open reforecast, then what the panel is told. */
function contextOf(project: Project, settings: Settings = SETTINGS) {
  const open = project.reforecasts.find((r) => r.id === project.activeReforecastId)!;
  const metrics = open.allocations.length === 0 ? null : calculateProjectMetrics(project, settings, resolveAssignments(open.assignments, POOL));
  return describeCharter(project, open, metrics, settings, POOL);
}
function ask(project: Project, question: CharterQuestion = P80, settings: Settings = SETTINGS) {
  const context = contextOf(project, settings);
  const state = charterState(context);
  if (state !== 'started') return { context, state, change: null };
  const result = computeCharterBudget(question.profile, question.distribution, question.percentile, context.etc!);
  const change = describeChange(context, question, result);
  return { context, state: change.state as string, change };
}

// ── The plans the cases start from ──
const JUL1 = '2026-07-01T15:00:00.000Z';
const JAN5 = '2027-01-05T15:00:00.000Z';
const applied = () => extended({ baselineBudget: 146_056, charterBudget: changeRecord() });
const eightMonths = { actualCost: 68_000, actualsThroughDate: '2027-02-28' };
const twoMoreMonths = { endDate: '2027-10-31', allocations: staffed('2026-07', '2027-10') };
const older = (over = {}) => baseline({ charterBudget: olderRecord(), ...over });
const olderCopies = (over = {}) => [withoutRecord(halfWay()), withoutRecord(extended(over))];
const p90elsewhere = () => ({
  ...older(), id: 'Other', name: 'Other', createdAt: '2026-08-01T00:00:00.000Z', baselineBudget: 90_000,
  charterBudget: olderRecord({ charterBudgetAmount: 90_000, targetPercentile: 90, calculatedAt: '2026-08-01T15:00:00.000Z' }),
});
const a3 = () => projectOf([baseline(), halfWay(), extended()]);
const secondChange = (budget: number) => {
  const week35 = copyOf(applied(), 'Week 35', '2027-03-02T00:00:00.000Z', { ...eightMonths, baselineBudget: budget });
  return projectOf([baseline(), halfWay(), applied(), week35, copyOf(week35, 'Second change', '2027-03-03T00:00:00.000Z', twoMoreMonths)]);
};
/** A3 with a 25.5% CV and a 7.5% adjustment, applied, then copied the next week. */
const oddProfile = { ...P80.profile, cvOverride: 0.255, optimismUpliftPct: 0.075 };
const oddRecord = () => changeRecord({ riskProfile: oddProfile, charterBudgetAmount: 153_619, adjustedCostBasis: 173 * DAY * 1.075 });

const DASH = null;
interface Case {
  project: Project;
  question?: CharterQuestion;
  settings?: Settings;
  state: string;
  budget?: number;
  /** Expected total cost, before and new. */
  expected?: [number | null, number];
  /** Spent line, and the date it starts from. */
  spent?: [number, string];
  workLeft?: number | null;
  contingency?: [number | null, number];
  /** Whole percent; 'spent' = the money spent has used up the budget; null = none shown. */
  chance?: number | 'spent' | null;
  note?: [amount: number, percent: number];
  label: string | null;
  /** The reforecast the answers come from: '' = the open one's own, null = none found. */
  from: string | null;
}
const START = '2026-07-01';
/** A3's figures, which several cases must match exactly. */
const A3 = {
  state: 'needs-more', budget: 146_056, expected: [100_000, 129_358], spent: [-10_550, START], workLeft: 39_908,
  contingency: [21_041, 16_698], chance: 34, note: [150_399, 86],
} satisfies Partial<Case>;

const CASES: Record<string, Case> = {
  'A2: six months in, $50,000 spent, nothing changed': {
    project: projectOf([baseline(), halfWay()]), state: 'covers', budget: 97_750, chance: 99, label: JUL1, from: '',
  },
  'A3: four more months of work': { project: a3(), ...A3, label: JUL1, from: '' },
  'A4: A3 with the past months brought into line with spending': {
    project: projectOf([baseline(), halfWay(), extended({ allocations: [...staffed('2026-07', '2026-12', 0.8257), ...staffed('2027-01', '2027-08')] })]),
    ...A3, label: JUL1, from: '',
  },
  'A5: A3 with the past months cleared': {
    project: projectOf([baseline(), halfWay(), extended({ allocations: staffed('2027-01', '2027-08') })]), ...A3, label: JUL1, from: '',
  },
  'A6: A3 with $70,000 spent': {
    project: projectOf([baseline(), halfWay(), extended({ actualCost: 70_000 })]), state: 'needs-more', budget: 166_056,
    expected: [100_000, 149_358], spent: [9_450, START], workLeft: 39_908, contingency: [21_041, 16_698], chance: 8,
    note: [170_399, 86], label: JUL1, from: '',
  },
  'A7: nine months in, $88,000 spent, one more month': {
    project: projectOf([baseline(), copyOf(baseline(), 'Week 39', '2027-04-02T00:00:00.000Z', {
      actualCost: 88_000, actualsThroughDate: '2027-03-31', endDate: '2027-05-31', allocations: staffed('2026-07', '2027-05'),
    })]),
    state: 'covers', budget: 111_875, chance: 99, label: JUL1, from: '',
  },
  'A8: cost entered with no Actuals Through date': {
    project: projectOf([baseline(), copyOf(baseline(), 'Week 26', '2027-01-04T00:00:00.000Z', { actualCost: 50_000 })]),
    state: 'needs-date', label: JUL1, from: '',
  },
  'A9: finished': {
    project: projectOf([baseline(), copyOf(baseline(), 'Close', '2027-05-03T00:00:00.000Z', { actualCost: 98_000, actualsThroughDate: '2027-04-30' })]),
    state: 'no-work', label: JUL1, from: '',
  },
  'A10: a date, but nothing spent': {
    project: projectOf([baseline(), halfWay({ actualCost: 0 })]), state: 'covers', budget: 47_750, chance: 99, label: JUL1, from: '',
  },
  'A11: two months after A3 was applied, on plan': {
    project: projectOf([baseline(), halfWay(), applied(), copyOf(applied(), 'Week 35', '2027-03-02T00:00:00.000Z', eightMonths)]),
    state: 'covers', budget: 141_291, chance: 88, label: JAN5, from: '',
  },
  'A12: a second change, two more months': {
    project: secondChange(146_056), state: 'needs-more', budget: 165_166, expected: [129_358, 148_275],
    spent: [-807, '2026-12-31'], workLeft: 19_724, contingency: [16_698, 16_891], chance: 46, label: JAN5, from: '',
  },
  'A13: A12 after $140,000 was typed': {
    project: secondChange(140_000), state: 'needs-more', budget: 165_166, expected: [129_358, 148_275],
    spent: [-807, '2026-12-31'], workLeft: 19_724, contingency: [10_642, 16_891], chance: 34, label: null, from: '',
  },
  'A14: A3 in a project from before this release, whose copies hold no record': {
    project: projectOf([older(), ...olderCopies()]), ...A3, label: JUL1, from: 'Baseline',
  },
  'A15: a budget an earlier version applied part-way through': {
    project: projectOf([older(), withoutRecord(halfWay()), extended({
      baselineBudget: 96_056,
      charterBudget: olderRecord({ charterBudgetAmount: 96_056, etcAtCalculation: 79_358, adjustedCostBasis: 79_358, calculatedAt: '2027-01-04T15:00:00.000Z' }),
    })]),
    state: 'needs-more', budget: 146_056, expected: [DASH, 129_358], spent: [-10_550, START], workLeft: DASH, contingency: [DASH, 16_698],
    chance: 5, label: '2027-01-04T15:00:00.000Z', from: '',
  },
  'A16: one reforecast, edited in place': {
    project: projectOf([baseline({ actualCost: 50_000, actualsThroughDate: '2026-12-31', endDate: '2027-08-31', allocations: staffed('2026-07', '2027-08') })]),
    ...A3, label: JUL1, from: '',
  },
  'A17: no record anywhere, $100,000 typed': {
    project: projectOf([withoutRecord(extended({ baselineBudget: 100_000 }))]),
    state: 'needs-more', budget: 146_056, expected: [DASH, 129_358], spent: [-10_550, START], workLeft: DASH, contingency: [DASH, 16_698],
    chance: 7, label: null, from: null,
  },
  'A18: A3 asked at P90 on a Lognormal, with harder answers and +10%': {
    project: a3(),
    question: {
      profile: { ...P80.profile, requirementsClarity: 'expl', teamExperience: 'new', optimismUpliftPct: 0.1 },
      distribution: 'lognormal', percentile: 90, etcIsP80Schedule: false,
    },
    state: 'needs-more', budget: 182_793, expected: [100_000, 137_294], spent: [-10_550, START], workLeft: 47_844,
    contingency: [21_041, 45_499], chance: 37, label: JUL1, from: '',
  },
  'A19: a week after A3 was applied': {
    project: projectOf([baseline(), halfWay(), applied(), copyOf(applied(), 'Week 27', '2027-01-11T00:00:00.000Z')]),
    state: 'covers', budget: 146_056, chance: 80, label: JAN5, from: '',
  },
  'A20: no budget and no record': {
    project: projectOf([withoutRecord(baseline({ baselineBudget: 0, actualCost: 50_000, actualsThroughDate: '2026-12-31' }))]),
    state: 'needs-more', budget: 97_750, expected: [DASH, 89_450], spent: [-10_550, START], workLeft: DASH, contingency: [DASH, 8_300],
    chance: null, label: null, from: null,
  },
  'A21: $146,056 typed by hand on the longer plan, then the second change': {
    project: projectOf([older(), ...olderCopies({ baselineBudget: 146_056 }),
      copyOf(withoutRecord(extended({ baselineBudget: 146_056 })), 'Second change', '2027-03-03T00:00:00.000Z', { ...eightMonths, ...twoMoreMonths })]),
    state: 'needs-more', budget: 165_166, expected: [DASH, 148_275], spent: [-11_358, START], workLeft: DASH, contingency: [DASH, 16_891],
    chance: 46, label: null, from: 'Baseline',
  },
  'A22: a proposal applied and then rejected; the approved plan needs three more months': {
    project: projectOf([
      older(),
      withoutRecord(halfWay({ baselineBudget: 125_000, endDate: '2027-07-31', allocations: staffed('2026-07', '2027-07') })),
      copyOf(halfWay(), 'Rejected', '2027-01-05T00:00:00.000Z', {
        endDate: '2027-12-31', allocations: staffed('2026-07', '2027-12'), baselineBudget: 194_916,
        charterBudget: changeRecord({ charterBudgetAmount: 194_916, etcAtCalculation: 261 * DAY, adjustedCostBasis: 261 * DAY }),
      }),
    ], 'Week 26'),
    state: 'needs-more', budget: 133_840, expected: [DASH, 119_266], spent: [-10_550, START], workLeft: DASH, contingency: [DASH, 14_574],
    chance: 63, label: null, from: 'Rejected',
  },
  'A23: $150,000 typed on the longer plan, then the second change': {
    project: projectOf([baseline(), halfWay(), extended({ baselineBudget: 150_000 }),
      copyOf(extended({ baselineBudget: 150_000 }), 'Second change', '2027-03-03T00:00:00.000Z', { ...eightMonths, ...twoMoreMonths })]),
    state: 'needs-more', budget: 165_166, expected: [100_000, 148_275], spent: [-11_358, START], workLeft: 59_633, contingency: [50_000, 16_891],
    chance: 53, label: null, from: '',
  },
  'A24: A14 beside a newer record for another amount: the matching one is used': {
    project: projectOf([older(), ...olderCopies(), p90elsewhere()], 'Change'), ...A3, label: JUL1, from: 'Baseline',
  },
  'A25: A24 with $130,000 typed: neither matches, so the newest gives its answers and nothing else': {
    project: projectOf([older(), ...olderCopies({ baselineBudget: 130_000 }), p90elsewhere()], 'Change'),
    state: 'needs-more', budget: 146_056, expected: [DASH, 129_358], spent: [-10_550, START], workLeft: DASH, contingency: [DASH, 16_698],
    chance: 51, label: null, from: 'Other',
  },
  'A26: A14, where the first plan was cut to 90% before work started': {
    project: projectOf([older({ allocations: staffed('2026-07', '2027-04', 0.9) }), ...olderCopies()]),
    ...A3, spent: [-4_495, START], workLeft: 33_853, label: JUL1, from: 'Baseline',
  },
  'A27: A2 with $40,000 typed': {
    project: projectOf([baseline(), halfWay({ baselineBudget: 40_000 })]), state: 'needs-more', budget: 97_750, chance: 'spent', label: null, from: '',
  },
  'A28: A3 with $50,500 typed': {
    project: projectOf([baseline(), halfWay(), extended({ baselineBudget: 50_500 })]), state: 'needs-more', budget: 146_056, chance: 1, label: null, from: '',
  },
  'A29: A3 when the estimate rests on a P80 schedule': {
    project: a3(), question: { ...P80, etcIsP80Schedule: true }, ...A3, chance: null, note: undefined, label: JUL1, from: '',
  },
  'A30: not started, and every role at $0': {
    project: projectOf([withoutRecord(baseline())]), settings: { ...SETTINGS, laborRates: [{ role: 'Dev', hourlyRate: 0 }] },
    state: 'not-priced', label: null, from: null,
  },
  'A31: A3 with a 25.5% CV and +7.5%, applied, a week later': {
    project: projectOf([baseline(), halfWay(), extended({ baselineBudget: 153_619, charterBudget: oddRecord() }),
      copyOf(extended({ baselineBudget: 153_619, charterBudget: oddRecord() }), 'Week 27', '2027-01-11T00:00:00.000Z')]),
    question: { ...P80, profile: oddProfile }, state: 'covers', budget: 153_619, chance: 80, label: JAN5, from: '',
  },
  'A32: A3 with spending exactly on plan': {
    project: projectOf([baseline(), halfWay(), extended({ actualCost: 60_550 })]), state: 'needs-more', budget: 156_606,
    expected: [100_000, 139_908], spent: [0, START], workLeft: 39_908, contingency: [21_041, 16_698], chance: 17, note: [160_949, 86], label: JUL1, from: '',
  },
  'A33: A3 with $146,055.60 typed': {
    project: projectOf([baseline(), halfWay(), extended({ baselineBudget: 146_055.6 })]), state: 'covers', budget: 146_056, chance: 80, label: null, from: '',
  },
  "A34: the date moved back to before the budget's own": {
    project: projectOf([baseline(), halfWay(), applied(), copyOf(applied(), 'Moved back', '2027-01-12T00:00:00.000Z', {
      actualsThroughDate: '2026-11-30', actualCost: 45_000, ...twoMoreMonths,
    })]),
    state: 'needs-more', budget: 177_701, expected: [DASH, 154_633], spent: [-5_000, START], workLeft: DASH, contingency: [DASH, 23_068],
    chance: 38, label: JAN5, from: '',
  },
};

const minus = (a: number, b: number | null) => (b === null ? null : a - b);

describe('the panel, case by case', () => {
  it('A1: before work starts the budget is the percentile alone, as before this release', () => {
    const context = contextOf(projectOf([baseline()]));
    expect(charterState(context)).toBe('not-started');
    expect(wholeBudget(0, computeCharterBudget(P80.profile, 'normal', 80, context.etc!).charterAmount)).toBe(121_041);
    expect(context.label).toEqual({ percentile: 80, calculatedAt: JUL1 });
  });

  it.each(Object.entries(CASES))('%s', (_name, c) => {
    const { context, state, change } = ask(c.project, c.question, c.settings);
    expect(state).toBe(c.state);
    expect(context.label?.calculatedAt ?? null, 'label').toBe(c.label);
    expect(context.found === null ? null : context.found.own ? '' : context.found.from, 'answers from').toBe(c.from);
    if (c.budget === undefined) return;

    expect(change!.newBudget, 'new budget').toBe(c.budget);
    expect(change!.spentAll ? 'spent' : change!.chance, 'chance').toBe(c.chance);
    expect(change!.note === null ? undefined : [change!.note.amount, change!.note.percent], 'note').toEqual(c.note);
    const current = context.currentBudget;
    expect(change!.canLower, 'lowering offered').toBe(c.budget < current);
    expect(change!.rows.budget).toEqual({ before: current, next: c.budget, change: c.budget - current });
    if (!c.expected) return;

    const { expected, spent, workLeft, contingency } = change!.rows;
    expect(expected).toEqual({ before: c.expected[0], next: c.expected[1], change: minus(c.expected[1], c.expected[0]) });
    expect([spent.amount, spent.since], 'spent line').toEqual(c.spent);
    expect(Object.is(spent.amount, -0), 'never a negative zero').toBe(false);
    expect(workLeft, 'work-left line').toBe(c.workLeft);
    expect(contingency).toEqual({ before: c.contingency![0], next: c.contingency![1], change: minus(c.contingency![1], c.contingency![0]) });
    // The column adds up in whole dollars.
    expect(expected.next + contingency.next).toBe(c.budget);
    if (workLeft !== null) expect(spent.amount + workLeft).toBe(expected.change);
  });

  it("A3's changes, in full", () => {
    const { rows } = ask(a3()).change!;
    expect([rows.expected.change, rows.contingency.change, rows.budget.change]).toEqual([29_358, -4_343, 25_015]);
  });

  it("the note names the contingency it would keep, and is offered only above the percentile asked for", () => {
    expect(ask(a3()).change!.note!.contingency).toBe(21_041);
    expect(ask(a3(), { ...P80, percentile: 85 }).change!.note).not.toBeNull();
    expect(ask(a3(), { ...P80, percentile: 90 }).change!.note).toBeNull();
  });

  it.each([
    ['A3', extended()], ['A5', extended({ allocations: staffed('2027-01', '2027-08') })],
  ])('with the Baseline deleted, %s gives the same figures from the oldest surviving copy', (_name, open) => {
    const { rows, newBudget } = ask(projectOf([halfWay(), open])).change!;
    expect(newBudget).toBe(146_056);
    expect(rows.expected.before).toBe(100_000);
    expect([rows.spent.amount, rows.workLeft]).toEqual([-10_550, 39_908]);
  });
});

describe('what Apply records about the change', () => {
  it('the budget it replaces, what that was made of, and the difference from plan', () => {
    const { budgetChange } = ask(a3()).change!;
    expect(budgetChange.previousBudget).toBe(121_041);
    expect(budgetChange.previousExpectedCost).toBe(100_000);
    expect(budgetChange.spentVariance).toBeCloseTo(-10_550.46, 2);
  });

  it('null when it is not known what the old budget was made of', () => {
    expect(ask(CASES['A17: no record anywhere, $100,000 typed'].project).change!.budgetChange.previousExpectedCost).toBeNull();
  });
});

describe('finding the record', () => {
  const damaged = (over: object) => ({ ...charterRecord(), ...over }) as unknown as ReturnType<typeof charterRecord>;

  it('a record with no date is ignored wherever it is, and nothing throws', () => {
    const undated = () => damaged({ calculatedAt: undefined });
    const elsewhere = [1, 2, 3].map((i) => copyOf(baseline(), `Copy ${i}`, `2026-0${i}-01T00:00:00.000Z`, { charterBudget: undated() }));
    const { context } = ask(projectOf([...elsewhere, baseline(), extended({ charterBudget: undated() })]));
    expect(context.found!.from).toBe('Baseline');
    expect(ask(projectOf(elsewhere)).context.found).toBeNull();
  });

  it.each([['null', null], ['NaN', NaN]])('a damaged amount (%s) counts as no record', (_n, bad) => {
    expect(contextOf(projectOf([baseline({ charterBudget: damaged({ charterBudgetAmount: bad }) })])).found).toBeNull();
  });

  it('copies share one date: the reforecast created first is named, whatever the order they are stored in', () => {
    const open = withoutRecord(extended());
    const { context } = ask(projectOf([copyOf(baseline(), 'Later copy', '2026-09-01T00:00:00.000Z'), baseline(), open]));
    expect(context.found!.from).toBe('Baseline');
  });

  it('an Actual Cost that cannot be read counts as $0, so it cannot spoil the new budget', () => {
    const { change } = ask(projectOf([baseline(), halfWay({ actualCost: NaN })]));
    expect(change!.newBudget).toBe(47_750);
    expect(change!.budgetChange.spentVariance).toBeCloseTo(-60_550.46, 2);
  });

  it('a budget that cannot be read counts as $0', () => {
    expect(contextOf(projectOf([baseline({ baselineBudget: NaN })])).currentBudget).toBe(0);
  });
});

describe('a shared project', () => {
  it("a member with an empty team list and rates of their own sees the owner's figures, for the older plan too", () => {
    // The person on the Baseline is on no later reforecast, so only the project's own stored team can name them.
    const second = { id: 'as2', poolMemberId: 'pm2' };
    const theirs = (rf: ReturnType<typeof extended>) => ({
      ...rf, assignments: [second], allocations: rf.allocations.map((a) => ({ ...a, memberId: 'as2' })),
    });
    const shared = {
      ...projectOf([baseline(), theirs(halfWay()), theirs(extended())]),
      _teamSnapshot: { pm1: { name: 'Quill', role: 'Dev' }, pm2: { name: 'Wren', role: 'Dev' } },
      _costSnapshot: { laborRates: SETTINGS.laborRates, holidays: [], discountRateAnnual: 0 },
    };
    const mine = { ...SETTINGS, laborRates: [{ role: 'Dev', hourlyRate: 1 }] };
    const open = shared.reforecasts[2];
    const metrics = calculateProjectMetrics(shared, mine, resolveAssignments(open.assignments, [], shared._teamSnapshot));
    const context = describeCharter(shared, open, metrics, mine, []);
    expect(context.etc).toBeCloseTo(173 * DAY, 6);
    expect(context.previousExpectedCost).toBe(100_000);
    expect(context.spentVariance).toBeCloseTo(-10_550.46, 2);
  });
});

describe('states, in order', () => {
  it('no allocations at all comes before a missing date', () => {
    expect(charterState(contextOf(projectOf([baseline({ allocations: [], actualCost: 50_000 })])))).toBe('no-allocations');
  });

  it('a missing date comes before unpriced work', () => {
    const free = { ...SETTINGS, laborRates: [{ role: 'Dev', hourlyRate: 0 }] };
    const spent = (over = {}) => projectOf([baseline({ actualCost: 50_000, ...over })]);
    expect(ask(spent(), P80, free).state).toBe('needs-date');
    expect(ask(spent({ actualsThroughDate: '2026-12-31' }), P80, free).state).toBe('not-priced');
    expect(ask(spent({ actualsThroughDate: '2027-04-30' }), P80, free).state).toBe('no-work');
  });
});

describe('"stale"', () => {
  const longer = { endDate: '2027-05-31', allocations: staffed('2026-07', '2027-05') };
  it.each([
    ['not started, estimate unchanged', baseline(), false],
    ['not started, estimate changed', baseline(longer), true],
    ['not started, estimate changed, a typed budget', baseline({ ...longer, baselineBudget: 130_000 }), false],
    ['not started, no record', withoutRecord(baseline(longer)), false],
    ['started, estimate changed', extended(), false],
  ])('%s', (_name, rf, stale) => {
    expect(charterIsStale(contextOf(projectOf([rf])))).toBe(stale);
  });
});
