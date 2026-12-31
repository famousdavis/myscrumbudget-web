// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useRef } from 'react';
import type { CharterBudgetResult, Distribution } from '@/types/domain';
import { useDarkMode } from '@/hooks/useDarkMode';
import { drawCharterChart } from './charterChart';

interface RemainingCostChartProps {
  result: CharterBudgetResult;
  distribution: Distribution;
  percentile: number;
  /** The id of the heading that names the chart, when it has one. */
  labelledBy?: string;
}

/**
 * The curve of what the remaining work may cost.
 *
 * ⚠️ Its own component so that it draws whenever it APPEARS (v0.51.0). Once work has started it comes and goes with the
 * panel's state: typing a lower budget brings it in with nothing in the calculation changed, and an effect in the panel,
 * which ran only on such a change, would leave it blank.
 */
export function RemainingCostChart({ result, distribution, percentile, labelledBy }: RemainingCostChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDark = useDarkMode();

  useEffect(() => {
    if (!canvasRef.current) return;
    drawCharterChart(canvasRef.current, {
      distribution,
      center: result.center,
      sigma: result.sigma,
      etc: result.etc,
      charterAmount: result.charterAmount,
      medianAmount: result.medianAmount,
      percentile,
      isDark,
    });
  }, [result, distribution, percentile, isDark]);

  return (
    <canvas
      ref={canvasRef}
      {...(labelledBy ? { role: 'img', 'aria-labelledby': labelledBy } : {})}
      className="h-40 w-full rounded border border-zinc-200 dark:border-zinc-800"
    />
  );
}
