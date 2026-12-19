// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * A signed-in session's export pipeline diagnostics, `msb:acct:session:{uid}` (A.2), read.
 *
 * Its own module, with no import of the session runtime, so the account repository's export can read it: the session
 * runtime imports the account repository, and `provenance.ts` (the writer) imports the session runtime.
 */
import type { ChangeLogEntry } from '@/lib/storage/fingerprint';
import { sessionKey } from './keys';

/** The record; [] when absent or unreadable (as `getChangeLog` reads this browser's). */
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
