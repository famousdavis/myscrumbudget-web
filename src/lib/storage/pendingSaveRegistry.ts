// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Module-level registry of cancel/flush callbacks from every useDebouncedSave instance, a keyed cancel registry for
 * per-project delete-race prevention, and (v0.50.0, the SPEC's §5.3) the queue's bookkeeping:
 *
 * - each queue reports whether it still holds something unsent (`anyUnsent`), and stays registered after its hook
 *   unmounts until its queue is empty;
 * - a save refused for good (or out of retries) is recorded in a list that outlives the hook, so an ending can name it.
 *   Each entry carries the generation in which its EDIT was made (C5); an entry of an ended generation is dropped and
 *   never named;
 * - other account writes that are not debounced (prefs, order, create, rename, delete) are tracked by `trackSave`, so
 *   a flush waits for them too;
 * - `boundedFlush` is the 5 s bound used by the sign-out, Leave and the Edit page (C7).
 */
import { advanceGeneration, currentGeneration } from '@/features/account/lib/generation';

// ── Global cancel + flush registry ──────────────────────────────────────────
const cancels = new Set<() => void>();
const flushes = new Set<() => Promise<void>>();
const unsentProbes = new Set<() => boolean>();
const closeFlushes = new Set<() => void>();

export function register(
  cancel: () => void,
  flush: () => Promise<void>,
  isUnsent?: () => boolean,
  closeFlush?: () => void,
): () => void {
  cancels.add(cancel);
  flushes.add(flush);
  if (isUnsent) unsentProbes.add(isUnsent);
  if (closeFlush) closeFlushes.add(closeFlush);
  return () => {
    cancels.delete(cancel);
    flushes.delete(flush);
    if (isUnsent) unsentProbes.delete(isUnsent);
    if (closeFlush) closeFlushes.delete(closeFlush);
  };
}

/** At a page close: every queue sends its waiting value now, beside a save in flight (tabCloseFlush.ts). */
export function closeFlushAll(): void {
  for (const closeFlush of closeFlushes) {
    try {
      closeFlush();
    } catch {
      /* one queue's failure must not stop the others */
    }
  }
}

/**
 * Cancels every queue, at an ending or the switch gate. A write already handed to storage that never settles (an ended
 * Firestore instance's, ACCOUNT-CONTRACT §8 step 2) belongs to the session that made it and is forgotten here (§8.1),
 * so it never holds up `anyUnsent` (Leave, the next person's sign-out) for good.
 */
export function cancelAll(): void {
  for (const cancel of cancels) cancel();
  started.clear();
}

/** Flushes every registered queue. Never rejects. */
export function flushAll(): Promise<void> {
  const settled: Promise<void>[] = [];
  for (const flush of flushes) {
    settled.push(flush().catch(() => {}));
  }
  return Promise.all(settled).then(() => undefined);
}

/** True while any registered queue holds an edit storage has not answered, or a tracked write is out. */
export function anyUnsent(): boolean {
  if (started.size > 0) return true;
  for (const probe of unsentProbes) if (probe()) return true;
  return false;
}

// ── Saves already started ───────────────────────────────────────────────────
const started = new Set<Promise<unknown>>();

// ── Holdable (the SPEC's §9) ────────────────────────────────────────────────
/** A project that can be held whole at an ending: the open project page's copy, from memory (M5). */
export interface HoldableProject {
  sourceId: string;
  name: string;
  shared: boolean;
  project: unknown;
}
interface Holdable {
  /** The SAME probe the queue registered with `register`, so the snapshot can tell held from unheld work. */
  isUnsent: () => boolean;
  hold: () => HoldableProject | null;
}
const holdables = new Set<Holdable>();

/** The open project page registers its copy as holdable while it is mounted (§9). */
export function registerHoldable(h: Holdable): () => void {
  holdables.add(h);
  return () => { holdables.delete(h); };
}

/** §8 step 1: the holdable projects with unsent work, whole, from page memory. */
export function takeHolds(): HoldableProject[] {
  const out: HoldableProject[] = [];
  for (const h of holdables) {
    if (!h.isUnsent()) continue;
    const held = h.hold();
    if (held) out.push(held);
  }
  return out;
}

/** §9: something unsent that cannot be held (settings, the pool, prefs, order, a create, a rename, a delete). */
export function unholdableUnsent(): boolean {
  if (started.size > 0) return true;
  const held = new Set<() => boolean>();
  for (const h of holdables) if (h.isUnsent() && h.hold()) held.add(h.isUnsent);
  for (const probe of unsentProbes) if (!held.has(probe) && probe()) return true;
  return false;
}

/** Tracks a write already handed to storage, until it settles. */
export function trackSave<T>(save: Promise<T>): Promise<T> {
  started.add(save);
  const forget = () => { started.delete(save); };
  save.then(forget, forget);
  return save;
}

/** Flushes every queue, then waits for every tracked write. Never rejects. */
export async function flushAllAndWait(): Promise<void> {
  await flushAll();
  await Promise.allSettled([...started]);
}

// ── Saves refused for good (C5) ─────────────────────────────────────────────
export interface LostSave {
  /** The queue's key (a project id), if it has one. */
  key: string | undefined;
  /** The code that ended it (`permission-denied`, `superseded-by-account`, `page-closed`, …). */
  code: string;
  at: number;
  /** The generation in which the edit was made. */
  generation: number;
}

const lost: LostSave[] = [];
/**
 * The generation this session's list starts at. A session spans several generations (its own ending's `beginEnding`
 * and the person's "Stay signed in" both pass one), so the list keeps every entry at or above the floor. The floor moves
 * only when a session starts (`startLostEpoch`) and when an ending goes on (`takeLostAtEnding`). (v0.50.0, the blind PR
 * reviews' L1, L8 and P-06: equality with the current generation dropped every entry once the ending had begun.)
 */
let floor = currentGeneration();
const ofThisSession = (e: LostSave): boolean => e.generation >= floor;

export function recordLost(entry: LostSave): void {
  if (!ofThisSession(entry)) return; // its session has ended
  lost.push(entry);
}

export function lostSaves(): readonly LostSave[] {
  return lost;
}

/** A session starts (a person settles): what was recorded before it belongs to nobody on this page. */
export function startLostEpoch(): void {
  lost.length = 0;
  floor = currentGeneration();
}

/** The question's look at this session's entries (§8.1): nothing is taken, so "Stay signed in" keeps them. */
export function lostAtEnding(): LostSave[] {
  return lost.filter(ofThisSession);
}

/**
 * An ending that goes on: returns this session's entries, clears every entry and ends the generation, in one step, so
 * nothing recorded between the take and the advance survives into the next session.
 */
export function takeLostAtEnding(): LostSave[] {
  const mine = lostAtEnding();
  lost.length = 0;
  floor = advanceGeneration();
  return mine;
}

// ── A bounded flush (C7) ────────────────────────────────────────────────────
/** The bound for the sign-out, Leave and the Edit page. */
export const SAVE_WAIT_MS = 5000;

/** Waits for `flush` at most `ms`. Never rejects. */
export async function boundedFlush(
  flush: () => Promise<void>,
  ms: number = SAVE_WAIT_MS,
): Promise<'settled' | 'timed-out'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outcome = await Promise.race([
    flush().then(() => 'settled' as const, () => 'settled' as const),
    new Promise<'timed-out'>((resolve) => { timer = setTimeout(() => resolve('timed-out'), ms); }),
  ]);
  clearTimeout(timer);
  return outcome;
}

// ── Keyed cancel registry ───────────────────────────────────────────────────
const keyedCancels = new Map<string, Set<() => void>>();

export function registerKeyed(key: string, cancel: () => void): () => void {
  if (!keyedCancels.has(key)) keyedCancels.set(key, new Set());
  keyedCancels.get(key)!.add(cancel);
  return () => {
    keyedCancels.get(key)?.delete(cancel);
    if (keyedCancels.get(key)?.size === 0) keyedCancels.delete(key);
  };
}

export function cancelByKey(key: string): void {
  keyedCancels.get(key)?.forEach((cancel) => cancel());
}
