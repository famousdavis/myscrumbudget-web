// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useRef } from 'react';

/** §6.2: how often a first load that failed is tried again by itself. */
export const UNREACHABLE_RETRY_MS = 15_000;

/** The three states of a page's first load (the SPEC's §6.1–§6.2). */
export type LoadState = 'loading' | 'loaded' | 'unreachable';

/**
 * While `active`, calls `retry` every UNREACHABLE_RETRY_MS and when the browser comes back online, so the unreachable
 * body's "will keep trying" is true with no click (T15).
 */
export function useUnreachableRetry(active: boolean, retry: () => unknown): void {
  const retryRef = useRef(retry);
  useEffect(() => { retryRef.current = retry; }, [retry]);
  useEffect(() => {
    if (!active) return;
    const run = () => { void retryRef.current(); };
    const timer = setInterval(run, UNREACHABLE_RETRY_MS);
    window.addEventListener('online', run);
    return () => { clearInterval(timer); window.removeEventListener('online', run); };
  }, [active]);
}

/**
 * A failed read is the unreachable body's (§6.2) only when nothing has loaded and the failure is the network's: a
 * refusal (`permission-denied`, v0.31.0 I2's silent eviction) and unreadable stored data (v0.49.1) keep their own paths.
 */
export function isFirstLoadUnreachable(err: unknown, loaded: unknown): boolean {
  if (loaded !== null && loaded !== undefined) return false;
  const e = err as { code?: unknown; name?: unknown } | null;
  if (e?.code === 'permission-denied') return false;
  if (e?.name === 'StorageIntegrityError') return false;
  return true;
}
