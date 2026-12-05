// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import {
  collection, query, where, getDocs, runTransaction, doc, deleteField,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '@/lib/firebase/config';
import { PROJECTS_COL, SUITE_INVITATIONS_COL } from '@/lib/firebase/collections';
import { sanitizeFirebaseError } from '@/lib/firebase/errors';
import type {
  PendingInvite,
  SendInvitationEmailInput,
  SendInvitationEmailResult,
  RevokeInviteResult,
  ResendInviteResult,
} from '@/lib/firebase/invitation-types';

/**
 * Lists pending invitations the caller has sent for a given project.
 *
 * Uses the (inviterUid, modelId) composite index — NOT (appId, modelId).
 * No appId+modelId index exists; querying that way silently returns empty
 * results (Lesson 52).
 *
 * Filters to status === 'pending' client-side (revoked/accepted/expired
 * invites are silently dropped). expireInvitations CF transitions stale
 * pending → expired daily at 03:00 UTC.
 */
export async function listPendingInvites(
  projectId: string,
  callerUid: string,
): Promise<PendingInvite[]> {
  if (!db) return [];
  const q = query(
    collection(db, SUITE_INVITATIONS_COL),
    where('inviterUid', '==', callerUid),
    where('modelId', '==', projectId),
  );
  const snap = await getDocs(q);
  const all = snap.docs.map(d => ({ tokenId: d.id, ...d.data() } as PendingInvite));
  const filtered = all.filter(inv => inv.status === 'pending');
  if (all.length !== filtered.length) {
    console.debug(
      `[invitations] listPendingInvites: filtered out ${all.length - filtered.length} non-pending invite(s)`,
    );
  }
  return filtered;
}

/**
 * Removes a collaborator from a project. Three guards (Lesson 50):
 *   Guard 1: self-removal pre-check (before transaction)
 *   Guard 2: caller-must-be-owner (defense-in-depth, in transaction)
 *   Guard 3: target-must-not-be-owner (in transaction)
 *
 * runTransaction is currently unused elsewhere in MSB — first use.
 */
export async function removeCollaborator(
  projectId: string,
  targetUid: string,
  callerUid: string,
): Promise<{ ok: boolean; reason?: string }> {
  if (!db) return { ok: false, reason: 'Cloud storage is not available.' };
  // Guard 1
  if (targetUid === callerUid) {
    return { ok: false, reason: 'Cannot remove yourself from a project.' };
  }
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db!, PROJECTS_COL, projectId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Project not found.');
      const data = snap.data();
      // Guard 2 — defense-in-depth; UI is owner-gated, so this should never fire
      if (data.owner !== callerUid) {
        console.warn('[invitations] non-owner attempted remove — UI gating bypass?');
        throw new Error('Only the project owner can remove members.');
      }
      // Guard 3
      if (data.owner === targetUid) throw new Error('Cannot remove the project owner.');
      tx.update(ref, { [`members.${targetUid}`]: deleteField() });
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: (err as Error).message };
  }
}

/**
 * The reason shown in "You couldn’t leave “‹name›”: ‹reason›. Nothing was
 * changed." One table for every SPERT app (A-01, Orch-A01's ruling).
 *
 * ⚠️ NOT-FOUND IS "something went wrong", not "the project no longer exists":
 * a missing document reaches a client as permission-denied anyway, because the
 * get rule reads `resource.data`.
 */
export const LEAVE_REASONS = {
  notMember: 'you are no longer a member of it',
  owner: 'you are its owner',
  permissionDenied: 'the server refused it',
  unavailable: 'the server could not be reached',
  other: 'something went wrong',
} as const;

class LeaveRefusal extends Error {}

/**
 * Leave a project someone else shared with you (A-01, v0.47.6).
 *
 * The write is EXACTLY `{ ['members.' + uid]: deleteField() }` and nothing else:
 * the Leave rule in spert-landing's firestore.rules (`myscrumbudget_projects`,
 * the second `allow update`) refuses a Leave that touches any other field, and
 * the owner's `removeCollaborator` above writes the same shape. Pinned by
 * `invitations.leaveProject.test.ts`.
 *
 * ⚠️ A TRANSACTION, NOT A BARE updateDoc (suite ruling). It reads the document
 * fresh, so the two refusals below are checked on current data, and offline it
 * fails at once instead of queueing a write that lands whenever the network
 * returns.
 *
 * ⚠️ THE OWNER IS THE `owner` FIELD, NOT THE ROLE `'owner'`. A member once
 * given the role `'owner'` without being the owner can still remove their own
 * key (through the owner's update rule), so they may leave; the real owner
 * may not, because nothing on the server stops an owner orphaning a project.
 *
 * Never throws: the caller shows `reason`.
 */
export async function leaveProject(
  projectId: string,
  uid: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!db) return { ok: false, reason: LEAVE_REASONS.other };
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db!, PROJECTS_COL, projectId);
      const snap = await tx.get(ref);
      const data = snap.exists() ? snap.data() : undefined;
      const members = (data?.members ?? {}) as Record<string, unknown>;
      if (!data || !Object.prototype.hasOwnProperty.call(members, uid)) {
        throw new LeaveRefusal(LEAVE_REASONS.notMember);
      }
      if (data.owner === uid) throw new LeaveRefusal(LEAVE_REASONS.owner);
      tx.update(ref, { [`members.${uid}`]: deleteField() });
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof LeaveRefusal) return { ok: false, reason: err.message };
    const code = (err as { code?: string })?.code;
    // Code only, never the error object (v0.28.2 log hygiene: it can carry paths).
    console.warn('[invitations] leaveProject refused:', code ?? 'unknown');
    if (code === 'permission-denied') return { ok: false, reason: LEAVE_REASONS.permissionDenied };
    if (code === 'unavailable') return { ok: false, reason: LEAVE_REASONS.unavailable };
    return { ok: false, reason: LEAVE_REASONS.other };
  }
}

function requireFunctions() {
  if (!functions) throw new Error('Firebase Functions not initialized.');
  return functions;
}

// SECURITY (v0.28.2 / M3): runtime input validation at the callable
// boundary. TypeScript types erase at runtime; bundle-modified or
// DevTools-tampered clients can send arbitrary shapes. These guards are
// defense-in-depth on top of the Cloud Function's own validation —
// rejecting obvious bad inputs at the wrapper layer narrows the surface
// in case of a CF regression and surfaces clearer client errors.
const MAX_MODEL_ID_LEN = 200;
const MAX_TOKEN_ID_LEN = 200;
const MAX_BULK_EMAILS = 50;
const ALLOWED_ROLES: ReadonlyArray<string> = ['editor', 'viewer'];

function assertNonEmptyBoundedString(value: unknown, name: string, maxLen: number): asserts value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLen) {
    throw new Error(`Invalid ${name}: expected non-empty string ≤ ${maxLen} chars`);
  }
}

// async wrappers — synchronous requireFunctions() throw becomes a rejected
// Promise, matching the documented contract that callers see rejections
// (not synchronous throws) when Firebase Functions is unavailable.
export async function callSendInvitationEmail(
  input: SendInvitationEmailInput,
): Promise<SendInvitationEmailResult> {
  // M3: runtime guards
  assertNonEmptyBoundedString(input.modelId, 'modelId', MAX_MODEL_ID_LEN);
  if (!ALLOWED_ROLES.includes(input.role)) {
    throw new Error(`Invalid role: expected one of ${ALLOWED_ROLES.join(', ')}`);
  }
  if (!Array.isArray(input.emails) || input.emails.length === 0 || input.emails.length > MAX_BULK_EMAILS) {
    throw new Error(`Invalid emails: expected non-empty array ≤ ${MAX_BULK_EMAILS} entries`);
  }

  const r = await httpsCallable<SendInvitationEmailInput, SendInvitationEmailResult>(
    requireFunctions(), 'sendInvitationEmail',
  )(input);
  return r.data;
}

export async function callRevokeInvite(tokenId: string): Promise<RevokeInviteResult> {
  assertNonEmptyBoundedString(tokenId, 'tokenId', MAX_TOKEN_ID_LEN);
  const r = await httpsCallable<{ tokenId: string }, RevokeInviteResult>(
    requireFunctions(), 'revokeInvite',
  )({ tokenId });
  return r.data;
}

export async function callResendInvite(tokenId: string): Promise<ResendInviteResult> {
  assertNonEmptyBoundedString(tokenId, 'tokenId', MAX_TOKEN_ID_LEN);
  const r = await httpsCallable<{ tokenId: string }, ResendInviteResult>(
    requireFunctions(), 'resendInvite',
  )({ tokenId });
  return r.data;
}

/**
 * Maps a CF error to a user-friendly message.
 *
 * Context discriminator: the same error code (e.g., 'functions/failed-precondition')
 * means different things per call site (Lesson 13). Tests assert the same
 * code produces different messages across contexts.
 */
export function mapInvitationError(
  err: unknown,
  context: 'send' | 'resend' | 'revoke' | 'claim',
): string {
  const code = (err as { code?: string }).code ?? '';
  if (context === 'claim') {
    // v0.38.1 (WI-2 PC2/PC4). Keyed on the CODE the claim callable rejects
    // with; the server's message text is never rendered. 'failed-precondition'
    // here means the CF refused the caller's IDENTITY — after WI-1 that is a
    // sign-in whose provider is not allowlisted AND whose email is unverified,
    // which no Google or Microsoft account is. The same code means "not
    // verified to SEND" in 'send' and "resend cap hit" in 'resend' (Lesson 13).
    if (code === 'functions/failed-precondition')
      return "Invitations can't be accepted with this sign-in method because its email address isn't verified. Sign in with Google or Microsoft instead.";
    if (code === 'functions/unauthenticated')
      return 'Your session expired before the invitation could be accepted. Sign in again, then open the link from your invitation email.';
    if (
      code === 'functions/unavailable' ||
      code === 'functions/internal' ||
      code === 'functions/deadline-exceeded'
    )
      return 'A temporary problem stopped the invitation from being accepted. Open the link from your invitation email to try again — the invitation is still pending.';
  }
  if (context === 'send') {
    if (code === 'functions/resource-exhausted')
      return "You've reached today's invitation limit (25/day). Try again tomorrow.";
    if (code === 'functions/permission-denied')
      return 'Only the project owner can send invitations.';
    if (code === 'functions/failed-precondition')
      return 'You must be signed in with a verified email address to send invitations.';
  }
  if (context === 'resend') {
    if (code === 'functions/failed-precondition')
      return 'This invitation has already been re-sent the maximum number of times (5).';
    if (code === 'functions/permission-denied')
      return 'Only the original sender can re-send this invitation.';
    if (code === 'functions/not-found')
      return 'This invitation no longer exists.';
  }
  if (context === 'revoke') {
    if (code === 'functions/permission-denied')
      return 'Only the original sender can revoke this invitation.';
    if (code === 'functions/not-found')
      return 'This invitation no longer exists.';
  }
  return sanitizeFirebaseError(err);
}
