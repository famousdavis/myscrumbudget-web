// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The exports (the SPEC's §16 "the exports"; A.2–A.4, approved by William): what a signed-in export carries, beside a
 * signed-out export of the same browser.
 *
 * - A.2: a signed-in export's export pipeline diagnostics are that sign-in's own (`msb:acct:session:{uid}`), never this
 *   browser's; its workspace reconciliation tokens are the uid, both ways.
 * - A.4: a signed-in export carries the account's Export Attribution (its `exportAttribution` field), never this
 *   browser's, so it carries none until the person sets one signed in.
 *
 * REAL: both repositories, over the storing Firestore fake and jsdom's localStorage. The control is the signed-out
 * export of the very same browser, which must carry this browser's values: without it, "not this browser's" would pass
 * for an export that carried nothing.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({ fire: null as null | import('@/test/fakeFirestore').FakeFirestore }));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {} }));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';

const fire = () => h.fire!;
const BROWSER_LOG = [{ t: 1, op: 'add', entity: 'project', id: 'made-here' }];
const SESSION_LOG = [{ t: 2, op: 'add', entity: 'pool-member', id: 'in-the-account' }, { t: 3, op: 'import', entity: 'dataset', source: 'file' }];

function seed({ account }: { account: { name: string; id: string } | null }) {
  localStorage.setItem('msb-workspace-id', 'ws-1');
  localStorage.setItem('msb:originRef', 'ws-1');
  localStorage.setItem('msb:changeLog', JSON.stringify(BROWSER_LOG));
  localStorage.setItem('msb:acct:attribution', JSON.stringify({ name: 'Browser Name', id: 'B-1' }));
  localStorage.setItem('msb:acct:session:ada', JSON.stringify(SESSION_LOG));
  fire().set('myscrumbudget_settings/ada', {
    discountRateAnnual: 0.03, laborRates: [], holidays: [], teamPool: [], schemaVersion: 2,
    ...(account ? { exportAttribution: account } : {}),
  });
}

beforeEach(() => {
  localStorage.clear();
  fire().reset();
  fire().state.uid = 'ada';
});

describe('the exports (A.2–A.4)', () => {
  it('control: signed out, the export carries this browser\'s tokens, diagnostics and attribution', async () => {
    seed({ account: { name: 'Account Name', id: 'A-1' } });
    const data = await createLocalStorageRepository().exportAll();
    expect([data._originRef, data._storageRef]).toEqual(['ws-1', 'ws-1']);
    expect(data._changeLog).toEqual(BROWSER_LOG);
    expect([data._exportedBy, data._exportedById]).toEqual(['Browser Name', 'B-1']);
  });

  it('A.2: signed in, the tokens are the uid, and the diagnostics are this sign-in\'s own, never this browser\'s', async () => {
    seed({ account: null });
    const data = await createFirestoreRepository('ada').exportAll();
    expect([data._originRef, data._storageRef]).toEqual(['ada', 'ada']);
    expect(data._changeLog).toEqual(SESSION_LOG);
  });

  it('A.2: a sign-in with no record of its own exports an empty one, not this browser\'s', async () => {
    seed({ account: null });
    localStorage.removeItem('msb:acct:session:ada');
    const data = await createFirestoreRepository('ada').exportAll();
    expect(data._changeLog).toEqual([]);
  });

  it('A.4: signed in, the attribution is the account\'s', async () => {
    seed({ account: { name: 'Account Name', id: 'A-1' } });
    const data = await createFirestoreRepository('ada').exportAll();
    expect([data._exportedBy, data._exportedById]).toEqual(['Account Name', 'A-1']);
  });

  it.each([
    ['no field', null],
    ['an empty field', { name: '', id: '' }],
  ])('A.4: with %s in the account, a signed-in export carries no attribution, though this browser has one', async (_label, account) => {
    seed({ account });
    const data = await createFirestoreRepository('ada').exportAll();
    expect('_exportedBy' in data).toBe(false);
    expect('_exportedById' in data).toBe(false);
  });

  it('a signed-in export writes nothing to this browser\'s pair', async () => {
    seed({ account: null });
    const before = [localStorage.getItem('msb:originRef'), localStorage.getItem('msb:changeLog')];
    await createFirestoreRepository('ada').exportAll();
    expect([localStorage.getItem('msb:originRef'), localStorage.getItem('msb:changeLog')]).toEqual(before);
  });
});
