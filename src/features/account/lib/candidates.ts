// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's candidates (the SPEC's §7.3, §7.6; B9, B12).
 *
 * Readable for the move (B9): no project-level `assignments`, and every reforecast has a dated `startDate` and
 * `endDate` and arrays `assignments` and `allocations`. An unreadable project is never listed, moved or removed (P6);
 * stores from before v0.24.0 or v0.29.0 are such projects (R-MSB-9). The lenient `isValidProjectEntry` is NOT this
 * predicate: it accepts those stores.
 *
 * A row's date (B12) is the EARLIEST reforecast `createdAt` (`createdOn(...)`), or none.
 */
const DATED = /^\d{4}-\d{2}-\d{2}$/;

export function isReadableForMove(p: unknown): boolean {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  if ('assignments' in o) return false;
  if (!Array.isArray(o.reforecasts) || o.reforecasts.length === 0) return false;
  return o.reforecasts.every((rf) => {
    if (!rf || typeof rf !== 'object') return false;
    const r = rf as Record<string, unknown>;
    return typeof r.startDate === 'string' && DATED.test(r.startDate)
      && typeof r.endDate === 'string' && DATED.test(r.endDate)
      && Array.isArray(r.assignments) && Array.isArray(r.allocations);
  });
}

/** The earliest reforecast `createdAt` as YYYY-MM-DD, or null (B12). */
export function earliestCreated(p: { reforecasts?: unknown }): string | null {
  if (!Array.isArray(p.reforecasts)) return null;
  const dates = p.reforecasts
    .map((rf) => (rf && typeof rf === 'object' ? (rf as { createdAt?: unknown }).createdAt : undefined))
    .filter((d): d is string => typeof d === 'string' && d.length >= 10)
    .map((d) => d.slice(0, 10))
    .sort();
  return dates[0] ?? null;
}
