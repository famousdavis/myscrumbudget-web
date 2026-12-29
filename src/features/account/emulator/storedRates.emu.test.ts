// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * A shared project stores only the labor rates it uses: the two writes, on the emulator, with the real SDK and the
 * deployed rules. What only this can show is that the rules accept `refreshStoredRates`' one-field write from the owner,
 * and that it holds beside an owner's save sent at the same time. ⚠️ It cannot show that a run with nothing to change
 * sends no write: Firestore keeps a document's update time when a write changes nothing. The storing fake shows that
 * (`firestoreRepo.storedRates.test.ts`).
 *
 * The control runs first: an unauthenticated REST write is refused (403) and the emulator's owner write answers 200.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { doc, setDoc, type Firestore } from 'firebase/firestore';

const H = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/firebase/config', () => ({ get db() { return H.current; }, auth: null, functions: null, app: null, isFirebaseAvailable: true }));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { adminSetMembers, client, EMU_PROJECT, fixture, PORT } from './emu';

const DEV = { role: 'Developer', hourlyRate: 100 };
const TEST = { role: 'Tester', hourlyRate: 90 };
const UNUSED = { role: 'Idle Role', hourlyRate: 543.21 };
const HOLIDAYS = [{ id: 'h1', name: 'Founders Day', startDate: '2027-04-05', endDate: '2027-04-05' }];
const card = (...laborRates: { role: string; hourlyRate: number }[]) => ({ laborRates, holidays: HOLIDAYS, discountRateAnnual: 0.04 });

const url = (path: string) => `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/${path}`;
async function restWrite(auth: string | null): Promise<number> {
  const res = await fetch(`${url(`myscrumbudget_projects/ctl-${Date.now()}`)}?updateMask.fieldPaths=x`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
    body: JSON.stringify({ fields: { x: { integerValue: '1' } } }),
  });
  return res.status;
}
/** The stored document, read past the rules: its raw fields, and when it was last written. */
async function raw(id: string): Promise<{ fields: Record<string, unknown>; updateTime: string }> {
  const res = await fetch(url(`myscrumbudget_projects/${id}`), { headers: { Authorization: 'Bearer owner' } });
  expect(res.status).toBe(200);
  return res.json();
}

let n = 0;
/** Ada's account and one project of hers with Ann, a Developer, shared with an editor. */
async function shared(stored: unknown, people = true) {
  const run = `${Date.now()}-${++n}`;
  const [ada, bo, id] = [`ada-${run}`, `bo-${run}`, `p-${run}`];
  const dbs = { ada: client(ada), bo: client(bo) };
  await setDoc(doc(dbs.ada, 'myscrumbudget_settings', ada), {
    discountRateAnnual: 0.04, holidays: HOLIDAYS, laborRates: [UNUSED, DEV, TEST], schemaVersion: 2,
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
    teamPool: [{ id: 'ann', name: 'Ann', role: 'Developer' }],
  });
  const { id: _, ...project } = fixture(id);
  void _;
  if (people) project.reforecasts[0].assignments = [{ id: 'a1', poolMemberId: 'ann' }];
  await setDoc(doc(dbs.ada, 'myscrumbudget_projects', id), {
    ...project, owner: ada, members: { [ada]: 'owner' }, _teamSnapshot: people ? { ann: { name: 'Ann', role: 'Developer' } } : {},
    _costSnapshot: stored, _originRef: ada, _changeLog: [], schemaVersion: 2,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  });
  expect(await adminSetMembers(id, { [ada]: 'owner', [bo]: 'editor' })).toBe(200);
  const as = (db: Firestore, uid: string) => { H.current = db; return createFirestoreRepository(uid); };
  return { id, owner: as(dbs.ada, ada), editor: as(dbs.bo, bo), boDb: dbs.bo };
}

beforeAll(async () => {
  expect(await restWrite(null), 'control: an unauthenticated write is refused by the rules').toBe(403);
  expect(await restWrite('Bearer owner'), 'control: the emulator answers an owner write').toBe(200);
});

describe('the rates a shared project stores, under the deployed rules', () => {
  it('the owner\'s opening trims the list and changes no other field; a second one leaves it as it is', async () => {
    const { id, owner, editor } = await shared(card(UNUSED, DEV, TEST));
    const before = await raw(id);
    await owner.refreshStoredRates(id);
    const after = await raw(id);
    const others = (d: { fields: Record<string, unknown> }) => ({ ...d.fields, _costSnapshot: null });
    expect(others(after)).toEqual(others(before));
    expect((await editor.getProject(id))!._costSnapshot).toEqual(card(DEV));
    expect(after.updateTime).not.toBe(before.updateTime);

    await owner.refreshStoredRates(id);
    expect(await raw(id)).toEqual(after);
  });

  it('an editor changes nothing by it, and the rules refuse the write from an editor', async () => {
    const { id, editor, boDb } = await shared(card(UNUSED, DEV));
    const before = await raw(id);
    await editor.refreshStoredRates(id);
    expect((await raw(id)).updateTime).toBe(before.updateTime);
    const ref = doc(boDb, 'myscrumbudget_projects', id);
    await expect(setDoc(ref, { _costSnapshot: card(DEV) }, { mergeFields: ['_costSnapshot'] }))
      .rejects.toMatchObject({ code: 'permission-denied' });
    await setDoc(ref, { name: 'Renamed by Bo' }, { mergeFields: ['name'] }); // control: this editor can write
    expect((await editor.getProject(id))!.name).toBe('Renamed by Bo');
  });

  it('an owner\'s save sent at the same time as the opening: the edit lands, and the list is the narrowed one', async () => {
    const { id, owner } = await shared(card(UNUSED, DEV, TEST));
    const project = (await owner.getProject(id))!;
    await Promise.all([owner.refreshStoredRates(id), owner.saveProject({ ...project, name: 'Edited' })]);
    const stored = (await owner.getProject(id))!;
    expect([stored.name, stored._costSnapshot]).toEqual(['Edited', card(DEV)]);
  });

  it('an owner\'s save of a project that uses no role stores an empty list over the old one', async () => {
    const { id, owner, editor } = await shared(card(UNUSED, DEV, TEST), false);
    await owner.saveProject((await owner.getProject(id))!);
    expect((await editor.getProject(id))!._costSnapshot).toEqual(card());
  });
});
