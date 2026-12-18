// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Leave on the dashboard tile (A-01 follow-up, v0.47.7).
 *
 * For a cloud member who is not the project's `owner` FIELD, the tile's Delete
 * becomes Leave, and it runs v0.47.6's existing Leave: the same confirmation,
 * the same write, "You left “‹name›”.", and a refusal that stays on screen until
 * dismissed. Owners and local mode keep Delete (local mode: page.test.tsx).
 *
 * The repository is the REAL localStorage one with `getProjectsWithOwners`
 * swapped for a version whose ownership map the test controls: the list read is
 * the one thing local storage cannot express. `leaveProject` (the Firestore
 * transaction) is mocked; its own tests are invitations.leaveProject.test.ts.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import DashboardPage from '../page';
import { ToastProvider } from '@/components/Toast';
import type { Project } from '@/types/domain';
import { register, registerKeyed } from '@/lib/storage/pendingSaveRegistry';
import { isLeaving } from '@/lib/firebase/leftProjects';
import { clearStoredKeys } from '@/test/clearStoredKeys';

type Ownership = Record<string, { ownerUid: string | null; role: string | null }>;

const { repo, state, leaveProjectMock } = await vi.hoisted(async () => {
  const { createLocalStorageRepository } = await import('@/lib/storage/localStorage');
  const local = createLocalStorageRepository();
  const state = { ownership: {} as Record<string, { ownerUid: string | null; role: string | null }> };
  const repo = {
    ...local,
    async getProjectsWithOwners() {
      return { projects: await local.getProjects(), ownership: { ...state.ownership } };
    },
  };
  return { repo, state, leaveProjectMock: vi.fn() };
});
vi.mock('@/components/RepositoryProvider', () => {
  const value = { repository: repo, isCloud: true };
  return { useRepository: () => value };
});
vi.mock('@/components/AuthProvider', () => {
  const value = { user: { uid: 'me' } };
  return { useAuth: () => value };
});
vi.mock('@/lib/firebase/invitations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/firebase/invitations')>()),
  leaveProject: leaveProjectMock,
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: unknown; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>
      {children}
    </a>
  ),
}));

function makeProject(id: string, name: string): Project {
  return {
    id,
    name,
    startDate: '2026-06-15',
    endDate: '2027-07-15',
    activeReforecastId: 'rf-1',
    reforecasts: [
      {
        id: 'rf-1',
        name: 'Baseline',
        createdAt: '2026-06-01T00:00:00Z',
        startDate: '2026-06-15',
        endDate: '2027-07-15',
        reforecastDate: '2026-06-01',
        assignments: [],
        allocations: [],
        productivityWindows: [],
        actualCost: 0,
        baselineBudget: 100000,
      },
    ],
  };
}

function renderDashboard() {
  return render(
    <ToastProvider>
      <DashboardPage />
    </ToastProvider>,
  );
}

function cardFor(name: string): HTMLElement {
  const card = screen.getByRole('heading', { name: new RegExp(name) }).closest('[draggable]');
  if (!card) throw new Error(`no card for "${name}"`);
  return card as HTMLElement;
}

const OWNERSHIP: Ownership = {
  'p-own': { ownerUid: 'me', role: 'owner' },
  'p-mem': { ownerUid: 'alice', role: 'editor' },
  'p-view': { ownerUid: 'alice', role: 'viewer' },
  // A member given the ROLE 'owner' without being the owner FIELD: the rules
  // let them remove their own key, so they are offered Leave (v0.47.6).
  'p-roleowner': { ownerUid: 'alice', role: 'owner' },
};

beforeEach(async () => {
  localStorage.clear();
  clearStoredKeys();
  leaveProjectMock.mockReset();
  state.ownership = { ...OWNERSHIP };
  await repo.saveProject(makeProject('p-own', 'Mine'));
  await repo.saveProject(makeProject('p-mem', 'Mars'));
  await repo.saveProject(makeProject('p-view', 'Venus'));
  await repo.saveProject(makeProject('p-roleowner', 'Juno'));
});

async function openLeave(name: string) {
  renderDashboard();
  await waitFor(() => expect(screen.getByText(name)).toBeInTheDocument());
  const leave = within(cardFor(name)).getByRole('button', { name: 'Leave project' });
  fireEvent.click(leave);
  return leave;
}

describe('which tiles offer Leave (cloud mode)', () => {
  it('[FAILS-TODAY] an editor’s and a viewer’s tile has Leave and no Delete; the owner’s has Delete and no Leave', async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Mars')).toBeInTheDocument());
    for (const name of ['Mars', 'Venus']) {
      const card = within(cardFor(name));
      expect(card.queryByRole('button', { name: 'Leave project' }), `${name}: Leave`).not.toBeNull();
      expect(card.queryByRole('button', { name: 'Delete project' }), `${name}: no Delete`).toBeNull();
    }
    const mine = within(cardFor('Mine'));
    expect(mine.queryByRole('button', { name: 'Delete project' }), 'owner: Delete').not.toBeNull();
    expect(mine.queryByRole('button', { name: 'Leave project' }), 'owner: no Leave').toBeNull();
  });

  it("[FAILS-TODAY] the gate is the owner FIELD, not the role: a member with the role 'owner' who is not the owner gets Leave", async () => {
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Juno')).toBeInTheDocument());
    const juno = within(cardFor('Juno'));
    expect(juno.queryByRole('button', { name: 'Leave project' })).not.toBeNull();
    expect(juno.queryByRole('button', { name: 'Delete project' })).toBeNull();
  });

  it('[REGRESSION] a project the list did not report an owner for keeps Delete (nothing is offered on a guess)', async () => {
    state.ownership = { 'p-own': OWNERSHIP['p-own'] };
    renderDashboard();
    await waitFor(() => expect(screen.getByText('Mars')).toBeInTheDocument());
    expect(within(cardFor('Mars')).queryByRole('button', { name: 'Leave project' })).toBeNull();
    expect(within(cardFor('Mars')).queryByRole('button', { name: 'Delete project' })).not.toBeNull();
  });
});

describe('leaving from the tile runs the existing Leave', () => {
  it('[FAILS-TODAY] the same confirmation words; Cancel writes nothing and returns focus to that tile’s Leave', async () => {
    const leave = await openLeave('Mars');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Leave this project?')).toBeInTheDocument();
    expect(within(dialog).getByText(
      'You will no longer see “Mars” or be able to open it. Its owner can add you back at any time, without asking you.',
    )).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Leave project' })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(leaveProjectMock).not.toHaveBeenCalled();
    expect(document.activeElement, 'focus is back on Mars’s Leave').toBe(leave);
  });

  it('[FAILS-TODAY] confirm: flush, THEN cancel the project’s pending saves, THEN the write; then the notice, the tile goes, focus to <body>', async () => {
    const calls: string[] = [];
    const unregister = register(() => {}, async () => { calls.push('flush'); });
    const unregisterKeyed = registerKeyed('p-mem', () => { calls.push('cancel p-mem'); });
    leaveProjectMock.mockImplementation(async (id: string, uid: string) => {
      calls.push(`leave ${id} ${uid}`);
      // What the server does: the reader is no longer a member, so the list
      // stops returning the project.
      await repo.deleteProject(id);
      delete state.ownership[id];
      return { ok: true };
    });
    try {
      await openLeave('Mars');
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: 'Leave project' }));

      await waitFor(() => expect(screen.getByText('You left “Mars”.')).toBeInTheDocument());
      expect(calls).toEqual(['flush', 'cancel p-mem', 'leave p-mem me']);
      await waitFor(() => expect(screen.queryByText('Mars')).toBeNull());
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(document.activeElement, 'as after a Delete').toBe(document.body);
    } finally {
      unregister();
      unregisterKeyed();
    }
  });

  it('[FAILS-TODAY] a refusal stays on screen until dismissed, loses nothing, and returns focus to that tile’s Leave', async () => {
    leaveProjectMock.mockResolvedValue({ ok: false, reason: 'the server refused it' });
    const leave = await openLeave('Mars');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave project' }));

    const refusal = await screen.findByText('You couldn’t leave “Mars”: the server refused it. Nothing was changed.');
    const refusalDialog = refusal.closest('[role="dialog"]') as HTMLElement;
    expect(refusalDialog, 'a dialog, not a 4-second toast').not.toBeNull();
    expect(isLeaving('p-mem'), 'the just-left marker is cleared again').toBe(false);
    expect(screen.getByText('Mars'), 'the tile stays').toBeInTheDocument();
    expect(screen.queryByText('You left “Mars”.')).toBeNull();

    fireEvent.click(within(refusalDialog).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement, 'focus is back on Mars’s Leave').toBe(leave);
  });
});
