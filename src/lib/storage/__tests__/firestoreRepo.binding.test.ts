// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * §5.4 (B6): every ref a Firestore repository uses comes from the instance current at its creation. Measured at 218482c
 * by Step 1b: `deleteProject` read the module's `db` at the call, so after the instance was replaced a delete through the
 * previous person's repository ran under the next person's session (it deleted u2's own project). Here the module's
 * `db` is swapped after creation, as `replaceFirestore()` will do; every call of the old repository must still build its
 * refs on the OLD instance (which, terminated, rejects them).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  config: { db: { name: 'instance-1' } as { name: string } | null },
  refs: [] as { instance: string; op: string; path: string }[],
}));

vi.mock('@/lib/firebase/config', () => ({
  get db() { return h.config.db; },
}));

vi.mock('firebase/firestore', () => {
  const ref = (db: { name: string }, col: string, id?: string) => ({ db, col, id, path: `${col}/${id ?? ''}` });
  const note = (op: string, r: { db: { name: string }; path: string }) => h.refs.push({ instance: r.db.name, op, path: r.path });
  return {
    doc: ref,
    collection: (db: { name: string }, col: string) => ref(db, col),
    getDoc: async (r: { db: { name: string }; path: string }) => { note('getDoc', r); return { exists: () => false, data: () => undefined, id: '' }; },
    setDoc: async (r: { db: { name: string }; path: string }) => { note('setDoc', r); },
    deleteDoc: async (r: { db: { name: string }; path: string }) => { note('deleteDoc', r); },
    runTransaction: async (db: { name: string }) => { h.refs.push({ instance: db.name, op: 'runTransaction', path: '' }); },
    writeBatch: (db: { name: string }) => { h.refs.push({ instance: db.name, op: 'writeBatch', path: '' }); return { update: () => {}, commit: async () => {} }; },
    getDocs: async () => ({ docs: [] }),
    getDocsFromServer: async () => ({ docs: [] }),
    getDocFromServer: async (r: { db: { name: string }; path: string }) => { note('getDocFromServer', r); return { exists: () => false, data: () => undefined }; },
    query: (q: unknown) => q,
    where: () => ({}),
    deleteField: () => ({}),
    FieldPath: class {},
  };
});

import { createFirestoreRepository } from '../firestoreRepo';

beforeEach(() => {
  h.config.db = { name: 'instance-1' };
  h.refs.length = 0;
});

describe('§5.4: a repository keeps the instance it was created with', () => {
  it('after the instance is replaced, the old repository\'s delete, save and settings write still use the old instance', async () => {
    const repo = createFirestoreRepository('u1');
    h.config.db = { name: 'instance-2' }; // replaceFirestore()
    await repo.deleteProject('p1').catch(() => {});
    await repo.saveSettings({ discountRateAnnual: 0.03, laborRates: [], holidays: [], trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 } }).catch(() => {});
    await repo.saveProjectIfUnchanged({ id: 'p1' } as never, null).catch(() => {});
    expect(h.refs.length, 'precondition: the calls built refs').toBeGreaterThan(0);
    expect(h.refs.filter((r) => r.instance !== 'instance-1')).toEqual([]);
    expect(h.refs.some((r) => r.op === 'deleteDoc' && r.path === 'myscrumbudget_projects/p1')).toBe(true);
  });

  it('control: a repository created after the replacement uses the new instance', async () => {
    h.config.db = { name: 'instance-2' };
    const repo = createFirestoreRepository('u2');
    await repo.deleteProject('p2').catch(() => {});
    expect(h.refs.filter((r) => r.op === 'deleteDoc').map((r) => r.instance)).toEqual(['instance-2']);
  });
});
