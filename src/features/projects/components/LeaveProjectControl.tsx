// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/BaseDialog';
import { useToast } from '@/components/Toast';
import {
  runLeave,
  LEAVE_CONFIRM_TITLE,
  LEAVE_CONFIRM_LABEL,
  leaveConfirmMessage,
  leftNotice,
  leaveRefusalMessage,
} from '@/features/projects/lib/leaveProjectFlow';

interface LeaveProjectControlProps {
  projectId: string;
  projectName: string;
  uid: string;
  /** The project page's `flush()`: writes any pending save now. */
  flushPendingSave: () => Promise<void>;
  /** Leave the project's view (the page passes `router.push('/')`). */
  onLeft: () => void;
}

/**
 * "Leave project" for a member who is not the owner (A-01, v0.47.6). Scheduler's
 * `handleLeave` (v0.79.17) is the reference; the parent decides who sees it.
 */
export function LeaveProjectControl({
  projectId,
  projectName,
  uid,
  flushPendingSave,
  onLeft,
}: LeaveProjectControlProps) {
  const { addToast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const handleConfirm = async () => {
    setConfirming(false);
    setRefusal(null);
    setLeaving(true);
    // flush → cancel → mark → write, in that order: see `runLeave` (v0.47.7 moved
    // the sequence there so the dashboard tile runs the same one).
    const result = await runLeave(projectId, uid, flushPendingSave);
    if (result.ok) {
      addToast(leftNotice(projectName), 'success');
      // The local removal: MyScrumBudget keeps no copy of a cloud project
      // outside this page's state, and the Projects list re-reads from the
      // server. NOT `deleteProject`: the rules refuse a non-owner's delete,
      // and an owner's delete is not what leaving means.
      onLeft();
      return;
    }
    // Always shown, never swallowed: it is also what makes a later rules
    // rollback visible.
    setRefusal(leaveRefusalMessage(projectName, result.reason));
    setLeaving(false);
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={leaving}
        className="text-sm text-red-600 hover:text-red-700 disabled:opacity-50 dark:text-red-400 dark:hover:text-red-300"
      >
        Leave project
      </button>
      {refusal && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{refusal}</p>
      )}
      {confirming && (
        <ConfirmDialog
          title={LEAVE_CONFIRM_TITLE}
          message={leaveConfirmMessage(projectName)}
          confirmLabel={LEAVE_CONFIRM_LABEL}
          onConfirm={handleConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
