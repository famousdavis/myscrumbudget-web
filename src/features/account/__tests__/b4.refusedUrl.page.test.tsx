// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * B4, the refused-URL branch (the SPEC's §4.6; contract §6.2), wired (W5): a restore with the hint keeps the URL. If the
 * URL names a project the account refuses (`permission-denied`) and this browser's store or this person's hold holds
 * that id, the page goes to Projects with no notice and no toast. The real session store, `RepositoryProvider`,
 * `AppShell` and `useProject`; the account is a fake repository that refuses the project.
 *
 * The control is the same refusal of an id neither store holds: the account's refusal then reads as before
 * ("Failed to load project…", "Project not found.", no move).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { Repository } from '@/lib/storage/repository';

const nav = vi.hoisted(() => ({
  path: '/projects/p0',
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
  useInvitationLanding: () => ({ state: 'idle', claimedNames: [], claimedElsewhereApps: [], failureMessage: null, dismiss: () => {} }),
}));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: null, loading: false, firebaseAvailable: true }) }));
vi.mock('@/hooks/useCloudSync', () => ({ useCloudSync: () => {} })); // the listener is held by useCloudSync.test.ts
// Configured, so a stored hint makes the first state `restoring` (§4.2).
vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: null, functions: null, app: null, isFirebaseAvailable: true }));

const toasts = vi.hoisted(() => [] as string[]);
vi.mock('@/components/Toast', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/Toast')>()),
  addToastGlobal: (message: string) => { toasts.push(message); },
}));

const account = vi.hoisted(() => ({ repo: null as unknown, projectReads: [] as string[] }));
vi.mock('@/lib/storage/firestoreRepo', () => ({ createFirestoreRepository: () => account.repo }));

import { Shell } from '@/components/__tests__/shellTestHarness';
import { getSessionStore, resetSessionRuntimeForTests } from '@/features/account/lib/sessionRuntime';
import { resetRepositoryProviderForTests } from '@/components/RepositoryProvider';
import { useProject } from '@/features/projects/hooks/useProject';
import { writeHolds } from '@/features/account/lib/holds';
import { refusedUrlGoesHome } from '@/features/account/lib/refusedUrl';
import { ACCT, TOS_KEY } from '@/features/account/lib/keys';
import { TOS_VERSION } from '@/lib/tos/tosConstants';

const ADA = { uid: 'ada', displayName: 'Ada', email: 'ada@example.com' };
const refused = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });

function fakeAccount(): Repository {
  return new Proxy({} as Repository, {
    get: (_t, prop) => {
      if (prop === 'then') return undefined;
      if (prop === 'getProject') return (id: string) => { account.projectReads.push(id); return Promise.reject(refused()); };
      if (prop === 'getProjects') return () => Promise.resolve([]);
      return () => Promise.resolve();
    },
  });
}

function ProjectPage() {
  const { project, loading } = useProject('p0');
  if (loading) return <p data-testid="loading">skeleton</p>;
  return project ? <p>{project.name}</p> : <p>Project not found.</p>;
}

const flush = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => {
  localStorage.clear();
  resetSessionRuntimeForTests();
  resetRepositoryProviderForTests();
  localStorage.setItem(TOS_KEY, TOS_VERSION); // the Terms check passes unread (§4.5)
  localStorage.setItem(ACCT.hint, '1'); // a restore with the hint
  nav.path = '/projects/p0';
  nav.listeners.clear();
  nav.replaces = [];
  toasts.length = 0;
  account.projectReads = [];
  account.repo = fakeAccount();
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

/** A restore with the hint, kept on /projects/p0: the account refuses p0. */
async function restoreOnP0(): Promise<void> {
  render(<Shell><ProjectPage /></Shell>);
  expect(getSessionStore().getState().status, 'precondition: restoring').toBe('restoring');
  await act(async () => { await getSessionStore().report(ADA); }); // no popup: the restore
  await flush();
  expect(account.projectReads, 'the account was asked for p0, and refused it').toEqual(['p0']);
}

describe('B4: a restore kept on a URL the account refuses', () => {
  it('p0 is in this browser\'s store: to Projects, with no toast and no "Project not found."', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([{ id: 'p0', name: 'Kept in this browser' }]));
    const before = localStorage.getItem('msb:projects');
    await restoreOnP0();

    expect(nav.replaces).toEqual(['/']);
    expect(nav.path).toBe('/');
    expect(toasts, 'no toast').toEqual([]);
    expect(screen.queryByText('Project not found.')).toBeNull();
    expect(localStorage.getItem('msb:projects'), "this browser's store is untouched (I4)").toBe(before);
  });

  it('p0 is in this person\'s hold: to Projects, with no toast', async () => {
    writeHolds(localStorage, 'ada', [{ sourceId: 'p0', name: 'Held', shared: false, project: { id: 'p0', name: 'Held' } as never }]);
    await restoreOnP0();

    expect(nav.replaces).toEqual(['/']);
    expect(toasts).toEqual([]);
    expect(screen.queryByText('Project not found.')).toBeNull();
  });

  it('control: an id neither store holds reads as before (the toast, "Project not found.", no move)', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([{ id: 'other', name: 'Another' }]));
    writeHolds(localStorage, 'bob', [{ sourceId: 'p0', name: 'Bob\'s', shared: false, project: { id: 'p0', name: 'x' } as never }]);
    await restoreOnP0();

    expect(nav.replaces).toEqual([]);
    expect(toasts).toHaveLength(1);
    expect(await screen.findByText('Project not found.')).toBeTruthy();
  });
});

describe('refusedUrlGoesHome (pure)', () => {
  const s = () => window.localStorage;
  beforeEach(() => { localStorage.setItem('msb:projects', JSON.stringify([{ id: 'p0', name: 'Mine' }])); });

  it('only a refusal goes home: an offline read does not', () => {
    expect(refusedUrlGoesHome(refused(), true, 'p0', 'ada', s())).toBe(true);
    expect(refusedUrlGoesHome(Object.assign(new Error('x'), { code: 'unavailable' }), true, 'p0', 'ada', s())).toBe(false);
  });
  it('only a FIRST load: access lost after the project loaded is not this branch', () => {
    expect(refusedUrlGoesHome(refused(), false, 'p0', 'ada', s())).toBe(false);
  });
  it('only signed in', () => {
    expect(refusedUrlGoesHome(refused(), true, 'p0', null, s())).toBe(false);
  });
  it('an unreadable msb:projects is not "holds it"', () => {
    localStorage.setItem('msb:projects', '{not json');
    expect(refusedUrlGoesHome(refused(), true, 'p0', 'ada', s())).toBe(false);
  });
});
