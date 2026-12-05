// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Projects this tab is leaving, or has just left (A-01, v0.47.6).
 *
 * Why it exists: after a Leave, the projects listener sees the document drop out
 * of the membership query and emits 'projects'; the open project page then
 * re-reads the document, and that read is REFUSED because the reader is no
 * longer a member. Without this marker the page would toast "Failed to load
 * project. Please check your connection." beside "You left …", which is false.
 *
 * ⚠️ SET BEFORE THE WRITE, NOT AFTER IT. Measured on the emulator (2026-12-05,
 * MSB's own SDK): the listener's snapshot arrived ~18 ms AFTER the Leave's
 * promise resolved — but that margin is a timing, not a guarantee, so the
 * marker is in place for either order. A refused Leave clears it again.
 *
 * ⚠️ ONLY LEAVE SETS IT. An owner removing you is still reported exactly as
 * before; changing that is a separate, recorded decision.
 *
 * Module-level and never persisted: a reload forgets it, which is correct.
 */
const leaving = new Set<string>();

export function markLeaving(projectId: string): void {
  leaving.add(projectId);
}

export function unmarkLeaving(projectId: string): void {
  leaving.delete(projectId);
}

export function isLeaving(projectId: string): boolean {
  return leaving.has(projectId);
}
