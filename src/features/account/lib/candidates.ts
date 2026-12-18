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
import { projectFingerprint } from './fingerprint';
import { recogniseCopy, recogniseHold, type AccountRow, type ThisBrowser } from './recognise';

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

// ── The candidates (§7.6; contract §7.1 K4) ─────────────────────────────────────────────────────────────────────────

export interface Candidate {
  /** The record key: a project id, or `hold:{heldId}`. */
  key: string;
  kind: 'browser' | 'hold';
  name: string;
  /** B12: the earliest reforecast `createdAt`, or null. */
  createdOn: string | null;
  /** Listed with MAY_ALREADY_BE_IN_ACCOUNT, and not counted. */
  mayAlready: boolean;
  held: boolean;
  /** A hold of a project someone else owns (`fromSharedItem`); false for the owner's own (AMEND2). */
  shared: boolean;
  /** Listed in "Review…", left out of the count, the line and the automatic opening. */
  dismissed: boolean;
}

export interface Candidates {
  list: Candidate[];
  /** What "aren't in your account" counts: neither "may already be" nor dismissed. */
  counted: number;
}

export interface CandidateInput {
  uid: string;
  /** This browser's raw project list (null: unreadable, so nothing is listed). */
  browserProjects: unknown[] | null;
  holds: { heldId: string; sourceId: string; name: string; shared: boolean; project: unknown }[];
  /** Every upload record in this browser, of every account, by item key. */
  records: { uid: string; key: string; state: 'pending' | 'moved' | 'kept'; fp: string }[];
  rows: AccountRow[];
  me: ThisBrowser;
  dismissed: Set<string>;
}

/**
 * Every candidate source applies the same exclusions (K4): a `pending` record of ANY account, this account's `moved`
 * record (Close or the settle resolves it), an unchanged `kept` record of this account, a recognised earlier upload.
 * Returns also the holds recognised as landed (c), whose keys the caller removes (B15).
 */
export function buildCandidates(i: CandidateInput): { candidates: Candidates; landedHolds: string[] } {
  const excluded = (key: string, fp: string) => i.records.some((r) => r.key === key
    && (r.state === 'pending' || (r.uid === i.uid && (r.state === 'moved' || (r.state === 'kept' && r.fp === fp)))));
  const list: Candidate[] = [];
  const landedHolds: string[] = [];
  for (const p of i.browserProjects ?? []) {
    if (!isReadableForMove(p)) continue; // P6
    const project = p as { id: string; name: string } & Record<string, unknown>;
    if (excluded(project.id, projectFingerprint(project))) continue;
    const seen = recogniseCopy(project, i.rows, i.me);
    if (seen === 'recognised') continue;
    list.push({
      key: project.id, kind: 'browser', name: project.name, createdOn: earliestCreated(project as { reforecasts?: unknown }),
      mayAlready: seen === 'mayAlready', held: false, shared: false, dismissed: i.dismissed.has(project.id),
    });
  }
  for (const h of i.holds) {
    const key = `hold:${h.heldId}`;
    if (!isReadableForMove(h.project)) continue;
    const project = h.project as Record<string, unknown>;
    if (excluded(key, projectFingerprint(project))) continue;
    if (recogniseHold({ sourceId: h.sourceId, project }, i.rows)) { landedHolds.push(h.heldId); continue; }
    list.push({
      key, kind: 'hold', name: h.name, createdOn: earliestCreated(project as { reforecasts?: unknown }),
      mayAlready: false, held: true, shared: h.shared, dismissed: i.dismissed.has(key),
    });
  }
  return { candidates: { list, counted: list.filter((c) => !c.mayAlready && !c.dismissed).length }, landedHolds };
}
