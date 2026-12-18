// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * R-MSB-18 (Orch-ACCT-7's ruling on handover gap 3): the Settings and Team Pool hooks keep E1's SECOND option. A failed
 * save whose retry comes after the page was left writes nothing: it is recorded lost at once (code `page-closed`) and
 * named at the next ending (C5). No worse than v0.49.3, which dropped such a failed save with a toast. This file holds
 * that: no plain retry from an unmounted hook, and the entry reaches `takeLostAtEnding()`.
 *
 * Falsifier: a `guardedSave` that is the plain save (the design's retry of `current()`), under which the retry writes
 * the page's copy after the page is gone.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { DEFAULT_SETTINGS } from '@/lib/storage/localStorage';

const { repo } = vi.hoisted(() => ({
  repo: {
    getTeamPool: vi.fn(),
    saveTeamPool: vi.fn(),
    getSettings: vi.fn(),
    saveSettings: vi.fn(),
    getProjects: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock('@/components/RepositoryProvider', () => {
  const value = { repository: repo, mode: 'cloud' as const, isCloud: true, switchMode: vi.fn() };
  return { useRepository: () => value };
});
vi.mock('@/components/Toast', () => ({ addToastGlobal: vi.fn() }));

import { useTeamPool } from '@/features/team/hooks/useTeamPool';
import { useSettings } from '@/features/settings/hooks/useSettings';
import { takeLostAtEnding } from '@/lib/storage/pendingSaveRegistry';
import { retryDelayMs } from '@/hooks/useDebouncedSave';

const unavailable = () => Object.assign(new Error('offline'), { code: 'unavailable' });
async function settle() {
  await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
}

beforeEach(() => {
  vi.useFakeTimers();
  for (const f of Object.values(repo)) f.mockReset();
  repo.getProjects.mockResolvedValue([]);
  takeLostAtEnding();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('R-MSB-18: an unmounted retry in the Settings and Team Pool hooks is recorded lost, never written', () => {
  it('Team Pool: the failed Add is not re-sent after the page is left, and the next ending names it', async () => {
    repo.getTeamPool.mockResolvedValue([{ id: 'pm-ann', name: 'Ann', role: 'Developer' }]);
    repo.saveTeamPool.mockRejectedValue(unavailable());
    const { result, unmount } = renderHook(() => useTeamPool());
    await settle();
    act(() => { result.current.addPoolMember('Dee', 'Analyst'); });
    act(() => { vi.advanceTimersByTime(600); });
    await settle();
    expect(repo.saveTeamPool, 'the first send').toHaveBeenCalledTimes(1);

    unmount();
    act(() => { vi.advanceTimersByTime(retryDelayMs(1) + 100); });
    await settle();
    expect(repo.saveTeamPool, 'no write after the page was left').toHaveBeenCalledTimes(1);
    expect(takeLostAtEnding().map((e) => e.code), 'named at the next ending').toEqual(['page-closed']);
  });

  it('Settings: the failed edit is not re-sent after the page is left, and the next ending names it', async () => {
    repo.getSettings.mockResolvedValue(DEFAULT_SETTINGS);
    repo.saveSettings.mockRejectedValue(unavailable());
    const { result, unmount } = renderHook(() => useSettings());
    await settle();
    act(() => { result.current.updateSettings((s) => ({ ...s, discountRateAnnual: 0.07 })); });
    act(() => { vi.advanceTimersByTime(600); });
    await settle();
    expect(repo.saveSettings, 'the first send').toHaveBeenCalledTimes(1);

    unmount();
    act(() => { vi.advanceTimersByTime(retryDelayMs(1) + 100); });
    await settle();
    expect(repo.saveSettings, 'no write after the page was left').toHaveBeenCalledTimes(1);
    expect(takeLostAtEnding().map((e) => e.code), 'named at the next ending').toEqual(['page-closed']);
  });
});
