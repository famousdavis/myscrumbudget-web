// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import type { ProjectMetrics, TrafficLightThresholds, TrafficLightStatus } from '@/types/domain';

export const DEFAULT_THRESHOLDS: TrafficLightThresholds = {
  amberPercent: 5,
  redPercent: 15,
  violetPercent: 20,
};

/**
 * Determine traffic-light status from project metrics.
 *
 * Uses variancePercent (positive = over budget):
 *   - Red:    variancePercent > redPercent
 *   - Amber:  amberPercent < variancePercent ≤ redPercent
 *   - Green:  -violetPercent ≤ variancePercent ≤ amberPercent (on or near budget)
 *   - Violet: variancePercent < -violetPercent (significantly under budget)
 */
export function getTrafficLightStatus(
  metrics: ProjectMetrics,
  thresholds: TrafficLightThresholds,
): TrafficLightStatus {
  const vp = metrics.variancePercent;
  // Order is safe: positive vp satisfies only red/amber checks; negative vp
  // can only satisfy the violet check. The two halves are mutually exclusive.
  if (vp > thresholds.redPercent) return 'red';
  if (vp > thresholds.amberPercent) return 'amber';
  if (vp < -thresholds.violetPercent) return 'violet';
  return 'green';
}

/**
 * Get display properties for a traffic-light status.
 * Returns color classes (with dark variants), a Unicode indicator,
 * and a text label for accessibility.
 *
 * The light colours are the -700 shades since v0.47.2, so the label reads at 4.5:1 or better on white and on every
 * dashboard tile tint (lowest, on the slate tint: green 4.51, amber 4.59, red 5.86; violet-600 5.38). They were
 * green-600 (3.21 on white), amber-500 (2.13) and red-600 (4.76 on white, 4.35 on the slate tint).
 */
export function getTrafficLightDisplay(status: TrafficLightStatus): {
  color: string;
  indicator: string;
  label: string;
} {
  switch (status) {
    case 'green':
      return {
        color: 'text-green-700 dark:text-green-400',
        indicator: '\u25CF',
        label: 'On Track',
      };
    case 'amber':
      return {
        color: 'text-amber-700 dark:text-amber-400',
        indicator: '\u25CF',
        label: 'At Risk',
      };
    case 'red':
      return {
        color: 'text-red-700 dark:text-red-400',
        indicator: '\u25CF',
        label: 'Over Budget',
      };
    case 'violet':
      return {
        color: 'text-violet-600 dark:text-violet-400',
        indicator: '\u25CF',
        label: 'Under Budget',
      };
  }
}
