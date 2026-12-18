// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The hold's `shared` flag (Orch's amendment 2 to the wiring GO): it says "shared WITH YOU", which is true only when
 * someone else owns the project (`fromSharedItem`; contract §7.3). An owner's own project that the owner shared with
 * others is held with `shared: false`, and must stay so after a local edit and after a listener reload. An editor's
 * project is held with `shared: true`. Do not "fix" the owner's case: `firestoreRepo.getProject` attaches `_isOwner`
 * for the owner on every read, and `saveProject` keeps it.
 *
 * The offer's half (AMEND2's required pin, item 3 M6b): each case then writes the hold as an ending does, builds this
 * account's candidates from it, and renders the offer's row: no "From a project shared with you" for the owner's case
 * (after a local edit, and after a listener reload), the line for the editor's.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor, render, screen, cleanup } from '@testing-library/react';
import type { Project } from '@/types/domain';

const H = vi.hoisted(() => ({ isOwner: true }));
const read = (): Project => ({
  id: 'p1', name: 'Lantern Example', startDate: '2027-01-04', endDate: '2027-06-30', activeReforecastId: 'rf1',
  reforecasts: [{
    id: 'rf1', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', startDate: '2027-01-04', endDate: '2027-06-30',
    reforecastDate: '2026-12-01', allocations: [], assignments: [], productivityWindows: [], actualCost: 0,
    baselineBudget: 10000,
  }],
  // A second member in both cases: the owner shared it with someone, and the editor is someone's collaborator.
  _memberCount: 2,
  ...(H.isOwner ? { _isOwner: true } : {}),
} as unknown as Project);
const never = () => new Promise<void>(() => {}); // the edit stays unsent, so it is held
const REPO = {
  repository: { getProject: vi.fn(async () => read()), saveProject: never, saveProjectIfUnchanged: never },
  isCloud: true,
};
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => REPO }));
vi.mock('@/components/Toast', () => ({ addToastGlobal: () => {}, useToast: () => ({ addToast: () => {} }) }));

const { useProject } = await import('@/features/projects/hooks/useProject');
const { takeHolds, cancelAll } = await import('@/lib/storage/pendingSaveRegistry');
const { cloudSyncBus } = await import('@/lib/firebase/cloudSyncBus');
const { writeHolds, readHolds } = await import('@/features/account/lib/holds');
const { buildCandidates } = await import('@/features/account/lib/candidates');
const { MoveRow } = await import('@/features/account/components/MoveDialog');

const SHARED_LINE = 'From a project shared with you';
/** The offer's row for the held project: written as an ending writes it, listed as this account's candidate. */
function offerRow(held: ReturnType<typeof takeHolds>) {
  localStorage.clear();
  expect(writeHolds(localStorage, 'ada', held), 'the hold is written').toEqual([]);
  const { candidates } = buildCandidates({
    uid: 'ada', browserProjects: [], holds: readHolds(localStorage, 'ada'), records: [], rows: [],
    me: { originRef: null, workspaceId: null }, dismissed: new Set(),
  });
  expect(candidates.list).toHaveLength(1);
  render(<ul><MoveRow candidate={candidates.list[0]} ticked={false} disabled={false} onToggle={() => {}} /></ul>);
  expect(screen.getByText('Unsent changes to ' + candidates.list[0].name)).toBeInTheDocument();
}

async function openAndEdit() {
  const hk = renderHook(() => useProject('p1'));
  await waitFor(() => expect(hk.result.current.project?.name).toBe('Lantern Example'));
  act(() => { hk.result.current.updateProject((p) => ({ ...p, name: 'Lantern Renamed' })); });
  return hk;
}

beforeEach(() => { cancelAll(); cleanup(); localStorage.clear(); });

describe('the hold\'s shared flag', () => {
  it('an owner\'s project with a second member is held with shared: false, after a local edit', async () => {
    H.isOwner = true;
    const hk = await openAndEdit();
    const held = takeHolds();
    expect(held).toEqual([expect.objectContaining({ sourceId: 'p1', name: 'Lantern Renamed', shared: false })]);
    hk.unmount();
    offerRow(held);
    expect(screen.queryByText(SHARED_LINE), 'the offer: the owner\'s own project is not "shared with you"').toBeNull();
  });

  it('an owner\'s project is still held with shared: false after a listener reload', async () => {
    H.isOwner = true;
    const hk = await openAndEdit();
    await act(async () => { cloudSyncBus.emit('projects'); });
    await act(async () => { await Promise.resolve(); });
    const held = takeHolds();
    expect(held).toEqual([expect.objectContaining({ sourceId: 'p1', shared: false })]);
    hk.unmount();
    offerRow(held);
    expect(screen.queryByText(SHARED_LINE), 'the offer, after a listener reload: still no line').toBeNull();
  });

  it('an editor\'s project (someone else owns it) is held with shared: true', async () => {
    H.isOwner = false;
    const hk = await openAndEdit();
    const held = takeHolds();
    expect(held).toEqual([expect.objectContaining({ sourceId: 'p1', shared: true })]);
    hk.unmount();
    offerRow(held);
    expect(screen.getByText(SHARED_LINE), 'the offer: an editor\'s project is shared with them').toBeInTheDocument();
  });
});
