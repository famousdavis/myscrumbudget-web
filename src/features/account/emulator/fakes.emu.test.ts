// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * E7 (the SPEC's §16 "Fakes"; FAKES.md): each claim the build's fakes make, asked of the fake AND of the real SDK
 * (firebase 12.12.1) on the emulator with the deployed rules. A fake that answers differently from the SDK makes the
 * tests that rely on it prove something else; where they differ, the difference is asserted here, so it cannot change
 * unnoticed, and FAKES.md says which tests it bounds.
 *
 * Needs the Firestore emulator on 10160 AND the Auth emulator on 10165 (README; 10164 is move.emu's write-hold proxy).
 */
import { describe, it, expect } from 'vitest';
import {
  collection, disableNetwork, doc, enableNetwork, getDoc, getDocFromServer, getDocs, query, runTransaction, setDoc,
  terminate, where,
} from 'firebase/firestore';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, onAuthStateChanged, signInAnonymously, signOut } from 'firebase/auth';
import { createFakeFirestore } from '@/test/fakeFirestore';
import { adminGetProject, client, EMU_PROJECT, fixture, sleep } from './emu';

const PROJECTS = 'myscrumbudget_projects';
const SETTINGS = 'myscrumbudget_settings';
const AUTH_PORT = Number(process.env.MSB_EMU_AUTH_PORT ?? 10165);
const tag = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const codeOf = (p: Promise<unknown>) => p.then(() => 'resolved', (e: { code?: string }) => e?.code ?? 'rejected');
/** 'pending' when `p` has not settled within `ms`. */
const within = (p: Promise<unknown>, ms: number) => Promise.race([p.then(() => 'settled', () => 'settled'), sleep(ms).then(() => 'pending')]);
const projectDoc = (uid: string, name = 'Fake check') => {
  const { id: _id, ...rest } = fixture('x', name);
  void _id;
  return { ...rest, owner: uid, members: { [uid]: 'owner' }, schemaVersion: 2 };
};

describe('E7: what the fakes claim, asked of the fake and of firebase 12.12.1 on the emulator', () => {
  it('1. a get of a missing project is refused (permission-denied)', async () => {
    const fake = createFakeFirestore();
    fake.state.uid = 'ada';
    expect(await codeOf(fake.sdk.getDoc(fake.sdk.doc(null, PROJECTS, 'missing'))), 'the fake').toBe('permission-denied');
    const db = client(`ada-${tag()}`);
    expect(await codeOf(getDoc(doc(db, PROJECTS, `missing-${tag()}`))), 'the SDK').toBe('permission-denied');
    await terminate(db);
  });

  it('2. a transaction whose document another client changed after its read runs again, and loses neither write', async () => {
    const fake = createFakeFirestore();
    fake.set(`${SETTINGS}/ada`, { a: 1 });
    let fakeAttempts = 0;
    type FakeTx = { get: (r: unknown) => Promise<unknown>; set: (r: unknown, d: unknown, o: unknown) => void };
    await fake.sdk.runTransaction(null, async (t: unknown) => {
      const tx = t as FakeTx;
      fakeAttempts += 1;
      const ref = fake.sdk.doc(null, SETTINGS, 'ada');
      await tx.get(ref);
      if (fakeAttempts === 1) fake.state.beforeCommit = () => fake.set(`${SETTINGS}/ada`, { a: 1, other: 'kept' });
      tx.set(ref, { mine: 'written' }, { mergeFields: ['mine'] });
    });
    expect(fakeAttempts, 'the fake runs it again').toBe(2);
    expect(fake.get(`${SETTINGS}/ada`)).toMatchObject({ other: 'kept', mine: 'written' });

    const uid = `ada-${tag()}`;
    const [a, b] = [client(uid), client(uid)];
    const ref = doc(a, SETTINGS, uid);
    await setDoc(ref, { a: 1 });
    let attempts = 0;
    let other: Promise<void> | null = null;
    await runTransaction(a, async (tx) => {
      attempts += 1;
      await tx.get(ref);
      if (attempts === 1) { other = setDoc(doc(b, SETTINGS, uid), { other: 'kept' }, { mergeFields: ['other'] }); await sleep(300); }
      tx.set(ref, { mine: 'written' }, { mergeFields: ['mine'] });
    });
    await other;
    const data = (await getDocFromServer(ref)).data();
    expect(data, 'the SDK: both writes are there').toMatchObject({ other: 'kept', mine: 'written' });
    expect(attempts, 'the SDK runs it again (measured 2026-12-18: 2)').toBe(2);
    await Promise.all([terminate(a), terminate(b)]);
  });

  it('3. a project write can be held: offline, the SDK keeps it unanswered and sends it on reconnect; the fake holds it for ever', async () => {
    const fake = createFakeFirestore();
    fake.state.uid = 'ada';
    fake.state.holdProjectWrites = 0;
    expect(await within(fake.sdk.setDoc(fake.sdk.doc(null, PROJECTS, 'p'), projectDoc('ada')), 300), 'the fake').toBe('pending');

    const uid = `ada-${tag()}`;
    const db = client(uid);
    await getDocFromServer(doc(db, SETTINGS, uid)).catch(() => undefined); // the stream is open
    await disableNetwork(db);
    const id = `held-${tag()}`;
    const write = setDoc(doc(db, PROJECTS, id), projectDoc(uid));
    expect(await within(write, 1000), 'the SDK, offline').toBe('pending');
    expect(await adminGetProject(id), 'nothing reached the server').toBeNull();
    await enableNetwork(db);
    await write;
    expect(await adminGetProject(id), 'sent on reconnect').not.toBeNull();
    await terminate(db);
  });

  it('4. terminate(): a server read in flight is rejected; a write handed over on an open stream still lands', async () => {
    const uid = `ada-${tag()}`;
    const db = client(uid);
    await setDoc(doc(db, SETTINGS, uid), { opened: true }); // the write stream is open
    const read = codeOf(getDocFromServer(doc(db, SETTINGS, uid)));
    const id = `late-${tag()}`;
    void setDoc(doc(db, PROJECTS, id), projectDoc(uid)).catch(() => undefined);
    await terminate(db);
    expect(await read, 'the read in flight is rejected').toBe('aborted');
    let landed = false;
    for (let i = 0; i < 30 && !landed; i++) { landed = (await adminGetProject(id)) !== null; if (!landed) await sleep(100); }
    expect(landed, 'the write handed over before terminate() lands (B15)').toBe(true);
  });

  it('5. offline: a server read fails `unavailable`; the SDK answers getDocs from its cache, the fake (no cache) fails it too', async () => {
    const fake = createFakeFirestore();
    fake.state.uid = 'ada';
    fake.set(`${PROJECTS}/p1`, projectDoc('ada'));
    fake.state.readTrip = async () => { throw Object.assign(new Error('offline'), { code: 'unavailable' }); };
    expect(await codeOf(fake.sdk.getDocFromServer(fake.sdk.doc(null, PROJECTS, 'p1'))), 'the fake: server read').toBe('unavailable');
    expect(await codeOf(fake.sdk.getDocs({ col: PROJECTS })), 'the fake: getDocs (no cache)').toBe('unavailable');

    const uid = `ada-${tag()}`;
    const db = client(uid);
    await setDoc(doc(db, PROJECTS, `c-${tag()}`), projectDoc(uid));
    const q = query(collection(db, PROJECTS), where(`members.${uid}`, 'in', ['owner', 'editor', 'viewer']));
    expect((await getDocs(q)).size, 'precondition: one row, read online').toBe(1);
    await disableNetwork(db);
    expect(await codeOf(getDocFromServer(doc(db, SETTINGS, uid))), 'the SDK: server read').toBe('unavailable');
    const cached = await getDocs(q);
    expect([cached.size, cached.metadata.fromCache], 'the SDK: getDocs answers from the cache').toEqual([1, true]);
    await enableNetwork(db);
    await terminate(db);
  });

  it('6 and 7. auth: the listener hears the person before sign-in resolves, and null before signOut resolves', async () => {
    // ⚠️ signInWithPopup cannot run outside a browser. signInAnonymously goes through the same `_updateCurrentUser`
    // (notify, then resolve) in @firebase/auth 12.12.1, so it stands for the popup here; FAKES.md records the limit.
    const app = initializeApp({ projectId: EMU_PROJECT, apiKey: 'demo' }, `auth-${tag()}`);
    const auth = getAuth(app);
    connectAuthEmulator(auth, `http://127.0.0.1:${AUTH_PORT}`, { disableWarnings: true });
    const heard: string[] = [];
    // A listener hears the current state once when it subscribes: that report is not a change, so it is skipped.
    await new Promise<void>((r) => {
      let first = true;
      onAuthStateChanged(auth, (u) => {
        if (first) { first = false; r(); return; }
        heard.push(u ? 'person' : 'null');
      });
    });
    const signedIn = signInAnonymously(auth).then(() => { heard.push('sign-in resolved'); });
    await signedIn;
    const signedOut = signOut(auth).then(() => { heard.push('signOut resolved'); });
    await signedOut;
    expect(heard).toEqual(['person', 'sign-in resolved', 'null', 'signOut resolved']);

    // The fakes in the page tests: signOut notifies before it resolves (keepWork's, copied by the ending tests).
    const fakeHeard: string[] = [];
    const listener = (u: unknown) => { fakeHeard.push(u ? 'person' : 'null'); };
    const fakeSignOut = async () => { listener(null); };
    await fakeSignOut().then(() => { fakeHeard.push('signOut resolved'); });
    expect(fakeHeard).toEqual(['null', 'signOut resolved']);
  });
});
