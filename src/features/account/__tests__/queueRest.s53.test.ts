// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The rest of §5.3: Leave's bounded flush and its refusal while anything is unsent (C7, B13); the registry tracking a
 * create, a delete and the preference writes; and one preference write at a time per page (P15).
 *
 * Falsifiers: Leave's plain `await flush()` with no unsent check; the preference writes sent without the chain.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { repo, leave } = vi.hoisted(() => ({
  repo: {
    getProjectsWithOwners: vi.fn(),
    getProjects: vi.fn(),
    writeProjectPrefs: vi.fn(),
    reorderProjects: vi.fn(),
    createProject: vi.fn(),
    deleteProject: vi.fn(),
    ensureProjectPrefsSeeded: vi.fn(),
  },
  leave: vi.fn(),
}));
vi.mock('@/components/RepositoryProvider', () => {
  const value = { repository: repo, mode: 'cloud' as const, isCloud: true, switchMode: vi.fn() };
  return { useRepository: () => value };
});
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));
vi.mock('@/lib/firebase/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/firebase/invitations')>()),
  leaveProject: leave,
}));

import { runLeave } from '@/features/projects/lib/leaveProjectFlow';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { anyUnsent, trackSave, cancelAll, SAVE_WAIT_MS } from '@/lib/storage/pendingSaveRegistry';
import { LEAVE_REASONS } from '@/lib/firebase/invitations';

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
async function settle() {
  await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
}

beforeEach(() => {
  for (const f of Object.values(repo)) f.mockReset();
  repo.getProjectsWithOwners.mockResolvedValue({ projects: [], ownership: {} });
  repo.ensureProjectPrefsSeeded.mockResolvedValue(undefined);
  leave.mockReset().mockResolvedValue({ ok: true });
  cancelAll();
});
afterEach(() => { vi.useRealTimers(); cancelAll(); });

describe('Leave (§5.3, C7, B13)', () => {
  it('refuses with its existing reason, writing nothing, when something is still unsent after the flush', async () => {
    const pending = deferred();
    void trackSave(pending.promise);
    const result = await runLeave('p1', 'ada', async () => {});
    expect(result).toEqual({ ok: false, reason: LEAVE_REASONS.unavailable });
    expect(leave).not.toHaveBeenCalled();
    pending.resolve();
  });
  it('refuses at the 5 s bound when the flush does not finish', async () => {
    vi.useFakeTimers();
    const result = runLeave('p1', 'ada', () => new Promise<void>(() => {}));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT_MS);
    expect(await result).toEqual({ ok: false, reason: LEAVE_REASONS.unavailable });
    expect(leave).not.toHaveBeenCalled();
  });
  it('goes ahead when everything has landed', async () => {
    expect(await runLeave('p1', 'ada', async () => {})).toEqual({ ok: true });
    expect(leave).toHaveBeenCalledTimes(1);
  });
});

describe('the registry sees every write on the Projects page (§5.3)', () => {
  it('a create, a delete and a preference write are unsent until they settle', async () => {
    const { result } = renderHook(() => useProjects());
    await settle();
    for (const [method, call] of [
      ['createProject', () => result.current.createProject({ name: 'Lantern', startDate: '2026-06-15', endDate: '2027-01-15' } as never)],
      ['deleteProject', () => result.current.deleteProject('p1')],
      ['writeProjectPrefs', () => result.current.setProjectColor('p1', 'teal')],
    ] as const) {
      const d = deferred();
      repo[method].mockReturnValueOnce(d.promise);
      repo.getProjectsWithOwners.mockResolvedValue({ projects: [{ id: 'p1', name: 'L' }], ownership: {} });
      let done: Promise<unknown> = Promise.resolve();
      act(() => { done = (call as () => Promise<unknown>)(); });
      await settle();
      expect(anyUnsent(), `${method} is unsent while out`).toBe(true);
      d.resolve();
      await act(async () => { await done; });
      expect(anyUnsent(), `${method} settled`).toBe(false);
    }
  });
});

describe('one preference write at a time per page (P15)', () => {
  it('a second colour click waits for the first transaction to settle', async () => {
    repo.getProjectsWithOwners.mockResolvedValue({ projects: [{ id: 'p1', name: 'L' }], ownership: {} });
    const { result } = renderHook(() => useProjects());
    await settle();
    const first = deferred();
    repo.writeProjectPrefs.mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    let a: Promise<unknown> = Promise.resolve();
    let b: Promise<unknown> = Promise.resolve();
    act(() => {
      a = result.current.setProjectColor('p1', 'teal');
      b = result.current.setProjectColor('p1', 'pink');
    });
    await settle();
    expect(repo.writeProjectPrefs, 'the second waits').toHaveBeenCalledTimes(1);
    first.resolve();
    await act(async () => { await a; await b; });
    expect(repo.writeProjectPrefs).toHaveBeenCalledTimes(2);
    expect(repo.writeProjectPrefs.mock.calls.map((c) => (c[0] as { color: string }[])[0].color)).toEqual(['teal', 'pink']);
  });
});
