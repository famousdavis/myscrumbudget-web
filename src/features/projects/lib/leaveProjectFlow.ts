// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { leaveProject, LEAVE_REASONS } from '@/lib/firebase/invitations';
import { markLeaving, unmarkLeaving } from '@/lib/firebase/leftProjects';
import { anyUnsent, boundedFlush, cancelByKey } from '@/lib/storage/pendingSaveRegistry';

/**
 * Leaving a shared project (A-01): ONE sequence and ONE set of words, used by
 * the project page's Sharing section (v0.47.6) and the dashboard tile (v0.47.7),
 * so the two ways in cannot drift apart.
 */

/**
 * Who may leave: cloud mode, a member, and NOT the `owner` FIELD.
 *
 * ⚠️ Not "not the role 'owner'": a member once given that role without being the
 * owner can still remove their own key, so they are offered Leave too; the owner
 * is not, because nothing server-side stops an owner orphaning the project.
 * `isCloud` comes from the repository provider, never from `getStorageMode()`
 * (the v0.41.0 finding). On the dashboard, being listed IS being a member: the
 * list query matches only `members[uid]` in a role.
 */
export function canLeaveProject(
  isCloud: boolean,
  uid: string | null | undefined,
  ownerUid: string | null,
  isMember: boolean,
): boolean {
  if (!isCloud || !uid) return false;
  return isMember && ownerUid !== uid;
}

export const LEAVE_CONFIRM_TITLE = 'Leave this project?';
export const LEAVE_CONFIRM_LABEL = 'Leave project';

export function leaveConfirmMessage(projectName: string): string {
  return `You will no longer see “${projectName}” or be able to open it. Its owner can add you back at any time, without asking you.`;
}

export function leftNotice(projectName: string): string {
  return `You left “${projectName}”.`;
}

/**
 * `reason` is one of `LEAVE_REASONS`. "you are its owner" can reach the tile
 * only if the owner field changed between the list read and the click; it is
 * kept as that fallback, and it is true when it shows.
 */
export function leaveRefusalMessage(projectName: string, reason: string): string {
  return `You couldn’t leave “${projectName}”: ${reason}. Nothing was changed.`;
}

/**
 * Leave, in v0.47.6's order. Never throws; the caller shows a refusal.
 *
 * ⚠️ THE ORDER IS THE POINT (Orch-A01 R1). Clicking Leave blurs whatever field
 * was being edited, and that blur queues a save. FLUSH FIRST, so the edit lands
 * while this person is still a member: a refused Leave then loses nothing, and
 * "Nothing was changed" stays true. THEN cancel, so nothing queued after the
 * flush can reach the project once they are no longer a member (that save would
 * be refused). Do not swap these two lines. The just-left marker goes on before
 * the write and comes off again on a refusal (see `leftProjects.ts`).
 */
export async function runLeave(
  projectId: string,
  uid: string,
  flushPendingSave: () => Promise<void>,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  // v0.50.0 (the SPEC's §5.3, C7, B13): the flush is bounded at 5 s, and Leave refuses, with its existing reason and
  // nothing changed, when anything is still unsent after it: leaving would drop an edit the person has not seen land.
  const flushed = await boundedFlush(flushPendingSave);
  if (flushed === 'timed-out' || anyUnsent()) return { ok: false, reason: LEAVE_REASONS.unavailable };
  cancelByKey(projectId);
  markLeaving(projectId);
  const result = await leaveProject(projectId, uid);
  if (!result.ok) unmarkLeaving(projectId);
  return result;
}
