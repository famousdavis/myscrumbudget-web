// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's run (v0.50.0 item 3, M2; the SPEC's §7.4, §7.7; DELETED-TESTS' `M-R`). The REAL account repository over
 * the storing Firestore fake (`src/test/fakeFirestore.ts`: a `get` of a missing project is refused, `mergeFields`
 * changes only what it names, transactions rerun), a `navigator.locks` fake and a fake session store. A wrapper around
 * the repository records the order of the account steps and can hold a create.
 *
 * DELETED-TESTS' M-R names written here: "the move flushes first, sends only readable projects (B9), and records exactly
 * what it sent (§7.1)"; "the move never changes storage under the open page"; "a failed move changes nothing in this
 * browser; the account keeps what it had"; and item 3's §0 rows: "the create writes exactly the §7.4 step 4 document",
 * "the created project carries this browser's origin and log (A.3)", "the settings merge runs before the first create
 * and again after the last, each after a flush", "the prefs entry is written per item, appendLast only when the id is
 * absent from the order", "a move leaves msb:changeLog and msb:originRef byte-equal". The dialog's names ("a move closed
 * before any tick…", "Close is disabled while the move runs", "Sign out is refused while the move runs…") are M6's.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { PoolMember, Project, Settings } from '@/types/domain';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  listeners: new Set<() => void>(),
  session: { status: 'signedIn', user: { uid: 'ada' } as { uid: string } | null, ending: null as string | null },
  signOut: null as unknown as () => Promise<void>,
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
  // For the Account dialog (Sign out refused while a move runs): Ada, signed in and settled.
  useSession: () => ({ ...h.session, user: { uid: 'ada', displayName: 'Ada Lovelace', email: 'ada@example.com' }, generation: 1, restoreTimedOut: false, nullDuringEnding: false }),
}));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ firebaseAvailable: true, signOut: h.signOut }) }));
vi.mock('@/hooks/useSignInWithTosGate', () => ({
  useSignInWithTosGate: () => ({ handleSignIn: () => {}, showTosModal: false, handleTosAccepted: () => {}, handleTosCancel: () => {}, signInError: null, signingIn: null }),
}));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import type { Repository } from '@/lib/storage/repository';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { REASON_FAILED, REASON_UNREACHABLE, REASON_UNREADABLE } from '@/lib/spert-account';
import { render, screen, fireEvent } from '@testing-library/react';
import { closeMove, isMoveRunning, resetMoveForTests, runMove, settleRecordPass, type MoveItem } from '@/features/account/lib/move';
import { lockName } from '@/features/account/lib/locks';
import { MoveDialog } from '@/features/account/components/MoveDialog';
import { AccountDialog } from '@/features/account/components/AccountDialog';
import { createElement } from 'react';
import { readUploadRecord, writeUploadRecord } from '@/features/account/lib/holds';
import { DEFAULT_SETTINGS } from '@/lib/storage/localStorage';
import { projectFingerprint } from '@/features/account/lib/fingerprint';

const fire = () => h.fire!;
const ANN: PoolMember = { id: 'pm-ann', name: 'Ann', role: 'Analyst' };
const ANALYST = { role: 'Analyst', hourlyRate: 80 };
const ENGINEER = { role: 'Engineer', hourlyRate: 100 };
const BROWSER_SETTINGS: Settings = {
  discountRateAnnual: 0.03, laborRates: [ANALYST], holidays: [],
  trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
};
const LOG = [{ t: 1, op: 'add', entity: 'project', count: 1 }];

function project(id: string, name: string, over: Partial<Project> = {}): Project {
  return {
    id, name, startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1',
    reforecasts: [{
      id: 'rf1', name: 'Baseline', createdAt: '2026-01-02T00:00:00Z', reforecastDate: '2026-01-02',
      startDate: '2026-01-01', endDate: '2026-06-30', assignments: [{ id: 'as1', poolMemberId: ANN.id }],
      allocations: [{ memberId: 'as1', month: '2026-01', allocation: 0.5 }], productivityWindows: [],
      actualCost: 0, baselineBudget: 50000,
    }],
    ...over,
  } as Project;
}
const UNREADABLE = { id: 'u1', name: 'Old', assignments: [], reforecasts: [] };

function seedBrowser(projects: unknown[]) {
  localStorage.setItem('msb:projects', JSON.stringify(projects));
  localStorage.setItem('msb:teamPool', JSON.stringify([ANN]));
  localStorage.setItem('msb:settings', JSON.stringify(BROWSER_SETTINGS));
  localStorage.setItem('msb:originRef', 'ws-1');
  localStorage.setItem('msb-workspace-id', 'ws-1');
  localStorage.setItem('msb:changeLog', JSON.stringify(LOG));
}
const BROWSER_KEYS = ['msb:projects', 'msb:teamPool', 'msb:settings', 'msb:originRef', 'msb-workspace-id', 'msb:changeLog'];
const browserSnapshot = () => Object.fromEntries(BROWSER_KEYS.map((k) => [k, localStorage.getItem(k)]));
const accountProjects = () => fire().list('myscrumbudget_projects');
const accountSettings = () => fire().get('myscrumbudget_settings/ada') as Record<string, unknown> | undefined;

/** The real repository, with every account step logged; `hold` keeps a create from settling until released. */
function wrapped(log: string[], over: Partial<Repository> = {}): Repository {
  const real = createFirestoreRepository('ada');
  return {
    ...real,
    getSettings: () => { log.push('read-settings'); return real.getSettings(); },
    existsOnServer: (id) => { log.push(`exists:${id}`); return real.existsOnServer(id); },
    mergeIntoAccount: (s, p) => { log.push('merge'); return real.mergeIntoAccount(s, p); },
    createMovedProject: (...a) => { log.push(`create:${a[0]}`); return real.createMovedProject(...a); },
    writeMovedPrefs: (...a) => { log.push(`prefs:${a[0]}`); return real.writeMovedPrefs(...a); },
    ...over,
  };
}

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

const item = (p: { id: string; name: string }): MoveItem => ({ kind: 'browser', browserId: p.id, name: p.name });
let ids: string[];
const newId = () => ids.shift()!;

beforeEach(() => {
  localStorage.clear();
  fire().reset();
  fire().state.uid = 'ada';
  fire().set('myscrumbudget_settings/ada', { discountRateAnnual: 0.05, laborRates: [ENGINEER], holidays: [], teamPool: [] });
  h.listeners.clear();
  Object.assign(h.session, { status: 'signedIn', user: { uid: 'ada' }, ending: null });
  resetMoveForTests();
  Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
  ids = ['acc-1', 'acc-2', 'acc-3'];
});
afterEach(() => { vi.useRealTimers(); });

describe('the move\'s run (§7.4)', () => {
  it('the move flushes first, sends only readable projects (B9), and records exactly what it sent (§7.1)', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1, UNREADABLE]);
    const log: string[] = [];
    const flush = vi.fn(async () => { log.push('flush'); });
    const result = await runMove([item(p1), item(UNREADABLE)], { uid: 'ada', repository: wrapped(log), flush, newId });
    expect(log[0], 'the first step is the flush').toBe('flush');
    expect(Object.keys(accountProjects()), 'only the readable project reached the account, under a new id').toEqual(['acc-1']);
    expect(result.failed).toEqual([{ key: 'u1', name: 'Old', reason: REASON_UNREADABLE }]);
    expect(result.moved).toEqual([{ key: 'p1', accountId: 'acc-1', name: 'Plan', fp: projectFingerprint(p1) }]);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toMatchObject({ accountId: 'acc-1', fp: projectFingerprint(p1), state: 'moved', name: 'Plan' });
    expect(readUploadRecord(localStorage, 'ada', 'u1'), 'an unreadable project gets no record').toBeNull();
  });

  it('the record is written `pending`, and read back, before the first account write', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    let atMerge: unknown = 'not reached';
    const real = createFirestoreRepository('ada');
    const repository = wrapped([], {
      mergeIntoAccount: (s, p) => { atMerge = readUploadRecord(localStorage, 'ada', 'p1'); return real.mergeIntoAccount(s, p); },
    });
    await runMove([item(p1)], { uid: 'ada', repository, flush: async () => {}, newId });
    expect(atMerge).toMatchObject({ accountId: 'acc-1', state: 'pending' });
  });

  it('storage refuses the record: nothing of that item reaches the account', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const refusing = new Proxy(localStorage, {
      get(target, prop) {
        if (prop === 'setItem') return (k: string, v: string) => { if (k.startsWith('msb:acct:upload:')) throw new Error('quota'); target.setItem(k, v); };
        const v = Reflect.get(target, prop);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    const log: string[] = [];
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped(log), storage: refusing, flush: async () => {}, newId });
    expect(result.failed).toEqual([{ key: 'p1', name: 'Plan', reason: REASON_FAILED }]);
    expect(log.filter((l) => l !== 'read-settings'), 'no merge, no create').toEqual([]);
    expect(accountProjects()).toEqual({});
  });

  it('the create writes exactly the §7.4 step 4 document', async () => {
    const p1 = project('p1', 'Plan', { color: 'teal', archived: true });
    seedBrowser([p1]);
    await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    const doc = accountProjects()['acc-1'];
    expect(Object.keys(doc).sort()).toEqual([
      '_changeLog', '_costSnapshot', '_originRef', '_teamSnapshot', 'activeReforecastId', 'createdAt', 'endDate',
      'members', 'name', 'owner', 'reforecasts', 'schemaVersion', 'startDate', 'updatedAt',
    ]);
    expect(doc).toMatchObject({
      name: 'Plan', owner: 'ada', members: { ada: 'owner' }, _costSnapshot: null, schemaVersion: 2,
      startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1', reforecasts: p1.reforecasts,
    });
    expect(doc._teamSnapshot, 'from the merged pool').toEqual({ [ANN.id]: { name: 'Ann', role: 'Analyst' } });
    expect('color' in doc || 'archived' in doc || 'order' in doc, 'colour, archive and order are prefs (v0.42.0)').toBe(false);
  });

  it('the created project carries this browser\'s origin and log (A.3)', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(accountProjects()['acc-1']).toMatchObject({ _originRef: 'ws-1', _changeLog: LOG });
  });

  it('a move leaves msb:changeLog and msb:originRef byte-equal; the move never changes storage under the open page', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const before = browserSnapshot();
    const keysBefore = Object.keys(localStorage).sort();
    await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(browserSnapshot(), 'projects, settings, pool, origin, log and workspace id are byte-equal').toEqual(before);
    // CHANGED at item 4 (RULING-R2-msb12, A.3): the run is recorded once in the sign-in's diagnostics, so that key is
    // added too. It was "the only key added is the record" until then.
    expect(Object.keys(localStorage).sort(), 'the keys added are the record and the sign-in\'s diagnostics').toEqual(
      [...keysBefore, 'msb:acct:upload:ada:p1', 'msb:acct:session:ada'].sort());
  });

  it('A.3: a move of at least one project records v0.49.3\'s upload entry, once, in the sign-in\'s diagnostics; never in this browser\'s', async () => {
    const [a, b] = [project('pa', 'A'), project('pb', 'B')];
    seedBrowser([a, b]);
    localStorage.setItem('msb:acct:session:ada', JSON.stringify([{ t: 1, op: 'add', entity: 'project', id: 'earlier' }]));
    const pair = () => [localStorage.getItem('msb:originRef'), localStorage.getItem('msb:changeLog')];
    const before = pair();
    const result = await runMove([item(a), item(b)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(result.moved.length, 'precondition: two projects moved').toBe(2);
    const log = JSON.parse(localStorage.getItem('msb:acct:session:ada')!) as Record<string, unknown>[];
    expect(log.length, 'one entry for the run, after the earlier one').toBe(2);
    const { t, ...entry } = log[1];
    expect(entry, 'v0.49.3\'s upload entry exactly: no count').toEqual({ op: 'import', entity: 'dataset', source: 'file' });
    expect(t).toBeTypeOf('number');
    expect(pair(), 'this browser\'s workspace reconciliation token and export pipeline diagnostics').toEqual(before);
  });

  it('A.3: a run that moves nothing records nothing (every item skipped, or the run failed)', async () => {
    const [m, f] = [project('pm', 'Moved'), project('pf', 'Fails')];
    seedBrowser([m, f]);
    writeUploadRecord(localStorage, 'ada', 'pm', { accountId: 'x1', at: 'x', fp: projectFingerprint(m), state: 'moved', name: 'Moved' });
    const skipped = await runMove([item(m)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(skipped.moved, 'precondition: nothing moved').toEqual([]);
    const refused = Object.assign(new Error('refused'), { code: 'permission-denied' });
    const failed = await runMove([item(f)], {
      uid: 'ada', repository: wrapped([], { mergeIntoAccount: async () => { throw refused; } }), flush: async () => {}, newId,
    });
    expect(failed.failed.length, 'precondition: the run failed').toBe(1);
    expect(localStorage.getItem('msb:acct:session:ada')).toBeNull();
  });

  it('the settings merge runs before the first create and again after the last, each after a flush', async () => {
    const [a, b] = [project('pa', 'A'), project('pb', 'B')];
    seedBrowser([a, b]);
    const log: string[] = [];
    await runMove([item(a), item(b)], { uid: 'ada', repository: wrapped(log), flush: async () => { log.push('flush'); }, newId });
    expect(log).toEqual(['flush', 'read-settings', 'merge', 'create:acc-1', 'prefs:acc-1', 'create:acc-2', 'prefs:acc-2', 'flush', 'merge', 'read-settings']);
  });

  it('the prefs entry is written per item, and the order gains the id only when it is absent', async () => {
    const p1 = project('p1', 'Plan', { color: 'teal' });
    const p2 = project('p2', 'Later');
    seedBrowser([p1, p2]);
    // p2 was moved before, by a page that died after its create: its record is `pending`, and its id is already ordered.
    fire().set('myscrumbudget_projects/acc-9', { name: 'Later', owner: 'ada', members: { ada: 'owner' }, reforecasts: [] });
    fire().set('myscrumbudget_settings/ada', {
      discountRateAnnual: 0.05, laborRates: [ENGINEER], holidays: [], teamPool: [],
      projectPrefsSeed: 1, projectPrefs: {}, projectOrder: ['acc-9', 'other'],
    });
    writeUploadRecord(localStorage, 'ada', 'p2', { accountId: 'acc-9', at: 'x', fp: projectFingerprint(p2), state: 'pending', name: 'Later' });
    const log: string[] = [];
    await runMove([item(p1), item(p2)], { uid: 'ada', repository: wrapped(log), flush: async () => {}, newId });
    const settings = accountSettings()!;
    const prefs = settings.projectPrefs as Record<string, Record<string, unknown>>;
    expect(prefs['acc-1']).toEqual({ color: 'teal' });
    expect(prefs['acc-9']?.color ?? null, 'p2 has no colour: nothing set').toBeNull();
    expect(settings.projectOrder, 'acc-9 keeps its place; acc-1 joins the end').toEqual(['acc-9', 'other', 'acc-1']);
    expect(log, 'the existing document is never created again').not.toContain('create:acc-9');
    expect(log).toContain('prefs:acc-9');
  });

  // DELETED-TESTS M3 #3 (v0.49.3's "makes a new id and looks nothing up", ×4): whatever already sits at the browser id in
  // the account, the move mints its own id, never reads the browser id, and leaves that document as it was.
  it.each([
    ['the person\'s own project', { name: 'Plan (account)', owner: 'ada', members: { ada: 'owner' }, reforecasts: [] }],
    ['someone else\'s project', { name: 'Theirs', owner: 'bea', members: { bea: 'owner' }, reforecasts: [] }],
    ['a document with no members map', { name: 'Odd', owner: 'ada', reforecasts: [] }],
    ['no document', null],
  ] as const)('a document at the browser id (%s) is never looked up or written; the project arrives under a minted id', async (_what, atBrowserId) => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    if (atBrowserId) fire().set('myscrumbudget_projects/p1', atBrowserId);
    const before = fire().get('myscrumbudget_projects/p1');
    fire().state.projectGets.length = 0;
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(result.moved.map((m) => m.accountId), 'precondition: it moved').toEqual(['acc-1']);
    expect(fire().get('myscrumbudget_projects/acc-1')?.name, 'under the minted id').toBe('Plan');
    expect(fire().state.projectGets, 'the browser id is never read').not.toContain('p1');
    expect(fire().get('myscrumbudget_projects/p1'), 'the document at the browser id is as it was').toEqual(before);
  });

  // DELETED-TESTS M3 #8 [P25]: an UNSEEDED account. The seed's view excludes the moved ids (`excludeFromSeed`), so each
  // joins the END in tick order. Unordered documents sort by `createdAt`: 'e1' is newer than the move (made in another
  // tab or on another device while the move ran), so without the exclusion the seed would place 'acc-1' BEFORE it, and
  // the append, finding 'acc-1' present, would leave it there. (First written with no `createdAt` on 'e1', which sorts
  // first either way: G1-F4 measured 0, and this fixture replaced it.)
  it('an unseeded account: the seed leaves the moved ids out and they join the end in tick order (P25)', async () => {
    const [p1, p2] = [project('p1', 'First'), project('p2', 'Second')];
    seedBrowser([p1, p2]);
    fire().set('myscrumbudget_projects/e1', { name: 'Existing', owner: 'ada', members: { ada: 'owner' }, reforecasts: [], createdAt: '9999-12-31T00:00:00.000Z' });
    expect(accountSettings()?.projectPrefsSeed, 'precondition: the account is unseeded').toBeUndefined();
    await runMove([item(p1), item(p2)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    const settings = accountSettings()!;
    expect(settings.projectPrefsSeed).toBe(1);
    expect(settings.projectOrder).toEqual(['e1', 'acc-1', 'acc-2']);
  });

  // DELETED-TESTS M3 #9 [P26]: a SEEDED account, two moved ids, appended in tick order (not by id or name).
  it('a seeded account: two moved projects join the end in the order they were ticked (P26)', async () => {
    const [p1, p2] = [project('p1', 'First'), project('p2', 'Second')];
    seedBrowser([p1, p2]);
    fire().set('myscrumbudget_settings/ada', {
      discountRateAnnual: 0.05, laborRates: [ENGINEER], holidays: [], teamPool: [],
      projectPrefsSeed: 1, projectPrefs: {}, projectOrder: ['x'],
    });
    await runMove([item(p2), item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    const order = accountSettings()!.projectOrder as string[];
    expect(order).toEqual(['x', 'acc-1', 'acc-2']);
    expect(order.slice(1).map((id) => fire().get(`myscrumbudget_projects/${id}`)?.name), 'the tick order').toEqual(['Second', 'First']);
  });

  it('a retried `pending` record whose project exists is completed, not created again (I7)', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    fire().set('myscrumbudget_projects/acc-7', { name: 'Plan', owner: 'ada', members: { ada: 'owner' }, createdAt: 'first' });
    writeUploadRecord(localStorage, 'ada', 'p1', { accountId: 'acc-7', at: 'x', fp: projectFingerprint(p1), state: 'pending', name: 'Plan' });
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(Object.keys(accountProjects())).toEqual(['acc-7']);
    expect(accountProjects()['acc-7'].createdAt, 'untouched').toBe('first');
    expect(result.moved.map((m) => m.accountId)).toEqual(['acc-7']);
  });

  it('a retried `pending` record the account cannot answer for stays `pending`: "couldn\'t reach your account"', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    writeUploadRecord(localStorage, 'ada', 'p1', { accountId: 'acc-7', at: 'x', fp: projectFingerprint(p1), state: 'pending', name: 'Plan' });
    const log: string[] = [];
    const result = await runMove([item(p1)], {
      uid: 'ada', repository: wrapped(log, { existsOnServer: async () => 'unknown' }), flush: async () => {}, newId,
    });
    expect(result.failed).toEqual([{ key: 'p1', name: 'Plan', reason: REASON_UNREACHABLE }]);
    expect(readUploadRecord(localStorage, 'ada', 'p1')?.state).toBe('pending');
    expect(log, 'nothing written').not.toContain('merge');
  });

  it('B5: a re-tick while this page\'s create is unsettled awaits it, and creates ONE project', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const real = createFirestoreRepository('ada');
    let creates = 0;
    const slow = wrapped([], { createMovedProject: async (...a) => { creates += 1; await gate; return real.createMovedProject(...a); } });
    const first = runMove([item(p1)], { uid: 'ada', repository: slow, flush: async () => {}, newId });
    await vi.advanceTimersByTimeAsync(30_001);
    const r1 = await first;
    expect(r1.failed, 'the create did not answer in 30 s').toEqual([{ key: 'p1', name: 'Plan', reason: REASON_UNREACHABLE }]);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toMatchObject({ accountId: 'acc-1', state: 'pending' });
    const second = runMove([item(p1)], { uid: 'ada', repository: slow, flush: async () => {}, newId });
    await vi.advanceTimersByTimeAsync(100);
    release(); // the first create lands while the re-run waits for it
    await vi.advanceTimersByTimeAsync(100);
    const r2 = await second;
    expect(Object.keys(accountProjects()), 'one project, under the recorded id').toEqual(['acc-1']);
    expect(creates, 'the re-run waited for the first create and sent none of its own').toBe(1);
    expect(r2.moved.map((m) => m.accountId)).toEqual(['acc-1']);
  });

  it('a failed move changes nothing in this browser; the account keeps what it had', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const before = browserSnapshot();
    const accountBefore = structuredClone(accountSettings());
    const refused = Object.assign(new Error('refused'), { code: 'permission-denied' });
    const result = await runMove([item(p1)], {
      uid: 'ada', repository: wrapped([], { mergeIntoAccount: async () => { throw refused; } }), flush: async () => {}, newId,
    });
    expect(result.failed).toEqual([{ key: 'p1', name: 'Plan', reason: REASON_FAILED }]);
    expect(result.moved).toEqual([]);
    expect(browserSnapshot()).toEqual(before);
    expect(accountSettings()).toEqual(accountBefore);
    expect(accountProjects()).toEqual({});
    expect(readUploadRecord(localStorage, 'ada', 'p1')?.state, 'stays pending, for the settle').toBe('pending');
  });

  it('a session that ends mid-run stops it; the record stays `pending` and nothing is removed (B23)', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const before = browserSnapshot();
    const run = runMove([item(p1)], {
      uid: 'ada', repository: wrapped([], { createMovedProject: () => new Promise(() => {}) }), flush: async () => {}, newId,
    });
    await vi.waitFor(() => expect(isMoveRunning()).toBe(true));
    await new Promise((r) => setTimeout(r, 0));
    Object.assign(h.session, { status: 'signedOut', user: null });
    for (const l of [...h.listeners]) l();
    await expect(run).rejects.toMatchObject({ name: 'SessionEndedError' });
    expect(isMoveRunning()).toBe(false);
    expect(readUploadRecord(localStorage, 'ada', 'p1')?.state).toBe('pending');
    expect(browserSnapshot()).toEqual(before);
  });

  it('§7.7: the meaning line counts a moved project the account prices differently; one list reload', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    fire().set('myscrumbudget_settings/ada', { discountRateAnnual: 0.05, laborRates: [{ role: 'Analyst', hourlyRate: 95 }], holidays: [], teamPool: [ANN] });
    const emitted: string[] = [];
    const off = cloudSyncBus.subscribe((e) => { emitted.push(e); });
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    off();
    expect(result.settingChanged).toBe(1);
    expect(emitted).toEqual(['projects']);
  });

  it('§7.7: none when the account takes this browser\'s rate (it had none for the role)', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(result.settingChanged).toBe(0);
    expect((accountSettings()!.laborRates as unknown[])).toEqual([ENGINEER, ANALYST]);
  });

  it('a project already moved, or kept unchanged, is skipped; a kept copy edited since moves again as a new item', async () => {
    const [m, k, e] = [project('pm', 'Moved'), project('pk', 'Kept'), project('pe', 'Edited')];
    seedBrowser([m, k, e]);
    writeUploadRecord(localStorage, 'ada', 'pm', { accountId: 'x1', at: 'x', fp: projectFingerprint(m), state: 'moved', name: 'Moved' });
    writeUploadRecord(localStorage, 'ada', 'pk', { accountId: 'x2', at: 'x', fp: projectFingerprint(k), state: 'kept', name: 'Kept' });
    writeUploadRecord(localStorage, 'ada', 'pe', { accountId: 'x3', at: 'x', fp: 'sent-before-the-edit', state: 'kept', name: 'Edited' });
    const result = await runMove([item(m), item(k), item(e)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(result.moved.map((x) => [x.key, x.accountId])).toEqual([['pe', 'acc-1']]);
    expect(Object.keys(accountProjects())).toEqual(['acc-1']);
  });

  it.each(['the run', 'Close', 'the settle\'s pass'])('%s waits for the account\'s lock while another tab holds it (T4, T5)', async (which) => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    if (which !== 'the run') {
      writeUploadRecord(localStorage, 'ada', 'p1', { accountId: 'acc-9', at: 'x', fp: projectFingerprint(p1), state: 'moved', name: 'Plan' });
      fire().set('myscrumbudget_projects/acc-9', { name: 'Plan', owner: 'ada', members: { ada: 'owner' } });
    }
    let releaseOther!: () => void;
    const other = navigator.locks.request(lockName('ada'), { mode: 'exclusive' }, () => new Promise<void>((r) => { releaseOther = r; }));
    const log: string[] = [];
    const repository = wrapped(log);
    const flushes: string[] = [];
    const step = which === 'the run'
      ? runMove([item(p1)], { uid: 'ada', repository, flush: async () => { flushes.push('flush'); }, newId })
      : which === 'Close'
        ? closeMove([{ key: 'p1', accountId: 'acc-9', name: 'Plan', fp: projectFingerprint(p1) }], { uid: 'ada', repository })
        : settleRecordPass({ uid: 'ada', repository });
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect([...flushes, ...log], 'nothing runs while the other tab holds the lock').toEqual([]);
    releaseOther();
    await other;
    await step;
    expect([...flushes, ...log].length, 'it ran once the lock was free').toBeGreaterThan(0);
  });

  it('isMoveRunning is true while the run holds the lock, and false after', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    let during = false;
    const real = createFirestoreRepository('ada');
    await runMove([item(p1)], {
      uid: 'ada', repository: wrapped([], { mergeIntoAccount: (s, p) => { during = isMoveRunning(); return real.mergeIntoAccount(s, p); } }),
      flush: async () => {}, newId,
    });
    expect(during).toBe(true);
    expect(isMoveRunning()).toBe(false);
  });
});

// The dialog's three M-R names (DELETED-TESTS: the Modal's "'Cancel' changes nothing", the Section's covering while the
// upload ran, and its Sign out disabled while an upload ran). The third is the Account dialog's, in AccountDialog.move.test.tsx.
// ── F2 (the blind PR reviews' L2): the move reads this browser's settings through the local repository ─────────────────
describe('F2: the move reads this browser\'s settings as the app does (the blind PR reviews\' L2)', () => {
  const BA = { id: 'pm-bea', name: 'Bea', role: 'BA' };
  /** A browser that never saved Settings: its projects and pool, and no `msb:settings` (the app prices it with the defaults). */
  function seedNoSettings(p: Project) {
    localStorage.setItem('msb:projects', JSON.stringify([p]));
    localStorage.setItem('msb:teamPool', JSON.stringify([BA]));
  }
  const withBea = (p: Project): Project => ({
    ...p,
    reforecasts: p.reforecasts.map((rf) => ({ ...rf, assignments: [{ id: 'as1', poolMemberId: BA.id }] })),
  });

  it.each([
    ['an account with people and no rate for the role', { laborRates: [ENGINEER], teamPool: [{ id: 'pm-zed', name: 'Zed', role: 'Engineer' }] },
      [ENGINEER, { role: 'BA', hourlyRate: 75 }]],
    ['an account with no settings saved', {}, DEFAULT_SETTINGS.laborRates],
  ] as const)('[FAILS-TODAY] no msb:settings, %s: the move succeeds, and the merge takes the default rate for the role (R3)', async (_label, doc, rates) => {
    const p1 = withBea(project('p1', 'Plan'));
    seedNoSettings(p1);
    fire().set('myscrumbudget_settings/ada', doc);
    expect(localStorage.getItem('msb:settings'), 'precondition: this browser never saved Settings').toBeNull();
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(result.failed).toEqual([]);
    expect(result.moved.map((m) => m.accountId)).toEqual(['acc-1']);
    expect(Object.keys(accountProjects())).toEqual(['acc-1']);
    expect(accountSettings()?.laborRates).toEqual(rates);
    expect(localStorage.getItem('msb:settings'), 'the move writes no settings into this browser').toBeNull();
  });

  it.each([
    ['not JSON', '{"laborRates": ['],
    ['the wrong shape', JSON.stringify({ laborRates: 'none' })],
  ])('[FAILS-TODAY] msb:settings unreadable (%s): the move fails with "couldn\'t be read in this browser", and writes nothing', async (_label, raw) => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    localStorage.setItem('msb:settings', raw);
    const before = browserSnapshot();
    const settingsBefore = accountSettings();
    const result = await runMove([item(p1)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(result.failed).toEqual([{ key: 'p1', name: 'Plan', reason: REASON_UNREADABLE }]);
    expect(result.moved).toEqual([]);
    expect(Object.keys(accountProjects()), 'no project reached the account').toEqual([]);
    expect(accountSettings(), 'the account\'s settings are untouched').toEqual(settingsBefore);
    expect(browserSnapshot(), 'this browser is untouched').toEqual(before);
  });
});


// ── F7 (the blind PR reviews' P-07; contract §7.1 P1) ──────────────────────────────────────────────────────────────
describe('F7: a re-ticked `pending` item keeps the fingerprint it was recorded with (contract §7.1 P1)', () => {
  /** A `pending` record from an interrupted move of `recorded`, and this browser's copy edited since to `now`. */
  function interrupted(recorded: Project, now: Project) {
    seedBrowser([now]);
    writeUploadRecord(localStorage, 'ada', 'p1', { accountId: 'acc-7', at: 'x', fp: projectFingerprint(recorded), state: 'pending', name: recorded.name });
  }

  it('[FAILS-TODAY] refused read (absent), copy edited since: nothing is created, the record is dropped, the item fails and stays', async () => {
    const recorded = project('p1', 'Plan');
    const edited = project('p1', 'Plan', { name: 'Plan (edited)' });
    interrupted(recorded, edited);
    const before = browserSnapshot();
    const result = await runMove([item(edited)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(Object.keys(accountProjects()), 'P1: no create from a copy that no longer matches').toEqual([]);
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'P1: the record is dropped').toBeNull();
    expect(result.moved).toEqual([]);
    expect(result.failed).toEqual([{ key: 'p1', name: 'Plan (edited)', reason: REASON_FAILED }]);
    expect(browserSnapshot(), 'the copy stays, a candidate').toEqual(before);
  });

  it('[REGRESSION] control: refused read, copy unchanged: created under the recorded id (I7)', async () => {
    const recorded = project('p1', 'Plan');
    interrupted(recorded, recorded);
    const result = await runMove([item(recorded)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(Object.keys(accountProjects())).toEqual(['acc-7']);
    expect(result.moved).toEqual([{ key: 'p1', accountId: 'acc-7', name: 'Plan', fp: projectFingerprint(recorded) }]);
  });

  it('[FAILS-TODAY] the account holds it, copy edited since: completed as recorded, and Close leaves the newer copy in place', async () => {
    const recorded = project('p1', 'Plan');
    const edited = project('p1', 'Plan', { name: 'Plan (edited)' });
    interrupted(recorded, edited);
    fire().set('myscrumbudget_projects/acc-7', { name: 'Plan', owner: 'ada', members: { ada: 'owner' }, createdAt: 'first' });
    const result = await runMove([item(edited)], { uid: 'ada', repository: wrapped([]), flush: async () => {}, newId });
    expect(Object.keys(accountProjects())).toEqual(['acc-7']);
    expect(accountProjects()['acc-7'].createdAt, 'not created again (I7)').toBe('first');
    expect(result.moved.map((m) => m.fp), 'the record keeps its own fingerprint').toEqual([projectFingerprint(recorded)]);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toMatchObject({ accountId: 'acc-7', state: 'moved', fp: projectFingerprint(recorded) });
    const before = browserSnapshot();
    await closeMove(result.moved, { uid: 'ada', repository: wrapped([]) });
    expect(browserSnapshot()['msb:projects'], 'the edited copy stays').toEqual(before['msb:projects']);
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'the record is dropped: the copy is a candidate again').toBeNull();
  });
});

describe('the move\'s dialog (§7.3, §7.4)', () => {
  const allKeys = () => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]));

  it('a move closed before any tick changes nothing in this browser or the account', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const before = allKeys();
    const accountBefore = JSON.stringify([accountProjects(), accountSettings()]);
    let closed = 0;
    render(createElement(MoveDialog, { uid: 'ada', email: 'ada@example.com', repository: wrapped([]), reason: 'review', onClose: () => { closed += 1; } }));
    await screen.findByText('Plan');
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(closed).toBe(1);
    expect(allKeys(), 'every browser key byte-equal, records included').toEqual(before);
    expect(JSON.stringify([accountProjects(), accountSettings()]), 'the account untouched').toBe(accountBefore);
  });

  it('Close is disabled while the move runs', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const real = createFirestoreRepository('ada');
    const slow = wrapped([], { createMovedProject: async (...a) => { await gate; return real.createMovedProject(...a); } });
    let closed = 0;
    const { container } = render(createElement(MoveDialog, { uid: 'ada', email: 'ada@example.com', repository: slow, reason: 'review', onClose: () => { closed += 1; } }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Plan/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move 1 project' }));
    await screen.findByRole('button', { name: 'Moving…' });
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Not now' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Plan/ })).toBeDisabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(container.firstChild as Element);
    expect(closed, 'neither Escape nor the backdrop closes it').toBe(0);
    release();
    await screen.findByText('Moved 1 project into ada@example.com.');
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled();
  });

  it('Sign out is refused while the move runs, and usable when it ends', async () => {
    const p1 = project('p1', 'Plan');
    seedBrowser([p1]);
    const signOuts: string[] = [];
    h.signOut = async () => { signOuts.push('signOut'); };
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const real = createFirestoreRepository('ada');
    const run = runMove([item(p1)], {
      uid: 'ada', flush: async () => {}, newId,
      repository: wrapped([], { createMovedProject: async (...a) => { await gate; return real.createMovedProject(...a); } }),
    });
    await vi.waitFor(() => expect(isMoveRunning()).toBe(true));
    render(createElement(AccountDialog, { onClose: () => {} }));
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    expect(signOut, 'refused while the move runs').toBeDisabled();
    fireEvent.click(signOut);
    expect(signOuts).toEqual([]);
    release();
    await run;
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await vi.waitFor(() => expect(signOuts).toEqual(['signOut']));
  });
});
