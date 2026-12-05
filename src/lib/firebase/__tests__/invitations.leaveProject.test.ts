// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Leave write (A-01, v0.47.6).
 *
 * ⚠️ [FALSIFY-AFTER], every test here: at b2764cb `leaveProject` does not exist,
 * so they fail with "leaveProject is not a function", which says nothing about
 * the write. They are evidence only because breaking the finished function
 * makes them fail (F2: a second field in the write).
 *
 * The write's SERVER verdict is not claimed here; it was measured on the
 * emulator against spert-landing's rules at c45ff63 (allowed) and 7fd3006
 * (refused), with this function bundled unchanged.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const fakeTx = { get: vi.fn(), update: vi.fn(), set: vi.fn(), delete: vi.fn() };
const REF = { path: 'myscrumbudget_projects/p1' };

vi.mock('firebase/firestore', async () => {
  const actual = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore');
  return {
    ...actual,
    runTransaction: vi.fn(async (_db, callback: (tx: typeof fakeTx) => Promise<void>) => callback(fakeTx)),
    doc: vi.fn(() => REF),
    deleteField: vi.fn(() => '__DELETE__'),
  };
});
vi.mock('@/lib/firebase/config', () => ({ db: {} as unknown, functions: null }));
vi.mock('@/lib/firebase/errors', () => ({ sanitizeFirebaseError: vi.fn(() => 'x') }));

const { leaveProject, LEAVE_REASONS } = await import('../invitations');
const { runTransaction } = await import('firebase/firestore');

function stored(data: Record<string, unknown> | null) {
  fakeTx.get.mockResolvedValueOnce({ exists: () => data !== null, data: () => data });
}

beforeEach(() => {
  for (const f of Object.values(fakeTx)) f.mockReset();
  vi.mocked(runTransaction).mockImplementation(async (_db, cb) => cb(fakeTx as never));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('leaveProject — the write', () => {
  it('[FALSIFY-AFTER] an editor’s Leave writes exactly { members.<uid>: deleteField() } and nothing else', async () => {
    stored({ owner: 'o1', members: { o1: 'owner', e1: 'editor' }, name: 'P' });
    expect(await leaveProject('p1', 'e1')).toEqual({ ok: true });
    expect(fakeTx.update).toHaveBeenCalledTimes(1);
    const [ref, payload] = fakeTx.update.mock.calls[0];
    expect(ref).toBe(REF);
    // Exact equality, so a second key in the write fails here by name.
    expect(payload, 'the Leave write must carry ONLY the leaver’s members key').toEqual({ 'members.e1': '__DELETE__' });
    expect(fakeTx.set).not.toHaveBeenCalled();
    expect(fakeTx.delete).not.toHaveBeenCalled();
  });

  it('[FALSIFY-AFTER] a viewer’s Leave is the same single-key write', async () => {
    stored({ owner: 'o1', members: { o1: 'owner', v1: 'viewer' } });
    expect(await leaveProject('p1', 'v1')).toEqual({ ok: true });
    expect(fakeTx.update.mock.calls[0][1]).toEqual({ 'members.v1': '__DELETE__' });
  });

  it("[FALSIFY-AFTER] a member with the ROLE 'owner' who is not the owner FIELD may leave", async () => {
    stored({ owner: 'o1', members: { o1: 'owner', x1: 'owner' } });
    expect(await leaveProject('p1', 'x1')).toEqual({ ok: true });
    expect(fakeTx.update.mock.calls[0][1]).toEqual({ 'members.x1': '__DELETE__' });
  });
});

describe('leaveProject — refusals, with the shared reason table', () => {
  it('[FALSIFY-AFTER] the owner FIELD is refused before any write', async () => {
    stored({ owner: 'o1', members: { o1: 'owner', e1: 'editor' } });
    expect(await leaveProject('p1', 'o1')).toEqual({ ok: false, reason: 'you are its owner' });
    expect(fakeTx.update).not.toHaveBeenCalled();
  });

  it('[FALSIFY-AFTER] a uid that is not a key of members is refused before any write', async () => {
    stored({ owner: 'o1', members: { o1: 'owner' } });
    expect(await leaveProject('p1', 'e1')).toEqual({ ok: false, reason: 'you are no longer a member of it' });
    expect(fakeTx.update).not.toHaveBeenCalled();
  });

  it('[FALSIFY-AFTER] a missing document reads as "no longer a member"', async () => {
    stored(null);
    expect(await leaveProject('p1', 'e1')).toEqual({ ok: false, reason: LEAVE_REASONS.notMember });
    expect(fakeTx.update).not.toHaveBeenCalled();
  });

  it.each([
    ['permission-denied', 'the server refused it'],
    ['unavailable', 'the server could not be reached'],
    ['not-found', 'something went wrong'],
    [undefined, 'something went wrong'],
  ])('[FALSIFY-AFTER] a transaction failure with code %s reads "%s"', async (code, reason) => {
    vi.mocked(runTransaction).mockRejectedValueOnce(Object.assign(new Error('boom'), code ? { code } : {}));
    expect(await leaveProject('p1', 'e1')).toEqual({ ok: false, reason });
  });
});
