// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The answers on the Charter Budget panel and the record they come from: when a new record's answers are taken, when the
 * person's own are kept, and that a percentage comes back exactly as it was saved.
 */
import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { CharterBudget } from '@/types/domain';
import { useCharterAnswers } from '../useCharterAnswers';
import { charterRecord } from '@/test/charterFixture';

const at = (day: number, over: Partial<CharterBudget> = {}) => charterRecord({ calculatedAt: `2027-01-0${day}T15:00:00.000Z`, ...over });
const profile = (over: Partial<CharterBudget['riskProfile']>) => ({ riskProfile: { ...charterRecord().riskProfile, ...over } });

function open(record: CharterBudget | null) {
  const view = renderHook((props: { record: CharterBudget | null }) => useCharterAnswers(props.record), { initialProps: { record } });
  return {
    get now() { return view.result.current; },
    change: (patch: Parameters<typeof view.result.current.change>[0]) => act(() => view.result.current.change(patch)),
    record: (next: CharterBudget | null) => view.rerender({ record: next }),
  };
}

describe('percentages come back exactly as saved', () => {
  it.each([[0.255, '25.5'], [0.25, '25'], [0.083, '8.3'], [0.3333, '33.33'], [0.5, '50']])('a CV override of %d reads %s', (cv, text) => {
    const { now } = open(at(1, profile({ cvOverride: cv })));
    expect(now.answers.cvOverrideInput).toBe(text);
    expect(now.question.profile.cvOverride).toBe(cv);
    expect(now.matchesRecord).toBe(true);
  });

  it.each([[0.075, '7.5'], [0.004, '0.4'], [0.07, '7'], [1, '100']])('an optimism adjustment of %d reads %s', (uplift, text) => {
    const { now } = open(at(1, profile({ optimismUpliftPct: uplift })));
    expect(now.answers.upliftEnabled).toBe(true);
    expect(now.answers.upliftInput).toBe(text);
    expect(now.question.profile.optimismUpliftPct).toBe(uplift);
  });
});

describe('a new record arrives', () => {
  it('nothing changed here: its answers are taken', () => {
    const panel = open(at(1));
    panel.record(at(2, { targetPercentile: 95, distribution: 'lognormal', etcIsP80Schedule: true, ...profile({ projectType: 'ai' }) }));
    expect(panel.now.question).toEqual({
      profile: { ...charterRecord().riskProfile, projectType: 'ai' }, distribution: 'lognormal', percentile: 95, etcIsP80Schedule: true,
    });
    expect(panel.now.matchesRecord).toBe(true);
  });

  it("one answer changed here: the person's stay, and they no longer match", () => {
    const panel = open(at(1));
    panel.change({ teamExperience: 'new' });
    expect(panel.now.matchesRecord).toBe(false);
    panel.record(at(2, { targetPercentile: 95 }));
    expect(panel.now.question.profile.teamExperience).toBe('new');
    expect(panel.now.question.percentile).toBe(80);
    expect(panel.now.matchesRecord).toBe(false);
  });

  it('the answers just applied, then Undo, Redo and Undo: the panel follows each time', () => {
    const panel = open(at(1));
    panel.change({ percentile: 90 });
    panel.record(at(2, { targetPercentile: 90 })); // Apply
    expect(panel.now.matchesRecord).toBe(true);
    panel.record(at(1));
    expect(panel.now.question.percentile).toBe(80);
    panel.record(at(2, { targetPercentile: 90 }));
    expect(panel.now.question.percentile).toBe(90);
    panel.record(at(1));
    expect(panel.now.question.percentile).toBe(80);
  });

  it('no record left (Undo of a first Apply): the answers stay on screen', () => {
    const panel = open(null);
    panel.change({ percentile: 90, projectType: 'ai' });
    panel.record(at(1, { targetPercentile: 90, ...profile({ projectType: 'ai' }) }));
    panel.record(null);
    expect(panel.now.question.percentile).toBe(90);
    expect(panel.now.question.profile.projectType).toBe('ai');
    expect(panel.now.matchesRecord).toBe(false);
  });

  it('a first record over answers nobody touched is taken; over changed ones it is not', () => {
    const untouched = open(null);
    untouched.record(at(1, { targetPercentile: 95 }));
    expect(untouched.now.question.percentile).toBe(95);
    const changed = open(null);
    changed.change({ percentile: 60 });
    changed.record(at(1, { targetPercentile: 95 }));
    expect(changed.now.question.percentile).toBe(60);
  });

  it('the same record on a new object (an unrelated save) disturbs nothing', () => {
    const panel = open(at(1));
    panel.change({ percentile: 90 });
    panel.record(at(1));
    expect(panel.now.question.percentile).toBe(90);
  });
});
