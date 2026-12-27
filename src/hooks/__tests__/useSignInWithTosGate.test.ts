// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The sign-in Terms gate: it shows the consent modal instead of signing in
 * whenever the acceptance stored in this browser is not the current edition's
 * TOS_VERSION. The editions are named literally, so these fail if the constant
 * is left behind when a new edition is published.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSignInWithTosGate } from '../useSignInWithTosGate';
import { TOS_STORAGE_KEY, TOS_VERSION } from '@/lib/tos/tosConstants';
import { SETUP_FAILED, signInErrorMessage } from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';

const mocks = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
  setupFailed: null as null | (() => void),
}));

vi.mock('@/features/account/lib/sessionRuntime', () => ({
  onSetupFailed: (l: () => void) => { mocks.setupFailed = l; return () => { mocks.setupFailed = null; }; },
}));
vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => ({
    signInWithGoogle: mocks.signInWithGoogle,
    signInWithMicrosoft: mocks.signInWithMicrosoft,
  }),
}));

async function signInWithGoogle() {
  const { result } = renderHook(() => useSignInWithTosGate());
  await act(async () => {
    result.current.handleSignIn('google');
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.signInWithGoogle.mockResolvedValue(undefined);
  mocks.signInWithMicrosoft.mockResolvedValue(undefined);
});

describe('useSignInWithTosGate — the December 31, 2026 editions', () => {
  it('asks a user who accepted the October 26, 2026 editions to accept again', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, '10-26-2026');
    const result = await signInWithGoogle();

    expect(result.current.showTosModal).toBe(true);
    expect(mocks.signInWithGoogle).not.toHaveBeenCalled();
  });

  it('does not ask a user who accepted the December 31, 2026 editions', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, '12-31-2026');
    const result = await signInWithGoogle();

    expect(result.current.showTosModal).toBe(false);
    expect(mocks.signInWithGoogle).toHaveBeenCalledTimes(1);
  });
});

const failWith = (code: string) => Object.assign(new Error(code), { code });

describe('the one sign-in (ACCOUNT-CONTRACT §6, v0.50.0)', () => {
  it('accepting the Terms stores the current version, then opens the popup', async () => {
    const { result } = renderHook(() => useSignInWithTosGate());
    await act(async () => { result.current.handleSignIn('microsoft'); });
    expect(result.current.showTosModal).toBe(true);
    // Read inside the popup, asserted outside it: an expect thrown in the mock is a failed popup, which the hook catches.
    let atPopup: string | null = 'not opened';
    mocks.signInWithMicrosoft.mockImplementation(async () => { atPopup = localStorage.getItem(TOS_STORAGE_KEY); });
    await act(async () => { result.current.handleTosAccepted(); });
    expect(mocks.signInWithMicrosoft).toHaveBeenCalledTimes(1);
    expect(atPopup, 'stored before the popup').toBe(TOS_VERSION);
    expect(result.current.showTosModal).toBe(false);
  });

  it('Cancel opens no popup and stores nothing', async () => {
    const { result } = renderHook(() => useSignInWithTosGate());
    await act(async () => { result.current.handleSignIn('google'); });
    await act(async () => { result.current.handleTosCancel(); });
    expect(mocks.signInWithGoogle).not.toHaveBeenCalled();
    expect(localStorage.getItem(TOS_STORAGE_KEY)).toBeNull();
    expect(result.current.signInError).toBeNull();
  });

  it.each([
    ['google', 'auth/popup-closed-by-user'],
    ['microsoft', 'auth/popup-closed-by-user'],
    ['google', 'auth/popup-blocked'],
    ['microsoft', 'auth/network-request-failed'],
    ['google', 'something/else'],
  ] as const)('D22 and §6.3: a %s popup failing with %s removes the stored acceptance and shows the module\'s words', async (provider, code) => {
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
    (provider === 'google' ? mocks.signInWithGoogle : mocks.signInWithMicrosoft).mockRejectedValue(failWith(code));
    const { result } = renderHook(() => useSignInWithTosGate());
    await act(async () => { result.current.handleSignIn(provider); });
    expect(localStorage.getItem(TOS_STORAGE_KEY), 'D22').toBeNull();
    expect(result.current.signInError).toEqual(signInErrorMessage(code, provider, APP_WORDS));
    expect(result.current.signingIn).toBeNull();
  });

  it('while the popup is open the provider is named, a second press does nothing, and the next attempt clears the error', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
    mocks.signInWithGoogle.mockRejectedValueOnce(failWith('auth/popup-blocked'));
    const { result } = renderHook(() => useSignInWithTosGate());
    await act(async () => { result.current.handleSignIn('google'); });
    expect(result.current.signInError).not.toBeNull();
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
    let finish = () => {};
    mocks.signInWithGoogle.mockImplementationOnce(() => new Promise<void>((r) => { finish = r; }));
    await act(async () => { result.current.handleSignIn('google'); });
    expect(result.current.signingIn).toBe('google');
    expect(result.current.signInError, 'cleared by the next attempt').toBeNull();
    await act(async () => { result.current.handleSignIn('microsoft'); });
    expect(mocks.signInWithMicrosoft).not.toHaveBeenCalled();
    await act(async () => { finish(); });
    expect(result.current.signingIn).toBeNull();
    expect(localStorage.getItem(TOS_STORAGE_KEY), 'kept after a popup that succeeded').toBe(TOS_VERSION);
  });

  it('a failed acceptance-record write after the sign-in shows spert/setup-failed\'s words', async () => {
    const { result } = renderHook(() => useSignInWithTosGate());
    await act(async () => { mocks.setupFailed?.(); });
    expect(result.current.signInError).toEqual(signInErrorMessage(SETUP_FAILED, 'google', APP_WORDS));
  });
});
