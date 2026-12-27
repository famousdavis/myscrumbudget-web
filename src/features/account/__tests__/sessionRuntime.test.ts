// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The session runtime's real dependencies (W1): the Terms check reads `users/{uid}` FROM THE SERVER (§4.5); after a
 * settle, the profiles, then the claim; the acceptance record only after an interactive sign-in or for `tosPending`,
 * never awaited; a failed record write stores `tosPending`, is reported, and keeps the session (G36).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { User } from 'firebase/auth';

const H = vi.hoisted(() => ({
  log: [] as string[],
  serverRecord: null as null | Record<string, unknown>,
  setDocFails: false,
  /** The check's own read (from the server) fails; `offline`: every read and write fails. */
  checkReadFails: false,
  offline: false,
}));
vi.mock('@/lib/firebase/config', () => ({ db: {}, auth: null, functions: null, app: null, isFirebaseAvailable: true }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => `${col}/${id}`,
  getDocFromServer: vi.fn(async (ref: string) => {
    H.log.push(`server:${ref}`);
    if (H.checkReadFails || H.offline) throw Object.assign(new Error('x'), { code: 'unavailable' });
    return { exists: () => H.serverRecord !== null, data: () => H.serverRecord };
  }),
  getDoc: vi.fn(async (ref: string) => {
    H.log.push(`get:${ref}`);
    if (H.offline) throw Object.assign(new Error('x'), { code: 'unavailable' });
    return { exists: () => H.serverRecord !== null, data: () => H.serverRecord };
  }),
  setDoc: vi.fn(async (ref: string, data: Record<string, unknown>, options?: { merge?: boolean }) => {
    H.log.push(`set:${ref}`);
    if (H.setDocFails || H.offline) throw Object.assign(new Error('x'), { code: 'unavailable' });
    if (ref === 'users/ada') H.serverRecord = options?.merge ? { ...H.serverRecord, ...data } : { ...data };
  }),
  serverTimestamp: () => 'ts',
}));
vi.mock('@/lib/firebase/profileWrites', () => ({
  writeSpertsuiteProfile: vi.fn(async () => { H.log.push('profile:spertsuite'); }),
  writeMyscrumbudgetProfile: vi.fn(async () => { H.log.push('profile:msb'); }),
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({
  claimPendingInvitationsAndNotify: vi.fn(() => { H.log.push('claim'); }),
}));
vi.mock('@/lib/firebase/accountAttribution', () => ({ fillAccountAttributionIfEmpty: vi.fn(async () => false) }));
// v0.50.0 item 3 (M5): the offer's candidates are read through `move` (imported on demand); here they are a fixture.
vi.mock('@/features/account/lib/move', () => ({
  loadCandidates: vi.fn(async (uid: string) => {
    H.log.push(`candidates:${uid}`);
    return { list: [{ key: 'p1', kind: 'browser', name: 'Plan', createdOn: null, mayAlready: false, held: false, shared: false, dismissed: false }], counted: 1 };
  }),
  settleRecordPass: vi.fn(async () => 0),
}));

const V = '12-31-2026';
const ADA = { uid: 'ada', displayName: 'Ada', email: 'ada@example.com', providerData: [{ providerId: 'google.com' }] } as unknown as User;
const flush = () => new Promise((r) => setTimeout(r, 0));

async function runtime() {
  vi.resetModules();
  return import('../lib/sessionRuntime');
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  H.log.length = 0;
  H.serverRecord = null;
  H.setDocFails = false;
  H.checkReadFails = false;
  H.offline = false;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the session runtime (W1)', () => {
  it('the Terms check reads users/{uid} from the server, and a current record settles the person', async () => {
    H.serverRecord = { tosVersion: V };
    const rt = await runtime();
    await rt.reportAuth(ADA);
    expect(H.log[0]).toBe('server:users/ada');
    expect(H.log).not.toContain('get:users/ada');
    expect(rt.getSessionStore().getState()).toMatchObject({ status: 'signedIn', user: { uid: 'ada' } });
    expect(localStorage.getItem('spert_tos_accepted_version')).toBe(V);
  });

  it('after a settle that is not interactive: the profiles, then the claim; no acceptance record', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    const rt = await runtime();
    await rt.reportAuth(ADA);
    await flush();
    expect(H.log.indexOf('profile:spertsuite')).toBeGreaterThan(-1);
    expect(H.log.indexOf('profile:spertsuite')).toBeLessThan(H.log.indexOf('claim'));
    expect(H.log).toContain('profile:msb');
    expect(H.log.some((l) => l.startsWith('set:users/'))).toBe(false);
  });

  it('an interactive sign-in writes the acceptance record, after settling and unawaited', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    const rt = await runtime();
    rt.beginInteractiveSignIn();
    await rt.reportAuth(ADA);
    expect(rt.getSessionStore().getState().status, 'settled before the record is written').toBe('signedIn');
    await flush();
    expect(H.log).toContain('set:users/ada');
    expect(localStorage.getItem('msb:acct:tosPending')).toBeNull();
  });

  it('a failed record write stores tosPending, is reported, and keeps the session', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    H.setDocFails = true;
    const rt = await runtime();
    const failed = vi.fn();
    rt.onSetupFailed(failed);
    rt.beginInteractiveSignIn();
    await rt.reportAuth(ADA);
    await flush();
    expect(JSON.parse(localStorage.getItem('msb:acct:tosPending')!)).toEqual({ uid: 'ada', version: V });
    expect(failed).toHaveBeenCalledTimes(1);
    expect(rt.getSessionStore().getState().status).toBe('signedIn');
  });

  it('a pending record (tosPending) passes the check unread and is written after the settle', async () => {
    localStorage.setItem('msb:acct:tosPending', JSON.stringify({ uid: 'ada', version: V }));
    const rt = await runtime();
    await rt.reportAuth(ADA);
    await flush();
    expect(H.log).not.toContain('server:users/ada');
    expect(H.log).toContain('set:users/ada');
    expect(localStorage.getItem('msb:acct:tosPending')).toBeNull();
  });

  it('the installed handlers run: a null with a person settled is the elsewhere ending', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    const rt = await runtime();
    const elsewhere = vi.fn(async () => {});
    rt.installSessionHandlers({ elsewhereEnding: elsewhere });
    await rt.reportAuth(ADA);
    await rt.reportAuth(null);
    expect(elsewhere).toHaveBeenCalledWith({ uid: 'ada', displayName: 'Ada', email: 'ada@example.com' });
  });

  it('the Terms ending runs the installed handler when the server record is outdated', async () => {
    H.serverRecord = { tosVersion: 'an older edition' };
    const rt = await runtime();
    const terms = vi.fn(async () => {});
    rt.installSessionHandlers({ termsEnding: terms });
    await rt.reportAuth(ADA);
    expect(terms).toHaveBeenCalledTimes(1);
  });
});

/**
 * v0.50.2: a `tosPending` left by a write that failed under the PREVIOUS edition is no acceptance of this one. Before,
 * `afterSettle` compared only the person, and the record it writes always names the running build's edition, so a person
 * who was never asked was recorded as accepting. The editions are named literally.
 */
describe('an acceptance owed from the October 26, 2026 editions is not one of the December 31, 2026 editions', () => {
  const OWED_OLD = JSON.stringify({ uid: 'ada', version: '10-26-2026' });
  const OCTOBER = { tosVersion: '10-26-2026', privacyPolicyVersion: '10-26-2026', acceptedAt: 'october', authProvider: 'google.com', appId: 'myscrumbudget' };
  const owed = () => localStorage.getItem('msb:acct:tosPending');

  it('the check cannot read the record, then the network is back: let in (O8), nothing written, the note unchanged', async () => {
    localStorage.setItem('msb:acct:tosPending', OWED_OLD);
    H.serverRecord = { ...OCTOBER };
    H.checkReadFails = true;
    const rt = await runtime();
    await rt.reportAuth(ADA);
    await flush();
    expect(rt.getSessionStore().getState().status, 'precondition: let in').toBe('signedIn');
    expect(H.log).not.toContain('set:users/ada');
    expect(H.serverRecord).toEqual(OCTOBER);
    expect(owed()).toBe(OWED_OLD);
  });

  it('one load offline, then one online: offline leaves the note as it was, and online the person is asked', async () => {
    localStorage.setItem('msb:acct:tosPending', OWED_OLD);
    H.serverRecord = { ...OCTOBER };
    H.offline = true;
    const offline = await runtime();
    const failed = vi.fn();
    offline.onSetupFailed(failed);
    await offline.reportAuth(ADA);
    await flush();
    expect(offline.getSessionStore().getState().status, 'precondition: let in').toBe('signedIn');
    expect(owed(), 'not re-labelled as the new edition').toBe(OWED_OLD);
    expect(failed, 'nothing was tried, so no message').not.toHaveBeenCalled();

    H.offline = false;
    const online = await runtime();
    const terms = vi.fn(async () => {});
    online.installSessionHandlers({ termsEnding: terms });
    await online.reportAuth(ADA);
    await flush();
    expect(terms).toHaveBeenCalledTimes(1);
    expect(H.log).not.toContain('set:users/ada');
    expect(H.serverRecord).toEqual(OCTOBER);
  });

  it('accepted in another app already: let in, and that record keeps its date and its provider', async () => {
    const december = { tosVersion: '12-31-2026', privacyPolicyVersion: '12-31-2026', acceptedAt: 'december', authProvider: 'microsoft.com', appId: 'spertscheduler' };
    localStorage.setItem('msb:acct:tosPending', OWED_OLD);
    H.serverRecord = { ...december };
    const rt = await runtime();
    await rt.reportAuth(ADA);
    await flush();
    expect(rt.getSessionStore().getState().status).toBe('signedIn');
    expect(H.log).not.toContain('set:users/ada');
    expect(H.serverRecord).toEqual(december);
  });

  it('control: an owed record of the December 31, 2026 editions IS written, and the note is removed', async () => {
    localStorage.setItem('msb:acct:tosPending', JSON.stringify({ uid: 'ada', version: '12-31-2026' }));
    H.serverRecord = { ...OCTOBER };
    const rt = await runtime();
    await rt.reportAuth(ADA);
    await flush();
    expect(H.serverRecord).toMatchObject({ tosVersion: '12-31-2026', privacyPolicyVersion: '12-31-2026', acceptedAt: 'ts' });
    expect(owed()).toBeNull();
  });

  it('another person’s owed record of the December 31, 2026 editions: nothing is written, and the note stays theirs', async () => {
    const bea = JSON.stringify({ uid: 'bea', version: '12-31-2026' });
    localStorage.setItem('msb:acct:tosPending', bea);
    localStorage.setItem('spert_tos_accepted_version', '12-31-2026');
    const rt = await runtime();
    await rt.reportAuth(ADA);
    await flush();
    expect(rt.getSessionStore().getState(), 'precondition: Ada settled').toMatchObject({ status: 'signedIn', user: { uid: 'ada' } });
    expect(H.log.filter((l) => l.startsWith('set:users/'))).toEqual([]);
    expect(owed()).toBe(bea);
  });
});

describe('D10: the offer opens once by itself after the release (v0.50.0 item 3, M5; SPEC §7.6, contract §7.2 R5)', () => {
  const BEA = { ...ADA, uid: 'bea', email: 'bea@example.com' } as unknown as User;

  it('a restore with the hint, `local-signed-in` recorded, and a counted candidate: it opens once, then is consumed', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    localStorage.setItem('msb:acct:oldMode', 'local-signed-in');
    localStorage.setItem('msb:acct:hint', '1');
    const rt = await runtime();
    const offer = await import('../lib/offer');
    await rt.reportAuth(ADA);
    await vi.waitFor(() => expect(offer.getOfferRequest()).toEqual({ uid: 'ada', reason: 'd10' }));
    offer.clearOfferRequest();
    await rt.reportAuth(BEA);
    await flush();
    await flush();
    expect(rt.getSessionStore().getState(), 'precondition: a second signed-in settle happened').toMatchObject({ status: 'signedIn', user: { uid: 'bea' } });
    expect(H.log.filter((l) => l.startsWith('candidates:')), 'the second settle reads nothing: D10 was consumed').toEqual(['candidates:ada']);
    expect(offer.getOfferRequest()).toBeNull();
  });

  it('`cloud` recorded: it never opens by itself, and reads nothing', async () => {
    localStorage.setItem('spert_tos_accepted_version', V);
    localStorage.setItem('msb:acct:oldMode', 'cloud');
    localStorage.setItem('msb:acct:hint', '1');
    const rt = await runtime();
    const offer = await import('../lib/offer');
    await rt.reportAuth(ADA);
    await flush();
    expect(H.log.some((l) => l.startsWith('candidates:'))).toBe(false);
    expect(offer.getOfferRequest()).toBeNull();
  });
});

