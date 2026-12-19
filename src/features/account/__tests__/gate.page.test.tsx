// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The switch gate, wired (W3): the real session store, the real gate, the real `RepositoryProvider` and `AppShell`,
 * with a router that applies `replace` inside `startTransition`, as Next 16.4.6 does (SPEC §4.6, probe B).
 *
 * - **C1:** the gate opens only when `/` has committed AND the new store's first Projects load has settled, applied or
 *   failed. Never "Loading…" without end.
 * - **C2's Back:** while closed, a committed path other than `/` re-issues `replace('/')`, and no page mounts there.
 * - **C11's §5.1 rows (the stale writer):** a consumer that outlives the gate (as the invitation banner does) writes
 *   through every §5.1 writer while the gate is closed; nothing reaches either store.
 *
 * - **T13's C3 half (W5):** an interactive sign-in from a page on this browser runs §4.6 steps 0–3 for real
 *   (`beforeInPlaceSettle`): this browser's waiting save lands in `msb:settings` BEFORE the gate closes, and nothing of
 *   it reaches the account.
 * - **B14's late settle (W5):** a settle with no hint and no popup (Firebase restoring a session this page did not know
 *   of) takes the same steps: a project edit still in its debounce is in `msb:projects`.
 *
 * The gate is closed by the REAL `beforeInPlaceSettle` (W5; W3 used a stand-in that did steps 2 and 3 only). The
 * account is a fake repository whose first read the test holds.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRepository, RepositoryGate } from '@/components/RepositoryProvider';
import type { Repository } from '@/lib/storage/repository';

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
  useInvitationLanding: () => ({ state: 'idle', claimedNames: [], claimedElsewhereApps: [], failureMessage: null, dismiss: () => {} }),
}));
// The chip reads the auth adapter; the page's repository comes from the session and the gate, not from here.
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: null, loading: false, firebaseAvailable: false }) }));
vi.mock('@/hooks/useCloudSync', () => ({ useCloudSync: () => {} })); // the listener is held by useCloudSync.test.ts
vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: null, functions: null, app: null, isFirebaseAvailable: false }));

const account = vi.hoisted(() => ({
  reads: 0,
  writes: [] as string[],
  projectReads: [] as string[],
  release: null as null | ((ok: boolean) => void),
  repo: null as unknown,
}));
vi.mock('@/lib/storage/firestoreRepo', () => ({
  createFirestoreRepository: () => account.repo,
}));

import { Shell } from '@/components/__tests__/shellTestHarness';
import { MigrationProvider } from '@/components/MigrationGuard';
import { RepositoryProvider } from '@/components/RepositoryProvider';
import { AppShell } from '@/components/AppShell';
import {
  getSessionStore, getSwitchGate, installSessionHandlers, resetSessionRuntimeForTests,
} from '@/features/account/lib/sessionRuntime';
import { resetRepositoryProviderForTests } from '@/components/RepositoryProvider';
import { beforeInPlaceSettle } from '@/features/account/lib/endingSteps';
import { useSettings } from '@/features/settings/hooks/useSettings';
import { useProject } from '@/features/projects/hooks/useProject';
import { cancelAll } from '@/lib/storage/pendingSaveRegistry';
import { isWriteTargetClosed } from '@/lib/storage/sentinelRepo';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { TOS_KEY } from '@/features/account/lib/keys';

const ADA = { uid: 'ada', displayName: 'Ada', email: 'ada@example.com' };

function fakeAccount(): Repository {
  const write = (name: string) => () => { account.writes.push(name); return Promise.resolve(); };
  return new Proxy({} as Repository, {
    get: (_t, prop) => {
      if (prop === 'then') return undefined;
      if (prop === 'getProjects') {
        return () => {
          account.reads++;
          return new Promise((resolve, reject) => {
            account.release = (ok) => (ok ? resolve([]) : reject(Object.assign(new Error('offline'), { code: 'unavailable' })));
          });
        };
      }
      if (prop === 'getProject') return (id: string) => { account.projectReads.push(id); return Promise.resolve(null); };
      return write(String(prop));
    },
  });
}

/** The page: what it was given, and the path it mounted on. */
function Page() {
  const { repository, isCloud } = useRepository();
  return <p data-testid="page" data-cloud={String(isCloud)} data-account={String(repository === account.repo)}>page</p>;
}

const flush = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => {
  localStorage.clear();
  resetSessionRuntimeForTests();
  resetRepositoryProviderForTests();
  localStorage.setItem(TOS_KEY, TOS_VERSION); // the Terms check passes unread (§4.5)
  nav.path = '/settings';
  nav.listeners.clear();
  nav.replaces = [];
  account.reads = 0;
  account.writes = [];
  account.projectReads = [];
  account.release = null;
  account.repo = fakeAccount();
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  cancelAll(); // the module-singleton queue registry: nothing waits from an earlier test
  installSessionHandlers({ beforeInPlaceSettle }); // §4.6 steps 0–3, the real ones (W5)
});

async function mountSignedOut() {
  render(<Shell><Page /></Shell>);
  await screen.findByTestId('page');
}

async function signIn() {
  await act(async () => { await getSessionStore().report(ADA, { interactive: true }); });
  await flush();
}

describe('the switch gate in the page (C1, C2)', () => {
  it('closed: "Loading…" and no page; it opens on / once the account\'s first load is APPLIED', async () => {
    await mountSignedOut();
    await signIn();

    expect(screen.queryByTestId('page')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Loading…');
    expect(nav.path).toBe('/');
    expect(account.reads, 'the gate reads the NEW store, after the session changed').toBe(1);

    await act(async () => { account.release!(true); });
    await flush();

    const page = await screen.findByTestId('page');
    expect(page.dataset.account).toBe('true');
    expect(page.dataset.cloud).toBe('true');
  });

  it('C1: a first load that FAILS opens the gate too (the page then shows §6.2\'s body); never "Loading…" without end', async () => {
    await mountSignedOut();
    await signIn();
    expect(screen.queryByTestId('page')).toBeNull();

    await act(async () => { account.release!(false); });
    await flush();

    expect(await screen.findByTestId('page')).toBeTruthy();
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it('C2: Back to a project during the gate is sent back to /; no page mounts there and the project is never read', async () => {
    await mountSignedOut();
    await signIn();
    const before = nav.replaces.length;

    await act(async () => { nav.set('/projects/p0'); }); // Back
    await flush();

    expect(nav.replaces.slice(before)).toContain('/');
    expect(nav.path).toBe('/');
    expect(screen.queryByTestId('page')).toBeNull();
    expect(account.projectReads).toEqual([]);

    await act(async () => { account.release!(true); });
    await flush();
    expect(await screen.findByTestId('page')).toBeTruthy();
  });

  it('a settled first load does not open the gate until / has committed', async () => {
    await mountSignedOut();
    // A stand-in for step 2 alone (close, no replace), so the path stays on /settings: this pins the GATE's rule, not
    // the steps.
    installSessionHandlers({ beforeInPlaceSettle: async () => { getSwitchGate().close(); } });
    nav.replaces = [];
    await signIn();
    // The close itself reported /settings: C2 sent it home.
    expect(nav.replaces).toEqual(['/']);
    await act(async () => { account.release!(true); });
    await flush();
    expect(nav.path).toBe('/');
    expect(await screen.findByTestId('page')).toBeTruthy();
  });
});

describe('C11, §5.1 rows: a writer that outlives the gate reaches neither store', () => {
  type Writer = [string, (r: Repository) => Promise<unknown>];
  const writers: Writer[] = [
    ['saveSettings', (r) => r.saveSettings({ discountRateAnnual: 0.09 } as never)],
    ['saveTeamPool', (r) => r.saveTeamPool([{ id: 'x', name: 'Stale', role: 'Analyst' }] as never)],
    ['saveSettingsAndTeamPool', (r) => r.saveSettingsAndTeamPool({ discountRateAnnual: 0.09 } as never, [] as never)],
    ['writeProjectPrefs (prefs and order)', (r) => r.writeProjectPrefs([{ projectId: 'p1', color: 'blue' }] as never)],
    ['saveProject', (r) => r.saveProject({ id: 'stale', name: 'Stale' } as never)],
    ['createProject', (r) => r.createProject({ id: 'stale2', name: 'Stale' } as never)],
    ['deleteProject', (r) => r.deleteProject('p1')],
  ];

  it.each(writers)('%s, while the gate is closed, is refused and changes no store', async (_name, write) => {
    const held: { repo: Repository | null } = { repo: null };
    function Outliver() { // under a RepositoryGate, outside PageGate: it lives through the gate, as the banner does
      const { repository } = useRepository();
      useEffect(() => { held.repo = repository; }, [repository]);
      return null;
    }
    localStorage.setItem('msb:projects', JSON.stringify([{ id: 'p1', name: 'Mine' }]));
    const STORES = ['msb:projects', 'msb:settings', 'msb:teamPool'];
    const stores = () => STORES.map((k) => localStorage.getItem(k));
    render(
      <MigrationProvider>
        <RepositoryProvider>
          <RepositoryGate><Outliver /></RepositoryGate>
          <AppShell><Page /></AppShell>
        </RepositoryProvider>
      </MigrationProvider>,
    );
    await screen.findByTestId('page');
    const before = stores();
    await signIn(); // the gate is closed now, the account's first read is held

    await expect(write(held.repo!)).rejects.toSatisfy(isWriteTargetClosed);
    expect(stores(), "this browser's three stores").toEqual(before);
    expect(account.writes, 'the account').toEqual([]);
  });
});

describe('§4.6 steps 0–3 at a sign-in from a page on this browser (W5: T13\'s C3 half, B14\'s late settle)', () => {
  /** A Settings page on this browser: one edit, left in its 500 ms debounce. */
  function SettingsPage() {
    const { settings, updateSettings } = useSettings();
    if (!settings) return null;
    return (
      <button type="button" data-testid="edit" onClick={() => updateSettings((s) => ({ ...s, discountRateAnnual: 0.07 }))}>
        edit
      </button>
    );
  }
  const storedRate = () => (JSON.parse(localStorage.getItem('msb:settings') ?? 'null') as { discountRateAnnual?: number } | null)
    ?.discountRateAnnual;

  it('C3: the waiting settings save lands in msb:settings BEFORE the gate closes; the account gets none of it', async () => {
    render(<Shell><SettingsPage /></Shell>);
    fireEvent.click(await screen.findByTestId('edit'));
    expect(storedRate(), 'precondition: the edit is still in its debounce').not.toBe(0.07);
    const atClose: Array<number | undefined> = [];
    const off = getSwitchGate().subscribe(() => { if (getSwitchGate().getState().closed) atClose.push(storedRate()); });

    await signIn();
    off();

    expect(atClose, "msb:settings when the gate closed").toEqual([0.07]);
    expect(storedRate()).toBe(0.07);
    expect(account.writes, 'the account').toEqual([]);
    expect(nav.path).toBe('/');
  });

  it('B14, a late settle with no hint: a project edit in its debounce is in msb:projects', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([{ id: 'p1', name: 'Mine' }]));
    nav.path = '/projects/p1';
    function ProjectPage() {
      const { project, updateProject } = useProject('p1');
      if (!project) return null;
      return (
        <button type="button" data-testid="edit" onClick={() => updateProject((p) => ({ ...p, name: 'Edited' }))}>
          {project.name}
        </button>
      );
    }
    render(<Shell><ProjectPage /></Shell>);
    fireEvent.click(await screen.findByTestId('edit'));
    const name = () => (JSON.parse(localStorage.getItem('msb:projects') ?? '[]') as Array<{ name: string }>)[0]?.name;
    expect(name(), 'precondition: the edit is still in its debounce').toBe('Mine');
    expect(getSessionStore().getState().status, 'no hint: the page is signed out').toBe('signedOut');

    await act(async () => { await getSessionStore().report(ADA); }); // no popup: a late settle
    await flush();

    expect(name()).toBe('Edited');
    expect(account.writes, 'the account').toEqual([]);
    expect(nav.path).toBe('/');
    expect(getSwitchGate().getState().closed, 'gated until the account\'s first load').toBe(true);
  });

  it('B2 at a sign-in: a draft still focused is blurred into this browser before the page restarts', async () => {
    function DraftPage() { // commits on blur, as the Thresholds and Actual Cost boxes do
      const { settings, updateSettings } = useSettings();
      if (!settings) return null;
      return (
        <input
          data-testid="draft" defaultValue="0.03"
          onBlur={(e) => { const v = Number(e.currentTarget.value); updateSettings((s) => ({ ...s, discountRateAnnual: v })); }}
        />
      );
    }
    render(<Shell><DraftPage /></Shell>);
    const draft = await screen.findByTestId('draft');
    draft.focus();
    fireEvent.change(draft, { target: { value: '0.05' } });
    expect(storedRate(), 'precondition: not committed').not.toBe(0.05);

    await signIn();

    expect(storedRate()).toBe(0.05);
    expect(account.writes, 'the account').toEqual([]);
  });
});

