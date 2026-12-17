// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Records that this browser has been turned to Cloud: by an upload, by choosing
 * Cloud without one, or by an invitation link (useInvitationLanding, Effect 2).
 *
 * ⚠️ NOTHING READS IT (checked at v0.49.3): `getHasUploaded` has no caller. The
 * question before an upload is asked every time there are projects here, whatever
 * this says. A sign-out clears the key.
 */
const HAS_UPLOADED_KEY = 'msb:hasUploadedToCloud';

export function setHasUploaded(): void {
  try { localStorage.setItem(HAS_UPLOADED_KEY, 'true'); } catch { /* ignore */ }
}

export function getHasUploaded(): boolean {
  try { return localStorage.getItem(HAS_UPLOADED_KEY) === 'true'; } catch { return false; }
}
