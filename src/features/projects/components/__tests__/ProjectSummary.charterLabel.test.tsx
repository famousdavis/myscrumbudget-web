// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Baseline Budget tile's charter line (v0.51.0): "Set at P80 on Jul 1, 2026" while the budget is the one that was
 * applied, "stale" only beside it, and a link that says Edit when there are saved answers to edit.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ProjectSummary } from '../ProjectSummary';
import { baseline, projectOf } from '@/test/charterFixture';

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string; [k: string]: unknown }) => <a href={href} {...rest}>{children}</a>,
}));

type Props = Partial<React.ComponentProps<typeof ProjectSummary>>;
const LABEL = { percentile: 80, calculatedAt: '2026-07-01T15:00:00.000Z' };
function tile(props: Props) {
  const rf = baseline();
  render(<ProjectSummary project={projectOf([rf])} activeReforecast={rf} actualCost={0} baselineBudget={121_041} onOpenCharter={() => {}} {...props} />);
  return screen.getByRole('button', { name: 'Edit Baseline Budget' });
}

describe('the charter line on the Baseline Budget tile', () => {
  it('[FAILS-TODAY] says at what percentile and on what day the budget was set, and nothing about the distribution', () => {
    const t = tile({ charterLabel: LABEL, charterFound: true });
    expect(t.textContent).toBe('Baseline Budget$121,041Set at P80 on Jul 1, 2026Edit charter budget →');
  });

  it('a typed budget has the link alone, which still says Edit', () => {
    expect(tile({ charterLabel: null, charterFound: true }).textContent).toBe('Baseline Budget$121,041Edit charter budget →');
  });

  it('with no saved answers anywhere the link says Set', () => {
    expect(tile({ charterLabel: null, charterFound: false }).textContent).toBe('Baseline Budget$121,041Set charter budget →');
  });

  it('"stale" stands beside the label, and never without it', () => {
    expect(tile({ charterLabel: LABEL, charterFound: true, charterStale: true }).textContent).toContain('Set at P80 on Jul 1, 2026· stale');
    document.body.innerHTML = '';
    expect(tile({ charterLabel: null, charterFound: true, charterStale: true }).textContent).not.toContain('stale');
  });

  it('a screen reader hears the label with the amount, and the link opens the panel without opening the tile for editing', () => {
    const open = vi.fn();
    const t = tile({ charterLabel: LABEL, charterFound: true, onOpenCharter: open });
    expect(t).toHaveAccessibleDescription(/\$121,041 Set at P80 on Jul 1, 2026/);
    fireEvent.click(screen.getByRole('button', { name: /Edit charter budget/ }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('spinbutton')).toBeNull();
  });
});
