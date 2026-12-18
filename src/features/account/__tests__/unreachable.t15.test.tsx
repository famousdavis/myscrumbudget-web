// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * T15 (the SPEC's §6.1–§6.2, C1; handover gap 4). With strict reads, an offline cold load REJECTS; at 218482c the list
 * answered the empty cache and the Projects page showed the Welcome panel. Now a first load that fails is unreachable on
 * Projects, Settings and a project page: no toast, never the Welcome panel, an empty list or "Project not found.", and
 * the hook retries by itself (every 15 s and on `online`, no click). A later failed read keeps what loaded.
 *
 * Falsifiers: retry only on Try again (the timer and `online` removed); 218482c's `applyProject(null)` on a later failure.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, render, screen, act } from '@testing-library/react';
import { DEFAULT_SETTINGS } from '@/lib/storage/localStorage';
import { UNREACHABLE_RETRY_MS } from '../hooks/useUnreachableRetry';

const { repo, toast } = vi.hoisted(() => ({
  repo: {
    getProjectsWithOwners: vi.fn(),
    getProjects: vi.fn(),
    getProject: vi.fn(),
    getSettings: vi.fn(),
    saveSettings: vi.fn(),
    saveProject: vi.fn(),
    getTeamPool: vi.fn(),
    ensureProjectPrefsSeeded: vi.fn(),
  },
  toast: vi.fn(),
}));
vi.mock('@/components/RepositoryProvider', () => {
  const value = { repository: repo, mode: 'cloud' as const, isCloud: true, switchMode: vi.fn() };
  return { useRepository: () => value };
});
vi.mock('@/components/AuthProvider', () => {
  const value = { user: { uid: 'ada' } };
  return { useAuth: () => value };
});
vi.mock('@/components/Toast', () => ({
  addToastGlobal: toast,
  useToast: () => ({ addToast: toast }),
}));
vi.mock('next/link', () => ({ default: ({ children }: { children: unknown }) => children }));

import { useProjects } from '@/features/projects/hooks/useProjects';
import { useSettings } from '@/features/settings/hooks/useSettings';
import { useProject } from '@/features/projects/hooks/useProject';

const unavailable = () => Object.assign(new Error('offline'), { code: 'unavailable' });
const PROJECT = {
  id: 'p1', name: 'Lantern Example', startDate: '2026-06-15', endDate: '2027-07-15', activeReforecastId: 'rf-1',
  reforecasts: [],
};
async function settle() {
  await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
}

beforeEach(() => {
  vi.useFakeTimers();
  for (const f of Object.values(repo)) f.mockReset();
  repo.ensureProjectPrefsSeeded.mockResolvedValue(undefined);
  toast.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('T15: a first load that fails is unreachable and retried with no click', () => {
  it('Projects (useProjects): unreachable, no toast; the timer reads again and the list applies', async () => {
    repo.getProjectsWithOwners.mockRejectedValueOnce(unavailable())
      .mockResolvedValue({ projects: [PROJECT], ownership: {} });
    const { result } = renderHook(() => useProjects());
    await settle();
    expect(result.current.loadState).toBe('unreachable');
    expect(toast, 'no toast on a first load').not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(UNREACHABLE_RETRY_MS); });
    await settle();
    expect(result.current.loadState).toBe('loaded');
    expect(result.current.projects.map((p) => p.id)).toEqual(['p1']);
  });

  it('Projects: the browser coming back online reads again at once', async () => {
    repo.getProjectsWithOwners.mockRejectedValueOnce(unavailable())
      .mockResolvedValue({ projects: [PROJECT], ownership: {} });
    const { result } = renderHook(() => useProjects());
    await settle();
    act(() => { window.dispatchEvent(new Event('online')); });
    await settle();
    expect(result.current.loadState).toBe('loaded');
  });

  it('Settings (useSettings): unreachable, no toast; then applied with no click', async () => {
    repo.getSettings.mockRejectedValueOnce(unavailable()).mockResolvedValue(DEFAULT_SETTINGS);
    const { result } = renderHook(() => useSettings());
    await settle();
    expect(result.current.loadState).toBe('unreachable');
    expect(toast).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(UNREACHABLE_RETRY_MS); });
    await settle();
    expect(result.current.loadState).toBe('loaded');
    expect(result.current.settings).not.toBeNull();
  });

  it('a project page (useProject): unreachable, not "not found"; then applied with no click', async () => {
    repo.getProject.mockRejectedValueOnce(unavailable()).mockResolvedValue(PROJECT);
    const { result } = renderHook(() => useProject('p1'));
    await settle();
    expect(result.current.loadState).toBe('unreachable');
    expect(toast).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(UNREACHABLE_RETRY_MS); });
    await settle();
    expect(result.current.project?.id).toBe('p1');
  });
});

describe('§6.1: a later failed read keeps what loaded', () => {
  it('useProject keeps the loaded project, with the kept toast', async () => {
    repo.getProject.mockResolvedValueOnce(PROJECT).mockRejectedValue(unavailable());
    const { result } = renderHook(() => useProject('p1'));
    await settle();
    expect(result.current.project?.id).toBe('p1');
    await act(async () => { await (result.current as unknown as { retryLoad: () => Promise<void> }).retryLoad(); });
    await settle();
    expect(result.current.project?.id, 'the project stays on screen').toBe('p1');
    expect(result.current.loadState).toBe('loaded');
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('Failed to load project. Please check your connection.'), 'error');
  });
});

describe('the Projects page while unreachable', () => {
  it('shows the unreachable body: no Welcome panel, no toolbar', async () => {
    repo.getProjectsWithOwners.mockRejectedValue(unavailable());
    repo.getSettings.mockResolvedValue(DEFAULT_SETTINGS);
    repo.getTeamPool.mockResolvedValue([]);
    const { default: DashboardPage } = await import('@/app/page');
    render(<DashboardPage />);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain("Couldn't reach your account.");
    expect(screen.queryByText(/Welcome to MyScrumBudget/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Create New Project/ })).toBeNull();
    expect(screen.queryByLabelText('Import JSON workspace file')).toBeNull();
  });
});
