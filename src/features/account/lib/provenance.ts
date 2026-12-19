// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Export pipeline diagnostics, by place (v0.50.0; the SPEC's §3, §11 "Provenance", A.2; B21).
 *
 * Every structural operation is recorded where its write went:
 *   - **this browser** (`place` null): this browser's workspace reconciliation token (`msb:originRef`, set lazily on a
 *     first add, as before) and its export pipeline diagnostics (`msb:changeLog`). Byte-for-byte what v0.49.3 did.
 *   - **the account** (`place` = the settled person's uid): that sign-in's own diagnostics, `msb:acct:session:{uid}`,
 *     which a signed-in export carries (A.2) and every ending of that uid removes (§8 step 3). **This browser's pair is
 *     never written** (B21: written only while signed out).
 *
 * ⚠️ Found in the build (RULING-W7-msb7 R2): until this module, every hook wrote this browser's pair whatever the
 * session, so a signed-in add set this browser's origin and put the account's operations in this browser's log.
 *
 * ⚠️ A record for a session that has ended is dropped, not written. Its ending removed `session:{uid}`; writing it again
 * afterwards would leave an account id in this browser after the session (I8, T3). It is also never moved to this
 * browser's log, which records only what was done here.
 */
import {
  appendToChangeLog, ensureOriginRef, CHANGELOG_MAX_ENTRIES, type ChangeLogEntry,
} from '@/lib/storage/fingerprint';
import { sessionKey } from './keys';
import { getSessionStore, isCurrentSessionUid } from './sessionRuntime';

/** Where a write made now goes: the settled person's uid, or null for this browser. */
export function placeNow(): string | null {
  const s = getSessionStore().getState();
  return s.status === 'signedIn' && s.user ? s.user.uid : null;
}

/** A signed-in session's diagnostics; [] when absent or unreadable (as `getChangeLog` reads this browser's). */
export function readSessionLog(uid: string): ChangeLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(sessionKey(uid));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChangeLogEntry[]) : [];
  } catch {
    return [];
  }
}

/**
 * Records one structural operation at `place`. `origin`: this operation, signed out, sets this browser's token if it
 * has none (the call sites that did so before v0.50.0; deletes and archives never did). Signed in it means nothing: a
 * signed-in export's token is the uid (A.2), and nothing is stored for it.
 */
export function recordOperation(
  place: string | null,
  entry: Omit<ChangeLogEntry, 't'>,
  { origin = false }: { origin?: boolean } = {},
): void {
  if (typeof window === 'undefined') return;
  if (place === null) {
    if (origin) ensureOriginRef();
    appendToChangeLog(entry);
    return;
  }
  if (!isCurrentSessionUid(place)) return;
  const updated = [...readSessionLog(place), { ...entry, t: Math.floor(Date.now() / 1000) }];
  const capped = updated.length > CHANGELOG_MAX_ENTRIES ? updated.slice(updated.length - CHANGELOG_MAX_ENTRIES) : updated;
  try {
    localStorage.setItem(sessionKey(place), JSON.stringify(capped));
  } catch {
    // Storage refused (quota): the diagnostics are best effort, as this browser's always were. Nothing else is touched.
  }
}
