// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Edit page at a first load (v0.50.0, the SPEC's §6.2; changelog C.6; the blind PR reviews' P-03). The real page and
 * the real `useProject`; only the repository is a fake. While the account cannot be reached the page says so and keeps
 * trying (the unreachable body, as on the project page), never "Project not found."; a project the account does not have
 * still reads "Project not found.".
 */
import { Suspense } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import type { Project } from '@/types/domain';
import { TRY_AGAIN, plainText, unreachableText } from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';

const H = vi.hoisted(() => ({
  replace: vi.fn(),
  toasts: [] as string[],
  answer: 'unreachable' as 'unreachable' | 'absent' | 'project',
  reads: 0,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: H.replace, back: () => {} }),
  usePathname: () => '/projects/p1/edit',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/Toast', () => ({
  addToastGlobal: (m: string) => { H.toasts.push(m); },
  useToast: () => ({ addToast: (m: string) => { H.toasts.push(m); } }),
}));

const PROJECT = {
  id: 'p1', name: 'Lantern Example', startDate: '2027-01-04', endDate: '2027-06-30', activeReforecastId: 'rf1',
  reforecasts: [{
    id: 'rf1', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', startDate: '2027-01-04', endDate: '2027-06-30',
    reforecastDate: '2026-12-01', allocations: [], assignments: [], productivityWindows: [], actualCost: 0,
    baselineBudget: 10000,
  }],
} as unknown as Project;

const never = () => new Promise<void>(() => {});
// ⚠️ ONE STABLE OBJECT (the v0.37.0 identity note): a fresh repository per render re-runs the load effect.
const REPO = {
  repository: {
    getProject: async () => {
      H.reads += 1;
      if (H.answer === 'unreachable') throw Object.assign(new Error('offline'), { code: 'unavailable' });
      return H.answer === 'project' ? PROJECT : null;
    },
    saveProject: never,
    saveProjectIfUnchanged: never,
  },
  isCloud: true,
};
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => REPO }));

const { default: EditProjectPage } = await import('../[id]/edit/page');

async function open(): Promise<void> {
  const params = Promise.resolve({ id: 'p1' });
  await act(async () => { render(<Suspense fallback={null}><EditProjectPage params={params} /></Suspense>); });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}
const unreachableLine = plainText(unreachableText(APP_WORDS));

beforeEach(() => {
  H.replace.mockReset();
  H.toasts = [];
  H.reads = 0;
});

describe('the Edit page at a first load (the blind PR reviews\' P-03; SPEC §6.2, changelog C.6)', () => {
  it('[FAILS-TODAY] the account cannot be reached: the unreachable body with Try again, never "Project not found."; Try again loads the form', async () => {
    H.answer = 'unreachable';
    await open();
    expect(H.reads, 'precondition: the first load was tried').toBeGreaterThan(0);
    expect(screen.getByRole('heading', { name: 'Edit Project' })).toBeInTheDocument();
    expect(screen.getByRole('alert').textContent).toContain(unreachableLine);
    expect(document.body.textContent).not.toContain('Project not found.');
    expect(screen.queryByLabelText(/Project Name/i), 'nothing that writes is reachable').toBeNull();
    H.answer = 'project';
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: TRY_AGAIN })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.queryByRole('alert'), 'the body goes once the load succeeds').toBeNull();
    expect((screen.getByLabelText(/Project Name/i) as HTMLInputElement).value).toBe('Lantern Example');
  });

  it('[REGRESSION] the account answers that it has no such project: "Project not found.", and no unreachable body', async () => {
    H.answer = 'absent';
    await open();
    expect(screen.getByText('Project not found.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(unreachableLine);
    expect(screen.queryByRole('button', { name: TRY_AGAIN })).toBeNull();
  });
});
