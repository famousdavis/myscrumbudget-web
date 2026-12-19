// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What opens the move (v0.50.0 item 3, M6b; ACCOUNT-CONTRACT §5, §7.2, §7.4, §11.1): the Account dialog's candidates line
 * and "Review…", the notices slot's places 6 (the moved line, signed out) and 7 (the candidates line, signed in, Projects
 * only), and the offer host, which opens the dialog on the offer request only for the signed-in person and only while the
 * switch gate is open. The session, the gate and the account repository are doubles; the candidates are built by the
 * real `loadCandidates` from this browser's storage and the double's server rows.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Project } from '@/types/domain';

const h = vi.hoisted(() => ({
  session: { status: 'signedIn', user: { uid: 'ada', displayName: 'Ada Lovelace', email: 'ada@example.com' } as null | { uid: string; displayName: string; email: string }, generation: 1, restoreTimedOut: false, ending: null as string | null, nullDuringEnding: false },
  closed: false,
  pathname: '/',
  listeners: new Set<() => void>(),
  reads: 0,
}));
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  useSession: () => h.session,
  useGate: () => ({ closed: h.closed }),
  getSessionStore: () => ({ getState: () => h.session, subscribe: (l: () => void) => { h.listeners.add(l); return () => { h.listeners.delete(l); }; } }),
  isCurrentSessionUid: (uid: string) => h.session.status === 'signedIn' && h.session.user?.uid === uid,
}));
vi.mock('next/navigation', () => ({ usePathname: () => h.pathname }));
vi.mock('@/lib/storage/firestoreRepo', () => ({
  createFirestoreRepository: () => ({ readMoveRows: async () => { h.reads += 1; return []; } }),
}));
vi.mock('@/components/AuthProvider', () => ({ useAuth: () => ({ firebaseAvailable: true, signOut: async () => {} }) }));
vi.mock('@/hooks/useSignInWithTosGate', () => ({
  useSignInWithTosGate: () => ({ handleSignIn: () => {}, showTosModal: false, handleTosAccepted: () => {}, handleTosCancel: () => {}, signInError: null, signingIn: null }),
}));

import {
  CandidatesLineNotice, MoveCandidatesSource, MovedLineNotice, MoveOfferHost,
} from '@/features/account/components/MoveSurfaces';
import { AccountDialog } from '@/features/account/components/AccountDialog';
import { clearOfferRequest, getOfferRequest, requestOffer, resetOfferForTests } from '@/features/account/lib/offer';
import { resetMoveForTests, readDismissed } from '@/features/account/lib/move';
import { ACCT } from '@/features/account/lib/keys';

function project(id: string, name: string): Project {
  return {
    id, name, startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1',
    reforecasts: [{ id: 'rf1', name: 'Baseline', createdAt: '2026-01-02T00:00:00Z', reforecastDate: '2026-01-02',
      startDate: '2026-01-01', endDate: '2026-06-30', assignments: [], allocations: [], productivityWindows: [],
      actualCost: 0, baselineBudget: 1 }],
  } as Project;
}
const signedIn = () => Object.assign(h.session, { status: 'signedIn', user: { uid: 'ada', displayName: 'Ada Lovelace', email: 'ada@example.com' } });
const signedOut = () => Object.assign(h.session, { status: 'signedOut', user: null });

beforeEach(() => {
  cleanup();
  localStorage.clear();
  resetMoveForTests();
  resetOfferForTests();
  signedIn();
  h.closed = false;
  h.pathname = '/';
  h.reads = 0;
});

describe('the candidates line (place 7) and the Account dialog\'s line (§5, §7.2)', () => {
  it('signed in on Projects with two candidates: the count, Review… and "Don\'t show again for these"', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Plan'), project('p2', 'Pilot')]));
    render(<><MoveCandidatesSource /><CandidatesLineNotice /></>);
    expect(await screen.findByText("This browser has 2 projects that aren't in your account.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review…' }));
    expect(getOfferRequest()).toEqual({ uid: 'ada', reason: 'review' });
  });

  it('"Don\'t show again for these" dismisses them for this account; the line goes', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Plan')]));
    render(<><MoveCandidatesSource /><CandidatesLineNotice /></>);
    fireEvent.click(await screen.findByRole('button', { name: "Don't show again for these" }));
    await waitFor(() => expect(document.querySelector('[data-msb="candidates-line"]')).toBeNull());
    expect([...readDismissed(localStorage, 'ada')]).toEqual(['p1']);
  });

  it('not on another page, not signed out, and not while the switch gate is closed (no read then)', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Plan')]));
    h.pathname = '/team';
    render(<><MoveCandidatesSource /><CandidatesLineNotice /></>);
    await waitFor(() => expect(h.reads).toBe(1));
    expect(document.querySelector('[data-msb="candidates-line"]'), 'Projects only').toBeNull();
    cleanup();
    h.pathname = '/';
    h.closed = true;
    h.reads = 0;
    render(<><MoveCandidatesSource /><CandidatesLineNotice /></>);
    await act(async () => { await Promise.resolve(); });
    expect(h.reads, 'nothing reads the account while the gate is closed').toBe(0);
    expect(document.querySelector('[data-msb="candidates-line"]')).toBeNull();
    cleanup();
    h.closed = false;
    signedOut();
    h.reads = 0;
    render(<><MoveCandidatesSource /><CandidatesLineNotice /></>);
    await act(async () => { await Promise.resolve(); });
    expect(h.reads, 'signed out: no account read').toBe(0);
    expect(document.querySelector('[data-msb="candidates-line"]')).toBeNull();
  });

  it('the Account dialog: the count and Review…, which opens the offer and closes the dialog', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Plan')]));
    const onClose = vi.fn();
    render(<><MoveCandidatesSource /><AccountDialog onClose={onClose} /></>);
    expect(await screen.findByText(/This browser has 1 project that isn't in your account\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review…' }));
    expect(getOfferRequest()).toEqual({ uid: 'ada', reason: 'review' });
    expect(onClose).toHaveBeenCalled();
  });

  it('the Account dialog with only dismissed candidates: Review… alone, no count', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Plan')]));
    localStorage.setItem('msb:acct:dismissed:ada', JSON.stringify(['p1']));
    render(<><MoveCandidatesSource /><AccountDialog onClose={() => {}} /></>);
    expect(await screen.findByRole('button', { name: 'Review…' })).toBeInTheDocument();
    expect(screen.queryByText(/This browser has/)).toBeNull();
  });
});

describe('the moved line (place 6, §7.4)', () => {
  it('signed out: "‹N› projects were moved from this browser into an account on ‹date›." and Got it removes it', async () => {
    signedOut();
    localStorage.setItem(ACCT.movedLine, JSON.stringify({ n: 2, at: '2026-12-18' }));
    render(<MovedLineNotice />);
    expect(await screen.findByText('2 projects were moved from this browser into an account on Dec 18, 2026.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByText(/were moved from this browser/)).toBeNull();
    expect(localStorage.getItem(ACCT.movedLine)).toBeNull();
  });

  it('signed in: not shown', async () => {
    localStorage.setItem(ACCT.movedLine, JSON.stringify({ n: 1, at: '2026-12-18' }));
    render(<MovedLineNotice />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/moved from this browser/)).toBeNull();
    expect(localStorage.getItem(ACCT.movedLine), 'kept for the next signed-out page').not.toBeNull();
  });
});

describe('the offer host (§7.2)', () => {
  it('opens the dialog on the request for the signed-in person, and the request clears when it closes', async () => {
    localStorage.setItem('msb:projects', JSON.stringify([project('p1', 'Plan')]));
    render(<MoveOfferHost />);
    expect(document.querySelector('[data-msb="move"]')).toBeNull();
    act(() => { requestOffer('ada', 'interactive'); });
    expect(await screen.findByRole('heading', { name: 'Move Projects into Your Account' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(getOfferRequest()).toBeNull();
    expect(document.querySelector('[data-msb="move"]')).toBeNull();
  });

  it('never for another person, and not while the switch gate is closed', async () => {
    render(<MoveOfferHost />);
    act(() => { requestOffer('bea', 'interactive'); });
    expect(document.querySelector('[data-msb="move"]'), 'another person\'s request').toBeNull();
    act(() => { clearOfferRequest(); });
    cleanup();
    h.closed = true;
    render(<MoveOfferHost />);
    act(() => { requestOffer('ada', 'interactive'); });
    expect(document.querySelector('[data-msb="move"]'), 'the gate is closed').toBeNull();
  });
});

describe('the notices slot\'s order (§11.1)', () => {
  it('the caution (5), then the moved line (6), then the candidates line (7), last in the slot', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/AppShell.tsx'), 'utf8');
    const slot = src.slice(src.indexOf('data-sf="notices"'), src.indexOf('</div>', src.indexOf('<CandidatesLineNotice')));
    const at = (s: string) => slot.indexOf(s);
    expect(at('<EndingNotices />')).toBeGreaterThan(0);
    expect(at('<LocalStorageWarningBanner />')).toBeGreaterThan(at('<EndingNotices />'));
    expect(at('<MovedLineNotice />')).toBeGreaterThan(at('<LocalStorageWarningBanner />'));
    expect(at('<CandidatesLineNotice />')).toBeGreaterThan(at('<MovedLineNotice />'));
  });
});
