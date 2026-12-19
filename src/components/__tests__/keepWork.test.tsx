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
import { render, screen, fireEvent, cleanup, configure, waitFor, within } from '@testing-library/react';
import type { PoolMember, Project, Settings } from '@/types/domain';
import type { Repository } from '@/lib/storage/repository';
import { createFakeFirestore } from '@/test/fakeFirestore';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { ACCT } from '@/features/account/lib/keys';
import { termsSignOutNotice } from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';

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

// v0.50.0 (W7): the app router as Next 16.4.6 applies it (`replace` inside `startTransition`), recorded. The open page
// follows the path (`openApp`), so §4.6's `replace('/')` and C2's re-issue move it as they would in a browser.
const nav = vi.hoisted(() => ({
  path: '/',
  replaces: [] as string[],
  listeners: new Set<() => void>(),
  set(p: string) { nav.path = p; for (const l of nav.listeners) l(); },
}));
vi.mock('next/navigation', async () => {
  const React = await import('react');
  const router = {
    push: (href: string) => { React.startTransition(() => nav.set(href)); },
    replace: (href: string) => { nav.replaces.push(href); React.startTransition(() => nav.set(href)); },
  };
  return {
    useRouter: () => router,
    usePathname: () => React.useSyncExternalStore(
      (l: () => void) => { nav.listeners.add(l); return () => { nav.listeners.delete(l); }; },
      () => nav.path, () => nav.path,
    ),
  };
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
  if (user) {
    localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
    // v0.50.0 (W7): a load that opens signed in is a restore with the hint (§9.1). With no hint, Firebase's report is a
    // late settle, which runs §4.6's in-place steps and closes the gate (B14); this harness has no frame to open it.
    localStorage.setItem(ACCT.hint, '1');
  }
  const { AuthProvider } = await import('@/components/AuthProvider');
  const { RepositoryProvider, RepositoryGate, useRepository } = await import('@/components/RepositoryProvider');
  const { AccountDialog } = await import('@/features/account/components/AccountDialog');
  const { default: SettingsPage } = await import('@/app/settings/page');
  function Grab() {
    const value = useRepository();
    repository = value.repository;
    isCloud = value.isCloud;
    return null;
  }
  await live(() => {
    render(
      <AuthProvider><RepositoryProvider>
        <RepositoryGate><Grab />{view === 'settings' && <SettingsPage />}</RepositoryGate>
        {view === 'window' && <AccountDialog onClose={() => {}} />}
      </RepositoryProvider></AuthProvider>,
    );
  });
  if (view === 'settings') await ready('settings'); // v0.50.0 (item 2): Settings has no Cloud Storage section (§11.2)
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
/** The path a page is on, and the page a path shows (v0.50.0, W7: the open page follows the router). */
const pathOf = (page: Page) => (page === 'projects' ? '/' : page.startsWith('project:') ? `/projects/${page.split(':')[1]}` : `/${page}`);
const pageAt = (path: string): Page => (path === '/' ? 'projects' : path.startsWith('/projects/') ? `project:${path.slice(10)}` : path.slice(1) as Page);
/** Another page in the same page load: what a link, or the browser's Back, does. */
let go: (page: Page) => Promise<void>;

/**
 * One page load of the whole app, in its real frame, on one of its pages. Signed in, it is a restore with the hint
 * unless `hint: false` (then Firebase's report is a late settle, or the Terms check's subject: `acceptance`).
 */
async function openApp(
  user: SessionUser | null, page: Page,
  { hint = true, acceptance = TOS_VERSION }: { hint?: boolean; acceptance?: string } = {},
): Promise<void> {
  cleanup();
  vi.resetModules();
  h.session = user;
  account.state.uid = user?.uid ?? null;
  localStorage.setItem('spert_tos_accepted_version', acceptance);
  if (user && hint) localStorage.setItem(ACCT.hint, '1');
  nav.path = pathOf(page);
  const { AuthProvider } = await import('@/components/AuthProvider');
  const { MigrationProvider } = await import('@/components/MigrationGuard');
  const { RepositoryProvider, useRepository } = await import('@/components/RepositoryProvider');
  const { AppShell } = await import('@/components/AppShell');
  const { default: SettingsPage } = await import('@/app/settings/page');
  const { default: TeamPage } = await import('@/app/team/page');
  const { default: ProjectsPage } = await import('@/app/page');
  const { default: ProjectPage } = await import('@/app/projects/[id]/page');
  const { usePathname } = await import('next/navigation');
  function Grab() {
    const value = useRepository();
    repository = value.repository;
    isCloud = value.isCloud;
    return null;
  }
  function App() {
    const current = pageAt(usePathname());
    go = async (next) => { await live(() => { nav.set(pathOf(next)); }); await ready(next); };
    const id = current.split(':')[1];
    return (
      <AppShell>
        <Grab />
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
  if (user && (!hint || acceptance !== TOS_VERSION)) return; // the case under test decides what follows
  if (user) await waitFor(() => screen.getByRole('button', { name: /^Signed in as/ }));
  await ready(page);
}
/** The person on the open page is signed in, and the page has started again on `/` from the account (§4.6 step 5). */
async function settledAtHome(): Promise<void> {
  await waitFor(() => screen.getByRole('button', { name: /^Signed in as/ }));
  await ready('projects');
  expect(nav.path, 'the page went to /').toBe('/');
  expect(nav.replaces, '§4.6 step 3 replaced the URL').toContain('/');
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

// ── v0.50.0 item 3: the move, as a person runs it in the app (`openApp`) ──
const moveResult = () => document.querySelector('[data-msb="move-result"]');
/** The chip, then the Account dialog's Review… (§5): what opens the move from any page. */
async function reviewFromTheAccountDialog(): Promise<void> {
  await press(/^Signed in as/);
  const dialog = () => within(document.querySelector<HTMLElement>('[data-sf="account"]')!);
  await waitFor(() => dialog().getByRole('button', { name: 'Review…' }));
  await live(() => { fireEvent.click(dialog().getByRole('button', { name: 'Review…' })); });
}
/**
 * Tick every row (or only the row `only` names) and press Move (§7.3). `before` runs just before the click, `during` right after it, while the run is
 * under way; the result screen is left open (the browser copies go only at its Close, §7.5).
 */
async function moveEveryRow(
  { before, during, settle, only }: { before?: () => void; during?: () => Promise<void>; settle?: number; only?: RegExp } = {},
): Promise<void> {
  await waitFor(() => screen.getByRole('checkbox', { name: 'Select all' }));
  await live(() => { fireEvent.click(screen.getByRole('checkbox', { name: only ?? 'Select all' })); });
  await live(async () => {
    before?.();
    fireEvent.click(screen.getByRole('button', { name: /^Move \d+ projects?$/ }));
    await during?.();
  }, settle);
  await waitFor(() => expect(moveResult()).not.toBeNull());
}
/** The candidates line's Review… (§7.2, place 7; Projects only). */
async function reviewFromTheCandidatesLine(): Promise<void> {
  await waitFor(() => expect(document.querySelector('[data-msb="candidates-line"]')).not.toBeNull());
  const line = within(document.querySelector<HTMLElement>('[data-msb="candidates-line"]')!);
  await live(() => { fireEvent.click(line.getByRole('button', { name: 'Review…' })); });
}
/** Sign out by choice, from the chip's Account dialog (§8.1), waited for until the page is signed out. */
async function signOutFromTheChip(): Promise<void> {
  await press(/^Signed in as/);
  await press('Sign out', 300);
  await waitFor(() => screen.getByRole('button', { name: 'Sign in' }));
}
/** The result screen's Close, with or without Keep (§7.5), waited for until the dialog has gone. */
async function closeTheMove({ keep = false }: { keep?: boolean } = {}): Promise<void> {
  if (keep) await live(() => { fireEvent.click(screen.getByRole('checkbox', { name: /Keep a copy in this browser/ })); });
  await live(() => { fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!); });
  await waitFor(() => expect(document.querySelector('[data-msb="move-result"]')).toBeNull());
}
/** As the tests of the lock do: navigator.locks for one page (R-MSB-11: no fallback in the app). */
function locksFake() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request(name: string, _o: unknown, cb: () => Promise<unknown>) {
      const run = (tails.get(name) ?? Promise.resolve()).then(() => cb(), () => cb());
      tails.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

// ── What the browser and the account hold ───────────────────────────────────
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const names = (entries: { name: string }[] | null | undefined) => entries?.map((e) => e.name).sort() ?? null;
/** This browser's three stores, byte for byte (I4). */
const browserStores = () => ['msb:projects', 'msb:settings', 'msb:teamPool'].map((k) => localStorage.getItem(k));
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
  nav.path = '/';
  nav.replaces = [];
  h.auth.currentUser = null;
  Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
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
  // v0.50.0 (W7, REWRITE-MAP row 1): no storage mode (C§3.1, D1). A sign-in uses the account, and nothing of this browser
  // reaches it without a move (§1); signing out touches no store of this browser (C§8, I4).
  it('[A] rates and a team pool set up before the first project', async () => {
    await seedBrowser([]);
    await openApp(null, 'settings');
    await live(() => signIn(ADA));
    await settledAtHome();
    expect(isCloud).toBe(true);
    expect(inAccount(), 'the browser’s pool and rates never reached the account').toEqual({ projects: [], pool: null, rates: null });

    await press(/^Signed in as/);
    await press('Sign out');
    await waitFor(() => expect(h.session).toBeNull());
    await open(null);
    expect(inBrowser()).toEqual({ projects: null, pool: ['Ann'], rates: ANALYST });
    expect(localStorage.getItem('msb:storageMode'), 'never written').toBeNull();
    expect(h.reloads).toBe(0);
  });

  // v0.50.0 (W7, REWRITE-MAP table 2): the same, the person signed in at load (a restore with the hint) and out by
  // choice from the window. I4 as row 1.
  it('[A, control] the same, signed in at load', async () => {
    await seedBrowser([]);
    await open(ADA);
    expect(isCloud, 'precondition: the restore settled on the account').toBe(true);
    await signOut();
    await open(null);
    expect(inBrowser()).toEqual({ projects: null, pool: ['Ann'], rates: ANALYST });
    expect(localStorage.getItem('msb:storageMode'), 'never written').toBeNull();
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2, B23): the tab closes mid-move. The first create has landed; the second
  // never does. The record of the first is still `pending` (the run writes `moved` only at its end), so the next settle's
  // record pass completes it and takes its copy out of this browser on a fingerprint match, with no result screen (D21).
  // The others stay in this browser, offered again; the account holds the first once.
  it('[B] the tab closes after the first of three projects has moved', async () => {
    await seedBrowser([project('p1', 'One'), project('p2', 'Two'), project('p3', 'Three')]);
    const before = browserStores();
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    account.state.holdProjectWrites = 1;
    await waitFor(() => screen.getByRole('checkbox', { name: 'Select all' }));
    await live(() => { fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' })); });
    await live(() => { fireEvent.click(screen.getByRole('button', { name: /^Move \d+ projects?$/ })); });
    await waitFor(() => expect(inAccount().projects).toEqual(['One']));
    expect(browserStores(), 'the run itself changes nothing in this browser (I4)').toEqual(before);

    // The tab closes: its held write never lands, and the browser releases its locks.
    account.state.holdProjectWrites = null;
    Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
    await openApp(ADA, 'projects');
    await waitFor(() => expect(inBrowser().projects, 'the settle completed One and took its copy, on a fingerprint match')
      .toEqual(['Three', 'Two']));
    expect(moveResult(), 'no result screen for a resumed move (D21)').toBeNull();
    expect(inAccount().projects, 'One is in the account once').toEqual(['One']);
    expect(browserStores().slice(1), 'this browser\'s settings and pool stay (I4)').toEqual(before.slice(1));

    await signOutFromTheChip();
    expect(inBrowser()).toEqual({ projects: ['Three', 'Two'], pool: ['Ann'], rates: ANALYST });
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2): the move completes. The result screen replaces v0.49.3's toast; the copies
  // go at its Close, and nothing else does (I4).
  it('[B, control] the move completes: all three are in the account', async () => {
    await seedBrowser([project('p1', 'One'), project('p2', 'Two'), project('p3', 'Three')]);
    const before = browserStores();
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    expect(inAccount()).toEqual({ projects: ['One', 'Three', 'Two'], pool: ['Ann'], rates: ANALYST });
    expect(screen.getByText('Moved 3 projects into ada@example.com.')).toBeTruthy();
    expect(browserStores(), 'nothing leaves this browser before Close').toEqual(before);
    await closeTheMove();
    expect(inBrowser()).toEqual({ projects: [], pool: ['Ann'], rates: ANALYST });
  });

  // v0.50.0 (W7, REWRITE-MAP row 2): the stored mode is read by the boot only (§4.1); signed out always means this
  // browser.
  it('[C] a project made signed out while the stored mode said cloud', async () => {
    seedAccount([project('c1', 'In the account', ['cy'])]);
    localStorage.setItem('msb:storageMode', 'cloud'); // the boot is this seed's reader: it records the old mode
    await open(null);
    expect(localStorage.getItem(ACCT.oldMode), 'the boot read it').toBe('cloud');
    expect(isCloud).toBe(false);
    await repository.createProject(project('n1', 'Made signed out'));
    expect(inBrowser().projects).toEqual(['Made signed out']);

    await open(ADA);
    expect((await repository.getProjects()).map((p) => p.name)).toEqual(['In the account']);

    await signOut();
    await open(null);
    expect(inBrowser().projects).toEqual(['Made signed out']);
    expect(inAccount().projects).toEqual(['In the account']);
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2): another tab, signed out, makes a project while this tab's result screen is
  // open. Close re-reads this browser's list in one synchronous block and removes only the moved copy (§7.5).
  it('[D] a project another tab, signed out, makes after this tab’s move', async () => {
    await seedBrowser([project('p1', 'One')]);
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    const { createLocalStorageRepository } = await import('@/lib/storage/localStorage');
    await createLocalStorageRepository().createProject(project('p2', 'From the other tab'));
    await closeTheMove();
    await signOutFromTheChip();
    expect(inBrowser().projects).toEqual(['From the other tab']);
  });

  // v0.50.0 (W7, REWRITE-MAP table 2): the box keeps the focus up to the click. Signed out, what commits it is §4.6
  // step 0's own blur at the sign-in (then this browser's flush). Signed in, since item 2 Sign out is the Account
  // dialog's, and opening the dialog moves the focus to its title, which commits the box; §8's bounded flush then sends
  // it to the account (§8.1). Either way it is saved where it was typed, and nothing reloads (T9).
  it.each(['signed out', 'signed in'] as const)('[K10] %s: a threshold typed just before the session changes is saved where it was typed', async (who) => {
    seedAccount([]);
    await seedBrowser([]);
    const browserBefore = localStorage.getItem('msb:settings');
    await openApp(who === 'signed in' ? ADA : null, 'settings');
    await press(/^Dashboard Thresholds/);
    const box = screen.getByLabelText('Amber above (%)');
    await live(() => { box.focus(); fireEvent.change(box, { target: { value: '9' } }); });
    expect(document.activeElement, 'precondition: still focused').toBe(box);
    if (who === 'signed out') {
      await live(() => signIn(ADA));
      await settledAtHome();
      expect(stored('msb:settings').trafficLightThresholds.amberPercent).toBe(9);
      expect(settingsOf()!.trafficLightThresholds!.amberPercent, 'the account keeps its own').toBe(5);
    } else {
      // Item 2: Sign out is the Account dialog's (§5). Opening it moves the focus to its title, which commits the box.
      await press(/^Signed in as/);
      await press('Sign out');
      await waitFor(() => expect(h.session).toBeNull());
      expect(settingsOf()!.trafficLightThresholds!.amberPercent).toBe(9);
      expect(localStorage.getItem('msb:settings'), 'this browser’s settings unchanged (I4)').toBe(browserBefore);
      expect(nav.replaces).toContain('/');
    }
    expect(h.reloads).toBe(0);
  });

  // v0.50.0 (W7, REWRITE-MAP table 2): the Terms ending (endings.ts) keeps every store of this browser (I4), writes no
  // stored mode, and says why in the notices slot.
  it('the Terms check that signs a restored session out keeps it too', async () => {
    await seedBrowser([project('p1', 'One')]);
    account.set('users/ada', { tosVersion: 'an older edition' });
    const before = browserStores();
    await openApp(ADA, 'projects', { hint: false, acceptance: 'an older edition' });
    await waitFor(() => expect(h.session, 'the check signed them out').toBeNull());
    await waitFor(() => expect([...document.querySelectorAll('[data-msb="ending-notice"] p')].map((p) => p.textContent))
      .toEqual([termsSignOutNotice(APP_WORDS)]));
    expect(browserStores()).toEqual(before);
    expect(inBrowser()).toEqual({ projects: ['One'], pool: ['Ann'], rates: ANALYST });
    expect(localStorage.getItem('msb:storageMode'), 'never written').toBeNull();
    expect(h.reloads).toBe(0);
  });

  // v0.50.0 (W7, REWRITE-MAP row 3): there is no switch; the origin is written only while signed out (B21), so a
  // structural change made signed in never makes the account's uid this browser's origin.
  it('[M3] signing in and out never makes the account’s uid this browser’s origin', async () => {
    seedAccount([], settings({ Analyst: 100 })); // addPerson picks Analyst
    const origins: (string | null)[] = [];
    const poll = () => { origins.push(localStorage.getItem('msb:originRef')); };
    await openApp(ADA, 'team');
    poll();
    await addPerson('Bo');
    expect(inAccount().pool, 'precondition: the change was made in the account').toEqual(['Bo', 'Cy']);
    poll();
    await press(/^Signed in as/);
    await press('Sign out');
    await waitFor(() => expect(h.session).toBeNull());
    poll();
    await open(null);
    poll();
    expect(origins, 'never the uid').not.toContain('ada');
    expect((await repository.exportAll())._originRef).toBe(localStorage.getItem('msb-workspace-id'));
  });
});

describe('an upload keeps what the account has (R2, R3)', () => {
  // v0.50.0 item 3 (M7a; REWRITE-MAP row 5): the upload is the move (§7.4), whose merge appends only what the moved
  // projects use (R3). This browser's three stores keep the project until the result screen's Close (I4, §7.5).
  it('[F] the account’s rates and team pool survive a move from a browser that never set its own', async () => {
    seedAccount([project('c1', 'In the account', ['cy'])]);
    await open(null);
    await repository.createProject(project('p9', 'From this browser', []));
    const before = browserStores();
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await moveEveryRow();

    expect(inAccount()).toEqual({
      projects: ['From this browser', 'In the account'], pool: ['Cy'], rates: ENGINEER,
    });
    expect(browserStores(), 'the run itself changes nothing in this browser (I4)').toEqual(before);
    await closeTheMove();
    expect(inBrowser().projects, 'Close takes the moved copy out of this browser').toEqual([]);
    expect(browserStores().slice(1), 'and nothing else (I4)').toEqual(before.slice(1));
    await openApp(ADA, 'projects');
    expect((await costs())['In the account'], 'and its project costs what it did').toBe(33600);
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2, R2): a backup moved again arrives as a new project (D9). Its id equals an
  // account project's with other content, so it is listed "May already be in your account", uncounted (§7.6); ticked, it
  // is created under a minted id, and the live shared project is never looked up or written.
  it('[H] a backup moved again arrives as a new project; the live shared one is untouched', async () => {
    seedAccount([project('c1', 'Plan as backed up')]);
    await open(ADA);
    const { _teamSnapshot: _drop, ...backup } = (await repository.exportAll()).projects[0];
    void _drop;
    const later = { ...account.get('myscrumbudget_projects/c1')!, name: 'Later work', members: { ada: 'owner', bea: 'editor' } };
    account.set('myscrumbudget_projects/c1', later);
    await signOut();
    await open(null);
    await repository.createProject(backup); // a local import keeps the project's id

    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await waitFor(() => screen.getByText('May already be in your account'));
    account.state.projectGets.length = 0;
    await moveEveryRow();
    expect(account.get('myscrumbudget_projects/c1')).toEqual(later);
    expect(inAccount().projects).toEqual(['Later work', 'Plan as backed up']);
    expect(account.state.projectGets, 'the live project is never looked up by its id').not.toContain('c1');
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2): the same, through the move (R3 adds the rate the moved project uses).
  it('[K1] the account has rates and no people: the moved project costs what it did', async () => {
    seedAccount([], settings({ Engineer: 200 }), []);
    await seedBrowser([project('p1', 'New')]);
    expect(await costs()).toEqual({ New: 16800 });
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    await closeTheMove();
    expect(await costs()).toEqual({ New: 16800 });
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
  });

  // v0.50.0 item 3 (M7a; REWRITE-MAP row 6): the same, through the move. R3 reads the RAW document, so an absent field
  // is the account's own: only the fields the merge appends are written.
  it('[K2] the account has people and never saved its settings: its own project costs what it did', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])], null, [{ ...CY, role: 'BA' }]);
    await seedBrowser([project('p1', 'New')]);
    await openApp(ADA, 'projects');
    expect(await costs()).toEqual({ Existing: 12600 });
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    await closeTheMove();
    await openApp(ADA, 'projects');
    expect(await costs()).toEqual({ Existing: 12600, New: 16800 });
    expect(Object.keys(settingsOf()!).sort(), 'the absent settings stay absent; only what the merge appends is written')
      .toEqual(['laborRates', 'projectOrder', 'projectPrefs', 'projectPrefsSeed', 'schemaVersion', 'teamPool']);
  });

  // v0.50.0 item 3 (M7a; REWRITE-MAP row 7). CHANGED: the move runs signed in, so the Settings page under it edits the
  // ACCOUNT's settings (§1). The merge writes by mask and must not write over that edit (P15); this browser keeps its own.
  it.each([0, 25])('[K8] a discount rate changed %i ms into the first move goes to the account, and the merge keeps it', async (at) => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([project('p1', 'New')]);
    await openApp(ADA, 'settings');
    await reviewFromTheAccountDialog();
    account.state.roundTrip = () => sleep(30);
    await moveEveryRow({ during: async () => { await sleep(at); typeDiscount('4'); }, settle: 900 }); // past the 500 ms debounce
    expect(settingsOf()!.discountRateAnnual, 'the edit made during the move is in the account').toBe(0.04);
    expect(inAccount().rates, 'and the rates are merged').toEqual([...ENGINEER, ...ANALYST]);
    expect(stored('msb:settings').discountRateAnnual, 'this browser keeps its own (I4)').toBe(0.03);
    await closeTheMove();
    await openApp(ADA, 'projects');
    expect(await costs()).toEqual({ Existing: 33600, New: 16800 });
  });

  // v0.50.0 item 3 (M7a; REWRITE-MAP row 8). CHANGED: the move never changes storage under the page (signed in
  // throughout), so a box still focused when the move ends belongs to the account, and this browser is untouched.
  it('[Z1] a box still focused when the move ends is saved to the account, and this browser is untouched', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([project('p1', 'New')]);
    const before = browserStores();
    await openApp(ADA, 'settings');
    await press(/^Dashboard Thresholds/);
    await reviewFromTheAccountDialog();
    account.state.roundTrip = () => sleep(30);
    await moveEveryRow({
      during: async () => {
        await sleep(10);
        const box = screen.getByLabelText('Amber above (%)');
        box.focus();
        fireEvent.change(box, { target: { value: '9' } });
        // The SDK's listener reports the merge's committed write to this page (server-confirmed: a transaction's write
        // reaches it with hasPendingWrites false, measured on the emulator). This fake's listener answers once and
        // never again, so the case sends what the listener would, once the first pass has landed.
        await waitFor(() => expect(settingsOf()!.laborRates).toEqual([...ENGINEER, ...ANALYST]));
        const { cloudSyncBus } = await import('@/lib/firebase/cloudSyncBus');
        cloudSyncBus.emit('settings');
        cloudSyncBus.emit('teamPool');
      },
      settle: 900,
    });
    await closeTheMove();
    await waitFor(() => expect(settingsOf()!.trafficLightThresholds?.amberPercent, 'the threshold typed during the move is in the account').toBe(9));
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
    expect(browserStores().slice(1), 'this browser\'s settings and pool are byte-unchanged (I4)').toEqual(before.slice(1));
    await openApp(ADA, 'projects');
    expect(await costs()).toEqual({ Existing: 33600, New: 16800 });
  });

  // v0.50.0 item 3 (M7a; REWRITE-MAP row 9): a second move, beside a Settings edit made just before its click or while it
  // runs. The first move's `kept` record keeps its project from being offered again (§7.5–§7.6); the merge reads the raw
  // document after a flush, in two passes, so neither the added rate nor the edit is lost.
  it.each([
    ['still unsaved at the click', 0],
    ['made while the move runs', 25],
  ])('[K7] moving again beside a Settings edit %s: the added rate is still there at the end', async (_what, at) => {
    seedAccount([]);
    await seedBrowser([project('p1', 'New'), project('p2', 'Second')]);
    await openApp(ADA, 'settings');
    await reviewFromTheAccountDialog();
    await moveEveryRow({ only: /^New/ });
    await closeTheMove({ keep: true });
    await reviewFromTheAccountDialog();
    await waitFor(() => screen.getByRole('checkbox', { name: 'Select all' }));
    account.state.roundTrip = () => sleep(30);
    const edit = () => typeDiscount('4');
    await moveEveryRow({
      before: at === 0 ? edit : undefined,
      during: at > 0 ? async () => { await sleep(at); edit(); } : undefined,
      settle: 900,
    });
    expect(screen.getByText('Moved 1 project into ada@example.com.'), 'the kept copy was not offered again').toBeTruthy();
    expect(inAccount().rates).toEqual([...ENGINEER, ...ANALYST]);
    expect(settingsOf()!.discountRateAnnual, 'and so is the edit').toBe(0.04);
    expect(stored('msb:settings').discountRateAnnual, 'this browser keeps its own (I4)').toBe(0.03);
    await closeTheMove();
    expect(inAccount().projects).toEqual(['New', 'Second']);
    expect(await costs()).toEqual({ New: 16800, Second: 16800 });
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2): the move stops before its first project when the account's settings cannot
  // be merged. Signed in throughout (no mode to fall back to); this browser and the account are as they were (I4).
  it('a failed first move stops before its first project, and changes nothing in this browser or the account', async () => {
    seedAccount([], { ...settings({ Engineer: 200 }), laborRates: 'not a list' as never });
    await seedBrowser([project('p1', 'New')]);
    const browserBefore = browserStores();
    await openApp(ADA, 'projects');
    // Read once Projects has loaded and written its preference seed (`projectPrefsSeed`, `projectOrder`), which is not the move's.
    await waitFor(() => expect((settingsOf() as Record<string, unknown> | undefined)?.projectPrefsSeed).toBe(1));
    const before = structuredClone(settingsOf());
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    expect(screen.getByText("1 project couldn't be moved. It is still in this browser:")).toBeTruthy();
    expect(isCloud, 'still signed in to the account').toBe(true);
    expect(projectsOf(), 'it stops before its first project').toEqual([]);
    expect(settingsOf()).toEqual(before);
    await closeTheMove();
    expect(browserStores(), 'this browser is as it was (I4)').toEqual(browserBefore);
    expect(inBrowser()).toEqual({ projects: ['New'], pool: ['Ann'], rates: ANALYST });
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

describe('a sign-in on an open page starts it again on / from the account, with no reload (X2, §4.6)', () => {
  /**
   * v0.50.0 (W7): on Settings signed out, they type a discount rate into the box (still focused) and sign in before
   * the account has answered. §4.6: blur, this browser's waiting saves flushed to this browser, the gate (the body is
   * "Loading…", the page holds nothing), `replace('/')`; the page starts again from the account once it answers.
   */
  async function typeThenSignInBeforeTheAccountAnswers(): Promise<void> {
    expect(discountBox(), 'the page is open').toBeTruthy();
    let answer = () => {};
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    account.state.readTrip = () => answered;
    await live(() => { discountBox()!.focus(); typeDiscount('4'); });
    await live(() => signIn(ADA));
    await waitFor(() => expect(screen.getByText('Loading…')).toBeTruthy());
    expect(discountBox(), 'the gate is closed: no page holds this browser’s settings').toBeNull();
    await live(answer);
    await settledAtHome();
  }

  it('[C2] a sign-in on Settings: the page holds nothing of this browser’s, and its typed value stays here', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([project('p1', 'New')]);
    await openApp(null, 'settings');
    await typeThenSignInBeforeTheAccountAnswers();
    expect(inAccount()).toEqual({ projects: ['Existing'], pool: ['Cy'], rates: ENGINEER });
    expect(settingsOf()!.discountRateAnnual).toBe(0.03);
    expect(stored('msb:settings').discountRateAnnual, 'the typed value is in this browser (I4, B14)').toBe(0.04);
    expect(screen.getByText('Existing')).toBeTruthy();
    expect(screen.queryByText('New'), 'Projects shows the account’s list').toBeNull();
    expect(h.reloads).toBe(0);
  });

  it('[I1] an invitation link: no switch of storage, and the invitation’s own notice lives through the gate', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([]);
    sessionStorage.setItem('msb:invite-session', 'a token');
    await openApp(null, 'settings');
    const landed = browserStores();
    expect(isCloud, 'signed out, the link changes nothing').toBe(false);
    const invitation = () => screen.getAllByRole('status').map((e) => e.textContent ?? '').join(' | ');
    let answer = () => {};
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    account.state.readTrip = () => answered;
    await live(() => signIn(ADA));
    await waitFor(() => expect(screen.getByText('Loading…')).toBeTruthy());
    await waitFor(() => expect(invitation(), 'shown while the gate is closed').toContain('Verifying your invitation'));
    await live(answer);
    await settledAtHome();
    expect(invitation(), 'and after it opens').toContain('Verifying your invitation');
    expect(inAccount()).toEqual({ projects: ['Existing'], pool: ['Cy'], rates: ENGINEER });
    expect(browserStores(), 'this browser unchanged (I4)').toEqual(landed);
    expect(localStorage.getItem('msb:storageMode'), 'never written').toBeNull();
  });

  // E4 (Orch's H2): the value is in this browser AT THE GATE'S CLOSE, before its 500 ms debounce could have fired, so
  // it got there by §4.6's explicit flush (step 1); `cancelAll()` then drops the debounce (step 2). Without the explicit
  // flush the close finds 0.03 and the value never lands.
  it('a value still waiting to be saved goes where it was typed', async () => {
    seedAccount([project('c1', 'Existing', ['cy'])]);
    await seedBrowser([]);
    await openApp(null, 'settings');
    const { getSwitchGate } = await import('@/features/account/lib/sessionRuntime');
    let atClose: number | undefined;
    const stop = getSwitchGate().subscribe(() => {
      if (getSwitchGate().getState().closed && atClose === undefined) atClose = stored('msb:settings').discountRateAnnual;
    });
    await live(() => {
      typeDiscount('4');
      expect(stored('msb:settings').discountRateAnnual, 'still waiting').toBe(0.03);
      signIn(ADA);
    }, 0);
    await waitFor(() => expect(atClose, 'the gate closed').toBeDefined());
    stop();
    expect(atClose, 'flushed to this browser before the close').toBe(0.04);
    await settledAtHome();
    expect(stored('msb:settings').discountRateAnnual).toBe(0.04);
    expect(settingsOf()!.discountRateAnnual, 'the account keeps its own').toBe(0.03);
  });

  // Orch's ruling (amendment 1): one measured outcome. The Team page's "Member name" is the form's own state, committed
  // only by Add; §4.6 step 0's blur saves nothing, and `replace('/')` unmounts the page. So the typed name is DROPPED, a
  // visible change from v0.49.3 (which left it on screen): residual R-MSB-19.
  it('[control] a sign-in on the Team page changes no storage of this browser, and drops a name typed and not added (R-MSB-19)', async () => {
    seedAccount([]);
    await seedBrowser([]);
    await openApp(null, 'team');
    const before = browserStores();
    await live(() => { fireEvent.change(screen.getByPlaceholderText('Member name'), { target: { value: 'half ty' } }); });
    await live(() => signIn(ADA));
    await settledAtHome();
    expect(browserStores(), 'no store of this browser changed').toEqual(before);
    expect(screen.queryByDisplayValue('half ty'), 'not on screen').toBeNull();
    expect(inAccount().pool, 'nor in the account').toEqual(['Cy']);
    await go('team');
    expect(screen.getByPlaceholderText('Member name'), 'the Team page starts empty').toHaveValue('');
  });
});

describe('the question before an upload has a third answer (R2)', () => {
  // v0.50.0 item 3 (M7a; REWRITE-MAP row 10): there is no "Use Cloud" question; signing in IS using the account. A move
  // closed with Keep leaves a `kept` record, so ada is not offered Plan again (§7.6); bea has no record, so Plan is a
  // candidate for her, and nothing reaches her account unless she ticks it. The run's two surfaces stand in for v0.49.3's
  // two (the window and the Settings section).
  it.each(['the Account dialog', 'the candidates line'] as const)('[K6] Review… from %s: a move kept, then two more sign-ins, leave one project in the account', async (from) => {
    await seedBrowser([project('p1', 'Plan')]);
    await openApp(ADA, 'projects');
    if (from === 'the Account dialog') await reviewFromTheAccountDialog();
    else await reviewFromTheCandidatesLine();
    await moveEveryRow();
    await closeTheMove({ keep: true });

    for (let n = 2; n <= 3; n++) {
      await signOutFromTheChip();
      signIn(ADA);
      await settledAtHome();
      await press(/^Signed in as/);
      const dialog = within(document.querySelector<HTMLElement>('[data-sf="account"]')!);
      await waitFor(() => dialog.getByRole('button', { name: 'Sign out' }));
      expect(dialog.queryByRole('button', { name: 'Review…' }), `sign-in ${n}: the kept copy is not offered`).toBeNull();
      expect(document.querySelector('[data-msb="candidates-line"]'), `sign-in ${n}: no candidates line`).toBeNull();
      await live(() => { fireEvent.keyDown(document.querySelector('[data-sf="account"]')!, { key: 'Escape' }); });
    }
    expect(inAccount().projects).toEqual(['Plan']);
    expect(inBrowser(), 'this browser keeps Plan, its pool and rates (I4)').toEqual({ projects: ['Plan'], pool: ['Ann'], rates: ANALYST });

    await signOutFromTheChip();
    signIn(person('bea'));
    await waitFor(() => screen.getByRole('button', { name: /^Signed in as bea/ }));
    await ready('projects');
    await waitFor(() => expect(document.querySelector('[data-msb="candidates-line"]')?.textContent, 'Plan is offered to bea')
      .toContain("This browser has 1 project that isn't in your account."));
    expect(inAccount('bea'), 'a second person’s account stays empty: Plan is offered, not written')
      .toEqual({ projects: [], pool: null, rates: null });
  });
});

describe('Clear Local Data removes only what the account has (R4)', () => {
  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2, R4 → Close): an unreadable entry is never listed or moved (§7.3), and
  // Close removes only the moved copy; the people and rates stay (I4).
  it('[G] an entry that could not be read was never moved, so it stays, with the people and rates', async () => {
    await seedBrowser([project('p1', 'One')]);
    localStorage.setItem('msb:projects', JSON.stringify([...stored('msb:projects'), { name: 'Damaged but there' }]));
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    expect(screen.getByText('Moved 1 project into ada@example.com.')).toBeTruthy();
    await closeTheMove();
    expect(inBrowser()).toEqual({ projects: ['Damaged but there'], pool: ['Ann'], rates: ANALYST });
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2, R4 → Close): Close never takes the people or rates, so another tab's
  // project costs what it did.
  it('[M7] a project another tab made meanwhile keeps the people and rates it is priced with', async () => {
    await seedBrowser([project('p1', 'One')]);
    await openApp(ADA, 'projects');
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    const { createLocalStorageRepository } = await import('@/lib/storage/localStorage');
    await createLocalStorageRepository().createProject(project('p3', 'Three'));
    await closeTheMove();
    expect(await localCosts()).toEqual({ Three: 16800 });
  });

  // v0.50.0 item 3 (M7b; REWRITE-MAP table 2, R4 → Close). CHANGED from v0.49.3, whose Clear Local Data also removed
  // the pool, settings, log and origin: Close removes every moved copy and nothing else (C.2, §7.5, I4), with no reload.
  it('[control] Close removes every moved copy, and nothing else', async () => {
    await seedBrowser([project('p1', 'One')]);
    await openApp(ADA, 'projects');
    // Read once the page has loaded: the local migration's export gives a browser with no origin the workspace id at its
    // first load (pre-existing; SPEC §14, "the migration's side effects"), and this seed never loaded the app.
    const keep = ['msb:settings', 'msb:teamPool', 'msb:originRef', 'msb:changeLog'].map((k) => localStorage.getItem(k));
    await reviewFromTheAccountDialog();
    await moveEveryRow();
    await closeTheMove();
    expect(inBrowser()).toEqual({ projects: [], pool: ['Ann'], rates: ANALYST });
    expect(['msb:settings', 'msb:teamPool', 'msb:originRef', 'msb:changeLog'].map((k) => localStorage.getItem(k)),
      'the pool, settings, log and origin are byte-unchanged').toEqual(keep);
    expect(h.reloads, 'no reload (T9)').toBe(0);
  });
});
