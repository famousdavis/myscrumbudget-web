// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/BaseDialog';
import { useToast } from '@/components/Toast';
import { leaveProject } from '@/lib/firebase/invitations';
import { markLeaving, unmarkLeaving } from '@/lib/firebase/leftProjects';
import { cancelByKey } from '@/lib/storage/pendingSaveRegistry';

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
    // ⚠️ THE ORDER IS THE POINT (Orch-A01 R1). Clicking Leave blurs whatever
    // field was being edited, and that blur queues a save. FLUSH FIRST, so the
    // edit lands while this person is still a member: a refused Leave then loses
    // nothing, and "Nothing was changed" stays true. THEN cancel, so nothing
    // queued after the flush can reach the project once they are no longer a
    // member (that save would be refused). Do not swap these two lines.
    await flushPendingSave();
    cancelByKey(projectId);
    markLeaving(projectId);
    const result = await leaveProject(projectId, uid);
    if (result.ok) {
      addToast(`You left “${projectName}”.`, 'success');
      // The local removal: MyScrumBudget keeps no copy of a cloud project
      // outside this page's state, and the Projects list re-reads from the
      // server. NOT `deleteProject`: the rules refuse a non-owner's delete,
      // and an owner's delete is not what leaving means.
      onLeft();
      return;
    }
    unmarkLeaving(projectId);
    // Always shown, never swallowed: it is also what makes a later rules
    // rollback visible.
    setRefusal(`You couldn’t leave “${projectName}”: ${result.reason}. Nothing was changed.`);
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
          title="Leave this project?"
          message={`You will no longer see “${projectName}” or be able to open it. Its owner can add you back at any time, without asking you.`}
          confirmLabel="Leave project"
          onConfirm={handleConfirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
