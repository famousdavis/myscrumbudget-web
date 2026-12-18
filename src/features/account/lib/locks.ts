// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The account's Web Lock and the move's bounded waits (the SPEC's §7.4; ACCOUNT-CONTRACT §7.1, K3).
 *
 * - **One cross-tab lock per account**, `msb:acct:lock:{uid}`: the move's run, its Close and the settle's record pass each
 *   hold it, so two tabs never mint or remove for the same record at once (T4, T5).
 * - **No fallback (R-MSB-11).** A browser without `navigator.locks` refuses the move: every browser the suite supports has
 *   Web Locks, and an in-page mutex would let two tabs run at once while looking safe.
 * - **Every network wait races the session's end and 30 s.** An ended Firestore instance never settles its writes (§8
 *   step 2), so a step that waited on it forever would hold the lock for every tab (Story Map's blind PR review, -02).
 *   A session "ends" for this purpose when the page's settled person is no longer `uid`, or an ending has started.
 */
import { getSessionStore, isCurrentSessionUid } from './sessionRuntime';

export const MOVE_WAIT_MS = 30_000;

export const lockName = (uid: string): string => `msb:acct:lock:${uid}`;

/** The run, Close or the settle stopped because the session it ran for ended (its record stays as it was). */
export class SessionEndedError extends Error {
  constructor() { super('session ended'); this.name = 'SessionEndedError'; }
}

/** A network wait passed its bound. */
export class WaitTimeoutError extends Error {
  constructor(ms: number) { super(`no answer in ${ms} ms`); this.name = 'WaitTimeoutError'; }
}

/** This browser has no Web Locks: the move is refused (R-MSB-11). */
export class LocksUnavailableError extends Error {
  constructor() { super('Web Locks unavailable'); this.name = 'LocksUnavailableError'; }
}

function sessionLive(uid: string): boolean {
  return isCurrentSessionUid(uid) && getSessionStore().getState().ending === null;
}

/**
 * `p`, unless the session for `uid` ends first (`SessionEndedError`) or `ms` passes (`WaitTimeoutError`). The promise
 * itself is not cancelled: a create already sent may still land, which the record pass resolves (§7.4, B23).
 */
export function raceSession<T>(uid: string, p: Promise<T>, ms: number = MOVE_WAIT_MS): Promise<T> {
  if (!sessionLive(uid)) {
    p.catch(() => undefined); // observed, so a late rejection of `p` is never unhandled
    return Promise.reject(new SessionEndedError());
  }
  return new Promise<T>((resolve, reject) => {
    let done = false;
    const finish = (f: () => void) => { if (done) return; done = true; clearTimeout(timer); unsubscribe(); f(); };
    const timer = setTimeout(() => finish(() => reject(new WaitTimeoutError(ms))), ms);
    const unsubscribe = getSessionStore().subscribe(() => {
      if (!sessionLive(uid)) finish(() => reject(new SessionEndedError()));
    });
    p.then((v) => finish(() => resolve(v)), (e: unknown) => finish(() => reject(e)));
  });
}

/** Runs `fn` while holding this account's lock, exclusively across every tab of this origin. */
export async function withAccountLock<T>(uid: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks || typeof locks.request !== 'function') throw new LocksUnavailableError();
  return locks.request(lockName(uid), { mode: 'exclusive' }, () => fn()) as Promise<T>;
}
