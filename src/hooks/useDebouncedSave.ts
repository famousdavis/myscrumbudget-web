// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useCallback, useEffect, useRef } from 'react';
import { register, registerKeyed, trackSave, recordLost } from '@/lib/storage/pendingSaveRegistry';
import { currentGeneration } from '@/features/account/lib/generation';

const DEBOUNCE_MS = 500;

/**
 * v0.50.0 (the SPEC's §5.3, B13, C5–C7, E1): the retry schedule for a save that failed for a reason that may pass
 * (offline, a read that could not reach the server): 2 s doubling to a 30 s cap, at most RETRY_LIMIT retries
 * (2+4+8+16+30+30 = 90 s), then recorded lost. A backoff rather than "the next edit", because the edit most likely to
 * fail at a bad moment is a person's last one, which the next-edit trigger never retries.
 */
export const RETRY_LIMIT = 6;
export function retryDelayMs(attempt: number): number {
  return Math.min(2000 * 2 ** (attempt - 1), 30_000);
}

/** Refusals that another attempt cannot change. Everything else is retried. */
const PERMANENT_CODES = new Set([
  'permission-denied', 'unauthenticated', 'invalid-argument', 'not-found',
  'failed-precondition', 'out-of-range', 'data-loss',
  // v0.50.0: the sentinel repository's refusal (sentinelRepo.ts): the write target is closed for good.
  'spert/write-target-closed',
]);
const PERMANENT_NAMES = new Set(['StorageQuotaError', 'StorageIntegrityError']);

function errorCode(err: unknown): string {
  const e = err as { code?: unknown; name?: unknown } | null;
  if (e && typeof e.code === 'string') return e.code;
  if (e && typeof e.name === 'string') return e.name;
  return 'unknown';
}

function isPermanent(err: unknown): boolean {
  const code = errorCode(err);
  return PERMANENT_CODES.has(code) || PERMANENT_NAMES.has(code);
}

/** After a failed save: superseded by a newer queued value, lost for good, or retried (attempt `n`). */
function afterFailure(err: unknown, newerQueued: boolean, attempts: number): 'superseded' | 'lost' | 'retry' {
  if (newerQueued) return 'superseded';
  if (isPermanent(err) || attempts + 1 > RETRY_LIMIT) return 'lost';
  return 'retry';
}

/** E1: what a guarded write answered. `changed`: the document is no longer as it was at the edit; nothing was written. */
export type GuardedResult = 'written' | 'changed';

export interface DebouncedSaveOptions<T> {
  /** C6: the page's CURRENT value. A retry sends this, never the snapshot that failed. */
  current?: () => T | null | undefined;
  /** E1: the copy the hook knew from storage when the edit was made (its `base`). Captured at each edit. */
  baseAtEdit?: () => T | null;
  /**
   * E1: a write that first confirms, in the same transaction, that the document still equals `base`. A retry from a
   * hook that has unmounted goes through this, never through the plain save; without it, such a retry is recorded
   * lost at once and writes nothing.
   */
  guardedSave?: (value: T, base: T | null) => Promise<GuardedResult>;
}

/**
 * Starts one write. Plain: `saveFn`, called synchronously so the hook's own in-flight count is up before this returns
 * (v0.49.2's rule 4 reads it). Guarded (E1, a retry from a hook that has unmounted): `guardedSave`, which writes only if
 * the document still equals the base at the edit; `changed` records the edit lost. With no `guardedSave`, nothing is
 * written and the edit is recorded lost at once.
 */
function startWrite<T>(
  entry: Entry<T>,
  guarded: boolean,
  saveFn: (value: T) => void | Promise<void>,
  guardedSave: DebouncedSaveOptions<T>['guardedSave'],
  markLost: (err: unknown, gen: number) => void,
): Promise<void> {
  if (guarded) {
    if (!guardedSave) return Promise.resolve().then(() => { markLost({ code: 'page-closed' }, entry.gen); });
    return guardedSave(entry.value, entry.base).then((result) => {
      if (result === 'changed') markLost({ code: 'superseded-by-account' }, entry.gen);
    });
  }
  try {
    return Promise.resolve(saveFn(entry.value));
  } catch (e) {
    return Promise.reject(e);
  }
}

interface Entry<T> {
  value: T;
  /** C5: the generation in which the edit was made. */
  gen: number;
  /** E1: the hook's base at the edit. */
  base: T | null;
}

/**
 * A debounced save with a ONE-DEEP QUEUE per hook (v0.50.0):
 * - a save starts only when none of this hook's saves is in flight; a newer value waits in `queued` and goes when the
 *   one in flight is answered (either way). Newer data replaces what waits;
 * - a failed value is retried after `retryDelayMs`, only if nothing newer waits. A retry sends the hook's current value
 *   (C6). If the hook has unmounted, the retry goes through `guardedSave` (E1) or is recorded lost;
 * - a permanent refusal, or RETRY_LIMIT failed retries, stops: the value is dropped and recorded lost (C5);
 * - `flush()` moves the debounced value (and a value waiting for a retry) into the queue, then resolves when nothing is
 *   queued or in flight. It never rejects;
 * - the hook stays registered after it unmounts until its queue is empty.
 *
 * Optional `registryKey` registers the cancel in the per-key cancel registry so `cancelByKey(registryKey)` can abort
 * pending saves for one entity (a project being deleted).
 */
export function useDebouncedSave<T>(
  saveFn: (value: T) => void | Promise<void>,
  registryKey?: string,
  options: DebouncedSaveOptions<T> = {},
) {
  const saveFnRef = useRef(saveFn);
  const optionsRef = useRef(options);
  useEffect(() => {
    saveFnRef.current = saveFn;
    optionsRef.current = options;
  });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Entry<T> | null>(null); // in the debounce
  const queuedRef = useRef<Entry<T> | null>(null); // waiting for the save in flight
  const inFlightRef = useRef<Promise<void> | null>(null);
  const retryRef = useRef<(Entry<T> & { timer: ReturnType<typeof setTimeout> }) | null>(null);
  const attemptsRef = useRef(0);
  const lostRef = useRef(false);
  const unregisterRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);
  const pumpRef = useRef<() => void>(() => {});
  const retryNowRef = useRef<() => void>(() => {});

  const isUnsent = useCallback(
    () => pendingRef.current !== null || queuedRef.current !== null
      || inFlightRef.current !== null || retryRef.current !== null,
    [],
  );

  const releaseIfDone = useCallback(() => {
    if (!mountedRef.current && !isUnsent() && unregisterRef.current) {
      unregisterRef.current();
      unregisterRef.current = null;
    }
  }, [isUnsent]);

  const markLost = useCallback((err: unknown, gen: number) => {
    lostRef.current = true;
    attemptsRef.current = 0;
    recordLost({ key: registryKey, code: errorCode(err), at: Date.now(), generation: gen });
  }, [registryKey]);

  /**
   * C6 and E1: what a retry sends. Mounted, the page's current value. Unmounted, the current value too, but marked
   * `guarded` so it is written only after confirming the document is still as it was at the edit.
   */
  const retryEntry = useCallback((r: Entry<T>): (Entry<T> & { guarded: boolean }) | null => {
    const read = optionsRef.current.current;
    let value = r.value;
    if (read) {
      const now = read();
      if (now === null || now === undefined) return null;
      value = now;
    }
    return { value, gen: r.gen, base: r.base, guarded: !mountedRef.current };
  }, []);

  /** Queues a retry entry, carrying whether it must be guarded (E1). */
  const guardedNextRef = useRef(false);
  const startEntry = useCallback((e: Entry<T> & { guarded: boolean }): void => {
    queuedRef.current = { value: e.value, gen: e.gen, base: e.base };
    guardedNextRef.current = e.guarded;
  }, []);

  const run = useCallback((entry: Entry<T>, guarded: boolean): Promise<void> => {
    const { value, gen, base } = entry;
    const started = startWrite(entry, guarded, saveFnRef.current, optionsRef.current.guardedSave, markLost);
    const p = trackSave(started)
      .then(() => {
        attemptsRef.current = 0;
      })
      .catch((err) => {
        // SECURITY (v0.28.2 / L9): do NOT include `value` in the log; it can carry member emails or uids.
        console.error('[useDebouncedSave] save failed:', err);
        // A newer whole value waits: it supersedes this one, whatever the failure.
        const next = afterFailure(err, queuedRef.current !== null, attemptsRef.current);
        if (next === 'superseded') { attemptsRef.current = 0; return; }
        if (next === 'lost') { markLost(err, gen); return; }
        attemptsRef.current += 1;
        const timer = setTimeout(() => retryNowRef.current(), retryDelayMs(attemptsRef.current));
        retryRef.current = { value, gen, base, timer };
      })
      .finally(() => {
        inFlightRef.current = null;
        pumpRef.current();
        releaseIfDone();
      });
    inFlightRef.current = p;
    return p;
  }, [markLost, releaseIfDone]);

  /** The retry timer fired: queue the retry (C6, E1) and send it. */
  const retryNow = useCallback(() => {
    const r = retryRef.current;
    retryRef.current = null;
    if (r && queuedRef.current === null) {
      const next = retryEntry(r);
      if (next) startEntry(next); else markLost({ code: 'page-closed' }, r.gen);
    }
    pumpRef.current();
    releaseIfDone();
  }, [retryEntry, startEntry, markLost, releaseIfDone]);
  useEffect(() => { retryNowRef.current = retryNow; }, [retryNow]);

  const pump = useCallback(() => {
    if (inFlightRef.current !== null || queuedRef.current === null) return;
    const entry = queuedRef.current;
    // E1 guards a RETRY from a hook that has unmounted (set by `retryEntry`), never the first send of an edit made
    // while the page was open: that one is the person's latest, and goes as it always has.
    const guarded = guardedNextRef.current;
    queuedRef.current = null;
    guardedNextRef.current = false;
    void run(entry, guarded);
  }, [run]);
  useEffect(() => { pumpRef.current = pump; }, [pump]);

  const enqueue = useCallback((entry: Entry<T>) => {
    // A newer value supersedes one waiting for a retry.
    if (retryRef.current) { clearTimeout(retryRef.current.timer); retryRef.current = null; attemptsRef.current = 0; }
    queuedRef.current = entry;
    guardedNextRef.current = false;
    pump();
  }, [pump]);

  const save = useCallback((value: T) => {
    const base = optionsRef.current.baseAtEdit?.() ?? null;
    pendingRef.current = { value, gen: currentGeneration(), base };
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const p = pendingRef.current;
      pendingRef.current = null;
      if (p) enqueue(p);
    }, DEBOUNCE_MS);
  }, [enqueue]);

  const flush = useCallback(async (): Promise<void> => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    if (pendingRef.current) {
      const p = pendingRef.current;
      pendingRef.current = null;
      enqueue(p);
    } else if (retryRef.current && queuedRef.current === null) {
      // A value waiting for its retry is sent now, once (C6: the current value; E1: guarded if unmounted).
      const r = retryRef.current;
      clearTimeout(r.timer);
      retryRef.current = null;
      const next = retryEntry(r);
      if (next) startEntry(next); else markLost({ code: 'page-closed' }, r.gen);
      pump();
    }
    // Await the save in flight, then whatever it hands on to, until nothing is queued or in flight.
    while (inFlightRef.current !== null) {
      await inFlightRef.current.catch(() => {});
    }
  }, [enqueue, pump, retryEntry, markLost, startEntry]);

  /** At a page close: send the waiting value now, beside a save in flight (G20's exception); the page cannot wait. */
  const closeFlush = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    const entry = pendingRef.current ?? queuedRef.current;
    pendingRef.current = null;
    queuedRef.current = null;
    if (entry) void run(entry, false);
  }, [run]);

  const cancel = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    pendingRef.current = null;
    queuedRef.current = null;
    if (retryRef.current) { clearTimeout(retryRef.current.timer); retryRef.current = null; }
    attemptsRef.current = 0;
    // A save in flight is forgotten too: at an ending it may never settle (an ended instance's write), and it belongs
    // to the session that made it (ACCOUNT-CONTRACT §8.1).
    inFlightRef.current = null;
    releaseIfDone();
  }, [releaseIfDone]);

  // v0.49.2: read-only. True while a value waits (debounce, queue, or retry): an edit has been made and no save of it is
  // running. `useProject`, `useSettings` and `useTeamPool` add their own in-flight count to it.
  const isPending = useCallback(
    () => pendingRef.current !== null || queuedRef.current !== null || retryRef.current !== null,
    [],
  );
  const hasLost = useCallback(() => lostRef.current, []);

  /**
   * C6: the hook has just applied the account's value over this document while something was unsent (v0.49.2 rule 5).
   * A value that FAILED and waits for its retry is then dropped and recorded lost for the next ending, rather than
   * written over the change it was just replaced by. A value still in the debounce or queued is a newer edit, not a
   * failed one, and is left alone (v0.49.2's residual, R-MSB-6).
   */
  const supersedeFailed = useCallback((): boolean => {
    const r = retryRef.current;
    if (!r) return false;
    clearTimeout(r.timer);
    retryRef.current = null;
    attemptsRef.current = 0;
    markLost({ code: 'superseded-by-account' }, r.gen);
    releaseIfDone();
    return true;
  }, [markLost, releaseIfDone]);

  useEffect(() => {
    mountedRef.current = true;
    const unregisterGlobal = register(cancel, flush, isUnsent, closeFlush);
    const unregisterKeyed = registryKey ? registerKeyed(registryKey, cancel) : () => {};
    unregisterRef.current = () => { unregisterGlobal(); unregisterKeyed(); };
    return () => {
      mountedRef.current = false;
      // Stay registered until the queue is empty (B13).
      releaseIfDone();
    };
  }, [cancel, flush, isUnsent, closeFlush, registryKey, releaseIfDone]);

  return { save, flush, cancel, isPending, isUnsent, hasLost, supersedeFailed };
}
