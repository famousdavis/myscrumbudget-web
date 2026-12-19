// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import {
  onAuthStateChanged,
  signInWithPopup,
  OAuthProvider,
  GoogleAuthProvider,
  type User,
} from 'firebase/auth';
import { auth } from './config';

/**
 * Subscribe to auth state changes.
 * Returns unsubscribe function.
 */
export function subscribeToAuth(callback: (user: User | null) => void): () => void {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

/**
 * Sign in with Microsoft (Azure AD).
 *
 * Profile-write side effect (myscrumbudget_profiles + spertsuite_profiles)
 * is now handled by AuthProvider's onAuthStateChanged callback, which fires
 * after the popup resolves. Returning users on page reload also get their
 * profiles refreshed there — previously only the explicit signInWithPopup
 * path wrote profiles.
 */
export async function signInWithMicrosoft(): Promise<void> {
  if (!auth) return;
  const provider = new OAuthProvider('microsoft.com');
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

/**
 * Sign in with Google.
 * See signInWithMicrosoft for profile-write semantics.
 */
export async function signInWithGoogle(): Promise<void> {
  if (!auth) return;
  const provider = new GoogleAuthProvider();
  // ACCOUNT-CONTRACT §6.2: both providers, so a browser still signed in to someone else's account shows the chooser.
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

// v0.28.2 (L7): there is no bare `signOut()` wrapper here, on purpose: a direct
// `firebaseSignOut(auth)` would skip the ending's steps (blur, snapshot and holds,
// the switch gate, the session's keys, router.replace('/')).
// v0.50.0 (W4): always sign out via useAuth().signOut, which is the ending by
// choice (`endingSteps.ts` › `signOutByChoice`, SPEC §8.1). `signOutCleanup.ts`
// and its page reload are gone (T9).
