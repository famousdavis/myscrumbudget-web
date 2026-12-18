// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Signing out and uploading must not destroy work (v0.49.3).
 *
 * Each case is what a person does, from one page load to the next, and asks
 * where their work is afterwards. REAL: AuthProvider, RepositoryProvider, the
 * Cloud Storage window, the pages, sign-out cleanup, both repositories and the
 * cost engine; the app's frame too in the cases about an open page (`openApp`).
 * FAKED: the auth SDK, the Firestore SDK (an in-memory store that refuses what
 * the rules refuse: `src/test/fakeFirestore.ts`), the invitation claim, toasts,
 * the router and the page reload. ⚠️ A fake reload does not stop the page, so
 * what is done after one shows what a page still open would have saved.
 *
 * The letters are the release's own: A to H lost work in v0.49.2; the K, M and Z
 * cases are what a first draft of the fix broke or missed.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, configure, waitFor } from '@testing-library/react';
import type { PoolMember, Project, Settings } from '@/types/domain';
import type { Repository } from '@/lib/storage/repository';
import { createFakeFirestore } from '@/test/fakeFirestore';
import { TOS_VERSION } from '@/lib/tos/tosConstants';

type SessionUser = { uid: string; displayName: string; email: string; providerData: { providerId: string }[] };

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  auth: { currentUser: null as null | { uid: string } },
  listener: null as null | ((user: unknown) => void),
  session: null as unknown,
  toasts: [] as string[],
  reloads: 0,
}));
h.fire = createFakeFirestore();
const account = h.fire;

vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore: create } = await import('@/test/fakeFirestore');
  h.fire ??= create();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({
  app: {}, db: {}, auth: h.auth, functions: null, isFirebaseAvailable: true,
  replaceFirestore: () => ({}), // v0.50.0 (W4): an ending's step; without it the ending stops there in this file only
}));
vi.mock('@/lib/firebase/auth', () => ({
  subscribeToAuth: (callback: (user: unknown) => void) => {
    h.listener = callback;
    queueMicrotask(() => {
      h.auth.currentUser = h.session as { uid: string } | null;
      callback(h.session);
    });
    return () => { h.listener = null; };
  },
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
}));
// As the SDK does: the listener hears null before signOut() resolves.
vi.mock('firebase/auth', () => ({
  signOut: async () => { h.auth.currentUser = null; h.session = null; h.listener?.(null); },
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({ claimPendingInvitationsAndNotify: vi.fn() }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (message: string) => { h.toasts.push(message); } }),
  addToastGlobal: (message: string) => { h.toasts.push(message); },
}));

vi.mock('next/navigation', () => {
  const router = { push: () => {}, replace: () => {} };
  return { useRouter: () => router, usePathname: () => '/' };
});
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

// Each case loads the whole app, and these wait for events, so a busy machine
// may only make them slow. The first test alone can take 5 s there.
vi.setConfig({ testTimeout: 30000 });
configure({ asyncUtilTimeout: 10000 });

const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/**
 * No surrounding `act()`: React then renders while an upload is still running,
 * as it does in a browser, which is what several of these cases are about.
 */
async function live(steps: () => void | Promise<void>, settle = 40): Promise<void> {
  const env = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean };
  const was = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    await steps();
    await sleep(settle);
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = was;
  }
}

const person = (uid: string): SessionUser => ({
  uid, displayName: uid, email: `${uid}@example.com`, providerData: [{ providerId: 'google.com' }],
});
const ADA = person('ada');

let repository: Repository;
let isCloud = false;

/** One page load: a fresh module graph, and whatever the browser still holds. */
async function open(user: SessionUser | null, view: 'window' | 'settings' = 'window'): Promise<void> {
  cleanup();
  vi.resetModules();
  h.session = user;
  account.state.uid = user?.uid ?? null;
  if (user) localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
  const { AuthProvider } = await import('@/components/AuthProvider');
  const { RepositoryProvider, RepositoryGate, useRepository } = await import('@/components/RepositoryProvider');
  const { CloudStorageModal } = await import('@/components/CloudStorageModal');
  const { default: SettingsPage } = await import('@/app/settings/page');
  function Grab() {
    const value = useRepository();
    repository = value.repository;
    isCloud = value.isCloud;
    return null;
  }
  await live(() => {
    render(
      <AuthProvider><RepositoryProvider><RepositoryGate>
        <Grab />
        {view === 'settings' ? <SettingsPage /> : <CloudStorageModal onClose={() => {}} />}
      </RepositoryGate></RepositoryProvider></AuthProvider>,
    );
  });
  if (view === 'settings') {
    await waitFor(() => screen.getByRole('button', { name: /^Cloud Storage/ }));
    await live(() => { fireEvent.click(screen.getByRole('button', { name: /^Cloud Storage/ })); });
  }
}

type Page = 'settings' | 'team' | 'projects' | `project:${string}`;
/** What each page shows once it has read its data. */
const READY: Record<string, () => unknown> = {
  settings: () => screen.getByLabelText('Annual Discount Rate (%)'),
  team: () => screen.getByPlaceholderText('Member name'),
  projects: () => screen.getByLabelText('Import JSON workspace file'),
  project: () => screen.getByRole('button', { name: /^Notes/ }),
};
const ready = (page: Page) => waitFor(() => { READY[page.split(':')[0]](); });
/** Another page in the same page load: what a link, or the browser's Back, does. */
let go: (page: Page) => Promise<void>;

/** One page load of the whole app, in its real frame, on one of its pages. */
async function openApp(user: SessionUser | null, page: Page): Promise<void> {
  cleanup();
  vi.resetModules();
  h.session = user;
  account.state.uid = user?.uid ?? null;
  localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
  const { AuthProvider } = await import('@/components/AuthProvider');
  const { MigrationProvider } = await import('@/components/MigrationGuard');
  const { RepositoryProvider } = await import('@/components/RepositoryProvider');
  const { AppShell } = await import('@/components/AppShell');
  const { default: SettingsPage } = await import('@/app/settings/page');
  const { default: TeamPage } = await import('@/app/team/page');
  const { default: ProjectsPage } = await import('@/app/page');
  const { default: ProjectPage } = await import('@/app/projects/[id]/page');
  const { useState } = await import('react');
  function App() {
    const [current, setCurrent] = useState(page);
    go = async (next) => { await live(() => { setCurrent(next); }); await ready(next); };
    const id = current.split(':')[1];
    return (
      <AppShell>
        {current === 'settings' && <SettingsPage />}
        {current === 'team' && <TeamPage />}
        {current === 'projects' && <ProjectsPage />}
        {id && <ProjectPage params={Object.assign(Promise.resolve({ id }), { status: 'fulfilled', value: { id } })} />}
      </AppShell>
    );
  }
  await live(() => {
    render(<AuthProvider><MigrationProvider><RepositoryProvider><App /></RepositoryProvider></MigrationProvider></AuthProvider>);
  });
  if (user) await waitFor(() => screen.getByRole('button', { name: /^Signed in as/ }));
  await ready(page);
}
/** Somebody signs in on the open page. */
const signIn = (user: SessionUser) => {
  // v0.50.0: a load that settles signed out removes the stored acceptance (SPEC §3, D22), and a sign-in on the page
  // shows the Terms dialog first, which stores it again before the popup (§4.6). This helper stands for that sign-in.
  localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
  h.session = user;
  h.auth.currentUser = user;
  account.state.uid = user.uid;
  h.listener?.(user);
};

const press = async (name: string | RegExp, settle?: number) => {
  await waitFor(() => screen.getByRole('button', { name }));
  await live(() => { fireEvent.click(screen.getByRole('button', { name })); }, settle);
};
const chooseCloud = async () => {
  await waitFor(() => expect(screen.getByRole('radio', { name: /^Cloud/ })).toBeEnabled());
  await live(() => { fireEvent.click(screen.getByRole('radio', { name: /^Cloud/ })); });
};
const signOut = () => press('Sign out');
async function upload(): Promise<void> {
  await press('Upload to Cloud');
  await waitFor(() => screen.getByRole('button', { name: 'Clear Local Data' }));
}

// ── What the browser and the account hold ───────────────────────────────────
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const names = (entries: { name: string }[] | null | undefined) => entries?.map((e) => e.name).sort() ?? null;
const inBrowser = () => ({
  projects: names(stored('msb:projects')),
  pool: names(stored('msb:teamPool')),
  rates: stored('msb:settings')?.laborRates ?? null,
});
const settingsOf = (uid = 'ada') => account.get(`myscrumbudget_settings/${uid}`) as
  (Partial<Settings> & { teamPool?: PoolMember[]; schemaVersion?: number }) | undefined;
const projectsOf = (uid = 'ada') => Object.entries(account.list('myscrumbudget_projects'))
  .filter(([, d]) => d.owner === uid);
const inAccount = (uid = 'ada') => ({
  projects: projectsOf(uid).map(([, d]) => d.name).sort(),
  pool: names(settingsOf(uid)?.teamPool),
  rates: settingsOf(uid)?.laborRates ?? null,
});

/** Each project's ETC as the app prices it, through the repository a page would use. */
async function costs(from: Repository = repository): Promise<Record<string, number>> {
  const { calculateProjectMetrics } = await import('@/lib/calc');
  const { resolveAssignments, getActiveReforecast } = await import('@/lib/utils/teamResolution');
  const [projects, settings, pool] = [await from.getProjects(), await from.getSettings(), await from.getTeamPool()];
  return Object.fromEntries(projects.map((p) => [p.name, Math.round(calculateProjectMetrics(
    p, settings, resolveAssignments(getActiveReforecast(p)?.assignments ?? [], pool, p._teamSnapshot),
  ).etc)]));
}
async function localCosts(): Promise<Record<string, number>> {
  const { createLocalStorageRepository } = await import('@/lib/storage/localStorage');
  return costs(createLocalStorageRepository());
}

// ── Data: one person full time in January 2027 is 168 hours ─────────────────
const settings = (rates: Record<string, number>): Settings => ({
  discountRateAnnual: 0.03,
  laborRates: Object.entries(rates).map(([role, hourlyRate]) => ({ role, hourlyRate })),
  holidays: [],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
});
const ANN: PoolMember = { id: 'ann', name: 'Ann', role: 'Analyst' };
const CY: PoolMember = { id: 'cy', name: 'Cy', role: 'Engineer' };
function project(id: string, name: string, people: string[] = ['ann']): Project {
  return {
    id, name, startDate: '2027-01-01', endDate: '2027-01-31', activeReforecastId: 'rf',
    reforecasts: [{
      id: 'rf', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', reforecastDate: '2026-12-01',
      startDate: '2027-01-01', endDate: '2027-01-31', productivityWindows: [], actualCost: 0, baselineBudget: 1000,
      assignments: people.map((poolMemberId) => ({ id: `a-${poolMemberId}`, poolMemberId })),
      allocations: people.map((p) => ({ memberId: `a-${p}`, month: '2027-01', allocation: 1 })),
    }],
  };
}
async function seedBrowser(projects: Project[], own: Settings = settings({ Analyst: 100 }), pool = [ANN]) {
  await open(null);
  await repository.saveSettings(own);
  await repository.saveTeamPool(pool);
  for (const p of projects) await repository.createProject(p);
}
function seedAccount(projects: Project[], own: Settings | null = settings({ Engineer: 200 }), pool = [CY]) {
  account.set('myscrumbudget_settings/ada', { ...own, ...(own ? { schemaVersion: 2 } : {}), teamPool: pool });
  for (const { id, ...data } of projects) {
    account.set(`myscrumbudget_projects/${id}`, {
      ...data, owner: 'ada', members: { ada: 'owner' }, _teamSnapshot: {}, _costSnapshot: null,
      _originRef: 'ada', _changeLog: [], createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z', schemaVersion: 2,
    });
  }
}
const ANALYST = [{ role: 'Analyst', hourlyRate: 100 }];
const ENGINEER = [{ role: 'Engineer', hourlyRate: 200 }];

let realLocation: Location;
beforeEach(() => {
  account.reset();
  localStorage.clear();
  sessionStorage.clear();
  h.toasts.length = 0;
  h.reloads = 0;
  h.auth.currentUser = null;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  realLocation = window.location;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      ...realLocation, href: 'http://localhost/', search: '', pathname: '/', hash: '',
      reload: () => { h.reloads += 1; },
    },
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

const discountBox = () => screen.queryByLabelText('Annual Discount Rate (%)');
const typeDiscount = (value: string) => fireEvent.change(discountBox()!, { target: { value } });
async function addPerson(name: string) {
  await live(() => {
    fireEvent.change(screen.getByPlaceholderText('Member name'), { target: { value: name } });
    fireEvent.change(document.querySelector('select[name=role]')!, { target: { value: 'Analyst' } });
  });
  await press('Add', 700); // past the 500 ms debounce
}
const notesBox = () => screen.getByLabelText('Notes', { selector: 'textarea' });
const notesOf = (p: Project | Record<string, unknown>) => (p.reforecasts as { notes?: string }[])[0].notes;

describe('signing out keeps this browser’s work (R1)', () => {
  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[A] rates and a team pool set up before the first project', async () => {
    await seedBrowser([]);
    await open(ADA);
    await chooseCloud(); // nothing to ask about: it switches and reloads
    await open(ADA);
    expect(isCloud).toBe(true);
    expect(inAccount().pool, 'they never reached the account').toBeNull();

    await signOut();
    await open(null);
    expect(inBrowser()).toEqual({ projects: null, pool: ['Ann'], rates: ANALYST });
    expect(localStorage.getItem('msb:storageMode')).toBe('local');
  });

  it('[A, control] the same, staying in local storage', async () => {
    await seedBrowser([]);
    await open(ADA);
    await signOut();
    await open(null);
    expect(inBrowser()).toEqual({ projects: null, pool: ['Ann'], rates: ANALYST });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[B] the tab closes after the first of three projects has uploaded', async () => {
    await seedBrowser([project('p1', 'One'), project('p2', 'Two'), project('p3', 'Three')]);
    await open(ADA);
    await chooseCloud();
    account.state.holdProjectWrites = 1;
    await press('Upload to Cloud');
    expect(inAccount().projects).toEqual(['One']);

    account.state.holdProjectWrites = null;
    await open(ADA); // reopened: still in local storage, with all three
    expect(isCloud).toBe(false);
    expect((await repository.getProjects()).map((p) => p.name)).toEqual(['One', 'Two', 'Three']);

    await signOut();
    await open(null);
    expect(inBrowser().projects).toEqual(['One', 'Three', 'Two']);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[B, control] the upload completes: all three are in the account', async () => {
    await seedBrowser([project('p1', 'One'), project('p2', 'Two'), project('p3', 'Three')]);
    await open(ADA);
    await chooseCloud();
    await upload();
    expect(inAccount()).toEqual({ projects: ['One', 'Three', 'Two'], pool: ['Ann'], rates: ANALYST });
    expect(h.toasts).toEqual(['3 projects uploaded to cloud.']);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[C] a project made in cloud mode with no session at load', async () => {
    seedAccount([project('c1', 'In the account', ['cy'])]);
    localStorage.setItem('msb:storageMode', 'cloud');
    await open(null);
    await repository.createProject(project('n1', 'Made signed out'));
    await open(ADA);
    expect((await repository.getProjects()).map((p) => p.name)).toEqual(['In the account']);

    await signOut();
    await open(null);
    expect(inBrowser().projects).toEqual(['Made signed out']);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[D] a project another tab, still in local storage, makes after this tab’s upload', async () => {
    await seedBrowser([project('p1', 'One')]);
    await open(ADA);
    const otherTab = repository;
    await chooseCloud();
    await upload();
    await otherTab.createProject(project('p2', 'From the other tab'));

    await open(ADA);
    await signOut();
    await open(null);
    expect(inBrowser().projects).toEqual(['From the other tab', 'One']);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB4 2026-12-18, W3): the repository now follows the session, so a person signed in writes to the account, not `msb:settings`. Rewritten in W7 per REWRITE-MAP.md table 2; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip.each(['local', 'cloud'] as const)('[K10] %s: a threshold typed just before the click on Sign out is saved', async (mode) => {
    if (mode === 'cloud') {
      seedAccount([]);
      localStorage.setItem('msb:storageMode', 'cloud');
    } else await seedBrowser([]);
    await open(ADA, 'settings');
    await press(/^Dashboard Thresholds/);
    const box = screen.getByLabelText('Amber above (%)');
    await live(() => { box.focus(); fireEvent.change(box, { target: { value: '9' } }); });
    // A real click on Sign out takes the focus from the box, which commits it.
    await live(() => { fireEvent.blur(box); fireEvent.click(screen.getByRole('button', { name: 'Sign out' })); });

    const saved = mode === 'cloud' ? settingsOf() : stored('msb:settings');
    expect(saved.trafficLightThresholds.amberPercent).toBe(9);
    expect(h.reloads).toBeGreaterThan(0);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB5 2026-12-18, W4): the Terms ending is `endings.ts`'s now; it writes no `msb:storageMode` and reloads nothing, and this case asserts v0.49.3's `local`. Rewritten in W7 per REWRITE-MAP.md (the Terms case); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('the Terms check that signs a restored session out keeps it too', async () => {
    await seedBrowser([project('p1', 'One')]);
    localStorage.setItem('msb:storageMode', 'cloud');
    account.set('users/ada', { tosVersion: 'an older edition' });
    cleanup();
    vi.resetModules();
    localStorage.setItem('spert_tos_accepted_version', 'an older edition');
    h.session = ADA;
    account.state.uid = 'ada';
    const { AuthProvider } = await import('@/components/AuthProvider');
    await live(() => { render(<AuthProvider><p>the app</p></AuthProvider>); });
    expect(h.session, 'the check signed them out').toBeNull();
    expect(localStorage.getItem('msb:storageMode')).toBe('local');
    expect(inBrowser()).toEqual({ projects: ['One'], pool: ['Ann'], rates: ANALYST });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[M3] Cloud, then Switch to Local, then Sign out: the next export does not carry the account’s uid', async () => {
    await open(ADA);
    await chooseCloud();
    await open(ADA);
    expect(localStorage.getItem('msb:originRef')).toBe('ada');
    await live(() => { fireEvent.click(screen.getByRole('radio', { name: /^Local/ })); });
    await press('Switch to Local');
    await open(ADA);
    await signOut();
    await open(null);
    expect((await repository.exportAll())._originRef).toBe(localStorage.getItem('msb-workspace-id'));
  });
});

describe('an upload keeps what the account has (R2, R3)', () => {
  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[F] the account’s rates and team pool survive an upload from a browser that never set its own', async () => {
    seedAccount([project('c1', 'In the account', ['cy'])]);
    await open(null);
    await repository.createProject(project('p9', 'From this browser', []));
    await open(ADA);
    await chooseCloud();
    await upload();

    expect(inAccount()).toEqual({
      projects: ['From this browser', 'In the account'], pool: ['Cy'], rates: ENGINEER,
    });
    await open(ADA);
    expect((await costs())['In the account'], 'and its project costs what it did').toBe(33600);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[H] a backup uploaded again arrives as a new project; the live shared one is untouched', async () => {
    seedAccount([project('c1', 'Plan as backed up')]);
    localStorage.setItem('msb:storageMode', 'cloud');
    await open(ADA);
    const { _teamSnapshot: _drop, ...backup } = (await repository.exportAll()).projects[0];
    void _drop;
    const later = { ...account.get('myscrumbudget_projects/c1')!, name: 'Later work', members: { ada: 'owner', bea: 'editor' } };
    account.set('myscrumbudget_projects/c1', later);
    await signOut();
    await open(null);
    await repository.createProject(backup); // a local import keeps the project's id

    await open(ADA);
    await chooseCloud();
    account.state.projectGets.length = 0;
    await upload();
    expect(account.get('myscrumbudget_projects/c1')).toEqual(later);
    expect(inAccount().projects).toEqual(['Later work', 'Plan as backed up']);
    expect(account.state.projectGets, 'no existing project is looked up by its id').toEqual([]);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[K1] the account has rates and no people: the uploaded project costs what it did', async () => {
    seedAccount([], settings({ Engineer: 200 }), []);
    await seedBrowser([project('p1', 'New')]);
    expect(await costs()).toEqual({ New: 16800 });
    await open(ADA);
    await chooseCloud();
    await upload();
    expect(await costs()).toEqual({ New: 16800 });
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[K2] the account has people and never saved its settings: its own project costs what it did', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])], null, [{ ...CY, role: 'BA' }]);
    await seedBrowser([project('p1', 'New')]);
    await open(ADA);
    const { createFirestoreRepository } = await import('@/lib/storage/firestoreRepo');
    expect(await costs(createFirestoreRepository('ada'))).toEqual({ Existing: 12600 });
    await chooseCloud();
    await upload();
    await open(ADA);
    expect(await costs()).toEqual({ Existing: 12600, New: 16800 });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip.each([0, 25])('[K8] a discount rate changed %i ms into the first upload stays in this browser', async (at) => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([project('p1', 'New')]);
    await open(ADA, 'settings');
    await chooseCloud();
    account.state.roundTrip = () => sleep(30);
    await live(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Upload to Cloud' }));
      await sleep(at);
      fireEvent.change(screen.getByLabelText('Annual Discount Rate (%)'), { target: { value: '4' } });
    }, 900); // past the 500 ms debounce
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
    expect(settingsOf()!.discountRateAnnual).toBe(0.03);
    expect(stored('msb:settings').discountRateAnnual).toBe(0.04);
    await open(ADA);
    expect(await costs()).toEqual({ Existing: 33600, New: 16800 });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[Z1] a box still focused when the first upload ends is saved here, not over the account', async () => {
    // The question after the upload takes the focus, and the threshold boxes save
    // when they lose it. While the app still changed to Cloud in place, that saved
    // this browser's settings to the account.
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([project('p1', 'New')]);
    await open(ADA, 'settings');
    await press(/^Dashboard Thresholds/);
    await chooseCloud();
    account.state.roundTrip = () => sleep(30);
    await live(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Upload to Cloud' }));
      await sleep(10);
      const box = screen.getByLabelText('Amber above (%)');
      box.focus();
      fireEvent.change(box, { target: { value: '9' } });
    }, 900);
    expect(screen.getByRole('button', { name: 'Clear Local Data' })).toBeTruthy();
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
    expect(stored('msb:settings').trafficLightThresholds.amberPercent).toBe(9);
    await open(ADA);
    expect(await costs()).toEqual({ Existing: 33600, New: 16800 });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip.each([
    ['still unsaved at the click', 0],
    ['made while the upload runs', 25],
  ])('[K7] uploading again beside a Settings edit %s: the added rate is still there at the end', async (_what, at) => {
    seedAccount([]);
    await seedBrowser([project('p1', 'New')]);
    localStorage.setItem('msb:storageMode', 'cloud');
    await open(ADA, 'settings');
    await press('Upload local data to cloud');
    account.state.roundTrip = () => sleep(30);
    const edit = () => fireEvent.change(screen.getByLabelText('Annual Discount Rate (%)'), { target: { value: '4' } });
    await live(async () => {
      if (at === 0) edit();
      fireEvent.click(screen.getByRole('button', { name: 'Upload to Cloud' }));
      if (at > 0) { await sleep(at); edit(); }
    }, 900);
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
    expect(settingsOf()!.discountRateAnnual, 'and so is the edit').toBe(0.04);
    expect(await costs()).toEqual({ New: 16800 });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('a failed first upload leaves the person in local storage with everything', async () => {
    seedAccount([], { ...settings({ Engineer: 200 }), laborRates: 'not a list' as never });
    const before = structuredClone(settingsOf());
    await seedBrowser([project('p1', 'New')]);
    await open(ADA);
    await chooseCloud();
    await press('Upload to Cloud');
    expect(isCloud).toBe(false);
    expect(inBrowser()).toEqual({ projects: ['New'], pool: ['Ann'], rates: ANALYST });
    expect(projectsOf(), 'it stops before its first project').toEqual([]);
    expect(settingsOf()).toEqual(before);
    expect(h.toasts[0]).toMatch(/^Upload failed: /);
  });
});

describe('the app never changes storage under an open page (X1)', () => {
  // Every case: the account has its own rates, people and project; this browser
  // has others. Until the account's copy has arrived, an open page holds this
  // browser's and saves it whole. So from the moment the app says Cloud, nothing
  // read from the account arrives: that is the round trip the edits are made in.
  const theAccountDoesNotAnswerYet = () => {
    account.state.readTrip = async () => { if (localStorage.getItem('msb:storageMode') === 'cloud') await new Promise(() => {}); };
  };
  /** Start an upload in Settings and hold it, until the function this returns is called. */
  async function holdAnUpload(): Promise<() => Promise<void>> {
    await openApp(ADA, 'settings');
    await press(/^Cloud Storage/);
    await chooseCloud();
    theAccountDoesNotAnswerYet();
    let finish = () => {};
    const held = new Promise<void>((resolve) => { finish = resolve; });
    account.state.roundTrip = () => held;
    await press('Upload to Cloud');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('Uploading data to cloud...'));
    return () => live(finish);
  }
  const atTheQuestion = () => waitFor(() => screen.getByRole('button', { name: 'Clear Local Data' }));
  async function seedBoth(projects = [project('p1', 'New')]) {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser(projects);
  }
  /** The header's window, over whichever page is open: the upload, up to the question. */
  async function uploadFromTheWindow() {
    await press(/^Signed in as/);
    await chooseCloud();
    theAccountDoesNotAnswerYet();
    await upload();
  }
  async function accountIsWhole(uploaded = ['New']) {
    expect(inAccount()).toEqual({
      projects: ['Existing', ...uploaded].sort(), pool: ['Ann', 'Cy'], rates: [...ENGINEER, ...ANALYST],
    });
    expect(settingsOf()!.discountRateAnnual).toBe(0.03);
  }

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[N1] Back during the upload: a person added on Team Pool stays here, and the page reloads by itself', async () => {
    await seedBoth();
    const finishUpload = await holdAnUpload();
    await go('team');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(h.reloads).toBe(0);
    await finishUpload();
    await waitFor(() => expect(h.reloads).toBe(1));
    expect(screen.queryByRole('button', { name: 'Clear Local Data' }), 'nobody is there to ask').toBeNull();
    expect(localStorage.getItem('msb:storageMode')).toBe('cloud');
    await addPerson('Bo'); // this page never stopped using this browser
    await waitFor(() => expect(inBrowser().pool).toEqual(['Ann', 'Bo']));
    await accountIsWhole();
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[N1b] Back at the question: the page reloads, so nobody goes on working in the wrong storage', async () => {
    await seedBoth();
    const finishUpload = await holdAnUpload();
    await finishUpload();
    await atTheQuestion();
    expect(h.reloads).toBe(0);
    await go('team');
    expect(h.reloads).toBe(1);
    expect(localStorage.getItem('msb:storageMode')).toBe('cloud');
    await accountIsWhole();
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[N2] Back, then Settings again: what is being typed when the upload ends is saved here before the reload', async () => {
    await seedBoth();
    const finishUpload = await holdAnUpload();
    await go('team');
    await go('settings');
    await press(/^Dashboard Thresholds/);
    const box = screen.getByLabelText('Amber above (%)');
    let saved: number | undefined;
    window.location.reload = () => {
      h.reloads += 1;
      saved = stored('msb:settings').trafficLightThresholds.amberPercent;
    };
    await live(() => { box.focus(); fireEvent.change(box, { target: { value: '9' } }); });
    expect(stored('msb:settings').trafficLightThresholds.amberPercent, 'not saved until it is left').toBe(5);
    await finishUpload();
    await waitFor(() => expect(h.reloads).toBe(1));
    expect(saved).toBe(9);
    await accountIsWhole();
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[N4] an import preview opened before the upload cannot replace a live shared project', async () => {
    await seedBoth();
    const live1 = { ...account.get('myscrumbudget_projects/c1')!, name: 'Later work', members: { ada: 'owner', bea: 'editor' } };
    account.set('myscrumbudget_projects/c1', live1);
    await openApp(ADA, 'projects');
    const backup = JSON.stringify({
      version: '0.16.0', msbExportKind: 'dataset', settings: settings({ Engineer: 200 }), teamPool: [CY],
      projects: [project('c1', 'Old backup', ['cy'])],
    });
    const file = new File([backup], 'backup.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', { value: async () => backup });
    await live(() => { fireEvent.change(screen.getByLabelText('Import JSON workspace file'), { target: { files: [file] } }); });
    await uploadFromTheWindow();
    await press('Apply Import', 200);
    await waitFor(() => expect(inBrowser().projects, 'the import ran, here').toEqual(['New', 'Old backup']));
    expect(account.get('myscrumbudget_projects/c1')).toEqual(live1);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('an edit right after the upload stays here: Settings', async () => {
    await seedBoth();
    await openApp(ADA, 'settings');
    await uploadFromTheWindow();
    await live(() => { typeDiscount('4'); }, 700);
    await waitFor(() => expect(stored('msb:settings').discountRateAnnual).toBe(0.04));
    await accountIsWhole();
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('an edit right after the upload stays here: Team Pool', async () => {
    await seedBoth();
    await openApp(ADA, 'team');
    await uploadFromTheWindow();
    await addPerson('Bo');
    await waitFor(() => expect(inBrowser().pool).toEqual(['Ann', 'Bo']));
    await accountIsWhole();
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('an edit right after the upload stays here: a project opened from a backup of the account’s own', async () => {
    await seedBoth([project('c1', 'Old backup')]);
    await openApp(ADA, 'project:c1');
    await press(/^Notes/);
    await uploadFromTheWindow();
    const before = account.get('myscrumbudget_projects/c1');
    await live(() => { fireEvent.change(notesBox(), { target: { value: 'typed here' } }); }, 700);
    await waitFor(() => expect(notesOf(stored('msb:projects')[0])).toBe('typed here'));
    expect(account.get('myscrumbudget_projects/c1')).toEqual(before);
    await accountIsWhole(['Old backup']);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip.each([
    ['just before the click', true],
    ['while Clear reads the account', false],
  ])('an edit under the question %s: Clear Local Data keeps that project, with its people and rates', async (_when, before) => {
    // Saved after the clearing, it would come back without them, at $0.
    await seedBoth();
    await openApp(ADA, 'project:p1');
    await press(/^Notes/);
    await uploadFromTheWindow();
    let answer = () => {};
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    account.state.readTrip = () => answered;
    const type = () => fireEvent.change(notesBox(), { target: { value: 'typed here' } });
    await live(() => {
      if (before) type();
      fireEvent.click(screen.getByRole('button', { name: 'Clear Local Data' }));
      if (!before) type();
      answer();
    }, 800); // past the 500 ms debounce: whatever was waiting has been written
    expect(h.reloads).toBe(1);
    expect(notesOf(stored('msb:projects')[0])).toBe('typed here');
    expect(inBrowser()).toEqual({ projects: ['New'], pool: ['Ann'], rates: ANALYST });
    expect(await localCosts()).toEqual({ New: 16800 });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[P2] Ctrl+Z at the question undoes nothing on the project under it', async () => {
    await seedBoth([project('c1', 'Old backup')]);
    await openApp(ADA, 'project:c1');
    await press(/^Notes/);
    const type = (value: string) => live(() => {
      fireEvent.focus(notesBox());
      fireEvent.change(notesBox(), { target: { value } });
      fireEvent.blur(notesBox());
    }, 600);
    const undo = () => live(() => { fireEvent.keyDown(document, { key: 'z', ctrlKey: true }); });
    const savedNotes = (value: string, why?: string) => waitFor(() => expect(notesOf(stored('msb:projects')[0]), why).toBe(value));
    await type('first');
    await savedNotes('first');
    await type('second');
    await savedNotes('second');
    await undo();
    await savedNotes('first', 'control: the shortcut works on this page');

    await uploadFromTheWindow();
    const before = account.get('myscrumbudget_projects/c1');
    await undo();
    await atTheQuestion();
    expect(notesOf(stored('msb:projects')[0])).toBe('first');
    expect(account.get('myscrumbudget_projects/c1')).toEqual(before);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('a failed upload leaves the page open, editable and in this browser', async () => {
    await seedBoth();
    account.set('myscrumbudget_settings/ada', { laborRates: 'not a list', teamPool: [CY] });
    await openApp(ADA, 'settings');
    await press(/^Cloud Storage/);
    await chooseCloud();
    await press('Upload to Cloud');
    await waitFor(() => expect(h.toasts[0]).toMatch(/^Upload failed/));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage.getItem('msb:storageMode')).not.toBe('cloud');
    expect(h.reloads).toBe(0);
    await live(() => { typeDiscount('4'); }, 700);
    await waitFor(() => expect(stored('msb:settings').discountRateAnnual).toBe(0.04));
  });
});

describe('a page starts again when its storage changes with no reload (X2)', () => {
  /**
   * They sign in on the open page, and type in the box before the account has
   * answered, if the box is still there. The account answers once the edit's own
   * save has had time to go out.
   */
  async function signInAndTypeBeforeTheAccountAnswers() {
    expect(discountBox(), 'the page is open').toBeTruthy();
    let answer = () => {};
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    account.state.readTrip = () => answered;
    await live(() => signIn(ADA));
    await waitFor(() => screen.getByRole('button', { name: /^Signed in as/ }));
    await waitFor(() => expect(localStorage.getItem('msb:storageMode')).toBe('cloud'));
    await live(() => {});
    await live(() => { if (discountBox()) typeDiscount('4'); }, 700);
    await live(answer);
    await waitFor(() => expect(discountBox(), 'the account’s settings are on the page').toHaveValue(3));
  }

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[C2] a sign-in with Cloud already chosen: the page holds nothing of this browser’s', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([project('p1', 'New')]);
    localStorage.setItem('msb:storageMode', 'cloud');
    await openApp(null, 'settings');
    await signInAndTypeBeforeTheAccountAnswers();
    expect(inAccount()).toEqual({ projects: ['Existing'], pool: ['Cy'], rates: ENGINEER });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 sign-in flow that relied on the invitation's storage-mode auto-flip, deleted by W6. REWRITE-MAP table 2: rewritten in W7; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[I1] an invitation link: the same, and the invitation’s own notice lives through it', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([]);
    sessionStorage.setItem('msb:invite-session', 'a token');
    await openApp(null, 'settings');
    await signInAndTypeBeforeTheAccountAnswers();
    expect(inAccount()).toEqual({ projects: ['Existing'], pool: ['Cy'], rates: ENGINEER });
    expect(screen.getByRole('status').textContent).toContain('Verifying your invitation');
  });

  it('a value still waiting to be saved goes where it was typed', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([]);
    localStorage.setItem('msb:storageMode', 'cloud');
    await openApp(null, 'settings');
    await live(() => {
      typeDiscount('4');
      expect(stored('msb:settings').discountRateAnnual, 'still waiting').toBe(0.03);
      signIn(ADA);
    }, 700);
    await waitFor(() => expect(stored('msb:settings').discountRateAnnual).toBe(0.04));
    expect(settingsOf()!.discountRateAnnual).toBe(0.03);
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB4 2026-12-18, W3): the repository now follows the session, so a sign-in is a change of store (§4.6) and the page starts again. Rewritten in W7 per REWRITE-MAP.md table 2; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[control] a sign-in in local storage changes no storage, and leaves the page as it is', async () => {
    await seedBrowser([]);
    await openApp(null, 'team');
    await live(() => { fireEvent.change(screen.getByPlaceholderText('Member name'), { target: { value: 'half ty' } }); });
    await live(() => signIn(ADA));
    expect(screen.getByRole('button', { name: /^Signed in as/ })).toBeTruthy();
    expect(screen.getByPlaceholderText('Member name')).toHaveValue('half ty');
  });
});

describe('the question before an upload has a third answer (R2)', () => {
  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB2 2026-12-18): a v0.49.3 storage-mode flow. The boot retires `msb:storageMode` at a later load (SPEC §4.1 P8), so each re-open here loses the mode this case depends on. SPEC §16 rewrites it in place; the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip.each(['window', 'settings'] as const)('[K6] %s: three sign-ins with the copies kept leave one project in the account', async (view) => {
    await seedBrowser([project('p1', 'Plan')]);
    await open(ADA, view);
    await chooseCloud();
    await upload();
    await press('Cancel'); // keep the copies

    for (let signIn = 2; signIn <= 3; signIn++) {
      await open(ADA, view);
      await signOut();
      await open(ADA, view);
      await chooseCloud();
      await press('Use Cloud Without Uploading');
      await open(ADA, view);
      expect(isCloud, `sign-in ${signIn} reaches the account`).toBe(true);
    }
    expect(inAccount().projects).toEqual(['Plan']);
    expect(inBrowser()).toEqual({ projects: ['Plan'], pool: ['Ann'], rates: ANALYST });

    await signOut();
    await open(person('bea'), view);
    await chooseCloud();
    await press('Use Cloud Without Uploading');
    await open(person('bea'), view);
    expect(isCloud).toBe(true);
    expect(inAccount('bea'), 'a second person’s account stays empty').toEqual({ projects: [], pool: null, rates: null });
  });
});

describe('Clear Local Data removes only what the account has (R4)', () => {
  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[G] an entry that could not be read was never uploaded, so it stays, with the people and rates', async () => {
    await seedBrowser([project('p1', 'One')]);
    localStorage.setItem('msb:projects', JSON.stringify([...stored('msb:projects'), { name: 'Damaged but there' }]));
    await open(ADA);
    await chooseCloud();
    await upload();
    await press('Clear Local Data');
    expect(inBrowser()).toEqual({ projects: ['Damaged but there'], pool: ['Ann'], rates: ANALYST });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[M7] a project another tab made meanwhile keeps the people and rates it is priced with', async () => {
    await seedBrowser([project('p1', 'One')]);
    await open(ADA);
    const otherTab = repository;
    await chooseCloud();
    await upload();
    await otherTab.createProject(project('p3', 'Three'));
    await press('Clear Local Data');
    expect(await localCosts()).toEqual({ Three: 16800 });
  });

  // REWRITE-IN-PLACE (v0.50.0, Build-ACCT-MSB3 2026-12-18): a v0.49.3 upload flow (chooseCloud/upload/Clear Local Data), broken by W6, which deletes the upload. REWRITE-MAP table 2: rewritten with the move (item 3); the release refuses while any marker remains (REWRITE_IN_PLACE_MAX).
  it.skip('[control] with nothing left behind, every copy the account has is removed', async () => {
    await seedBrowser([project('p1', 'One')]);
    await open(ADA);
    await chooseCloud();
    await upload();
    await press('Clear Local Data');
    expect(inBrowser()).toEqual({ projects: null, pool: null, rates: null });
    expect(localStorage.getItem('msb:originRef')).toBeNull();
    expect(localStorage.getItem('msb:changeLog')).toBeNull();
    expect(h.reloads).toBeGreaterThan(0);
  });
});
