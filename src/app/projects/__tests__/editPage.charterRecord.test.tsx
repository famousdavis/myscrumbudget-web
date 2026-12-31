// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Saving the Edit Project page and the charter record behind the budget: a sound record stays, a damaged one goes even
 * when the budget is left alone, and an unreadable budget is never written back. The real page, `useProject`,
 * `useReforecast` and `ProjectForm`; the repository is an object that keeps what it is given, so a stored `NaN` stays one.
 */
import { Suspense } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import type { Project } from '@/types/domain';
import { validateAppState } from '@/lib/utils/validation';
import { POOL, SETTINGS, baseline, charterRecord, projectOf } from '@/test/charterFixture';

const h = vi.hoisted(() => ({ project: null as unknown, saves: 0 }));
vi.mock('@/components/RepositoryProvider', () => {
  const keep = async (p: unknown) => { h.saves++; h.project = p; };
  const value = { repository: { getProject: async () => h.project, saveProject: keep, saveProjectIfUnchanged: keep }, isCloud: true };
  return { useRepository: () => value };
});
vi.mock('@/components/Toast', () => ({ addToastGlobal: () => {}, useToast: () => ({ addToast: () => {} }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }), usePathname: () => '/projects/p1/edit',
}));

const { default: EditProjectPage } = await import('../[id]/edit/page');
const saved = () => (h.project as Project).reforecasts[0];
const accepted = () => validateAppState({
  version: '0.16.0', msbExportKind: 'dataset', settings: SETTINGS, teamPool: POOL, projects: [JSON.parse(JSON.stringify(h.project))],
}).valid;

async function openAndSave(project: Project, edit: () => void = () => {}) {
  h.project = project;
  const params = Promise.resolve({ id: 'p1' });
  await act(async () => { render(<Suspense fallback={null}><EditProjectPage params={params} /></Suspense>); });
  await screen.findByLabelText('Project Name');
  edit();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save Changes' })); });
  await waitFor(() => expect(h.saves).toBeGreaterThan(0));
}
function typeBudget(value: string) {
  fireEvent.focus(screen.getByLabelText('Baseline Budget'));
  const input = screen.getByLabelText('Baseline Budget');
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

beforeEach(() => { h.saves = 0; });

describe('saving the Edit Project page', () => {
  it('[REGRESSION] a typed budget keeps a sound record', async () => {
    await openAndSave(projectOf([baseline()]), () => typeBudget('140000'));
    expect(saved().baselineBudget).toBe(140_000);
    expect(saved().charterBudget).toEqual(charterRecord());
  });

  for (const damage of [null, NaN]) {
    const bad = damage as unknown as number;
    it(`[FAILS-TODAY] a budget typed over a damaged record (${damage}) removes the record, and the export is accepted again`, async () => {
      await openAndSave(
        projectOf([baseline({ baselineBudget: bad, charterBudget: charterRecord({ charterBudgetAmount: bad }) })]),
        () => typeBudget('121041'),
      );
      expect(saved().baselineBudget).toBe(121_041);
      expect('charterBudget' in saved()).toBe(false);
      expect(accepted()).toBe(true);
    });

    it(`[FAILS-TODAY] a sound budget left alone beside a damaged record (${damage}): saving removes the record`, async () => {
      await openAndSave(projectOf([baseline({ charterBudget: charterRecord({ charterBudgetAmount: bad }) })]));
      expect(saved().baselineBudget).toBe(121_041);
      expect('charterBudget' in saved()).toBe(false);
      expect(accepted()).toBe(true);
    });
  }

  it('[FAILS-TODAY] a budget that cannot be read shows as $0 and is saved as $0, never as NaN', async () => {
    await openAndSave(projectOf([baseline({ baselineBudget: NaN, charterBudget: charterRecord({ charterBudgetAmount: NaN }) })]), () => {
      expect((screen.getByLabelText('Baseline Budget') as HTMLInputElement).value).toBe('$0');
    });
    expect(saved().baselineBudget).toBe(0);
    expect(accepted()).toBe(true);
  });
});
