// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * J4 (William: "Fold the import fix into v0.50.0"; GO-MOVE L3): the Projects page's JSON import, signed in, writes the
 * account through `applyImportMerge` (the pool, settings, projects, prefs). Those writes are now tracked as ONE save (the
 * whole Apply), so an ending by choice waits for it (the 5 s bound) and, if it has not landed, names it with the lost
 * line (an import is unholdable, §9). The real `AuthProvider`, session store, endings, shell, `useImportState` and
 * `applyImportMerge`; Firebase auth, the account and the router are fakes, as in J1's test. "Offline" is an account write
 * that never settles, which is what Firestore's `setDoc` does while it cannot reach the server; `applyImportMerge` awaits
 * each write in turn, so the Apply then never settles and its later writes are never sent.
 *
 * Falsifier: the untracked Apply (`applyImportMerge(preview, repository)` without `trackSave`). Predicted: both fail.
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
  /** Every account write the import's Apply makes, by method; and what each returns (by default it lands at once). */
  writes: [] as string[],
  accountWrite: (() => Promise.resolve()) as () => Promise<void>,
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
  writeAccountAttribution: vi.fn(),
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
      if (prop === 'getProjects' || prop === 'getProjectsWithOwners') {
        return () => Promise.resolve(prop === 'getProjects' ? [] : { projects: [], ownership: {} });
      }
      if (String(prop).startsWith('get')) return () => Promise.resolve(null);
      if (prop === 'readMoveRows') return () => Promise.resolve([]);
      if (prop === 'existsOnServer') return () => Promise.resolve('unknown');
      return () => { h.writes.push(String(prop)); return h.accountWrite(); };
    },
  }),
}));

import { useRef } from 'react';
import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { Shell } from '@/components/__tests__/shellTestHarness';
import { resetRepositoryProviderForTests } from '@/components/RepositoryProvider';
import { getSessionStore, resetSessionRuntimeForTests } from '@/features/account/lib/sessionRuntime';
import { resetEndingStepsForTests } from '@/features/account/lib/endingSteps';
import { cancelAll } from '@/lib/storage/pendingSaveRegistry';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { TOS_KEY } from '@/features/account/lib/keys';
import { UNSENT_LOST_ADDENDUM, UNSENT_PROMPT } from '@/lib/spert-account';
import { useImportState } from '@/features/projects/hooks/useImportState';

const ADA = { uid: 'ada', displayName: 'ada', email: 'ada@example.com', providerData: [{ providerId: 'google.com' }] };

const FILE_TEXT = JSON.stringify({
  version: '0.30.0',
  msbExportKind: 'dataset',
  settings: {
    discountRateAnnual: 0.05, laborRates: [{ role: 'Dev', hourlyRate: 100 }], holidays: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
  },
  teamPool: [{ id: 'pm-1', name: 'Wren Example', role: 'Dev' }],
  projects: [{
    id: 'p1', name: 'Lantern Example', startDate: '2026-01-01', endDate: '2026-12-31', activeReforecastId: 'rf1',
    reforecasts: [{
      id: 'rf1', name: 'Baseline', createdAt: '2026-01-01T00:00:00.000Z', startDate: '2026-01-01', endDate: '2026-12-31',
      reforecastDate: '2026-01-01', allocations: [], assignments: [], productivityWindows: [], actualCost: 0,
      baselineBudget: 100000,
    }],
  }],
});

function Importer() {
  const { signOut } = useAuth();
  const ref = useRef<HTMLInputElement>(null);
  const s = useImportState(ref);
  const pick = () => {
    const file = new File([FILE_TEXT], 'export.json', { type: 'application/json' });
    void s.handleFileChange({ target: { files: [file], value: '' } } as unknown as React.ChangeEvent<HTMLInputElement>);
  };
  return (
    <>
      <button type="button" onClick={pick}>test pick</button>
      <button type="button" onClick={() => { void s.runApply(); }}>test apply</button>
      <button type="button" onClick={() => { void signOut(); }}>test sign out</button>
      <span data-testid="phase">{s.phase.phase}</span>
    </>
  );
}

const settle = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });

/** Ada restored with the hint and settled; an import file read into its preview. */
async function adaPreviewsAnImport(): Promise<void> {
  localStorage.setItem(TOS_KEY, TOS_VERSION);
  localStorage.setItem('msb:acct:hint', '1');
  render(<AuthProvider><Shell><Importer /></Shell></AuthProvider>);
  await settle();
  await act(async () => { h.auth.currentUser = ADA; h.listener?.(ADA); });
  await settle();
  expect(getSessionStore().getState().status, 'precondition: Ada is settled').toBe('signedIn');
  fireEvent.click(screen.getByText('test pick'));
  await settle();
  expect(screen.getByTestId('phase').textContent, 'precondition: the preview').toBe('preview');
  expect(h.writes, 'precondition: nothing written before Apply').toEqual([]);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetSessionRuntimeForTests();
  resetRepositoryProviderForTests();
  resetEndingStepsForTests();
  cancelAll();
  nav.path = '/';
  nav.listeners.clear();
  nav.replaces = [];
  h.listener = null;
  h.auth.currentUser = null;
  h.atSignOut = [];
  h.replaceFirestore.mockClear();
  h.toasts = [];
  h.writes = [];
  h.accountWrite = () => Promise.resolve();
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => { vi.useRealTimers(); });

describe('J4: the signed-in import\'s Apply is tracked by the endings', () => {
  it('offline, an applied import makes Sign out wait 5 s, then ask, with the lost line', async () => {
    await adaPreviewsAnImport();
    h.accountWrite = () => new Promise<void>(() => {}); // offline: the write never settles
    fireEvent.click(screen.getByText('test apply'));
    await settle();
    expect(h.writes.length, 'precondition: the Apply reached the account').toBeGreaterThan(0);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.click(screen.getByText('test sign out'));
    await act(async () => { await vi.advanceTimersByTimeAsync(4900); });
    const askedEarly = screen.queryByText(UNSENT_PROMPT) !== null;
    const signedOutEarly = [...h.atSignOut];
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    const prompt = screen.queryByText(UNSENT_PROMPT);
    const lostLine = screen.queryByText(UNSENT_LOST_ADDENDUM);
    vi.useRealTimers();
    expect(signedOutEarly, 'nothing ends while it waits').toEqual([]);
    expect(askedEarly, 'not before 5 s').toBe(false);
    expect(prompt, 'after 5 s it asks').not.toBeNull();
    expect(lostLine, 'and names the import with the lost line').not.toBeNull();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });

  it('an import that lands within the bound is waited for, and is not named', async () => {
    await adaPreviewsAnImport();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let first = true;
    // The Apply's first write lands at 2 s; the rest at once.
    h.accountWrite = () => (first ? (first = false, new Promise<void>((r) => { setTimeout(r, 2000); })) : Promise.resolve());
    fireEvent.click(screen.getByText('test apply'));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    fireEvent.click(screen.getByText('test sign out'));
    await act(async () => { await vi.advanceTimersByTimeAsync(1900); });
    const signedOutBeforeItLanded = [...h.atSignOut];
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    for (let i = 0; i < 12; i++) await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    const prompt = screen.queryByText(UNSENT_PROMPT);
    const lostLine = screen.queryByText(UNSENT_LOST_ADDENDUM);
    vi.useRealTimers();
    expect(h.writes.length, 'precondition: the Apply reached the account').toBeGreaterThan(0);
    expect(signedOutBeforeItLanded, 'the ending waited for the import').toEqual([]);
    expect(h.atSignOut, 'then it signed out').toEqual(['signOut']);
    expect(prompt, 'nothing was left unsent, so nothing is asked').toBeNull();
    expect(lostLine, 'and nothing is named').toBeNull();
  });
});
