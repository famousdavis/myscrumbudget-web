// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * When the move's offer opens by itself (the SPEC's §7.6; ACCOUNT-CONTRACT §7.2).
 *
 * - **Touched:** the projects created or edited on THIS page while signed out. The page forgets them at every sign-out
 *   and every signed-in settle, so one person's edits never open the offer for the next person in the same tab (Story
 *   Map's blind PR review, -01).
 * - After an **interactive** sign-in it opens for touched or held candidates (never for leftovers alone).
 * - **D10:** once, when the boot recorded `local-signed-in`, the settle is a restore with the hint, and there is a counted
 *   candidate. The recorded old mode is consumed at the first signed-in settle (R5, `session.ts`), except one with an
 *   invite token, which neither opens the offer nor consumes it. `cloud` never opens it (Choice 3).
 * - A dismissed candidate never opens it.
 */
import type { Candidates } from './candidates';

// ── Touched ────────────────────────────────────────────────────────────────────────────────────────────────────────
const touched = new Set<string>();

/** This browser's repository calls this for every project it creates or saves (only signed out does it write). */
export function noteTouched(projectId: string): void { touched.add(projectId); }

/** The touched ids as they are at a signed-in settle; the page forgets them (§7.2). */
export function takeTouched(): Set<string> {
  const out = new Set(touched);
  touched.clear();
  return out;
}

/** At every sign-out. */
export function forgetTouched(): void { touched.clear(); }

// ── The decision ───────────────────────────────────────────────────────────────────────────────────────────────────
export interface OfferContext {
  interactive: boolean;
  /** The boot's recorded old mode, if this is the first signed-in settle since the boot (else null). */
  oldMode: string | null;
  /** The settle was a restore with the hint. */
  restoreWithHint: boolean;
  inviteToken: boolean;
  touched: Set<string>;
}

export type OfferReason = 'interactive' | 'd10' | null;

export function decideOffer(c: Candidates, ctx: OfferContext): OfferReason {
  if (ctx.inviteToken) return null;
  const live = c.list.filter((x) => !x.dismissed);
  if (ctx.interactive && live.some((x) => x.held || (x.kind === 'browser' && ctx.touched.has(x.key)))) return 'interactive';
  if (ctx.oldMode === 'local-signed-in' && ctx.restoreWithHint && c.counted > 0) return 'd10';
  return null;
}

// ── The request the surfaces read (`MoveOfferHost` opens the dialog on it) ───────────────────────────────────────────────────────
/** Why the dialog opens: by itself (`interactive`, `d10`), or by "Review…" in the Account dialog or the candidates line. */
export type OfferOpenReason = Exclude<OfferReason, null> | 'review';

let request: { uid: string; reason: OfferOpenReason } | null = null;
const listeners = new Set<() => void>();

export function requestOffer(uid: string, reason: OfferOpenReason): void {
  request = { uid, reason };
  for (const l of listeners) l();
}
export function getOfferRequest(): typeof request { return request; }
export function clearOfferRequest(): void {
  request = null;
  for (const l of listeners) l();
}
export function subscribeOffer(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** Test-only. */
export function resetOfferForTests(): void {
  touched.clear();
  request = null;
  listeners.clear();
}
