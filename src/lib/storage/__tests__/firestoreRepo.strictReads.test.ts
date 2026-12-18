// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * §5.2 (I11, K7): what a person sees is read from the server. Offline, `getDoc`/`getDocs` answer from the memory cache
 * (empty at a cold load, the last-read copy after one), so at 218482c an unreachable account showed an empty list (or an
 * old one) as the account's. Here the cache answers with an empty list and empty documents, and the server is
 * unreachable: every seen read must REJECT, never answer the cache. `saveProject`'s own settings read stays `getDoc`
 * (it answers from the listener's memory; strict, a close would send nothing: L-10).
 */
import { describe, it, expect, vi } from 'vitest';

const unavailable = () => Object.assign(new Error('offline'), { code: 'unavailable' });
/** Which collection's server is down in this test, so each read is seen on its own (a list read also reads settings). */
const down = vi.hoisted(() => ({ col: '' }));

vi.mock('@/lib/firebase/config', () => ({ db: { name: 'db' } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => ({ col, id }),
  collection: (_db: unknown, col: string) => ({ col }),
  query: (q: unknown) => q,
  where: () => ({}),
  // The cache: an empty list and missing documents, as a cold `memoryLocalCache` answers offline.
  getDoc: async () => ({ exists: () => false, data: () => undefined, id: '' }),
  getDocs: async () => ({ docs: [], forEach: () => {} }),
  // The server: unreachable.
  getDocFromServer: async (ref: { col: string }) => {
    if (ref.col === down.col) throw unavailable();
    return { exists: () => false, data: () => undefined, id: '' };
  },
  getDocsFromServer: async (q: { col: string }) => {
    if (q.col === down.col) throw unavailable();
    return { docs: [], forEach: () => {} };
  },
  setDoc: async () => {}, deleteDoc: async () => {}, runTransaction: async () => {}, writeBatch: () => ({}),
  deleteField: () => ({}), FieldPath: class {},
}));

import { createFirestoreRepository } from '../firestoreRepo';

describe('§5.2: a seen read never answers the cache as the account\'s', () => {
  const repo = createFirestoreRepository('u1');
  for (const [name, col, read] of [
    ['the project list', 'myscrumbudget_projects', () => repo.getProjects()],
    ['the list with owners', 'myscrumbudget_projects', () => repo.getProjectsWithOwners()],
    ['a project', 'myscrumbudget_projects', () => repo.getProject('p1')],
    ['the settings', 'myscrumbudget_settings', () => repo.getSettings()],
    ['the team pool', 'myscrumbudget_settings', () => repo.getTeamPool()],
    ['the list\'s settings overlay', 'myscrumbudget_settings', () => repo.getProjectsWithOwners()],
  ] as const) {
    it(`${name} rejects while that server read cannot be reached`, async () => {
      down.col = col;
      await expect(read()).rejects.toMatchObject({ code: 'unavailable' });
    });
  }

  it('control: with both reachable, the reads answer', async () => {
    down.col = '';
    await expect(repo.getProjects()).resolves.toEqual([]);
    await expect(repo.getTeamPool()).resolves.toEqual([]);
  });
});
