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

// ── PENDING-WORDS (E3) ───────────────────────────────────────────────────────────────────────────────────────────────
// Three lines William has not yet answered (WILLIAM-MSB-v0.50.0-WORDS-2b.md). Each is built behind its own constant and
// marked PENDING-WORDS; NOTHING MERGES WHILE A PENDING-WORDS MARKER REMAINS. When William answers, replace the text with
// his and delete the marker.

/** PENDING-WORDS: changelog line C.2 (re-proposed; the approved text is false in D21's case). */
export const CHANGELOG_C2_PENDING =
  'Signing in, signing out or restoring a session never deletes the projects, rates, holidays or team pool saved in ' +
  'this browser. Only a move you choose takes a project out of this browser, once it is safely in your account.';

/** PENDING-WORDS: decision text A.1, for the PR body and the record (not on screen). */
export const DECISION_A1_PENDING =
  "In v0.50.0 the browser's origin is only ever the workspace id, one brought in by an import, or one left from before " +
  'this release.';

/** PENDING-WORDS: decision text A.4's exception, for the PR body and the record (not on screen). */
export const DECISION_A4_PENDING =
  '(the one exception: a value in this browser while Cloud storage was chosen, and still there at the release, fills ' +
  "that account's empty value once, when its session is restored)";
