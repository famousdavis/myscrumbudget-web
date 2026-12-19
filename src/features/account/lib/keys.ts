// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Browser keys of the account model (v0.50.0, ACCOUNT-CONTRACT §3, §9; the SPEC's §3).
 *
 * Kept, and never touched by a sign-in, a sign-out or a restore (I4, T2): `msb:projects`, `msb:settings`,
 * `msb:teamPool` (this browser's own), `msb:version`, and the per-device keys `msb:theme`, `spert_firstRun_seen`,
 * `msb:suppressLocalStorageWarning`, `msb-workspace-id`. `msb:changeLog` and `msb:originRef` are this browser's
 * workspace reconciliation tokens: written only while signed out, never removed at an ending.
 *
 * Retired (read by the boot phase only, then deleted on a later load, P8): `msb:storageMode`,
 * `msb:hasUploadedToCloud`, `msb:exportAttribution` and `msb:ratesReviewed`. ⚠️ Nothing but `boot.ts` may read a
 * retired key: a tab still running v0.49.3 can write one after the boot, and it must never be read as release-day
 * state (R-MSB-1).
 */

export const ACCT = {
  /** `'1'`: the boot phase has run in this browser (its last write). */
  boot: 'msb:acct:boot',
  /** The mode recorded by the boot for D10: `cloud`, `local-signed-in` or `signed-out`. */
  oldMode: 'msb:acct:oldMode',
  /** The "signed in here" hint (§9.1): a boolean, no identity. */
  hint: 'msb:acct:hint',
  /** What the boot set aside for auth's first report to decide (the SPEC's §4.1, §4.4). */
  fromSession: 'msb:acct:fromSession',
  /** This browser's Export Attribution `{name, id}` (signed out). */
  attribution: 'msb:acct:attribution',
  /** `'1'`: the Labor Rates step of the welcome guide was opened in this browser. */
  ratesReviewed: 'msb:acct:ratesReviewed',
  /** An acceptance-record write that failed after an interactive sign-in: `{uid, version}`. */
  tosPending: 'msb:acct:tosPending',
  /** The moved-from-this-browser line: `{n, at}`. */
  movedLine: 'msb:acct:movedLine',
} as const;

/** Prefixes of the keys that carry an account id (T3 names these places). */
export const ACCT_PREFIX = {
  /** A signed-in session's export pipeline diagnostics (its change log), per account. */
  session: 'msb:acct:session:',
  /** An upload record `upload:{uid}:{browserId}`. */
  upload: 'msb:acct:upload:',
  /** A held unsent change `unsent:{uid}:{heldId}`. */
  unsent: 'msb:acct:unsent:',
  /** Dismissed candidates `dismissed:{uid}`. */
  dismissed: 'msb:acct:dismissed:',
} as const;

export const sessionKey = (uid: string): string => `${ACCT_PREFIX.session}${uid}`;
export const uploadKey = (uid: string, browserId: string): string => `${ACCT_PREFIX.upload}${uid}:${browserId}`;
export const unsentKey = (uid: string, heldId: string): string => `${ACCT_PREFIX.unsent}${uid}:${heldId}`;
export const dismissedKey = (uid: string): string => `${ACCT_PREFIX.dismissed}${uid}`;

/** Retired keys: read by the boot phase only. */
export const LEGACY = {
  mode: 'msb:storageMode',
  uploaded: 'msb:hasUploadedToCloud',
  attribution: 'msb:exportAttribution',
  ratesReviewed: 'msb:ratesReviewed',
} as const;

/** The stored Terms acceptance (unchanged key, `tosConstants.ts`). */
export const TOS_KEY = 'spert_tos_accepted_version';
export const WORKSPACE_KEY = 'msb-workspace-id';
export const ORIGIN_KEY = 'msb:originRef';
export const LOG_KEY = 'msb:changeLog';
