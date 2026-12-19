// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Leave project, through the real sharing section (A-01, v0.47.6).
 *
 * ⚠️ EVERY ABSENCE HERE IS PAIRED WITH A PRESENCE IN THE SAME TEST. "Not offered
 * to the owner" and "not in local mode" are true at b2764cb, where no Leave
 * button exists for anyone; on their own they could never fail. Each test first
 * shows the button to someone who should have it (that half fails at b2764cb on
 * a real "Unable to find … Leave project"), then shows its absence for the case
 * named. Do not split them.
 *
 * Mocks both `getProjectMembers` (what b2764cb's component calls) and
 * `getProjectSharing` (what v0.47.6 calls), so the same file runs at both. It
 * imports nothing that b2764cb lacks, so at b2764cb it fails on assertions, not
 * at load. The just-left marker is pinned in `useProject.leaving.test.tsx`.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, act, cleanup } from '@testing-library/react';
import type { ProjectMember } from '@/lib/firebase/sharing';

let repoIsCloud = true;
let currentUid = 'e1';
let ownerUid: string | null = 'o1';
let members: ProjectMember[] = [];
const order: string[] = [];
const toasts: { message: string; variant: string }[] = [];
const repoDelete = vi.fn();
const removeCollaborator = vi.fn();
let leaveResult: { ok: true } | { ok: false; reason: string } = { ok: true };
const leaveSpy = vi.fn();

const m = (uid: string, role: ProjectMember['role']): ProjectMember =>
  ({ uid, role, email: `${uid}@example.com`, displayName: uid.toUpperCase() });

vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: {}, functions: {}, app: null, isFirebaseAvailable: false }));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ user: { uid: currentUid } }) }));
vi.mock('@/components/RepositoryProvider', () => ({
  useRepository: () => ({ isCloud: repoIsCloud, repository: { deleteProject: repoDelete } }),
}));
vi.mock('@/lib/firebase/sharing', () => ({
  getProjectMembers: async () => members,
  getProjectSharing: async () => ({ ownerUid, members }),
}));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (message: string, variant: string) => { toasts.push({ message, variant }); } }),
}));
vi.mock('@/lib/firebase/invitations', () => ({
  listPendingInvites: async () => [],
  removeCollaborator: (...a: unknown[]) => removeCollaborator(...a),
  callSendInvitationEmail: async () => ({ added: [], invited: [], failed: [] }),
  callRevokeInvite: async () => {},
  callResendInvite: async () => {},
  mapInvitationError: () => 'mapped',
  leaveProject: async (...a: unknown[]) => { order.push('leave'); leaveSpy(...a); return leaveResult; },
}));
vi.mock('@/lib/storage/pendingSaveRegistry', async () => {
  const actual = await vi.importActual<typeof import('@/lib/storage/pendingSaveRegistry')>('@/lib/storage/pendingSaveRegistry');
  return { ...actual, cancelByKey: (k: string) => { order.push(`cancel:${k}`); actual.cancelByKey(k); } };
});

const { BulkSharingSection } = await import('../BulkSharingSection');

const onLeft = vi.fn();
let flushImpl: () => Promise<void> = async () => { order.push('flush'); };

function renderSection() {
  return render(
    <BulkSharingSection
      {...({ projectId: 'p1', projectName: 'Probe', flushPendingSave: () => flushImpl(), onLeft } as unknown as { projectId: string; projectName: string; flushPendingSave: () => Promise<void>; onLeft: () => void })}
    />,
  );
}

/** Expand the collapsed "Sharing" section and return the Leave button, or null. */
async function leaveButtonFor(): Promise<HTMLElement | null> {
  const toggle = await screen.findByRole('button', { name: /Sharing/ }).catch(() => null);
  if (!toggle) return null;
  await act(async () => { fireEvent.click(toggle); });
  return screen.queryByRole('button', { name: 'Leave project' });
}

async function confirmLeave() {
  const btn = await leaveButtonFor();
  expect(btn, 'the Leave button must be offered to this member').not.toBeNull();
  await act(async () => { fireEvent.click(btn!); });
  const dialogButtons = screen.getAllByRole('button', { name: 'Leave project' });
  await act(async () => { fireEvent.click(dialogButtons[dialogButtons.length - 1]); });
}

beforeEach(() => {
  localStorage.clear();
  repoIsCloud = true;
  currentUid = 'e1';
  ownerUid = 'o1';
  members = [m('o1', 'owner'), m('e1', 'editor'), m('v1', 'viewer')];
  order.length = 0;
  toasts.length = 0;
  repoDelete.mockReset();
  removeCollaborator.mockReset();
  leaveSpy.mockReset();
  onLeft.mockReset();
  leaveResult = { ok: true };
  flushImpl = async () => { order.push('flush'); };
});

describe('who is offered Leave', () => {
  it('[FAILS-TODAY] an editor and a viewer are offered it; the owner (by the owner FIELD) is not', async () => {
    currentUid = 'e1';
    renderSection();
    expect(await leaveButtonFor(), 'editor: offered').not.toBeNull();
    cleanup();

    currentUid = 'v1';
    renderSection();
    expect(await leaveButtonFor(), 'viewer: offered').not.toBeNull();
    cleanup();

    currentUid = 'o1';
    renderSection();
    await screen.findByText('Collaborators').catch(() => null);
    const toggle = await screen.findByRole('button', { name: /Sharing/ });
    await act(async () => { fireEvent.click(toggle); });
    await screen.findByText('Collaborators');
    expect(screen.queryByRole('button', { name: 'Leave project' }), 'owner: never offered').toBeNull();
  });

  it("[FAILS-TODAY] a member with the ROLE 'owner' who is not the owner FIELD is offered it", async () => {
    members = [m('o1', 'owner'), m('x1', 'owner')];
    currentUid = 'x1';
    renderSection();
    expect(await leaveButtonFor(), "role 'owner', owner field o1: offered").not.toBeNull();
  });

  it('[FAILS-TODAY] offered in cloud mode, and never in local mode (nor when the provider says local)', async () => {
    renderSection();
    expect(await leaveButtonFor(), 'cloud editor: offered').not.toBeNull();
    cleanup();

    repoIsCloud = false;
    const local = renderSection();
    await waitFor(() => expect(local.container).toBeEmptyDOMElement());
    cleanup();

    // The v0.41.0 state: the stored mode says cloud, the provider hands out the
    // local repository. v0.50.0 (W5): the legacy key is in real storage and the
    // component never reads it (the boot alone does); the provider decides.
    localStorage.setItem('msb:storageMode', 'cloud');
    repoIsCloud = false;
    renderSection();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Leave project' })).toBeNull());
    expect(screen.queryByText('This project was shared with you.')).toBeNull();
  });

  it('[FAILS-TODAY] the non-owner panel says the project was shared with them', async () => {
    renderSection();
    expect(await leaveButtonFor()).not.toBeNull();
    expect(screen.getByText('This project was shared with you.')).toBeInTheDocument();
  });
});

describe('the confirm', () => {
  it('[FAILS-TODAY] uses the agreed words, and Cancel leaves nothing', async () => {
    const btn = await (renderSection(), leaveButtonFor());
    expect(btn).not.toBeNull();
    await act(async () => { fireEvent.click(btn!); });
    expect(screen.getByText('Leave this project?')).toBeInTheDocument();
    expect(screen.getByText(
      'You will no longer see “Probe” or be able to open it. Its owner can add you back at any time, without asking you.',
    )).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
    expect(leaveSpy).not.toHaveBeenCalled();
    expect(order).toEqual([]);
  });
});

describe('leaving', () => {
  it('[FAILS-TODAY] flushes the pending save, THEN cancels pending saves for the project, THEN writes the Leave', async () => {
    renderSection();
    await confirmLeave();
    await waitFor(() => expect(leaveSpy).toHaveBeenCalledWith('p1', 'e1'));
    expect(order).toEqual(['flush', 'cancel:p1', 'leave']);
  });

  it('[FAILS-TODAY] after the write: the success toast, the view is left, and there is NO cloud delete', async () => {
    renderSection();
    await confirmLeave();
    await waitFor(() => expect(onLeft).toHaveBeenCalledTimes(1));
    expect(toasts).toEqual([{ message: 'You left “Probe”.', variant: 'success' }]);
    expect(repoDelete, 'never the cloud delete').not.toHaveBeenCalled();
    expect(removeCollaborator, 'never the owner’s removal').not.toHaveBeenCalled();
  });

  it('[FAILS-TODAY] a refused Leave shows the refusal, stays put, and loses nothing', async () => {
    leaveResult = { ok: false, reason: 'the server refused it' };
    // A pending edit, written by the flush BEFORE the Leave is attempted.
    const saved: string[] = [];
    flushImpl = async () => { order.push('flush'); saved.push('pending edit'); };
    renderSection();
    await confirmLeave();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You couldn’t leave “Probe”: the server refused it. Nothing was changed.',
    );
    expect(saved, 'the pending edit was written while still a member').toEqual(['pending edit']);
    expect(onLeft).not.toHaveBeenCalled();
    expect(toasts).toEqual([]);
    expect(repoDelete).not.toHaveBeenCalled();
  });
});
