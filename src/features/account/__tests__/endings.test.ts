// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The endings' order (the SPEC's §8; E2 for the change of person; B7; B14). Every step is a recorder, so the order is
 * the assertion. The page-level halves (B2's draft in the hold, T6's landing on Projects) are the wiring's tests.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSessionStore, type SessionUser, type SessionStore } from '../lib/session';
import {
  endByChoice, endWithoutChoice, changePerson, outcomeOf, endingNoticeLines, endingAnnouncement,
  type EndingDeps, type EndingSnapshot, type EndingOutcome, type HeldProject,
} from '../lib/endings';
import {
  UNSENT_KEPT_ADDENDUM, UNSENT_LOST_ADDENDUM, termsSignOutNotice, signedOutElsewhereNotice, signedOutAnnouncement,
} from '@/lib/spert-account';
import { APP_WORDS } from '../lib/words';
import { resetFirstReportForTests } from '../lib/firstReport';

const V = '10-26-2026';
const ADA: SessionUser = { uid: 'ada', displayName: 'Ada', email: 'ada@example.com' };
const BOB: SessionUser = { uid: 'bob', displayName: 'Bob', email: 'bob@example.com' };
const EMPTY: EndingSnapshot = { holds: [], unholdable: false, lost: [] };
const HELD: EndingSnapshot = {
  holds: [{ sourceId: 'p1', name: 'Lantern', shared: false, project: { id: 'p1' } }], unholdable: false, lost: [],
};
const UNHOLDABLE: EndingSnapshot = { holds: [], unholdable: true, lost: [] };

let log: string[];
let outcomes: { kind: string; outcome: EndingOutcome }[];
let store: SessionStore;

function deps(over: Partial<EndingDeps> = {}): EndingDeps {
  const step = (name: string) => vi.fn(() => { log.push(name); });
  const astep = (name: string) => vi.fn(async () => { log.push(name); });
  return {
    store,
    blur: astep('blur'),
    flush: astep('flush'),
    snapshot: vi.fn(() => { log.push('snapshot'); return EMPTY; }),
    takeLost: vi.fn(() => []), // the fixtures' snapshots carry no `lost` entry; a test that gives one passes its own
    pageUsesBrowser: () => false,
    flushBrowserSaves: astep('flushBrowserSaves'),
    closeWriteTarget: step('closeWriteTarget'),
    stopListeners: step('stopListeners'),
    replaceFirestore: step('replaceFirestore'),
    navigateHome: step('navigateHome'),
    signOut: astep('signOut'),
    keepHolds: vi.fn((_uid: string, holds: HeldProject[]) => {
      log.push(`keepHolds:${holds.length}`);
      return { written: holds.map((h) => h.sourceId), refused: [] };
    }),
    ask: vi.fn(async () => { log.push('ask'); return 'anyway' as const; }),
    clearInviteToken: step('clearInviteToken'),
    notify: vi.fn((kind: string, _snap: EndingSnapshot, outcome: EndingOutcome) => {
      log.push(`notify:${kind}`);
      outcomes.push({ kind, outcome });
    }),
    ...over,
  };
}

beforeEach(async () => {
  localStorage.clear();
  resetFirstReportForTests();
  log = [];
  outcomes = [];
  localStorage.setItem('spert_tos_accepted_version', V);
  store = createSessionStore({ storage: localStorage, firebaseConfigured: true, tosVersion: V,
    readAcceptance: async () => V });
  await store.report(ADA, { interactive: true });
  localStorage.setItem('msb:acct:session:ada', '[]');
});

describe('§8.1 by choice', () => {
  it('[REGRESSION] a `lost` entry alone opens the question, and the notice counts it lost (the blind PR reviews\' P-04, M57)', async () => {
    const LOST_ONLY: EndingSnapshot = { holds: [], unholdable: false, lost: [{ key: 'p1', code: 'permission-denied', at: 1, generation: 1 }] };
    const ask = vi.fn(async () => 'anyway' as const);
    const d = deps({ snapshot: vi.fn(() => LOST_ONLY), takeLost: vi.fn(() => LOST_ONLY.lost), ask });
    expect(await endByChoice(d, ADA)).toBe('ended');
    expect(ask).toHaveBeenCalledWith(LOST_ONLY);
    expect(outcomes).toEqual([{ kind: 'choice', outcome: { kept: 0, lost: true, refused: 0 } }]);
  });

  it('nothing unsent: no question; the shared steps in order, signOut last; signed out; keys removed', async () => {
    const d = deps();
    expect(await endByChoice(d, ADA)).toBe('ended');
    expect(log).toEqual(['blur', 'flush', 'snapshot', 'clearInviteToken', 'closeWriteTarget', 'stopListeners',
      'replaceFirestore', 'navigateHome', 'signOut', 'notify:choice']);
    expect(store.getState().status).toBe('signedOut');
    for (const k of ['msb:acct:hint', 'spert_tos_accepted_version', 'msb:acct:session:ada']) {
      expect(localStorage.getItem(k), k).toBeNull();
    }
  });
  it('B7: the reason is recorded before the blur, so a null at the flush is this page\'s own', async () => {
    let endingAtBlur: unknown = 'not read';
    const d = deps({ blur: vi.fn(async () => { endingAtBlur = store.getState().ending; }) });
    await endByChoice(d, ADA);
    expect(endingAtBlur).toBe('choice');
  });
  it('B7: a null during the question closes it and the ending continues as §8.3 (no signOut, no token cleared)', async () => {
    const d = deps({
      snapshot: vi.fn(() => HELD),
      ask: vi.fn(async () => { await store.report(null); log.push('ask'); return 'stay' as const; }),
    });
    expect(await endByChoice(d, ADA)).toBe('ended');
    expect(log).not.toContain('signOut');
    expect(log).not.toContain('clearInviteToken');
    expect(log.at(-1)).toBe('notify:elsewhere');
    // D3: continuing as §8.3, the holds are kept (the person never answered "Sign out anyway"), before the gate
    expect(log, 'the hold is kept').toContain('keepHolds:1');
    expect(log.indexOf('keepHolds:1')).toBeLessThan(log.indexOf('closeWriteTarget'));
  });
  it('D3: a null during the flush: no question, continues as §8.3, and the hold is kept', async () => {
    const d = deps({
      flush: vi.fn(async () => { await store.report(null); log.push('flush'); }),
      snapshot: vi.fn(() => HELD),
    });
    expect(await endByChoice(d, ADA)).toBe('ended');
    expect(log, 'no question').not.toContain('ask');
    expect(log, 'the hold is kept').toContain('keepHolds:1');
    expect(log.indexOf('keepHolds:1')).toBeLessThan(log.indexOf('closeWriteTarget'));
    expect(outcomes).toEqual([{ kind: 'elsewhere', outcome: { kept: 1, lost: false, refused: 0 } }]);
  });
  it('D3: a null during the question closes it (\'closed\'): continues as §8.3, and the hold is kept', async () => {
    const d = deps({
      snapshot: vi.fn(() => HELD),
      ask: vi.fn(async () => { await store.report(null); log.push('ask'); return 'closed' as const; }),
    });
    expect(await endByChoice(d, ADA)).toBe('ended');
    expect(log, 'the hold is kept').toContain('keepHolds:1');
    expect(log.indexOf('keepHolds:1')).toBeLessThan(log.indexOf('closeWriteTarget'));
    expect(outcomes).toEqual([{ kind: 'elsewhere', outcome: { kept: 1, lost: false, refused: 0 } }]);
  });
  it('D3: the person\'s own "Sign out anyway": no hold, and the outcome says it was not kept', async () => {
    const d = deps({ snapshot: vi.fn(() => HELD), ask: vi.fn(async () => 'anyway' as const) });
    expect(await endByChoice(d, ADA)).toBe('ended');
    expect(log.some((l) => l.startsWith('keepHolds'))).toBe(false);
    expect(outcomes).toEqual([{ kind: 'choice', outcome: { kept: 0, lost: true, refused: 0 } }]);
  });
  it('the question: Stay keeps the session; Keep writes the holds', async () => {
    const stay = deps({ snapshot: vi.fn(() => HELD), ask: vi.fn(async () => 'stay' as const) });
    expect(await endByChoice(stay, ADA)).toBe('stayed');
    expect(store.getState()).toMatchObject({ status: 'signedIn', ending: null });
    log = [];
    const keep = deps({ snapshot: vi.fn(() => HELD), ask: vi.fn(async () => 'keep' as const) });
    await endByChoice(keep, ADA);
    expect(log).toContain('keepHolds:1');
  });
});

describe('B14: this browser\'s saves are flushed before the write target closes', () => {
  it('§8.2 on a page writing to this browser', async () => {
    const d = deps({ pageUsesBrowser: () => true });
    await endWithoutChoice(d, 'terms', ADA);
    expect(log.indexOf('flushBrowserSaves')).toBeGreaterThan(-1);
    expect(log.indexOf('flushBrowserSaves')).toBeLessThan(log.indexOf('closeWriteTarget'));
  });
});

describe('§8.2 Terms and §8.3 elsewhere', () => {
  it('Terms: signOut last; the invite token is kept', async () => {
    const d = deps();
    await endWithoutChoice(d, 'terms', ADA);
    expect(log).toEqual(['blur', 'snapshot', 'keepHolds:0', 'closeWriteTarget', 'stopListeners', 'replaceFirestore',
      'navigateHome', 'signOut', 'notify:terms']);
  });
  it('D2: Terms with one holdable project keeps the hold before the write target closes; no kept line', async () => {
    const d = deps({ snapshot: vi.fn(() => { log.push('snapshot'); return HELD; }) });
    await endWithoutChoice(d, 'terms', ADA);
    expect(log.indexOf('keepHolds:1'), 'the hold is kept').toBeGreaterThan(-1);
    expect(log.indexOf('keepHolds:1')).toBeLessThan(log.indexOf('closeWriteTarget'));
    expect(outcomes).toEqual([{ kind: 'terms', outcome: { kept: 1, lost: false, refused: 0 } }]);
    expect(endingNoticeLines('terms', outcomes[0].outcome, APP_WORDS)).toEqual([termsSignOutNotice(APP_WORDS)]);
  });
  it('D2: Terms with an unholdable change: the notice carries the lost line', async () => {
    const d = deps({ snapshot: vi.fn(() => UNHOLDABLE) });
    await endWithoutChoice(d, 'terms', ADA);
    expect(endingNoticeLines('terms', outcomes[0].outcome, APP_WORDS))
      .toEqual([termsSignOutNotice(APP_WORDS), UNSENT_LOST_ADDENDUM]);
  });
  it('elsewhere: holds kept, no signOut', async () => {
    const d = deps({ snapshot: vi.fn(() => { log.push('snapshot'); return HELD; }) });
    await endWithoutChoice(d, 'elsewhere', ADA);
    expect(log).toEqual(['blur', 'snapshot', 'keepHolds:1', 'closeWriteTarget', 'stopListeners', 'replaceFirestore',
      'navigateHome', 'notify:elsewhere']);
  });
});

describe('§8.4 a change of person (E2)', () => {
  it('blur, snapshot, the gate and the sentinel, then the listeners, the instance and router.replace("/"); no signOut', async () => {
    const d = deps();
    await changePerson(d, ADA);
    expect(log).toEqual(['blur', 'snapshot', 'keepHolds:0', 'closeWriteTarget', 'stopListeners', 'replaceFirestore',
      'clearInviteToken', 'navigateHome']);
    void BOB;
  });
});

describe('D4: the notice says only what happened', () => {
  const TWO: EndingSnapshot = {
    holds: [
      { sourceId: 'p1', name: 'Lantern', shared: false, project: { id: 'p1' } },
      { sourceId: 'p2', name: 'Copper', shared: false, project: { id: 'p2' } },
    ],
    unholdable: false, lost: [],
  };
  it('elsewhere with its only hold refused by storage: the lost line, no kept line', async () => {
    const d = deps({
      snapshot: vi.fn(() => HELD),
      keepHolds: vi.fn(() => ({ written: [], refused: ['p1'] })),
    });
    await endWithoutChoice(d, 'elsewhere', ADA);
    expect(outcomes[0].outcome).toEqual({ kept: 0, lost: true, refused: 1 });
    expect(endingNoticeLines('elsewhere', outcomes[0].outcome, APP_WORDS))
      .toEqual([signedOutElsewhereNotice(APP_WORDS), UNSENT_LOST_ADDENDUM]);
  });
  it('elsewhere with one hold written and one refused: both lines', async () => {
    const d = deps({
      snapshot: vi.fn(() => TWO),
      keepHolds: vi.fn(() => ({ written: ['p1'], refused: ['p2'] })),
    });
    await endWithoutChoice(d, 'elsewhere', ADA);
    expect(outcomes[0].outcome).toEqual({ kept: 1, lost: true, refused: 1 });
    expect(endingNoticeLines('elsewhere', outcomes[0].outcome, APP_WORDS))
      .toEqual([signedOutElsewhereNotice(APP_WORDS), UNSENT_KEPT_ADDENDUM, UNSENT_LOST_ADDENDUM]);
  });
  it('elsewhere with every hold written and nothing else unsent: the kept line only', () => {
    expect(endingNoticeLines('elsewhere', outcomeOf(TWO, { written: ['p1', 'p2'], refused: [] }), APP_WORDS))
      .toEqual([signedOutElsewhereNotice(APP_WORDS), UNSENT_KEPT_ADDENDUM]);
  });
  it('nothing unsent: the bare notice; a change of person: none', () => {
    expect(endingNoticeLines('elsewhere', outcomeOf(EMPTY, { written: [], refused: [] }), APP_WORDS))
      .toEqual([signedOutElsewhereNotice(APP_WORDS)]);
    expect(endingNoticeLines('person', { kept: 0, lost: true, refused: 1 }, APP_WORDS)).toEqual([]);
  });
});

describe('D7: a hold the person chose to keep, and storage refused, is named', () => {
  it('by choice, Keep, the hold refused: the lost line in the notices slot; the announcement as before', async () => {
    const d = deps({
      snapshot: vi.fn(() => HELD),
      ask: vi.fn(async () => 'keep' as const),
      keepHolds: vi.fn(() => ({ written: [], refused: ['p1'] })),
    });
    await endByChoice(d, ADA);
    expect(outcomes[0]).toEqual({ kind: 'choice', outcome: { kept: 0, lost: true, refused: 1 } });
    expect(endingNoticeLines('choice', outcomes[0].outcome, APP_WORDS)).toEqual([UNSENT_LOST_ADDENDUM]);
    expect(endingAnnouncement('choice', APP_WORDS)).toBe(signedOutAnnouncement(APP_WORDS));
  });
  it('by choice, Keep, the hold written: no notice', async () => {
    const d = deps({ snapshot: vi.fn(() => HELD), ask: vi.fn(async () => 'keep' as const) });
    await endByChoice(d, ADA);
    expect(endingNoticeLines('choice', outcomes[0].outcome, APP_WORDS)).toEqual([]);
  });
  it('by choice, "Sign out anyway": the question already named the loss, so no notice repeats it', async () => {
    const d = deps({ snapshot: vi.fn(() => HELD), ask: vi.fn(async () => 'anyway' as const) });
    await endByChoice(d, ADA);
    expect(endingNoticeLines('choice', outcomes[0].outcome, APP_WORDS)).toEqual([]);
    expect(endingAnnouncement('terms', APP_WORDS)).toBeNull();
  });
});
