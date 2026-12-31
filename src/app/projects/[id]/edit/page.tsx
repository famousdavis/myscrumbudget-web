// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { use, useEffect, useRef, useState } from 'react';
import { boundedFlush } from '@/lib/storage/pendingSaveRegistry';
import { addToastGlobal } from '@/components/Toast';
import Link from 'next/link';
import { useProject } from '@/features/projects/hooks/useProject';
import { useReforecast } from '@/features/reforecast/hooks/useReforecast';
import { ProjectForm } from '@/features/projects/components/ProjectForm';
import { BaseDialog, dialogButtonStyles } from '@/components/BaseDialog';
import { Skeleton } from '@/components/Skeleton';
import { HeadingRow } from '@/components/HeadingRow';
import { sanitizeCurrency } from '@/lib/utils/format';
import { withTypedBudget } from '@/lib/utils/reforecast';
import { UnreachableBody } from '@/features/account/components/UnreachableBody';
import {
  computeSingleReforecastTimelineChangeSummary,
  summaryHasChanges,
  type TimelineChangeSummary,
} from '@/features/projects/lib/timelineChange';

interface PendingSave {
  summary: TimelineChangeSummary;
  apply: () => void;
}

export default function EditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { project, loading, loadState, retryLoad, updateProject, flush } = useProject(id);
  const {
    activeReforecast,
    commitReforecastStartDate,
    commitReforecastEndDate,
  } = useReforecast({ project, updateProject });

  useEffect(() => () => { flush(); }, [flush]);

  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);
  const rejectRef = useRef<(() => void) | null>(null);

  // v0.50.0 (§6.2; changelog C.6): the first load failed. Never "Project not found."; the hook keeps trying (every 15 s
  // and on `online`), and nothing that writes is rendered (the blind PR reviews' P-03).
  if (loadState === 'unreachable') {
    return (
      <div>
        <HeadingRow>Edit Project</HeadingRow>
        <UnreachableBody onRetry={() => { void retryLoad(); }} />
      </div>
    );
  }

  // FRAME26 (v0.45.0): every state keeps the frame's heading row; only the body shows loading (contract §7).
  if (loading) {
    return (
      <div>
        <HeadingRow>Edit Project</HeadingRow>
        <div className="sf-below max-w-md space-y-4">
          <Skeleton className="h-10 w-full" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div>
        <HeadingRow>Edit Project</HeadingRow>
        <div className="sf-below">
          <p className="text-zinc-500 dark:text-zinc-400">Project not found.</p>
          <Link href="/" className="mt-2 inline-block text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300">
            Back to Projects
          </Link>
        </div>
      </div>
    );
  }

  const rfName = activeReforecast?.name ?? 'Baseline';
  // Date fields reflect the ACTIVE REFORECAST's window (v0.29.1). The project's
  // own startDate/endDate are kept in storage for backward compat but are no
  // longer read or written here.
  const currentStart = activeReforecast?.startDate ?? project.startDate;
  const currentEnd = activeReforecast?.endDate ?? project.endDate;

  return (
    <div>
      <HeadingRow>Edit Project</HeadingRow>
      <div className="sf-below">
        <ProjectForm
          initialData={{
            name: project.name,
            startDate: currentStart,
            endDate: currentEnd,
            // A stored budget that cannot be read shows as $0, not "$NaN".
            baselineBudget: sanitizeCurrency(activeReforecast?.baselineBudget ?? 0),
          }}
          submitLabel="Save Changes"
          exitHref={`/projects/${id}`}
          dateHelperText={
            <>
              Dates apply to the active reforecast (<strong>{rfName}</strong>). Switch reforecasts in the toolbar to edit a different scenario&apos;s window.
            </>
          }
          onSubmit={async (data) => {
            const { name, startDate, endDate, baselineBudget } = data;
            const startChanged = startDate !== currentStart;
            const endChanged = endDate !== currentEnd;

            // Compute the rf timeline-change summary if any date moved.
            const today = new Date().toISOString().slice(0, 10);
            let summary: TimelineChangeSummary | null = null;
            if (activeReforecast && (startChanged || endChanged)) {
              summary = computeSingleReforecastTimelineChangeSummary(
                activeReforecast,
                startDate,
                endDate,
                today,
              );
            }

            // The function that actually writes all changes. Project-level
            // dates (project.startDate / project.endDate) are intentionally
            // NOT touched — they remain in storage as creation-time metadata
            // but no longer drive runtime behavior.
            //
            // Awaits `flush()` so the repo write completes BEFORE the
            // Promise resolves. ProjectForm navigates (`router.replace`) only
            // after `await onSubmit(...)`, and the detail page reloads
            // from the repo on mount — without this await, the navigation
            // beats the save and the user sees stale months (v0.29.2 fix).
            const applyAll = async () => {
              // 1. Project name + baselineBudget (single updateProject call
              //    so the change-tracker sees them atomically).
              updateProject((prev) => {
                const activeId = prev.activeReforecastId ?? prev.reforecasts[0]?.id;
                return {
                  ...prev,
                  name,
                  reforecasts: prev.reforecasts.map((rf) =>
                    rf.id === activeId ? withTypedBudget(rf, baselineBudget) : rf,
                  ),
                };
              });

              // 2. Reforecast window changes route through the same helpers
              //    the v0.29.0 toolbar used. Start first (it may clamp
              //    reforecastDate); end second.
              if (startChanged) commitReforecastStartDate(startDate, today);
              if (endChanged) commitReforecastEndDate(endDate);

              // v0.50.0 (the SPEC's §5.3, C7): bounded at 5 s. At the bound the page behaves as on a failed save (its
              // existing toast, then it navigates); the save stays queued and may still land (R-MSB-17).
              if ((await boundedFlush(flush)) === 'timed-out') {
                addToastGlobal('Failed to save project. Please check your connection.', 'error');
              }
            };

            // If date changes have material effects (allocations trimmed,
            // historical-cost entries removed, reforecastDate clamped,
            // actualsThroughDate clamped, or productivity windows now out of
            // range), present the confirmation dialog before applying.
            if (summary && summaryHasChanges(summary)) {
              return new Promise<void>((resolve, reject) => {
                rejectRef.current = () => {
                  setPendingSave(null);
                  reject(new Error('cancelled'));
                };
                setPendingSave({
                  summary,
                  apply: async () => {
                    await applyAll();
                    setPendingSave(null);
                    resolve();
                  },
                });
              });
            }

            await applyAll();
          }}
        />
      </div>

      {pendingSave && (
        <BaseDialog
          title="Adjust reforecast window"
          actions={
            <>
              <button onClick={() => rejectRef.current?.()} className={dialogButtonStyles.cancel}>
                Cancel
              </button>
              <button onClick={() => pendingSave.apply()} className={dialogButtonStyles.primary}>
                Confirm
              </button>
            </>
          }
        >
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {summaryOnlyFlagsWindows(pendingSave.summary)
              ? "Changing this reforecast's dates will have the following effects:"
              : "Changing this reforecast's dates will affect its existing data:"}
          </p>
          <ul className="mt-2 list-disc pl-5 text-sm text-zinc-600 dark:text-zinc-400">
            {renderSummaryBullets(pendingSave.summary)}
          </ul>
        </BaseDialog>
      )}
    </div>
  );
}

function summaryOnlyFlagsWindows(s: TimelineChangeSummary): boolean {
  return (
    s.productivityWindowsToFlag > 0 &&
    s.allocationsToRemove === 0 &&
    s.historicalCostEntriesToRemove === 0 &&
    s.reforecastDateAdjustment === null &&
    s.actualsThroughDateAdjustment === null
  );
}

function renderSummaryBullets(s: TimelineChangeSummary): React.ReactNode {
  const items: React.ReactNode[] = [];
  if (s.allocationsToRemove > 0) {
    items.push(
      <li key="alloc">
        {s.allocationsToRemove === 1
          ? 'Remove 1 allocation outside the new date range.'
          : `Remove ${s.allocationsToRemove} allocations outside the new date range.`}
      </li>,
    );
  }
  if (s.historicalCostEntriesToRemove > 0) {
    items.push(
      <li key="hist">
        {s.historicalCostEntriesToRemove === 1
          ? 'Remove 1 historical cost entry outside the new range.'
          : `Remove ${s.historicalCostEntriesToRemove} historical cost entries outside the new range.`}
      </li>,
    );
  }
  if (s.productivityWindowsToFlag > 0) {
    items.push(
      <li key="pw">
        {s.productivityWindowsToFlag === 1
          ? '1 productivity window will fall outside the new range and be flagged for review.'
          : `${s.productivityWindowsToFlag} productivity windows will fall outside the new range and be flagged for review.`}
      </li>,
    );
  }
  if (s.reforecastDateAdjustment) {
    items.push(
      <li key="rd">
        Adjust the Reforecast Date from <strong>{s.reforecastDateAdjustment.from}</strong> to{' '}
        <strong>{s.reforecastDateAdjustment.to}</strong>.
      </li>,
    );
  }
  if (s.actualsThroughDateAdjustment) {
    items.push(
      <li key="atd">
        Adjust the Actuals Through date from <strong>{s.actualsThroughDateAdjustment.from}</strong>{' '}
        to <strong>{s.actualsThroughDateAdjustment.to}</strong>.
      </li>,
    );
  }
  return items;
}
