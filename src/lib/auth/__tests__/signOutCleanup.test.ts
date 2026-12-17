// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  firebaseSignOut: vi.fn(async () => undefined),
  mockAuth: { currentUser: null as { uid: string } | null },
  cancelAll: vi.fn(),
  flushAllAndWait: vi.fn<() => Promise<void>>(),
  setStorageMode: vi.fn(),
  getStorageMode: vi.fn<() => 'local' | 'cloud'>(() => 'local'),
}));

vi.mock('firebase/auth', () => ({ signOut: mocks.firebaseSignOut }));
vi.mock('@/lib/firebase/config', () => ({ auth: mocks.mockAuth }));
vi.mock('@/lib/storage/pendingSaveRegistry', () => ({
  cancelAll: mocks.cancelAll,
  flushAllAndWait: mocks.flushAllAndWait,
}));
vi.mock('@/lib/storage/storageMode', () => ({
  setStorageMode: mocks.setStorageMode,
  getStorageMode: mocks.getStorageMode,
}));

import { performSignOutCleanup } from '../signOutCleanup';
import { TOS_VERSION } from '@/lib/tos/tosConstants';

const ALWAYS_CLEAR = ['msb:exportAttribution', 'msb:ratesReviewed', 'msb:hasUploadedToCloud', 'spert_tos_accepted_version'];
const ACCOUNT_FINGERPRINT = ['msb:changeLog', 'msb:originRef'];
const OWN_WORK = ['msb:projects', 'msb:settings', 'msb:teamPool'];
const PRESERVE_KEYS = [
  ...OWN_WORK,
  'msb-workspace-id', 'msb:suppressLocalStorageWarning',
  'msb:theme', 'msb:version', 'spert_firstRun_seen',
];
const ALL_SEEDED = [...ALWAYS_CLEAR, ...ACCOUNT_FINGERPRINT, ...PRESERVE_KEYS];

function seedAll() {
  localStorage.clear();
  for (const k of ALL_SEEDED) localStorage.setItem(k, `__value_${k}`);
}

describe('performSignOutCleanup', () => {
  let reloadMock: ReturnType<typeof vi.fn>;
  let originalLocation: Location;

  beforeEach(() => {
    mocks.firebaseSignOut.mockReset().mockResolvedValue(undefined);
    mocks.cancelAll.mockReset();
    mocks.setStorageMode.mockReset();
    mocks.getStorageMode.mockReset().mockReturnValue('local');
    mocks.flushAllAndWait.mockReset().mockResolvedValue(undefined);
    mocks.mockAuth.currentUser = { uid: 'u1' };

    seedAll();

    originalLocation = window.location;
    reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload: reloadMock },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  // sessionStorage clear is unconditional — not mode-gated — so tested at
  // top level rather than inside a cloud-mode or local-mode describe block.
  // Three tests cover both modes explicitly so a future regression that
  // mistakenly mode-gates the sessionStorage clear inside the cloud-only
  // branch would be caught.
  it('clears sessionStorage invite key on sign-out (default mode)', async () => {
    sessionStorage.setItem('msb:invite-session', 'tok');
    await performSignOutCleanup();
    expect(sessionStorage.getItem('msb:invite-session')).toBeNull();
  });

  it('clears sessionStorage invite key in local mode', async () => {
    mocks.getStorageMode.mockReturnValue('local');
    sessionStorage.setItem('msb:invite-session', 'tok-local');
    await performSignOutCleanup();
    expect(sessionStorage.getItem('msb:invite-session')).toBeNull();
  });

  it('clears sessionStorage invite key in cloud mode (S1 — unconditional regardless of mode)', async () => {
    mocks.getStorageMode.mockReturnValue('cloud');
    sessionStorage.setItem('msb:invite-session', 'tok-cloud');
    await performSignOutCleanup();
    expect(sessionStorage.getItem('msb:invite-session')).toBeNull();
  });

  it('clears the ToS acceptance flag on sign-out so the next user is re-prompted (B-10)', async () => {
    // Shared-computer fix: before v0.44.3 this flag was preserved at sign-out, so
    // the sign-in gate let the next person through on the prior user's acceptance.
    // The ALWAYS_CLEAR assertions above cover both modes; this is the named guard.
    mocks.getStorageMode.mockReturnValue('local');
    localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
    await performSignOutCleanup();
    expect(localStorage.getItem('spert_tos_accepted_version')).toBeNull();
  });

  describe('cloud mode', () => {
    beforeEach(() => { mocks.getStorageMode.mockReturnValue('cloud'); });

    // ⚠️ FLIPPED at v0.49.3. This asserted that a cloud-mode sign-out removed the
    // projects, settings and team pool as well.
    it('[v0.49.3] clears the change log and the origin, and none of this browser’s own work', async () => {
      await performSignOutCleanup();
      for (const k of [...ALWAYS_CLEAR, ...ACCOUNT_FINGERPRINT]) expect(localStorage.getItem(k), `${k} should be cleared`).toBeNull();
      for (const k of PRESERVE_KEYS) expect(localStorage.getItem(k), `${k} preserved`).toBe(`__value_${k}`);
    });

    it.each<[string, () => void, string?]>([
      ['a session that has already ended', () => { mocks.mockAuth.currentUser = null; }, 'u1'],
      ['a save that never lands', () => { mocks.flushAllAndWait.mockReturnValue(new Promise(() => {})); }],
    ])('[v0.49.3] the same by every path: %s', async (_path, arrange, endedUid) => {
      vi.useFakeTimers();
      try {
        arrange();
        const done = performSignOutCleanup(endedUid);
        await vi.advanceTimersByTimeAsync(6000);
        await done;
        for (const k of ACCOUNT_FINGERPRINT) expect(localStorage.getItem(k)).toBeNull();
        for (const k of OWN_WORK) expect(localStorage.getItem(k)).toBe(`__value_${k}`);
        expect(reloadMock).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('local mode', () => {
    beforeEach(() => { mocks.getStorageMode.mockReturnValue('local'); });

    it('clears ALWAYS_CLEAR keys but preserves user data and fingerprint keys', async () => {
      await performSignOutCleanup();
      for (const k of ALWAYS_CLEAR) expect(localStorage.getItem(k), `${k} should be cleared`).toBeNull();
      for (const k of [...ACCOUNT_FINGERPRINT, ...PRESERVE_KEYS]) {
        expect(localStorage.getItem(k), `${k} must NOT be cleared in local mode`).toBe(`__value_${k}`);
      }
    });

    // The origin names the account after a switch from Cloud to Local.
    it.each<[string, string | undefined]>([
      ['the button: the session is still live', undefined],
      ['a session that ended by itself: only the caller knows whose it was', 'u1'],
    ])('[v0.49.3] clears the change log and the origin when the origin is the uid signing out — %s', async (_path, endedUid) => {
      localStorage.setItem('msb:originRef', 'u1');
      if (endedUid) mocks.mockAuth.currentUser = null;
      await performSignOutCleanup(endedUid);
      for (const k of ACCOUNT_FINGERPRINT) expect(localStorage.getItem(k)).toBeNull();
      for (const k of OWN_WORK) expect(localStorage.getItem(k)).toBe(`__value_${k}`);
    });

    it('[v0.49.3] and keeps both when the origin is someone else’s', async () => {
      localStorage.setItem('msb:originRef', 'u2');
      await performSignOutCleanup();
      expect(localStorage.getItem('msb:originRef')).toBe('u2');
      expect(localStorage.getItem('msb:changeLog')).toBe('__value_msb:changeLog');
    });
  });

  it('reads mode BEFORE setStorageMode (gate fires on pre-reset value)', async () => {
    const order: string[] = [];
    mocks.getStorageMode.mockImplementation(() => { order.push('getStorageMode'); return 'cloud'; });
    mocks.setStorageMode.mockImplementation(() => { order.push('setStorageMode'); });
    await performSignOutCleanup();
    expect(order.indexOf('getStorageMode')).toBeLessThan(order.indexOf('setStorageMode'));
  });

  it('calls cancelAll before firebaseSignOut', async () => {
    const order: string[] = [];
    mocks.cancelAll.mockImplementation(() => { order.push('cancelAll'); });
    mocks.firebaseSignOut.mockImplementation(async () => { order.push('firebaseSignOut'); });
    await performSignOutCleanup();
    expect(order.indexOf('cancelAll')).toBeLessThan(order.indexOf('firebaseSignOut'));
  });

  // The click on Sign out is what commits a box that saves when it loses the
  // focus; cancelAll() used to drop that save (v0.49.3).
  describe('the edit the click itself saves (K10)', () => {
    async function orderOfSignOut(): Promise<string[]> {
      const order: string[] = [];
      mocks.flushAllAndWait.mockImplementation(async () => {
        order.push('save starts');
        await Promise.resolve();
        order.push('save lands');
      });
      mocks.cancelAll.mockImplementation(() => { order.push('cancelAll'); });
      mocks.firebaseSignOut.mockImplementation(async () => { order.push('signOut'); });
      await performSignOutCleanup();
      return order;
    }

    it.each(['local', 'cloud'] as const)('%s mode: it lands before anything is cancelled', async (mode) => {
      mocks.getStorageMode.mockReturnValue(mode);
      expect(await orderOfSignOut()).toEqual(['save starts', 'save lands', 'cancelAll', 'signOut']);
    });

    it('local mode: it is saved even when the session has already ended', async () => {
      mocks.mockAuth.currentUser = null;
      expect((await orderOfSignOut())[0]).toBe('save starts');
    });

    it('cloud mode with no live session: nothing is sent, and the cancel does not wait', () => {
      mocks.getStorageMode.mockReturnValue('cloud');
      mocks.mockAuth.currentUser = null;
      void performSignOutCleanup('u1');
      expect(mocks.cancelAll, 'in the same tick').toHaveBeenCalledTimes(1);
      expect(mocks.flushAllAndWait).not.toHaveBeenCalled();
    });

    it('waits at most five seconds for a save that does not land', async () => {
      vi.useFakeTimers();
      try {
        mocks.getStorageMode.mockReturnValue('cloud');
        mocks.flushAllAndWait.mockReturnValue(new Promise(() => {}));
        const done = performSignOutCleanup();
        await vi.advanceTimersByTimeAsync(4900);
        expect(mocks.firebaseSignOut).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(200);
        await done;
        expect(mocks.cancelAll).toHaveBeenCalledTimes(1);
        expect(reloadMock).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("resets storage mode to 'local'", async () => {
    await performSignOutCleanup();
    expect(mocks.setStorageMode).toHaveBeenCalledWith('local');
  });

  it('reloads the page exactly once', async () => {
    await performSignOutCleanup();
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('still reloads when firebaseSignOut rejects (try/finally guard)', async () => {
    mocks.firebaseSignOut.mockRejectedValueOnce(new Error('network failure'));
    await expect(performSignOutCleanup()).rejects.toThrow('network failure');
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });

  it('clears always-clear keys and resets the mode even when firebaseSignOut rejects', async () => {
    mocks.getStorageMode.mockReturnValue('cloud');
    mocks.firebaseSignOut.mockRejectedValueOnce(new Error('revoked'));
    await expect(performSignOutCleanup()).rejects.toThrow();
    for (const k of ALWAYS_CLEAR) expect(localStorage.getItem(k)).toBeNull();
    // v0.37.0: resetting the mode IS the repository reset — RepositoryProvider
    // re-derives from it. There is no longer a global to swap.
    expect(mocks.setStorageMode).toHaveBeenCalledWith('local');
  });

  it('second call is a no-op while first is in flight (cleanupInFlight guard)', async () => {
    const first = performSignOutCleanup();
    const second = performSignOutCleanup();
    await Promise.all([first, second]);
    expect(mocks.cancelAll).toHaveBeenCalledTimes(1);
    expect(reloadMock).toHaveBeenCalledTimes(1);
  });
});
