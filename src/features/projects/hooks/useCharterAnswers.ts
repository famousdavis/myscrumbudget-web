// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useCallback, useMemo, useState } from 'react';
import type { CharterBudget, Distribution, RiskProfile } from '@/types/domain';
import { CV_CEILING, CV_FLOOR, UPLIFT_MAX } from '@/lib/calc/charterBudget';
import type { CharterQuestion } from '@/features/projects/lib/charterChange';

/** The Charter Budget panel's fields as they stand on screen. The two percentages are the text in their boxes. */
export interface CharterAnswers {
  projectType: RiskProfile['projectType'];
  requirementsClarity: RiskProfile['requirementsClarity'];
  teamExperience: RiskProfile['teamExperience'];
  orgChangeImpact: RiskProfile['orgChangeImpact'];
  integrationComplexity: RiskProfile['integrationComplexity'];
  distribution: Distribution;
  percentile: number;
  etcIsP80Schedule: boolean;
  cvOverrideEnabled: boolean;
  cvOverrideInput: string;
  upliftEnabled: boolean;
  upliftInput: string;
}

const DEFAULT_QUESTION: CharterQuestion = {
  profile: {
    projectType: 'custom', requirementsClarity: 'partial', teamExperience: 'some', orgChangeImpact: 'mod', integrationComplexity: 'mod',
    cvOverride: null, optimismUpliftPct: 0,
  },
  distribution: 'normal',
  percentile: 80,
  etcIsP80Schedule: false,
};

/** Parse a percentage as typed into a clamped fraction. Anything else gives the fallback. */
function parsePercent(input: string, min: number, max: number, fallback: number): number {
  const parsed = parseFloat(input.replace('%', '').trim());
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed / 100));
}

/**
 * A stored fraction as the text that gives it back: 0.255 → "25.5". Not rounded to a whole percent, as it was before
 * v0.51.0: a budget would then be worked out from different answers each time the panel opened. The 12 digits only drop
 * the tail that multiplying by 100 leaves (0.07 × 100 = 7.000000000000001).
 */
export const percentText = (fraction: number): string => String(Number((fraction * 100).toPrecision(12)));

function questionOf(record: CharterBudget | null): CharterQuestion {
  if (!record) return DEFAULT_QUESTION;
  return {
    profile: record.riskProfile, distribution: record.distribution, percentile: record.targetPercentile, etcIsP80Schedule: record.etcIsP80Schedule,
  };
}

function toAnswers({ profile, ...rest }: CharterQuestion): CharterAnswers {
  const { cvOverride, optimismUpliftPct, ...choices } = profile;
  return {
    ...choices,
    ...rest,
    cvOverrideEnabled: cvOverride !== null,
    cvOverrideInput: cvOverride === null ? '' : percentText(cvOverride),
    upliftEnabled: optimismUpliftPct > 0,
    upliftInput: optimismUpliftPct > 0 ? percentText(optimismUpliftPct) : '',
  };
}

function toQuestion(a: CharterAnswers): CharterQuestion {
  return {
    profile: {
      projectType: a.projectType,
      requirementsClarity: a.requirementsClarity,
      teamExperience: a.teamExperience,
      orgChangeImpact: a.orgChangeImpact,
      integrationComplexity: a.integrationComplexity,
      cvOverride: a.cvOverrideEnabled ? parsePercent(a.cvOverrideInput, CV_FLOOR, CV_CEILING, CV_FLOOR) : null,
      optimismUpliftPct: a.upliftEnabled ? parsePercent(a.upliftInput, 0, UPLIFT_MAX, 0) : 0,
    },
    distribution: a.distribution,
    percentile: a.percentile,
    etcIsP80Schedule: a.etcIsP80Schedule,
  };
}

const sameFraction = (a: number | null, b: number | null): boolean =>
  a === b || (a !== null && b !== null && Math.abs(a - b) < 1e-9);

function sameQuestion(a: CharterQuestion, b: CharterQuestion): boolean {
  const [p, q] = [a.profile, b.profile];
  return p.projectType === q.projectType
    && p.requirementsClarity === q.requirementsClarity
    && p.teamExperience === q.teamExperience
    && p.orgChangeImpact === q.orgChangeImpact
    && p.integrationComplexity === q.integrationComplexity
    && sameFraction(p.cvOverride, q.cvOverride)
    && sameFraction(p.optimismUpliftPct, q.optimismUpliftPct)
    && a.distribution === b.distribution
    && a.percentile === b.percentile
    && a.etcIsP80Schedule === b.etcIsP80Schedule;
}

interface Held {
  /** The date of the record these answers were last compared with, which is its identity: every copy of it shares one. */
  recordAt: string | null;
  /** That record's answers; the defaults when there was none. */
  recordSays: CharterQuestion;
  answers: CharterAnswers;
}

function hold(record: CharterBudget | null, answers = toAnswers(questionOf(record))): Held {
  return { recordAt: record?.calculatedAt ?? null, recordSays: questionOf(record), answers };
}

/**
 * The record has changed: applied here, undone, redone, or saved by a colleague.
 *
 * Its answers are taken if those on screen are the old record's, so nobody has changed one. Otherwise the person's stay,
 * as an open draft does everywhere else in the app. With no record left (Undo of a first Apply) there is nothing to take,
 * and what is on screen stays.
 *
 * Apply needs no rule of its own. The answers just applied are kept, and they are the new record's own, which is what the
 * next change compares them with: Undo then takes the earlier ones.
 */
function follow(held: Held, record: CharterBudget | null): Held {
  if (!record) return hold(null, held.answers);
  const unchanged = sameQuestion(toQuestion(held.answers), held.recordSays);
  return unchanged ? hold(record) : hold(record, held.answers);
}

/**
 * The panel's answers, kept in step with the record they come from.
 *
 * ⚠️ The record is followed by setting state WHILE RENDERING, on a condition that is false on the next pass. An effect
 * would paint the old answers beside the new record first, and a `key` on the panel would discard what the person typed.
 */
export function useCharterAnswers(record: CharterBudget | null) {
  const [held, setHeld] = useState(() => hold(record));
  if (held.recordAt !== (record?.calculatedAt ?? null)) setHeld(follow(held, record));

  const change = useCallback((patch: Partial<CharterAnswers>) => {
    setHeld((prev) => ({ ...prev, answers: { ...prev.answers, ...patch } }));
  }, []);

  const { answers, recordSays } = held;
  const question = useMemo(() => toQuestion(answers), [answers]);
  return {
    answers,
    change,
    question,
    /** The answers on screen are the record's own, so the panel may say where they came from. */
    matchesRecord: record !== null && sameQuestion(question, recordSays),
  };
}
