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
  getDocFromServer: async () => { throw unavailable(); },
  getDocsFromServer: async () => { throw unavailable(); },
  setDoc: async () => {}, deleteDoc: async () => {}, runTransaction: async () => {}, writeBatch: () => ({}),
  deleteField: () => ({}), FieldPath: class {},
}));

import { createFirestoreRepository } from '../firestoreRepo';

describe('§5.2: a seen read never answers the cache as the account\'s', () => {
  const repo = createFirestoreRepository('u1');
  for (const [name, read] of [
    ['the project list', () => repo.getProjects()],
    ['the list with owners', () => repo.getProjectsWithOwners()],
    ['a project', () => repo.getProject('p1')],
    ['the settings', () => repo.getSettings()],
    ['the team pool', () => repo.getTeamPool()],
  ] as const) {
    it(`${name} rejects while the server cannot be reached`, async () => {
      await expect(read()).rejects.toMatchObject({ code: 'unavailable' });
    });
  }
});
