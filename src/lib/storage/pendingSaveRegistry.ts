// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Module-level registry of cancel/flush callbacks from every mounted
 * useDebouncedSave instance, and a keyed cancel registry for per-project
 * delete-race prevention.
 *
 * v0.31.0: register() signature changed from register(cancel) to
 * register(cancel, flush). Only call site is useDebouncedSave.ts.
 */

// ── Global cancel + flush registry ──────────────────────────────────────────
const cancels = new Set<() => void>();
const flushes = new Set<() => Promise<void>>();

export function register(cancel: () => void, flush: () => Promise<void>): () => void {
  cancels.add(cancel);
  flushes.add(flush);
  return () => {
    cancels.delete(cancel);
    flushes.delete(flush);
  };
}

export function cancelAll(): void {
  for (const cancel of cancels) cancel();
}

export function flushAll(): Promise<void> {
  const settled: Promise<void>[] = [];
  for (const flush of flushes) {
    settled.push(flush().catch(() => {}));
  }
  return Promise.all(settled).then(() => undefined);
}

// ── Saves already started ───────────────────────────────────────────────────
// v0.49.3. `flushAll` starts the saves still waiting in a debounce and waits
// for those; it knows nothing of a save whose timer has already fired and whose
// write is on its way. `useDebouncedSave` hands every save it starts to
// `trackSave`, so `flushAllAndWait` can wait for both kinds.
const started = new Set<Promise<unknown>>();

export function trackSave<T>(save: Promise<T>): Promise<T> {
  started.add(save);
  const forget = () => { started.delete(save); };
  save.then(forget, forget);
  return save;
}

/** Start every waiting save, then wait until it and every save already started has settled. Never rejects. */
export async function flushAllAndWait(): Promise<void> {
  await flushAll();
  await Promise.allSettled([...started]);
}

// ── Per-key cancel registry ──────────────────────────────────────────────────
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
