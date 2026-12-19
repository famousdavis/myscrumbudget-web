// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The endings' real steps (the SPEC's §8; W4 of the wiring) and §4.6's in-place steps 0–3 (W5), installed into THE
 * session store. `endings.ts` holds the order and is pure; this module supplies each step and the small state the
 * question and the notices read (`EndingSurface`).
 *
 * - `blur`: the focused field, blurred inside `flushSync` so its commit runs now, then one task (B2).
 * - `snapshot`: the holds from page memory, whether anything unholdable is unsent, and this session's `lost` entries,
 *   read and not taken, so "Stay signed in" keeps them (C5; the blind PR reviews' L1, L8, P-06).
 * - `takeLost`: an ending that goes on takes this session's `lost` entries, clears them and ends the generation, in one
 *   step (C5).
 * - `closeWriteTarget`: `cancelAll()`, then the switch gate, whose closing hands every consumer the sentinel.
 * - `stopListeners`: the listener key (G37). `navigateHome`: the app router's `replace('/')`, never a reload (T9).
 * - `signOut`: Firebase's, LAST; a rejection is logged by code and the ending still ends on this browser.
 * - `ask`: the §8.1 question; `'closed'` when the store reports a null during it (B7, D3).
 * - `notify`: the notices slot's lines (`endingNoticeLines`) and, by choice, the polite live region; then the chip.
 *
 * ⚠️ None of these steps removes `msb:projects`, `msb:settings`, `msb:teamPool`, the attribution, rates reviewed, the
 * change log, the origin or a per-device key (I4, T2): `completeEnding` removes only the session's keys.
 */
import { flushSync } from 'react-dom';
import { useSyncExternalStore } from 'react';
import { signOut as firebaseSignOut } from 'firebase/auth';
import { auth, replaceFirestore } from '@/lib/firebase/config';
import {
  boundedFlush, cancelAll, flushAllAndWait, lostAtEnding, takeHolds, takeLostAtEnding, unholdableUnsent,
} from '@/lib/storage/pendingSaveRegistry';
import {
  changePerson, endByChoice, endWithoutChoice, endingAnnouncement, endingNoticeLines,
  type EndingDeps, type EndingKind, type EndingOutcome, type EndingSnapshot, type HeldProject, type KeepResult,
  type QuestionAnswer,
} from './endings';
import { writeHolds } from './holds';
import { navigateHome } from './routerBridge';
import {
  INVITE_SESSION_KEY, bumpListenerKey, getSessionStore, getSwitchGate, installSessionHandlers, toSessionUser,
} from './sessionRuntime';
import { APP_WORDS } from './words';

// ── The state the question and the notices read ──────────────────────────────────────────────────────────────────
export interface EndingNotice {
  id: number;
  lines: string[];
}
export interface EndingUiState {
  /** The §8.1 question's snapshot while it is open. */
  question: EndingSnapshot | null;
  notices: EndingNotice[];
  /** The polite live region's line (by choice). */
  announcement: string;
}

const EMPTY_UI: EndingUiState = Object.freeze({ question: null, notices: [], announcement: '' });
let ui: EndingUiState = EMPTY_UI;
let noticeId = 0;
const uiListeners = new Set<() => void>();
let answerQuestion: ((a: QuestionAnswer) => void) | null = null;

function setUi(patch: Partial<EndingUiState>): void {
  ui = { ...ui, ...patch };
  for (const l of uiListeners) l();
}

const subscribeUi = (l: () => void) => {
  uiListeners.add(l);
  return () => { uiListeners.delete(l); };
};
const uiSnapshot = (): EndingUiState => ui;
const uiServerSnapshot = (): EndingUiState => EMPTY_UI;

export function useEndingUi(): EndingUiState {
  return useSyncExternalStore(subscribeUi, uiSnapshot, uiServerSnapshot);
}

/** The person's answer to the open question. */
export function answerEndingQuestion(a: Exclude<QuestionAnswer, 'closed'>): void {
  answerQuestion?.(a);
}

export function dismissEndingNotice(id: number): void {
  setUi({ notices: ui.notices.filter((n) => n.id !== id) });
}

// ── The steps ────────────────────────────────────────────────────────────────────────────────────────────────────
async function blur(): Promise<void> {
  const el = typeof document === 'undefined' ? null : document.activeElement;
  if (el instanceof HTMLElement && el !== document.body) flushSync(() => { el.blur(); });
  await new Promise<void>((r) => { setTimeout(r, 0); });
}

function snapshot(): EndingSnapshot {
  const unholdable = unholdableUnsent();
  const holds: HeldProject[] = takeHolds();
  return { holds, unholdable, lost: lostAtEnding() };
}

function keepHolds(uid: string, holds: HeldProject[]): KeepResult {
  let refused: string[];
  try {
    refused = writeHolds(window.localStorage, uid, holds);
  } catch {
    refused = holds.map((h) => h.sourceId); // storage itself unavailable: nothing was kept
  }
  return { written: holds.map((h) => h.sourceId).filter((id) => !refused.includes(id)), refused };
}

function ask(snap: EndingSnapshot): Promise<QuestionAnswer> {
  return new Promise<QuestionAnswer>((resolve) => {
    const store = getSessionStore();
    let settled = false;
    let unsubscribe: () => void = () => {};
    const done = (a: QuestionAnswer): void => {
      if (settled) return;
      settled = true;
      unsubscribe();
      answerQuestion = null;
      setUi({ question: null });
      resolve(a);
    };
    answerQuestion = done;
    unsubscribe = store.subscribe(() => { if (store.getState().nullDuringEnding) done('closed'); }); // B7, D3
    if (store.getState().nullDuringEnding) { done('closed'); return; }
    setUi({ question: snap });
  });
}

function focusChip(): void {
  setTimeout(() => {
    const chip = document.querySelector<HTMLElement>('[data-sf="chip"]');
    chip?.focus();
  }, 0);
}

function notify(kind: EndingKind, _snap: EndingSnapshot, outcome: EndingOutcome): void {
  const lines = endingNoticeLines(kind, outcome, APP_WORDS);
  const patch: Partial<EndingUiState> = { announcement: endingAnnouncement(kind, APP_WORDS) ?? '' };
  if (lines.length > 0) patch.notices = [...ui.notices, { id: ++noticeId, lines }];
  setUi(patch);
  if (kind === 'choice') focusChip();
}

async function signOutLast(): Promise<void> {
  if (!auth) return;
  try {
    await firebaseSignOut(auth);
  } catch (e) {
    console.warn('[ending] signOut failed:', (e as { code?: string })?.code ?? 'unknown');
  }
}

/** The page writes to this browser: a Terms ending reached before any settle (§8.2 on a late settle with no hint). */
function pageUsesBrowser(): boolean {
  return getSessionStore().getState().status !== 'signedIn';
}

export function createEndingDeps(): EndingDeps {
  return {
    store: getSessionStore(),
    blur,
    flush: flushAllAndWait,
    snapshot,
    takeLost: takeLostAtEnding,
    pageUsesBrowser,
    flushBrowserSaves: async () => { await boundedFlush(flushAllAndWait); }, // B14, C3: before cancelAll
    closeWriteTarget: () => { cancelAll(); getSwitchGate().close(); },
    stopListeners: bumpListenerKey,
    replaceFirestore: () => { replaceFirestore(); },
    navigateHome: () => { navigateHome(); },
    signOut: signOutLast,
    keepHolds,
    ask,
    clearInviteToken: () => { try { sessionStorage.removeItem(INVITE_SESSION_KEY); } catch { /* unavailable */ } },
    notify,
  };
}

/**
 * §4.6 steps 0–3 (W5): becoming signed in from a page on this browser (an interactive sign-in, or a late settle with no
 * hint). The store runs it before it settles, so the page still writes to this browser throughout:
 * 0. blur the focused field inside `flushSync`, then one task (B2: a draft that commits on blur reaches its hook);
 * 1. flush this browser's waiting saves and wait (C3, B14). They are local and land at once; bounded as the endings are;
 * 2. in one task, `cancelAll()` and close the switch gate (the body shows "Loading…", every consumer gets the sentinel);
 * 3. `router.replace('/')`.
 * ⚠️ Step 1 comes BEFORE step 2: with `cancelAll` first, an edit still in its debounce is dropped (B14's falsifier).
 * A restore with the hint runs none of this (the store decides; C§6.2).
 */
export async function beforeInPlaceSettle(): Promise<void> {
  await blur();
  await boundedFlush(flushAllAndWait);
  cancelAll();
  getSwitchGate().close();
  navigateHome();
}

/** Installs the endings and §4.6's steps into THE session store. Idempotent: the store reads the handlers each time. */
export function installEndings(): void {
  const d = createEndingDeps();
  installSessionHandlers({
    beforeInPlaceSettle,
    termsEnding: (u) => endWithoutChoice(d, 'terms', u),
    elsewhereEnding: (u) => endWithoutChoice(d, 'elsewhere', u),
    changeOfPerson: (from) => changePerson(d, from),
    signOut: signOutLast,
    authStateReady: () => auth?.authStateReady() ?? Promise.resolve(),
    currentUser: () => (auth?.currentUser ? toSessionUser(auth.currentUser) : null),
  });
}

/**
 * The sign-out by choice (§8.1): `useAuth().signOut`. Nothing happens while an ending already runs, or with nobody
 * settled (a second Sign out while the first runs does nothing).
 */
export async function signOutByChoice(): Promise<'ended' | 'stayed' | 'ignored'> {
  const s = getSessionStore().getState();
  if (s.ending !== null || s.status !== 'signedIn' || !s.user) return 'ignored';
  return endByChoice(createEndingDeps(), s.user);
}

export function resetEndingStepsForTests(): void {
  ui = EMPTY_UI;
  noticeId = 0;
  answerQuestion = null;
  uiListeners.clear();
}
