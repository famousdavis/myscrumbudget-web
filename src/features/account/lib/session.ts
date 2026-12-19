// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The session store and the serial auth chain (the SPEC's §4.2–§4.5; contract §§4, 8, 9).
 *
 * Outside React: React reads it through `useSyncExternalStore`. Every auth report runs on ONE promise chain, and every
 * step that awaits checks the generation afterwards (C1): if an ending, a Continue or a change of person advanced it
 * while the step waited, the step abandons and settles nobody (T8). The endings themselves (§8: blur, snapshot, the
 * gate, the sentinel, `replaceFirestore`, `router.replace('/')`) are the ending runner's; this store owns the session's
 * status, its generation and the session's own keys (§3: `hint`, the acceptance, `tosPending`, `session:{uid}`).
 */
import { ACCT, ACCT_PREFIX, TOS_KEY, sessionKey } from './keys';
import { advanceGeneration, currentGeneration } from './generation';
import { runFirstReport, type FillAccountAttribution } from './firstReport';
import { startLostEpoch } from '@/lib/storage/pendingSaveRegistry';

export type SessionStatus = 'restoring' | 'signedOut' | 'signedIn';

/** What the store keeps of a Firebase user. */
export interface SessionUser {
  uid: string;
  displayName: string | null;
  email: string | null;
}

/** Why this page is ending its own session: the null report that follows is then ignored (§4.3). */
export type EndingReason = 'choice' | 'continue' | 'terms';

export interface SessionState {
  status: SessionStatus;
  user: SessionUser | null;
  generation: number;
  /** §4.2: past the 8 s bound while restoring. */
  restoreTimedOut: boolean;
  /** Set while this page ends its own session. */
  ending: EndingReason | null;
  /** B7: a null report arrived during this page's own ending by choice (the question then closes; §8.3 follows). */
  nullDuringEnding: boolean;
}

export const RESTORE_BOUND_MS = 8000;

export interface SessionDeps {
  storage: Storage;
  firebaseConfigured: boolean;
  tosVersion: string;
  /** users/{uid}'s `tosVersion`, read from the server; null when the record is missing. Rejects on a failed read. */
  readAcceptance: (uid: string) => Promise<string | null>;
  fill?: FillAccountAttribution;
  hasInviteToken?: () => boolean;
  /** §4.6 steps 0–3, for a settle that is not a restore with the hint. */
  beforeInPlaceSettle?: () => Promise<void>;
  /** After a settle (claims, profiles, the acceptance record). `interactive`: a sign-in on this page. */
  afterSettle?: (user: SessionUser, info: { interactive: boolean }) => void;
  /** §8.2: the Terms ending for a reported person who has not accepted the current Terms. */
  termsEnding?: (user: SessionUser) => Promise<void>;
  /** §8.3: a null report while a person is settled and this page did not end it. */
  elsewhereEnding?: (user: SessionUser) => Promise<void>;
  /** §8.4 steps for the first person, before the second is checked. */
  changeOfPerson?: (from: SessionUser, to: SessionUser) => Promise<void>;
  /** Continue (§4.2, G35). */
  authStateReady?: () => Promise<void>;
  currentUser?: () => SessionUser | null;
  signOut?: () => Promise<void>;
}

function del(s: Storage, k: string): void {
  try { s.removeItem(k); } catch { /* ignore */ }
}
function get(s: Storage, k: string): string | null {
  try { return s.getItem(k); } catch { return null; }
}
function put(s: Storage, k: string, v: string): void {
  try { s.setItem(k, v); } catch { /* quota: the hint is best effort (R-MSB-4) */ }
}

function sessionKeysIn(s: Storage): string[] {
  const out: string[] = [];
  try {
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k && k.startsWith(ACCT_PREFIX.session)) out.push(k);
    }
  } catch { /* ignore */ }
  return out;
}

function tosPendingFor(s: Storage, uid: string, version: string): boolean {
  const raw = get(s, ACCT.tosPending);
  if (!raw) return false;
  try {
    const v = JSON.parse(raw) as { uid?: unknown; version?: unknown };
    return v.uid === uid && v.version === version;
  } catch {
    return false;
  }
}

function tosPendingNames(s: Storage, uid: string): boolean {
  const raw = get(s, ACCT.tosPending);
  if (!raw) return false;
  try { return (JSON.parse(raw) as { uid?: unknown }).uid === uid; } catch { return false; }
}

export type TermsOutcome = 'pass' | 'ending';

/** §4.5: passes unread on a current acceptance or a current `tosPending`; otherwise reads the record. Never writes it. */
export async function checkTerms(user: SessionUser, deps: SessionDeps): Promise<TermsOutcome> {
  const s = deps.storage;
  if (get(s, TOS_KEY) === deps.tosVersion || tosPendingFor(s, user.uid, deps.tosVersion)) return 'pass';
  let recorded: string | null;
  try {
    recorded = await deps.readAcceptance(user.uid);
  } catch {
    return 'pass'; // O8: a failed read lets the person through
  }
  if (recorded === deps.tosVersion) {
    put(s, TOS_KEY, deps.tosVersion);
    return 'pass';
  }
  return 'ending';
}

export interface SessionStore {
  getState(): SessionState;
  subscribe(listener: () => void): () => void;
  /** Auth's report; queued on the serial chain. `interactive`: this page's sign-in popup reported it. */
  report(user: SessionUser | null, opts?: { interactive?: boolean }): Promise<void>;
  /** Marks this page's own ending; the null report that follows is ignored. */
  beginEnding(reason: EndingReason): void;
  /** The shared steps' key removal and the status change (§8 step 3). */
  completeEnding(): void;
  /** "Stay signed in" at the question: the ending by choice is withdrawn. */
  cancelEnding(): void;
  tryAgain(): void;
  continueWithoutSigningIn(): Promise<void>;
  dispose(): void;
}

export function createSessionStore(deps: SessionDeps): SessionStore {
  const s = deps.storage;
  const hinted = get(s, ACCT.hint) === '1';
  let state: SessionState = {
    status: hinted && deps.firebaseConfigured ? 'restoring' : 'signedOut',
    user: null,
    generation: currentGeneration(),
    restoreTimedOut: false,
    ending: null,
    nullDuringEnding: false,
  };
  const listeners = new Set<() => void>();
  let chain: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const set = (patch: Partial<SessionState>): void => {
    state = { ...state, ...patch };
    for (const l of listeners) l();
  };
  const bump = (): number => {
    const g = advanceGeneration();
    set({ generation: g });
    return g;
  };

  const armRestoreBound = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (state.status === 'restoring') set({ restoreTimedOut: true });
    }, RESTORE_BOUND_MS);
  };
  if (state.status === 'restoring') armRestoreBound();

  /** §4.3, null with nobody settled: remove the session's keys and settle signed out; touch nothing else (I8). */
  const settleSignedOut = (): void => {
    del(s, ACCT.hint);
    del(s, TOS_KEY);
    del(s, ACCT.tosPending);
    for (const k of sessionKeysIn(s)) del(s, k);
    if (timer) { clearTimeout(timer); timer = null; }
    set({ status: 'signedOut', user: null, restoreTimedOut: false });
  };

  const settleSignedIn = async (user: SessionUser, interactive: boolean, gen: number): Promise<void> => {
    const restore = state.status === 'restoring' && !interactive;
    if (!restore && deps.beforeInPlaceSettle) {
      await deps.beforeInPlaceSettle();
      if (currentGeneration() !== gen) return;
    }
    runFirstReport(user, s, deps.fill);
    put(s, ACCT.hint, '1');
    if (!(deps.hasInviteToken?.() ?? false)) del(s, ACCT.oldMode); // R5
    if (timer) { clearTimeout(timer); timer = null; }
    bump();
    startLostEpoch(); // this person's session starts its own list of lost changes (C5)
    set({ status: 'signedIn', user, restoreTimedOut: false });
    deps.afterSettle?.(user, { interactive });
  };

  const onUser = async (user: SessionUser, interactive: boolean): Promise<void> => {
    // §4.2 / contract §9.1 C1: the person chose to continue without signing in; a report that arrives after that click
    // settles nobody (the blind PR reviews' P-01). A report already reading Terms when Continue came is stopped by the
    // generation check after that read (T8).
    if (state.ending === 'continue') return;
    const settled = state.status === 'signedIn' ? state.user : null;
    if (settled && settled.uid === user.uid) return; // a token refresh, or our own settle's echo
    if (settled) {
      await deps.changeOfPerson?.(settled, user);
      del(s, sessionKey(settled.uid));
      if (tosPendingNames(s, settled.uid)) del(s, ACCT.tosPending);
      bump();
      set({ status: 'restoring', user: null }); // "Loading…" until the second person settles (§8.4)
    }
    const gen = currentGeneration();
    const terms = await checkTerms(user, deps);
    if (currentGeneration() !== gen) return; // C1 / T8: ended while the record was read
    if (terms === 'ending') {
      runFirstReport(user, s); // decided with no fill (firstReport.ts)
      startLostEpoch(); // nobody settled: a save lost before this (signed out) is no session's to name
      set({ ending: 'terms' });
      bump();
      await deps.termsEnding?.(user);
      return;
    }
    await settleSignedIn(user, interactive, gen);
  };

  const onNull = async (): Promise<void> => {
    if (state.ending) { // this page's own ending
      if (state.ending === 'choice' && state.status === 'signedIn') set({ nullDuringEnding: true });
      return;
    }
    const settled = state.status === 'signedIn' ? state.user : null;
    if (settled) {
      bump();
      await deps.elsewhereEnding?.(settled);
      return;
    }
    runFirstReport(null, s);
    settleSignedOut();
  };

  return {
    getState: () => state,
    subscribe(l) {
      listeners.add(l);
      return () => { listeners.delete(l); };
    },
    report(user, opts) {
      const step = () => (user ? onUser(user, opts?.interactive === true) : onNull());
      chain = chain.then(step, step).catch((e: unknown) => {
        console.warn('[session] auth report failed:', e instanceof Error ? e.name : 'unknown');
      });
      return chain;
    },
    beginEnding(reason) {
      bump();
      set({ ending: reason });
    },
    completeEnding() {
      const uid = state.user?.uid;
      del(s, ACCT.hint);
      del(s, TOS_KEY);
      del(s, ACCT.tosPending);
      if (uid) del(s, sessionKey(uid));
      if (timer) { clearTimeout(timer); timer = null; }
      set({ status: 'signedOut', user: null, ending: null, restoreTimedOut: false, nullDuringEnding: false });
    },
    cancelEnding() {
      set({ ending: null, nullDuringEnding: false });
    },
    tryAgain() {
      if (state.status !== 'restoring') return;
      set({ restoreTimedOut: false });
      armRestoreBound();
    },
    async continueWithoutSigningIn() {
      // An ending by choice that keeps the invite token (contract §9.1, §10; [E5]).
      bump();
      set({ ending: 'continue' });
      await deps.authStateReady?.();
      if (deps.currentUser?.()) await deps.signOut?.();
      runFirstReport(null, s);
      settleSignedOut();
      set({ ending: null });
    },
    dispose() {
      if (timer) clearTimeout(timer);
      listeners.clear();
    },
  };
}
