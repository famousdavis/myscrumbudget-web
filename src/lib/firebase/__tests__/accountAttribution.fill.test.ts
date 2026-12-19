// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * C4's fill (v0.50.0; A.4 "fills an EMPTY account value only"; the blind PR reviews' P-04, M110), in `npm test`: the
 * real `fillAccountAttributionIfEmpty` over the storing Firestore fake (`src/test/fakeFirestore.ts`), whose transaction
 * reads, then writes by mask. The emulator test `attributionFill.emu.test.ts` holds the same rule on the real SDK, outside
 * `npm test`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ fire: null as null | import('@/test/fakeFirestore').FakeFirestore }));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('../config', () => ({ db: {} }));

import { fillAccountAttributionIfEmpty } from '../accountAttribution';

const fire = () => h.fire!;
const DOC = 'myscrumbudget_settings/ada';
const BROWSER = { name: 'Ada (this browser)', id: 'B-1' };

beforeEach(() => {
  fire().reset();
  fire().state.uid = 'ada';
});

describe('C4: the fill writes only an EMPTY account value (A.4)', () => {
  it('[REGRESSION] the account has a value: nothing is written, and the account keeps its own', async () => {
    fire().set(DOC, { discountRateAnnual: 0.05, exportAttribution: { name: 'Ada (account)', id: 'A-1' } });
    expect(await fillAccountAttributionIfEmpty('ada', BROWSER)).toBe(false);
    expect(fire().get(DOC)).toEqual({ discountRateAnnual: 0.05, exportAttribution: { name: 'Ada (account)', id: 'A-1' } });
  });

  it('[REGRESSION] control: the account has none (no document, or no field): the browser\'s value is written, by mask', async () => {
    expect(await fillAccountAttributionIfEmpty('ada', BROWSER), 'no document').toBe(true);
    expect(fire().get(DOC)).toEqual({ exportAttribution: BROWSER });
    fire().set(DOC, { discountRateAnnual: 0.05 });
    expect(await fillAccountAttributionIfEmpty('ada', BROWSER), 'no field').toBe(true);
    expect(fire().get(DOC), 'the other fields are kept').toEqual({ discountRateAnnual: 0.05, exportAttribution: BROWSER });
  });
});
