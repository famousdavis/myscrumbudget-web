// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The endings (the SPEC's §8; contract §8): by choice, Terms, elsewhere and a change of person, in one order.
 *
 *   0. blur inside `flushSync`, then one task (B2);
 *   1. snapshot the unsent work and this generation's `lost` entries, and take the holds from page memory (§9, C5);
 *   2. enter the switch gate: if the page writes to THIS BROWSER, first flush its waiting saves (B14, C3); then
 *      `cancelAll()` and the sentinel;
 *   3. the shared steps: stop the listeners, `replaceFirestore()`, remove the session's keys, `router.replace('/')`,
 *      signed out (PageGate remounts on this browser), and LAST `signOut()`.
 *
 * A change of person (E2) runs 0–2 for the first person, then the listeners, `replaceFirestore()` and
 * `router.replace('/')`; the store keeps the hint and the acceptance (B8). Elsewhere (§8.3) runs no `signOut()`. The
 * Terms ending keeps the invite token. Each step is injected, so the order is what the tests pin.
 */
import type { SessionStore, SessionUser } from './session';
import type { LostSave } from '@/lib/storage/pendingSaveRegistry';
import { boundedFlush } from '@/lib/storage/pendingSaveRegistry';

/** A holdable unsent project (§9): the open project page's copy, from memory. */
export interface HeldProject {
  sourceId: string;
  name: string;
  shared: boolean;
  project: unknown;
}

export interface EndingSnapshot {
  holds: HeldProject[];
  /** Something unsent that cannot be held (settings, the pool, a rename, colour, order, a create, a delete). */
  unholdable: boolean;
  lost: LostSave[];
}

export type QuestionAnswer = 'stay' | 'keep' | 'anyway';
export type EndingKind = 'choice' | 'terms' | 'elsewhere' | 'person';

export interface EndingDeps {
  store: SessionStore;
  blur: () => Promise<void>;
  flush: () => Promise<void>;
  snapshot: () => EndingSnapshot;
  /** The page's repository is this browser's (§8.2 on a late settle with no hint). */
  pageUsesBrowser: () => boolean;
  flushBrowserSaves: () => Promise<void>;
  /** Enter the switch gate: `cancelAll()`, then the sentinel. */
  closeWriteTarget: () => void;
  stopListeners: () => void;
  replaceFirestore: () => void;
  navigateHome: () => void;
  signOut: () => Promise<void>;
  /** Writes `unsent:{uid}:{heldId}` records. */
  keepHolds: (uid: string, holds: HeldProject[]) => void;
  /** The question (§8.1): shown only when something is unsent. Resolves 'anyway' when a null closes it (B7). */
  ask: (snap: EndingSnapshot) => Promise<QuestionAnswer>;
  clearInviteToken: () => void;
  notify: (kind: EndingKind, snap: EndingSnapshot) => void;
}

const hasUnsent = (s: EndingSnapshot): boolean => s.holds.length > 0 || s.unholdable || s.lost.length > 0;

async function enterGate(d: EndingDeps): Promise<void> {
  if (d.pageUsesBrowser()) await d.flushBrowserSaves(); // B14, C3: before cancelAll
  d.closeWriteTarget();
}

async function sharedSteps(d: EndingDeps, withSignOut: boolean): Promise<void> {
  d.stopListeners();
  d.replaceFirestore();
  d.store.completeEnding();
  d.navigateHome();
  if (withSignOut) await d.signOut(); // last
}

/** §8.1. Resolves 'stayed' when the person chose to stay signed in. */
export async function endByChoice(d: EndingDeps, user: SessionUser): Promise<'ended' | 'stayed'> {
  d.store.beginEnding('choice'); // B7: the reason first
  await d.blur();
  await boundedFlush(d.flush);
  const snap = d.snapshot();
  if (hasUnsent(snap) && !d.store.getState().nullDuringEnding) {
    const answer = await d.ask(snap);
    if (answer === 'stay' && !d.store.getState().nullDuringEnding) {
      d.store.cancelEnding();
      return 'stayed';
    }
    if (answer === 'keep') d.keepHolds(user.uid, snap.holds);
  }
  const elsewhere = d.store.getState().nullDuringEnding; // B7: a null closed it; continue as §8.3
  if (!elsewhere) d.clearInviteToken();
  await enterGate(d);
  await sharedSteps(d, !elsewhere);
  d.notify(elsewhere ? 'elsewhere' : 'choice', snap);
  return 'ended';
}

/** §8.2 (Terms) and §8.3 (elsewhere). */
export async function endWithoutChoice(d: EndingDeps, kind: 'terms' | 'elsewhere', user: SessionUser): Promise<void> {
  await d.blur();
  const snap = d.snapshot();
  if (kind === 'elsewhere') d.keepHolds(user.uid, snap.holds);
  await enterGate(d);
  await sharedSteps(d, kind === 'terms');
  d.notify(kind, snap);
}

/** §8.4 with E2: steps 0–2 for the first person, then the listeners, the instance and `router.replace('/')`. */
export async function changePerson(d: EndingDeps, from: SessionUser): Promise<void> {
  await d.blur();
  const snap = d.snapshot();
  d.keepHolds(from.uid, snap.holds);
  await enterGate(d);
  d.stopListeners();
  d.replaceFirestore();
  d.clearInviteToken();
  d.navigateHome();
  // No notice: unholdable unsent changes are lost with none (C8, R-MSB-15).
}
