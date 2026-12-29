// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * E1's guarded write (`saveProjectIfUnchanged`) must write exactly what `saveProject` writes, payload and mask, for the
 * owner and the non-owner, with and without a usable rate card. `guardedProjectWrite` mirrors `saveProject`; this pins the
 * two equal, so a change to one that misses the other fails here. And the guard: an unchanged document is written, a
 * changed or missing one is not.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  setDocs: [] as { path: string; data: Record<string, unknown>; mergeFields: unknown }[],
  txSets: [] as { path: string; data: Record<string, unknown>; mergeFields: unknown }[],
}));

vi.mock('@/lib/firebase/config', () => ({ db: { name: 'db' } }));
vi.mock('firebase/firestore', () => {
  const ref = (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}`, id });
  const snap = (r: { path: string; id: string }) => {
    const data = h.docs.get(r.path);
    return { exists: () => data !== undefined, data: () => data, id: r.id };
  };
  return {
    doc: ref,
    collection: () => ({}),
    getDoc: async (r: { path: string; id: string }) => snap(r),
    setDoc: async (r: { path: string }, data: Record<string, unknown>, o?: { mergeFields?: unknown }) => {
      h.setDocs.push({ path: r.path, data, mergeFields: o?.mergeFields });
    },
    runTransaction: async (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => fn({
      get: async (r: { path: string; id: string }) => snap(r),
      set: (r: { path: string }, data: Record<string, unknown>, o?: { mergeFields?: unknown }) => {
        h.txSets.push({ path: r.path, data, mergeFields: o?.mergeFields });
      },
    }),
    deleteDoc: async () => {}, writeBatch: () => ({}), getDocs: async () => ({ docs: [] }),
    query: (q: unknown) => q, where: () => ({}), deleteField: () => ({}), FieldPath: class {},
  };
});

import { createFirestoreRepository, SAVE_PROJECT_OWNER_MERGE_FIELDS } from '../firestoreRepo';
import { docToProject } from '../firestoreUtils';
import type { Project } from '@/types/domain';

const RF = {
  id: 'rf1', name: 'Baseline', createdAt: '2026-01-01T00:00:00.000Z', startDate: '2026-01-01', endDate: '2026-06-30',
  reforecastDate: '2026-01-01', assignments: [{ id: 'a1', poolMemberId: 'pm1' }], allocations: [], productivityWindows: [],
  actualCost: 0, baselineBudget: 1000,
};
const STORED = {
  name: 'Lantern Example', startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1', reforecasts: [RF],
  owner: 'u1', members: { u1: 'owner' }, schemaVersion: 2,
};
const SETTINGS = {
  discountRateAnnual: 0.03, holidays: [],
  laborRates: [{ role: 'Developer', hourlyRate: 100 }, { role: 'Unused Here', hourlyRate: 55 }],
  teamPool: [{ id: 'pm1', name: 'Ann', role: 'Developer' }],
};

function strip(d: Record<string, unknown>) {
  const { updatedAt: _u, ...rest } = d;
  void _u;
  return rest;
}

beforeEach(() => {
  h.docs.clear();
  h.setDocs.length = 0;
  h.txSets.length = 0;
  h.docs.set('myscrumbudget_projects/p1', STORED);
});

describe('E1: the guarded write equals saveProject\'s write', () => {
  for (const [name, isOwner, settings] of [
    ['not the owner', false, SETTINGS],
    ['the owner, with a rate card', true, SETTINGS],
    ['the owner, with no saved rates', true, { teamPool: SETTINGS.teamPool }],
    ['the owner, whose project uses no role', true, { ...SETTINGS, teamPool: [] }],
  ] as const) {
    it(name, async () => {
      h.docs.set('myscrumbudget_settings/u1', settings);
      const repo = createFirestoreRepository('u1');
      const base = docToProject('p1', STORED);
      const edited = { ...base, name: 'Lantern Renamed', ...(isOwner ? { _isOwner: true } : {}) } as Project;
      await repo.saveProject(edited);
      expect(await repo.saveProjectIfUnchanged(edited, base)).toBe('written');
      expect(h.setDocs).toHaveLength(1);
      expect(h.txSets).toHaveLength(1);
      expect(strip(h.txSets[0]!.data)).toEqual(strip(h.setDocs[0]!.data));
      expect(h.txSets[0]!.mergeFields).toBe(h.setDocs[0]!.mergeFields);
    });
  }
});

describe('the rates both writes store', () => {
  const ratesOf = (d: Record<string, unknown>) => (d._costSnapshot as { laborRates: unknown }).laborRates;
  it.each([
    ['the one role the project uses', SETTINGS, [{ role: 'Developer', hourlyRate: 100 }]],
    ['none, when it uses no role; the owner\'s mask still names the field', { ...SETTINGS, teamPool: [] }, []],
  ])('[FAILS-TODAY] %s', async (_name, settings, expected) => {
    h.docs.set('myscrumbudget_settings/u1', settings);
    const repo = createFirestoreRepository('u1');
    const base = docToProject('p1', STORED);
    const edited = { ...base, name: 'Lantern Renamed', _isOwner: true } as Project;
    await repo.saveProject(edited);
    await repo.saveProjectIfUnchanged(edited, base);
    for (const write of [h.setDocs[0]!, h.txSets[0]!]) {
      expect(ratesOf(write.data)).toEqual(expected);
      expect(write.mergeFields).toBe(SAVE_PROJECT_OWNER_MERGE_FIELDS);
    }
  });
});

describe('E1: the guard', () => {
  it('a document changed since the edit is not written', async () => {
    h.docs.set('myscrumbudget_settings/u1', SETTINGS);
    const repo = createFirestoreRepository('u1');
    const base = docToProject('p1', STORED);
    h.docs.set('myscrumbudget_projects/p1', { ...STORED, name: 'Lantern (renamed by Bob)' });
    expect(await repo.saveProjectIfUnchanged({ ...base, name: 'Ada' }, base)).toBe('changed');
    expect(h.txSets).toEqual([]);
  });

  it('a missing document is not written', async () => {
    const repo = createFirestoreRepository('u1');
    const base = docToProject('p1', STORED);
    h.docs.delete('myscrumbudget_projects/p1');
    expect(await repo.saveProjectIfUnchanged(base, base)).toBe('changed');
    expect(h.txSets).toEqual([]);
  });
});
