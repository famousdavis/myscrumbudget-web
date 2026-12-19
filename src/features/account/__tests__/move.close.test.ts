// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's Close, Keep and the settle's record pass (v0.50.0 item 3, M4; the SPEC's §7.5; ACCOUNT-CONTRACT §7.1 R1;
 * DELETED-TESTS' `M-C`). The REAL account repository over the storing Firestore fake (a `get` of a missing project is
 * refused, as the rules refuse it), a `navigator.locks` fake and a fake session store.
 *
 * The one rule: Close removes ONLY a moved copy, and only while it still matches what was sent (I4, I6). This browser's
 * pool, settings, change log, origin and per-device keys are never removed (C.2).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { PoolMember, Project } from '@/types/domain';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  listeners: new Set<() => void>(),
  session: { status: 'signedIn', user: { uid: 'ada' } as { uid: string } | null, ending: null as string | null },
}));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {} }));
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  getSessionStore: () => ({
    getState: () => h.session,
    subscribe: (l: () => void) => { h.listeners.add(l); return () => { h.listeners.delete(l); }; },
  }),
  isCurrentSessionUid: (uid: string) => h.session.status === 'signedIn' && h.session.user?.uid === uid,
}));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import type { Repository } from '@/lib/storage/repository';
import { closeMove, keepMove, resetMoveForTests, settleRecordPass, type MovedItem } from '@/features/account/lib/move';
import { readUploadRecord, writeHolds, readHolds, writeUploadRecord } from '@/features/account/lib/holds';
import { projectFingerprint } from '@/features/account/lib/fingerprint';
import { ACCT } from '@/features/account/lib/keys';

const fire = () => h.fire!;
const ANN: PoolMember = { id: 'pm-ann', name: 'Ann', role: 'Analyst' };

function project(id: string, name: string, over: Partial<Project> = {}): Project {
  return {
    id, name, startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1',
    reforecasts: [{
      id: 'rf1', name: 'Baseline', createdAt: '2026-01-02T00:00:00Z', reforecastDate: '2026-01-02',
      startDate: '2026-01-01', endDate: '2026-06-30', assignments: [{ id: 'as1', poolMemberId: ANN.id }],
      allocations: [], productivityWindows: [], actualCost: 0, baselineBudget: 50000,
    }],
    ...over,
  } as Project;
}

/** This browser's own stores and per-device keys: never removed by Close (C.2, I4). */
const KEPT_KEYS = ['msb:teamPool', 'msb:settings', 'msb:changeLog', 'msb:originRef', 'msb-workspace-id', 'msb:theme', 'spert_firstRun_seen', 'msb:suppressLocalStorageWarning'];
function seedBrowser(projects: unknown[] | string) {
  localStorage.setItem('msb:projects', typeof projects === 'string' ? projects : JSON.stringify(projects));
  localStorage.setItem('msb:teamPool', JSON.stringify([ANN]));
  localStorage.setItem('msb:settings', JSON.stringify({ discountRateAnnual: 0.03, laborRates: [], holidays: [] }));
  localStorage.setItem('msb:changeLog', JSON.stringify([{ t: 1, op: 'add', entity: 'project', count: 1 }]));
  localStorage.setItem('msb:originRef', 'ws-1');
  localStorage.setItem('msb-workspace-id', 'ws-1');
  localStorage.setItem('msb:theme', 'dark');
  localStorage.setItem('spert_firstRun_seen', 'true');
  localStorage.setItem('msb:suppressLocalStorageWarning', 'true');
}
const keptSnapshot = () => Object.fromEntries(KEPT_KEYS.map((k) => [k, localStorage.getItem(k)]));
const browserIds = () => (JSON.parse(localStorage.getItem('msb:projects') ?? '[]') as { id: string }[]).map((p) => p.id);
const inAccount = (accountId: string) => fire().set(`myscrumbudget_projects/${accountId}`, { name: 'x', owner: 'ada', members: { ada: 'owner' } });

/** A project moved under `accountId`: its record `moved` with the sent fingerprint, the document in the account. */
function moved(p: Project, accountId: string, opts: { inAccount?: boolean; state?: 'moved' | 'pending' | 'kept' } = {}): MovedItem {
  const fp = projectFingerprint(p);
  writeUploadRecord(localStorage, 'ada', p.id, { accountId, at: 'x', fp, state: opts.state ?? 'moved', name: p.name });
  if (opts.inAccount !== false) inAccount(accountId);
  return { key: p.id, accountId, name: p.name, fp };
}

const repo = (over: Partial<Repository> = {}): Repository => ({ ...createFirestoreRepository('ada'), ...over });
const deps = (over: Partial<Repository> = {}) => ({ uid: 'ada', repository: repo(over), now: () => new Date('2026-12-18T12:00:00Z') });

function locksFake() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request(name: string, _o: unknown, cb: () => Promise<unknown>) {
      const run = (tails.get(name) ?? Promise.resolve()).then(() => cb(), () => cb());
      tails.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  fire().reset();
  fire().state.uid = 'ada';
  fire().set('myscrumbudget_settings/ada', { laborRates: [], teamPool: [] });
  h.listeners.clear();
  Object.assign(h.session, { status: 'signedIn', user: { uid: 'ada' }, ending: null });
  resetMoveForTests();
  Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
});
afterEach(() => { vi.useRealTimers(); });

describe('Close (§7.5)', () => {
  it('Close removes the moved copy on a fingerprint match', async () => {
    const [p1, p2] = [project('p1', 'Plan'), project('p2', 'Other')];
    seedBrowser([p1, p2]);
    const m = moved(p1, 'acc-1');
    expect(await closeMove([m], deps())).toBe(1);
    expect(browserIds()).toEqual(['p2']);
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'the record goes with it').toBeNull();
    expect(JSON.parse(localStorage.getItem(ACCT.movedLine)!)).toEqual({ n: 1, at: '2026-12-18' });
  });

  it('Close leaves the pool, settings, change log, origin and per-device keys byte-identical', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const before = keptSnapshot();
    await closeMove([moved(p1, 'acc-1')], deps());
    expect(browserIds()).toEqual([]);
    expect(keptSnapshot()).toEqual(before);
  });

  it.each([
    ['a changed copy', (p: Project) => [{ ...p, name: 'Plan, edited since' }]],
    ['another tab\'s project', (p: Project) => [p, project('p9', 'From another tab')]],
    ['an unreadable entry', (p: Project) => [p, { id: 'u1', name: 'Old', assignments: [] }]],
    ['a non-object', (p: Project) => [p, 42]],
  ] as const)('Close removes nothing that does not match its record\'s fingerprint: %s; the pool, settings, log and origin stay', async (what, after) => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const m = moved(p1, 'acc-1');
    seedBrowser(after(p1) as unknown[]); // the browser as it is at Close
    const before = keptSnapshot();
    const listBefore = JSON.parse(localStorage.getItem('msb:projects')!) as unknown[];
    await closeMove([m], deps());
    const left = JSON.parse(localStorage.getItem('msb:projects')!) as unknown[];
    if (what === 'a changed copy') expect(left, 'the edited copy stays').toEqual(listBefore);
    else expect(left, 'only the matching copy went').toEqual(listBefore.slice(1));
    expect(keptSnapshot()).toEqual(before);
  });

  it.each(['{not json', '{"p1":{}}'])('Close on an unreadable project list changes nothing (%s)', async (raw) => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const m = moved(p1, 'acc-1');
    localStorage.setItem('msb:projects', raw);
    const record = readUploadRecord(localStorage, 'ada', 'p1');
    expect(record, 'precondition: the record').toMatchObject({ accountId: 'acc-1', state: 'moved' });
    expect(await closeMove([m], deps())).toBe(0);
    expect(localStorage.getItem('msb:projects')).toBe(raw);
    expect(localStorage.getItem(ACCT.movedLine)).toBeNull();
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'N6: the record of a copy never compared stays').toEqual(record);
  });

  it('Close on an unreadable project list: a moved hold is still decided on its own fingerprint; the project\'s record stays', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    expect(writeHolds(localStorage, 'ada', [{ sourceId: 's1', name: 'Held', project: project('s1', 'Held'), shared: false }]), 'nothing refused').toEqual([]);
    const held = readHolds(localStorage, 'ada')[0];
    const key = `hold:${held.heldId}`;
    const fp = projectFingerprint(held.project as object);
    const mp = moved(p1, 'acc-1');
    writeUploadRecord(localStorage, 'ada', key, { accountId: 'acc-h', at: 'x', fp, state: 'moved', name: 'Held' });
    inAccount('acc-h');
    localStorage.setItem('msb:projects', '{not json');
    const record = readUploadRecord(localStorage, 'ada', 'p1');
    expect(await closeMove([mp, { key, accountId: 'acc-h', name: 'Held', fp }], deps())).toBe(1);
    expect(readHolds(localStorage, 'ada'), 'the hold went on its fingerprint match').toEqual([]);
    expect(readUploadRecord(localStorage, 'ada', key), 'and its record with it').toBeNull();
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'N6: the project\'s record stays').toEqual(record);
    expect(localStorage.getItem('msb:projects')).toBe('{not json');
  });

  it('a project another tab writes during Close\'s server read stays', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const m = moved(p1, 'acc-1');
    const real = createFirestoreRepository('ada');
    const d = deps({
      existsOnServer: async (id) => {
        const answer = await real.existsOnServer(id);
        // Another tab writes a project while this one waits for the server.
        const list = JSON.parse(localStorage.getItem('msb:projects')!) as unknown[];
        localStorage.setItem('msb:projects', JSON.stringify([...list, project('p7', 'Written meanwhile')]));
        return answer;
      },
    });
    await closeMove([m], d);
    expect(browserIds()).toEqual(['p7']);
  });

  it('Close with no server answer in 10 s leaves the copy and the record', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const before = keptSnapshot();
    expect(Object.values(before).every((v) => v !== null), 'precondition: the pool, settings and the rest are seeded').toBe(true);
    const m = moved(p1, 'acc-1');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let done: number | null = null;
    void closeMove([m], deps({ existsOnServer: () => new Promise(() => {}) })).then((n) => { done = n; });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(done, 'still waiting at 9.999 s').toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    expect(done).toBe(0);
    expect(browserIds()).toEqual(['p1']);
    expect(readUploadRecord(localStorage, 'ada', 'p1')?.state).toBe('moved');
    expect(keptSnapshot(), 'DELETED-TESTS localUpload #8: the pool, settings and per-device keys stay').toEqual(before);
  });

  it('the account answers that the project is absent: the record is dropped and the copy stays', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const m = moved(p1, 'acc-1', { inAccount: false });
    expect(await closeMove([m], deps())).toBe(0);
    expect(browserIds()).toEqual(['p1']);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toBeNull();
  });

  it.each([
    ['pool', 'msb:teamPool'], ['settings', 'msb:settings'],
  ])('Close leaves a damaged %s byte-identical', async (_what, key) => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    localStorage.setItem(key, '{not json');
    await closeMove([moved(p1, 'acc-1')], deps());
    expect(localStorage.getItem(key)).toBe('{not json');
    expect(browserIds()).toEqual([]);
  });

  it('a moved hold goes on a fingerprint match, and the moved line counts it with the projects', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    expect(writeHolds(localStorage, 'ada', [{ sourceId: 's1', name: 'Held', project: project('s1', 'Held'), shared: false }]), 'nothing refused').toEqual([]);
    const held = readHolds(localStorage, 'ada')[0];
    const heldId = held.heldId;
    const fp = projectFingerprint(held.project as object);
    writeUploadRecord(localStorage, 'ada', `hold:${heldId}`, { accountId: 'acc-h', at: 'x', fp, state: 'moved', name: 'Held' });
    inAccount('acc-h');
    const n = await closeMove([moved(p1, 'acc-1'), { key: `hold:${heldId}`, accountId: 'acc-h', name: 'Held', fp }], deps());
    expect(n).toBe(2);
    expect(readHolds(localStorage, 'ada')).toEqual([]);
    expect(JSON.parse(localStorage.getItem(ACCT.movedLine)!).n).toBe(2);
  });
});

describe('Keep (§7.5)', () => {
  it('each record becomes `kept`, with the fingerprint the move sent; nothing is removed', () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([{ ...p1, name: 'Plan, edited during the move' }]);
    const m = moved(p1, 'acc-1');
    keepMove([m], { uid: 'ada', now: () => new Date('2026-12-18T12:00:00Z') });
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toMatchObject({ state: 'kept', fp: projectFingerprint(p1), accountId: 'acc-1' });
    expect(browserIds()).toEqual(['p1']);
  });

  it('C10: refused by storage, the `moved` record is removed and the copy stays', () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const m = moved(p1, 'acc-1');
    const refusing = new Proxy(localStorage, {
      get(target, prop) {
        if (prop === 'setItem') return () => { throw new Error('quota'); };
        const v = Reflect.get(target, prop);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    keepMove([m], { uid: 'ada', storage: refusing });
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'no `moved` record is left behind').toBeNull();
    expect(browserIds()).toEqual(['p1']);
  });
});

describe('the settle\'s record pass (§7.5)', () => {
  it('`pending` + exists: the prefs entry again, confirmed from the server, then the copy removed (no result screen)', async () => {
    const p1 = project('p1', 'Plan', { color: 'teal' });
    seedBrowser([p1]);
    moved(p1, 'acc-1', { state: 'pending' });
    const log: string[] = [];
    const real = createFirestoreRepository('ada');
    const n = await settleRecordPass(deps({
      existsOnServer: (id) => { log.push('exists'); return real.existsOnServer(id); },
      writeMovedPrefs: (...a) => { log.push('prefs'); return real.writeMovedPrefs(...a); },
    }));
    expect(log, 'read, prefs, confirmed').toEqual(['exists', 'prefs', 'exists']);
    expect(n).toBe(1);
    expect(browserIds()).toEqual([]);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toBeNull();
    expect((fire().get('myscrumbudget_settings/ada')!.projectPrefs as Record<string, unknown>)['acc-1']).toEqual({ color: 'teal' });
  });

  it('`pending` + absent: the record is dropped; the copy stays, a candidate again', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    moved(p1, 'acc-1', { state: 'pending', inAccount: false });
    expect(await settleRecordPass(deps())).toBe(0);
    expect(browserIds()).toEqual(['p1']);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toBeNull();
  });

  it('`pending` that the account cannot answer for stays, for the next settle', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    moved(p1, 'acc-1', { state: 'pending' });
    await settleRecordPass(deps({ existsOnServer: async () => 'unknown' }));
    expect(readUploadRecord(localStorage, 'ada', 'p1')?.state).toBe('pending');
    expect(browserIds()).toEqual(['p1']);
  });

  it('`moved` (a Close that had no answer): as Close', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    moved(p1, 'acc-1');
    expect(await settleRecordPass(deps())).toBe(1);
    expect(browserIds()).toEqual([]);
  });

  it('`kept` with no copy is removed (P5); `kept` with its copy stays', async () => {
    const [p1, p2] = [project('p1', 'Gone'), project('p2', 'Here')];
    seedBrowser([p2]);
    moved(p1, 'acc-1', { state: 'kept' });
    moved(p2, 'acc-2', { state: 'kept' });
    await settleRecordPass(deps());
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toBeNull();
    expect(readUploadRecord(localStorage, 'ada', 'p2')?.state).toBe('kept');
    expect(browserIds()).toEqual(['p2']);
  });

  it.each(['{not json', '{"p1":{}}'])('the settle on an unreadable project list changes nothing, records included (%s)', async (raw) => {
    const [p1, p2, p3] = [project('p1', 'Moved'), project('p2', 'Pending'), project('p3', 'Kept')];
    seedBrowser([p1, p2, p3]);
    moved(p1, 'acc-1');
    moved(p2, 'acc-2', { state: 'pending' });
    moved(p3, 'acc-3', { state: 'kept' });
    localStorage.setItem('msb:projects', raw);
    const records = ['p1', 'p2', 'p3'].map((k) => readUploadRecord(localStorage, 'ada', k));
    const before = keptSnapshot();
    fire().set('myscrumbudget_settings/ada', { laborRates: [], teamPool: [], projectPrefs: { 'acc-2': { color: 'teal' } }, projectOrder: ['acc-2'] });
    const accountBefore = structuredClone(fire().get('myscrumbudget_settings/ada'));
    expect(await settleRecordPass(deps())).toBe(0);
    expect(fire().get('myscrumbudget_settings/ada'), 'no prefs entry written from a copy never read').toEqual(accountBefore);
    expect(localStorage.getItem('msb:projects')).toBe(raw);
    expect(localStorage.getItem(ACCT.movedLine)).toBeNull();
    expect(keptSnapshot()).toEqual(before);
    expect(['p1', 'p2', 'p3'].map((k) => readUploadRecord(localStorage, 'ada', k)), 'N6: every record stays').toEqual(records);
  });

  it.each(['a project', 'a hold'])('M5g: `pending` + exists with %s gone: the order only, the colour and archive kept, the record goes', async (what) => {
    const p5 = project('p5', 'Gone');
    seedBrowser([project('p1', 'Other')]);
    const key = what === 'a project' ? 'p5' : 'hold:h-gone';
    writeUploadRecord(localStorage, 'ada', key, { accountId: 'acc-5', at: 'x', fp: projectFingerprint(p5), state: 'pending', name: 'Gone' });
    inAccount('acc-5');
    fire().set('myscrumbudget_settings/ada', {
      laborRates: [], teamPool: [], projectPrefsSeed: 1,
      projectPrefs: { 'acc-5': { color: 'teal', archived: true } }, projectOrder: ['acc-5'],
    });
    await settleRecordPass(deps());
    const s = fire().get('myscrumbudget_settings/ada') as { projectPrefs: Record<string, unknown>; projectOrder: string[] };
    expect(s.projectPrefs['acc-5'], 'the colour and archive step 5 wrote are kept').toEqual({ color: 'teal', archived: true });
    expect(s.projectOrder, 'the id is in the order once').toEqual(['acc-5']);
    expect(readUploadRecord(localStorage, 'ada', key), 'the record goes').toBeNull();
    expect(browserIds()).toEqual(['p1']);
  });

  it('another account\'s records are not touched', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    writeUploadRecord(localStorage, 'bea', 'p1', { accountId: 'b-1', at: 'x', fp: projectFingerprint(p1), state: 'pending', name: 'Plan' });
    await settleRecordPass(deps());
    expect(readUploadRecord(localStorage, 'bea', 'p1')?.state).toBe('pending');
    expect(browserIds()).toEqual(['p1']);
  });
});
