// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * C4's fill on the emulator with the real SDK and the deployed rules (Orch's D1 ruling): `fillAccountAttributionIfEmpty`
 * reads and writes inside one `runTransaction`, so the emptiness check is atomic with the write and nothing is read
 * first. Three cases:
 *   (a) no settings document → it writes;
 *   (b) a document whose attribution is empty → it writes, and the document's other fields stay;
 *   (c) a document whose attribution holds a value → it writes nothing, and the stored value is byte-identical.
 * The control runs first: an unauthenticated REST write is refused (403) and the emulator's owner write answers 200, so a
 * pass below cannot come from rules that allow everything or from an emulator that is not there.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { doc, getDocFromServer, setDoc, type Firestore } from 'firebase/firestore';

const H = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/firebase/config', () => ({ get db() { return H.current; }, auth: null, functions: null, app: null, isFirebaseAvailable: true }));

import { fillAccountAttributionIfEmpty, ACCOUNT_ATTRIBUTION_FIELD } from '@/lib/firebase/accountAttribution';
import { client, EMU_PROJECT, PORT } from './emu';

const SETTINGS = 'myscrumbudget_settings';
const VALUE = { name: 'Wren Example', id: 'WX-1' };

function restUrl(uid: string, mask?: string): string {
  const base = `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/${SETTINGS}/${uid}`;
  return mask ? `${base}?updateMask.fieldPaths=${mask}` : base;
}

async function restWrite(uid: string, auth: string | null): Promise<number> {
  const res = await fetch(restUrl(uid, 'discountRateAnnual'), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify({ fields: { discountRateAnnual: { doubleValue: 0.03 } } }),
  });
  return res.status;
}

async function rawDoc(uid: string): Promise<string> {
  const res = await fetch(restUrl(uid), { headers: { Authorization: 'Bearer owner' } });
  return res.status === 200 ? JSON.stringify((await res.json()).fields ?? null) : `status ${res.status}`;
}

function session(uid: string): Firestore {
  const db = client(uid);
  H.current = db;
  return db;
}

const tag = `${Date.now()}`;

beforeAll(async () => {
  expect(await restWrite(`ctl-${tag}`, null), 'control: an unauthenticated write is refused by the rules').toBe(403);
  expect(await restWrite(`ctl-${tag}`, 'Bearer owner'), 'control: the emulator answers an owner write').toBe(200);
});

describe('C4: the attribution fill on the emulator (D1)', () => {
  it('(a) no settings document: it writes the value', async () => {
    const uid = `a-${tag}`;
    const db = session(uid);
    expect((await getDocFromServer(doc(db, SETTINGS, uid))).exists(), 'precondition: no document').toBe(false);
    expect(await fillAccountAttributionIfEmpty(uid, VALUE)).toBe(true);
    const snap = await getDocFromServer(doc(db, SETTINGS, uid));
    expect(snap.data()?.[ACCOUNT_ATTRIBUTION_FIELD]).toEqual(VALUE);
  });

  it('(b) a document whose attribution is empty: it writes the value; the other fields stay', async () => {
    const uid = `b-${tag}`;
    const db = session(uid);
    await setDoc(doc(db, SETTINGS, uid), {
      discountRateAnnual: 0.05, [ACCOUNT_ATTRIBUTION_FIELD]: { name: '', id: '' },
    });
    expect(await fillAccountAttributionIfEmpty(uid, VALUE)).toBe(true);
    const data = (await getDocFromServer(doc(db, SETTINGS, uid))).data();
    expect(data?.[ACCOUNT_ATTRIBUTION_FIELD]).toEqual(VALUE);
    expect(data?.discountRateAnnual, 'the mask touches only the attribution').toBe(0.05);
  });

  it('(c) a document whose attribution holds a value: it writes nothing, and the stored value is byte-identical', async () => {
    const uid = `c-${tag}`;
    const db = session(uid);
    await setDoc(doc(db, SETTINGS, uid), {
      discountRateAnnual: 0.05, [ACCOUNT_ATTRIBUTION_FIELD]: { name: 'Ash Sample', id: 'AS-9' },
    });
    const before = await rawDoc(uid);
    expect(before, 'precondition: the document is stored').toContain('Ash Sample');
    expect(await fillAccountAttributionIfEmpty(uid, VALUE)).toBe(false);
    expect(await rawDoc(uid)).toBe(before);
  });
});
