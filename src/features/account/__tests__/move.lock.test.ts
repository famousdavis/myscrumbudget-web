// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's account lock and bounded waits (v0.50.0 item 3, M1; the SPEC's §7.4; ACCOUNT-CONTRACT §7.1 K3).
 *
 * `navigator.locks` is a fake here (jsdom has none): what is pinned is that the move ASKS the browser for one exclusive
 * lock per account, and refuses with no lock at all (R-MSB-11, no fallback). The real exclusivity across tabs is the
 * browser's; the emulator's two-tab case is M2's. The session store is a fake with the two things `raceSession` reads.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const fake = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { status: 'signedIn', user: { uid: 'ada' } as { uid: string } | null, ending: null as string | null };
  return {
    state,
    listeners,
    set(next: Partial<typeof state>) { Object.assign(state, next); for (const l of listeners) l(); },
  };
});
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  getSessionStore: () => ({
    getState: () => fake.state,
    subscribe: (l: () => void) => { fake.listeners.add(l); return () => { fake.listeners.delete(l); }; },
  }),
  isCurrentSessionUid: (uid: string) => fake.state.status === 'signedIn' && fake.state.user?.uid === uid,
}));

import {
  LocksUnavailableError, MOVE_WAIT_MS, SessionEndedError, WaitTimeoutError, lockName, raceSession, withAccountLock,
} from '@/features/account/lib/locks';

/** A Web Locks fake: exclusive per name, FIFO, as the specification queues requests. */
function fakeLocks() {
  const tails = new Map<string, Promise<unknown>>();
  const requests: { name: string; mode: string }[] = [];
  return {
    requests,
    request(name: string, opts: { mode: string }, cb: () => Promise<unknown>) {
      requests.push({ name, mode: opts.mode });
      const prev = tails.get(name) ?? Promise.resolve();
      const run = prev.then(() => cb(), () => cb());
      tails.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

const realLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
function installLocks(value: unknown) {
  Object.defineProperty(navigator, 'locks', { value, configurable: true });
}

beforeEach(() => {
  fake.listeners.clear();
  fake.state.status = 'signedIn';
  fake.state.user = { uid: 'ada' };
  fake.state.ending = null;
});
afterEach(() => {
  vi.useRealTimers();
  if (realLocks) Object.defineProperty(navigator, 'locks', realLocks);
  else delete (navigator as unknown as Record<string, unknown>).locks;
});

describe('withAccountLock', () => {
  it('asks for ONE exclusive lock named for the account, and returns what the step returns', async () => {
    const locks = fakeLocks();
    installLocks(locks);
    expect(await withAccountLock('ada', async () => 'done')).toBe('done');
    expect(locks.requests).toEqual([{ name: lockName('ada'), mode: 'exclusive' }]);
    expect(lockName('ada')).toBe('msb:acct:lock:ada');
  });

  it('a second step for the same account waits for the first; another account does not', async () => {
    installLocks(fakeLocks());
    const log: string[] = [];
    let releaseFirst!: () => void;
    const first = withAccountLock('ada', () => new Promise<void>((r) => { log.push('ada-1 in'); releaseFirst = () => { log.push('ada-1 out'); r(); }; }));
    const second = withAccountLock('ada', async () => { log.push('ada-2 in'); });
    const other = withAccountLock('bea', async () => { log.push('bea in'); });
    await other;
    await Promise.resolve();
    expect(log, 'bea ran; ada-2 waits for ada-1').toEqual(['ada-1 in', 'bea in']);
    releaseFirst();
    await Promise.all([first, second]);
    expect(log).toEqual(['ada-1 in', 'bea in', 'ada-1 out', 'ada-2 in']);
  });

  it('R-MSB-11: with no Web Locks the move is refused and the step never runs (no fallback)', async () => {
    installLocks(undefined);
    const step = vi.fn(async () => 'ran');
    await expect(withAccountLock('ada', step)).rejects.toBeInstanceOf(LocksUnavailableError);
    expect(step).not.toHaveBeenCalled();
  });
});

describe('raceSession: every network wait races the session\'s end and 30 s', () => {
  it('passes the answer through while the session lasts', async () => {
    await expect(raceSession('ada', Promise.resolve(7))).resolves.toBe(7);
    expect(fake.listeners.size, 'it stops listening once settled').toBe(0);
  });

  it('passes a rejection through', async () => {
    const err = Object.assign(new Error('x'), { code: 'unavailable' });
    await expect(raceSession('ada', Promise.reject(err))).rejects.toBe(err);
  });

  it('ends when the person signs out, though the write never settles', async () => {
    const waiting = raceSession('ada', new Promise(() => {}));
    fake.set({ status: 'signedOut', user: null });
    await expect(waiting).rejects.toBeInstanceOf(SessionEndedError);
  });

  it('ends when an ending starts, before the status changes', async () => {
    const waiting = raceSession('ada', new Promise(() => {}));
    fake.set({ ending: 'choice' });
    await expect(waiting).rejects.toBeInstanceOf(SessionEndedError);
  });

  it('ends when another person settles', async () => {
    const waiting = raceSession('ada', new Promise(() => {}));
    fake.set({ user: { uid: 'bea' } });
    await expect(waiting).rejects.toBeInstanceOf(SessionEndedError);
  });

  it('is refused at once for a session that is not this page\'s', async () => {
    await expect(raceSession('bea', Promise.resolve(1))).rejects.toBeInstanceOf(SessionEndedError);
  });

  // Found at M5 (the offer's read at a settle): refused at once, the wait's OWN rejection was never observed, and vitest
  // reported it as an unhandled rejection. A run with such a rejection fails (vitest exits 1), which is this test's guard.
  it('a refusal at once still observes the wait\'s own rejection (no unhandled rejection)', async () => {
    const late = Promise.reject(Object.assign(new Error('late'), { code: 'unavailable' }));
    await expect(raceSession('bea', late)).rejects.toBeInstanceOf(SessionEndedError);
    await new Promise((r) => setTimeout(r, 0));
  });

  it('gives up after 30 s, and not before', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    expect(MOVE_WAIT_MS).toBe(30_000);
    let outcome: unknown = 'pending';
    raceSession('ada', new Promise(() => {})).then(() => { outcome = 'resolved'; }, (e: unknown) => { outcome = e; });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(outcome).toBe('pending');
    await vi.advanceTimersByTimeAsync(2);
    expect(outcome).toBeInstanceOf(WaitTimeoutError);
  });

  it('takes a shorter bound when given one (Close\'s and the settle\'s 10 s)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let outcome: unknown = 'pending';
    raceSession('ada', new Promise(() => {}), 10_000).catch((e: unknown) => { outcome = e; });
    await vi.advanceTimersByTimeAsync(10_001);
    expect(outcome).toBeInstanceOf(WaitTimeoutError);
  });
});
