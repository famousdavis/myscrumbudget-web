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
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import type { Repository } from '@/lib/storage/repository';
import { createSessionStore, type SessionDeps, type SessionState, type SessionStore, type SessionUser } from './session';
import { createSwitchGate, type GateState, type SwitchGate } from './switchGate';
import { navigateHome } from './routerBridge';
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

/**
 * Which store the session names: `cloud:{uid}` signed in, `local` signed out, `restoring` while a restore with the hint
 * is unsettled. `PageGate`'s key and the gate's first-load read both use it.
 */
export function sessionStorageKey(s: SessionState): string {
  if (s.status === 'restoring') return 'restoring';
  return s.status === 'signedIn' && s.user ? `cloud:${s.user.uid}` : 'local';
}

/** True while `uid` is still this page's settled person (G37: a listener's error path checks it first). */
export function isCurrentSessionUid(uid: string): boolean {
  const s = getSessionStore().getState();
  return s.status === 'signedIn' && s.user?.uid === uid;
}

// ── The switch gate (§4.6 steps 2 and 5; C1, C2) ─────────────────────────────────────────────────────────────────
//
// ⚠️ The gate's first-load read is started HERE, outside React, and only once the session has CHANGED since the gate
// closed. The gate closes before the store changes (§4.6: steps 0–3, then the settle; §8: close, then the ending's
// completion), so a read started at the close would read the store being LEFT and could open the gate on its answer.
// What was true at the close is captured synchronously in `close()`: React could render the close and the change
// together, and a capture taken from a render would see the new store as the old one and never read at all.
let gate: SwitchGate | null = null;
let atClose: { key: string; ending: SessionState['ending'] } | null = null;
let gateRead = 0;

function targetRepository(s: SessionState): Repository {
  return s.status === 'signedIn' && s.user ? createFirestoreRepository(s.user.uid) : createLocalStorageRepository();
}

function maybeReadFirstLoad(): void {
  if (!gate?.getState().closed || !atClose) return;
  const s = getSessionStore().getState();
  if (s.status === 'restoring' || s.ending !== null) return;
  if (sessionStorageKey(s) === atClose.key && atClose.ending === null) return; // the store has not changed yet
  atClose = null;
  const n = ++gateRead;
  const settle = (): void => { if (n === gateRead) gate?.firstLoadSettled(); };
  let read: Promise<unknown>;
  try {
    read = targetRepository(s).getProjects();
  } catch (e) {
    read = Promise.reject(e);
  }
  read.then(settle, settle); // applied, or unreachable (§6.2's body follows): never "Loading…" without end (C1)
}

export function getSwitchGate(): SwitchGate {
  if (gate) return gate;
  const inner = createSwitchGate(() => { navigateHome(); });
  gate = {
    ...inner,
    close() {
      const s = getSessionStore().getState();
      atClose = { key: sessionStorageKey(s), ending: s.ending };
      gateRead++; // a read begun for an earlier close settles nothing now
      inner.close();
    },
  };
  getSessionStore().subscribe(maybeReadFirstLoad);
  return gate;
}

const subscribeGate = (l: () => void) => getSwitchGate().subscribe(l);
const gateSnapshot = (): GateState => getSwitchGate().getState();

/** The gate's state, for the body (`PageGate`) and the repository (the sentinel while closed). */
export function useGate(): GateState {
  return useSyncExternalStore(subscribeGate, gateSnapshot, gateSnapshot);
}

// ── The listener key (G37): `stopListeners` at an ending bumps it, and `useCloudSync` re-subscribes on it. ──────────
let listenerKey = 0;
const listenerKeyListeners = new Set<() => void>();

export function bumpListenerKey(): void {
  listenerKey++;
  for (const l of listenerKeyListeners) l();
}

const subscribeListenerKey = (l: () => void) => {
  listenerKeyListeners.add(l);
  return () => { listenerKeyListeners.delete(l); };
};

export function useListenerKey(): number {
  return useSyncExternalStore(subscribeListenerKey, () => listenerKey, () => 0);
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
  gate = null;
  atClose = null;
  gateRead = 0;
  listenerKey = 0;
  listenerKeyListeners.clear();
}
