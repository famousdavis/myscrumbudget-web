// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The open project page after a Leave (A-01, v0.47.6, Orch-A01 R3).
 *
 * After a Leave the projects listener emits, the page re-reads the project, and
 * that read is REFUSED (the reader is no longer a member). Without the
 * just-left marker the page toasts "Failed to load project. Please check your
 * connection." beside "You left …". Measured on the emulator (2026-12-05): the
 * listener's snapshot landed ~18 ms AFTER the Leave's promise resolved; that is
 * a timing, not a guarantee, so BOTH orders are tested.
 *
 * ⚠️ [FALSIFY-AFTER]: at b2764cb `LeaveProjectControl` does not exist and this
 * file cannot import. The two refusal-reporting tests at the bottom pin what is
 * DELIBERATELY UNCHANGED: an owner removing you is still reported as before.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import type { Project } from '@/types/domain';

const PROJECT = {
  id: 'p1', name: 'Probe', startDate: '2026-01-01', endDate: '2026-12-31',
  reforecasts: [], activeReforecastId: '',
} as unknown as Project;

const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
const getProject = vi.fn();
const saveProject = vi.fn(async () => {});
const globalToasts: string[] = [];

// ⚠️ ONE STABLE OBJECT: a fresh repository per render re-runs useProject's load
// effect every render (the v0.37.0 identity-stability note) and eats the queued
// read results.
const REPO = { repository: { getProject, saveProject }, isCloud: true };
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => REPO }));
vi.mock('@/components/Toast', () => ({
  addToastGlobal: (message: string) => { globalToasts.push(message); },
  useToast: () => ({ addToast: () => {} }),
}));
let resolveLeave: (r: { ok: true } | { ok: false; reason: string }) => void = () => {};
vi.mock('@/lib/firebase/invitations', () => ({
  leaveProject: () => new Promise((res) => { resolveLeave = res; }),
}));

const { useProject } = await import('../useProject');
const { LeaveProjectControl } = await import('@/features/projects/components/LeaveProjectControl');
const { cloudSyncBus } = await import('@/lib/firebase/cloudSyncBus');
const { unmarkLeaving } = await import('@/lib/firebase/leftProjects');

function Host() {
  const { project, flush, updateProject } = useProject('p1');
  return (
    <div>
      <span data-testid="name">{project?.name ?? 'none'}</span>
      <button type="button" onClick={() => updateProject((p) => ({ ...p, name: 'Edited' }))}>edit</button>
      <LeaveProjectControl projectId="p1" projectName="Probe" uid="e1" flushPendingSave={flush} onLeft={() => {}} />
    </div>
  );
}

async function mountLoaded() {
  getProject.mockResolvedValueOnce(PROJECT);
  render(<Host />);
  await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Probe'));
}

async function clickLeaveAndConfirm() {
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Leave project' })); });
  const buttons = screen.getAllByRole('button', { name: 'Leave project' });
  await act(async () => { fireEvent.click(buttons[buttons.length - 1]); });
}

/** The listener's emit after the document leaves the membership query. */
async function listenerFiresAndReadIsRefused() {
  getProject.mockRejectedValueOnce(denied());
  await act(async () => { cloudSyncBus.emit('projects'); });
  await act(async () => { await Promise.resolve(); });
}

const FALSE_TOAST = 'Failed to load project. Please check your connection.';

beforeEach(() => {
  getProject.mockReset();
  saveProject.mockClear();
  globalToasts.length = 0;
  unmarkLeaving('p1');
});

describe('a refused re-read during or after a Leave is quiet', () => {
  it('[FALSIFY-AFTER] order A: the refused read lands while the Leave is still in flight', async () => {
    await mountLoaded();
    await clickLeaveAndConfirm();
    await listenerFiresAndReadIsRefused();
    await act(async () => { resolveLeave({ ok: true }); });
    expect(globalToasts).not.toContain(FALSE_TOAST);
    expect(screen.getByTestId('name'), 'the page keeps what it showed until it navigates').toHaveTextContent('Probe');
  });

  it('[FALSIFY-AFTER] order B: the refused read lands after the Leave resolved', async () => {
    await mountLoaded();
    await clickLeaveAndConfirm();
    await act(async () => { resolveLeave({ ok: true }); });
    await listenerFiresAndReadIsRefused();
    expect(globalToasts).not.toContain(FALSE_TOAST);
  });
});

describe('deliberately unchanged: a removal you did not ask for is still reported', () => {
  it('[REGRESSION] with no Leave, a refused re-read toasts as before (an owner removed you)', async () => {
    await mountLoaded();
    await listenerFiresAndReadIsRefused();
    expect(globalToasts).toContain(FALSE_TOAST);
  });

  it('a loaded project, then a refused re-read: the page no longer shows it, and the refusal toast shows as before (D1)', async () => {
    // v0.50.0 keeps a loaded project on a later failed read (§6.1), but not on a REFUSAL: the reader lost access, and a
    // copy kept on screen would take edits that cannot land (Orch's D1 ruling on `useProject.readFailed`).
    await mountLoaded();
    await listenerFiresAndReadIsRefused();
    expect(screen.getByTestId('name'), 'a refused re-read clears the open project').toHaveTextContent('none');
    expect(globalToasts).toContain(FALSE_TOAST);
  });

  it('[FALSIFY-AFTER] after a REFUSED Leave the marker is cleared, so a later refused read toasts as before', async () => {
    await mountLoaded();
    await clickLeaveAndConfirm();
    await act(async () => { resolveLeave({ ok: false, reason: 'the server refused it' }); });
    await listenerFiresAndReadIsRefused();
    expect(globalToasts).toContain(FALSE_TOAST);
  });
});

describe('pending saves, through the REAL useProject and pending-save registry (Orch-A01 R1)', () => {
  it('[FALSIFY-AFTER] a REFUSED Leave loses nothing: the edit queued before it is written while still a member', async () => {
    await mountLoaded();
    // An edit 500 ms debounce has not written yet — what the click on Leave
    // itself produces when it blurs a field.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'edit' })); });
    expect(saveProject, 'precondition: the edit is still pending').not.toHaveBeenCalled();
    await clickLeaveAndConfirm();
    await act(async () => { resolveLeave({ ok: false, reason: 'the server refused it' }); });
    expect(saveProject).toHaveBeenCalledTimes(1);
    expect((saveProject.mock.calls[0] as unknown as [Project])[0].name).toBe('Edited');
  });

  it('[FALSIFY-AFTER] after a successful Leave nothing more is written for the project', async () => {
    await mountLoaded();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'edit' })); });
    await clickLeaveAndConfirm();
    await act(async () => { resolveLeave({ ok: true }); });
    const before = saveProject.mock.calls.length;
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); });
    expect(saveProject.mock.calls.length, 'no save after the Leave').toBe(before);
  });
});
