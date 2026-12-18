// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * THE session store of this page (the SPEC's §4.2–§4.6), created once, after the boot (`bootEntry` is imported first),
 * with its real dependencies:
 *
 * - `readAcceptance` reads `users/{uid}` FROM THE SERVER (§4.5; a cached copy could pass an outdated acceptance);
 * - `fill` is C4's attribution fill (one transaction);
 * - `afterSettle` runs the profile writes, then the invitation claim, and writes the acceptance record only after an
 *   interactive sign-in or for a pending one (`tosPending`), unawaited (§4.5: the check never awaits a write). A failed
 *   record write stores `tosPending` and is reported to the surfaces (`onSetupFailed`); the session is kept (G36);
 * - the endings and the in-place steps are installed by the wiring (`installSessionHandlers`), so this module never
 *   imports React components.
 *
 * React reads it with `useSession()` (`useSyncExternalStore`; the server snapshot is the first state).
 */
import './bootEntry';
import { useSyncExternalStore } from 'react';
import type { User } from 'firebase/auth';
import { doc, getDoc, getDocFromServer, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, isFirebaseAvailable } from '@/lib/firebase/config';
import { fillAccountAttributionIfEmpty } from '@/lib/firebase/accountAttribution';
import { writeSpertsuiteProfile, writeMyscrumbudgetProfile } from '@/lib/firebase/profileWrites';
import { claimPendingInvitationsAndNotify } from '@/lib/firebase/claimPendingInvitations';
import { TOS_VERSION, PRIVACY_VERSION, APP_ID } from '@/lib/tos/tosConstants';
import { createSessionStore, type SessionDeps, type SessionState, type SessionStore, type SessionUser } from './session';
import { ACCT, TOS_KEY } from './keys';

const INVITE_SESSION_KEY = 'msb:invite-session';

/** The steps the wiring supplies: the endings (§8) and §4.6's steps 0–3. */
export type SessionHandlers = Pick<
  SessionDeps,
  'termsEnding' | 'elsewhereEnding' | 'changeOfPerson' | 'beforeInPlaceSettle' | 'signOut' | 'authStateReady' | 'currentUser'
>;

let handlers: SessionHandlers = {};
let store: SessionStore | null = null;
let lastFirebaseUser: User | null = null;
let interactiveNext = false;
const setupFailedListeners = new Set<() => void>();

export function installSessionHandlers(next: SessionHandlers): void {
  handlers = { ...handlers, ...next };
}

/** A failed acceptance-record write after settling (§4.5): the surfaces show `signInErrorMessage(SETUP_FAILED, …)`. */
export function onSetupFailed(listener: () => void): () => void {
  setupFailedListeners.add(listener);
  return () => { setupFailedListeners.delete(listener); };
}

export function toSessionUser(u: User): SessionUser {
  return { uid: u.uid, displayName: u.displayName ?? null, email: u.email ?? null };
}

function storage(): Storage {
  return window.localStorage;
}

function tosPendingNames(uid: string): boolean {
  try {
    const raw = storage().getItem(ACCT.tosPending);
    return raw !== null && (JSON.parse(raw) as { uid?: unknown }).uid === uid;
  } catch {
    return false;
  }
}

/** The acceptance record (`users/{uid}`), as v0.49.3 wrote it; unawaited by the caller. */
async function writeAcceptanceRecord(user: User): Promise<void> {
  const s = storage();
  try {
    if (!db) throw new Error('no instance');
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const authProvider = user.providerData[0]?.providerId ?? 'unknown';
    const base = { acceptedAt: serverTimestamp(), tosVersion: TOS_VERSION, privacyPolicyVersion: PRIVACY_VERSION, authProvider };
    if (!snap.exists()) await setDoc(ref, { ...base, appId: APP_ID });
    else await setDoc(ref, base, { merge: true });
    s.removeItem(ACCT.tosPending);
    s.setItem(TOS_KEY, TOS_VERSION);
  } catch (e) {
    console.warn('[session] acceptance record not written:', (e as { code?: string })?.code ?? 'unknown');
    try { s.setItem(ACCT.tosPending, JSON.stringify({ uid: user.uid, version: TOS_VERSION })); } catch { /* quota */ }
    for (const l of setupFailedListeners) l();
  }
}

function afterSettle(user: SessionUser, info: { interactive: boolean }): void {
  const fu = lastFirebaseUser;
  if (!fu || fu.uid !== user.uid || !db) return;
  void (async () => {
    await writeSpertsuiteProfile(fu);
    claimPendingInvitationsAndNotify(fu);
  })();
  void writeMyscrumbudgetProfile(fu);
  if (info.interactive || tosPendingNames(user.uid)) void writeAcceptanceRecord(fu);
}

async function readAcceptance(uid: string): Promise<string | null> {
  if (!db) throw new Error('no instance');
  const snap = await getDocFromServer(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const v = snap.data()?.tosVersion;
  return typeof v === 'string' ? v : null;
}

export function getSessionStore(): SessionStore {
  if (store) return store;
  store = createSessionStore({
    storage: storage(),
    firebaseConfigured: isFirebaseAvailable,
    tosVersion: TOS_VERSION,
    readAcceptance,
    fill: fillAccountAttributionIfEmpty,
    hasInviteToken: () => {
      try { return sessionStorage.getItem(INVITE_SESSION_KEY) !== null; } catch { return false; }
    },
    afterSettle,
    termsEnding: (u) => handlers.termsEnding?.(u) ?? Promise.resolve(),
    elsewhereEnding: (u) => handlers.elsewhereEnding?.(u) ?? Promise.resolve(),
    changeOfPerson: (a, b) => handlers.changeOfPerson?.(a, b) ?? Promise.resolve(),
    beforeInPlaceSettle: () => handlers.beforeInPlaceSettle?.() ?? Promise.resolve(),
    signOut: () => handlers.signOut?.() ?? Promise.resolve(),
    authStateReady: () => handlers.authStateReady?.() ?? Promise.resolve(),
    currentUser: () => handlers.currentUser?.() ?? null,
  });
  return store;
}

/** This page's sign-in popup is about to run: the next report of a person is interactive (§4.5's record, §4.6). */
export function beginInteractiveSignIn(): void {
  interactiveNext = true;
}

/** The popup closed or failed: nothing interactive follows. */
export function endInteractiveSignIn(): void {
  interactiveNext = false;
}

/** Firebase's auth report, onto the store's serial chain (§4.3). */
export function reportAuth(user: User | null): Promise<void> {
  lastFirebaseUser = user;
  const interactive = user !== null && interactiveNext;
  if (user) interactiveNext = false;
  return getSessionStore().report(user ? toSessionUser(user) : null, { interactive });
}

const subscribe = (l: () => void) => getSessionStore().subscribe(l);
const snapshot = () => getSessionStore().getState();
let serverState: SessionState | null = null;
const serverSnapshot = () => {
  serverState ??= getSessionStore().getState();
  return serverState;
};

export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

export function resetSessionRuntimeForTests(): void {
  store?.dispose();
  store = null;
  serverState = null;
  handlers = {};
  lastFirebaseUser = null;
  interactiveNext = false;
  setupFailedListeners.clear();
}
