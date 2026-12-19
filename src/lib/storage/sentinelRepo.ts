// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The sentinel repository (the SPEC's §4.6 step 2, §8 step 2): the write target while the switch gate is closed.
 *
 * Every call rejects with `WRITE_TARGET_CLOSED`. A save that escapes the gate (a blur's commit after `cancelAll()`) is
 * refused SILENTLY: `describeWriteError` answers '' for it, `addToastGlobal` shows nothing for '', and the queue treats
 * it as permanent, so the edit is recorded lost with the generation it was made in, which the ending has already
 * snapshotted (C5): it is never named twice and never reaches either store (B2).
 */
import type { Repository } from './repository';

export const WRITE_TARGET_CLOSED = 'spert/write-target-closed';

export function isWriteTargetClosed(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === WRITE_TARGET_CLOSED;
}

function refuse(): Promise<never> {
  return Promise.reject(Object.assign(new Error('The write target is closed.'), { code: WRITE_TARGET_CLOSED }));
}

export function createSentinelRepository(): Repository {
  return new Proxy({} as Repository, {
    get: (_t, prop) => (prop === 'then' ? undefined : () => refuse()),
  });
}
