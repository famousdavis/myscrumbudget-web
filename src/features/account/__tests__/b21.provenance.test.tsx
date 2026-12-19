// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * B21 (the SPEC's §16, by name): a signed-in structural operation leaves this browser's workspace reconciliation token
 * (`msb:originRef`) and export pipeline diagnostics (`msb:changeLog`) byte-equal. Signed in, each is recorded in that
 * sign-in's own diagnostics, `msb:acct:session:{uid}` (A.2).
 *
 * Found in the build (RULING-W7-msb7 R2): until v0.50.0's `provenance.ts`, every call site below wrote this browser's
 * pair whatever the session.
 *
 * REAL: AuthProvider, RepositoryProvider and its gate, the session store, the account repository over the storing
 * Firestore fake, and every hook and page that records an operation: `useProjects` (create, clone, archive, unarchive,
 * delete), `useTeamPool` (add, archive, unarchive, delete), `useReforecast` (create, productivity window add and remove,
 * rename, historical costs, delete), the Settings page's role rename (through its own table), and the JSON import's
 * Apply (`applyImportMerge`). FAKED: the auth and Firestore SDKs, toasts, the router.
 *
 * ⚠️ The control is the point of the pair: signed out, the very same operations MUST write this browser's pair, or the
 * signed-in assertion could pass because nothing was recorded anywhere.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import type { PoolMember, Project, Settings, AppState } from '@/types/domain';
import type { Repository } from '@/lib/storage/repository';
import { createFakeFirestore } from '@/test/fakeFirestore';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { ACCT, sessionKey } from '@/features/account/lib/keys';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  auth: { currentUser: null as null | { uid: string } },
  listener: null as null | ((user: unknown) => void),
  session: null as unknown,
}));
h.fire = createFakeFirestore();
const account = h.fire;

vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore: create } = await import('@/test/fakeFirestore');
  h.fire ??= create();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({
  app: {}, db: {}, auth: h.auth, functions: null, isFirebaseAvailable: true, replaceFirestore: () => ({}),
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
vi.mock('firebase/auth', () => ({
  signOut: async () => { h.auth.currentUser = null; h.session = null; h.listener?.(null); },
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({ claimPendingInvitationsAndNotify: vi.fn() }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: () => {} }),
  addToastGlobal: () => {},
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => '/settings',
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));

vi.setConfig({ testTimeout: 30000 });

const ADA = { uid: 'ada', displayName: 'Ada', email: 'ada@example.com', providerData: [{ providerId: 'google.com' }] };
const ORIGIN = 'msb:originRef';
const LOG = 'msb:changeLog';

const SETTINGS: Settings = {
  discountRateAnnual: 0.03,
  laborRates: [{ role: 'Analyst', hourlyRate: 100 }],
  holidays: [],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
};
const ANN: PoolMember = { id: 'ann', name: 'Ann', role: 'Analyst' };
function project(id: string, name: string): Project {
  return {
    id, name, startDate: '2027-01-01', endDate: '2027-03-31', activeReforecastId: 'rf',
    reforecasts: [{
      id: 'rf', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', reforecastDate: '2026-12-01',
      startDate: '2027-01-01', endDate: '2027-03-31', productivityWindows: [], actualCost: 0, baselineBudget: 1000,
      assignments: [{ id: 'a-ann', poolMemberId: 'ann' }],
      allocations: [{ memberId: 'a-ann', month: '2027-01', allocation: 1 }],
    }],
  };
}

type Api = {
  repository: Repository;
  uid: string | null;
  projects: ReturnType<typeof import('@/features/projects/hooks/useProjects').useProjects>;
  pool: ReturnType<typeof import('@/features/team/hooks/useTeamPool').useTeamPool>;
  one: ReturnType<typeof import('@/features/projects/hooks/useProject').useProject>;
  rf: ReturnType<typeof import('@/features/reforecast/hooks/useReforecast').useReforecast>;
};
let api: Api;

/** One page load: a fresh module graph, signed in as Ada (a restore with the hint) or signed out. */
async function open(user: typeof ADA | null): Promise<void> {
  cleanup();
  vi.resetModules();
  h.session = user;
  account.state.uid = user?.uid ?? null;
  if (user) {
    localStorage.setItem('spert_tos_accepted_version', TOS_VERSION);
    localStorage.setItem(ACCT.hint, '1');
  }
  const { AuthProvider } = await import('@/components/AuthProvider');
  const { RepositoryProvider, RepositoryGate, useRepository } = await import('@/components/RepositoryProvider');
  const { useProjects } = await import('@/features/projects/hooks/useProjects');
  const { useTeamPool } = await import('@/features/team/hooks/useTeamPool');
  const { useProject } = await import('@/features/projects/hooks/useProject');
  const { useReforecast } = await import('@/features/reforecast/hooks/useReforecast');
  const { default: SettingsPage } = await import('@/app/settings/page');
  function Probe() {
    const { repository, uid } = useRepository();
    const projects = useProjects();
    const pool = useTeamPool();
    const one = useProject('p1');
    const rf = useReforecast({ project: one.project, updateProject: one.updateProject });
    api = { repository, uid, projects, pool, one, rf };
    return null;
  }
  await act(async () => {
    render(<AuthProvider><RepositoryProvider><RepositoryGate><Probe /><SettingsPage /></RepositoryGate></RepositoryProvider></AuthProvider>);
  });
  await waitFor(() => {
    expect(api.uid).toBe(user?.uid ?? null);
    expect(api.one.project?.id).toBe('p1');
    expect(api.pool.pool.length).toBeGreaterThan(0);
  });
  await waitFor(() => screen.getByLabelText('Annual Discount Rate (%)'));
}

async function seedAccount(): Promise<void> {
  account.set('myscrumbudget_settings/ada', { ...SETTINGS, schemaVersion: 2, teamPool: [ANN] });
  const { id, ...data } = project('p1', 'One');
  account.set(`myscrumbudget_projects/${id}`, {
    ...data, owner: 'ada', members: { ada: 'owner' }, _teamSnapshot: {}, _costSnapshot: null,
    _originRef: 'ada', _changeLog: [], createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z', schemaVersion: 2,
  });
}

async function seedBrowser(): Promise<void> {
  const { createLocalStorageRepository } = await import('@/lib/storage/localStorage');
  const local = createLocalStorageRepository();
  await local.saveSettings(SETTINGS);
  await local.saveTeamPool([ANN]);
  await local.createProject(project('p1', 'One'));
}

/**
 * Every recording call site, in order. Returns the operations each one records, as `op entity`, in that order.
 */
async function everyOperation(): Promise<string[]> {
  // useProjects
  let made: Project | undefined;
  await act(async () => {
    made = await api.projects.createProject({ name: 'Two', startDate: '2027-01-01', endDate: '2027-03-31', baselineBudget: 500 });
  });
  let copy: Project | null = null;
  await act(async () => { copy = await api.projects.cloneProject('p1'); });
  await act(async () => { await api.projects.archiveProject(made!.id); });
  await act(async () => { await api.projects.unarchiveProject(made!.id); });
  await act(async () => { await api.projects.deleteProject(copy!.id); });
  // useTeamPool
  let bo: PoolMember | null = null;
  act(() => { bo = api.pool.addPoolMember('Bo', 'Analyst'); });
  act(() => { api.pool.archivePoolMember(bo!.id); });
  act(() => { api.pool.unarchivePoolMember(bo!.id); });
  await act(async () => { await api.pool.deletePoolMember(bo!.id); });
  // useReforecast, on the open project
  act(() => { api.rf.createReforecast('Second', 'rf'); });
  act(() => { api.rf.addProductivityWindow('2027-01-04', '2027-01-08', 0.5); });
  const windowId = api.one.project!.reforecasts.find((r) => r.id === api.one.project!.activeReforecastId)!
    .productivityWindows[0].id;
  act(() => { api.rf.removeProductivityWindow(windowId); });
  act(() => { api.rf.updateName('Second, renamed'); });
  act(() => { api.rf.updateHistoricalCosts([{ month: '2027-01', cost: 10, hours: 0 }]); });
  const second = api.one.project!.activeReforecastId!;
  act(() => { api.rf.deleteReforecast(second); });
  // The Settings page's role rename, through its own table
  fireEvent.click(screen.getByRole('button', { name: /Labor Rate Table/i }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
  fireEvent.change(
    screen.getAllByRole('textbox').find((e) => (e as HTMLInputElement).name === 'editLaborRoleName')!,
    { target: { value: 'Analyst II' } },
  );
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });
  await waitFor(() => expect(screen.getByText('Analyst II')).toBeDefined());
  // The JSON import's Apply
  const { buildMergePreview, applyImportMerge } = await import('@/lib/utils/importUtils');
  const incoming: AppState = {
    version: '0.16.0', msbExportKind: 'dataset', settings: SETTINGS, teamPool: [ANN], projects: [project('imp', 'Imported')],
  };
  const existing = await api.repository.getProjects();
  const preview = buildMergePreview(incoming, existing, api.uid ? 'cloud' : 'local', SETTINGS, [ANN], { settings: false, teamPool: false });
  await act(async () => { await applyImportMerge({ ...preview, decisions: { imp: 'add' } }, api.repository); });

  return [
    'add project', 'add project', 'archive project', 'unarchive project', 'delete project',
    'add pool-member', 'update pool-member', 'update pool-member', 'delete pool-member',
    'add reforecast', 'add productivity-window', 'delete productivity-window', 'update reforecast', 'update reforecast',
    'delete reforecast',
    'update pool-member',
    'import dataset',
  ];
}

const ops = (raw: string | null) => (JSON.parse(raw ?? '[]') as { op: string; entity: string }[]).map((e) => `${e.op} ${e.entity}`);

beforeEach(() => {
  account.reset();
  localStorage.clear();
  sessionStorage.clear();
  h.auth.currentUser = null;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('B21: a signed-in structural operation leaves this browser’s workspace reconciliation token and export pipeline diagnostics byte-equal (SPEC §16)', () => {
  it.each([
    ['absent', null, null],
    ['present', 'browser-origin', JSON.stringify([{ t: 1, op: 'add', entity: 'project', id: 'mine' }])],
  ])('signed in, this browser’s pair %s: every call site records in the sign-in’s own diagnostics, nothing here', async (_label, origin, log) => {
    await seedAccount();
    if (origin !== null) localStorage.setItem(ORIGIN, origin);
    if (log !== null) localStorage.setItem(LOG, log);
    await open(ADA);
    // Read once the page has loaded (seat 11's lesson): a load-time write is not this test's subject.
    const before = { origin: localStorage.getItem(ORIGIN), log: localStorage.getItem(LOG) };
    expect(before, 'the load wrote nothing to the pair').toEqual({ origin, log });

    const expected = await everyOperation();

    expect(localStorage.getItem(ORIGIN), 'this browser’s workspace reconciliation token').toBe(before.origin);
    expect(localStorage.getItem(LOG), 'this browser’s export pipeline diagnostics').toBe(before.log);
    expect(ops(localStorage.getItem(sessionKey('ada'))), 'the sign-in’s own diagnostics').toEqual(expected);
    // A.2, end to end: a signed-in export carries exactly these, and nothing of this browser's.
    let exported: AppState | undefined;
    await act(async () => { exported = await api.repository.exportAll(); });
    expect(ops(JSON.stringify(exported!._changeLog)), 'the signed-in export’s diagnostics').toEqual(expected);
    expect([exported!._originRef, exported!._storageRef]).toEqual(['ada', 'ada']);
  });

  it('control: signed out, the same operations write this browser’s pair, and no session record', async () => {
    await seedBrowser();
    localStorage.removeItem(ORIGIN);
    localStorage.removeItem(LOG);
    await open(null);
    const workspace = localStorage.getItem('msb-workspace-id');

    const expected = await everyOperation();

    expect(localStorage.getItem(ORIGIN), 'the first add set the token').toBe(workspace ?? localStorage.getItem('msb-workspace-id'));
    expect(localStorage.getItem(ORIGIN)).toBeTruthy();
    expect(ops(localStorage.getItem(LOG))).toEqual(expected);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('msb:acct:session:')), 'no session record').toEqual([]);
  });
});
