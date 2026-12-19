// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The recogniser (the SPEC's §7.6; B15): a copy in this browser that is already in the account is not offered.
 * It compares against SERVER-CONFIRMED rows only (`hasPendingWrites === false`): a row with pending writes may never
 * land, so equality to it proves nothing (B15: 30 landed rows removed, 20 not landed kept).
 *
 * - (a) the same id as an account project the person is a member of, with equal content (the pre-v0.49.3 copies);
 * - (b) equal content to a row whose `_originRef` is this browser's origin or workspace id;
 * - (c) a hold equal to its own `sourceId` row.
 *
 * Listed with MAY_ALREADY_BE_IN_ACCOUNT, uncounted: the same id with different content; equal content without the
 * origin; equal only to a row with pending writes.
 */
import { projectFingerprint } from './fingerprint';

export interface AccountRow {
  id: string;
  fp: string;
  originRef: string | null;
  hasPendingWrites: boolean;
  isMember: boolean;
}

export type Recognition = 'recognised' | 'mayAlready' | 'none';

export interface ThisBrowser {
  originRef: string | null;
  workspaceId: string | null;
}

export function recogniseCopy(local: { id: string } & Record<string, unknown>, rows: AccountRow[], me: ThisBrowser): Recognition {
  const fp = projectFingerprint(local);
  const confirmed = rows.filter((r) => !r.hasPendingWrites);
  const ours = (o: string | null) => o !== null && (o === me.originRef || o === me.workspaceId);
  if (confirmed.some((r) => r.id === local.id && r.isMember && r.fp === fp)) return 'recognised'; // (a)
  if (confirmed.some((r) => r.fp === fp && ours(r.originRef))) return 'recognised'; // (b)
  if (rows.some((r) => r.id === local.id) || rows.some((r) => r.fp === fp)) return 'mayAlready';
  return 'none';
}

/** (c): a hold whose write landed is recognised against its own source row, confirmed by the server. */
export function recogniseHold(hold: { sourceId: string; project: Record<string, unknown> }, rows: AccountRow[]): boolean {
  const fp = projectFingerprint(hold.project);
  return rows.some((r) => r.id === hold.sourceId && !r.hasPendingWrites && r.fp === fp);
}
