// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

// Centralized sign-out cleanup for MyScrumBudget.
//
// v0.49.3: SIGNING OUT DELETES NOTHING OF THIS BROWSER'S OWN. The projects,
// settings and team pool stay, in either mode and by every path (the button, a
// session that ends, the Terms check). Until v0.49.2 a cloud-mode sign-out
// removed all three once the account was seen to hold ANY project, or neither
// side had one. Neither is the same as the account holding these ones: rates set up before the first project, the
// projects of an interrupted upload, a project made while signed out and one
// made in another tab were all deleted without ever reaching the account.
//
// Order of operations is load-bearing:
//   1. Save the edit the click itself made, then cancelAll() so nothing starts
//      after the credentials are revoked
//   2a. Remove PII and UX-flag localStorage keys (unconditionally)
//   2b. Remove the change log and the origin when they describe the account that
//       is signing out (see ACCOUNT_FINGERPRINT_KEYS)
//   2c. Clear per-user sessionStorage keys (unconditionally — not mode-gated)
//   3. Reset storage mode to 'local'
//   4. firebaseSignOut — revoke Firebase credentials (wrapped in try/finally)
//   5. window.location.reload() — exhaustively clear in-memory hook state
//
// The active repository is derived from (storage mode, authenticated user) by
// RepositoryProvider, so steps 3 and 4 are the whole of switching it back.
//
// WHY the mode and the uid are read FIRST:
//   setStorageMode('local') in step 3 overwrites the mode key, and the session
//   can end during the wait in step 1. Reading either later gives the wrong
//   answer to step 2b.
//
// DO NOT replace the targeted removeItem loops with repo.clear(). It removes
// every STORAGE_KEYS entry: this browser's projects, settings and team pool,
// and per-browser preferences that must survive.
//
// PRESERVE list (must NOT be cleared on sign-out, either mode):
//   msb:projects, msb:settings, msb:teamPool   this browser's own work
//   msb-workspace-id            academic-integrity fingerprint (per-browser)
//   msb:suppressLocalStorageWarning  per-browser UX
//   msb:theme                   per-browser UX
//   msb:version                 per-browser schema marker
//   spert_firstRun_seen         per-browser UX
//   (spert_tos_accepted_version was preserved here until v0.44.3; it now lives
//    in ALWAYS_CLEAR_ON_SIGN_OUT per security review B-10, so the next person on
//    a shared browser is re-prompted for the Terms.)

import { signOut as firebaseSignOut } from 'firebase/auth';
import { auth } from '@/lib/firebase/config';
import { cancelAll, flushAllAndWait } from '@/lib/storage/pendingSaveRegistry';
import { getStorageMode, setStorageMode } from '@/lib/storage/storageMode';

/** PII, UX-flag and ToS-acceptance keys cleared on every sign-out regardless of storage mode. */
const ALWAYS_CLEAR_ON_SIGN_OUT: readonly string[] = [
  'msb:exportAttribution',
  'msb:ratesReviewed',
  'msb:hasUploadedToCloud',
  // B-10 (v0.44.3): the ToS acceptance flag (TOS_STORAGE_KEY in
  // @/lib/tos/tosConstants). Cleared on every sign-out so the next person on a
  // shared browser is re-prompted to accept the Terms rather than being let in
  // on the previous user's acceptance — as SPERT AHP already does. Accepted
  // side effect: FirstRunBanner reappears for a user who suppressed it only by
  // accepting the Terms, not by dismissing it.
  'spert_tos_accepted_version',
] as const;

const ORIGIN_REF_KEY = 'msb:originRef';

/**
 * The change log and the origin. After a cloud session they describe the
 * account, and the next person's exports must not carry them, so they go on a
 * cloud-mode sign-out without any check. They also go in local mode when the
 * origin IS the uid signing out: switching from Cloud to Local and then signing
 * out used to leave it behind. Both are recreated from the workspace id.
 */
const ACCOUNT_FINGERPRINT_KEYS: readonly string[] = ['msb:changeLog', ORIGIN_REF_KEY] as const;

/**
 * Per-user sessionStorage keys cleared unconditionally on sign-out.
 * sessionStorage is tab-scoped; these are per-session, not per-browser.
 */
const SESSION_CLEAR_ON_SIGN_OUT: readonly string[] = [
  'msb:invite-session',
] as const;

// In-flight guard: both explicit sign-out (Path 1) and passive token-expiry
// (Path 3) can race. Guard prevents double-execution. Released in finally so
// future passive-expiry calls on the same page session can succeed.
let cleanupInFlight = false;

/** A sign-out must not hang on a dead network. */
const SAVE_WAIT_MS = 5000;

/**
 * Save what is still unsaved before cancelAll() would drop it (v0.49.3).
 *
 * Clicking Sign out takes the focus from the box being edited, which is what
 * queues that edit's save, and cancelAll() then threw it away: in local storage
 * too, where nothing about the sign-out can make the save fail.
 */
async function saveUnsavedEdits(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    flushAllAndWait(),
    new Promise<void>((resolve) => { timer = setTimeout(resolve, SAVE_WAIT_MS); }),
  ]);
  clearTimeout(timer);
}

function removeLocalKeys(keys: readonly string[]): void {
  for (const key of keys) {
    try { localStorage.removeItem(key); } catch { /* SecurityError — ignore */ }
  }
}

/** True when the change log and the origin belong to the account signing out. */
function fingerprintIsTheAccounts(mode: 'local' | 'cloud', uid: string | undefined): boolean {
  if (mode === 'cloud') return true;
  try {
    return uid !== undefined && localStorage.getItem(ORIGIN_REF_KEY) === uid;
  } catch {
    return false;
  }
}

/**
 * @param endedUid the person whose session has already ended. Only the passive
 *   path needs it: by then `auth.currentUser` is null.
 */
export async function performSignOutCleanup(endedUid?: string): Promise<void> {
  if (cleanupInFlight) return;
  cleanupInFlight = true;

  const mode = getStorageMode();
  const uid = endedUid ?? auth?.currentUser?.uid;

  // 1. Keep the last edit, then make sure nothing else starts. With no live
  //    session a cloud save could only be refused, so those are just dropped.
  if (mode === 'local' || auth?.currentUser) await saveUnsavedEdits();
  cancelAll();

  // 2a. Clear PII and UX-flag keys unconditionally.
  removeLocalKeys(ALWAYS_CLEAR_ON_SIGN_OUT);

  // 2b. Clear the change log and the origin when they are the account's.
  if (fingerprintIsTheAccounts(mode, uid)) removeLocalKeys(ACCOUNT_FINGERPRINT_KEYS);

  // 2c. Clear per-user sessionStorage keys unconditionally (not mode-gated).
  for (const key of SESSION_CLEAR_ON_SIGN_OUT) {
    try { sessionStorage.removeItem(key); } catch { /* SecurityError — ignore */ }
  }

  // 3. Reset storage mode to 'local'.
  try { setStorageMode('local'); } catch { /* Storage disabled — ignore */ }

  // 4 + 5. Revoke credentials, then reload. finally ensures reload fires
  //         even when firebaseSignOut rejects. No repository swap is needed —
  //         RepositoryProvider re-derives from the mode reset in step 3.
  try {
    if (auth) await firebaseSignOut(auth);
  } finally {
    cleanupInFlight = false;
    if (typeof window !== 'undefined') window.location.reload();
  }
}
