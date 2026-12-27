// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { ImportPreviewSection, ImportBanner } from '../ImportPreviewSection';
import type { MergePreview, ImportMergeResult } from '@/lib/utils/importUtils';
import type { AppState, Project, PoolMember, Settings } from '@/types/domain';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Demo',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    activeReforecastId: 'rf1',
    reforecasts: [
      {
        id: 'rf1',
        name: 'Baseline',
        createdAt: '2026-01-01T00:00:00.000Z',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        reforecastDate: '2026-01-01',
        allocations: [],
        assignments: [],
        productivityWindows: [],
        actualCost: 0,
        baselineBudget: 100000,
      },
    ],
    ...overrides,
  };
}

function makePreview(over: Partial<MergePreview> = {}): MergePreview {
  const projects = over.incomingState?.projects ?? [makeProject({ id: 'p1', name: 'Demo' })];
  const incomingState: AppState = {
    version: '0.30.0',
    msbExportKind: 'dataset',
    settings: {
      discountRateAnnual: 0.05,
      laborRates: [],
      holidays: [],
      trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
    },
    teamPool: [],
    projects,
  };
  return {
    incomingState,
    existingProjects: over.existingProjects ?? [],
    existingOwnership: over.existingOwnership ?? {},
    existingSettings:
      over.existingSettings === undefined ? incomingState.settings : over.existingSettings,
    existingTeamPool: over.existingTeamPool === undefined ? [] : over.existingTeamPool,
    unreadable: over.unreadable ?? { settings: false, teamPool: false },
    decisions: over.decisions ?? { p1: 'add' },
    conflicts: over.conflicts ?? {},
    settingsDecision: over.settingsDecision ?? 'keep',
    teamPoolDecision: over.teamPoolDecision ?? 'merge',
    mode: over.mode ?? 'local',
    duplicatesDropped: over.duplicatesDropped ?? 0,
  };
}

function noopProps() {
  return {
    onDecision: vi.fn(),
    onSettingsDecision: vi.fn(),
    onTeamPoolDecision: vi.fn(),
    onApply: vi.fn(),
    onCancel: vi.fn(),
  };
}

describe('ImportPreviewSection', () => {
  it('renders per-project rows for each incoming project', () => {
    const preview = makePreview({
      incomingState: undefined,
    });
    // Use override projects
    const projects = [
      makeProject({ id: 'a', name: 'Alpha' }),
      makeProject({ id: 'b', name: 'Beta' }),
    ];
    const previewMulti = makePreview({
      incomingState: { ...preview.incomingState, projects },
      decisions: { a: 'add', b: 'add' },
    });

    render(
      <ImportPreviewSection
        preview={previewMulti}
        isApplying={false}
        {...noopProps()}
      />,
    );

    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
  });

  it('decision buttons toggle and aria-pressed reflects current decision', () => {
    const onDecision = vi.fn();
    render(
      <ImportPreviewSection
        preview={makePreview({ decisions: { p1: 'add' } })}
        isApplying={false}
        {...noopProps()}
        onDecision={onDecision}
      />,
    );

    const group = screen.getByRole('group', { name: /Decision for Demo/i });
    const addBtn = within(group).getByRole('button', { name: 'Add' });
    const skipBtn = within(group).getByRole('button', { name: 'Skip' });
    const replaceBtn = within(group).getByRole('button', { name: 'Replace' });

    expect(addBtn).toHaveAttribute('aria-pressed', 'true');
    expect(skipBtn).toHaveAttribute('aria-pressed', 'false');
    expect(replaceBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(replaceBtn);
    expect(onDecision).toHaveBeenCalledWith('p1', 'replace');
  });

  it('replace decision shows warning copy', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({ decisions: { p1: 'replace' } })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(
      screen.getByText(/All reforecasts and assignments in the existing project will be overwritten/i),
    ).toBeInTheDocument();
  });

  it('conflict label shown for ID conflicts', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({
          conflicts: {
            p1: { type: 'id', existingId: 'p1', existingName: 'Existing Foo' },
          },
        })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(screen.getByText(/ID conflict with "Existing Foo"/)).toBeInTheDocument();
  });

  it('conflict label shown for name conflicts', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({
          conflicts: {
            p1: { type: 'name', existingId: 'p_other', existingName: 'Existing Bar' },
          },
        })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(screen.getByText(/Name conflict with "Existing Bar"/)).toBeInTheDocument();
  });

  it('cancel button calls onCancel; disabled during isApplying', () => {
    const onCancel = vi.fn();
    const { rerender } = render(
      <ImportPreviewSection
        preview={makePreview()}
        isApplying={false}
        {...noopProps()}
        onCancel={onCancel}
      />,
    );
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });
    fireEvent.click(cancelBtn);
    expect(onCancel).toHaveBeenCalled();

    rerender(
      <ImportPreviewSection
        preview={makePreview()}
        isApplying={true}
        {...noopProps()}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('Apply button enabled even when all decisions are skip + keep + keep (pitfall #71)', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({
          decisions: { p1: 'skip' },
          settingsDecision: 'keep',
          teamPoolDecision: 'keep',
        })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Apply Import' })).toBeEnabled();
  });

  it('aria-busy=true on Apply button during apply', () => {
    render(
      <ImportPreviewSection
        preview={makePreview()}
        isApplying={true}
        {...noopProps()}
      />,
    );
    expect(screen.getByRole('button', { name: /Importing/ })).toHaveAttribute('aria-busy', 'true');
  });

  it('duplicate notice rendered when duplicatesDropped > 0; count correct (singular)', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({ duplicatesDropped: 1 })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(
      screen.getByText('1 project had a duplicate ID and was removed from the import.'),
    ).toBeInTheDocument();
  });

  it('duplicate notice rendered when duplicatesDropped > 0; count correct (plural)', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({ duplicatesDropped: 3 })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(
      screen.getByText('3 projects had duplicate IDs and were removed from the import.'),
    ).toBeInTheDocument();
  });

  it('"N of M from file" label shown when duplicatesDropped > 0', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({ duplicatesDropped: 2 })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    // 1 shown + 2 dropped = 3 total
    expect(screen.getByText('Projects (1 of 3 from file)')).toBeInTheDocument();
  });

  // v0.50.0: B.3 REMOVED (APPROVED-WORDS B.3; the SPEC's §11). Signed in, the page waits for the account's list before
  // it shows anything (§6.1), so "may still be loading" no longer happens. Rewritten in place from v0.49.3's "hint shown"
  // case; its sibling "says the Projects page, not the dashboard" is retired (DELETED-TESTS item 2), its no-"dashboard"
  // assertion moved here.
  it('B.3 removed: no cloud-sync loading hint in cloud mode with an empty list', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({ mode: 'cloud', existingProjects: [] })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    // Presence first (DELETED-TESTS I2-1/2): the section rendered, with the incoming project the line used to sit above.
    expect(screen.getByText('Projects (1 incoming)')).toBeInTheDocument();
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.queryByText(/If you just enabled cloud sync/i)).toBeNull();
    expect(screen.queryByText(/may still be loading/i)).toBeNull();
    expect(screen.queryByText(/dashboard/i)).toBeNull();
  });

  it('cloud-mode hydration hint NOT shown when existingProjects is non-empty', () => {
    render(
      <ImportPreviewSection
        preview={makePreview({
          mode: 'cloud',
          existingProjects: [makeProject({ id: 'existing-1' })],
        })}
        isApplying={false}
        {...noopProps()}
      />,
    );
    expect(
      screen.queryByText(/cloud sync/i),
    ).not.toBeInTheDocument();
  });

  describe('cloudDataReady prop — Apply button gating', () => {
    it('disables Apply and shows tooltip when cloudDataReady=false in cloud mode', () => {
      render(
        <ImportPreviewSection
          {...noopProps()}
          isApplying={false}
          preview={makePreview({ mode: 'cloud' })}
          cloudDataReady={false}
        />,
      );
      const applyBtn = screen.getByRole('button', { name: /Apply Import/i });
      expect(applyBtn).toBeDisabled();
      expect(applyBtn).toHaveAttribute('title', expect.stringContaining('Waiting'));
    });

    it('the disabled Apply tooltip says "the Projects page", not "the dashboard" (v0.47.1, B1-b)', () => {
      render(
        <ImportPreviewSection
          {...noopProps()}
          isApplying={false}
          preview={makePreview({ mode: 'cloud' })}
          cloudDataReady={false}
        />,
      );
      expect(screen.getByRole('button', { name: /Apply Import/i })).toHaveAttribute(
        'title',
        'Waiting for cloud projects to load — close this dialog and re-open your file after the Projects page shows your existing projects',
      );
    });

    it('enables Apply when cloudDataReady=true in cloud mode', () => {
      render(
        <ImportPreviewSection
          {...noopProps()}
          isApplying={false}
          preview={makePreview({ mode: 'cloud' })}
          cloudDataReady={true}
        />,
      );
      expect(screen.getByRole('button', { name: /Apply Import/i })).not.toBeDisabled();
    });

    it('enables Apply in local mode regardless of cloudDataReady', () => {
      render(
        <ImportPreviewSection
          {...noopProps()}
          isApplying={false}
          preview={makePreview({ mode: 'local' })}
          cloudDataReady={false}
        />,
      );
      expect(screen.getByRole('button', { name: /Apply Import/i })).not.toBeDisabled();
    });
  });
});

// ── v0.49.0: the unpriced-roles notice (R2) and the empty-workspace note (R3) ──
//
// Both are pure functions of the preview, so they must follow every click on
// the Settings, Team Pool and per-project buttons. The host below holds the
// preview in state and applies each callback the way useImportState's setters
// do, so these tests click real buttons rather than re-rendering by hand.

function settingsWith(laborRates: Settings['laborRates']): Settings {
  return {
    discountRateAnnual: 0.05,
    laborRates,
    holidays: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
  };
}

function projectAssigning(id: string, name: string, poolMemberIds: string[]): Project {
  const base = makeProject({ id, name });
  return {
    ...base,
    reforecasts: [
      {
        ...base.reforecasts[0],
        assignments: poolMemberIds.map((poolMemberId) => ({ id: `as_${id}_${poolMemberId}`, poolMemberId })),
      },
    ],
  };
}

const IMPORTED_POOL: PoolMember[] = [
  { id: 'm1', name: 'Imported One', role: 'Analyst' },
  { id: 'm2', name: 'Imported Two', role: 'Tester' },
];

/**
 * A workspace that already has a project (so Settings defaults to Keep), local
 * rates {Dev}, and a file whose rates are `fileRates` and whose pool is
 * Analyst + Tester. "Alpha Project" assigns both; "Beta Project" assigns Tester.
 */
function rolesPreview(fileRates: Settings['laborRates'], over: Partial<MergePreview> = {}): MergePreview {
  const projects = [
    projectAssigning('pa', 'Alpha Project', ['m1', 'm2']),
    projectAssigning('pb', 'Beta Project', ['m2']),
  ];
  return {
    incomingState: {
      version: '0.30.0',
      msbExportKind: 'dataset',
      settings: settingsWith(fileRates),
      teamPool: IMPORTED_POOL,
      projects,
    },
    existingProjects: [makeProject({ id: 'local', name: 'Local Project' })],
    existingOwnership: {},
    existingSettings: settingsWith([{ role: 'Dev', hourlyRate: 100 }]),
    existingTeamPool: [],
    unreadable: { settings: false, teamPool: false },
    decisions: { pa: 'add', pb: 'add' },
    conflicts: {},
    settingsDecision: 'keep',
    teamPoolDecision: 'merge',
    mode: 'local',
    duplicatesDropped: 0,
    ...over,
  };
}

function StatefulHost({ initial }: { initial: MergePreview }) {
  const [preview, setPreview] = useState(initial);
  return (
    <ImportPreviewSection
      preview={preview}
      isApplying={false}
      onDecision={(id, d) => setPreview((p) => ({ ...p, decisions: { ...p.decisions, [id]: d } }))}
      onSettingsDecision={(d) => setPreview((p) => ({ ...p, settingsDecision: d }))}
      onTeamPoolDecision={(d) => setPreview((p) => ({ ...p, teamPoolDecision: d }))}
      onApply={vi.fn()}
      onCancel={vi.fn()}
    />
  );
}

const UNPRICED = /costed at \$0/;
const KEEP_BOTH =
  '2 roles in the imported projects have no rate in your labor rates, so they will be costed at $0: ' +
  "Analyst, Tester. To use the file's own rates, choose Replace with imported. " +
  'That also replaces your holidays, dashboard thresholds and discount rate.';

function clickSettings(label: 'Keep current' | 'Replace with imported') {
  const group = screen.getByRole('group', { name: 'Settings import decision' });
  fireEvent.click(within(group).getByRole('button', { name: label }));
}

function clickProject(name: string, decision: 'Add' | 'Skip' | 'Replace') {
  const group = screen.getByRole('group', { name: `Decision for ${name}` });
  fireEvent.click(within(group).getByRole('button', { name: decision }));
}

describe('ImportPreviewSection — roles with no rate (v0.49.0)', () => {
  it('[FAILS-TODAY] under Keep, names the roles that will cost $0 and offers Replace with imported', () => {
    render(<StatefulHost initial={rolesPreview([{ role: 'Analyst', hourlyRate: 120 }])} />);
    expect(screen.getByText(UNPRICED).textContent).toBe(KEEP_BOTH);
  });

  it("[FAILS-TODAY] switching Settings to Replace re-checks against the file's rates (singular)", () => {
    render(<StatefulHost initial={rolesPreview([{ role: 'Analyst', hourlyRate: 120 }])} />);
    clickSettings('Replace with imported');
    expect(screen.getByText(UNPRICED).textContent).toBe(
      "1 role in the imported projects has no rate in the file's labor rates, so it will be costed at $0: Tester.",
    );
  });

  it("[FAILS-TODAY] disappears once every role is priced (the file's rates, after Replace)", () => {
    render(
      <StatefulHost
        initial={rolesPreview([
          { role: 'Analyst', hourlyRate: 120 },
          { role: 'Tester', hourlyRate: 90 },
        ])}
      />,
    );
    // Present first, so the absence below is not vacuous.
    expect(screen.getByText(UNPRICED).textContent).toBe(KEEP_BOTH);
    clickSettings('Replace with imported');
    expect(screen.queryByText(UNPRICED)).toBeNull();
  });

  it('[FAILS-TODAY] follows the per-project buttons: a skipped project stops counting', () => {
    render(<StatefulHost initial={rolesPreview([{ role: 'Analyst', hourlyRate: 120 }])} />);
    expect(screen.getByText(UNPRICED).textContent).toBe(KEEP_BOTH);
    clickProject('Alpha Project', 'Skip');
    // Only Beta's Tester is left, and the file's rates do not price Tester, so
    // the remedy is not offered.
    expect(screen.getByText(UNPRICED).textContent).toBe(
      '1 role in the imported projects has no rate in your labor rates, so it will be costed at $0: Tester.',
    );
    clickProject('Beta Project', 'Skip');
    expect(screen.queryByText(UNPRICED)).toBeNull();
  });

  it('[FAILS-TODAY] says it cannot check when the current labor rates could not be read', () => {
    render(
      <StatefulHost
        initial={rolesPreview([{ role: 'Analyst', hourlyRate: 120 }], { existingSettings: null })}
      />,
    );
    expect(screen.getByText(/cannot check/).textContent).toBe(
      'Your current labor rates could not be read, so this preview cannot check which imported roles have a rate.',
    );
    expect(screen.queryByText(UNPRICED)).toBeNull();
  });
});

describe('ImportPreviewSection — rates existing projects would lose (v0.50.4)', () => {
  const LOSS = /would lose/;
  /** `rolesPreview`, whose local project now has a Dev, the one role priced here; the file does not price it. */
  const withDev = (over: Partial<MergePreview> = {}) => rolesPreview([{ role: 'Analyst', hourlyRate: 120 }], {
    existingProjects: [projectAssigning('local', 'Local Project', ['dev'])],
    existingTeamPool: [{ id: 'dev', name: 'Local Dev', role: 'Dev' }],
    ...over,
  });

  it('[FAILS-TODAY] appears with Replace with imported, in the live region, and goes with Keep current', () => {
    render(<StatefulHost initial={withDev()} />);
    expect(screen.queryByText(LOSS)).toBeNull();
    clickSettings('Replace with imported');
    const notice = screen.getByText(LOSS);
    expect(notice.textContent).toBe(
      '1 role in your existing projects would lose its rate and be costed at $0: Dev. To keep your rates, choose Keep current.',
    );
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull();
    // The imported projects' own notice is a separate line, and both show.
    expect(screen.getByText(/in the imported projects/).textContent).toContain('Tester');
    clickSettings('Keep current');
    expect(screen.queryByText(LOSS)).toBeNull();
  });

  it('[FAILS-TODAY] follows the per-project buttons: a project the import replaces stops counting', () => {
    render(<StatefulHost initial={withDev({
      settingsDecision: 'replace',
      decisions: { pa: 'skip', pb: 'skip' },
      conflicts: { pa: { type: 'name', existingId: 'local', existingName: 'Local Project' } },
    })} />);
    expect(screen.getByText(LOSS)).toBeTruthy();
    clickProject('Alpha Project', 'Replace');
    expect(screen.queryByText(LOSS)).toBeNull();
  });
});

describe('ImportPreviewSection — settings selected in an empty workspace (v0.49.0)', () => {
  const NOTE = /no projects or team members yet/;

  it('[FAILS-TODAY] explains the Replace default while it stands, and hides when Keep is chosen', () => {
    render(
      <StatefulHost
        initial={makePreview({
          settingsDecision: 'replace',
          existingProjects: [],
          existingTeamPool: [],
          mode: 'local',
        })}
      />,
    );
    expect(screen.getByText(NOTE).textContent).toBe(
      "Your workspace has no projects or team members yet, so the file's settings are selected.",
    );
    clickSettings('Keep current');
    expect(screen.queryByText(NOTE)).toBeNull();
    // Accepted: choosing Replace again brings the explanation back.
    clickSettings('Replace with imported');
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('[FALSIFY-AFTER] is not shown for Replace in a workspace that has a project', () => {
    // Refuses a note keyed on the Settings choice alone. Absence is evidence only
    // beside the test above, which shows the same note present.
    render(
      <StatefulHost
        initial={makePreview({
          settingsDecision: 'replace',
          existingProjects: [makeProject({ id: 'local', name: 'Local Project' })],
          existingTeamPool: [],
          mode: 'local',
        })}
      />,
    );
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});

/**
 * v0.49.1 — stored settings or a stored team pool that cannot be read at all.
 *
 * ⚠️ The lines key on the REASON (`preview.unreadable`), never on a null: a
 * cloud read can fail for a moment over good data. Each absence test below is
 * evidence only beside its present twin.
 */
describe('ImportPreviewSection — unreadable stored data (v0.49.1)', () => {
  const SETTINGS_LINE = /Your saved settings could not be read/;
  const POOL_LINE = /Your saved team pool could not be read/;

  function clickTeamPool(label: 'Keep current' | 'Merge (add new)' | 'Replace') {
    const group = screen.getByRole('group', { name: 'Team pool import decision' });
    fireEvent.click(within(group).getByRole('button', { name: label }));
  }

  it('[FAILS-TODAY] unreadable settings: the preview says Replace with imported replaces them, under either choice', () => {
    render(
      <StatefulHost
        initial={makePreview({ existingSettings: null, unreadable: { settings: true, teamPool: false } })}
      />,
    );
    expect(screen.getByText(SETTINGS_LINE).textContent).toBe(
      "Your saved settings could not be read. Choosing “Replace with imported” replaces them " +
        "with this file's settings; with “Keep current” they stay unreadable.",
    );
    clickSettings('Replace with imported');
    expect(screen.getByText(SETTINGS_LINE)).toBeInTheDocument();
  });

  it('[REGRESSION] settings that failed to load for any other reason get no such line', () => {
    render(<StatefulHost initial={makePreview({ existingSettings: null })} />);
    expect(screen.queryByText(SETTINGS_LINE)).toBeNull();
  });

  it('[FAILS-TODAY] unreadable pool: the preview says the members cannot be added, under Merge and Replace only', () => {
    render(
      <StatefulHost
        initial={makePreview({
          existingTeamPool: null,
          unreadable: { settings: false, teamPool: true },
          teamPoolDecision: 'merge',
        })}
      />,
    );
    expect(screen.getByText(POOL_LINE).textContent).toBe(
      "Your saved team pool could not be read, so this file's team members cannot be added. " +
        'Imported projects will show them as (Unknown).',
    );
    clickTeamPool('Keep current');
    expect(screen.queryByText(POOL_LINE), 'Keep does not try to write the pool').toBeNull();
    clickTeamPool('Replace');
    expect(screen.getByText(POOL_LINE)).toBeInTheDocument();
  });

  it('[REGRESSION] a pool that failed to load for any other reason gets no such line', () => {
    render(
      <StatefulHost initial={makePreview({ existingTeamPool: null, teamPoolDecision: 'merge' })} />,
    );
    expect(screen.queryByText(POOL_LINE)).toBeNull();
  });
});

describe('ImportBanner', () => {
  function makeResult(over: Partial<ImportMergeResult> = {}): ImportMergeResult {
    return {
      addedCount: 0,
      replacedCount: 0,
      skippedCount: 0,
      errorCount: 0,
      errorMessages: [],
      ...over,
    };
  }

  it('renders with role=status for no-error result', () => {
    render(<ImportBanner result={makeResult({ addedCount: 1 })} onDismiss={() => {}} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('renders with role=alert for error result', () => {
    render(
      <ImportBanner
        result={makeResult({ errorCount: 1, errorMessages: ['boom'] })}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows error messages list when errorCount > 0', () => {
    render(
      <ImportBanner
        result={makeResult({ errorCount: 2, errorMessages: ['err A', 'err B'] })}
        onDismiss={() => {}}
      />,
    );
    expect(screen.getByText('err A')).toBeInTheDocument();
    expect(screen.getByText('err B')).toBeInTheDocument();
  });
});

