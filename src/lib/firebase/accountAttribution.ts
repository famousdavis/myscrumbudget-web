// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The account's Export Attribution: a field `exportAttribution: {name, id}` of `myscrumbudget_settings/{uid}`, written
 * by mask only (the document has no field allowlist; no rules change). The settings writers' masks never name it, so a
 * settings save never removes it.
 */
import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import { db } from './config';
import { SETTINGS_COL } from './collections';
import { parseAttribution, type Attribution } from '@/features/account/lib/boot';

export const ACCOUNT_ATTRIBUTION_FIELD = 'exportAttribution';

/** Reads a stored field value as an attribution; null when absent, malformed or empty. */
export function attributionFromField(v: unknown): Attribution | null {
  if (!v || typeof v !== 'object') return null;
  return parseAttribution(JSON.stringify(v));
}

/** C4's fill: in one transaction, writes `value` only if the account's value is empty. Resolves whether it wrote. */
export async function fillAccountAttributionIfEmpty(uid: string, value: Attribution): Promise<boolean> {
  if (!db) return false;
  const ref = doc(db, SETTINGS_COL, uid);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? attributionFromField(snap.data()?.[ACCOUNT_ATTRIBUTION_FIELD]) : null;
    if (current) return false;
    tx.set(ref, { [ACCOUNT_ATTRIBUTION_FIELD]: { name: value.name, id: value.id } }, {
      mergeFields: [ACCOUNT_ATTRIBUTION_FIELD],
    });
    return true;
  });
}

/** Settings, signed in (§11.2): the account's value, or null when it has none. Rejects when the read fails. */
export async function readAccountAttribution(uid: string): Promise<Attribution | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, SETTINGS_COL, uid));
  return snap.exists() ? attributionFromField(snap.data()?.[ACCOUNT_ATTRIBUTION_FIELD]) : null;
}

/** Settings, signed in (§11.2): writes the account's value by mask, so no other settings field is touched. */
export async function writeAccountAttribution(uid: string, value: Attribution): Promise<void> {
  if (!db) return;
  await setDoc(doc(db, SETTINGS_COL, uid), { [ACCOUNT_ATTRIBUTION_FIELD]: { name: value.name, id: value.id } }, {
    mergeFields: [ACCOUNT_ATTRIBUTION_FIELD],
  });
}
