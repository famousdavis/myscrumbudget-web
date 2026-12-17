// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * "Clear Local Data" removes only what the account now has (v0.49.3, R4), and
 * the upload reads the browser after its last edit is saved.
 *
 * The real local repository and the real keys; the account is whatever each test
 * says it answers.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { AppState, PoolMember, Project, Settings } from '@/types/domain';

const acct = vi.hoisted(() => ({
  pool: [] as unknown[],
  settings: null as unknown,
  fails: false,
  imported: [] as unknown[],
}));
vi.mock('../firestoreRepo', () => ({
  createFirestoreRepository: () => ({
    getTeamPool: async () => { if (acct.fails) throw new Error('offline'); return acct.pool; },
    getSettings: async () => acct.settings,
    importAll: async (state: unknown) => { acct.imported.push(state); },
  }),
}));

import { clearUploaded, uploadLocalProjects } from '../localUpload';
import { createLocalStorageRepository } from '../localStorage';
import { register } from '../pendingSaveRegistry';
import { STORAGE_KEYS } from '@/types/storage';

const project = (id: string, over: Partial<Project> = {}): Project => ({
  id, name: id, startDate: '2027-01-01', endDate: '2027-01-31', reforecasts: [], activeReforecastId: null, ...over,
});
const SETTINGS: Settings = {
  discountRateAnnual: 0.03, laborRates: [{ role: 'Analyst', hourlyRate: 100 }], holidays: [],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
};
const ANN: PoolMember = { id: 'ann', name: 'Ann', role: 'Analyst' };
const SENT = [project('p1'), project('p2')];

const put = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
const get = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const NEVER_TOUCHED = [
  STORAGE_KEYS.theme, STORAGE_KEYS.version, STORAGE_KEYS.exportAttribution,
  STORAGE_KEYS.suppressLocalStorageWarning, STORAGE_KEYS.ratesReviewed,
];
const clear = () => clearUploaded(SENT, 'ada');

beforeEach(() => {
  localStorage.clear();
  put(STORAGE_KEYS.projects, SENT);
  put(STORAGE_KEYS.teamPool, [ANN]);
  put(STORAGE_KEYS.settings, SETTINGS);
  put(STORAGE_KEYS.changeLog, [{ op: 'add', entity: 'project', t: 1 }]);
  localStorage.setItem(STORAGE_KEYS.originRef, 'workspace');
  for (const key of NEVER_TOUCHED) localStorage.setItem(key, `value of ${key}`);
  Object.assign(acct, { pool: [ANN], settings: SETTINGS, fails: false, imported: [] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('clearUploaded — everything here is in the account', () => {
  it('removes the projects, the pool, the settings, the change log and the origin, and nothing else', async () => {
    await clear();
    expect(Object.keys(localStorage).sort()).toEqual([...NEVER_TOUCHED].sort());
    for (const key of NEVER_TOUCHED) expect(localStorage.getItem(key)).toBe(`value of ${key}`);
  });

  it('compares content, not key order: Firestore hands maps back in its own', async () => {
    acct.pool = [{ role: 'Analyst', name: 'Ann', id: 'ann' }, { id: 'cy', name: 'Cy', role: 'Engineer' }];
    await clear();
    expect(get(STORAGE_KEYS.teamPool)).toBeNull();
  });
});

describe('clearUploaded — a project is left', () => {
  const changed = project('p1', { name: 'renamed since' });
  const added = project('p3');
  const unreadable = { name: 'no id' };
  it.each<[string, unknown[], unknown[]]>([
    ['one changed since it was sent', [changed, SENT[1]], [changed]],
    ['one another tab added', [...SENT, added], [added]],
    ['an entry that cannot be read', [...SENT, unreadable], [unreadable]],
    ['an entry that is not even an object', [...SENT, 7], [7]],
  ])('%s: it stays, and so do the people, rates, change log and origin', async (_what, stored, left) => {
    put(STORAGE_KEYS.projects, stored);
    await clear();
    expect(get(STORAGE_KEYS.projects)).toEqual(left);
    expect(get(STORAGE_KEYS.teamPool)).toEqual([ANN]);
    expect(get(STORAGE_KEYS.settings)).toEqual(SETTINGS);
    expect(get(STORAGE_KEYS.changeLog)).toHaveLength(1);
    expect(localStorage.getItem(STORAGE_KEYS.originRef)).toBe('workspace');
  });

  it.each(['{not json', '{"p1":{}}'])('a project list that cannot be read at all (%s) stays as it is', async (raw) => {
    localStorage.setItem(STORAGE_KEYS.projects, raw);
    await clear();
    expect(localStorage.getItem(STORAGE_KEYS.projects)).toBe(raw);
    expect(get(STORAGE_KEYS.teamPool)).toEqual([ANN]);
  });

  it('a project written while the account was being read is seen', async () => {
    const running = clear();
    put(STORAGE_KEYS.projects, [...SENT, added]);
    await running;
    expect(get(STORAGE_KEYS.projects)).toEqual([added]);
  });
});

describe('clearUploaded — no project is left', () => {
  it.each<[string, unknown[], unknown[]]>([
    ['someone the account does not have', [ANN, { id: 'zed', name: 'Zed', role: 'Tester' }], [ANN]],
    ['someone the account has with another role', [ANN], [{ ...ANN, role: 'Lead' }]],
    ['an entry that cannot be read', [ANN, { name: 'no id' }], [ANN]],
  ])('the team pool stays when it has %s; the settings still go', async (_what, stored, inAccount) => {
    put(STORAGE_KEYS.teamPool, stored);
    acct.pool = inAccount;
    await clear();
    expect(get(STORAGE_KEYS.projects)).toBeNull();
    expect(get(STORAGE_KEYS.teamPool)).toEqual(stored);
    expect(get(STORAGE_KEYS.settings)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.originRef)).toBeNull();
  });

  it('the settings stay when they are not the account’s; the pool still goes', async () => {
    acct.settings = { ...SETTINGS, laborRates: [...SETTINGS.laborRates, { role: 'Engineer', hourlyRate: 200 }] };
    await clear();
    expect(get(STORAGE_KEYS.settings)).toEqual(SETTINGS);
    expect(get(STORAGE_KEYS.teamPool)).toBeNull();
  });

  it('both stay when the account cannot be read', async () => {
    acct.fails = true;
    await clear();
    expect(get(STORAGE_KEYS.projects)).toBeNull();
    expect(get(STORAGE_KEYS.teamPool)).toEqual([ANN]);
    expect(get(STORAGE_KEYS.settings)).toEqual(SETTINGS);
  });

  it.each([STORAGE_KEYS.teamPool, STORAGE_KEYS.settings])('a damaged %s stays as it is', async (key) => {
    localStorage.setItem(key, '{not json');
    await clear();
    expect(localStorage.getItem(key)).toBe('{not json');
  });
});

describe('uploadLocalProjects', () => {
  it('saves the last edit first, sends what is readable, and returns exactly what it sent', async () => {
    const local = createLocalStorageRepository();
    put(STORAGE_KEYS.projects, [...SENT, { name: 'no id' }]);
    const edited = project('p1', { name: 'typed a moment ago' });
    const unregister = register(() => {}, () => local.saveProject(edited));
    const sent = await uploadLocalProjects(local, 'ada');
    unregister();
    expect(sent.map((p) => p.name)).toEqual(['typed a moment ago', 'p2']);
    expect((acct.imported[0] as AppState).projects).toBe(sent);
  });
});
