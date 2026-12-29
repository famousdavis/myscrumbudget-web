// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { use, useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { APP_NAME, MAX_FORECAST_MONTHS } from '@/lib/constants';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useProject } from '@/features/projects/hooks/useProject';
import { useProjects } from '@/features/projects/hooks/useProjects';
import { useSettings } from '@/features/settings/hooks/useSettings';
import { useTeamPool } from '@/features/team/hooks/useTeamPool';
import { useTeam } from '@/features/team/hooks/useTeam';
import { useReforecast } from '@/features/reforecast/hooks/useReforecast';
import { ProjectSummary } from '@/features/projects/components/ProjectSummary';
import { CharterBudgetPanel } from '@/features/projects/components/CharterBudgetPanel';
import type { CharterBudget } from '@/types/domain';
import { ConfirmDialog } from '@/components/BaseDialog';
import { HeadingRow } from '@/components/HeadingRow';
import { AllocationGrid } from '@/features/reforecast/components/AllocationGrid';
import { ReforecastToolbar } from '@/features/reforecast/components/ReforecastToolbar';
import { ReforecastNotes } from '@/features/reforecast/components/ReforecastNotes';
import { ResourcePlanExcelPanel } from '@/features/reforecast/components/ResourcePlanExcelPanel';
import { ProductivityWindowPanel } from '@/features/reforecast/components/ProductivityWindowPanel';
import { ForecastMetricsPanel } from '@/features/projects/components/ForecastMetricsPanel';
import { effectiveLaborRates } from '@/lib/utils/costSnapshot';
import { CostBasisNotice } from '@/features/projects/components/CostBasisNotice';
import { useProjectMetrics } from '@/features/projects/hooks/useProjectMetrics';
import { MonthlyCostBarChart } from '@/components/charts/MonthlyCostBarChart';
import { CumulativeCostLineChart } from '@/components/charts/CumulativeCostLineChart';
import { TrashIcon } from '@/components/icons/TrashIcon';
import { UndoIcon } from '@/components/icons/UndoIcon';
import { RedoIcon } from '@/components/icons/RedoIcon';
import { useKeyboardShortcut } from '@/hooks/useKeyboardShortcut';
import { CopyImageButton } from '@/components/CopyImageButton';
import { CostByPeriodTable } from '@/components/CostByPeriodTable';
import { HistoricalCostsTable } from '@/components/HistoricalCostsTable';
import { PrintableReport } from '@/components/PrintableReport';
import { generateMonthRange } from '@/lib/utils/dates';
import { buildChartData } from '@/lib/utils/buildChartData';
import { BulkSharingSection } from '@/features/projects/components/BulkSharingSection';
import { SkeletonProjectDetail } from '@/components/Skeleton';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useCloudLoadNotice } from '@/features/projects/hooks/useCloudLoadNotice';
import { useStoredRatesRefresh } from '@/features/projects/hooks/useStoredRatesRefresh';
import { ForecastWindowNotice } from '@/features/projects/components/ForecastWindowNotice';
import { UnreachableBody } from '@/features/account/components/UnreachableBody';
import { ICON_REST } from '@/components/icons/iconRest';

/**
 * ⚠️ THE BOUNDARY IS THE PAGE'S OUTERMOST ELEMENT (v0.44.6). The hooks that
 * load the project and compute its metrics run inside `ProjectDetail`, so an
 * error any of them raises while rendering is contained here instead of
 * blanking the app. Any member of a shared project can write its document.
 */
export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <ErrorBoundary label="project-page" fallback={<ProjectLoadFailed />}>
      <ProjectDetail id={id} />
    </ErrorBoundary>
  );
}

/** The heading row while there is no project to name: loading, not found, or failed (FRAME26, v0.45.0, contract §7). */
function UnnamedProjectHeading() {
  return <HeadingRow>Project</HeadingRow>;
}

function ProjectLoadFailed() {
  return (
    <div>
      <UnnamedProjectHeading />
      <div role="alert" className="sf-below rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
        <p className="font-medium">This project could not be displayed.</p>
        <p className="mt-1">
          Part of its data is in a form this app cannot show. Nothing was changed.{' '}
          <Link href="/" className="underline">Back to Projects</Link>
        </p>
      </div>
    </div>
  );
}

function ProjectDetail({ id }: { id: string }) {
  const {
    project,
    loading,
    updateProject,
    flush,
    undo,
    redo,
    canUndo,
    canRedo,
    beginUndoGroup,
    endUndoGroup,
    loadState,
    retryLoad,
  } = useProject(id);

  useEffect(() => () => { flush(); }, [flush]);

  // Ctrl/Cmd+Z = undo, Ctrl/Cmd+Shift+Z = redo. Tristate `shift` keeps the
  // two handlers from cross-firing on Ctrl+Shift+Z. Listeners unregister
  // when the page unmounts, so undo/redo is correctly scoped to the project
  // detail route.
  useKeyboardShortcut('z', undo, { ctrl: true, shift: false });
  useKeyboardShortcut('Z', redo, { ctrl: true, shift: true });

  // Customize document.title so the browser's print-page header (configured
  // in print options) reads "MyScrumBudget for {project} - {date}" — matches
  // SPERT Scheduler's pattern. Uses local-time date construction (not
  // toISOString) so the date doesn't drift to UTC's "tomorrow" on evenings
  // west of GMT. Restores the previous title on unmount or project change.
  useEffect(() => {
    if (!project) return;
    const previous = document.title;
    const todayLong = new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    document.title = `${APP_NAME} for ${project.name} - ${todayLong}`;
    return () => { document.title = previous; };
  }, [project]);
  const { deleteProject } = useProjects();
  const { settings } = useSettings();
  const { pool, loadState: poolLoadState, addPoolMember, unarchivePoolMember } = useTeamPool();
  const { members, addAssignment, removeAssignment, reorderAssignments, sortAssignments } = useTeam({
    project,
    updateProject,
    pool,
  });
  const {
    reforecasts,
    activeReforecast,
    allocationMap,
    productivityWindows,
    onAllocationChange,
    onAllocationsChange,
    switchReforecast,
    createReforecast,
    deleteReforecast,
    addProductivityWindow,
    updateProductivityWindow,
    removeProductivityWindow,
    updateActualCost,
    updateBaselineBudget,
    applyCharterBudget,
    updateReforecastDate,
    updateActualsThroughDate,
    updateHistoricalCosts,
    updateNotes,
    updateName,
  } = useReforecast({
    project,
    updateProject,
  });
  useCloudLoadNotice(project);
  useStoredRatesRefresh(project);
  const actualCost = activeReforecast?.actualCost ?? 0;
  const baselineBudget = activeReforecast?.baselineBudget ?? 0;
  const reforecastDate = activeReforecast?.reforecastDate ?? '';
  const actualsThroughDate = activeReforecast?.actualsThroughDate;
  const metrics = useProjectMetrics(project, settings, pool);
  const router = useRouter();
  const [showDelete, setShowDelete] = useState(false);
  const [charterOpen, setCharterOpen] = useState(false);
  const charterPanelRef = useRef<HTMLDivElement>(null);
  // Charter staleness: live ETC drifted from the stored charter's
  // etcAtCalculation. Computed ONCE here and passed to both the summary badge
  // and the panel so they can't disagree. Cents-rounded compare avoids false
  // positives from float/summation drift; no allocations (metrics === null)
  // reads as indeterminate → treated as stale/muted (and never dereferences etc).
  const charterStale = useMemo(() => {
    const cb = activeReforecast?.charterBudget;
    if (!cb) return false;
    if (!metrics) return true;
    return Math.round(cb.etcAtCalculation * 100) !== Math.round(metrics.etc * 100);
  }, [activeReforecast, metrics]);
  const handleApplyCharter = useCallback(
    (cb: CharterBudget) => {
      applyCharterBudget(cb);
      flush(); // durable before the panel reports success (mirrors undo/redo)
    },
    [applyCharterBudget, flush],
  );
  const openCharterPanel = useCallback(() => {
    setCharterOpen(true);
    // Defer the scroll until the controlled-open render expands the panel.
    requestAnimationFrame(() =>
      charterPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    );
  }, []);
  const monthlyChartRef = useRef<HTMLDivElement>(null);
  const cumulativeChartRef = useRef<HTMLDivElement>(null);

  // v0.29.0: months are now driven by the active reforecast's window,
  // not the project's. Each reforecast carries an independent window.
  const months = useMemo(() => {
    if (!activeReforecast) return [];
    const startMonth = activeReforecast.startDate.slice(0, 7);
    const endMonth = activeReforecast.endDate.slice(0, 7);
    // v0.44.6: capped like the calc engine; ForecastWindowNotice says so.
    return generateMonthRange(startMonth, endMonth, MAX_FORECAST_MONTHS);
  }, [activeReforecast]);

  const chartData = useMemo(() => {
    if (!activeReforecast) return [];
    return buildChartData(
      activeReforecast.historicalCosts,
      metrics?.monthlyData ?? [],
      activeReforecast.actualsThroughDate,
      activeReforecast.startDate,
      activeReforecast.actualCost ?? 0,
    );
  }, [activeReforecast, metrics?.monthlyData]);

  // FRAME26 (v0.45.0): every state keeps the frame's heading row; only the body shows loading (contract §7). With no
  // project to name, the `h1` reads "Project".
  // v0.50.0 (§6.2): the first load failed. Never "Project not found."; the hook keeps trying.
  if (loadState === 'unreachable') {
    return (
      <div>
        <UnnamedProjectHeading />
        <UnreachableBody onRetry={() => { void retryLoad(); }} />
      </div>
    );
  }

  if (loading) {
    return (
      <div>
        <UnnamedProjectHeading />
        <div className="sf-below">
          <SkeletonProjectDetail />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div>
        <UnnamedProjectHeading />
        <div className="sf-below">
          <p className="text-zinc-500 dark:text-zinc-400">Project not found.</p>
          <Link
            href="/"
            className="mt-2 inline-block text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
          >
            Back to Projects
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {/* FRAME26 (v0.45.0): the frame's heading row. The project's name is the `h1`, cut short with an ellipsis and
          given in full in `title`; the project's actions sit on the row in the toolbar's geometry, each 36 px through
          `.sf-btn` (their colours, hover, `print:hidden` and disabled rules are unchanged). The row stays the FIRST
          child of this root, beside `.print-report`, so the print rules hide it (globals.css rule 4). */}
      <HeadingRow
        title={project.name}
        toolbar={
          <div className="sf-toolbar" data-sf="toolbar">
            <Link
              href={`/projects/${project.id}/edit`}
              className="sf-btn rounded border border-zinc-300 px-3 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Edit
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="sf-btn rounded px-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 print:hidden"
              title="Print Report (or Save as PDF)"
              aria-label="Print Report"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z"
                />
              </svg>
              Print
            </button>
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              className="sf-btn rounded px-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:disabled:hover:bg-transparent print:hidden"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <UndoIcon className="h-4 w-4" />
              Undo
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!canRedo}
              className="sf-btn rounded px-2 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:disabled:hover:bg-transparent print:hidden"
              title="Redo (Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <RedoIcon className="h-4 w-4" />
              Redo
            </button>
            <button
              type="button"
              onClick={() => setShowDelete(true)}
              className={`sf-btn w-9 justify-center rounded ${ICON_REST} hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400`}
              title="Delete project"
              aria-label="Delete project"
            >
              <TrashIcon className="h-5 w-5" />
            </button>
          </div>
        }
      >
        {project.name}
      </HeadingRow>

      <div className="sf-below">
        <ForecastWindowNotice reforecast={activeReforecast} />
        <ProjectSummary
          project={project}
          activeReforecast={activeReforecast ?? null}
          metrics={metrics}
          actualCost={actualCost}
          baselineBudget={baselineBudget}
          trafficLightThresholds={settings?.trafficLightThresholds}
          onActualCostChange={updateActualCost}
          onBaselineBudgetChange={updateBaselineBudget}
          charterBudget={activeReforecast?.charterBudget}
          charterStale={charterStale}
          onOpenCharter={openCharterPanel}
        />
      </div>

      <div ref={charterPanelRef}>
        <CharterBudgetPanel
          key={activeReforecast?.id ?? 'none'}
          etc={metrics ? metrics.etc : null}
          existing={activeReforecast?.charterBudget}
          stale={charterStale}
          open={charterOpen}
          onOpenChange={setCharterOpen}
          onApply={handleApplyCharter}
        />
      </div>

      {/* Allocation Grid */}
      <div className="mt-8">
        <h2 className="text-lg font-semibold">Allocations</h2>
        <div className="mt-3">
          <ReforecastToolbar
            reforecasts={reforecasts}
            activeReforecastId={project.activeReforecastId}
            reforecastDate={reforecastDate}
            actualsThroughDate={actualsThroughDate}
            reforecastStartDate={activeReforecast?.startDate ?? project.startDate}
            reforecastEndDate={activeReforecast?.endDate ?? project.endDate}
            onSwitch={switchReforecast}
            onCreate={createReforecast}
            onDelete={deleteReforecast}
            onRename={updateName}
            onReforecastDateChange={updateReforecastDate}
            onActualsThroughDateChange={updateActualsThroughDate}
          />
        </div>
        {activeReforecast && (
          <div className="mt-3">
            <ReforecastNotes
              key={activeReforecast.id}
              value={activeReforecast.notes ?? ''}
              onChange={updateNotes}
              onBeginEdit={beginUndoGroup}
              onEndEdit={endUndoGroup}
            />
          </div>
        )}
        <div className="mt-3">
          {/* ⚠️ `laborRates` comes from `effectiveLaborRates` (v0.39.0): the
              project's own cost snapshot when it carries one, otherwise the
              reader's `settings?.laborRates`. It is deliberately NOT `?? []`,
              and that rule is unchanged and still load-bearing — this page
              discards useSettings' `loading` and the grid below has no
              `settings &&` guard (the one further down wraps the Excel panel),
              so `settings` really is null on the first render. Defaulting to an
              empty list would flag EVERY member's role as rate-less mid-fetch;
              `undefined` means "not loaded yet" and flags nobody.
              ⚠️ The helper preserves that: it returns `undefined` when there is
              neither a snapshot nor loaded settings. Do not add `?? []` to it
              or here. */}
          {/* ⚠️ v0.41.0: the two cost-basis signals, read-only and adjacent to
              the grid on purpose — NOT in ProjectSummary's fixed tile row,
              because the aggregate is only trustworthy beside the per-row
              markers it agrees with. It takes `project` and `settings` and
              resolves `effectiveLaborRates` ITSELF rather than being handed the
              value computed below: that is what makes "evaluates against the
              PUBLISHED card" a testable property of the component instead of a
              property of this line. There is no project-detail-page test host
              (v0.37.5 measured that standing one up costs more than the item),
              so this line is the untested residual — one typechecked prop
              triple, deliberately smaller than the expression v0.37.5 left. */}
          <CostBasisNotice project={project} settings={settings} members={members} />
          <AllocationGrid
            months={months}
            teamMembers={members}
            allocationMap={allocationMap}
            onAllocationChange={onAllocationChange}
            onAllocationsChange={onAllocationsChange}
            onMemberDelete={removeAssignment}
            onMemberAdd={addAssignment}
            onReorder={reorderAssignments}
            onSort={sortAssignments}
            pool={pool}
            monthlyData={metrics?.monthlyData}
            actualsThroughDate={actualsThroughDate}
            laborRates={effectiveLaborRates(project, settings)}
          />
        </div>
        {/* ⚠️ v0.39.0 DELIBERATELY passes the READER's `settings` here, not
            `effectiveSettings(project, settings)`. This panel's Excel import
            writes roles into the reader's GLOBAL, cross-project team pool — a
            per-user store that lives outside the project — so feeding it the
            owner's rate card would let one project's snapshot decide what goes
            into another user's pool. That is a semantic change nobody has
            decided, and it costs nothing to defer: no snapshot exists in this
            release, so the site is inert either way. OPEN QUESTION for v0.40.0,
            when a writer exists. */}
        {/* v0.50.0 (LIVE-01): the Excel import writes the team pool, so it is not rendered until the account's pool
            has loaded; an import built on the empty display pool replaced the account's pool at 218482c. */}
        {activeReforecast && settings && poolLoadState === 'loaded' && (
          <ResourcePlanExcelPanel
            project={project}
            activeReforecast={activeReforecast}
            members={members}
            allocationMap={allocationMap}
            months={months}
            pool={pool}
            settings={settings}
            updateProject={updateProject}
            addPoolMember={addPoolMember}
            unarchivePoolMember={unarchivePoolMember}
          />
        )}
      </div>

      {/* Productivity Windows */}
      {activeReforecast && (
        <div className="mt-8">
          <ProductivityWindowPanel
            windows={productivityWindows}
            rfStartDate={activeReforecast.startDate}
            rfEndDate={activeReforecast.endDate}
            onAdd={addProductivityWindow}
            onUpdate={updateProductivityWindow}
            onRemove={removeProductivityWindow}
          />
        </div>
      )}

      {/* Forecast Metrics */}
      <div className="mt-8">
        <h2 className="text-lg font-semibold">Forecast Metrics</h2>
        <div className="mt-3">
          <ForecastMetricsPanel metrics={metrics} />
        </div>
      </div>

      {/* Charts */}
      {metrics && metrics.monthlyData.length > 0 && (
        <div className="mt-8">
          <h2 className="text-lg font-semibold">Cost Charts</h2>
          <div className="mt-3 grid gap-6 lg:grid-cols-2">
            <div ref={monthlyChartRef} className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-medium text-zinc-600 dark:text-zinc-400">Monthly Cost</h3>
                <CopyImageButton targetRef={monthlyChartRef} />
              </div>
              <MonthlyCostBarChart monthlyData={chartData} />
            </div>
            <div ref={cumulativeChartRef} className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-medium text-zinc-600 dark:text-zinc-400">Cumulative Cost vs Budget</h3>
                <CopyImageButton targetRef={cumulativeChartRef} />
              </div>
              <CumulativeCostLineChart
                monthlyData={chartData}
                baselineBudget={baselineBudget}
              />
            </div>
          </div>
        </div>
      )}

      {/* Historical Costs Breakdown */}
      {activeReforecast && (
        <div className="mt-8">
          <HistoricalCostsTable
            activeReforecast={activeReforecast}
            onUpdate={updateHistoricalCosts}
          />
        </div>
      )}

      {/* Cost by Period */}
      {metrics && metrics.monthlyData.length > 0 && (
        <div className="mt-8">
          <h2 className="text-lg font-semibold">Cost by Period</h2>
          <div className="mt-3">
            <CostByPeriodTable
              monthlyData={metrics.monthlyData}
              actualCost={actualCost}
            />
          </div>
        </div>
      )}

      {/* Sharing (cloud mode, owner only).
          v0.28.2 (L1): legacy SharingSection branch removed; bulk
          invitations have been the only path since v0.28.0 PR 3 flipped
          INVITATIONS_ENABLED permanently. The flag is preserved in
          featureFlags.ts as a forward-compat doc-style toggle but no
          longer gates rendering here. */}
      <div className="mt-8">
        <BulkSharingSection
          projectId={project.id}
          projectName={project.name}
          flushPendingSave={flush}
          onLeft={() => router.push('/')}
        />
      </div>

      {showDelete && (
        <ConfirmDialog
          title="Delete Project"
          message={<>Are you sure you want to delete <strong>{project.name}</strong>? This action cannot be undone.</>}
          onConfirm={async () => {
            await deleteProject(project.id);
            router.push('/');
          }}
          onCancel={() => setShowDelete(false)}
        />
      )}

      <PrintableReport
        project={project}
        activeReforecast={activeReforecast ?? null}
        metrics={metrics}
        chartData={chartData}
        baselineBudget={baselineBudget}
        actualCost={actualCost}
        trafficLightThresholds={settings?.trafficLightThresholds}
      />
    </div>
  );
}
