// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The refused-URL branch (the SPEC's §4.6, B4; contract §6.2). A restore with the hint keeps the URL. If that URL names
 * a project the account refuses (`permission-denied`) and this browser's store or one of this person's holds contains
 * that id (release day: the person bookmarked a project they kept in this browser), the page goes to Projects with no
 * notice and no toast, instead of "Failed to load project" over "Project not found.".
 *
 * Pure, and read-only: it never changes `msb:projects` or a hold (I4).
 */
import { STORAGE_KEYS } from '@/types/storage';
import { readHolds } from './holds';

function browserStoreHas(s: Storage, id: string): boolean {
  try {
    const v = JSON.parse(s.getItem(STORAGE_KEYS.projects) ?? 'null') as unknown;
    return Array.isArray(v) && v.some((p) => typeof p === 'object' && p !== null && (p as { id?: unknown }).id === id);
  } catch {
    return false; // unreadable: not known to hold it
  }
}

/**
 * True when a FIRST load of project `id`, signed in as `uid`, was refused and the id is this browser's or held: the
 * caller goes home silently. False for every other failure, a later load (access lost after it loaded), signed out, or
 * an id neither store holds (the account's own refusal then reads as before).
 */
export function refusedUrlGoesHome(
  err: unknown,
  firstLoad: boolean,
  id: string,
  uid: string | null | undefined,
  s: Storage,
): boolean {
  if (!firstLoad || !uid) return false;
  if ((err as { code?: unknown } | null)?.code !== 'permission-denied') return false;
  if (browserStoreHas(s, id)) return true;
  try {
    return readHolds(s, uid).some((h) => h.sourceId === id);
  } catch {
    return false;
  }
}
