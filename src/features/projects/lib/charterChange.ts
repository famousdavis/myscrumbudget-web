// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What Charter Budget knows about a plan, before and after work starts (v0.51.0).
 *
 * The budget is the money already spent plus the chosen percentile of the work that is left. Once work has started the
 * panel also says what changed: the total expected when the budget was set against the total expected now, the part of
 * that which is money spent differently from plan, and how likely the current budget is to be enough.
 *
 * Two steps, so the page and the panel cannot disagree. `describeCharter` needs the project and depends on no answer:
 * the page calls it once and hands the result to both the tile and the panel. `describeChange` adds the answers on
 * screen. Pure functions; nothing here writes.
 */
import type {
  CharterBudget, CharterBudgetChange, CharterBudgetResult, Distribution, PoolMember, Project, ProjectMetrics, Reforecast,
  RiskProfile, Settings,
} from '@/types/domain';
import { calculateProjectMetrics } from '@/lib/calc';
import { chanceWithin } from '@/lib/calc/charterBudget';
import { resolveAssignments } from '@/lib/utils/teamResolution';
import { sanitizeCurrency } from '@/lib/utils/format';
import { isUsableCharterBudget } from '@/lib/utils/validation';

/** The answers a budget is worked out from. */
export interface CharterQuestion {
  profile: RiskProfile;
  distribution: Distribution;
  percentile: number;
  etcIsP80Schedule: boolean;
}

/** The stored record the panel takes its answers from. */
export interface FoundCharter {
  record: CharterBudget;
  /** The name of the reforecast that holds it. */
  from: string;
  /** Held by the open reforecast itself. */
  own: boolean;
}

/** "Set at P80 on Jul 1, 2026": present only while the budget is the one that was applied. */
export interface CharterLabel {
  percentile: number;
  calculatedAt: string;
}

export interface CharterContext {
  /** Cost of the work left; null with no allocations, or while settings load. */
  etc: number | null;
  hoursLeft: number;
  started: boolean;
  actualCost: number;
  actualsThroughDate: string | undefined;
  /** In whole dollars, as it is compared, matched and shown. A budget that cannot be read counts as $0. */
  currentBudget: number;
  found: FoundCharter | null;
  label: CharterLabel | null;
  /** The total expected when the current budget was set; null when that is not known. */
  previousExpectedCost: number | null;
  /** Spent less planned since the budget was set (positive: more than planned), and the date that is counted from. */
  spentVariance: number;
  since: string;
}

/** What the panel shows, first match first. 'started' splits into 'covers' and 'needs-more' once a budget is worked out. */
export type CharterState = 'no-allocations' | 'needs-date' | 'not-priced' | 'no-work' | 'not-started' | 'started';

/** One row of the table. `before` and `change` are null (a dash) when the old figure is not known. */
export interface ChangeRow {
  before: number | null;
  next: number;
  change: number | null;
}

export interface CharterChange {
  state: 'covers' | 'needs-more';
  newBudget: number;
  /** How likely the current budget is to be enough: a whole percent from 1 to 99, or null when none may be shown. */
  chance: number | null;
  /** The money already spent has used up the current budget, so there is no chance to give. */
  spentAll: boolean;
  rows: {
    expected: ChangeRow;
    spent: { amount: number; since: string };
    workLeft: number | null;
    contingency: ChangeRow;
    budget: ChangeRow & { before: number; change: number };
  };
  /** What the budget would be with the current contingency kept, when that is safer than the percentile asked for. */
  note: { contingency: number; amount: number; percent: number } | null;
  /** The new budget is at least $1 lower. */
  canLower: boolean;
  /** What Apply stores about the change. */
  budgetChange: CharterBudgetChange;
}

/** Whole dollars, and never the "-0" that would print as "-$0". */
const dollars = (n: number): number => Math.round(n) + 0;
const sameCents = (a: number, b: number): boolean => Math.round(a * 100) === Math.round(b * 100);

export function isStarted(rf: Reforecast): boolean {
  return rf.actualCost > 0 || rf.actualsThroughDate !== undefined;
}

/** The one sum: money spent, plus the chosen percentile of the work that is left. */
export function wholeBudget(actualCost: number, charterAmount: number): number {
  return Math.round(actualCost + charterAmount);
}

const budgetOf = (rf: Reforecast): number => (Number.isFinite(rf.baselineBudget) ? dollars(rf.baselineBudget) : 0);
const setThisBudget = (record: CharterBudget, budget: number): boolean => dollars(record.charterBudgetAmount) === budget;
const createdFirst = (a: Reforecast, b: Reforecast): number => a.createdAt.localeCompare(b.createdAt);

/**
 * The record to take answers from: the open reforecast's own, or else (a project from before v0.51.0, whose copies hold
 * none) another reforecast's: the newest that set this budget, otherwise the newest. A damaged record counts as absent.
 */
function findCharter(project: Project, open: Reforecast, budget: number): FoundCharter | null {
  if (isUsableCharterBudget(open.charterBudget)) return { record: open.charterBudget, from: open.name, own: true };
  const others = project.reforecasts
    .filter((rf) => rf.id !== open.id)
    .sort(createdFirst) // copies share one date; the sort below is stable, so the one created first is named
    .flatMap((rf) => (isUsableCharterBudget(rf.charterBudget) ? [{ record: rf.charterBudget, from: rf.name, own: false }] : []))
    .sort((a, b) => b.record.calculatedAt.localeCompare(a.record.calculatedAt));
  return others.find(({ record }) => setThisBudget(record, budget)) ?? others[0] ?? null;
}

/** The reforecast a budget was set on, or its oldest surviving copy: the first created of those that hold its record. */
function ownPlan(project: Project, record: CharterBudget): Reforecast {
  return project.reforecasts.filter((rf) => rf.charterBudget?.calculatedAt === record.calculatedAt).sort(createdFirst)[0];
}

interface Pricing {
  /** The cost of a reforecast's work after its own Actuals Through date, or of all of it without one. */
  workIn: (rf: Reforecast) => number;
  /** What a reforecast planned to spend from its start through a date; nothing without one. */
  plannedThrough: (rf: Reforecast, date: string | undefined) => number;
}

/**
 * Prices any reforecast of the project, not only the open one, with the engine that prices the open one.
 *
 * ⚠️ The spread keeps `_costSnapshot`, and the team is resolved with `_teamSnapshot`: without either, a member of a shared
 * project would price an older reforecast at their own rates, or at $0.
 */
function pricing(project: Project, settings: Settings, pool: PoolMember[]): Pricing {
  const price = (rf: Reforecast): ProjectMetrics => calculateProjectMetrics(
    { ...project, reforecasts: [rf], activeReforecastId: rf.id },
    settings,
    resolveAssignments(rf.assignments ?? [], pool, project._teamSnapshot),
  );
  return {
    workIn: (rf) => price(rf).etc,
    plannedThrough: (rf, date) => (date === undefined ? 0 : price({ ...rf, actualsThroughDate: date }).plannedCostToDate ?? 0),
  };
}

/**
 * The record and plan that say what the current budget was made of, or null when nothing reliable does.
 *
 * ⚠️ Another reforecast's record counts only if it set THIS budget. Otherwise it is some other budget's (a proposal that
 * was turned down, or the charter before a budget was typed by hand), and its figures would explain a change nobody made.
 */
function previousSplit(
  project: Project, open: Reforecast, found: FoundCharter | null, budget: number, { workIn }: Pricing,
): { record: CharterBudget; plan: Reforecast } | null {
  if (!found || !(found.own || setThisBudget(found.record, budget))) return null;
  const { record } = found;
  const setThrough = record.actualsThroughAtCalculation;
  if (setThrough !== undefined && (open.actualsThroughDate ?? '') < setThrough) return null; // the date was moved back
  const plan = ownPlan(project, record);
  // Versions before v0.51.0 applied the work left as if it were the whole budget. Their record does not say what had been
  // spent, so once its plan has started it is trusted only if it was worked out on the plan in full.
  const saysWhatWasSpent = record.actualCostAtCalculation !== undefined;
  if (!saysWhatWasSpent && isStarted(plan) && !sameCents(workIn({ ...plan, actualsThroughDate: undefined }), record.etcAtCalculation)) {
    return null;
  }
  return { record, plan };
}

/** The total expected when the budget was set, and spending since then against that budget's own plan. */
function sinceBudget(
  project: Project, open: Reforecast, found: FoundCharter | null, budget: number, prices: Pricing,
): Pick<CharterContext, 'previousExpectedCost' | 'spentVariance' | 'since'> {
  const { plannedThrough } = prices;
  const split = previousSplit(project, open, found, budget, prices);
  if (!split) {
    // Not known: spending is compared with the open plan, from its start.
    const planned = plannedThrough(open, open.actualsThroughDate);
    return { previousExpectedCost: null, spentVariance: open.actualCost - planned, since: open.startDate };
  }
  const { record, plan } = split;
  const spentThen = record.actualCostAtCalculation ?? 0;
  // ⚠️ Priced from the budget's own plan, not the open one: past months tidied or cleared in a later copy change nothing.
  const planned = plannedThrough(plan, open.actualsThroughDate) - plannedThrough(plan, record.actualsThroughAtCalculation);
  return {
    previousExpectedCost: spentThen + record.adjustedCostBasis,
    spentVariance: open.actualCost - spentThen - planned,
    since: record.actualsThroughAtCalculation ?? plan.startDate,
  };
}

/** Everything the tile and the panel need that does not depend on the answers on screen. */
export function describeCharter(
  project: Project | null, active: Reforecast | null | undefined, metrics: ProjectMetrics | null, settings: Settings | null, pool: PoolMember[],
): CharterContext {
  const nothing = { previousExpectedCost: null, spentVariance: 0, since: active?.startDate ?? '' };
  if (!project || !active) {
    return {
      etc: null, hoursLeft: 0, started: false, actualCost: 0, actualsThroughDate: undefined, currentBudget: 0, found: null, label: null,
      ...nothing,
    };
  }
  // An Actual Cost that cannot be read counts as $0, as a budget does: it is added to the new budget.
  const open = { ...active, actualCost: sanitizeCurrency(active.actualCost) };
  const started = isStarted(open);
  const currentBudget = budgetOf(open);
  const found = findCharter(project, open, currentBudget);
  return {
    etc: metrics ? metrics.etc : null,
    hoursLeft: metrics ? metrics.totalHours : 0,
    started,
    actualCost: open.actualCost,
    actualsThroughDate: open.actualsThroughDate,
    currentBudget,
    found,
    label: found && setThisBudget(found.record, currentBudget)
      ? { percentile: found.record.targetPercentile, calculatedAt: found.record.calculatedAt }
      : null,
    ...(started && metrics && settings ? sinceBudget(project, open, found, currentBudget, pricing(project, settings, pool)) : nothing),
  };
}

export function charterState({ etc, hoursLeft, started, actualCost, actualsThroughDate }: CharterContext): CharterState {
  if (etc === null) return 'no-allocations';
  if (actualCost > 0 && actualsThroughDate === undefined) return 'needs-date'; // months already spent would count twice
  if (!(etc > 0)) return hoursLeft > 0 ? 'not-priced' : 'no-work'; // no percentile of nothing: it came out as NaN
  return started ? 'started' : 'not-started';
}

/**
 * Has the estimate moved since this budget was applied? Only before work starts: afterwards the estimate falls every week,
 * and re-applying is not what a falling estimate calls for. And only beside the label: a typed budget is nobody's charter.
 */
export function charterIsStale({ etc, started, label, found }: CharterContext): boolean {
  if (started || !label || !found) return false;
  return etc === null || !sameCents(etc, found.record.etcAtCalculation);
}

const wholePercent = (share: number): number => Math.max(1, Math.min(99, Math.round(share * 100)));
const row = (before: number | null, next: number): ChangeRow => ({ before, next, change: before === null ? null : next - before });

/**
 * The new budget and what explains it, for a plan in the 'started' state.
 *
 * Every amount is rounded to the dollar first and the rest worked out from the rounded ones, so the table adds up as shown.
 */
export function describeChange(context: CharterContext, question: CharterQuestion, result: CharterBudgetResult): CharterChange {
  const { actualCost, currentBudget, previousExpectedCost, label } = context;
  const newBudget = wholeBudget(actualCost, result.charterAmount);
  const state = newBudget > currentBudget ? 'needs-more' : 'covers';

  const expectedNext = dollars(actualCost + result.center);
  const expectedBefore = previousExpectedCost === null ? null : dollars(previousExpectedCost);
  const expected = row(expectedBefore, expectedNext);
  const spent = dollars(context.spentVariance);
  const contingencyBefore = expectedBefore === null ? null : currentBudget - expectedBefore;

  const shareWithin = (budget: number): number =>
    chanceWithin(question.profile, question.distribution, result.etc, budget - actualCost);
  // On a P80 schedule the estimate is not the expected cost, so no chance can be read from it.
  const chanceApplies = !question.etcIsP80Schedule && currentBudget > 0;
  const spentAll = chanceApplies && actualCost >= currentBudget;

  return {
    state,
    newBudget,
    chance: chanceApplies && !spentAll ? wholePercent(shareWithin(currentBudget)) : null,
    spentAll,
    rows: {
      expected,
      spent: { amount: spent, since: context.since },
      workLeft: expected.change === null ? null : expected.change - spent,
      contingency: row(contingencyBefore, newBudget - expectedNext),
      budget: { before: currentBudget, next: newBudget, change: newBudget - currentBudget },
    },
    // Only for a budget that was applied (`label`): after a typed one the difference is not a contingency anyone chose.
    note: state === 'needs-more' && label && contingencyBefore !== null && previousExpectedCost !== null && !question.etcIsP80Schedule
      ? keepingContingency(contingencyBefore, actualCost + result.center + currentBudget - previousExpectedCost, question.percentile, shareWithin)
      : null,
    canLower: newBudget < currentBudget,
    budgetChange: { previousBudget: currentBudget, previousExpectedCost, spentVariance: context.spentVariance },
  };
}

function keepingContingency(
  contingency: number, budget: number, percentile: number, shareWithin: (budget: number) => number,
): CharterChange['note'] {
  const amount = dollars(budget);
  const share = shareWithin(amount);
  return Math.round(share * 100) > percentile ? { contingency, amount, percent: wholePercent(share) } : null;
}
