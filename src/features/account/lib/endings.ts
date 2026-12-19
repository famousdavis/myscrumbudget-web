// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The endings (the SPEC's §8; contract §8): by choice, Terms, elsewhere and a change of person, in one order.
 *
 *   0. blur inside `flushSync`, then one task (B2);
 *   1. snapshot the unsent work and this session's `lost` entries, and take the holds from page memory (§9, C5); the
 *      `lost` entries are taken (cleared, the generation ended) only once the ending goes on, so by choice "Stay
 *      signed in" keeps them for the next ending (the blind PR reviews' L1, L8, P-06);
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
import {
  signedOutAnnouncement, signedOutElsewhereNotice, termsSignOutNotice, UNSENT_KEPT_ADDENDUM, UNSENT_LOST_ADDENDUM,
  type AppWords,
} from '@/lib/spert-account';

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

/**
 * The question's outcome (§8.1). `'closed'` is a question closed by a null (B7), never the person's own answer: only
 * `'anyway'` is "Sign out anyway" as the person chose it (Orch's D3).
 */
export type QuestionAnswer = 'stay' | 'keep' | 'anyway' | 'closed';
export type EndingKind = 'choice' | 'terms' | 'elsewhere' | 'person';

/** What `keepHolds` did, by source id: the holds it wrote and the ones storage refused (named lost, D4). */
export interface KeepResult {
  written: string[];
  refused: string[];
}

/**
 * What the notice may say (D4): how many holds were written, whether anything unsent was not kept, and how many holds
 * storage refused (D7).
 */
export interface EndingOutcome {
  kept: number;
  lost: boolean;
  refused: number;
}

export interface EndingDeps {
  store: SessionStore;
  blur: () => Promise<void>;
  flush: () => Promise<void>;
  /** Reads; takes nothing. */
  snapshot: () => EndingSnapshot;
  /** This session's `lost` entries, taken: cleared, and the generation ended (C5). Called once the ending goes on. */
  takeLost: () => LostSave[];
  /** The page's repository is this browser's (§8.2 on a late settle with no hint). */
  pageUsesBrowser: () => boolean;
  flushBrowserSaves: () => Promise<void>;
  /** Enter the switch gate: `cancelAll()`, then the sentinel. */
  closeWriteTarget: () => void;
  stopListeners: () => void;
  replaceFirestore: () => void;
  navigateHome: () => void;
  signOut: () => Promise<void>;
  /** Writes `unsent:{uid}:{heldId}` records; reports which it wrote and which storage refused (D4). */
  keepHolds: (uid: string, holds: HeldProject[]) => KeepResult;
  /**
   * The question (§8.1): shown only when something is unsent. Resolves `'closed'` when a null closes it (B7), and
   * `'anyway'` only on the person's own "Sign out anyway" (D3).
   */
  ask: (snap: EndingSnapshot) => Promise<QuestionAnswer>;
  clearInviteToken: () => void;
  notify: (kind: EndingKind, snap: EndingSnapshot, outcome: EndingOutcome) => void;
}

const hasUnsent = (s: EndingSnapshot): boolean => s.holds.length > 0 || s.unholdable || s.lost.length > 0;

/**
 * D4: the notice says only what happened. `kept` counts the holds written; `lost` is true when anything unsent was not
 * kept: an unholdable change, a `lost` entry, a hold storage refused, or a hold not kept at all (`kept` null).
 */
export function outcomeOf(snap: EndingSnapshot, kept: KeepResult | null): EndingOutcome {
  const written = kept ? snap.holds.filter((h) => kept.written.includes(h.sourceId)).length : 0;
  const refused = kept ? snap.holds.filter((h) => kept.refused.includes(h.sourceId)).length : 0;
  return { kept: written, lost: snap.unholdable || snap.lost.length > 0 || written < snap.holds.length, refused };
}

/** By choice, the polite live region's line (contract §8.1); the other endings announce nothing there. */
export function endingAnnouncement(kind: EndingKind, w: AppWords): string | null {
  return kind === 'choice' ? signedOutAnnouncement(w) : null;
}

/**
 * The notices slot's lines for an ending (contract §8): by choice, the lost line only when a hold the person chose to keep
 * was refused by storage (D7, contract §8.1/K8; what the question already named does not repeat); Terms, its notice with the lost line
 * (no kept line: the contract gives Terms none, D2); elsewhere, its notice with the kept line only when a hold was
 * written and the lost line whenever anything was not kept (D20, D4); a change of person, none (C8, R-MSB-15).
 */
export function endingNoticeLines(kind: EndingKind, o: EndingOutcome, w: AppWords): string[] {
  const lostLine = o.lost ? [UNSENT_LOST_ADDENDUM] : [];
  switch (kind) {
    case 'choice': return o.refused > 0 ? [UNSENT_LOST_ADDENDUM] : [];
    case 'terms': return [termsSignOutNotice(w), ...lostLine];
    case 'elsewhere': return [signedOutElsewhereNotice(w), ...(o.kept > 0 ? [UNSENT_KEPT_ADDENDUM] : []), ...lostLine];
    case 'person': return [];
  }
}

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
  let answer: QuestionAnswer | null = null;
  if (hasUnsent(snap) && !d.store.getState().nullDuringEnding) {
    answer = await d.ask(snap);
    if (answer === 'stay' && !d.store.getState().nullDuringEnding) {
      d.store.cancelEnding();
      return 'stayed';
    }
  }
  const elsewhere = d.store.getState().nullDuringEnding; // B7: a null closed it; continue as §8.3
  const ended: EndingSnapshot = { ...snap, lost: d.takeLost() }; // with anything lost while it asked
  // §8.1's "Keep"; or, continuing as §8.3, unsent items are held where they can be, unless the person had already
  // answered "Sign out anyway" themselves (D3, contract §8.3). Before the write target closes.
  const keeps = answer === 'keep' || (elsewhere && answer !== 'anyway');
  const kept = keeps ? d.keepHolds(user.uid, snap.holds) : null;
  if (!elsewhere) d.clearInviteToken();
  await enterGate(d);
  await sharedSteps(d, !elsewhere);
  d.notify(elsewhere ? 'elsewhere' : 'choice', ended, outcomeOf(ended, kept));
  return 'ended';
}

/** §8.2 (Terms) and §8.3 (elsewhere). */
export async function endWithoutChoice(d: EndingDeps, kind: 'terms' | 'elsewhere', user: SessionUser): Promise<void> {
  await d.blur();
  const snap: EndingSnapshot = { ...d.snapshot(), lost: d.takeLost() };
  // Both kinds hold pending writes for the account where the session still allows reading them (contract §8.2, §8.3;
  // Orch's D2 for Terms), before the write target closes.
  const kept = d.keepHolds(user.uid, snap.holds);
  await enterGate(d);
  await sharedSteps(d, kind === 'terms');
  d.notify(kind, snap, outcomeOf(snap, kept));
}

/** §8.4 with E2: steps 0–2 for the first person, then the listeners, the instance and `router.replace('/')`. */
export async function changePerson(d: EndingDeps, from: SessionUser): Promise<void> {
  await d.blur();
  const snap = d.snapshot();
  d.takeLost(); // the first person's: named nowhere (C8, R-MSB-15), never on the second person's list
  d.keepHolds(from.uid, snap.holds);
  await enterGate(d);
  d.stopListeners();
  d.replaceFirestore();
  d.clearInviteToken();
  d.navigateHome();
  // No notice: unholdable unsent changes are lost with none (C8, R-MSB-15).
}
