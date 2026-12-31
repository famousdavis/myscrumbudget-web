// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

/**
 * The right-hand side of the Charter Budget panel once work has started (v0.51.0): whether the current budget covers the
 * plan, and if it does not, the new budget and what changed.
 *
 * The app never suggests a lower budget. When the current one covers the plan this says so and shows no other figure;
 * lowering it is the person's own choice, and it is asked about first.
 *
 * ⚠️ Every sentence here was approved by the author as it stands. Change none without asking.
 */
import { useId, useRef, useState, type ReactNode } from 'react';
import type { CharterBudgetResult } from '@/types/domain';
import { formatCurrency, formatDateMedium } from '@/lib/utils/format';
import { BaseDialog, dialogButtonStyles } from '@/components/BaseDialog';
import type { ChangeRow, CharterChange, CharterContext, CharterQuestion } from '@/features/projects/lib/charterChange';
import { percentText } from '@/features/projects/hooks/useCharterAnswers';
import { RemainingCostChart } from './RemainingCostChart';

const cardClass = 'rounded-lg border border-zinc-200 p-3 dark:border-zinc-800';
const mutedClass = 'text-zinc-500 dark:text-zinc-400';
const primaryButtonClass = 'rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700';
export const secondaryButtonClass =
  'rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800';

/** What the old figure, or a change from it, reads when it is not known. */
const DASH = '\u2014';
const amount = (n: number | null): string => (n === null ? DASH : formatCurrency(n));
const signed = (n: number | null): string => (n !== null && n > 0 ? `+${formatCurrency(n)}` : amount(n));

/** One sentence: does the budget cover the plan, and how likely is it to be enough. */
function verdict(change: CharterChange, { actualCost, currentBudget }: CharterContext, percentile: number): string {
  const current = formatCurrency(currentBudget);
  if (change.state === 'covers') {
    const covered = `Your current budget of ${current} covers this plan.`;
    return change.chance === null ? covered : `${covered} It's about ${change.chance}% likely to be enough.`;
  }
  const needs = `To reach P${percentile}, this plan needs ${formatCurrency(change.newBudget)}.`;
  if (change.spentAll) return `${needs} The ${formatCurrency(actualCost)} already spent has used up your current ${current} budget.`;
  return change.chance === null ? needs : `${needs} Your current ${current} is about ${change.chance}% likely to be enough.`;
}

function spentWords(difference: number, since: string): string {
  const date = formatDateMedium(since);
  if (difference === 0) return `Spent as planned since ${date}`;
  return `${difference < 0 ? 'Less' : 'More'} spent than planned since ${date}`;
}

const cellClass = 'py-0.5 pl-3 text-right tabular-nums';

function AmountRow({ label, row, total = false }: { label: string; row: ChangeRow; total?: boolean }) {
  return (
    <tr className={total ? 'border-t border-zinc-200 font-semibold dark:border-zinc-800' : undefined}>
      <th scope="row" className={`py-0.5 text-left ${total ? 'font-semibold' : 'font-normal text-zinc-600 dark:text-zinc-400'}`}>
        {label}
      </th>
      <td className={cellClass}>{amount(row.before)}</td>
      <td className={cellClass}>{amount(row.next)}</td>
      <td className={cellClass}>{signed(row.change)}</td>
    </tr>
  );
}

/**
 * A line that explains part of the change above it, so it has a figure in the Change column only. Its name takes the room
 * of the two columns it leaves empty: on a phone it would otherwise run to five lines.
 */
function PartRow({ label, change }: { label: string; change: number | null }) {
  return (
    <tr className="text-xs">
      <th scope="row" colSpan={3} className="py-0.5 pl-3 text-left font-normal text-zinc-600 dark:text-zinc-400">
        {label}
      </th>
      <td className={cellClass}>{signed(change)}</td>
    </tr>
  );
}

function ChangeTable({ rows }: { rows: CharterChange['rows'] }) {
  return (
    <div className={cardClass}>
      <table className="w-full">
        <thead>
          <tr className={mutedClass}>
            <td />
            {['Before', 'New', 'Change'].map((heading) => (
              <th key={heading} scope="col" className="pb-1 pl-3 text-right font-normal">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <AmountRow label="Expected total cost" row={rows.expected} />
          <PartRow label={spentWords(rows.spent.amount, rows.spent.since)} change={rows.spent.amount} />
          <PartRow label="Change in the estimate for the work left" change={rows.workLeft} />
          <AmountRow label="Risk contingency" row={rows.contingency} />
          <AmountRow label="Budget" row={rows.budget} total />
        </tbody>
      </table>
    </div>
  );
}

interface LowerBudgetProps {
  from: number;
  change: CharterChange;
  percentile: number;
  onLower: () => void;
}

/** "Lower the budget...", and the question it asks first. */
function LowerBudget({ from, change, percentile, onLower }: LowerBudgetProps) {
  const [asking, setAsking] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  if (!change.canLower) {
    // The plan changed under an open question (Undo, or a colleague's save). It must not come back by itself.
    if (asking) setAsking(false);
    return null;
  }
  return (
    <>
      <button ref={buttonRef} type="button" onClick={() => setAsking(true)} className={secondaryButtonClass}>
        Lower the budget...
      </button>
      {asking && (
        <BaseDialog
          title={`Lower the budget from ${formatCurrency(from)} to ${formatCurrency(change.newBudget)} (P${percentile})?`}
          actions={
            <>
              <button
                type="button"
                className={dialogButtonStyles.cancel}
                onClick={() => {
                  setAsking(false);
                  buttonRef.current?.focus(); // the shared dialog does not hand focus back
                }}
              >
                Cancel
              </button>
              <button type="button" className={dialogButtonStyles.primary} onClick={onLower}>
                Lower budget
              </button>
            </>
          }
        >
          {null}
        </BaseDialog>
      )}
    </>
  );
}

interface CharterChangeViewProps {
  context: CharterContext;
  change: CharterChange;
  result: CharterBudgetResult;
  question: CharterQuestion;
  /** The "P80+ schedule forecast" box and its warnings, which the panel shows before work starts too. */
  scheduleBox: ReactNode;
  disclaimer: ReactNode;
  onApply: () => void;
  onCancel: () => void;
}

export function CharterChangeView({
  context, change, result, question, scheduleBox, disclaimer, onApply, onCancel,
}: CharterChangeViewProps) {
  const chartHeadingId = useId();
  const { percentile, profile } = question;
  const needsMore = change.state === 'needs-more';

  return (
    <div className="space-y-3 text-sm">
      <p aria-live="polite" className="text-base font-medium">
        {verdict(change, context, percentile)}
      </p>

      {needsMore && (
        <>
          <ChangeTable rows={change.rows} />
          {profile.optimismUpliftPct > 0 && (
            <p>{`Expected total cost includes your +${percentText(profile.optimismUpliftPct)}% optimism adjustment on the work left.`}</p>
          )}
          {change.note && (
            <p>
              {`Keeping your current ${formatCurrency(change.note.contingency)} contingency would make this ${formatCurrency(change.note.amount)}, about P${change.note.percent}.`}
            </p>
          )}
        </>
      )}

      {context.actualCost === 0 && <p>{"Actual Cost is $0. Enter what's been spent before setting a budget."}</p>}
      <p>{"Check that the plan includes any work that's running late."}</p>

      {scheduleBox}

      <div className={cardClass}>
        <p className={mutedClass}>Applied CV</p>
        <p className="text-base font-medium">{`${(result.cv * 100).toFixed(1)}%`}</p>
      </div>

      {needsMore && (
        <div>
          <p id={chartHeadingId} className={`mb-1 ${mutedClass}`}>
            {"Cost of the work that's left"}
          </p>
          <RemainingCostChart result={result} distribution={question.distribution} percentile={percentile} labelledBy={chartHeadingId} />
        </div>
      )}

      {disclaimer}

      <div className="flex flex-wrap gap-2">
        {needsMore ? (
          <button type="button" onClick={onApply} className={primaryButtonClass}>
            Apply as baseline budget
          </button>
        ) : (
          <LowerBudget from={context.currentBudget} change={change} percentile={percentile} onLower={onApply} />
        )}
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </div>
  );
}
