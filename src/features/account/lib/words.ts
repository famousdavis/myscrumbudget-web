// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import type { AppWords } from '@/lib/spert-account';

/**
 * MyScrumBudget's words for the account module (the SPEC's §11): the brand row's title exactly, and the Terms dialog's
 * data phrase (ACCOUNT-CONTRACT §6.1). Every account string a person sees comes from `spert-account.ts` with these.
 */
export const APP_WORDS: AppWords = {
  title: 'MyScrumBudget™',
  noun: 'project',
  nouns: 'projects',
  Nouns: 'Projects',
  dataPhrase: 'project planning data',
};

// ── Three lines approved after a correction (E3) ─────────────────────────────────────────────────────────────────────
// William approved all three as re-proposed (APPROVED-WORDS-msb-v0.50.0-2.md, md5 73a83527e0cc2783a96550c997b410ff,
// replacing changelog C.2, decision A.1's sentence and decision A.4's exception in APPROVED-WORDS ac6bffea…).

/** Changelog line C.2. */
export const CHANGELOG_C2 =
  'Signing in, signing out or restoring a session never deletes the projects, rates, holidays or team pool saved in ' +
  'this browser. Only a move you choose takes a project out of this browser, once it is safely in your account.';

/** Decision text A.1, for the PR body and the record (not on screen). */
export const DECISION_A1 =
  "In v0.50.0 the browser's origin is only ever the workspace id, one brought in by an import, or one left from before " +
  'this release.';

/** Decision text A.4's exception, for the PR body and the record (not on screen). */
export const DECISION_A4_EXCEPTION =
  '(the one exception: a value in this browser while Cloud storage was chosen, and still there at the release, fills ' +
  "that account's empty value once, when its session is restored)";

// ── The move's own lines (APPROVED-WORDS ac6bffea…, B.1 and B.2) ─────────────────────────────────────────────────────

/** B.2: the setting that changes a project's meaning (§7.7), for `settingChangedText`. */
export const MEANING_SETTING = 'labor rates and holidays';

/** B.1: Keep refused by storage (§7.5, C10). */
export function keepRefusedText(n: number): string {
  return n === 1
    ? 'The copy stayed in this browser, but this browser has no room to mark it as a copy.'
    : 'The copies stayed in this browser, but this browser has no room to mark them as copies.';
}
