// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What the Charter Budget panel shows, asks and saves in each state, word for word. The figures themselves are proved in
 * `charterChange.test.ts`; here each state is rendered from a real plan, so the words, the table and the buttons are
 * checked against the figures a person would see beside them.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import type { CharterBudget, Project, Settings } from '@/types/domain';
import { calculateProjectMetrics } from '@/lib/calc';
import { resolveAssignments } from '@/lib/utils/teamResolution';
import { charterIsStale, describeCharter } from '@/features/projects/lib/charterChange';
import {
  DAY, POOL, SETTINGS, baseline, changeRecord, charterRecord, copyOf, extended, halfWay, olderRecord, projectOf, withoutRecord,
} from '@/test/charterFixture';

const draw = vi.hoisted(() => vi.fn());
vi.mock('../charterChart', () => ({ drawCharterChart: draw }));
const { CharterBudgetPanel } = await import('../CharterBudgetPanel');

function panelFor(project: Project, onApply: (c: CharterBudget) => void = () => {}, settings: Settings = SETTINGS, onOpenChange = () => {}) {
  const open = project.reforecasts.find((r) => r.id === project.activeReforecastId)!;
  const metrics = open.allocations.length === 0 ? null : calculateProjectMetrics(project, settings, resolveAssignments(open.assignments, POOL));
  const context = describeCharter(project, open, metrics, settings, POOL);
  return <CharterBudgetPanel context={context} stale={charterIsStale(context)} open onOpenChange={onOpenChange} onApply={onApply} />;
}
const show = (...args: Parameters<typeof panelFor>) => render(panelFor(...args)).container;
const button = (name: string) => screen.queryByRole('button', { name });
/** The table as rows of cell text, headings included. A part row has two cells: its name, across three columns, and its change. */
function changeTable(): string[][] {
  const found = screen.getAllByRole('table').find((t) => within(t).queryByText('Budget'));
  return [...found!.querySelectorAll('tr')].map((tr) => [...tr.children].map((cell) => cell.textContent!));
}
const hasChangeTable = () => screen.queryAllByRole('table').some((t) => within(t).queryByText('Budget'));

const a3 = () => projectOf([baseline(), halfWay(), extended()]);
const a2 = () => projectOf([baseline(), halfWay()]);
const LATE = "Check that the plan includes any work that's running late.";
const REVIEW = "These answers are from Jul 1, 2026. Do they still fit the work that's left?";
const APPLY = 'Apply as baseline budget';
const LOWER = 'Lower the budget...';

beforeEach(() => { draw.mockClear(); });

describe('needs more', () => {
  it('A3: the sentence, the table, the note, the reminder, the chart and the buttons', () => {
    const c = show(a3());
    expect(c.textContent).toContain('To reach P80, this plan needs $146,056. Your current $121,041 is about 34% likely to be enough.');
    expect(changeTable()).toEqual([
      ['', 'Before', 'New', 'Change'],
      ['Expected total cost', '$100,000', '$129,358', '+$29,358'],
      ['Less spent than planned since Jul 1, 2026', '-$10,550'],
      ['Change in the estimate for the work left', '+$39,908'],
      ['Risk contingency', '$21,041', '$16,698', '-$4,343'],
      ['Budget', '$121,041', '$146,056', '+$25,015'],
    ]);
    expect(c.textContent).toContain('Keeping your current $21,041 contingency would make this $150,399, about P86.');
    expect(c.textContent).toContain(LATE);
    expect(screen.getByRole('img', { name: "Cost of the work that's left" }).tagName).toBe('CANVAS');
    expect(button(APPLY)).not.toBeNull();
    expect(button('Cancel')).not.toBeNull();
    expect(button(LOWER)).toBeNull();
  });

  it('the cards that describe only the remaining work are gone; the questions, Applied CV and the disclaimer stay', () => {
    const c = show(a3());
    for (const gone of ['Cost basis (ETC)', 'Median (P50)', 'std dev', 'Charter Budget (P80)', 'Expected cost (ETC)']) {
      expect(c.textContent, gone).not.toContain(gone);
    }
    for (const kept of ['Project type', 'CV breakdown', 'ETC based on a P80+ schedule forecast', 'This is a planning heuristic, not a guarantee.']) {
      expect(c.textContent, kept).toContain(kept);
    }
    expect(screen.getAllByText('Applied CV')).toHaveLength(2); // the breakdown's row and the card
  });

  it('A6: more spent than planned', () => {
    show(projectOf([baseline(), extended({ actualCost: 70_000 })]));
    expect(changeTable()[2]).toEqual(['More spent than planned since Jul 1, 2026', '+$9,450']);
  });

  it('A32: spent exactly as planned reads $0, never "-$0"', () => {
    const c = show(projectOf([baseline(), extended({ actualCost: 60_550 })]));
    expect(changeTable()[2]).toEqual(['Spent as planned since Jul 1, 2026', '$0']);
    expect(c.textContent).not.toContain('-$0');
  });

  it('A17: a dash wherever the old figure is not known, and the budget row in full', () => {
    show(projectOf([withoutRecord(extended({ baselineBudget: 100_000 }))]));
    expect(changeTable().slice(1)).toEqual([
      ['Expected total cost', '—', '$129,358', '—'],
      ['Less spent than planned since Jul 1, 2026', '-$10,550'],
      ['Change in the estimate for the work left', '—'],
      ['Risk contingency', '—', '$16,698', '—'],
      ['Budget', '$100,000', '$146,056', '+$46,056'],
    ]);
  });

  it('A27: the money spent has used up the budget', () => {
    const c = show(projectOf([baseline(), halfWay({ baselineBudget: 40_000 })]));
    expect(c.textContent).toContain('To reach P80, this plan needs $97,750. The $50,000 already spent has used up your current $40,000 budget.');
    expect(c.textContent).not.toContain('likely to be enough');
  });

  it('A20: with a $0 budget only the first sentence', () => {
    const c = show(projectOf([withoutRecord(baseline({ baselineBudget: 0, actualCost: 50_000, actualsThroughDate: '2026-12-31' }))]));
    expect(c.textContent).toContain('To reach P80, this plan needs $97,750.');
    expect(c.textContent).not.toMatch(/Your current|likely/);
  });

  it('A29: on a P80 schedule, only the first sentence and no note; the table stays', () => {
    const c = show(a3());
    fireEvent.click(screen.getByLabelText(/^ETC based on a P80\+ schedule forecast/));
    expect(c.textContent).toContain('To reach P80, this plan needs $146,056.');
    expect(c.textContent).not.toMatch(/Your current|likely|Keeping your current/);
    expect(changeTable()[5]).toEqual(['Budget', '$121,041', '$146,056', '+$25,015']);
  });

  it('an optimism adjustment is named beside the expected cost it raises, exactly as typed', () => {
    const c = show(a3());
    expect(c.textContent).not.toContain('Expected total cost includes');
    fireEvent.click(screen.getByLabelText('Optimism-bias adjustment'));
    fireEvent.change(screen.getByLabelText('Optimism-bias uplift percent'), { target: { value: '7.5' } });
    expect(c.textContent).toContain('Expected total cost includes your +7.5% optimism adjustment on the work left.');
  });
});

describe('covers', () => {
  it('A2: one sentence and the reminder; no table, no chart, no other figure, and nothing to apply', () => {
    const c = show(a2());
    expect(c.textContent).toContain("Your current budget of $121,041 covers this plan. It's about 99% likely to be enough.");
    expect(c.textContent).toContain(LATE);
    expect(hasChangeTable()).toBe(false);
    expect(c.querySelector('canvas')).toBeNull();
    expect(c.textContent!.match(/\$[\d,]+/g)).toEqual(['$121,041']);
    expect(button(APPLY)).toBeNull();
    expect(button(LOWER)).not.toBeNull();
  });

  it('on a P80 schedule the chance goes', () => {
    const c = show(a2());
    fireEvent.click(screen.getByLabelText(/^ETC based on a P80\+ schedule forecast/));
    expect(c.textContent).toContain('Your current budget of $121,041 covers this plan.');
    expect(c.textContent).not.toContain('likely');
  });

  it('A10: nothing spent yet, so it asks for what has been', () => {
    const c = show(projectOf([baseline(), halfWay({ actualCost: 0 })]));
    expect(c.textContent).toContain("Actual Cost is $0. Enter what's been spent before setting a budget.");
    expect(c.textContent).toContain(LATE);
    expect(show(a2()).textContent, 'and not once something is spent').not.toContain('Actual Cost is $0');
  });
});

describe('lowering the budget', () => {
  it('B11: asks first, then saves exactly what Apply saves', () => {
    const saved: CharterBudget[] = [];
    const closed = vi.fn();
    show(a2(), (r) => saved.push(r), SETTINGS, closed);
    fireEvent.click(button(LOWER)!);
    const dialog = screen.getByRole('dialog', { name: 'Lower the budget from $121,041 to $97,750 (P80)?' });
    expect(saved).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lower budget' }));

    expect(saved).toHaveLength(1);
    expect(closed).toHaveBeenCalledWith(false);
    const { calculatedAt, ...record } = saved[0];
    expect(Date.parse(calculatedAt)).not.toBeNaN();
    expect(record).toEqual({
      riskProfile: charterRecord().riskProfile, distribution: 'normal', targetPercentile: 80, etcIsP80Schedule: false, derivedCV: 0.25,
      derivedSigma: expect.closeTo(86 * DAY * 0.25, 6), etcAtCalculation: expect.closeTo(86 * DAY, 6),
      adjustedCostBasis: expect.closeTo(86 * DAY, 6), medianAmount: expect.closeTo(86 * DAY, 6), charterBudgetAmount: 97_750,
      actualCostAtCalculation: 50_000, actualsThroughAtCalculation: '2026-12-31',
      budgetChange: { previousBudget: 121_041, previousExpectedCost: 100_000, spentVariance: expect.closeTo(-10_550.46, 2) },
    });
  });

  it('Cancel saves nothing, closes the question and puts focus back on its button', () => {
    const onApply = vi.fn();
    show(a2(), onApply);
    fireEvent.click(button(LOWER)!);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button(LOWER));
  });

  it('A19: at the same amount there is nothing to lower', () => {
    const c = show(projectOf([baseline(), extended({ baselineBudget: 146_056, charterBudget: changeRecord() })]));
    expect(c.textContent).toContain("Your current budget of $146,056 covers this plan. It's about 80% likely to be enough.");
    expect(button(LOWER)).toBeNull();
    expect(button('Cancel')).not.toBeNull();
  });

  it.each([
    ['stops being covered', 40_000], ['has nothing left to lower', 97_750],
  ])('the question goes if the plan %s while it is open', (_name, budget) => {
    const view = render(panelFor(a2()));
    fireEvent.click(button(LOWER)!);
    view.rerender(panelFor(projectOf([baseline(), halfWay({ baselineBudget: budget })])));
    expect(screen.queryByRole('dialog')).toBeNull();
    view.rerender(panelFor(a2()));
    expect(screen.queryByRole('dialog'), 'and does not come back by itself').toBeNull();
  });
});

describe('states with no figures: one message, and Cancel alone', () => {
  const free = { ...SETTINGS, laborRates: [{ role: 'Dev', hourlyRate: 0 }] };
  it.each([
    ['A8 needs a date', projectOf([baseline({ actualCost: 50_000 })]), SETTINGS, "Set an Actuals Through date first, so past months aren't counted twice."],
    ['A9 no work left', projectOf([baseline({ actualCost: 98_000, actualsThroughDate: '2027-04-30' })]), SETTINGS, 'This plan has no work left to budget for.'],
    ['A30 not priced, before work starts (B15)', projectOf([withoutRecord(baseline())]), free, "The work left in this plan has no cost. Check the labor rates for the team's roles."],
    ['not priced, after work has started', a2(), free, "The work left in this plan has no cost. Check the labor rates for the team's roles."],
  ] as [string, Project, Settings, string][])('%s', (_name, project, settings, words) => {
    const closed = vi.fn();
    const c = show(project, () => {}, settings, closed);
    expect(c.textContent).toContain(words);
    expect(c.textContent).not.toMatch(/\$|NaN|Percentile/);
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names).toEqual(['▶Charter Budget', 'Cancel']);
    fireEvent.click(button('Cancel')!);
    expect(closed).toHaveBeenCalledWith(false);
  });

  it("with no allocations at all, today's message comes first, even without a date", () => {
    const c = show(projectOf([baseline({ allocations: [], actualCost: 50_000 })]));
    expect(c.textContent).toContain('Enter team allocations first');
    expect(c.textContent).not.toContain('Actuals Through');
  });
});

describe('where the answers come from', () => {
  it('A14: names the reforecast and gives the date', () => {
    const c = show(projectOf([baseline({ charterBudget: olderRecord() }), withoutRecord(extended())]));
    expect(c.textContent).toContain('These answers come from the reforecast "Baseline".');
    expect(c.textContent).toContain(REVIEW);
  });

  it("the open reforecast's own answers: the date alone", () => {
    const c = show(a3());
    expect(c.textContent).toContain(REVIEW);
    expect(c.textContent).not.toContain('come from the reforecast');
  });

  it('both lines go while an answer on screen differs, and return when it is put back', () => {
    const c = show(projectOf([baseline({ charterBudget: olderRecord() }), withoutRecord(extended())]));
    fireEvent.change(screen.getByLabelText('Percentile'), { target: { value: '90' } });
    expect(c.textContent).not.toContain('These answers');
    fireEvent.change(screen.getByLabelText('Percentile'), { target: { value: '80' } });
    expect(c.textContent).toContain('These answers come from');
    expect(c.textContent).toContain(REVIEW);
  });

  it('with no record there is nothing to say', () => {
    expect(show(projectOf([withoutRecord(extended())])).textContent).not.toContain('These answers');
  });

  it('before work starts, only another reforecast is named', () => {
    const c = show(projectOf([baseline(), withoutRecord(copyOf(baseline(), 'Plan B', '2026-06-26T00:00:00.000Z'))]));
    expect(c.textContent).toContain('These answers come from the reforecast "Baseline".');
    expect(c.textContent).not.toContain('Do they still fit');
  });
});

describe('what Apply saves', () => {
  const apply = (project: Project) => {
    const saved: CharterBudget[] = [];
    show(project, (r) => saved.push(r));
    fireEvent.click(button(APPLY)!);
    return saved[0];
  };

  it('B2, B12: before work starts there is no Actuals Through key and no budgetChange', () => {
    const record = apply(projectOf([withoutRecord(baseline({ baselineBudget: 0 }))]));
    expect(record.charterBudgetAmount).toBe(121_041);
    expect(record.actualCostAtCalculation).toBe(0);
    expect('actualsThroughAtCalculation' in record).toBe(false);
    expect('budgetChange' in record).toBe(false);
  });

  it('B12: the old expected cost is null when it is not known', () => {
    const record = apply(projectOf([withoutRecord(extended({ baselineBudget: 100_000 }))]));
    expect(record.budgetChange).toEqual({ previousBudget: 100_000, previousExpectedCost: null, spentVariance: expect.closeTo(-10_550.46, 2) });
  });
});

describe("before work starts, today's panel", () => {
  it('[REGRESSION] shows its own cards and button, and none of the new ones', () => {
    const c = show(projectOf([baseline()]));
    for (const kept of ['Cost basis (ETC)', 'Median (P50)', 'std dev', 'Charter Budget (P80)', '$121,041']) expect(c.textContent, kept).toContain(kept);
    expect(c.textContent).not.toMatch(/To reach P80|covers this plan|likely|running late/);
    expect(c.querySelector('canvas')).not.toBeNull();
    expect(button(APPLY)).not.toBeNull();
  });
});

describe('the chart', () => {
  it('is drawn when it appears, though nothing in the calculation has changed', () => {
    const view = render(panelFor(a2()));
    expect(draw).not.toHaveBeenCalled();
    view.rerender(panelFor(projectOf([baseline(), halfWay({ baselineBudget: 40_000 })]))); // a lower budget is typed
    expect(view.container.querySelector('canvas')).not.toBeNull();
    expect(draw).toHaveBeenCalled();
    expect(draw.mock.lastCall![1]).toMatchObject({ percentile: 80, charterAmount: expect.closeTo(47_750, 0) });
  });
});

describe('for a screen reader', () => {
  it('the sentence is announced when an answer changes it, and the table names its rows and columns', () => {
    show(a3());
    const sentence = screen.getByText(/^To reach P80/);
    expect(sentence.closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.change(screen.getByLabelText('Percentile'), { target: { value: '90' } });
    expect(sentence.closest('[aria-live="polite"]')!.textContent).toMatch(/^To reach P90, this plan needs/);
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Before', 'New', 'Change']);
    expect(screen.getAllByRole('rowheader').map((h) => h.textContent)).toContain('Risk contingency');
  });
});
