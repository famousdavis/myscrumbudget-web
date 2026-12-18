// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

// v0.50.0: the boot phase runs at this module's evaluation, before any store is read (SPEC §4.1).
import '@/features/account/lib/bootEntry';
import { createContext, useContext, useEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { isFirebaseAvailable } from '@/lib/firebase/config';
import { db } from '@/lib/firebase/config';
import {
  subscribeToAuth,
  signInWithMicrosoft as doSignInMicrosoft,
  signInWithGoogle as doSignInGoogle,
} from '@/lib/firebase/auth';
import { performSignOutCleanup } from '@/lib/auth/signOutCleanup';
import { writeSpertsuiteProfile, writeMyscrumbudgetProfile } from '@/lib/firebase/profileWrites';
import { claimPendingInvitationsAndNotify } from '@/lib/firebase/claimPendingInvitations';
import { TOS_VERSION, PRIVACY_VERSION, APP_ID } from '@/lib/tos/tosConstants';
import { isTosAccepted, setTosAcceptedVersion } from '@/lib/tos/tosHelpers';
import { runFirstReport } from '@/features/account/lib/firstReport';
import { fillAccountAttributionIfEmpty } from '@/lib/firebase/accountAttribution';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  firebaseAvailable: boolean;
  signInWithMicrosoft: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

/**
 * COVERAGE DISPOSITION — DECLINED, and this is a FINISHED ITEM, not a TODO.
 *
 * DECISION: characterising this provider was measured, scoped, and declined by
 * the owner on 2026-08-16, on measured grounds rather than for lack of time.
 * Zero was never the target. Do not re-open it as outstanding work without a
 * NEW reason; re-deriving the figures below and finding them unchanged is not
 * one. Paired with the disposition in `useInvitationLanding.ts` — the two were
 * scoped and declined together.
 *
 * BAND: effectively greenfield, and more so than the raw percentage suggests.
 * The ONE covered statement is the module-scope `createContext` on the line
 * below; ZERO functions have ever executed, including the provider component
 * itself. Nothing here is partially tested.
 *
 * MEASURED 2026-08-16 at df648a2:
 *   npx vitest run --coverage --coverage.include='src/**\/*.{ts,tsx}' \
 *     --coverage.reporter=json-summary
 *   AuthProvider.tsx   1/43 statements (42 uncovered) · 0/20 branches ·
 *                      0/10 functions
 *
 * ⚠️ Standing in the way is an auth-state surface, not a coverage gap: driving
 * this would mean mocking `onAuthStateChanged`, the profile writes, and the
 * pending-invitation claim path. That is construction work whose cost is close
 * to standing up the boundary rather than to writing assertions.
 *
 * ⚠️ Figures re-derived UNCHANGED from the 2026-08-15 scoping measurement. The
 * re-measure trigger is a change to this file (6 commits at the time of
 * writing), not elapsed time.
 *
 * ⚠️ v0.44.4 (2026-10-25): PARTLY SUPERSEDED, on the owner's instruction. The
 * Terms check on an auth-state change (the subscriber, applyAuthState,
 * recordTosAcceptance, hasCurrentAcceptanceOnRecord) is now driven by
 * `__tests__/AuthProvider.tos.test.tsx`, so the figures above, and "zero
 * functions have ever executed", describe the file BEFORE that release. The
 * rest of the provider stays as disposed above.
 */
const AuthContext = createContext<AuthContextType | null>(null);

/**
 * Record ToS acceptance in Firestore (shared users collection).
 * Three-way conditional: create, skip, or update based on existing doc.
 *
 * v0.44.4: writes only when this browser already holds the current edition's
 * acceptance (TosConsentModal sets it before the sign-in popup, or
 * hasCurrentAcceptanceOnRecord cached it from a current record). Without it,
 * nobody has accepted the current edition here, so nothing is recorded — this
 * is what keeps a failed check, which lets the user through, from stamping one.
 */
async function recordTosAcceptance(user: User): Promise<void> {
  if (!db) return;
  if (!isTosAccepted()) return;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const authProvider = user.providerData[0]?.providerId ?? 'unknown';

    if (!snap.exists()) {
      // Branch A: new user — write full record with appId
      await setDoc(ref, {
        acceptedAt: serverTimestamp(),
        tosVersion: TOS_VERSION,
        privacyPolicyVersion: PRIVACY_VERSION,
        appId: APP_ID,
        authProvider,
      });
    } else if (snap.data()?.tosVersion !== TOS_VERSION) {
      // Branch C: existing user, different ToS version — update without appId
      await setDoc(ref, {
        acceptedAt: serverTimestamp(),
        tosVersion: TOS_VERSION,
        privacyPolicyVersion: PRIVACY_VERSION,
        authProvider,
      }, { merge: true });
    }
    // Branch B (same version) or after A/C: confirm localStorage
    setTosAcceptedVersion(TOS_VERSION);
  } catch (e) {
    console.warn('[AuthProvider] Failed to record ToS acceptance:', e);
  }
}

/**
 * For a session restored without the current Terms acceptance in this
 * browser: true if users/{uid} already names the current edition (accepted on
 * another device), which is then cached here. Writes nothing. A failed read
 * lets the user through rather than blocking on a transient error, as GanttApp
 * and SPERT CFD do.
 */
async function hasCurrentAcceptanceOnRecord(user: User): Promise<boolean> {
  if (!db) return true;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists() && snap.data()?.tosVersion === TOS_VERSION) {
      setTosAcceptedVersion(TOS_VERSION);
      return true;
    }
    return false;
  } catch (e) {
    console.warn('[AuthProvider] Failed to read ToS acceptance; allowing through:', e);
    return true;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Only show loading state if Firebase is configured (otherwise no auth to wait for)
  const [loading, setLoading] = useState(isFirebaseAvailable);
  // v0.28.2 (L8): track the previous Firebase user so the subscriber can
  // detect a passive transition to null (token expiry, refresh failure,
  // server-side revocation) and route it through performSignOutCleanup.
  // Without this, a passive expiry leaves localStorage/storageMode/repo
  // pointing at the previous user's cloud session and a pending debounced
  // save can fire against a revoked credential.
  const previousUserRef = useRef<User | null>(null);

  useEffect(() => {
    // v0.50.0 (SPEC §4.4): with no Firebase there is no auth report, so this load's first report is "no user".
    if (!isFirebaseAvailable) {
      runFirstReport(null, window.localStorage);
      return;
    }
    const applyAuthState = (firebaseUser: User | null) => {
      // Canonical callback shape — invariants:
      //   1. setLoading(false) is the FIRST synchronous statement.
      //   2. Callback is NOT async. All async work is void-prefixed fire-and-forget.
      //   3. setUser(firebaseUser) is the LAST synchronous statement.
      //   4. setLoading + setUser land in a single React batch — effects with
      //      deps [user] or [loading] see a clean resolved state, never an
      //      intermediate where loading is true and user is non-null.
      // v0.44.4: this is applyAuthState, not the subscriber itself. The
      // subscriber below calls it directly, except for a session restored
      // without the current Terms acceptance in this browser, where it calls
      // it from a promise callback once the record is checked. The invariants
      // hold in both: React batches the two state updates there too.
      setLoading(false);
      // v0.28.2 (L8): passive sign-out detection. Fire performSignOutCleanup
      // when we transition from a non-null user to null without an explicit
      // signOut() call. The cleanup is idempotent (in-flight guard inside
      // performSignOutCleanup) so the explicit-signOut path that ALSO
      // ultimately fires onAuthStateChanged(null) here is a no-op the
      // second time around.
      if (!firebaseUser && previousUserRef.current) {
        // The session is already gone, so pass on whose it was (v0.49.3).
        void performSignOutCleanup(previousUserRef.current.uid);
      }
      previousUserRef.current = firebaseUser;
      // v0.50.0 (SPEC §4.4, C4): the first report decides what the boot set aside, after the Terms check passed and
      // before the person settles. A no-op after this load's first report.
      runFirstReport(firebaseUser, window.localStorage, fillAccountAttributionIfEmpty);
      if (firebaseUser && db) {
        // Serialized: spertsuite_profiles write completes BEFORE the claim CF
        // fires. Eliminates any first-sign-in race where the CF might read the
        // profile collection (Step 0h confirmed claimPendingInvitations does not
        // read profiles for the caller, but the serialized shape is strictly
        // safer and the extra microtask is imperceptible).
        void (async () => {
          await writeSpertsuiteProfile(firebaseUser);
          claimPendingInvitationsAndNotify(firebaseUser);
        })();
        // Parallel: writeMyscrumbudgetProfile has no happens-before requirement
        // vs. the claim CF. The legacy myscrumbudget_profiles collection is
        // now read-only (no client write paths after v0.28.2 / L1 deleted
        // findUidByEmail + addProjectMember + the SharingSection caller).
        // We keep writing the profile here so the BulkSharingSection
        // member-list `getProjectMembers` fan-out can resolve emails for
        // existing members.
        void writeMyscrumbudgetProfile(firebaseUser);
        recordTosAcceptance(firebaseUser).catch(() => {});
      }
      setUser(firebaseUser);
    };
    // The most recent auth state, so a held check that finishes after a
    // later event (a sign-out) does not apply a user who is gone.
    let latestUser: User | null = null;
    const unsubscribe = subscribeToAuth((firebaseUser) => {
      latestUser = firebaseUser;
      // v0.44.4: every sign-in goes through TosConsentModal, which stores the
      // current edition in this browser before the popup opens, so only a
      // restored session can reach here without it. Such a session is held
      // (loading stays true, no user, nothing written) until the record is
      // checked: it goes ahead only if the record already names the current
      // edition; otherwise the user is signed out and the next sign-in shows
      // the modal. recordTosAcceptance above must never stamp the current
      // edition on a user who has not accepted it.
      if (firebaseUser && db && !isTosAccepted()) {
        void hasCurrentAcceptanceOnRecord(firebaseUser).then((current) => {
          if (latestUser !== firebaseUser) return;
          if (current) applyAuthState(firebaseUser);
          else {
            // The Terms ending: decided for this person with no fill (nothing is written to an account whose
            // holder has not accepted the current Terms), so the set-aside attribution is discarded.
            runFirstReport(firebaseUser, window.localStorage);
            void performSignOutCleanup();
          }
        });
        return;
      }
      applyAuthState(firebaseUser);
    });
    return unsubscribe;
  }, []);

  const signInWithMicrosoft = useCallback(async () => {
    await doSignInMicrosoft();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await doSignInGoogle();
  }, []);

  const signOut = useCallback(async () => {
    await performSignOutCleanup();
    // Note: performSignOutCleanup triggers window.location.reload() in its
    // finally block, so setUser(null) and any post-await code here is moot —
    // the page is about to unmount. Kept as async/await to preserve the
    // existing Promise-returning contract on useAuth().signOut().
  }, []);

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      firebaseAvailable: isFirebaseAvailable,
      signInWithMicrosoft,
      signInWithGoogle,
      signOut,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
