// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Terms check AuthProvider runs when an auth state resolves.
 *
 * A first sign-in comes through the Terms dialog (v0.50.0; TosConsentModal before), which stores the current
 * edition in this browser before the popup opens, so the provider writes the
 * acceptance record. A session restored without that local acceptance must
 * not be stamped with the current edition: the provider trusts the record only
 * if it already names the current edition, and otherwise signs the user out so
 * the next sign-in shows the modal (as GanttApp and SPERT CFD do).
 *
 * Firestore is an in-memory fake keyed by document path; the profile writes,
 * the invitation claim and the sign-out cleanup are spies.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { TOS_STORAGE_KEY, TOS_VERSION, PRIVACY_VERSION, APP_ID } from '@/lib/tos/tosConstants';

type DocData = Record<string, unknown>;

const h = vi.hoisted(() => {
  const store = new Map<string, Record<string, unknown>>();
  return {
    store,
    SERVER_TIMESTAMP: Object.freeze({ sentinel: 'serverTimestamp' }),
    listener: null as ((user: unknown) => void) | null,
    getDoc: vi.fn(),
    setDoc: vi.fn(),
    ending: vi.fn(),
    writeSpertsuiteProfile: vi.fn(),
    writeMyscrumbudgetProfile: vi.fn(),
    claimPendingInvitationsAndNotify: vi.fn(),
  };
});

vi.mock('@/lib/firebase/config', () => ({
  db: { name: 'db' },
  isFirebaseAvailable: true,
}));

vi.mock('@/lib/firebase/auth', () => ({
  subscribeToAuth: (callback: (user: unknown) => void) => {
    h.listener = callback;
    return () => {};
  },
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, collection: string, id: string) => ({ path: `${collection}/${id}` }),
  getDoc: h.getDoc,
  // v0.50.0 (the SPEC's §4.5): the Terms check reads the record FROM THE SERVER; this fake has no cache, so both reads
  // answer from the same store.
  getDocFromServer: h.getDoc,
  setDoc: h.setDoc,
  serverTimestamp: () => h.SERVER_TIMESTAMP,
}));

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
  writeSpertsuiteProfile: h.writeSpertsuiteProfile,
  writeMyscrumbudgetProfile: h.writeMyscrumbudgetProfile,
}));

vi.mock('@/lib/firebase/claimPendingInvitations', () => ({
  claimPendingInvitationsAndNotify: h.claimPendingInvitationsAndNotify,
}));

import { AuthProvider, useAuth } from '../AuthProvider';
import { resetSessionRuntimeForTests } from '@/features/account/lib/sessionRuntime';

const UID = 'uid-ada';
const ACCEPTANCE_PATH = `users/${UID}`;
const USER = {
  uid: UID,
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  providerData: [{ providerId: 'google.com' }],
} as unknown as User;

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

/**
 * Mount the provider and resolve the auth state to `user`. `interactive`: the report follows this page's own sign-in
 * popup (v0.50.0, the SPEC's §4.5: only then, or for a pending one, is the acceptance record written).
 */
async function resolveAuth(user: User | null, interactive = false) {
  const { result } = renderHook(() => useAuth(), { wrapper });
  if (interactive) await act(async () => { await result.current.signInWithGoogle(); });
  await act(async () => {
    h.listener?.(user);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return result;
}

function acceptanceWrites() {
  return h.setDoc.mock.calls.filter(([ref]) => ref.path === ACCEPTANCE_PATH);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSessionRuntimeForTests();
  localStorage.clear();
  h.store.clear();
  h.listener = null;
  h.getDoc.mockImplementation(async (ref: { path: string }) => {
    const data = h.store.get(ref.path);
    return { exists: () => data !== undefined, data: () => (data === undefined ? undefined : { ...data }) };
  });
  h.setDoc.mockImplementation(async (ref: { path: string }, data: DocData, options?: { merge?: boolean }) => {
    h.store.set(ref.path, options?.merge ? { ...h.store.get(ref.path), ...data } : { ...data });
  });
  h.ending.mockReset();
  h.writeSpertsuiteProfile.mockResolvedValue(undefined);
  h.writeMyscrumbudgetProfile.mockResolvedValue(undefined);
});

// W5: a sign-in's settle now awaits §4.6's in-place steps (a blur task, a flush). A test that answers the Terms read
// last ("does not sign the user back in…") leaves that settle running; drained here, or its generation bump lands in
// the next test and abandons that test's settle.
afterEach(async () => {
  await act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
});

describe('AuthProvider — a session restored without the current acceptance in this browser', () => {
  it('signs out, writing nothing, when the record names the October 5, 2026 editions', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, '10-05-2026');
    h.store.set(ACCEPTANCE_PATH, { tosVersion: '10-05-2026' });
    const result = await resolveAuth(USER);

    expect(h.ending).toHaveBeenCalledTimes(1);
    expect(h.ending).toHaveBeenCalledWith('terms', UID);
    expect(acceptanceWrites()).toHaveLength(0);
    expect(h.store.get(ACCEPTANCE_PATH)).toEqual({ tosVersion: '10-05-2026' });
    expect(h.writeSpertsuiteProfile).not.toHaveBeenCalled();
    expect(h.writeMyscrumbudgetProfile).not.toHaveBeenCalled();
    expect(h.claimPendingInvitationsAndNotify).not.toHaveBeenCalled();
    expect(result.current.user).toBeNull();
  });

  it('signs out, writing nothing, when there is no acceptance record', async () => {
    const result = await resolveAuth(USER);

    expect(h.ending).toHaveBeenCalledTimes(1);
    expect(h.ending).toHaveBeenCalledWith('terms', UID);
    expect(acceptanceWrites()).toHaveLength(0);
    expect(h.store.has(ACCEPTANCE_PATH)).toBe(false);
    expect(result.current.user).toBeNull();
  });

  it('stays signed in, writing nothing, when the record names the current edition', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, '10-05-2026');
    h.store.set(ACCEPTANCE_PATH, { tosVersion: TOS_VERSION });
    const result = await resolveAuth(USER);

    expect(h.ending).not.toHaveBeenCalled();
    expect(acceptanceWrites()).toHaveLength(0);
    expect(localStorage.getItem(TOS_STORAGE_KEY)).toBe(TOS_VERSION);
    expect(h.writeSpertsuiteProfile).toHaveBeenCalledWith(USER);
    expect(result.current.user).toBe(USER);
    expect(result.current.loading).toBe(false);
  });

  it('stays signed in when the record cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.getDoc.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }));
    const result = await resolveAuth(USER);

    expect(h.ending).not.toHaveBeenCalled();
    expect(result.current.user).toBe(USER);
  });

  it('lets the user through without recording an acceptance when only the check’s read fails', async () => {
    // The check's read fails, so the user is let through; a later read then
    // finds the October 5 record. Nobody saw the new Terms, so nothing may be
    // stamped with the current edition, here or in this browser.
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(TOS_STORAGE_KEY, '10-05-2026');
    h.store.set(ACCEPTANCE_PATH, { tosVersion: '10-05-2026' });
    h.getDoc.mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'unavailable' }));
    const result = await resolveAuth(USER);

    expect(result.current.user).toBe(USER);
    expect(h.ending).not.toHaveBeenCalled();
    expect(acceptanceWrites()).toHaveLength(0);
    expect(h.store.get(ACCEPTANCE_PATH)).toEqual({ tosVersion: '10-05-2026' });
    expect(localStorage.getItem(TOS_STORAGE_KEY)).toBe('10-05-2026');
  });

  it('[v0.49.3] a session that ends by itself is cleaned up as the person whose it was', async () => {
    // `auth.currentUser` is already null by then, so the cleanup cannot ask.
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
    await resolveAuth(USER);
    await act(async () => { h.listener?.(null); });
    expect(h.ending).toHaveBeenCalledTimes(1);
    expect(h.ending).toHaveBeenCalledWith('elsewhere', UID);
  });

  it('does not sign the user back in when the check finishes after they signed out', async () => {
    let answer: (value: unknown) => void = () => {};
    h.getDoc.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const result = await resolveAuth(USER);
    await act(async () => {
      h.listener?.(null);
    });
    await act(async () => {
      answer({ exists: () => true, data: () => ({ tosVersion: TOS_VERSION }) });
    });

    expect(result.current.user).toBeNull();
  });
});

// The editions are named literally, so these fail if the constant is left behind when a new edition is published.
describe('AuthProvider — a restored session at the December 31, 2026 editions', () => {
  it('a person whose record names the October 26, 2026 editions is asked again, and nothing is written', async () => {
    const record = { tosVersion: '10-26-2026', privacyPolicyVersion: '10-26-2026', acceptedAt: 'october', authProvider: 'google.com', appId: APP_ID };
    localStorage.setItem(TOS_STORAGE_KEY, '10-26-2026');
    h.store.set(ACCEPTANCE_PATH, { ...record });
    const result = await resolveAuth(USER);

    expect(h.ending).toHaveBeenCalledTimes(1);
    expect(h.ending).toHaveBeenCalledWith('terms', UID);
    expect(result.current.user).toBeNull();
    expect(acceptanceWrites()).toHaveLength(0);
    expect(h.store.get(ACCEPTANCE_PATH)).toEqual(record);
  });

  it('a person who accepted the December 31, 2026 editions in another app is not asked, and that record is not overwritten', async () => {
    const record = { tosVersion: '12-31-2026', privacyPolicyVersion: '12-31-2026', acceptedAt: 'december', authProvider: 'microsoft.com', appId: 'spertscheduler' };
    localStorage.setItem(TOS_STORAGE_KEY, '10-26-2026');
    h.store.set(ACCEPTANCE_PATH, { ...record });
    const result = await resolveAuth(USER);

    expect(h.ending).not.toHaveBeenCalled();
    expect(result.current.user).toBe(USER);
    expect(localStorage.getItem(TOS_STORAGE_KEY)).toBe('12-31-2026');
    expect(acceptanceWrites()).toHaveLength(0);
    expect(h.store.get(ACCEPTANCE_PATH)).toEqual(record);
  });
});

describe('AuthProvider — the current acceptance is in this browser', () => {
  it('records the acceptance of a first sign-in made through the consent modal', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION); // accepting the Terms dialog stores it before the popup (useSignInWithTosGate, v0.50.0)
    const result = await resolveAuth(USER, true);

    await waitFor(() => expect(acceptanceWrites()).toHaveLength(1));
    expect(acceptanceWrites()[0][1]).toStrictEqual({
      acceptedAt: h.SERVER_TIMESTAMP,
      tosVersion: TOS_VERSION,
      privacyPolicyVersion: PRIVACY_VERSION,
      appId: APP_ID,
      authProvider: 'google.com',
    });
    expect(h.ending).not.toHaveBeenCalled();
    expect(result.current.user).toBe(USER);
  });

  it('updates a record that names the October 5, 2026 editions after the user accepts the new ones', async () => {
    localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
    h.store.set(ACCEPTANCE_PATH, { tosVersion: '10-05-2026', appId: APP_ID });
    await resolveAuth(USER, true);

    await waitFor(() => expect(acceptanceWrites()).toHaveLength(1));
    expect(h.store.get(ACCEPTANCE_PATH)).toMatchObject({ tosVersion: TOS_VERSION, appId: APP_ID });
    expect(h.ending).not.toHaveBeenCalled();
  });
});

describe('AuthProvider — signed out', () => {
  it('resolves to no user without reading or writing the record', async () => {
    const result = await resolveAuth(null);

    expect(result.current.user).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(h.getDoc).not.toHaveBeenCalled();
    expect(h.setDoc).not.toHaveBeenCalled();
  });
});
