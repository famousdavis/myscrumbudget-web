// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's server probe on the emulator, with the real SDK and the deployed rules (Orch's N2; the SPEC's §7.4 step 2,
 * B5; ACCOUNT-CONTRACT §7.1, T4). `existsOnServer` maps `permission-denied` to "absent": the rules refuse a `get` of a
 * missing project exactly as they refuse another account's, and only an id THIS account minted can be read that way.
 * That mapping decides whether the move creates a project, so it is held here against the rules, not only the fake.
 *
 * - A minted id never created reads "absent" (the rules refuse the `get`), and a run with a `pending` record for it
 *   creates it once.
 * - A re-run after `moved` creates nothing; a `pending` record whose project already landed is completed, not created
 *   again (I7).
 * - **B5:** while this client's own create is still queued (its write stream held by a proxy, so the SDK has not had
 *   its acknowledgement), `getDocFromServer` answers `permission-denied`. The run waits for that create, reads again,
 *   finds "exists", and sends no create of its own. One project.
 *
 * The first run in the B5 case is stopped the way it is stopped in production: its create does not answer within the
 * move's 30 s wait (real time). The control runs first: an unauthenticated REST write is refused (403) and the
 * emulator's owner write answers 200. Runner rule (E7): read the exit code.
 */
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { doc, getDocFromServer } from 'firebase/firestore';

const H = vi.hoisted(() => ({
  current: null as unknown,
  listeners: new Set<() => void>(),
  session: { status: 'signedIn', user: { uid: '' } as { uid: string } | null, ending: null as string | null },
}));
vi.mock('@/lib/firebase/config', () => ({ get db() { return H.current; }, auth: null, functions: null, app: null, isFirebaseAvailable: true }));
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  getSessionStore: () => ({
    getState: () => H.session,
    subscribe: (l: () => void) => { H.listeners.add(l); return () => { H.listeners.delete(l); }; },
  }),
  isCurrentSessionUid: (uid: string) => H.session.status === 'signedIn' && H.session.user?.uid === uid,
}));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import type { Repository } from '@/lib/storage/repository';
import { REASON_UNREACHABLE } from '@/lib/spert-account';
import { resetMoveForTests, runMove, type MoveItem } from '@/features/account/lib/move';
import { readUploadRecord, writeUploadRecord } from '@/features/account/lib/holds';
import { projectFingerprint } from '@/features/account/lib/fingerprint';
import {
  EMU_PROJECT, PORT, adminGetProject, adminProjectsOwnedBy, client, clientVia, fixture, writeHoldProxy, type WriteHold,
} from './emu';

const PROXY_PORT = 10164;
const tag = `${Date.now()}`;

async function restWrite(path: string, auth: string | null): Promise<number> {
  const res = await fetch(
    `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/${path}?updateMask.fieldPaths=x`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) },
      body: JSON.stringify({ fields: { x: { integerValue: '1' } } }),
    },
  );
  return res.status;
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

interface Logged { repository: Repository; log: string[]; answers: string[]; onAnswer?: (a: string) => void }
/** The real repository for `uid` on the current client, with the steps the run takes logged. */
function logged(uid: string): Logged {
  const real = createFirestoreRepository(uid);
  const l: Logged = { log: [], answers: [], repository: real };
  l.repository = {
    ...real,
    existsOnServer: async (id) => {
      const a = await real.existsOnServer(id);
      l.log.push(`exists:${id}=${a}`);
      l.answers.push(a);
      l.onAnswer?.(a);
      return a;
    },
    createMovedProject: (...a) => { l.log.push(`create:${a[0]}`); return real.createMovedProject(...a); },
    writeMovedPrefs: (...a) => { l.log.push(`prefs:${a[0]}`); return real.writeMovedPrefs(...a); },
  };
  return l;
}

function signIn(uid: string, db: unknown) {
  H.current = db;
  Object.assign(H.session, { status: 'signedIn', user: { uid }, ending: null });
}

const item = (id: string, name: string): MoveItem => ({ kind: 'browser', browserId: id, name });
const seed = (projects: unknown[]) => {
  localStorage.setItem('msb:projects', JSON.stringify(projects));
  localStorage.setItem('msb:teamPool', '[]');
  localStorage.setItem('msb:settings', JSON.stringify({
    discountRateAnnual: 0.03, laborRates: [], holidays: [],
    trafficLightThresholds: { amberPercent: 5, redPercent: 15, violetPercent: 20 },
  }));
};

let proxy: WriteHold;
beforeAll(async () => {
  expect(await restWrite(`ctl/m5e-${tag}`, null), 'control: an unauthenticated write is refused by the rules').toBe(403);
  expect(await restWrite(`ctl/m5e-${tag}`, 'Bearer owner'), 'control: the emulator answers an owner write').toBe(200);
  proxy = await writeHoldProxy(PROXY_PORT);
});
afterAll(async () => { await proxy?.close(); });
beforeEach(() => {
  localStorage.clear();
  H.listeners.clear();
  resetMoveForTests();
  Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
});

describe('the move\'s server probe on the emulator (N2: §7.4 step 2, B5, I7)', () => {
  it('a minted id never created reads "absent" (the rules refuse the get); a pending record for it is created once', async () => {
    const uid = `m5e-a-${tag}`;
    const db = client(uid);
    signIn(uid, db);
    // The mapping's premise, asked of the SDK and the rules directly: a missing project is refused, not "not found".
    const minted = `acc-${tag}-never`;
    await expect(getDocFromServer(doc(db, 'myscrumbudget_projects', minted)), 'the rules refuse a get of a missing project')
      .rejects.toMatchObject({ code: 'permission-denied' });
    expect(await createFirestoreRepository(uid).existsOnServer(minted)).toBe('absent');

    // A page that died after writing its record and before its create was sent.
    const p = fixture('p1', 'Lantern Example');
    seed([p]);
    const accountId = `acc-${tag}-a1`;
    writeUploadRecord(localStorage, uid, 'p1', {
      accountId, at: '2026-12-18T00:00:00.000Z', fp: projectFingerprint(p), state: 'pending', name: p.name,
    });
    const l = logged(uid);
    const result = await runMove([item('p1', p.name)], { uid, repository: l.repository, flush: async () => {} });
    expect(l.log, 'the server said absent, and the run created it once, under the recorded id')
      .toEqual([`exists:${accountId}=absent`, `create:${accountId}`, `prefs:${accountId}`]);
    expect(result.moved.map((m) => m.accountId)).toEqual([accountId]);
    expect(await adminProjectsOwnedBy(uid), 'one project in the account').toEqual([accountId]);
    expect(readUploadRecord(localStorage, uid, 'p1')?.state).toBe('moved');
  });

  it('a re-run after `moved` creates nothing; a pending record whose project landed is completed, not created again', async () => {
    const uid = `m5e-b-${tag}`;
    const db = client(uid);
    signIn(uid, db);
    const p = fixture('p1', 'Lantern Example');
    seed([p]);
    const first = logged(uid);
    const r1 = await runMove([item('p1', p.name)], { uid, repository: first.repository, flush: async () => {}, newId: () => `acc-${tag}-b1` });
    expect(r1.moved.map((m) => m.accountId), 'precondition: the first run moved it').toEqual([`acc-${tag}-b1`]);
    const stored = JSON.stringify(await adminGetProject(`acc-${tag}-b1`));

    const again = logged(uid);
    const r2 = await runMove([item('p1', p.name)], { uid, repository: again.repository, flush: async () => {} });
    expect(again.log, 'a `moved` record: no read, no create, no prefs').toEqual([]);
    expect(r2).toEqual({ moved: [], failed: [], settingChanged: 0 });
    expect(JSON.stringify(await adminGetProject(`acc-${tag}-b1`)), 'the account document is untouched').toBe(stored);

    // The same project landed, but the page died before it recorded `moved`.
    writeUploadRecord(localStorage, uid, 'p1', {
      accountId: `acc-${tag}-b1`, at: '2026-12-18T00:00:00.000Z', fp: projectFingerprint(p), state: 'pending', name: p.name,
    });
    const third = logged(uid);
    const r3 = await runMove([item('p1', p.name)], { uid, repository: third.repository, flush: async () => {} });
    expect(third.log, 'exists → never created again; its prefs entry is written').toEqual([
      `exists:acc-${tag}-b1=exists`, `prefs:acc-${tag}-b1`,
    ]);
    expect(r3.moved.map((m) => m.accountId)).toEqual([`acc-${tag}-b1`]);
    expect(await adminProjectsOwnedBy(uid), 'still one project').toEqual([`acc-${tag}-b1`]);
  });

  it('B5: a re-tick while this client\'s create is still queued reads permission-denied, waits for that create, and creates ONE project', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const uid = `m5e-c-${tag}`;
    const db = clientVia(uid, proxy.port);
    signIn(uid, db);
    const p = fixture('p1', 'Lantern Example');
    seed([p]);
    const accountId = `acc-${tag}-c1`;

    proxy.hold();
    const first = logged(uid);
    const r1 = await runMove([item('p1', p.name)], { uid, repository: first.repository, flush: async () => {}, newId: () => accountId });
    expect(r1.failed, 'precondition: the held create did not answer within the move\'s 30 s')
      .toEqual([{ key: 'p1', name: p.name, reason: REASON_UNREACHABLE }]);
    expect(first.log).toEqual([`create:${accountId}`]);
    expect(proxy.heldChunks(), 'precondition: the create is held at the proxy, unsent').toBeGreaterThan(0);
    expect(await adminProjectsOwnedBy(uid), 'precondition: the server has no project yet').toEqual([]);
    expect(readUploadRecord(localStorage, uid, 'p1')).toMatchObject({ accountId, state: 'pending' });

    // The re-tick, with the first create still queued: release it only once the server has answered the run's read.
    const second = logged(uid);
    second.onAnswer = () => { setTimeout(() => proxy.release(), 300); };
    const r2 = await runMove([item('p1', p.name)], { uid, repository: second.repository, flush: async () => {} });
    expect(second.answers[0], 'with this client\'s create queued, the server read is refused: "absent"').toBe('absent');
    expect(second.log.filter((e) => e.startsWith('create:')), 'the re-run waited for the first create and sent none of its own')
      .toEqual([]);
    expect(second.answers.at(-1), 'after the wait, the read finds it').toBe('exists');
    expect(r2.moved.map((m) => m.accountId)).toEqual([accountId]);
    expect(await adminProjectsOwnedBy(uid), 'one project in the account').toEqual([accountId]);
  });
});
