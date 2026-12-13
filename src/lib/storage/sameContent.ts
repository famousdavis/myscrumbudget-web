// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * v0.49.2: "did anyone else change this document?" for the three hooks that
 * keep an unsent edit through a reload (`useProject`, `useSettings`,
 * `useTeamPool`).
 *
 * Each hook remembers `base`, the last copy of the account it knows (a read it
 * applied, or a save it saw land). When a reload's answer arrives while an edit
 * is unsent, the hook compares the answer with `base` on the fields IT writes:
 * equal means nobody else changed them, so the person's copy is kept; different
 * means someone else did, and the hook behaves exactly as v0.49.1 did.
 *
 * ⚠️ The comparison is ORDER-INSENSITIVE for object keys: Firestore returns
 * map keys in its own order, so a key-order-sensitive check (JSON.stringify)
 * would see a change nobody made and give the person's edit up. Arrays keep
 * their order (a reordered pool or reforecast list IS a change). `undefined`
 * counts as absent, which is how a save's `undefined` comes back from the
 * account.
 */

import type { PoolMember, Project, Settings } from '@/types/domain';

export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return Number.isNaN(a) && Number.isNaN(b);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => sameContent(item, b[i]));
  }
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(ra), ...Object.keys(rb)]);
  for (const k of keys) {
    if (!sameContent(ra[k], rb[k])) return false;
  }
  return true;
}

/** The fields `saveProject` writes from the person's copy. The rest of a
 *  saved document (`_teamSnapshot`, `_costSnapshot`, `updatedAt`) is derived at
 *  save time, and a project's reader overlays (`color`, `archived`, `_isOwner`)
 *  are never written to it. */
export function sameProjectContent(a: Project | null, b: Project | null): boolean {
  if (a === null || b === null) return a === b;
  return sameContent(
    { name: a.name, startDate: a.startDate, endDate: a.endDate, activeReforecastId: a.activeReforecastId, reforecasts: a.reforecasts },
    { name: b.name, startDate: b.startDate, endDate: b.endDate, activeReforecastId: b.activeReforecastId, reforecasts: b.reforecasts },
  );
}

/** The four keys `saveSettings` writes. */
export function sameSettingsContent(a: Settings | null, b: Settings | null): boolean {
  if (a === null || b === null) return a === b;
  return sameContent(
    { discountRateAnnual: a.discountRateAnnual, laborRates: a.laborRates, holidays: a.holidays, trafficLightThresholds: a.trafficLightThresholds },
    { discountRateAnnual: b.discountRateAnnual, laborRates: b.laborRates, holidays: b.holidays, trafficLightThresholds: b.trafficLightThresholds },
  );
}

/** The pool `saveTeamPool` writes, whole. */
export function samePoolContent(a: PoolMember[] | null, b: PoolMember[] | null): boolean {
  if (a === null || b === null) return a === b;
  return sameContent(a, b);
}
