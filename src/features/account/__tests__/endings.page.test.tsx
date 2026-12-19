// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The endings, wired (W4; the SPEC's §8): the real `AuthProvider`, session store, `endings.ts` with `endingSteps.ts`, the
 * switch gate, `RepositoryProvider` and `AppShell`. Firebase auth, the account and the router are fakes; this browser's
 * repository is the real one. The page registers what an open project page registers: a holdable queue (§9), an
 * unholdable one (Settings' thresholds) and a draft field that commits on blur.
 *
 * It carries every "moved to E-P" row of `DELETED-TESTS.md` W4 (`signOutCleanup.test.ts`'s cases), by the names written
 * there, plus the page halves: D2, D4, D7, B2, B7, B14 and T6/E2.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const nav = vi.hoisted(() => ({
  path: '/projects/p1',
  listeners: new Set<() => void>(),
  replaces: [] as string[],
  set(p: string) { nav.path = p; for (const l of nav.listeners) l(); },
}));
vi.mock('next/navigation', async () => {
  const React = await import('react');
  return {
    usePathname: () => React.useSyncExternalStore(
      (l: () => void) => { nav.listeners.add(l); return () => { nav.listeners.delete(l); }; },
      () => nav.path, () => nav.path,
    ),
    useRouter: () => ROUTER,
  };
});
const ROUTER = {
  push: () => {},
  replace: (href: string) => {
    nav.replaces.push(href);
    void import('react').then((React) => React.startTransition(() => nav.set(href)));
  },
};
vi.mock('next/link', () => ({
  default: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
}));
vi.mock('@/hooks/useInvitationLanding', () => ({
  INVITE_SESSION_KEY: 'msb:invite-session',
  useInvitationLanding: () => ({ state: 'idle', claimedNames: [], claimedElsewhereApps: [], failureMessage: null, dismiss: () => {} }),
}));
vi.mock('@/hooks/useCloudSync', () => ({ useCloudSync: () => {} })); // held by useCloudSync.test.ts

const h = vi.hoisted(() => ({
  listener: null as ((u: unknown) => void) | null,
  noFirstReport: false,
  auth: { currentUser: null as unknown, authStateReady: async () => {} },
  record: 'current' as 'current' | 'old',
  signOutRejects: false,
  atSignOut: [] as Array<{ closed: boolean; status: string; hint: string | null; replaced: boolean }>,
  replaceFirestore: vi.fn(),
  toasts: [] as string[],
  account: { reads: 0, writes: [] as string[] },
}));
vi.mock('@/lib/firebase/config', () => ({
  app: {}, db: {}, functions: null, isFirebaseAvailable: true, auth: h.auth, replaceFirestore: h.replaceFirestore,
}));
vi.mock('@/lib/firebase/auth', () => ({
  subscribeToAuth: (cb: (u: unknown) => void) => {
    h.listener = cb;
    if (!h.noFirstReport) queueMicrotask(() => cb(null)); // Firebase's first report: nobody
    return () => { h.listener = null; };
  },
  signInWithGoogle: vi.fn(),
  signInWithMicrosoft: vi.fn(),
}));
vi.mock('firebase/auth', async () => {
  const { getSessionStore, getSwitchGate } = await import('@/features/account/lib/sessionRuntime');
  return {
    // As the SDK does: the listener hears null before signOut() resolves.
    signOut: async () => {
      h.atSignOut.push({
        closed: getSwitchGate().getState().closed, status: getSessionStore().getState().status,
        hint: localStorage.getItem('msb:acct:hint'), replaced: nav.replaces.includes('/'),
      });
      if (h.signOutRejects) throw Object.assign(new Error('network'), { code: 'auth/network-request-failed' });
      h.auth.currentUser = null;
      h.listener?.(null);
    },
  };
});
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, c: string, id: string) => ({ path: `${c}/${id}` }),
  getDoc: async () => ({ exists: () => false, data: () => undefined }),
  getDocFromServer: async () => {
    const { TOS_VERSION: current } = await import('@/lib/tos/tosConstants');
    return { exists: () => true, data: () => ({ tosVersion: h.record === 'current' ? current : 'an older edition' }) };
  },
  setDoc: async () => {},
  serverTimestamp: () => ({}),
  runTransaction: vi.fn(),
}));
vi.mock('@/lib/firebase/accountAttribution', () => ({ fillAccountAttributionIfEmpty: vi.fn() }));
vi.mock('@/lib/firebase/profileWrites', () => ({
  writeSpertsuiteProfile: vi.fn().mockResolvedValue(undefined),
  writeMyscrumbudgetProfile: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/firebase/claimPendingInvitations', () => ({ claimPendingInvitationsAndNotify: vi.fn() }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (m: string) => { h.toasts.push(m); } }),
  addToastGlobal: (m: string) => { h.toasts.push(m); },
}));
vi.mock('@/lib/storage/firestoreRepo', () => ({
  createFirestoreRepository: () => new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'then') return undefined;
      if (prop === 'getProjects') return () => { h.account.reads++; return Promise.resolve([]); };
      if (String(prop).startsWith('get')) return () => Promise.resolve(null);
      // The move's two server reads (item 3): reads, not writes. `readMoveRows` is the candidates' read, which runs
      // once a session is settled and the gate is open (MoveCandidatesSource).
      if (prop === 'readMoveRows') return () => Promise.resolve([]);
      if (prop === 'existsOnServer') return () => Promise.resolve('unknown');
      return () => { h.account.writes.push(String(prop)); return Promise.resolve(); };
    },
  }),
}));

import { AuthProvider, useAuth } from '@/components/AuthProvider';
import { Shell } from '@/components/__tests__/shellTestHarness';
import { useRepository } from '@/components/RepositoryProvider';
import { resetRepositoryProviderForTests } from '@/components/RepositoryProvider';
import {
  INVITE_SESSION_KEY, getSessionStore, getSwitchGate, resetSessionRuntimeForTests,
} from '@/features/account/lib/sessionRuntime';
import { resetEndingStepsForTests } from '@/features/account/lib/endingSteps';
import { INVITE_SESSION_KEY as LANDING_INVITE_KEY } from '@/hooks/useInvitationLanding';
import { register, registerHoldable, cancelAll, lostSaves, takeLostAtEnding } from '@/lib/storage/pendingSaveRegistry';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';
import { TOS_VERSION } from '@/lib/tos/tosConstants';
import { ACCT, TOS_KEY, sessionKey } from '@/features/account/lib/keys';
import {
  SIGN_OUT_ANYWAY, KEEP_AND_SIGN_OUT, STAY_SIGNED_IN, UNSENT_KEPT_ADDENDUM, UNSENT_LOST_ADDENDUM, UNSENT_PROMPT,
  signedOutAnnouncement, signedOutElsewhereNotice, termsSignOutNotice,
} from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';

type Kind = 'choice' | 'terms' | 'elsewhere' | 'person';
const user = (uid: string) => ({ uid, displayName: uid, email: `${uid}@example.com`, providerData: [{ providerId: 'google.com' }] });
const ADA = user('ada');
const BOB = user('bob');

/** What the page registers (§9): a holdable queue, an unholdable one, a draft field. */
const w = {
  holdUnsent: false,
  otherUnsent: false,
  project: { id: 'p1', name: 'One' } as Record<string, unknown>,
  log: [] as string[],
  flushNever: false,
  flushWrites: null as string | null,
};
function Work() {
  useEffect(() => {
    const holdProbe = () => w.holdUnsent;
    const offA = register(
      () => { w.log.push('cancel'); },
      async () => {
        w.log.push(`flush:${getSwitchGate().getState().closed ? 'closed' : 'open'}`);
        if (w.flushNever) await new Promise(() => {});
        if (w.flushWrites !== null) { localStorage.setItem('msb:settings', w.flushWrites); w.holdUnsent = false; }
      },
      holdProbe,
    );
    const offB = register(() => {}, async () => {}, () => w.otherUnsent);
    const offH = registerHoldable({
      isUnsent: holdProbe,
      hold: () => ({ sourceId: 'p1', name: 'One', shared: false, project: { ...w.project } }),
    });
    return () => { offA(); offB(); offH(); };
  }, []);
  const { isCloud } = useRepository();
  return (
    <>
      <p data-testid="page" data-cloud={String(isCloud)}>page</p>
      <input aria-label="draft" onBlur={(e) => {
        if (e.target.value) { w.project = { ...w.project, draft: e.target.value }; w.holdUnsent = true; }
      }} />
    </>
  );
}
function SignOutButton() {
  const { signOut } = useAuth();
  return <button type="button" onClick={() => { void signOut(); }}>test sign out</button>;
}

const flush = () => act(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); });
const report = async (u: unknown) => { await act(async () => { h.auth.currentUser = u; h.listener?.(u); }); await flush(); };
const signOutByChoice = async () => { fireEvent.click(screen.getByText('test sign out')); await flush(); };

/** The keys I4 / T2 say no ending touches. */
const KEPT_KEYS = [
  'msb:projects', 'msb:settings', 'msb:teamPool', 'msb:acct:attribution', 'msb:acct:ratesReviewed',
  'msb:changeLog', 'msb:originRef', 'msb-workspace-id', 'msb:theme', 'msb:suppressLocalStorageWarning',
] as const;
function seedBrowser(): void {
  localStorage.setItem('msb:projects', JSON.stringify([{ id: 'b1', name: 'Browser project' }]));
  localStorage.setItem('msb:settings', JSON.stringify({ laborRates: [{ role: 'Analyst', hourlyRate: 90 }] }));
  localStorage.setItem('msb:teamPool', JSON.stringify([{ id: 'm1', name: 'Ann', role: 'Analyst' }]));
  localStorage.setItem('msb:acct:attribution', JSON.stringify({ name: 'Ada', id: 'A1' }));
  localStorage.setItem('msb:acct:ratesReviewed', '1');
  localStorage.setItem('msb:changeLog', JSON.stringify([{ t: 1, op: 'add', entity: 'project' }]));
  localStorage.setItem('msb:originRef', 'ws-123');
  localStorage.setItem('msb-workspace-id', 'ws-123');
  localStorage.setItem('msb:theme', 'dark');
  localStorage.setItem('msb:suppressLocalStorageWarning', 'true');
}
const keptValues = () => KEPT_KEYS.map((k) => [k, localStorage.getItem(k)] as const);

async function mount(): Promise<void> {
  render(<AuthProvider><Shell><SignOutButton /><Work /></Shell></AuthProvider>);
  await flush();
}

/** Starts in the state each ending needs, then ends it. Terms: a late settle with no hint, the record outdated. */
async function startFor(kind: Kind): Promise<void> {
  if (kind === 'terms') {
    localStorage.setItem(TOS_KEY, 'an older edition');
    h.record = 'old';
    h.noFirstReport = true; // Firebase's first report is Ada herself (end('terms')), not a null that settles signed out
    await mount();
    return;
  }
  // Ada settled by a restore with the hint, on her project page (W5: a settle with no hint is a late settle, which
  // runs §4.6's in-place steps and would send the page to / before the ending under test).
  localStorage.setItem(TOS_KEY, TOS_VERSION);
  localStorage.setItem('msb:acct:hint', '1');
  h.noFirstReport = true; // Firebase's first report is Ada herself
  await mount();
  await report(ADA);
  expect(getSessionStore().getState().status, 'precondition: Ada is settled').toBe('signedIn');
  expect(nav.replaces, 'precondition: a restore keeps the URL').toEqual([]);
}
async function end(kind: Kind): Promise<void> {
  if (kind === 'choice') await signOutByChoice();
  else if (kind === 'terms') await report(ADA);
  else if (kind === 'elsewhere') await report(null);
  else await report(BOB);
}

let reloads = 0;
const realLocation = window.location;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetSessionRuntimeForTests();
  resetRepositoryProviderForTests();
  resetEndingStepsForTests();
  cancelAll();
  nav.path = '/projects/p1';
  nav.listeners.clear();
  nav.replaces = [];
  h.listener = null;
  h.noFirstReport = false;
  h.auth.currentUser = null;
  h.record = 'current';
  h.signOutRejects = false;
  h.atSignOut = [];
  h.replaceFirestore.mockClear();
  h.toasts = [];
  h.account = { reads: 0, writes: [] };
  w.holdUnsent = false;
  w.otherUnsent = false;
  w.project = { id: 'p1', name: 'One' };
  w.log = [];
  w.flushNever = false;
  w.flushWrites = null;
  reloads = 0;
  // T9's recorder: no ending and no sign-in reloads the page.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, reload: () => { reloads++; } },
  });
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

const KINDS: Kind[] = ['choice', 'terms', 'elsewhere', 'person'];

describe('the endings in the page (W4; DELETED-TESTS W4 rows)', () => {
  it('the invite key is the landing hook\'s (the ending clears the token the landing stored)', () => {
    expect(INVITE_SESSION_KEY).toBe(LANDING_INVITE_KEY);
  });

  it.each(KINDS)('each ending leaves this browser\'s three stores, attribution, rates reviewed and per-device keys byte-identical (T2): %s', async (kind) => {
    seedBrowser();
    await startFor(kind);
    const before = keptValues();
    expect(before.every(([, v]) => v !== null), 'precondition: every kept key is seeded').toBe(true);
    await end(kind);
    expect(keptValues()).toEqual(before);
  });

  it.each(['choice', 'terms', 'elsewhere'] as const)('by choice clears the invite token; Terms and elsewhere keep it: %s', async (kind) => {
    sessionStorage.setItem(INVITE_SESSION_KEY, 'tok');
    await startFor(kind);
    await end(kind);
    expect(sessionStorage.getItem(INVITE_SESSION_KEY)).toBe(kind === 'choice' ? null : 'tok');
  });

  it.each(KINDS)('every ending but a change of person removes the stored acceptance; a change of person keeps it: %s', async (kind) => {
    await startFor(kind);
    expect(localStorage.getItem(TOS_KEY), 'precondition').not.toBeNull();
    await end(kind);
    expect(localStorage.getItem(TOS_KEY)).toBe(kind === 'person' ? TOS_VERSION : null);
  });

  it('an ending removes session:{uid} and the hint', async () => {
    await startFor('elsewhere');
    localStorage.setItem(sessionKey('ada'), JSON.stringify([{ t: 1, op: 'add' }]));
    expect(localStorage.getItem(ACCT.hint), 'precondition: the settle wrote the hint').toBe('1');
    await end('elsewhere');
    expect(localStorage.getItem(sessionKey('ada'))).toBeNull();
    expect(localStorage.getItem(ACCT.hint)).toBeNull();
  });

  it.each(KINDS)('no ending writes msb:storageMode: %s', async (kind) => {
    await startFor(kind);
    const set = vi.spyOn(Storage.prototype, 'setItem');
    await end(kind);
    expect(set.mock.calls.filter(([k]) => k === 'msb:storageMode')).toEqual([]);
    expect(localStorage.getItem('msb:storageMode')).toBeNull();
    set.mockRestore();
  });

  it('signOut is the last step; the write target is closed before it', async () => {
    await startFor('choice');
    await end('choice');
    expect(h.atSignOut).toEqual([{ closed: true, status: 'signedOut', hint: null, replaced: true }]);
    expect(h.replaceFirestore).toHaveBeenCalledTimes(1);
  });

  it('a threshold typed just before Sign out is saved before the write target closes', async () => {
    await startFor('choice');
    w.holdUnsent = true;
    w.flushWrites = '{"trafficLightThresholds":{"amberPercent":9}}';
    await end('choice');
    expect(w.log[0]).toBe('flush:open');
    expect(w.log.indexOf('flush:open')).toBeLessThan(w.log.indexOf('cancel'));
    expect(screen.queryByText(UNSENT_PROMPT), 'it landed, so nothing is asked').toBeNull();
  });

  it('Terms on a late settle, on a page writing to this browser: its waiting save lands in msb:settings first (B14)', async () => {
    // DELETED-TESTS row 13 named this "elsewhere, …"; by SPEC §8 step 2 only a Terms ending reached before any settle
    // has a page writing to this browser (corrected in DELETED-TESTS.md by Build-ACCT-MSB5).
    await startFor('terms');
    w.holdUnsent = true;
    w.flushWrites = '{"waiting":"value"}';
    await end('terms');
    expect(localStorage.getItem('msb:settings')).toBe('{"waiting":"value"}');
    expect(w.log.indexOf('flush:open')).toBeGreaterThanOrEqual(0);
    expect(w.log.indexOf('flush:open')).toBeLessThan(w.log.indexOf('cancel'));
  });

  it('elsewhere sends nothing to the account', async () => {
    await startFor('elsewhere');
    w.otherUnsent = true;
    h.account.writes = [];
    await end('elsewhere');
    expect(h.account.writes).toEqual([]);
    expect(w.log.filter((l) => l.startsWith('flush'))).toEqual([]); // contract §8.3: no flush
  });

  it('by choice waits at most 5 s for a save that never lands, then asks', async () => {
    await startFor('choice');
    w.holdUnsent = true;
    w.flushNever = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByText('test sign out'));
      await act(async () => { await vi.advanceTimersByTimeAsync(4900); });
      expect(screen.queryByText(UNSENT_PROMPT), 'not before 5 s').toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(screen.getByText(UNSENT_PROMPT)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });

  it('by choice with a save that never lands: after the 5 s question and Sign out anyway, the kept keys are byte-identical (DELETED-TESTS W4 #6(i))', async () => {
    seedBrowser();
    await startFor('choice');
    const before = keptValues();
    expect(before.every(([, v]) => v !== null), 'precondition: every kept key is seeded').toBe(true);
    w.holdUnsent = true;
    w.flushNever = true;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByText('test sign out'));
      await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
      expect(screen.getByText(UNSENT_PROMPT), 'precondition: the flush ran out and the question is up').toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    fireEvent.click(screen.getByText(SIGN_OUT_ANYWAY));
    await flush();
    expect(h.atSignOut, 'the ending ran to the end').toHaveLength(1);
    expect(keptValues()).toEqual(before);
  });

  it('a signOut that rejects still leaves the page signed out on this browser\'s data', async () => {
    await startFor('choice');
    h.signOutRejects = true;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await end('choice');
    await flush();
    expect(getSessionStore().getState().status).toBe('signedOut');
    expect(localStorage.getItem(TOS_KEY)).toBeNull();
    expect(localStorage.getItem(ACCT.hint)).toBeNull();
    expect(screen.getByTestId('page').dataset.cloud).toBe('false');
    expect(document.querySelector('[data-msb="ending-announcement"]')!.textContent).toBe(signedOutAnnouncement(APP_WORDS));
  });

  it('a second Sign out while an ending runs does nothing', async () => {
    await startFor('choice');
    w.otherUnsent = true;
    await end('choice');
    expect(screen.getAllByText(UNSENT_PROMPT)).toHaveLength(1);
    await signOutByChoice();
    expect(screen.getAllByText(UNSENT_PROMPT)).toHaveLength(1);
    fireEvent.click(screen.getByText(SIGN_OUT_ANYWAY));
    await flush();
    expect(h.atSignOut).toHaveLength(1);
  });

  it.each(KINDS)('T9: no ending and no sign-in reloads the page (window.location replaced by a recorder): %s', async (kind) => {
    await startFor(kind); // every kind but Terms signs Ada in first
    await end(kind);
    expect(getSessionStore().getState().ending, 'the ending ran to its end').toBeNull();
    expect(reloads).toBe(0);
  });
});

describe('the endings\' holds and notices in the page (D2, D4, D7, B2, B7, T6/E2)', () => {
  const heldRecords = (uid: string) => Object.keys(localStorage).filter((k) => k.startsWith(`msb:acct:unsent:${uid}:`));
  const notice = () => [...document.querySelectorAll('[data-msb="ending-notice"] p')].map((p) => p.textContent);

  it('D2: Terms keeps the hold, and its notice has no kept line', async () => {
    await startFor('terms');
    w.holdUnsent = true;
    await end('terms');
    expect(heldRecords('ada')).toHaveLength(1);
    expect(notice()).toEqual([termsSignOutNotice(APP_WORDS)]);
  });

  it('D4: a hold storage refuses is named lost, with no kept line', async () => {
    await startFor('elsewhere');
    w.holdUnsent = true;
    const real = Storage.prototype.setItem;
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('msb:acct:unsent:')) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    });
    await end('elsewhere');
    set.mockRestore();
    expect(heldRecords('ada')).toEqual([]);
    expect(notice()).toEqual([`${signedOutElsewhereNotice(APP_WORDS)} ${UNSENT_LOST_ADDENDUM}`]);
    expect(notice()[0]).not.toContain(UNSENT_KEPT_ADDENDUM);
  });

  it('D7: by choice, Keep, and storage refuses: the lost line', async () => {
    await startFor('choice');
    w.holdUnsent = true;
    await end('choice');
    expect(screen.getByText(KEEP_AND_SIGN_OUT)).toBeInTheDocument();
    const real = Storage.prototype.setItem;
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('msb:acct:unsent:')) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, k, v);
    });
    fireEvent.click(screen.getByText(KEEP_AND_SIGN_OUT));
    await flush();
    set.mockRestore();
    expect(notice()).toEqual([UNSENT_LOST_ADDENDUM]);
    expect(h.atSignOut).toHaveLength(1);
  });

  it('by choice, Keep: the hold is written, and Stay signed in withdraws the ending', async () => {
    await startFor('choice');
    w.holdUnsent = true;
    await end('choice');
    fireEvent.click(screen.getByText(STAY_SIGNED_IN));
    await flush();
    expect(getSessionStore().getState().status).toBe('signedIn');
    expect(h.atSignOut).toEqual([]);
    await end('choice');
    fireEvent.click(screen.getByText(KEEP_AND_SIGN_OUT));
    await flush();
    expect(heldRecords('ada')).toHaveLength(1);
    expect(notice()).toEqual([]);
  });

  it('B2: a draft in a focused field is in the hold; the thresholds are named lost; no toast', async () => {
    await startFor('elsewhere');
    w.otherUnsent = true;
    const draft = screen.getByLabelText('draft');
    draft.focus();
    fireEvent.change(draft, { target: { value: 'typed, not yet committed' } });
    await end('elsewhere');
    const records = heldRecords('ada');
    expect(records).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(records[0])!).project.draft).toBe('typed, not yet committed');
    expect(notice()).toEqual([`${signedOutElsewhereNotice(APP_WORDS)} ${UNSENT_KEPT_ADDENDUM} ${UNSENT_LOST_ADDENDUM}`]);
    expect(h.toasts).toEqual([]);
  });

  it('B7: a null at the question closes it, and the ending continues as elsewhere', async () => {
    await startFor('choice');
    w.holdUnsent = true;
    await end('choice');
    expect(screen.getByText(UNSENT_PROMPT)).toBeInTheDocument();
    await report(null);
    expect(screen.queryByText(UNSENT_PROMPT)).toBeNull();
    expect(heldRecords('ada'), 'continuing as §8.3: held where it can be').toHaveLength(1);
    expect(notice()).toEqual([`${signedOutElsewhereNotice(APP_WORDS)} ${UNSENT_KEPT_ADDENDUM}`]);
    expect(h.atSignOut, 'elsewhere runs no signOut').toEqual([]);
  });

  it('T6/E2: from Ada\'s project page, Bob\'s sign-in lands on Projects; nothing says the project failed or is missing', async () => {
    await startFor('person');
    expect(nav.path).toBe('/projects/p1');
    await end('person');
    expect(nav.replaces).toContain('/');
    expect(nav.path).toBe('/');
    expect(getSessionStore().getState().user?.uid).toBe('bob');
    expect(document.body.textContent).not.toContain('Failed to load project');
    expect(document.body.textContent).not.toContain('Project not found.');
    expect(notice(), 'a change of person shows no notice').toEqual([]);
  });
});

/**
 * F1 (the blind PR reviews' L1, with L8 and P-06; C5): an ending names every lost change of its session. A REAL save
 * queue (`useDebouncedSave`) whose account write the test answers by hand, and the real endings above.
 */
const q = {
  save: null as null | ((v: string) => void),
  flushQueue: null as null | (() => Promise<void>),
  answers: [] as Array<{ resolve: () => void; reject: (e: unknown) => void }>,
};
function RealQueue() {
  const { save, flush: flushQueue } = useDebouncedSave<string>(
    () => new Promise<void>((resolve, reject) => { q.answers.push({ resolve, reject }); }),
    'p9',
  );
  useEffect(() => { q.save = save; q.flushQueue = flushQueue; }, [save, flushQueue]);
  return null;
}
const refusal = () => Object.assign(new Error('denied'), { code: 'permission-denied' });
const offline = () => Object.assign(new Error('offline'), { code: 'unavailable' });

describe('F1: an ending names every lost change of its session (the blind PR reviews\' L1, L8, P-06; C5)', () => {
  const notice = () => [...document.querySelectorAll('[data-msb="ending-notice"] p')].map((p) => p.textContent);
  let quiet: { mockRestore: () => void };
  beforeEach(() => {
    takeLostAtEnding(); // the last test's session ended; its list goes with it
    q.save = null;
    q.flushQueue = null;
    q.answers = [];
    quiet = vi.spyOn(console, 'error').mockImplementation(() => {}); // the queue logs each failed save (never its value)
  });
  afterEach(() => { quiet.mockRestore(); });

  /** One edit sent through the real queue; its write is the test's to answer. */
  async function sendEdit(): Promise<void> {
    render(<RealQueue />);
    await flush();
    await act(async () => { q.save!('edit'); void q.flushQueue!(); });
    expect(q.answers, 'precondition: the edit is in flight').toHaveLength(1);
  }

  it('[FAILS-TODAY] by choice: an edit refused earlier in the session opens the question, which names it lost and offers no Keep', async () => {
    await startFor('choice');
    await sendEdit();
    await act(async () => { q.answers[0].reject(refusal()); });
    await flush();
    expect(lostSaves().map((e) => e.code), 'precondition: recorded lost').toEqual(['permission-denied']);
    await end('choice');
    expect(screen.getByText(UNSENT_PROMPT)).toBeInTheDocument();
    expect(screen.getByText(UNSENT_LOST_ADDENDUM)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: KEEP_AND_SIGN_OUT }), 'nothing holdable is unsent').toBeNull();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
    fireEvent.click(screen.getByText(SIGN_OUT_ANYWAY));
    await flush();
    expect(h.atSignOut, 'the ending ran to the end').toHaveLength(1);
    expect(lostSaves(), 'the ending took the list').toEqual([]);
  });

  it('[FAILS-TODAY] elsewhere: an edit refused earlier in the session is named with the lost line', async () => {
    await startFor('elsewhere');
    await sendEdit();
    await act(async () => { q.answers[0].reject(refusal()); });
    await flush();
    expect(lostSaves(), 'precondition: recorded lost').toHaveLength(1);
    await end('elsewhere');
    expect(notice()).toEqual([`${signedOutElsewhereNotice(APP_WORDS)} ${UNSENT_LOST_ADDENDUM}`]);
  });

  it('[FAILS-TODAY] by choice: a refusal that arrives during the 5 s wait is named in the question', async () => {
    await startFor('choice');
    await sendEdit();
    fireEvent.click(screen.getByText('test sign out'));
    await flush();
    expect(screen.queryByText(UNSENT_PROMPT), 'precondition: the ending waits on the edit in flight').toBeNull();
    expect(h.atSignOut, 'precondition: nothing has ended').toEqual([]);
    await act(async () => { q.answers[0].reject(refusal()); });
    await flush();
    expect(screen.getByText(UNSENT_PROMPT)).toBeInTheDocument();
    expect(screen.getByText(UNSENT_LOST_ADDENDUM)).toBeInTheDocument();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });

  it('[FAILS-TODAY] by choice: the sixth failed retry, given up during the 5 s wait, is named in the question', async () => {
    await startFor('choice');
    await sendEdit();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // The first send and five retries fail offline (the retries 2, 4, 8, 16 and 30 s apart); the sixth retry waits.
      for (let i = 0; i < 6; i++) {
        await act(async () => { q.answers[i].reject(offline()); });
        await act(async () => { await vi.advanceTimersByTimeAsync(i < 5 ? 30_000 : 1); });
      }
      expect(q.answers, 'precondition: six sends, the sixth retry waiting').toHaveLength(6);
      expect(lostSaves(), 'precondition: nothing given up yet').toEqual([]);
      fireEvent.click(screen.getByText('test sign out'));
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
      expect(q.answers, 'precondition: the ending\'s flush sent the waiting retry').toHaveLength(7);
      await act(async () => { q.answers[6].reject(offline()); });
      await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    } finally {
      vi.useRealTimers();
    }
    await flush();
    expect(screen.getByText(UNSENT_PROMPT)).toBeInTheDocument();
    expect(screen.getByText(UNSENT_LOST_ADDENDUM)).toBeInTheDocument();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });

  it('[FAILS-TODAY] "Stay signed in", then the edit unsent at the question is refused: the next ending names it', async () => {
    await startFor('choice');
    await sendEdit();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByText('test sign out'));
      await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
      expect(screen.getByText(UNSENT_PROMPT), 'precondition: the 5 s ran out with the edit in flight').toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    fireEvent.click(screen.getByText(STAY_SIGNED_IN));
    await flush();
    expect(getSessionStore().getState().status, 'precondition: stayed').toBe('signedIn');
    await act(async () => { q.answers[0].reject(refusal()); });
    await flush();
    expect(lostSaves().map((e) => e.code), 'recorded, not dropped as an ended session\'s').toEqual(['permission-denied']);
    await end('choice');
    expect(screen.getByText(UNSENT_PROMPT)).toBeInTheDocument();
    expect(screen.getByText(UNSENT_LOST_ADDENDUM)).toBeInTheDocument();
    expect(h.atSignOut, 'nothing ends while it asks').toEqual([]);
  });

  it('[REGRESSION] a browser save lost while signed out is not named at the next account ending: a settle starts the list', async () => {
    localStorage.setItem(TOS_KEY, TOS_VERSION);
    await mount(); // Firebase's first report is nobody: signed out, on this browser
    expect(getSessionStore().getState().status, 'precondition: signed out').toBe('signedOut');
    await sendEdit();
    await act(async () => { q.answers[0].reject(Object.assign(new Error('full'), { name: 'StorageQuotaError' })); });
    await flush();
    expect(lostSaves().map((e) => e.code), 'precondition: recorded while signed out').toEqual(['StorageQuotaError']);
    await report(ADA); // Ada signs in here
    expect(getSessionStore().getState().status, 'precondition: Ada is settled').toBe('signedIn');
    await end('choice');
    expect(screen.queryByText(UNSENT_PROMPT), 'nothing of Ada\'s session is unsent or lost').toBeNull();
    expect(h.atSignOut, 'the ending ran to the end').toHaveLength(1);
  });

  it('[REGRESSION] a Terms ending settles nobody: a browser save lost before it, signed out, is not named', async () => {
    await startFor('terms');
    await sendEdit();
    await act(async () => { q.answers[0].reject(Object.assign(new Error('full'), { name: 'StorageQuotaError' })); });
    await flush();
    expect(lostSaves().map((e) => e.code), 'precondition: recorded while signed out').toEqual(['StorageQuotaError']);
    await end('terms');
    expect(notice()).toEqual([termsSignOutNotice(APP_WORDS)]);
  });
});
