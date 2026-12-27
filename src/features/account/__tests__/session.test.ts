// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The session store and the serial auth chain (the SPEC's §4.2–§4.5; T8; B8 for the change of person's keys).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createSessionStore, RESTORE_BOUND_MS, type SessionDeps, type SessionUser } from '../lib/session';
import { resetFirstReportForTests } from '../lib/firstReport';

const V = '12-31-2026';
const ADA: SessionUser = { uid: 'ada', displayName: 'Ada Example', email: 'ada@example.com' };
const BOB: SessionUser = { uid: 'bob', displayName: 'Bob Example', email: 'bob@example.com' };

function deps(over: Partial<SessionDeps> = {}): SessionDeps {
  return {
    storage: localStorage,
    firebaseConfigured: true,
    tosVersion: V,
    readAcceptance: vi.fn().mockResolvedValue(V),
    beforeInPlaceSettle: vi.fn().mockResolvedValue(undefined),
    afterSettle: vi.fn(),
    termsEnding: vi.fn().mockResolvedValue(undefined),
    elsewhereEnding: vi.fn().mockResolvedValue(undefined),
    changeOfPerson: vi.fn().mockResolvedValue(undefined),
    authStateReady: vi.fn().mockResolvedValue(undefined),
    currentUser: vi.fn().mockReturnValue(null),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  localStorage.clear();
  resetFirstReportForTests();
});
afterEach(() => { vi.useRealTimers(); });

describe('§4.2 the first status', () => {
  it('the restore wait is bounded at 8 s, read as a literal (the blind PR reviews\' P-05, M30)', () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem('msb:acct:hint', '1');
      const store = createSessionStore(deps());
      expect(store.getState().status, 'precondition: restoring').toBe('restoring');
      vi.advanceTimersByTime(7999);
      expect(store.getState().restoreTimedOut, 'not at 7.999 s').toBe(false);
      vi.advanceTimersByTime(1);
      expect(store.getState().restoreTimedOut, 'at 8 s').toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('restoring with a hint and Firebase configured', () => {
    localStorage.setItem('msb:acct:hint', '1');
    expect(createSessionStore(deps()).getState().status).toBe('restoring');
  });
  it('signed out with no hint, or with no Firebase', () => {
    expect(createSessionStore(deps()).getState().status).toBe('signedOut');
    localStorage.setItem('msb:acct:hint', '1');
    expect(createSessionStore(deps({ firebaseConfigured: false })).getState().status).toBe('signedOut');
  });
  it('the 8 s bound: past it, the restore says so; Try again re-arms it', () => {
    vi.useFakeTimers();
    localStorage.setItem('msb:acct:hint', '1');
    const store = createSessionStore(deps());
    vi.advanceTimersByTime(RESTORE_BOUND_MS - 1);
    expect(store.getState().restoreTimedOut).toBe(false);
    vi.advanceTimersByTime(1);
    expect(store.getState().restoreTimedOut).toBe(true);
    store.tryAgain();
    expect(store.getState().restoreTimedOut).toBe(false);
    vi.advanceTimersByTime(RESTORE_BOUND_MS);
    expect(store.getState().restoreTimedOut).toBe(true);
  });
});

describe('§4.3 null reports', () => {
  it('nobody settled: removes the hint, the acceptance, tosPending and session logs, and nothing else (I8)', async () => {
    for (const [k, v] of [
      ['msb:acct:hint', '1'], ['spert_tos_accepted_version', V], ['msb:acct:tosPending', '{}'],
      ['msb:acct:session:ada', '[]'], ['msb:projects', '[1]'], ['msb:settings', '{}'], ['msb:teamPool', '[]'],
      ['msb:acct:attribution', '{"name":"A","id":"1"}'], ['msb:changeLog', '[]'], ['msb:originRef', 'w'],
    ]) localStorage.setItem(k, v);
    const store = createSessionStore(deps());
    await store.report(null);
    expect(store.getState().status).toBe('signedOut');
    for (const k of ['msb:acct:hint', 'spert_tos_accepted_version', 'msb:acct:tosPending', 'msb:acct:session:ada']) {
      expect(localStorage.getItem(k), k).toBeNull();
    }
    for (const k of ['msb:projects', 'msb:settings', 'msb:teamPool', 'msb:acct:attribution', 'msb:changeLog', 'msb:originRef']) {
      expect(localStorage.getItem(k), k).not.toBeNull();
    }
  });
  it('a settled person with no reason recorded: elsewhere (§8.3)', async () => {
    const d = deps();
    localStorage.setItem('spert_tos_accepted_version', V);
    const store = createSessionStore(d);
    await store.report(ADA, { interactive: true });
    await store.report(null);
    expect(d.elsewhereEnding).toHaveBeenCalledWith(ADA);
  });
  it("this page's own ending: the null is ignored", async () => {
    const d = deps();
    localStorage.setItem('spert_tos_accepted_version', V);
    const store = createSessionStore(d);
    await store.report(ADA, { interactive: true });
    store.beginEnding('choice');
    await store.report(null);
    expect(d.elsewhereEnding).not.toHaveBeenCalled();
    store.completeEnding();
    expect(store.getState()).toMatchObject({ status: 'signedOut', user: null, ending: null });
  });
});

describe('§4.5 the Terms check', () => {
  it('passes unread on a current stored acceptance, and settles', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    const d = deps();
    const store = createSessionStore(d);
    const g0 = store.getState().generation;
    await store.report(ADA, { interactive: true });
    expect(d.readAcceptance).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ status: 'signedIn', user: ADA });
    expect(store.getState().generation, 'a sign-in advances the generation').toBeGreaterThan(g0);
    expect(localStorage.getItem('msb:acct:hint')).toBe('1');
    expect(d.afterSettle).toHaveBeenCalledWith(ADA, { interactive: true });
  });
  it('passes unread on a current tosPending for this uid', async () => {
    localStorage.setItem('msb:acct:tosPending', JSON.stringify({ uid: 'ada', version: V }));
    const d = deps();
    await createSessionStore(d).report(ADA);
    expect(d.readAcceptance).not.toHaveBeenCalled();
  });
  it('a tosPending of an older edition does not pass: the record is read, and an outdated one is the Terms ending', async () => {
    localStorage.setItem('msb:acct:tosPending', JSON.stringify({ uid: 'ada', version: '10-26-2026' }));
    const d = deps({ readAcceptance: vi.fn().mockResolvedValue('10-26-2026') });
    const store = createSessionStore(d);
    await store.report(ADA);
    expect(d.readAcceptance).toHaveBeenCalledWith('ada');
    expect(d.termsEnding).toHaveBeenCalledWith(ADA);
    expect(d.afterSettle).not.toHaveBeenCalled();
  });
  it('a current record: stores the acceptance and settles', async () => {
    const store = createSessionStore(deps());
    await store.report(ADA);
    expect(localStorage.getItem('spert_tos_accepted_version')).toBe(V);
    expect(store.getState().status).toBe('signedIn');
  });
  it('a stale or missing record: the Terms ending, nobody settles', async () => {
    for (const recorded of ['old', null]) {
      const d = deps({ readAcceptance: vi.fn().mockResolvedValue(recorded) });
      const store = createSessionStore(d);
      await store.report(ADA);
      expect(d.termsEnding).toHaveBeenCalledWith(ADA);
      expect(store.getState().status).not.toBe('signedIn');
    }
  });
  it('a failed read lets the person through (O8)', async () => {
    const store = createSessionStore(deps({ readAcceptance: vi.fn().mockRejectedValue(new Error('offline')) }));
    await store.report(ADA);
    expect(store.getState().status).toBe('signedIn');
  });
});

describe('the serial chain (C1, T8)', () => {
  it('T8: an ended restore never settles (Continue while the record is read)', async () => {
    localStorage.setItem('msb:acct:hint', '1');
    const read = deferred<string | null>();
    const d = deps({ readAcceptance: vi.fn().mockReturnValue(read.promise) });
    const store = createSessionStore(d);
    const reported = store.report(ADA);
    await Promise.resolve();
    await store.continueWithoutSigningIn();
    read.resolve(V);
    await reported;
    expect(store.getState().status, 'the restore ended; Ada must not settle').toBe('signedOut');
    expect(d.afterSettle).not.toHaveBeenCalled();
  });
  it('T8: an ended restore runs no Terms ending either (a stale record read after Continue)', async () => {
    localStorage.setItem('msb:acct:hint', '1');
    const read = deferred<string | null>();
    const d = deps({ readAcceptance: vi.fn().mockReturnValue(read.promise) });
    const store = createSessionStore(d);
    const reported = store.report(ADA);
    await Promise.resolve();
    await store.continueWithoutSigningIn();
    read.resolve('old');
    await reported;
    expect(d.termsEnding, 'the abandoned report must not end anything').not.toHaveBeenCalled();
  });
  it('T8 with no in-place step to hide behind: the check after the read is what stops the settle', async () => {
    localStorage.setItem('msb:acct:hint', '1');
    const read = deferred<string | null>();
    const d = deps({ readAcceptance: vi.fn().mockReturnValue(read.promise), beforeInPlaceSettle: undefined });
    const store = createSessionStore(d);
    const reported = store.report(ADA);
    await Promise.resolve();
    await store.continueWithoutSigningIn();
    read.resolve(V);
    await reported;
    expect(store.getState().status).toBe('signedOut');
  });
  it('[FAILS-TODAY] T8, a report AFTER Continue: the ended restore never settles, and the SDK sign-out runs (the blind PR reviews\' P-01, M29; contract §9.1 C1)', async () => {
    localStorage.setItem('msb:acct:hint', '1');
    const ready = deferred<void>();
    let current: SessionUser | null = null;
    const statuses: string[] = [];
    // The SDK's order: the person is reported, authStateReady resolves, and signOut notifies null before it resolves.
    const signOut = vi.fn(async () => { current = null; void store.report(null); });
    const d = deps({ authStateReady: () => ready.promise, currentUser: () => current, signOut });
    const store = createSessionStore(d); // signOut, above, runs only after this
    store.subscribe(() => statuses.push(store.getState().status));
    expect(store.getState().status, 'precondition: restoring').toBe('restoring');
    const cont = store.continueWithoutSigningIn(); // past the 8 s bound; auth has not answered yet
    current = ADA;
    void store.report(ADA);
    ready.resolve();
    await cont;
    await new Promise((r) => setTimeout(r, 0));
    expect(statuses, 'Ada is never settled').not.toContain('signedIn');
    expect(d.afterSettle, 'no claim, no profile writes').not.toHaveBeenCalled();
    expect(signOut, 'the SDK sign-out ran').toHaveBeenCalledTimes(1);
    expect(store.getState().status).toBe('signedOut');
    expect(localStorage.getItem('msb:acct:hint'), 'the hint is gone').toBeNull();
  });

  it('reports run one at a time, in order', async () => {
    const read = deferred<string | null>();
    const d = deps({ readAcceptance: vi.fn().mockReturnValueOnce(read.promise).mockResolvedValue(V) });
    const store = createSessionStore(d);
    const first = store.report(ADA);
    const second = store.report(null);
    await Promise.resolve();
    expect(store.getState().status).toBe('signedOut');
    read.resolve(V);
    await first;
    await second;
    expect(d.elsewhereEnding, 'the null ran after Ada settled').toHaveBeenCalledWith(ADA);
  });
  it('a restore with the hint skips the in-place steps; an interactive sign-in runs them', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    localStorage.setItem('msb:acct:hint', '1');
    const d = deps();
    await createSessionStore(d).report(ADA);
    expect(d.beforeInPlaceSettle).not.toHaveBeenCalled();
    localStorage.removeItem('msb:acct:hint');
    const d2 = deps();
    await createSessionStore(d2).report(ADA, { interactive: true });
    expect(d2.beforeInPlaceSettle).toHaveBeenCalledTimes(1);
  });
  it('R5: the first signed-in settle with no invite token consumes oldMode; with a token it stays', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    localStorage.setItem('msb:acct:oldMode', 'cloud');
    await createSessionStore(deps({ hasInviteToken: () => true })).report(ADA);
    expect(localStorage.getItem('msb:acct:oldMode')).toBe('cloud');
    await createSessionStore(deps({ hasInviteToken: () => false })).report(ADA);
    expect(localStorage.getItem('msb:acct:oldMode')).toBeNull();
  });
});

describe('§8.4 a change of person: the store\'s keys (B8)', () => {
  it("removes session:{uid1} and a tosPending naming uid1; keeps the hint and the acceptance; settles Bob", async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    const d = deps();
    const store = createSessionStore(d);
    await store.report(ADA, { interactive: true });
    localStorage.setItem('msb:acct:session:ada', '[]');
    localStorage.setItem('msb:acct:tosPending', JSON.stringify({ uid: 'ada', version: V }));
    await store.report(BOB);
    expect(d.changeOfPerson).toHaveBeenCalledWith(ADA, BOB);
    expect(localStorage.getItem('msb:acct:session:ada')).toBeNull();
    expect(localStorage.getItem('msb:acct:tosPending')).toBeNull();
    expect(localStorage.getItem('msb:acct:hint')).toBe('1');
    expect(localStorage.getItem('spert_tos_accepted_version')).toBe(V);
    expect(store.getState()).toMatchObject({ status: 'signedIn', user: BOB });
  });
  it('the same person reported again changes nothing', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    const d = deps();
    const store = createSessionStore(d);
    await store.report(ADA);
    const g = store.getState().generation;
    await store.report(ADA);
    expect(store.getState().generation).toBe(g);
    expect(d.changeOfPerson).not.toHaveBeenCalled();
  });
});
