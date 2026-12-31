// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * One invented project for the Charter Budget tests: one person, full time, 2026-07-01 to 2027-04-30, planned at
 * $100,000, chartered at P80 before work started.
 *
 * ⚠️ The figures are worked out here by hand, never by the engine under test. The window holds 218 weekdays and there are
 * no holidays, so a day costs $100,000 / 218 and the hourly rate is that over 8. Every expected amount in the tests is a
 * literal for the same reason.
 */
import type { CharterBudget, PoolMember, Project, Reforecast, Settings } from '@/types/domain';

export const START = '2026-07-01';
export const END = '2027-04-30';
/** What one weekday of the plan costs. */
export const DAY = 100_000 / 218;

export const SETTINGS: Settings = {
  discountRateAnnual: 0,
  laborRates: [{ role: 'Dev', hourlyRate: DAY / 8 }],
  holidays: [],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
};
export const POOL: PoolMember[] = [{ id: 'pm1', name: 'Quill', role: 'Dev' }];

/** The one person's allocation in every month from `from` to `to` (YYYY-MM). */
export function staffed(from: string, to: string, allocation = 1): Reforecast['allocations'] {
  const out: Reforecast['allocations'] = [];
  let [y, m] = from.split('-').map(Number);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    out.push({ memberId: 'as1', month, allocation });
    if (month === to) return out;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
}

/** The record the first Apply writes: default answers, Normal, P80, $100,000 of work ahead. */
export function charterRecord(over: Partial<CharterBudget> = {}): CharterBudget {
  return {
    riskProfile: {
      projectType: 'custom', requirementsClarity: 'partial', teamExperience: 'some', orgChangeImpact: 'mod',
      integrationComplexity: 'mod', cvOverride: null, optimismUpliftPct: 0,
    },
    distribution: 'normal',
    targetPercentile: 80,
    etcIsP80Schedule: false,
    derivedCV: 0.25,
    derivedSigma: 25_000,
    etcAtCalculation: 100_000,
    adjustedCostBasis: 100_000,
    charterBudgetAmount: 121_041,
    medianAmount: 100_000,
    calculatedAt: '2026-07-01T15:00:00.000Z',
    actualCostAtCalculation: 0,
    ...over,
  };
}

/** The record as versions before v0.51.0 wrote it: none of the fields that release added. */
export function olderRecord(over: Partial<CharterBudget> = {}): CharterBudget {
  const { actualCostAtCalculation: _dropped, ...older } = charterRecord(over);
  void _dropped;
  return older;
}

/** The reforecast the budget was set on. */
export function baseline(over: Partial<Reforecast> = {}): Reforecast {
  return {
    id: 'baseline', name: 'Baseline', createdAt: '2026-06-25T00:00:00.000Z', startDate: START, endDate: END,
    reforecastDate: '2026-06-25', assignments: [{ id: 'as1', poolMemberId: 'pm1' }], allocations: staffed('2026-07', '2027-04'),
    productivityWindows: [], actualCost: 0, baselineBudget: 121_041, charterBudget: charterRecord(), ...over,
  };
}

/** A later reforecast copied from `source`. The record comes with it unless `over` says otherwise. */
export function copyOf(source: Reforecast, id: string, createdAt: string, over: Partial<Reforecast> = {}): Reforecast {
  return { ...structuredClone(source), id, name: id, createdAt, reforecastDate: createdAt.slice(0, 10), ...over };
}

/** `rf` without its record. */
export function withoutRecord(rf: Reforecast): Reforecast {
  const { charterBudget: _dropped, ...rest } = rf;
  void _dropped;
  return rest;
}

/** A project whose LAST reforecast is the open one, unless `activeId` names another. */
export function projectOf(reforecasts: Reforecast[], activeId = reforecasts[reforecasts.length - 1].id): Project {
  return { id: 'p1', name: 'Lantern Example', startDate: START, endDate: END, reforecasts, activeReforecastId: activeId };
}

/** Six months in: $50,000 spent through December 31. */
export function halfWay(over: Partial<Reforecast> = {}): Reforecast {
  return copyOf(baseline(), 'Week 26', '2027-01-04T00:00:00.000Z', {
    actualCost: 50_000, actualsThroughDate: '2026-12-31', ...over,
  });
}

/** The same point with four more months of work, to August 31. */
export function extended(over: Partial<Reforecast> = {}): Reforecast {
  return copyOf(halfWay(), 'Change', '2027-01-05T00:00:00.000Z', {
    endDate: '2027-08-31', allocations: staffed('2026-07', '2027-08'), ...over,
  });
}

/** The record that applying `extended()` writes. 173 weekdays of work were left. */
export function changeRecord(over: Partial<CharterBudget> = {}): CharterBudget {
  return charterRecord({
    etcAtCalculation: 173 * DAY, adjustedCostBasis: 173 * DAY, medianAmount: 173 * DAY, derivedSigma: 173 * DAY * 0.25,
    charterBudgetAmount: 146_056, calculatedAt: '2027-01-05T15:00:00.000Z', actualCostAtCalculation: 50_000,
    actualsThroughAtCalculation: '2026-12-31',
    budgetChange: { previousBudget: 121_041, previousExpectedCost: 100_000, spentVariance: 50_000 - 132 * DAY },
    ...over,
  });
}
