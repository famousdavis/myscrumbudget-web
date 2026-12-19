// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * J1 (Orch's ruling on item 2): the signed-in Export Attribution write is tracked like every other account write, so an
 * ending by choice waits for it (the 5 s bound) and, if it has not landed by then, names it with the lost line (settings
 * are unholdable, §9). The real `AuthProvider`, session store, endings, `AppShell` and `ExportAttribution`; Firebase auth,
 * the account and the router are fakes, as in `endings.page.test.tsx`. "Offline" is a write that never settles, which is
 * what Firestore's `setDoc` does while it cannot reach the server.
 *
 * Falsifier: the untracked write (`writeAccountAttribution(...)` without `trackSave`). Predicted: both cases fail.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const nav = vi.hoisted(() => ({
  path: '/settings',
  listeners: new Set<() => void>(),
  replaces: [] as string[],
  set(p: string) { nav.path = p; for (const l of nav.listeners) l(); },
}));
vi.mock('next/navigation', async () => {
  const React = await import('react');
  return {
    usePathname: () => React.useSyncExternalStore(
      (l: () => void) => { nav.listeners.add(l); return () => { nav.listeners.delete(l); }; },
      () => nav.path, () => nav.path,
    ),
    useRouter: () => ROUTER,
  };
});
const ROUTER = {
  push: () => {},
  replace: (href: string) => {
    nav.replaces.push(href);
    void import('react').then((React) => React.startTransition(() => nav.set(href)));
  },
};
vi.mock('next/link', () => ({
  default: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
}));
vi.mock('@/hooks/useInvitationLanding', () => ({
  INVITE_SESSION_KEY: 'msb:invite-session',
  useInvitationLanding: () => ({ state: 'idle', claimedNames: [], claimedElsewhereApps: [], failureMessage: null, dismiss: () => {} }),
}));
vi.mock('@/hooks/useCloudSync', () => ({ useCloudSync: () => {} })); // held by useCloudSync.test.ts

const h = vi.hoisted(() => ({
  listener: null as ((u: unknown) => void) | null,
  auth: { currentUser: null as unknown, authStateReady: async () => {} },
  atSignOut: [] as string[],
  replaceFirestore: vi.fn(),
  toasts: [] as string[],
  attrWrites: [] as string[],
  /** What the account's attribution write returns: by default it lands at once. */
  attrWrite: (() => Promise.resolve()) as () => Promise<void>,
}));
vi.mock('@/lib/firebase/config', () => ({
  app: {}, db: {}, functions: null, isFirebaseAvailable: true, auth: h.auth, replaceFirestore: h.replaceFirestore,
}));
vi.mock('@/lib/firebase/auth', () => ({
  subscribeToAuth: (cb: (u: unknown) => void) => {
    h.listener = cb; // no first report of nobody: Ada is restored with the hint
    return () => { h.listener = null; };
  },
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
}));
vi.mock('firebase/auth', () => ({
  // As the SDK does: the listener hears null before signOut() resolves.
  signOut: async () => { h.atSignOut.push('signOut'); h.auth.currentUser = null; h.listener?.(null); },
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, c: string, id: string) => ({ path: `${c}/${id}` }),
  getDoc: async () => ({ exists: () => false, data: () => undefined }),
  getDocFromServer: async () => {
    const { TOS_VERSION: current } = await import('@/lib/tos/tosConstants');
    return { exists: () => true, data: () => ({ tosVersion: current }) };
  },
  setDoc: async () => {},
  serverTimestamp: () => ({}),
  runTransaction: vi.fn(),
}));
vi.mock('@/lib/firebase/accountAttribution', () => ({
  fillAccountAttributionIfEmpty: vi.fn(),
  readAccountAttribution: async () => ({ name: 'Ada', id: 'A1' }),
  writeAccountAttribution: (_uid: string, v: { name: string }) => { h.attrWrites.push(v.name); return h.attrWrite(); },
}));
vi.mock('@/lib/firebase/profileWrites', () => ({
  writeSpertsuiteProfile: vi.fn().mockResolvedValue(undefined),
  writeMyscrumbudgetProfile: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({ claimPendingInvitationsAndNotify: vi.fn() }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (m: string) => { h.toasts.push(m); } }),
  addToastGlobal: (m: string) => { h.toasts.push(m); },
}));
vi.mock('@/lib/storage/firestoreRepo', () => ({
  createFirestoreRepository: () => new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'then') return undefined;
      if (prop === 'getProjects') return () => Promise.resolve([]);
      if (String(prop).startsWith('get')) return () => Promise.resolve(null);
      return () => Promise.resolve();
    },
  }),
}));

import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { Shell } from '@/components/__tests__/shellTestHarness';
import { resetRepositoryProviderForTests } from '@/components/RepositoryProvider';
import { getSessionStore, resetSessionRuntimeForTests } from '@/features/account/lib/sessionRuntime';
import { resetEndingStepsForTests } from '@/features/account/lib/endingSteps';
import { cancelAll } from '@/lib/storage/pendingSaveRegistry';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { TOS_KEY } from '@/features/account/lib/keys';
import { SIGN_OUT, KEEP_AND_SIGN_OUT, UNSENT_LOST_ADDENDUM, UNSENT_PROMPT } from '@/lib/spert-account';
import { ExportAttribution } from '@/features/settings/components/ExportAttribution';

const ADA = { uid: 'ada', displayName: 'ada', email: 'ada@example.com', providerData: [{ providerId: 'google.com' }] };

function SignOutButton() {
  const { signOut } = useAuth();
  return <button type="button" onClick={() => { void signOut(); }}>test sign out</button>;
}

const settle = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });

/** Ada restored with the hint, on Settings, the account's attribution loaded; then she types a new name (not blurred). */
async function adaTypesAName(name: string): Promise<HTMLInputElement> {
  localStorage.setItem(TOS_KEY, TOS_VERSION);
  localStorage.setItem('msb:acct:hint', '1');
  render(<AuthProvider><Shell><SignOutButton /><ExportAttribution /></Shell></AuthProvider>);
  await settle();
  await act(async () => { h.auth.currentUser = ADA; h.listener?.(ADA); });
  await settle();
  expect(getSessionStore().getState().status, 'precondition: Ada is settled').toBe('signedIn');
  const box = screen.getByLabelText('Name') as HTMLInputElement;
  expect(box.value, 'precondition: the account\'s attribution is loaded').toBe('Ada');
  expect(box.disabled).toBe(false);
  box.focus();
  fireEvent.change(box, { target: { value: name } });
  expect(h.attrWrites, 'precondition: nothing is written while typing').toEqual([]);
  return box;
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetSessionRuntimeForTests();
  resetRepositoryProviderForTests();
  resetEndingStepsForTests();
  cancelAll();
  nav.path = '/settings';
  nav.listeners.clear();
  nav.replaces = [];
  h.listener = null;
  h.auth.currentUser = null;
  h.atSignOut = [];
  h.replaceFirestore.mockClear();
  h.toasts = [];
  h.attrWrites = [];
  h.attrWrite = () => Promise.resolve();
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => { vi.useRealTimers(); });

describe('J1: the signed-in Export Attribution write is tracked by the endings', () => {
  it('offline, a typed attribution makes Sign out wait 5 s, then ask, with the lost line', async () => {
    await adaTypesAName('Ada Lovelace');
    h.attrWrite = () => new Promise<void>(() => {}); // offline: the write never settles
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(screen.getByText('test sign out'));
    await act(async () => { await vi.advanceTimersByTimeAsync(4900); });
    const writes = [...h.attrWrites];
    const askedEarly = screen.queryByText(UNSENT_PROMPT) !== null;
    const signedOutEarly = [...h.atSignOut];
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    const prompt = screen.queryByText(UNSENT_PROMPT);
    const lostLine = screen.queryByText(UNSENT_LOST_ADDENDUM);
    const keep = screen.queryByRole('button', { name: KEEP_AND_SIGN_OUT });
    vi.useRealTimers();
    expect(writes, 'the ending\'s blur committed the box').toEqual(['Ada Lovelace']);
    expect(askedEarly, 'not before 5 s').toBe(false);
    expect(signedOutEarly, 'nothing ends while it waits').toEqual([]);
    expect(prompt, 'after 5 s it asks').not.toBeNull();
    expect(lostLine, 'and names the attribution with the lost line').not.toBeNull();
    expect(keep, 'no Keep: nothing holdable is unsent (B10; the blind PR reviews\' P-05, M55)').toBeNull();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });

  it('a write that lands within the bound is waited for, and is not named', async () => {
    await adaTypesAName('Ada Lovelace');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    h.attrWrite = () => new Promise<void>((resolve) => { setTimeout(resolve, 2000); }); // lands at 2 s
    fireEvent.click(screen.getByText('test sign out'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1900); });
    const signedOutBeforeItLanded = [...h.atSignOut];
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    for (let i = 0; i < 12; i++) await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const prompt = screen.queryByText(UNSENT_PROMPT);
    const lostLine = screen.queryByText(UNSENT_LOST_ADDENDUM);
    vi.useRealTimers();
    expect(h.attrWrites).toEqual(['Ada Lovelace']);
    expect(signedOutBeforeItLanded, 'the ending waited for the write').toEqual([]);
    expect(h.atSignOut, 'then it signed out').toEqual(['signOut']);
    expect(prompt, 'nothing was left unsent, so nothing is asked').toBeNull();
    expect(lostLine, 'and nothing is named').toBeNull();
    expect(h.toasts).toEqual([]);
  });

  // J6 (Orch's L1): the route a person takes. Opening the Account dialog moves focus to its title, so the box is
  // committed by that blur BEFORE the ending starts (not by the ending's own blur, as in the first case). The write is
  // tracked either way; this pins that the dialog's Sign out waits for it and names it.
  it('through the chip and the Account dialog: the dialog commits the box, then Sign out waits 5 s and asks, with the lost line', async () => {
    await adaTypesAName('Ada Lovelace');
    h.attrWrite = () => new Promise<void>(() => {}); // offline: the write never settles
    const chip = document.querySelector<HTMLElement>('[data-sf="chip"]');
    expect(chip, 'precondition: the chip is rendered').not.toBeNull();
    await act(async () => { fireEvent.click(chip!); });
    await settle();
    const signOutButton = await screen.findByRole('button', { name: SIGN_OUT });
    const committedByTheDialog = [...h.attrWrites];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(signOutButton);
    await act(async () => { await vi.advanceTimersByTimeAsync(4900); });
    const askedEarly = screen.queryByText(UNSENT_PROMPT) !== null;
    const signedOutEarly = [...h.atSignOut];
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    const prompt = screen.queryByText(UNSENT_PROMPT);
    const lostLine = screen.queryByText(UNSENT_LOST_ADDENDUM);
    vi.useRealTimers();
    expect(committedByTheDialog, 'opening the dialog committed the box, before Sign out').toEqual(['Ada Lovelace']);
    expect(h.attrWrites, 'and the ending wrote it no second time').toEqual(['Ada Lovelace']);
    expect(askedEarly, 'not before 5 s').toBe(false);
    expect(signedOutEarly, 'nothing ends while it waits').toEqual([]);
    expect(prompt, 'after 5 s it asks').not.toBeNull();
    expect(lostLine, 'and names the attribution with the lost line').not.toBeNull();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });
});
