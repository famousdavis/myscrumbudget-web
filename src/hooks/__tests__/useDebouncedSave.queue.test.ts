// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The save queue (v0.50.0, the SPEC's §5.3): B13's cases (i)–(v), C5, C6, C7 and E1 at the hook's level. Each test names
 * the rule it holds; the falsifiers are run by mutation (the build's falsify/ evidence).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDebouncedSave, retryDelayMs, RETRY_LIMIT } from '../useDebouncedSave';
import {
  anyUnsent, boundedFlush, lostSaves, takeLostAtEnding, cancelAll, flushAll,
} from '@/lib/storage/pendingSaveRegistry';
import { advanceGeneration, currentGeneration } from '@/features/account/lib/generation';

interface Deferred { promise: Promise<void>; resolve: () => void; reject: (e: unknown) => void }
function deferred(): Deferred {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const offline = () => Object.assign(new Error('offline'), { code: 'unavailable' });
const refused = () => Object.assign(new Error('no'), { code: 'permission-denied' });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  takeLostAtEnding();
});
afterEach(() => {
  act(() => cancelAll());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function settle() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
}

describe('B13 (i): one save in flight per hook, a one-deep queue', () => {
  it('a newer value waits for the save in flight and replaces what waits', async () => {
    const calls: string[] = [];
    const gates: Deferred[] = [];
    const saveFn = vi.fn((v: string) => { calls.push(v); const d = deferred(); gates.push(d); return d.promise; });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('a'); vi.advanceTimersByTime(500); });
    expect(calls).toEqual(['a']);
    act(() => { result.current.save('b'); vi.advanceTimersByTime(500); });
    act(() => { result.current.save('c'); vi.advanceTimersByTime(500); });
    expect(calls, 'nothing starts while a is in flight').toEqual(['a']);
    gates[0]!.resolve();
    await settle();
    expect(calls, 'c replaced b in the queue').toEqual(['a', 'c']);
    gates[1]!.resolve();
    await settle();
  });
});

describe('B13 (ii) and C6: a failed save is retried with the page\'s current value', () => {
  it('the retry sends current(), not the snapshot that failed', async () => {
    let current = 'v1';
    const calls: string[] = [];
    let fail = true;
    const saveFn = vi.fn(async (v: string) => { calls.push(v); if (fail) throw offline(); });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn, undefined, { current: () => current }));
    act(() => { result.current.save('v1'); vi.advanceTimersByTime(500); });
    await settle();
    current = 'v2';
    fail = false;
    act(() => { vi.advanceTimersByTime(retryDelayMs(1)); });
    await settle();
    expect(calls).toEqual(['v1', 'v2']);
    expect(result.current.isUnsent()).toBe(false);
  });

  it('a newer edit waits behind the failed one, and supersedes it', async () => {
    const calls: string[] = [];
    const saveFn = vi.fn(async (v: string) => { calls.push(v); if (v === 'old') throw offline(); });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('old'); vi.advanceTimersByTime(500); });
    await settle();
    act(() => { result.current.save('new'); vi.advanceTimersByTime(500); });
    await settle();
    act(() => { vi.advanceTimersByTime(60_000); });
    await settle();
    expect(calls).toEqual(['old', 'new']);
  });
});

describe('B13 (iii) and C5: a permanent refusal stops and is recorded with its edit\'s generation', () => {
  it('permission-denied is not retried; isUnsent clears; one lost entry of this generation', async () => {
    const saveFn = vi.fn(async () => { throw refused(); });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn, 'p1'));
    act(() => { result.current.save('x'); vi.advanceTimersByTime(500); });
    await settle();
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(result.current.isUnsent()).toBe(false);
    expect(lostSaves()).toEqual([expect.objectContaining({ key: 'p1', code: 'permission-denied', generation: currentGeneration() })]);
  });

  it('the sixth failed retry is recorded lost', async () => {
    const saveFn = vi.fn(async () => { throw offline(); });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('x'); vi.advanceTimersByTime(500); });
    await settle();
    for (let i = 1; i <= RETRY_LIMIT; i++) {
      act(() => { vi.advanceTimersByTime(retryDelayMs(i)); });
      await settle();
    }
    expect(saveFn).toHaveBeenCalledTimes(RETRY_LIMIT + 1);
    expect(lostSaves()).toHaveLength(1);
    expect(result.current.isUnsent()).toBe(false);
  });

  it('C5: a refusal arriving after the generation ended is never named', async () => {
    const gate = deferred();
    const saveFn = vi.fn(() => gate.promise);
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('ada-edit'); vi.advanceTimersByTime(500); });
    const atEnding = takeLostAtEnding(); // Ada's ending; Bob's generation starts
    expect(atEnding).toEqual([]);
    gate.reject(refused());
    await settle();
    expect(lostSaves(), 'Ada\'s late refusal is not on Bob\'s list').toEqual([]);
    advanceGeneration();
  });
});

describe('B13 (iv): flush waits for the save in flight, then the queue', () => {
  it('resolves only after both saves are answered', async () => {
    const gates: Deferred[] = [];
    const saveFn = vi.fn(() => { const d = deferred(); gates.push(d); return d.promise; });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('a'); vi.advanceTimersByTime(500); });
    act(() => { result.current.save('b'); });
    let done = false;
    void result.current.flush().then(() => { done = true; });
    await settle();
    expect(done).toBe(false);
    gates[0]!.resolve();
    await settle();
    expect(saveFn).toHaveBeenCalledTimes(2);
    expect(done).toBe(false);
    gates[1]!.resolve();
    await settle();
    expect(done).toBe(true);
  });
});

describe('B13 (v): a hook stays registered until its queue is empty', () => {
  it('after unmount, anyUnsent stays true while its save is in flight, then clears', async () => {
    const gate = deferred();
    const saveFn = vi.fn(() => gate.promise);
    const { result, unmount } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('a'); vi.advanceTimersByTime(500); });
    unmount();
    expect(anyUnsent()).toBe(true);
    gate.resolve();
    await settle();
    expect(anyUnsent()).toBe(false);
  });
});

describe('B13 (v), registration: a hook that was left can still be flushed', () => {
  it('after unmount, flushAll() sends a value still in the debounce, behind the save in flight', async () => {
    const gate = deferred();
    const calls: string[] = [];
    const saveFn = vi.fn((v: string) => { calls.push(v); return v === 'a' ? gate.promise : Promise.resolve(); });
    const { result, unmount } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('a'); vi.advanceTimersByTime(500); });
    act(() => { result.current.save('b'); });
    unmount();
    void flushAll();
    gate.resolve();
    await settle();
    expect(calls, 'b went at the flush, with no debounce tick').toEqual(['a', 'b']);
  });
});

describe('C6: the account\'s value applied over a failed save drops it', () => {
  it('supersedeFailed drops the retry and records superseded-by-account', async () => {
    const saveFn = vi.fn(async () => { throw offline(); });
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn, 'p1'));
    act(() => { result.current.save('mine'); vi.advanceTimersByTime(500); });
    await settle();
    let dropped = false;
    act(() => { dropped = result.current.supersedeFailed(); });
    expect(dropped).toBe(true);
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(saveFn).toHaveBeenCalledTimes(1);
    expect(lostSaves()).toEqual([expect.objectContaining({ code: 'superseded-by-account' })]);
  });
});

describe('an ending forgets a write that never settles', () => {
  it('cancelAll clears an in-flight write of the ended session from anyUnsent', async () => {
    const saveFn = vi.fn(() => new Promise<void>(() => {}));
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('a'); vi.advanceTimersByTime(500); });
    expect(anyUnsent()).toBe(true);
    act(() => cancelAll());
    expect(anyUnsent()).toBe(false);
    expect(result.current.isUnsent()).toBe(false);
  });
});

describe('C7: a bounded flush', () => {
  it('a save that never settles times out at 5 s', async () => {
    const saveFn = vi.fn(() => new Promise<void>(() => {}));
    const { result } = renderHook(() => useDebouncedSave<string>(saveFn));
    act(() => { result.current.save('a'); });
    let outcome: string | null = null;
    void boundedFlush(result.current.flush).then((o) => { outcome = o; });
    await settle();
    act(() => { vi.advanceTimersByTime(4999); });
    await settle();
    expect(outcome).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    await settle();
    expect(outcome).toBe('timed-out');
  });
});

describe('E1: a retry from a page that was left never writes over a newer change', () => {
  function setup(guardedResult: 'written' | 'changed' | null) {
    const plain = vi.fn<(v: string) => Promise<void>>(async () => { throw offline(); });
    const guarded = vi.fn<(v: string, b: string | null) => Promise<'written' | 'changed'>>(async () => guardedResult ?? 'written');
    const options = {
      current: () => 'left-copy',
      baseAtEdit: () => 'base-at-edit',
      ...(guardedResult === null ? {} : { guardedSave: guarded }),
    };
    const hook = renderHook(() => useDebouncedSave<string>(plain, 'p1', options));
    return { plain, guarded, ...hook };
  }

  it('the retry after unmount goes through the guarded write, with the base captured at the edit', async () => {
    const { plain, guarded, result, unmount } = setup('written');
    act(() => { result.current.save('edit'); vi.advanceTimersByTime(500); });
    await settle();
    unmount();
    act(() => { vi.advanceTimersByTime(retryDelayMs(1)); });
    await settle();
    expect(plain).toHaveBeenCalledTimes(1);
    expect(guarded).toHaveBeenCalledWith('left-copy', 'base-at-edit');
    expect(lostSaves()).toEqual([]);
    expect(anyUnsent()).toBe(false);
  });

  it('changed: nothing is written and the edit is recorded lost', async () => {
    const { plain, guarded, result, unmount } = setup('changed');
    act(() => { result.current.save('edit'); vi.advanceTimersByTime(500); });
    await settle();
    unmount();
    act(() => { vi.advanceTimersByTime(retryDelayMs(1)); });
    await settle();
    expect(plain).toHaveBeenCalledTimes(1);
    expect(guarded).toHaveBeenCalledTimes(1);
    expect(lostSaves()).toEqual([expect.objectContaining({ key: 'p1', code: 'superseded-by-account' })]);
  });

  it('no guarded write: the retry writes nothing and is recorded lost', async () => {
    const { plain, result, unmount } = setup(null);
    act(() => { result.current.save('edit'); vi.advanceTimersByTime(500); });
    await settle();
    unmount();
    act(() => { vi.advanceTimersByTime(retryDelayMs(1)); });
    await settle();
    expect(plain).toHaveBeenCalledTimes(1);
    expect(lostSaves()).toEqual([expect.objectContaining({ code: 'page-closed' })]);
  });

  it('control: while mounted, the retry is the plain save', async () => {
    const { plain, guarded, result } = setup('written');
    act(() => { result.current.save('edit'); vi.advanceTimersByTime(500); });
    await settle();
    act(() => { vi.advanceTimersByTime(retryDelayMs(1)); });
    await settle();
    expect(plain).toHaveBeenCalledTimes(2);
    expect(guarded).not.toHaveBeenCalled();
  });

  it('the first send of an edit made before unmount is the plain save (the latest edit, not a retry)', async () => {
    const plain = vi.fn(async () => {});
    const guarded = vi.fn(async () => 'written' as const);
    const { result, unmount } = renderHook(() => useDebouncedSave<string>(plain, 'p1', { guardedSave: guarded }));
    act(() => { result.current.save('typed'); });
    unmount();
    act(() => { vi.advanceTimersByTime(500); });
    await settle();
    expect(plain).toHaveBeenCalledWith('typed');
    expect(guarded).not.toHaveBeenCalled();
  });
});
