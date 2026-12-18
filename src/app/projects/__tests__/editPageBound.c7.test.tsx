// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * C7 (the SPEC's §5.3) at page level, Orch's D6: the Edit page waits at most 5 s for its save. The real page, the real
 * `useProject`, `useReforecast` and `ProjectForm`; only the repository is a fake, and its save never settles (the
 * account unreachable mid-write). Before the bound the page stays (no toast, no navigation); at 5 s it shows its
 * existing failed-save toast and goes to the project's page, as on a failed save. The save stays queued (R-MSB-17).
 */
import { Suspense } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import type { Project } from '@/types/domain';

const H = vi.hoisted(() => ({ replace: vi.fn(), toasts: [] as string[], saves: 0 }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: H.replace, back: () => {} }),
  usePathname: () => '/projects/p1/edit',
}));
vi.mock('@/components/Toast', () => ({
  addToastGlobal: (m: string) => { H.toasts.push(m); },
  useToast: () => ({ addToast: () => {} }),
}));

const PROJECT = {
  id: 'p1', name: 'Lantern Example', startDate: '2027-01-04', endDate: '2027-06-30', activeReforecastId: 'rf1',
  reforecasts: [{
    id: 'rf1', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', startDate: '2027-01-04', endDate: '2027-06-30',
    reforecastDate: '2026-12-01', allocations: [], assignments: [], productivityWindows: [], actualCost: 0,
    baselineBudget: 10000,
  }],
} as unknown as Project;

const never = () => { H.saves++; return new Promise<void>(() => {}); };
// ⚠️ ONE STABLE OBJECT (the v0.37.0 identity note): a fresh repository per render re-runs the load effect.
const REPO = {
  repository: { getProject: async () => PROJECT, saveProject: never, saveProjectIfUnchanged: never },
  isCloud: true,
};
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => REPO }));

const { default: EditProjectPage } = await import('../[id]/edit/page');

const FAILED = 'Failed to save project. Please check your connection.';

afterEach(() => { vi.useRealTimers(); });

describe('C7: the Edit page waits at most 5 s for its save (D6)', () => {
  it('a save that never settles: nothing before 5 s; at 5 s the failed-save toast and the project page', async () => {
    const params = Promise.resolve({ id: 'p1' });
    await act(async () => {
      render(<Suspense fallback={null}><EditProjectPage params={params} /></Suspense>);
    });
    const name = await screen.findByLabelText('Project Name');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.change(name, { target: { value: 'Lantern Renamed' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4_900); });
    expect(H.saves, 'precondition: the save went out and is waiting').toBeGreaterThan(0);
    expect(H.replace, 'the page waits while under the bound').not.toHaveBeenCalled();
    expect(H.toasts).not.toContain(FAILED);
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    vi.useRealTimers();
    await waitFor(() => expect(H.replace).toHaveBeenCalledWith('/projects/p1'));
    expect(H.toasts).toEqual([FAILED]);
  });
});
