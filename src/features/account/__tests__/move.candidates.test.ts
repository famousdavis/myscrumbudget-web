// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's candidates and when the offer opens by itself (v0.50.0 item 3, M5; the SPEC's §7.6; ACCOUNT-CONTRACT §7.1
 * K4, §7.2). `buildCandidates` and `decideOffer` are pure; `loadCandidates` is read once against the storing fake (the
 * hold recognised as landed loses its key, B15).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Project } from '@/types/domain';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  session: { status: 'signedIn', user: { uid: 'ada' } as { uid: string } | null, ending: null as string | null },
}));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {} }));
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  getSessionStore: () => ({ getState: () => h.session, subscribe: () => () => {} }),
  isCurrentSessionUid: (uid: string) => h.session.user?.uid === uid,
}));

import { buildCandidates, type CandidateInput } from '@/features/account/lib/candidates';
import { decideOffer, forgetTouched, noteTouched, resetOfferForTests, takeTouched } from '@/features/account/lib/offer';
import { dismissCandidates, loadCandidates, readDismissed } from '@/features/account/lib/move';
import { projectFingerprint } from '@/features/account/lib/fingerprint';
import { readHolds, writeHolds, writeUploadRecord } from '@/features/account/lib/holds';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import type { AccountRow } from '@/features/account/lib/recognise';

function project(id: string, name: string, over: Partial<Project> = {}): Project {
  return {
    id, name, startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1',
    reforecasts: [{
      id: 'rf1', name: 'Baseline', createdAt: '2026-01-02T00:00:00Z', reforecastDate: '2026-01-02',
      startDate: '2026-01-01', endDate: '2026-06-30', assignments: [], allocations: [], productivityWindows: [],
      actualCost: 0, baselineBudget: 1,
    }],
    ...over,
  } as Project;
}
const P = project('p1', 'Plan');
const row = (p: Project, over: Partial<AccountRow> = {}): AccountRow => ({
  id: 'acc-x', fp: projectFingerprint(p), originRef: null, hasPendingWrites: false, isMember: true, ...over,
});
const input = (over: Partial<CandidateInput> = {}): CandidateInput => ({
  uid: 'ada', browserProjects: [P], holds: [], records: [], rows: [],
  me: { originRef: 'ws-1', workspaceId: 'ws-1' }, dismissed: new Set(), ...over,
});
const keys = (i: CandidateInput) => buildCandidates(i).candidates.list.map((c) => c.key);

beforeEach(() => {
  localStorage.clear();
  resetOfferForTests();
});

describe('§7.6 the candidates', () => {
  it('a readable project of this browser is a counted candidate, with its earliest reforecast date (B12)', () => {
    const { candidates } = buildCandidates(input());
    expect(candidates.list).toEqual([{ key: 'p1', kind: 'browser', name: 'Plan', createdOn: '2026-01-02', mayAlready: false, held: false, shared: false, dismissed: false }]);
    expect(candidates.counted).toBe(1);
  });

  it('an unreadable project is never listed (P6), nor is anything when the list cannot be read', () => {
    expect(keys(input({ browserProjects: [P, { id: 'u1', name: 'Old', assignments: [], reforecasts: [] }] }))).toEqual(['p1']);
    expect(keys(input({ browserProjects: null }))).toEqual([]);
  });

  it('K4: a `pending` record of ANY account excludes it', () => {
    expect(keys(input({ records: [{ uid: 'bea', key: 'p1', state: 'pending', fp: 'x' }] }))).toEqual([]);
  });

  it('this account\'s `moved` record excludes it (Close or the settle resolves it); another account\'s does not', () => {
    expect(keys(input({ records: [{ uid: 'ada', key: 'p1', state: 'moved', fp: 'x' }] }))).toEqual([]);
    expect(keys(input({ records: [{ uid: 'bea', key: 'p1', state: 'moved', fp: 'x' }] }))).toEqual(['p1']);
  });

  it('a `kept` copy is excluded while unchanged; edited since, or kept for another account, it is a candidate again', () => {
    const fp = projectFingerprint(P);
    expect(keys(input({ records: [{ uid: 'ada', key: 'p1', state: 'kept', fp }] }))).toEqual([]);
    expect(keys(input({ records: [{ uid: 'ada', key: 'p1', state: 'kept', fp: 'sent-before-an-edit' }] }))).toEqual(['p1']);
    expect(keys(input({ records: [{ uid: 'bea', key: 'p1', state: 'kept', fp }] }))).toEqual(['p1']);
  });

  it('a recognised earlier upload is not offered: (a) same id, a member, equal content; (b) equal content from this browser', () => {
    expect(keys(input({ rows: [row(P, { id: 'p1' })] }))).toEqual([]);
    expect(keys(input({ rows: [row(P, { originRef: 'ws-1' })] }))).toEqual([]);
  });

  it('"may already be in your account" is listed and not counted: equal content without the origin, the same id changed', () => {
    for (const r of [row(P), row({ ...P, name: 'Changed' }, { id: 'p1' })]) {
      const { candidates } = buildCandidates(input({ rows: [r] }));
      expect(candidates.list.map((c) => [c.key, c.mayAlready])).toEqual([['p1', true]]);
      expect(candidates.counted).toBe(0);
    }
  });

  it('B15: equal only to a row with pending writes is offered, uncounted, never recognised', () => {
    const { candidates } = buildCandidates(input({ rows: [row(P, { originRef: 'ws-1', hasPendingWrites: true })] }));
    expect(candidates.list.map((c) => [c.key, c.mayAlready])).toEqual([['p1', true]]);
    expect(candidates.counted).toBe(0);
  });

  it('a dismissed candidate stays listed ("Review…") and leaves the count', () => {
    const { candidates } = buildCandidates(input({ dismissed: new Set(['p1']) }));
    expect(candidates.list.map((c) => [c.key, c.dismissed])).toEqual([['p1', true]]);
    expect(candidates.counted).toBe(0);
  });

  it('a hold is a held candidate, its `shared` flag carried; a hold that landed on its own source row is recognised (c)', () => {
    const hold = { heldId: 'h1', sourceId: 's1', name: 'Held', shared: true, project: project('s1', 'Held') };
    const shown = buildCandidates(input({ browserProjects: [], holds: [hold] }));
    expect(shown.candidates.list.map((c) => [c.key, c.held, c.shared])).toEqual([['hold:h1', true, true]]);
    const landed = buildCandidates(input({ browserProjects: [], holds: [hold], rows: [row(hold.project, { id: 's1' })] }));
    expect(landed.candidates.list).toEqual([]);
    expect(landed.landedHolds).toEqual(['h1']);
    const notLanded = buildCandidates(input({ browserProjects: [], holds: [hold], rows: [row(hold.project, { id: 's1', hasPendingWrites: true })] }));
    expect(notLanded.landedHolds, 'a row with pending writes proves nothing').toEqual([]);
  });

  it('loadCandidates reads the account\'s rows from the server and removes a landed hold\'s key (B15)', async () => {
    const fire = h.fire!;
    fire.reset();
    fire.state.uid = 'ada';
    localStorage.setItem('msb:projects', JSON.stringify([P]));
    localStorage.setItem('msb:originRef', 'ws-1');
    const held = project('s1', 'Held');
    expect(writeHolds(localStorage, 'ada', [{ sourceId: 's1', name: 'Held', shared: false, project: held }])).toEqual([]);
    const { id: _id, ...content } = held;
    void _id;
    fire.set('myscrumbudget_projects/s1', { ...content, owner: 'ada', members: { ada: 'owner' } });
    const c = await loadCandidates('ada', createFirestoreRepository('ada'));
    expect(c.list.map((x) => x.key)).toEqual(['p1']);
    expect(readHolds(localStorage, 'ada')).toEqual([]);
    expect(localStorage.getItem('msb-workspace-id'), 'the workspace id is read, never created').toBeNull();
  });

  it('"Don\'t show again for these" is per account', () => {
    dismissCandidates(localStorage, 'ada', ['p1']);
    dismissCandidates(localStorage, 'ada', ['p2']);
    expect([...readDismissed(localStorage, 'ada')]).toEqual(['p1', 'p2']);
    expect([...readDismissed(localStorage, 'bea')]).toEqual([]);
  });

  it('a candidate record of this account written in another tab during a move (`pending`) is not offered', () => {
    writeUploadRecord(localStorage, 'ada', 'p1', { accountId: 'a', at: 'x', fp: 'f', state: 'pending', name: 'Plan' });
    expect(keys(input({ records: [{ uid: 'ada', key: 'p1', state: 'pending', fp: 'f' }] }))).toEqual([]);
  });
});

describe('§7.2 touched, and when the offer opens by itself', () => {
  const candidatesOf = (over: Partial<CandidateInput> = {}) => buildCandidates(input(over)).candidates;
  const ctx = (over: Partial<Parameters<typeof decideOffer>[1]> = {}) => ({
    interactive: true, oldMode: null, restoreWithHint: false, inviteToken: false, touched: new Set<string>(), ...over,
  });

  it('the page forgets touched projects at a signed-in settle (take) and at a sign-out (forget)', () => {
    noteTouched('p1');
    expect([...takeTouched()]).toEqual(['p1']);
    expect([...takeTouched()]).toEqual([]);
    noteTouched('p2');
    forgetTouched();
    expect([...takeTouched()]).toEqual([]);
  });

  it('after an interactive sign-in it opens for a touched candidate, not for leftovers alone', () => {
    expect(decideOffer(candidatesOf(), ctx({ touched: new Set(['p1']) }))).toBe('interactive');
    expect(decideOffer(candidatesOf(), ctx())).toBeNull();
  });

  it('after an interactive sign-in it opens for a held candidate', () => {
    const hold = { heldId: 'h1', sourceId: 's1', name: 'Held', shared: false, project: project('s1', 'Held') };
    expect(decideOffer(candidatesOf({ browserProjects: [], holds: [hold] }), ctx())).toBe('interactive');
  });

  it('a dismissed candidate never opens it', () => {
    expect(decideOffer(candidatesOf({ dismissed: new Set(['p1']) }), ctx({ touched: new Set(['p1']) }))).toBeNull();
  });

  it('an invite token: no opening', () => {
    expect(decideOffer(candidatesOf(), ctx({ touched: new Set(['p1']), inviteToken: true }))).toBeNull();
  });

  it('D10: once, for `local-signed-in`, a restore with the hint and a counted candidate; never for `cloud`', () => {
    const restore = { interactive: false, restoreWithHint: true };
    expect(decideOffer(candidatesOf(), ctx({ ...restore, oldMode: 'local-signed-in' }))).toBe('d10');
    expect(decideOffer(candidatesOf(), ctx({ ...restore, oldMode: 'cloud' }))).toBeNull();
    expect(decideOffer(candidatesOf(), ctx({ ...restore, oldMode: null }))).toBeNull();
    expect(decideOffer(candidatesOf({ rows: [row(P)] }), ctx({ ...restore, oldMode: 'local-signed-in' })), 'only "may already be": nothing counted').toBeNull();
    expect(decideOffer(candidatesOf(), ctx({ interactive: false, restoreWithHint: false, oldMode: 'local-signed-in' })), 'not a restore with the hint').toBeNull();
  });
});
