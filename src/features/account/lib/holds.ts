// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Holds (the SPEC's §9) and upload records (§7.1), in this browser's storage.
 *
 * A hold `unsent:{uid}:{heldId}` = `{sourceId, name, shared, at, fp, project}`: the open project page's unsent copy at
 * an ending, whole, from memory (M5). Removed at its move's Close, at "Stay signed in", or when recognised (§7.6c).
 *
 * An upload record `upload:{uid}:{browserId}` = `{accountId, at, fp, state, name}`, written AND READ BACK before the
 * move's first account write (§7.1): a record storage refused is a move that does not start.
 */
import { ACCT_PREFIX, unsentKey, uploadKey } from './keys';
import { projectFingerprint } from './fingerprint';
import type { HeldProject } from './endings';

export interface StoredHold extends HeldProject {
  heldId: string;
  at: string;
  fp: string;
}

function keysWith(s: Storage, prefix: string): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
  } catch { /* ignore */ }
  return out;
}

/** Writes each hold; returns the source ids storage refused (quota), which the ending names lost. */
export function writeHolds(s: Storage, uid: string, holds: HeldProject[], now: () => Date = () => new Date()): string[] {
  const refused: string[] = [];
  for (const h of holds) {
    const heldId = `${h.sourceId}-${now().getTime().toString(36)}`;
    const value: StoredHold = {
      ...h, heldId, at: now().toISOString(), fp: projectFingerprint(h.project as object),
    };
    try {
      s.setItem(unsentKey(uid, heldId), JSON.stringify(value));
    } catch {
      refused.push(h.sourceId);
    }
  }
  return refused;
}

/** This account's holds; a malformed record is skipped and left where it is. */
export function readHolds(s: Storage, uid: string): StoredHold[] {
  const prefix = `${ACCT_PREFIX.unsent}${uid}:`;
  const out: StoredHold[] = [];
  for (const k of keysWith(s, prefix)) {
    try {
      const v = JSON.parse(s.getItem(k) ?? 'null') as StoredHold | null;
      if (v && typeof v.sourceId === 'string' && v.project && typeof v.project === 'object') out.push(v);
    } catch { /* skipped */ }
  }
  return out;
}

export function removeHold(s: Storage, uid: string, heldId: string): void {
  try { s.removeItem(unsentKey(uid, heldId)); } catch { /* ignore */ }
}

export type UploadState = 'pending' | 'moved' | 'kept';
export interface UploadRecord {
  accountId: string;
  at: string;
  fp: string;
  state: UploadState;
  name: string;
}

/** §7.1: written, then read back; false when storage refused it or did not keep it. */
export function writeUploadRecord(s: Storage, uid: string, browserId: string, rec: UploadRecord): boolean {
  const key = uploadKey(uid, browserId);
  const raw = JSON.stringify(rec);
  try {
    s.setItem(key, raw);
    return s.getItem(key) === raw;
  } catch {
    return false;
  }
}

/** Drops a record (Close, the settle's pass, Keep refused by storage). */
export function removeUploadRecord(s: Storage, uid: string, browserId: string): void {
  try { s.removeItem(uploadKey(uid, browserId)); } catch { /* ignore */ }
}

/**
 * The browser ids that carry a `kept` record of ANY account (contract §7.4: a kept copy is shown signed out with the
 * marker). Content is not compared: an edited copy is a candidate again, but it is still a copy whose changes do not reach
 * the account, which is what the marker says. Unreadable storage marks nothing.
 */
export function keptBrowserIds(s: Storage): Set<string> {
  const out = new Set<string>();
  try {
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i);
      if (!key || !key.startsWith(ACCT_PREFIX.upload)) continue;
      const rest = key.slice(ACCT_PREFIX.upload.length);
      const sep = rest.indexOf(':'); // a uid has no colon; a browser id may
      if (sep <= 0) continue;
      const uid = rest.slice(0, sep);
      const browserId = rest.slice(sep + 1);
      if (readUploadRecord(s, uid, browserId)?.state === 'kept') out.add(browserId);
    }
  } catch { /* unreadable: no marker */ }
  return out;
}

export function readUploadRecord(s: Storage, uid: string, browserId: string): UploadRecord | null {
  try {
    const v = JSON.parse(s.getItem(uploadKey(uid, browserId)) ?? 'null') as UploadRecord | null;
    return v && typeof v.accountId === 'string' && ['pending', 'moved', 'kept'].includes(v.state) ? v : null;
  } catch {
    return null;
  }
}
