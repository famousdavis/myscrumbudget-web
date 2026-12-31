// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The CV breakdown's signed percentages (v0.47.1, FRAME26 follow-up B2, decision D4).
 *
 * A favorable answer lowers the CV, and its row printed the typographic minus sign
 * (U+2212), so a copied "−5%" pasted into a spreadsheet as text. It now prints the
 * plain hyphen-minus, as the Charter Budget guide does: "-5%". The first test to
 * render this panel; jsdom has no canvas, and `drawCharterChart` returns early
 * when `getContext('2d')` is null.
 *
 * Falsified at v0.47.1 (each mutation reverted to a clean md5 afterwards):
 *  - '-' restored to '−' (U+2212): the "-5%", "-3%" and no-U+2212 assertions fail.
 *  - `f >= 0` changed to `f > 0`: a neutral row reads "-0%", so the "+0%" assertion fails.
 *  - the sign dropped for negatives: "5%" and "3%", so the "-5%" and "-3%" assertions fail.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { CharterBudgetPanel } from '../CharterBudgetPanel';
import { describeCharter } from '@/features/projects/lib/charterChange';

function renderPanel() {
  return render(
    <CharterBudgetPanel
      context={{ ...describeCharter(null, null, null, null, []), etc: 100000, hoursLeft: 1000 }}
      stale={false}
      open
      onOpenChange={vi.fn()}
      onApply={vi.fn()}
    />,
  );
}

/** The value cell of a CV breakdown row, found by the row's label. */
function breakdownValue(label: string): HTMLElement {
  const card = screen.getByText('CV breakdown').parentElement as HTMLElement;
  const labelCell = within(card).getByText(label);
  expect(labelCell.tagName).toBe('TD');
  return labelCell.nextElementSibling as HTMLElement;
}

describe('CharterBudgetPanel: CV breakdown signs (B2)', () => {
  // jsdom has no canvas: return the null context the chart already handles, without jsdom's
  // "Not implemented" warning on every render.
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a favorable answer prints a plain hyphen-minus: "-5%" and "-3%"', () => {
    renderPanel();
    fireEvent.change(screen.getByLabelText('Requirements clarity'), { target: { value: 'well' } });
    fireEvent.change(screen.getByLabelText('Org-change impact'), { target: { value: 'low' } });

    const req = breakdownValue('Requirements clarity');
    expect(req.textContent).toBe('-5%');
    expect(req.textContent!.codePointAt(0)).toBe(0x2d);
    expect(breakdownValue('Org-change impact').textContent).toBe('-3%');
  });

  it('a neutral answer prints "+0%" and an unfavorable one "+8%"', () => {
    renderPanel();
    // Team experience defaults to Some, which adds nothing.
    expect(breakdownValue('Team experience').textContent).toBe('+0%');
    fireEvent.change(screen.getByLabelText('Requirements clarity'), { target: { value: 'expl' } });
    expect(breakdownValue('Requirements clarity').textContent).toBe('+8%');
  });

  it('the panel prints no typographic minus sign (U+2212) anywhere', () => {
    const { container } = renderPanel();
    fireEvent.change(screen.getByLabelText('Requirements clarity'), { target: { value: 'well' } });
    fireEvent.change(screen.getByLabelText('Team experience'), { target: { value: 'high' } });
    fireEvent.change(screen.getByLabelText('Org-change impact'), { target: { value: 'low' } });
    fireEvent.change(screen.getByLabelText('Integration complexity'), { target: { value: 'solo' } });
    expect(container.textContent).not.toContain('−');
  });
});
