// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The endings' order (the SPEC's §8; E2 for the change of person; B7; B14). Every step is a recorder, so the order is
 * the assertion. The page-level halves (B2's draft in the hold, T6's landing on Projects) are the wiring's tests.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSessionStore, type SessionUser, type SessionStore } from '../lib/session';
import { endByChoice, endWithoutChoice, changePerson, type EndingDeps, type EndingSnapshot } from '../lib/endings';
import { resetFirstReportForTests } from '../lib/firstReport';

const V = '10-26-2026';
const ADA: SessionUser = { uid: 'ada', displayName: 'Ada', email: 'ada@example.com' };
const BOB: SessionUser = { uid: 'bob', displayName: 'Bob', email: 'bob@example.com' };
const EMPTY: EndingSnapshot = { holds: [], unholdable: false, lost: [] };
const HELD: EndingSnapshot = {
  holds: [{ sourceId: 'p1', name: 'Lantern', shared: false, project: { id: 'p1' } }], unholdable: false, lost: [],
};

let log: string[];
let store: SessionStore;

function deps(over: Partial<EndingDeps> = {}): EndingDeps {
  const step = (name: string) => vi.fn(() => { log.push(name); });
  const astep = (name: string) => vi.fn(async () => { log.push(name); });
  return {
    store,
    blur: astep('blur'),
    flush: astep('flush'),
    snapshot: vi.fn(() => { log.push('snapshot'); return EMPTY; }),
    pageUsesBrowser: () => false,
    flushBrowserSaves: astep('flushBrowserSaves'),
    closeWriteTarget: step('closeWriteTarget'),
    stopListeners: step('stopListeners'),
    replaceFirestore: step('replaceFirestore'),
    navigateHome: step('navigateHome'),
    signOut: astep('signOut'),
    keepHolds: vi.fn((_uid: string, holds: unknown[]) => { log.push(`keepHolds:${holds.length}`); }),
    ask: vi.fn(async () => { log.push('ask'); return 'anyway' as const; }),
    clearInviteToken: step('clearInviteToken'),
    notify: vi.fn((kind: string) => { log.push(`notify:${kind}`); }),
    ...over,
  };
}

beforeEach(async () => {
  localStorage.clear();
  resetFirstReportForTests();
  log = [];
  localStorage.setItem('spert_tos_accepted_version', V);
  store = createSessionStore({ storage: localStorage, firebaseConfigured: true, tosVersion: V,
    readAcceptance: async () => V });
  await store.report(ADA, { interactive: true });
  localStorage.setItem('msb:acct:session:ada', '[]');
});

describe('§8.1 by choice', () => {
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
    expect(log).toEqual(['blur', 'snapshot', 'closeWriteTarget', 'stopListeners', 'replaceFirestore', 'navigateHome',
      'signOut', 'notify:terms']);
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
