// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What the project's page and its dashboard tile show when the project's stored rates lack a role.
 *
 * REAL: both pages, their hooks, the Firestore repository (over the storing fake) and the cost engine. Stood in for: the
 * router, the repository's provider, the signed-in person, and the sharing section, which is not about cost.
 *
 * Ada owns the project and has a rate for every role. Bo is a member with rates of his own, which must never be used.
 * The stored rates hold Developer only; Bob, a Tester, is assigned too. One person full time in January 2027 is 168 hours.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { PoolMember } from '@/types/domain';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  context: { repository: null as unknown, isCloud: true, uid: null as string | null },
  toasts: [] as string[],
}));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: null, functions: null, isFirebaseAvailable: false }));
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => h.context }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: { uid: h.context.uid }, loading: false }) }));
vi.mock('@/features/projects/components/BulkSharingSection', () => ({ BulkSharingSection: () => null }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (m: string) => { h.toasts.push(m); } }), addToastGlobal: (m: string) => { h.toasts.push(m); },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => '/projects/p1' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: unknown; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
}));

import ProjectPage from '../[id]/page';
import DashboardPage from '../../page';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import type { Repository } from '@/lib/storage/repository';

const fire = () => h.fire!;
const PATH = 'myscrumbudget_projects/p1';
const ANN: PoolMember = { id: 'ann', name: 'Ann', role: 'Developer' };
const BOB: PoolMember = { id: 'bob', name: 'Bob', role: 'Tester' };
const CY: PoolMember = { id: 'cy', name: 'Cy', role: 'Analyst' };
const DEV = { role: 'Developer', hourlyRate: 100 };
const TEST = { role: 'Tester', hourlyRate: 90 };
const COUNT_LINE = "1 team member's role has no labor rate, so they are costed at $0.";

const ALL_PRICED = '$31,920'; // 168 h x ($100 + $90)
const DEVELOPER_ONLY = '$16,800'; // 168 h x $100

function seed(stored: unknown[] = [DEV], people: PoolMember[] = [ANN, BOB]) {
  const settings = { discountRateAnnual: 0.04, holidays: [], schemaVersion: 2, projectPrefsSeed: 1, projectOrder: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 } };
  fire().set('myscrumbudget_settings/ada', {
    ...settings, teamPool: [ANN, BOB, CY], laborRates: [DEV, TEST, { role: 'Analyst', hourlyRate: 80 }],
  });
  fire().set('myscrumbudget_settings/bo', {
    ...settings, teamPool: [], laborRates: [{ role: 'Developer', hourlyRate: 1 }, { role: 'Tester', hourlyRate: 7 }],
  });
  fire().set(PATH, {
    name: 'Lantern Example', startDate: '2027-01-01', endDate: '2027-01-31', activeReforecastId: 'rf',
    owner: 'ada', members: { ada: 'owner', bo: 'editor' }, schemaVersion: 2, createdAt: '2026-12-01T00:00:00.000Z',
    _teamSnapshot: Object.fromEntries(people.map((m) => [m.id, { name: m.name, role: m.role }])),
    _costSnapshot: { laborRates: stored, holidays: [], discountRateAnnual: 0.04 },
    reforecasts: [{
      id: 'rf', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', reforecastDate: '2026-12-01',
      startDate: '2027-01-01', endDate: '2027-01-31', productivityWindows: [], actualCost: 0, baselineBudget: 50000,
      assignments: people.map((m) => ({ id: `as-${m.id}`, poolMemberId: m.id })),
      allocations: people.map((m) => ({ memberId: `as-${m.id}`, month: '2027-01', allocation: 1 })),
    }],
  });
}

const params = Object.assign(Promise.resolve({ id: 'p1' }), { status: 'fulfilled', value: { id: 'p1' } });
function signIn(uid: string, over: Partial<Repository> = {}) {
  fire().state.uid = uid;
  h.context = { repository: { ...createFirestoreRepository(uid), ...over }, isCloud: true, uid };
}
/** The page's EAC tile, once it has a figure. */
async function pageEac(): Promise<string> {
  let text = '';
  await waitFor(() => {
    text = document.querySelector('[title="Estimate at Completion (EAC)"]')?.textContent ?? '';
    expect(text).toMatch(/\$\d/);
  });
  return text;
}
async function tileText(): Promise<string> {
  render(<DashboardPage />);
  let text = '';
  await waitFor(() => {
    text = screen.getByRole('heading', { name: /Lantern Example/ }).closest('[draggable]')?.textContent ?? '';
    expect(text).toContain('EAC:');
  });
  return text;
}
const storedRates = () => (fire().get(PATH)!._costSnapshot as { laborRates: unknown[] }).laborRates;
async function assignCy() {
  fireEvent.click(await screen.findByRole('button', { name: '+ Add member' }));
  fireEvent.change(await screen.findByLabelText('Add team member to reforecast'), { target: { value: 'cy' } });
  return screen.findByText('(Analyst)');
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  fire().reset();
  h.toasts.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

/** Keeps the stored rates as seeded, so a test sees the screen before the refresh reaches them. */
const NO_REFRESH: Partial<Repository> = { refreshStoredRates: () => new Promise<void>(() => {}) };

describe('a role the stored rates lack', () => {
  it('[FAILS-TODAY] the owner\'s page prices it at the owner\'s own rate, with no "no labor rate" line', async () => {
    seed(); signIn('ada', NO_REFRESH);
    render(<ProjectPage params={params} />);
    expect(await pageEac()).toContain(ALL_PRICED);
    expect(screen.queryByText(COUNT_LINE)).toBeNull();
  });

  it('[FAILS-TODAY] the owner\'s tile shows the same figure as the owner\'s page', async () => {
    seed(); signIn('ada', NO_REFRESH);
    expect(await tileText()).toContain(ALL_PRICED);
  });

  it('[FAILS-TODAY] a person the owner assigns on the page has a rate at once', async () => {
    seed([DEV], [ANN]); signIn('ada', NO_REFRESH);
    render(<ProjectPage params={params} />);
    await pageEac();
    const role = await assignCy();
    expect(role.className).not.toContain('text-red-600');
    expect(screen.queryByText(COUNT_LINE)).toBeNull();
  });

  it('[REGRESSION] a member\'s page costs it at $0 and says so; the member\'s own rate is not used', async () => {
    seed(); signIn('bo');
    render(<ProjectPage params={params} />);
    expect(await pageEac()).toContain(DEVELOPER_ONLY);
    expect(screen.getByText(COUNT_LINE)).toBeInTheDocument();
    expect(screen.getByText('(Tester)').className).toContain('text-red-600');
  });

  it('[REGRESSION] a member\'s tile shows the same figure as the member\'s page', async () => {
    seed(); signIn('bo');
    expect(await tileText()).toContain(DEVELOPER_ONLY);
  });

  it('[FAILS-TODAY] when the project stores no rates at all, a member still gets the line', async () => {
    seed([], [BOB]); signIn('bo');
    render(<ProjectPage params={params} />);
    await pageEac();
    expect(screen.getByText(COUNT_LINE)).toBeInTheDocument();
  });
});

describe('opening the project\'s page', () => {
  it('[FAILS-TODAY] as the owner brings the stored rates up to date, and the member then sees the owner\'s figure', async () => {
    seed([DEV, { role: 'Idle Role', hourlyRate: 543.21 }]); signIn('ada');
    const view = render(<ProjectPage params={params} />);
    expect(await pageEac()).toContain(ALL_PRICED);
    await waitFor(() => expect(storedRates()).toEqual([DEV, TEST]));
    view.unmount();

    signIn('bo');
    render(<ProjectPage params={params} />);
    expect(await pageEac()).toContain(ALL_PRICED);
  });

  it('[FAILS-TODAY] as the owner asks once, however often the project changes on the page', async () => {
    const refreshStoredRates = vi.fn(async () => {});
    seed([DEV], [ANN]); signIn('ada', { refreshStoredRates });
    render(<ProjectPage params={params} />);
    await pageEac();
    await assignCy();
    await settle();
    expect(refreshStoredRates.mock.calls).toEqual([['p1']]);
  });

  it('[FALSIFY-AFTER] as a member changes nothing and does not ask', async () => {
    const refreshStoredRates = vi.fn(async () => {});
    seed([DEV, TEST, { role: 'Idle Role', hourlyRate: 543.21 }]); signIn('bo', { refreshStoredRates });
    const doc = fire().get(PATH);
    render(<ProjectPage params={params} />);
    await pageEac();
    await settle();
    expect(refreshStoredRates).not.toHaveBeenCalled();
    expect(fire().get(PATH)).toBe(doc);
  });

  it('[FAILS-TODAY] a refresh that fails says nothing, and the next opening tries again', async () => {
    // A plain function, not `vi.fn`: a spy listens to the promise it returns, which would hide an unhandled rejection.
    let asked = 0;
    const refreshStoredRates = async () => { asked += 1; throw Object.assign(new Error('offline'), { code: 'unavailable' }); };
    const unhandled: unknown[] = [];
    const note = (reason: unknown) => { unhandled.push(reason); };
    process.on('unhandledRejection', note);
    try {
      seed(); signIn('ada', { refreshStoredRates });
      const view = render(<ProjectPage params={params} />);
      expect(await pageEac()).toContain(ALL_PRICED);
      await settle();
      expect([asked, h.toasts, unhandled]).toEqual([1, [], []]);
      view.unmount();
      render(<ProjectPage params={params} />);
      await pageEac();
      await settle();
      expect([asked, h.toasts, unhandled]).toEqual([2, [], []]);
    } finally {
      process.off('unhandledRejection', note);
    }
  });
});
