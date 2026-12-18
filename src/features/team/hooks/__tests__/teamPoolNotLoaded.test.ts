// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * LIVE-01 (the SPEC's §6.1, B1; William: "Fold into v0.50.0"). At 218482c, when the account could not be reached before
 * the Team page's first read, the page showed an empty pool, and adding one person replaced the account's whole team pool
 * with that person (every edit writes the WHOLE pool). Run on unmodified 218482c with the real SDK by the review
 * (LIVE-01 `32e66406…`). The falsifier is 218482c's initial `[]` with no refusal, under which the account's pool becomes
 * `[Dee]`.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const { repo } = vi.hoisted(() => ({
  repo: {
    getTeamPool: vi.fn(),
    saveTeamPool: vi.fn().mockResolvedValue(undefined),
    getProjects: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock('@/components/RepositoryProvider', () => {
  const value = { repository: repo, mode: 'cloud' as const, isCloud: true, switchMode: vi.fn() };
  return { useRepository: () => value };
});
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));

import { useTeamPool, POOL_RETRY_MS } from '../useTeamPool';

const ACCOUNT_POOL = [
  { id: 'pm-ann', name: 'Ann', role: 'Developer' },
  { id: 'pm-bob', name: 'Bob', role: 'Tester' },
];
const unavailable = () => Object.assign(new Error('offline'), { code: 'unavailable' });

async function settle() {
  await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
}

beforeEach(() => {
  vi.useFakeTimers();
  repo.getTeamPool.mockReset();
  repo.saveTeamPool.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LIVE-01: the pool refuses every edit until the account\'s pool has loaded', () => {
  it('a failed first read: unreachable; Add writes nothing; after reconnect the pool is intact and an Add appends', async () => {
    repo.getTeamPool.mockRejectedValueOnce(unavailable()).mockResolvedValue(ACCOUNT_POOL);
    const { result } = renderHook(() => useTeamPool());
    await settle();
    expect(result.current.loadState).toBe('unreachable');
    expect(result.current.pool).toEqual([]);

    let added: unknown = 'not called';
    act(() => { added = result.current.addPoolMember('Dee', 'Analyst'); });
    act(() => { vi.advanceTimersByTime(600); });
    await settle();
    expect(added, 'refused').toBeNull();
    expect(repo.saveTeamPool, 'no write while the pool has not loaded').not.toHaveBeenCalled();

    // The hook retries by itself (§6.2): no click.
    act(() => { vi.advanceTimersByTime(POOL_RETRY_MS); });
    await settle();
    expect(result.current.loadState).toBe('loaded');
    expect(result.current.pool).toEqual(ACCOUNT_POOL);

    act(() => { result.current.addPoolMember('Dee', 'Analyst'); });
    act(() => { vi.advanceTimersByTime(600); });
    await settle();
    expect(repo.saveTeamPool).toHaveBeenCalledTimes(1);
    const written = repo.saveTeamPool.mock.calls[0]![0] as { name: string }[];
    expect(written.map((m) => m.name), 'the account\'s pool kept, Dee appended').toEqual(['Ann', 'Bob', 'Dee']);
  });

  it('named: a failed first pool read, then an Excel import with two people: no write, the pool intact', async () => {
    repo.getTeamPool.mockRejectedValue(unavailable());
    const { result } = renderHook(() => useTeamPool());
    await settle();
    // The Excel import's apply adds each new person with addPoolMember (ResourcePlanExcelPanel), and stops at a refusal.
    let first: unknown;
    let second: unknown;
    act(() => {
      first = result.current.addPoolMember('Eve', 'Developer');
      second = result.current.addPoolMember('Fay', 'Tester');
    });
    act(() => { vi.advanceTimersByTime(600); });
    await settle();
    expect([first, second]).toEqual([null, null]);
    expect(repo.saveTeamPool).not.toHaveBeenCalled();
  });

  it('every other edit is refused too while not loaded (update, archive, unarchive, delete)', async () => {
    repo.getTeamPool.mockRejectedValue(unavailable());
    const { result } = renderHook(() => useTeamPool());
    await settle();
    let deleted: { ok: boolean } | undefined;
    await act(async () => {
      result.current.updatePoolMember('pm-ann', { name: 'X' });
      result.current.archivePoolMember('pm-ann');
      result.current.unarchivePoolMember('pm-ann');
      deleted = await result.current.deletePoolMember('pm-ann');
    });
    act(() => { vi.advanceTimersByTime(600); });
    await settle();
    expect(deleted?.ok).toBe(false);
    expect(repo.saveTeamPool).not.toHaveBeenCalled();
  });

  it('a later failed reload keeps the pool that loaded', async () => {
    repo.getTeamPool.mockResolvedValueOnce(ACCOUNT_POOL).mockRejectedValue(unavailable());
    const { result } = renderHook(() => useTeamPool());
    await settle();
    expect(result.current.loadState).toBe('loaded');
    await act(async () => { await result.current.retryLoad(); });
    expect(result.current.loadState).toBe('loaded');
    expect(result.current.pool).toEqual(ACCOUNT_POOL);
  });
});
