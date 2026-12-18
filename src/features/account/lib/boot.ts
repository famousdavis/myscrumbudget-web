// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { ACCT, LEGACY, LOG_KEY, ORIGIN_KEY, TOS_KEY, WORKSPACE_KEY, sessionKey } from './keys';

/**
 * The boot phase (ACCOUNT-CONTRACT §3.4; the SPEC's §4.1, §4.4, with B3, B18, C4 and C9).
 *
 * Runs once per browser at module evaluation, before any store is read. It needs no account. It never throws, writes its
 * records only where they are absent, and deletes a retired key only on a later load than the one that recorded it (P8).
 *
 * - `oldMode`: `cloud` when `msb:storageMode` is `cloud`; `local-signed-in` when a Terms acceptance is stored and the
 *   mode is absent or `local` (B18: 32 of 93 captured states have no mode key); otherwise `signed-out`.
 * - The hint, on the live signal: a stored acceptance of any version, or the mode `cloud`. Its false positives (a
 *   popup closed after the Terms tick; Cloud with an ended session; an invitation's Cloud left signed out) each cost one
 *   bounded wait (R-MSB-4).
 * - Set aside in `fromSession`, written and then read back: the Export Attribution whenever present; the change log and
 *   origin when `oldMode` is `cloud`, or when the origin is not this browser's workspace id (it may be an account id,
 *   which only auth's first report can tell). The set-aside log and origin leave their keys only once the record is
 *   known to be stored. Values are kept as raw strings: the boot parses nothing, so a malformed value cannot throw.
 * - Copied: `msb:ratesReviewed` → `msb:acct:ratesReviewed`.
 * - **C9:** `boot` is written only after `fromSession` (when one is needed) has been read back. If storage refused it, this
 *   load is not booted, so the next load boots again instead of deleting the legacy keys it was to replace.
 */

export type OldMode = 'cloud' | 'local-signed-in' | 'signed-out';

export interface SetAside {
  oldMode: OldMode;
  attribution?: string;
  origin?: string | null;
  log?: string | null;
  logReason?: 'cloud' | 'origin-not-workspace';
}

export interface BootResult {
  /** The boot ran at this load (false on a later load, and when it threw). */
  ran: boolean;
  /** On a later load: the retired keys it deleted. */
  laterLoad?: string[];
  /** What was set aside, if anything. */
  setAside?: SetAside | null;
  /** The set-aside record was written and read back (true when nothing needed one). */
  stored?: boolean;
}

function get(s: Storage, k: string): string | null {
  try {
    return s.getItem(k);
  } catch {
    return null;
  }
}

function setIfAbsent(s: Storage, k: string, v: string): void {
  try {
    if (s.getItem(k) === null) s.setItem(k, v);
  } catch {
    /* refused: the boot never throws */
  }
}

function del(s: Storage, k: string): void {
  try {
    s.removeItem(k);
  } catch {
    /* ignore */
  }
}

function isOldMode(v: string | null): v is OldMode {
  return v === 'cloud' || v === 'local-signed-in' || v === 'signed-out';
}

/** The old mode, from the retired keys (B18). Exported for the T12 matrix. */
export function classifyOldMode(s: Storage): OldMode {
  const mode = get(s, LEGACY.mode);
  if (mode === 'cloud') return 'cloud';
  if (get(s, TOS_KEY) && (mode === null || mode === 'local')) return 'local-signed-in';
  return 'signed-out';
}

/** The retired keys a later load deletes (P8). */
const RETIRED = [LEGACY.mode, LEGACY.uploaded, LEGACY.attribution, LEGACY.ratesReviewed] as const;

function laterLoad(s: Storage): string[] {
  const gone: string[] = [];
  for (const k of RETIRED) {
    if (get(s, k) !== null) {
      del(s, k);
      gone.push(k);
    }
  }
  return gone;
}

/** What the boot sets aside for the first report: the attribution whenever present; the log and origin when they may be an account's. */
function collectSetAside(s: Storage, oldMode: OldMode): SetAside {
  const aside: SetAside = { oldMode };
  const attribution = get(s, LEGACY.attribution);
  if (attribution !== null) aside.attribution = attribution;
  const origin = get(s, ORIGIN_KEY);
  const originMayBeAccount = origin !== null && origin !== get(s, WORKSPACE_KEY);
  if (oldMode === 'cloud' || originMayBeAccount) {
    aside.origin = origin;
    aside.log = get(s, LOG_KEY);
    aside.logReason = oldMode === 'cloud' ? 'cloud' : 'origin-not-workspace';
  }
  return aside;
}

/** Writes the record where absent and reads it back; only then do the set-aside log and origin leave their keys. */
function storeSetAside(s: Storage, aside: SetAside): boolean {
  const raw = JSON.stringify(aside);
  setIfAbsent(s, ACCT.fromSession, raw);
  const stored = get(s, ACCT.fromSession) === raw;
  if (stored && aside.logReason) {
    del(s, ORIGIN_KEY);
    del(s, LOG_KEY);
  }
  return stored;
}

export function runBoot(s: Storage): BootResult {
  try {
    if (get(s, ACCT.boot) !== null) return { ran: false, laterLoad: laterLoad(s) };

    // A boot that runs again (C9) keeps the first classification.
    const recorded = get(s, ACCT.oldMode);
    const oldMode: OldMode = isOldMode(recorded) ? recorded : classifyOldMode(s);
    setIfAbsent(s, ACCT.oldMode, oldMode);

    const mode = get(s, LEGACY.mode);
    if (get(s, TOS_KEY) || mode === 'cloud') setIfAbsent(s, ACCT.hint, '1');

    const aside = collectSetAside(s, oldMode);

    const rates = get(s, LEGACY.ratesReviewed);
    if (rates !== null) setIfAbsent(s, ACCT.ratesReviewed, rates);

    const needsRecord = aside.attribution !== undefined || aside.logReason !== undefined;
    const stored = needsRecord ? storeSetAside(s, aside) : true;
    // C9: a refused record leaves this load un-booted, so no later load deletes what it was to replace.
    if (stored) {
      try {
        s.setItem(ACCT.boot, '1');
      } catch {
        /* the next load boots again; every record is written only where absent */
      }
    }
    return { ran: true, setAside: needsRecord ? aside : null, stored };
  } catch {
    return { ran: false };
  }
}

let bootedThisPage = false;

/** Runs the boot phase once per page, on the client. Safe to call from any module's evaluation. */
export function bootOnce(): void {
  if (bootedThisPage || typeof window === 'undefined') return;
  bootedThisPage = true;
  try {
    runBoot(window.localStorage);
  } catch {
    /* never throws */
  }
}

/** Test-only: forget that this page booted. */
export function resetBootForTests(): void {
  bootedThisPage = false;
}

// ── Auth's first report at this load (the SPEC's §4.4; D24 W-Q0; C4) ──────────────────────────────────────────────

function readSetAside(s: Storage): SetAside | null {
  const raw = get(s, ACCT.fromSession);
  if (raw === null) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    if (!isOldMode(typeof o.oldMode === 'string' ? o.oldMode : null)) return null;
    return o as unknown as SetAside;
  } catch {
    return null;
  }
}

export interface Attribution {
  name: string;
  id: string;
}

/** Parses a stored attribution (`{name, id}` JSON); null when absent, malformed or empty. */
export function parseAttribution(raw: string | null | undefined): Attribution | null {
  if (raw === null || raw === undefined) return null;
  try {
    const p: unknown = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    const o = p as Record<string, unknown>;
    const name = typeof o.name === 'string' ? o.name : '';
    const id = typeof o.id === 'string' ? o.id : '';
    return name || id ? { name, id } : null;
  } catch {
    return null;
  }
}

function parseLog(raw: string | null | undefined): unknown[] | null {
  if (raw === null || raw === undefined) return null;
  try {
    const p: unknown = JSON.parse(raw);
    return Array.isArray(p) ? p : null;
  } catch {
    return null;
  }
}

function giveBack(s: Storage, aside: SetAside, attribution: boolean): void {
  if (attribution && aside.attribution !== undefined) setIfAbsent(s, ACCT.attribution, aside.attribution);
  if (!aside.logReason) return;
  try {
    if (aside.origin !== null && aside.origin !== undefined) s.setItem(ORIGIN_KEY, aside.origin);
    if (aside.log !== null && aside.log !== undefined) {
      const current = get(s, LOG_KEY);
      if (current === null) {
        s.setItem(LOG_KEY, aside.log);
      } else {
        const a = parseLog(aside.log);
        const b = parseLog(current);
        // A malformed set-aside log reads as [] (getChangeLog), so keeping the current one is the same.
        if (a && b) s.setItem(LOG_KEY, JSON.stringify(a.concat(b)));
      }
    }
  } catch {
    /* ignore */
  }
}

export interface FirstReportDecision {
  /** A record was waiting and was decided. */
  decided: boolean;
  /** Fill the reported person's EMPTY account Export Attribution with this (C4), or null. */
  fillAccountAttribution: Attribution | null;
  /** A set-aside attribution went neither to this browser nor to the account (C4). */
  discardedAttribution: boolean;
  /** The set-aside log became this account's session log. */
  sessionLogFor: string | null;
}

/**
 * Decides what the boot set aside, at auth's first report of the release's first load, once.
 *
 * - **No user:** each value goes back as this browser's own (the attribution to `msb:acct:attribution`; the log and
 *   origin to their keys, the set-aside origin winning and the set-aside log first). This is v0.49.3's behaviour.
 * - **User X:** the attribution fills X's EMPTY account value only when `oldMode` was `cloud` and this is a restore with
 *   the hint (C4); otherwise it is discarded, as v0.49.3's sign-out would have removed it. The log becomes X's session
 *   log when `oldMode` was `cloud` or the set-aside origin is X's uid; this browser's log and origin then start afresh
 *   from the workspace id. Otherwise the log and origin go back to this browser.
 */
export function decideFirstReport(
  user: { uid: string } | null,
  opts: { restore: boolean; accountAttribution: Attribution | null },
  s: Storage,
): FirstReportDecision {
  const none: FirstReportDecision = {
    decided: false, fillAccountAttribution: null, discardedAttribution: false, sessionLogFor: null,
  };
  const aside = readSetAside(s);
  if (!aside) {
    del(s, ACCT.fromSession);
    return none;
  }
  const out: FirstReportDecision = { ...none, decided: true };
  if (!user) giveBack(s, aside, true);
  else decideForUser(s, aside, user.uid, opts, out);
  del(s, ACCT.fromSession);
  return out;
}

function decideForUser(
  s: Storage,
  aside: SetAside,
  uid: string,
  opts: { restore: boolean; accountAttribution: Attribution | null },
  out: FirstReportDecision,
): void {
  const hint = get(s, ACCT.hint) === '1';
  const acct = opts.accountAttribution;
  const accountEmpty = !acct || (!acct.name && !acct.id);
  if (opts.restore && hint && accountEmpty && aside.oldMode === 'cloud') {
    out.fillAccountAttribution = parseAttribution(aside.attribution);
  }
  out.discardedAttribution = aside.attribution !== undefined && !out.fillAccountAttribution;
  const sessionLog = aside.logReason === 'cloud' || (aside.logReason === 'origin-not-workspace' && aside.origin === uid);
  if (!sessionLog) {
    giveBack(s, aside, false);
    return;
  }
  if (aside.log !== null && aside.log !== undefined) {
    setIfAbsent(s, sessionKey(uid), aside.log);
    out.sessionLogFor = uid;
  }
}

/** The old mode the boot recorded, for D10. */
export function readOldMode(s: Storage): OldMode | null {
  const v = get(s, ACCT.oldMode);
  return isOldMode(v) ? v : null;
}

/** R5: the first signed-in settle with no invite token consumes the recorded old mode, whether or not the offer opens. */
export function consumeOldMode(s: Storage): void {
  del(s, ACCT.oldMode);
}
