// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The boot and the first report, wired (handover gap 1): the boot runs at the evaluation of the providers' modules,
 * before any render, and auth's first report decides what it set aside, once.
 *
 * Each test imports `AuthProvider` afresh (`vi.resetModules`), so the module-level boot runs against the storage the
 * test seeded, as it does at a real page load.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { TOS_STORAGE_KEY, TOS_VERSION } from '@/lib/tos/tosConstants';

const h = vi.hoisted(() => ({
  listener: null as ((user: unknown) => void) | null,
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  fill: vi.fn(),
  ending: vi.fn(),
}));

vi.mock('@/lib/firebase/config', () => ({ db: { name: 'db' }, isFirebaseAvailable: true }));
vi.mock('@/lib/firebase/auth', () => ({
  subscribeToAuth: (cb: (u: unknown) => void) => { h.listener = cb; return () => {}; },
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, c: string, id: string) => ({ path: `${c}/${id}` }),
  getDoc: h.getDoc,
  getDocFromServer: h.getDoc, // v0.50.0 (§4.5): the Terms check reads from the server
  setDoc: h.setDoc,
  serverTimestamp: () => ({}),
  runTransaction: vi.fn(),
}));
vi.mock('@/lib/firebase/accountAttribution', () => ({ fillAccountAttributionIfEmpty: h.fill }));
// v0.50.0 (W4): the endings are `endings.ts`'s; observed here by which ran, for whom, then the store's completion.
vi.mock('@/features/account/lib/endings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/account/lib/endings')>();
  return {
    ...actual,
    endWithoutChoice: async (d: { store: { completeEnding(): void } }, kind: string, u: { uid: string }) => {
      h.ending(kind, u.uid);
      d.store.completeEnding();
    },
  };
});
vi.mock('@/lib/firebase/profileWrites', () => ({
  writeSpertsuiteProfile: vi.fn().mockResolvedValue(undefined),
  writeMyscrumbudgetProfile: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({ claimPendingInvitationsAndNotify: vi.fn() }));

const ATTR = { name: 'Ada Example', id: 'A-1' };
const USER = { uid: 'uid-ada', providerData: [{ providerId: 'google.com' }] } as unknown as User;

async function mount() {
  const mod = await import('@/components/AuthProvider');
  render(<mod.AuthProvider><div /></mod.AuthProvider>);
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.listener = null;
  h.getDoc.mockReset();
  h.setDoc.mockReset().mockResolvedValue(undefined);
  h.fill.mockReset().mockResolvedValue(true);
  h.ending.mockReset();
});

describe('the boot at module evaluation', () => {
  it('runs when the provider module is evaluated, before any render', async () => {
    localStorage.setItem('msb:exportAttribution', JSON.stringify(ATTR));
    await import('@/components/AuthProvider');
    expect(localStorage.getItem('msb:acct:boot'), 'the boot ran at import').toBe('1');
    expect(localStorage.getItem('msb:acct:fromSession'), 'the attribution is set aside').not.toBeNull();
  });
});

describe("auth's first report decides the set-aside record", () => {
  it('no user: the attribution comes back as this browser\'s own', async () => {
    localStorage.setItem('msb:exportAttribution', JSON.stringify(ATTR));
    await mount();
    await act(async () => { h.listener?.(null); });
    expect(JSON.parse(localStorage.getItem('msb:acct:attribution') ?? 'null')).toEqual(ATTR);
    expect(localStorage.getItem('msb:acct:fromSession')).toBeNull();
    expect(h.fill).not.toHaveBeenCalled();
  });

  it('a restored cloud session with the hint fills the account by mask (C4), not this browser', async () => {
    localStorage.setItem('msb:exportAttribution', JSON.stringify(ATTR));
    localStorage.setItem('msb:storageMode', 'cloud');
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
    await mount();
    await act(async () => { h.listener?.(USER); });
    expect(h.fill).toHaveBeenCalledTimes(1);
    expect(h.fill).toHaveBeenCalledWith('uid-ada', ATTR);
    expect(localStorage.getItem('msb:acct:attribution')).toBeNull();
    expect(localStorage.getItem('msb:acct:fromSession')).toBeNull();
  });

  it('decides once: a later report changes nothing', async () => {
    localStorage.setItem('msb:exportAttribution', JSON.stringify(ATTR));
    await mount();
    await act(async () => { h.listener?.(null); });
    localStorage.removeItem('msb:acct:attribution');
    await act(async () => { h.listener?.(null); });
    expect(localStorage.getItem('msb:acct:attribution')).toBeNull();
  });

  it('a Terms ending decides with no fill: the attribution goes neither to the account nor to this browser', async () => {
    localStorage.setItem('msb:exportAttribution', JSON.stringify(ATTR));
    localStorage.setItem('msb:storageMode', 'cloud');
    h.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ tosVersion: 'old' }) });
    await mount();
    await act(async () => { h.listener?.(USER); });
    await act(async () => { await Promise.resolve(); });
    expect(h.ending).toHaveBeenCalledWith('terms', USER.uid);
    expect(h.fill).not.toHaveBeenCalled();
    expect(localStorage.getItem('msb:acct:attribution')).toBeNull();
    expect(localStorage.getItem('msb:acct:fromSession')).toBeNull();
  });
});
