// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Charter Budget on the real project page: applying, undoing, typing a budget, copying a reforecast, and a colleague's
 * save arriving while the panel is open.
 *
 * REAL: the page, its hooks (undo included), the panel, the tile and the cost engine. Stood in for: the repository (an
 * object that keeps what it is given, so a stored `NaN` stays `NaN` as it does in an account), the router and the sharing
 * section. The panel is opened by its heading: jsdom has no `scrollIntoView`, which the tile's link calls.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { CharterBudget, Project, Settings } from '@/types/domain';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { validateAppState } from '@/lib/utils/validation';
import {
  POOL, SETTINGS, baseline, changeRecord, charterRecord, copyOf, extended, halfWay, olderRecord, projectOf, staffed, withoutRecord,
} from '@/test/charterFixture';

const h = vi.hoisted(() => ({ project: null as unknown, saves: [] as unknown[], settings: null as unknown }));
const stored = () => h.project as Project;
vi.mock('@/components/RepositoryProvider', () => {
  const keep = async (p: unknown) => { h.saves.push(p); h.project = p; };
  const value = {
    repository: {
      getProject: async () => h.project, getProjects: async () => [h.project], saveProject: keep, saveProjectIfUnchanged: keep,
      getSettings: async () => h.settings, getTeamPool: async () => POOL, refreshStoredRates: async () => {},
      ensureProjectPrefsSeeded: async () => {},
      getProjectsWithOwners: async () => ({ projects: [h.project], ownership: {} }),
    },
    isCloud: false, uid: null,
  };
  return { useRepository: () => value };
});
vi.mock('@/components/Toast', () => ({ addToastGlobal: () => {}, useToast: () => ({ addToast: () => {} }) }));
vi.mock('@/features/projects/components/BulkSharingSection', () => ({ BulkSharingSection: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }), usePathname: () => '/projects/p1' }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: unknown; children: ReactNode }) => (
    <a href={typeof href === 'string' ? href : '#'} {...rest}>{children}</a>
  ),
}));

const { default: ProjectPage } = await import('../[id]/page');

const APPLY = 'Apply as baseline budget';
const params = () => Object.assign(Promise.resolve({ id: 'p1' }), { status: 'fulfilled', value: { id: 'p1' } });
const active = () => stored().reforecasts.find((r) => r.id === stored().activeReforecastId)!;
const tile = () => screen.getByRole('button', { name: 'Edit Baseline Budget' });
const percentile = () => (screen.getByLabelText('Percentile') as HTMLSelectElement).value;
const click = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

async function openPage(project: Project, settings: Settings = SETTINGS) {
  h.project = project;
  h.settings = settings;
  h.saves.length = 0;
  const view = render(<ProjectPage params={params()} />);
  await screen.findByRole('button', { name: 'Edit Baseline Budget' });
  // The settings and the pool have loaded: the ETC tile holds a figure.
  await waitFor(() => expect(view.container.querySelector('[title="Estimate to Complete (ETC)"]')!.textContent).toMatch(/\$/));
  return view;
}
/** Opens the panel if it is closed, and returns its section. */
async function panel(): Promise<HTMLElement> {
  const heading = screen.getByRole('button', { name: 'Charter Budget' });
  if (heading.getAttribute('aria-expanded') === 'false') await click('Charter Budget');
  return heading.parentElement!;
}
/** Runs an edit and waits for its save, which the page holds back for 500 ms. */
async function saved(edit: () => Promise<void>) {
  const before = h.saves.length;
  await edit();
  await waitFor(() => expect(h.saves.length).toBeGreaterThan(before), { timeout: 2_000 });
}
const typeBudget = (value: string) => saved(async () => {
  fireEvent.click(tile());
  const input = screen.getByRole('spinbutton', { name: 'Baseline Budget' });
  fireEvent.change(input, { target: { value } });
  await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }); });
});
async function colleagueSaves(project: Project) {
  h.project = project;
  await act(async () => { cloudSyncBus.emit('projects'); });
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

describe('applying after work has started', () => {
  it('[FAILS-TODAY] B1: the whole budget is saved with what it replaced, and one Undo restores the old one', async () => {
    await openPage(projectOf([baseline(), halfWay(), extended()]));
    await panel();
    await click(APPLY);
    expect(active().baselineBudget).toBe(146_056);
    const record = active().charterBudget!;
    expect(record.charterBudgetAmount).toBe(146_056);
    expect(record.actualCostAtCalculation).toBe(50_000);
    expect(record.actualsThroughAtCalculation).toBe('2026-12-31');
    expect(record.budgetChange!.previousBudget).toBe(121_041);
    expect(record.budgetChange!.previousExpectedCost).toBeCloseTo(100_000, 2);
    expect(record.budgetChange!.spentVariance).toBeCloseTo(-10_550.46, 2);
    await click('Undo');
    expect(active().baselineBudget).toBe(121_041);
    expect(active().charterBudget).toEqual(charterRecord());
  });

  it('[FAILS-TODAY] B8: neither the tile nor the panel says "stale" or "Re-apply" once work has started', async () => {
    await openPage(projectOf([baseline(), halfWay()]));
    const section = await panel();
    expect(within(section).getByLabelText('Percentile')).toBeInTheDocument();
    expect(tile().textContent).not.toMatch(/stale/);
    expect(section.textContent).not.toMatch(/Re-apply/);
  });

  it('[FAILS-TODAY] B10: the chance is in the panel, and not on the tile or in the printed report', async () => {
    const { container } = await openPage(projectOf([baseline(), halfWay(), extended()]));
    const section = await panel();
    expect(section.textContent).toContain('about 34% likely to be enough');
    expect(tile().textContent).not.toMatch(/likely|34%/);
    const report = container.querySelector('.print-report')!;
    expect(report.textContent, 'the report is there').toContain('$121,041');
    expect(report.textContent).not.toMatch(/likely|34%/);
  });
});

describe('before work starts', () => {
  const moved = () => baseline({ endDate: '2027-05-31', allocations: staffed('2026-07', '2027-05') });

  it('[REGRESSION] B8: a changed estimate still shows "stale" on the tile and "Re-apply to refresh" in the panel', async () => {
    await openPage(projectOf([moved()]));
    expect(tile().textContent).toMatch(/stale/);
    expect((await panel()).textContent).toMatch(/Re-apply to refresh/);
  });

  it('[FALSIFY-AFTER] B13: a typed budget shows neither, though the estimate has changed', async () => {
    await openPage(projectOf([moved()]));
    await typeBudget('130000');
    expect(active().baselineBudget).toBe(130_000);
    expect(tile().textContent).not.toMatch(/stale/);
    expect((await panel()).textContent).not.toMatch(/Re-apply/);
  });

  it('[FAILS-TODAY] B15: with every role at $0 there are no figures and nothing to apply', async () => {
    const free = { ...SETTINGS, laborRates: [{ role: 'Dev', hourlyRate: 0 }] };
    await openPage(projectOf([withoutRecord(baseline({ baselineBudget: 0 }))]), free);
    const section = await panel();
    expect(section.textContent).toContain("The work left in this plan has no cost. Check the labor rates for the team's roles.");
    expect(section.textContent).not.toMatch(/\$/);
    expect(within(section).queryByRole('button', { name: APPLY })).toBeNull();
  });
});

describe('typing a budget on the project page', () => {
  it('[FAILS-TODAY] B4: the answers are kept and the label goes', async () => {
    await openPage(projectOf([baseline(), halfWay()]));
    expect(tile().textContent).toContain('Set at P80 on Jul 1, 2026');
    await typeBudget('140000');
    expect(active().baselineBudget).toBe(140_000);
    expect(active().charterBudget).toEqual(charterRecord());
    expect(tile().textContent).not.toMatch(/Set at/);
    expect(tile().textContent, 'there are still answers to edit').toContain('Edit charter budget');
  });

  for (const damage of [null, NaN]) {
    it(`[REGRESSION] B4: typing over a damaged record (${damage}) removes it, and the export is accepted again`, async () => {
      const bad = damage as unknown as number;
      const project = projectOf([baseline({ baselineBudget: bad, charterBudget: charterRecord({ charterBudgetAmount: bad }) })]);
      const accepted = () => validateAppState({
        version: '0.16.0', msbExportKind: 'dataset', settings: SETTINGS, teamPool: POOL, projects: [JSON.parse(JSON.stringify(stored()))],
      }).valid;
      await openPage(project);
      expect(accepted(), 'refused while damaged').toBe(false);
      await typeBudget('121041');
      expect('charterBudget' in active()).toBe(false);
      expect(accepted()).toBe(true);
    });
  }
});

describe('the answers on screen follow the record', () => {
  it('[FAILS-TODAY] B14: P80 changed to P90 and applied; after Undo the panel shows P80 again', async () => {
    await openPage(projectOf([baseline(), halfWay(), extended()]));
    await panel();
    expect(percentile()).toBe('80');
    fireEvent.change(screen.getByLabelText('Percentile'), { target: { value: '90' } });
    await click(APPLY);
    expect(active().charterBudget!.targetPercentile).toBe(90);
    await click('Undo');
    await panel();
    expect(percentile()).toBe('80');
    await click('Redo');
    expect(percentile(), 'and Redo brings P90 back').toBe('90');
  });

  const colleagues = (over: Partial<CharterBudget>) => projectOf([
    baseline(), halfWay(), extended({ baselineBudget: 160_000, charterBudget: changeRecord({ charterBudgetAmount: 160_000, calculatedAt: '2027-01-06T15:00:00.000Z', ...over }) }),
  ]);

  it("[FAILS-TODAY] a colleague's save arrives with nothing changed here: the panel takes their answers", async () => {
    await openPage(projectOf([baseline(), halfWay(), extended()]));
    await panel();
    await colleagueSaves(colleagues({ targetPercentile: 95 }));
    expect(percentile()).toBe('95');
  });

  it("[FALSIFY-AFTER] B14b: with one answer changed and not applied, the user's stay and the line saying where they came from goes", async () => {
    await openPage(projectOf([baseline(), halfWay(), extended()]));
    const section = await panel();
    expect(section.textContent).toContain("These answers are from Jul 1, 2026. Do they still fit the work that's left?");
    fireEvent.change(screen.getByLabelText('Team experience'), { target: { value: 'new' } });
    await colleagueSaves(colleagues({ targetPercentile: 95 }));
    expect((screen.getByLabelText('Team experience') as HTMLSelectElement).value).toBe('new');
    expect(percentile()).toBe('80');
    expect(section.textContent).not.toContain('These answers');
  });

  it("[REGRESSION] B14c: Undo of a project's first Apply leaves the answers on screen", async () => {
    await openPage(projectOf([withoutRecord(baseline({ baselineBudget: 0 }))]));
    await panel();
    fireEvent.change(screen.getByLabelText('Percentile'), { target: { value: '90' } });
    fireEvent.change(screen.getByLabelText('Project type'), { target: { value: 'ai' } });
    await click(APPLY);
    await click('Undo');
    expect('charterBudget' in active()).toBe(false);
    await panel();
    expect(percentile()).toBe('90');
    expect((screen.getByLabelText('Project type') as HTMLSelectElement).value).toBe('ai');
  });
});

describe('a weekly copy', () => {
  const copyReforecast = (name: string) => saved(async () => {
    await click('+ New Reforecast');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } });
    await act(async () => { fireEvent.submit(document.getElementById('new-reforecast-form')!); });
  });

  it('[FAILS-TODAY] keeps the label and the answers, and says the budget covers the plan', async () => {
    await openPage(projectOf([baseline(), extended({ baselineBudget: 146_056, charterBudget: changeRecord({ distribution: 'lognormal' }) })]));
    await copyReforecast('Week 27');
    expect(active().name).toBe('Week 27');
    expect(active().charterBudget).toEqual(changeRecord({ distribution: 'lognormal' }));
    expect(tile().textContent).toContain('Set at P80 on Jan 5, 2027');
    await panel();
    expect((screen.getByLabelText('Distribution') as HTMLSelectElement).value).toBe('lognormal');
  });

  it('[FAILS-TODAY] A31: a 25.5% CV and a 7.5% adjustment come back exactly, so nothing asks for more money', async () => {
    await openPage(projectOf([baseline(), halfWay(), extended()]));
    await panel();
    fireEvent.click(screen.getByLabelText('Manual CV override'));
    fireEvent.change(screen.getByLabelText('Manual CV override percent'), { target: { value: '25.5' } });
    fireEvent.click(screen.getByLabelText('Optimism-bias adjustment'));
    fireEvent.change(screen.getByLabelText('Optimism-bias uplift percent'), { target: { value: '7.5' } });
    await click(APPLY);
    expect(active().baselineBudget).toBe(153_619);
    await copyReforecast('Week 27');
    const section = await panel();
    expect((screen.getByLabelText('Manual CV override percent') as HTMLInputElement).value).toBe('25.5');
    expect((screen.getByLabelText('Optimism-bias uplift percent') as HTMLInputElement).value).toBe('7.5');
    expect(section.textContent).toContain("Your current budget of $153,619 covers this plan. It's about 80% likely to be enough.");
  });
});

describe('a project from before this release', () => {
  it('[REGRESSION] B7: opening it, and its panel, writes nothing', async () => {
    const older = baseline({ charterBudget: olderRecord() });
    const project = projectOf([older, withoutRecord(copyOf(older, 'Change', '2027-01-05T00:00:00.000Z', {
      endDate: '2027-08-31', allocations: staffed('2026-07', '2027-08'), actualCost: 50_000, actualsThroughDate: '2026-12-31',
    }))]);
    const before = JSON.stringify(project);
    const { unmount } = await openPage(project);
    await panel();
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); }); // past the 500 ms save delay
    unmount();
    expect(h.saves).toEqual([]);
    expect(JSON.stringify(stored())).toBe(before);
  });
});
