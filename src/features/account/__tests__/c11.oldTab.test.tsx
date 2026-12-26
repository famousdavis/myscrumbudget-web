// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * C11's old tab (SPEC §16 [E4]; C11-PLAN `4af16e07…`; RULING-C11-ROUTE: William's "Narrow" route).
 *
 * A v0.49.3 tab stays open while v0.50.0 loads beside it, in one jsdom window. The old tab runs v0.49.3's OWN code from
 * `testdata/v0.49.3/` (byte for byte, `c11.oldTree.guard.test.ts`): its `AuthProvider` with a child that renders nothing,
 * as its layout mounts it. The new tab is v0.50.0's real providers and frame. Each case drives v0.50.0 through one
 * ending (by choice, Terms, elsewhere, a change of person) or a move, and the old tab hears it the only way it can:
 * through auth's reports (C11-PLAN §1). Asserted: after the new tab starts to load, the old tab writes no `msb:acct:*` key
 * (either store) and none of `msb:projects`, `msb:settings`, `msb:teamPool`.
 *
 * - **The write log.** `Storage.prototype` is wrapped; each call records the first stack frame that is not this file's
 *   recorder or `node_modules`: under `testdata/v0.49.3/` it is the old tab, under `src/` the new one. Controls below.
 * - **Auth across tabs** is this file's broadcaster: one list of listeners for both trees, standing for Firebase's shared
 *   persistence. `signOut` notifies before it resolves (E7).
 * - **R-MSB-1's append, as a model:** the old Projects page is not mounted, so the test calls v0.49.3's own
 *   `appendToChangeLog` with an archive's entry, in cloud mode, after the new tab's first load. That is what the old
 *   page's Archive did.
 * - **Not covered** (C11-PLAN §5; the ruling): v0.49.3's pages (Projects, a project, Settings, Team) are not mounted; by
 *   reading they learn of an ending only through `AuthProvider`, and their writes come from the person's own actions,
 *   which the drive does not make. One window is not two tabs: `window.location`, focus and the DOM are shared, and no
 *   `storage` event passes between the trees.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Project } from '@/types/domain';
import { createFakeFirestore } from '@/test/fakeFirestore';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { ACCT, LEGACY } from '@/features/account/lib/keys';

const h = vi.hoisted(() => {
  const state = {
    fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
    auth: { currentUser: null as null | { uid: string } },
    session: null as unknown,
    listeners: new Set<(user: unknown) => void>(),
    toasts: [] as string[],
    reloads: 0,
    /** A document (`users/bea`) whose `getDoc` fails; the new tab's Terms check reads with `getDocFromServer` instead. */
    unreadable: null as null | string,
    /** One auth report, heard by both tabs in the order they subscribed. */
    report(user: unknown) {
      state.session = user;
      state.auth.currentUser = user as { uid: string } | null;
      for (const l of [...state.listeners]) l(user);
    },
    subscribe(callback: (user: unknown) => void) {
      state.listeners.add(callback);
      queueMicrotask(() => { callback(state.session); });
      return () => { state.listeners.delete(callback); };
    },
  };
  return state;
});
h.fire = createFakeFirestore();
const account = h.fire;

vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore: create } = await import('@/test/fakeFirestore');
  h.fire ??= create();
  const { sdk } = h.fire;
  type Ref = Parameters<typeof sdk.getDoc>[0];
  return {
    ...sdk,
    getDoc: async (ref: Ref) => {
      if (`${ref.col}/${ref.id}` === h.unreadable) throw Object.assign(new Error('offline'), { code: 'unavailable' });
      return sdk.getDoc(ref);
    },
  };
});
// v0.50.0's config and auth wrapper.
vi.mock('@/lib/firebase/config', () => ({
  app: {}, db: {}, auth: h.auth, functions: null, isFirebaseAvailable: true, replaceFirestore: () => ({}),
}));
vi.mock('@/lib/firebase/auth', () => ({
  subscribeToAuth: (callback: (user: unknown) => void) => h.subscribe(callback),
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
}));
// v0.49.3's config, by its own path (its wrapper, `lib/firebase/auth.ts`, runs as it is, over the SDK below).
vi.mock('../../../../testdata/v0.49.3/src/lib/firebase/config', () => ({
  app: {}, db: {}, auth: h.auth, functions: null, isFirebaseAvailable: true,
}));
// The SDK both trees import: one broadcaster. As the SDK does, the listeners hear null before signOut() resolves.
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, callback: (user: unknown) => void) => h.subscribe(callback),
  signOut: async () => { h.report(null); },
  signInWithPopup: vi.fn(),
  GoogleAuthProvider: class {},
  OAuthProvider: class { setCustomParameters() {} },
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({ claimPendingInvitationsAndNotify: vi.fn() }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (message: string) => { h.toasts.push(message); } }),
  addToastGlobal: (message: string) => { h.toasts.push(message); },
}));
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
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

vi.setConfig({ testTimeout: 30000 });

const OLD = '../../../../testdata/v0.49.3/src';
const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** Renders while work runs, as a browser does (keepWork's `live`). */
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

// ── The write log ────────────────────────────────────────────────────────────────────────────────────────────────
type Tree = 'old' | 'new' | 'test' | 'other';
interface Access { by: Tree; op: 'set' | 'remove' | 'clear' | 'get'; store: 'local' | 'session'; key: string | null; value?: string }
let log: Access[] = [];

/**
 * The tree whose code made this call: the first frame outside this file (the recorder and the test's own steps) and
 * outside packages. Only this file's frames: the test itself wrote it.
 */
function whoCalled(): Tree {
  let sawThisFile = false;
  for (const line of (new Error().stack ?? '').split('\n').slice(1)) {
    if (line.includes('c11.oldTab.test')) { sawThisFile = true; continue; }
    if (line.includes('node_modules') || line.includes('node:internal')) continue;
    if (line.includes('/testdata/v0.49.3/')) return 'old';
    if (line.includes('/src/')) return 'new';
  }
  return sawThisFile ? 'test' : 'other';
}
function storeOf(s: Storage): 'local' | 'session' { return s === sessionStorage ? 'session' : 'local'; }

function recordStorage(): void {
  const real = {
    set: Storage.prototype.setItem, remove: Storage.prototype.removeItem,
    clear: Storage.prototype.clear, get: Storage.prototype.getItem,
  };
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function recordStorageSet(this: Storage, k: string, v: string) {
    log.push({ by: whoCalled(), op: 'set', store: storeOf(this), key: k, value: v });
    return real.set.call(this, k, v);
  });
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function recordStorageRemove(this: Storage, k: string) {
    log.push({ by: whoCalled(), op: 'remove', store: storeOf(this), key: k });
    return real.remove.call(this, k);
  });
  vi.spyOn(Storage.prototype, 'clear').mockImplementation(function recordStorageClear(this: Storage) {
    log.push({ by: whoCalled(), op: 'clear', store: storeOf(this), key: null });
    return real.clear.call(this);
  });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function recordStorageGet(this: Storage, k: string) {
    log.push({ by: whoCalled(), op: 'get', store: storeOf(this), key: k });
    return real.get.call(this, k);
  });
}

const STORES = ['msb:projects', 'msb:settings', 'msb:teamPool'];
/** The old tab's writes to the places it must never touch: any `msb:acct:` key in either store, and the three stores. */
function forbidden(entries: Access[]): string[] {
  return entries
    .filter((e) => e.by === 'old' && e.op !== 'get')
    .filter((e) => e.op === 'clear' || (e.key !== null && (e.key.startsWith('msb:acct:') || STORES.includes(e.key))))
    .map((e) => `${e.store}:${e.op}:${e.key}`);
}
const writesBy = (tree: Tree, entries: Access[]) => entries.filter((e) => e.by === tree && e.op !== 'get');
const has = (entries: Access[], op: Access['op'], key: string) => entries.some((e) => e.op === op && e.key === key);
/** v0.50.0's reads of a retired key after the boot's last write (`msb:acct:boot`). */
function legacyReadsAfterBoot(): string[] {
  const boot = log.findIndex((e) => e.by === 'new' && e.op === 'set' && e.key === ACCT.boot);
  const retired: string[] = Object.values(LEGACY);
  return log.slice(boot + 1).filter((e) => e.by === 'new' && e.op === 'get' && retired.includes(e.key ?? '')).map((e) => e.key!);
}

// ── The two tabs ─────────────────────────────────────────────────────────────────────────────────────────────────
const person = (uid: string) => ({ uid, displayName: uid, email: `${uid}@example.com`, providerData: [{ providerId: 'google.com' }] });
const ADA = person('ada');
const BEA = person('bea');

let oldFingerprint: { appendToChangeLog: (entry: { op: string; entity: string; id?: string }) => void };

/** The v0.49.3 tab, open first: its AuthProvider and a child that renders nothing, settled for the session in place. */
async function openOldTab(): Promise<void> {
  const { AuthProvider } = await import(/* @vite-ignore */ `${OLD}/components/AuthProvider`);
  oldFingerprint = await import(/* @vite-ignore */ `${OLD}/lib/storage/fingerprint`);
  const container = document.body.appendChild(document.createElement('div'));
  container.dataset.tab = 'v0.49.3';
  const Nothing = () => null;
  await live(() => { render(<AuthProvider><Nothing /></AuthProvider>, { container }); }, 100);
}

/** One first load of v0.50.0 beside it: the real providers and frame, on Projects (keepWork's `openApp`). */
async function openNewTab({ acceptance = TOS_VERSION }: { acceptance?: string } = {}): Promise<void> {
  localStorage.setItem('spert_tos_accepted_version', acceptance);
  nav.path = '/';
  const { AuthProvider } = await import('@/components/AuthProvider');
  const { MigrationProvider } = await import('@/components/MigrationGuard');
  const { RepositoryProvider } = await import('@/components/RepositoryProvider');
  const { AppShell } = await import('@/components/AppShell');
  const { default: ProjectsPage } = await import('@/app/page');
  const container = document.body.appendChild(document.createElement('div'));
  container.dataset.tab = 'v0.50.0';
  await live(() => {
    render(
      <AuthProvider><MigrationProvider><RepositoryProvider><AppShell><ProjectsPage /></AppShell></RepositoryProvider></MigrationProvider></AuthProvider>,
      { container },
    );
  });
}
const newTab = () => within(document.querySelector<HTMLElement>('[data-tab="v0.50.0"]')!);
const press = async (name: string | RegExp, settle?: number) => {
  await waitFor(() => newTab().getByRole('button', { name }));
  await live(() => { fireEvent.click(newTab().getByRole('button', { name })); }, settle);
};
const signedIn = (uid: string) => waitFor(() => newTab().getByRole('button', { name: new RegExp(`^Signed in as ${uid}`) }));
const signedOut = () => waitFor(() => newTab().getByRole('button', { name: 'Sign in' }));

function locksFake() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request: (name: string, _o: unknown, step: () => Promise<unknown>) => {
      const run = (tails.get(name) ?? Promise.resolve()).then(() => step());
      tails.set(name, run.catch(() => {}));
      return run;
    },
  };
}

function project(id: string, name: string): Project {
  return {
    id, name, startDate: '2027-01-01', endDate: '2027-01-31', activeReforecastId: 'rf',
    reforecasts: [{
      id: 'rf', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', reforecastDate: '2026-12-01',
      startDate: '2027-01-01', endDate: '2027-01-31', productivityWindows: [], actualCost: 0, baselineBudget: 1000,
      assignments: [{ id: 'a-ann', poolMemberId: 'ann' }],
      allocations: [{ memberId: 'a-ann', month: '2027-01', allocation: 1 }],
    }],
  };
}

type OldMode = 'cloud' | 'local';
/** v0.49.3's own edition (its `tosConstants.ts`): an OLD version to this build, and it stays when a new edition comes. */
const V0493_TERMS = '10-26-2026';
/** A v0.49.3 browser: the mode, Ada's acceptance, a workspace id and a project of its own; Ada has one in the account. */
function seedV0493(mode: OldMode): void {
  localStorage.setItem('msb:version', JSON.stringify('0.16.0'));
  localStorage.setItem('msb:storageMode', mode);
  localStorage.setItem('spert_tos_accepted_version', V0493_TERMS);
  localStorage.setItem('msb-workspace-id', 'ws-1');
  localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Lantern')]));
  localStorage.setItem('msb:teamPool', JSON.stringify([{ id: 'ann', name: 'Ann', role: 'Analyst' }]));
  localStorage.setItem('msb:settings', JSON.stringify({
    discountRateAnnual: 0.03, laborRates: [{ role: 'Analyst', hourlyRate: 100 }], holidays: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
  }));
  if (mode === 'cloud') {
    localStorage.setItem('msb:originRef', 'ada');
    localStorage.setItem('msb:changeLog', JSON.stringify([{ t: 1, op: 'create', entity: 'project', id: 'acct-1' }]));
  }
  const { id, ...data } = project('acct-1', 'Cloud One');
  account.set(`myscrumbudget_projects/${id}`, {
    ...data, owner: 'ada', members: { ada: 'owner' }, _teamSnapshot: {}, _costSnapshot: null,
    _originRef: 'ada', _changeLog: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    schemaVersion: 2,
  });
}

/** Both tabs open, Ada signed in; returns where the new tab's load starts in the log. */
async function bothTabs(mode: OldMode, { acceptance = TOS_VERSION }: { acceptance?: string } = {}): Promise<number> {
  seedV0493(mode);
  h.session = ADA;
  await openOldTab();
  await waitFor(() => expect(account.get('users/ada'), 'the old tab settled Ada (its acceptance record)').toBeDefined());
  if (acceptance !== TOS_VERSION) {
    // Terms changed since: this browser's acceptance and the account's record are an older edition.
    account.set('users/ada', { tosVersion: acceptance });
  }
  const start = log.length;
  await openNewTab({ acceptance });
  return start;
}

const ARCHIVE = { op: 'archive', entity: 'project', id: 'acct-1' };

let realLocation: Location;
beforeEach(() => {
  vi.resetModules();
  account.reset();
  localStorage.clear();
  sessionStorage.clear();
  h.listeners.clear();
  h.session = null;
  h.auth.currentUser = null;
  h.toasts.length = 0;
  h.reloads = 0;
  h.unreadable = null;
  nav.path = '/';
  nav.replaces = [];
  log = [];
  Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  realLocation = window.location;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, href: 'http://localhost/', search: '', pathname: '/', hash: '', reload: () => { h.reloads += 1; } },
  });
  recordStorage();
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

describe('C11: a v0.49.3 tab beside v0.50.0 never touches msb:acct:* or the three stores (SPEC §16 [E4])', () => {
  describe('controls', () => {
    it('the log attributes each tree: the old tab’s write is "old", the new boot’s write is "new"', async () => {
      seedV0493('cloud');
      await openOldTab();
      const start = log.length;
      oldFingerprint.appendToChangeLog(ARCHIVE);
      expect(log.slice(start).filter((e) => e.op === 'set').map((e) => `${e.by}:${e.key}`)).toEqual(['old:msb:changeLog']);
      await openNewTab();
      expect(log.find((e) => e.op === 'set' && e.key === ACCT.boot)?.by).toBe('new');
    });

    it('the check reports an old-tab write to an msb:acct: key in either store, or to a store; not a new-tab one', () => {
      const entries: Access[] = [
        { by: 'old', op: 'set', store: 'local', key: 'msb:acct:x' },
        { by: 'old', op: 'remove', store: 'session', key: 'msb:acct:y' },
        { by: 'old', op: 'set', store: 'local', key: 'msb:projects' },
        { by: 'old', op: 'clear', store: 'local', key: null },
        { by: 'new', op: 'set', store: 'local', key: 'msb:acct:z' },
        { by: 'old', op: 'set', store: 'local', key: 'msb:storageMode' },
        { by: 'old', op: 'get', store: 'local', key: 'msb:acct:hint' },
      ];
      expect(forbidden(entries)).toEqual(['local:set:msb:acct:x', 'session:remove:msb:acct:y', 'local:set:msb:projects', 'local:clear:null']);
    });

    it('with no old tab, v0.50.0’s first load leaves no change log: the boot sets the cloud log aside', async () => {
      seedV0493('cloud');
      h.session = ADA;
      await openNewTab();
      await signedIn('ada');
      expect(localStorage.getItem('msb:changeLog')).toBeNull();
      expect(localStorage.getItem(LEGACY.mode), 'the first load keeps the mode key (P8)').toBe('cloud');
    });
  });

  type Ending = 'by choice' | 'Terms' | 'elsewhere' | 'a change of person' | 'a move';
  const ENDINGS: Ending[] = ['by choice', 'Terms', 'elsewhere', 'a change of person', 'a move'];
  const NULL_ENDINGS: Ending[] = ['by choice', 'Terms', 'elsewhere'];

  async function drive(ending: Ending): Promise<void> {
    if (ending === 'by choice') {
      await press(/^Signed in as/);
      await press('Sign out', 300);
      await signedOut();
    } else if (ending === 'Terms') {
      await waitFor(() => expect(h.session, 'the new tab’s Terms check signed Ada out').toBeNull());
      await signedOut();
    } else if (ending === 'elsewhere') {
      await live(() => { h.report(null); });
      await signedOut();
    } else if (ending === 'a change of person') {
      // Bea accepted the current edition, which v0.49.3 does not know. It lets her in only when it cannot read her
      // record, and only then do both tabs hold her; what it does when it can is the next two cases.
      h.unreadable = 'users/bea';
      localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
      await live(() => { h.report(BEA); });
      await signedIn('bea');
    } else {
      await press(/^Signed in as/);
      const dialog = () => within(document.querySelector<HTMLElement>('[data-sf="account"]')!);
      await waitFor(() => dialog().getByRole('button', { name: 'Review…' }));
      await live(() => { fireEvent.click(dialog().getByRole('button', { name: 'Review…' })); });
      await waitFor(() => screen.getByRole('checkbox', { name: 'Select all' }));
      await live(() => { fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' })); });
      await live(() => { fireEvent.click(screen.getByRole('button', { name: /^Move \d+ projects?$/ })); });
      await waitFor(() => expect(document.querySelector('[data-msb="move-result"]')).not.toBeNull());
      await live(() => { fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!); });
      await waitFor(() => expect(document.querySelector('[data-msb="move-result"]')).toBeNull());
    }
    await sleep(150); // the old tab's passive path awaits a flush, then signs out
  }

  describe.each(['cloud', 'local'] as OldMode[])('the old tab in %s mode, Ada signed in', (mode) => {
    it.each(ENDINGS)('%s', async (ending) => {
      const start = await bothTabs(mode, ending === 'Terms' ? { acceptance: V0493_TERMS } : {});
      if (ending !== 'Terms') await signedIn('ada');

      if (mode === 'cloud' && ending !== 'Terms') {
        // R-MSB-1, the model: the old page's Archive appends the account's operation to this browser's log.
        const before = log.length;
        oldFingerprint.appendToChangeLog(ARCHIVE);
        expect(writesBy('old', log.slice(before)).map((e) => e.key), 'R-MSB-1: the old tab appends to msb:changeLog')
          .toEqual(['msb:changeLog']);
        expect(JSON.parse(localStorage.getItem('msb:changeLog')!), 'R-MSB-1: the account’s archive is in this browser’s log')
          .toEqual([expect.objectContaining(ARCHIVE)]);
      }

      const driveStart = ending === 'Terms' ? start : log.length; // Terms ends the session during the new tab's load
      await drive(ending);
      const after = log.slice(start);

      expect(forbidden(after), 'the old tab never touches msb:acct:* or the three stores').toEqual([]);
      expect(legacyReadsAfterBoot(), 'v0.50.0 reads no retired key after the boot').toEqual([]);

      const old = writesBy('old', log.slice(driveStart)); // what the old tab did in answer to the ending or the move
      if (NULL_ENDINGS.includes(ending)) {
        expect(has(old, 'remove', 'spert_tos_accepted_version'), 'control: the old tab’s passive path ran (the acceptance)').toBe(true);
        expect(old.some((e) => e.op === 'set' && e.key === LEGACY.mode && e.value === 'local'), 'control: … (the mode set to local)').toBe(true);
        expect(h.reloads, 'control: … (one reload of the old tab)').toBe(1);
        if (mode === 'cloud') {
          expect(has(old, 'remove', 'msb:changeLog') && has(old, 'remove', 'msb:originRef'),
            'R-MSB-1’s bound: the old cloud tab removes the log and origin, because the mode still reads cloud').toBe(true);
          expect(localStorage.getItem('msb:changeLog'), 'the appended entry is gone').toBeNull();
        }
      } else if (ending === 'a change of person') {
        expect(h.reloads, 'a change of person reloads nothing').toBe(0);
      } else {
        expect(old, 'during a move the old tab writes nothing').toEqual([]);
        expect(h.reloads).toBe(0);
      }
    });

    // Since v0.50.2 the two builds hold different editions, and an old tab can end the new tab's session: it signs out
    // a person with no record of its own edition, and for one who has such a record it writes its edition back into this
    // browser's acceptance, so the new tab asks again. No acceptance of the new Terms is recorded (an old tab can write
    // one of its own edition), and this browser's projects stay. v0.49.3 reloads itself after a sign-out. A v0.50.1 tab
    // never does, so it can sign the same person out after each new sign-in until it is reloaded or closed (found in
    // review; not run here). The changelog's "reload it" is for this.
    it.each([
      ['no record', null],
      ['a record of the October 26, 2026 editions', { tosVersion: V0493_TERMS }],
    ])('a change of person to someone with %s: the old tab costs them the sign-in, and touches no store', async (_name, record) => {
      const start = await bothTabs(mode);
      await signedIn('ada');
      if (record) account.set('users/bea', record);
      localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
      await live(() => { h.report(BEA); });
      await waitFor(() => expect(h.session, 'Bea is signed out').toBeNull());
      await signedOut();
      await sleep(150);
      expect(forbidden(log.slice(start))).toEqual([]);
      expect(JSON.parse(localStorage.getItem('msb:projects')!), 'this browser’s project is still here').toHaveLength(1);
      expect(account.get('users/bea') ?? null, 'no acceptance of the new Terms is recorded for her').toEqual(record);
    });
  });
});
