// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import type { Repository } from '@/lib/storage/repository';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { DONT_SHOW_AGAIN, GOT_IT, REVIEW, candidatesText, movedLine } from '@/lib/spert-account';
import { formatDateMedium } from '@/lib/utils/format';
import { APP_WORDS } from '@/features/account/lib/words';
import { useGate, useSession } from '@/features/account/lib/sessionRuntime';
import { ACCT } from '@/features/account/lib/keys';
import type { Candidates } from '@/features/account/lib/candidates';
import { dismissCandidates, loadCandidates } from '@/features/account/lib/move';
import {
  getCandidatesReloads, getPublishedCandidates, isMoveRunning, publishCandidates, reloadCandidates, subscribeCandidates,
  subscribeCandidatesReloads, subscribeMoveRunning,
} from '@/features/account/lib/moveState';
import { clearOfferRequest, getOfferRequest, requestOffer, subscribeOffer } from '@/features/account/lib/offer';
import { MoveDialog } from './MoveDialog';

/** Whether a move is running in this page (Sign out is refused meanwhile, §7.4). */
export function useMoveRunning(): boolean {
  return useSyncExternalStore(subscribeMoveRunning, isMoveRunning, () => false);
}

/**
 * The account repository for the signed-in person, created for this session (its refs bind to the instance current at
 * creation, §5.4), or null signed out / without Firebase.
 */
export function useAccountRepository(): { uid: string; email: string; repository: Repository } | null {
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.user?.uid ?? null : null;
  const email = session.status === 'signedIn' ? session.user?.email ?? '' : '';
  const generation = session.generation;
  return useMemo(() => {
    if (!uid) return null;
    try {
      return { uid, email, repository: createFirestoreRepository(uid) };
    } catch {
      return null; // no Firebase in this build
    }
    // `generation` is a dependency on purpose: a new session for the same person gets a repository on the new instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, email, generation]);
}

/**
 * This account's candidates, read from the server; null while unread, or when they could not be read (then nothing is
 * shown: "no candidates line" while the account is unreachable, §6.2). Re-read when the projects change, when the offer
 * closes, and when `reloadKey` changes.
 */
export function useCandidates(account: ReturnType<typeof useAccountRepository>, reloadKey = 0): Candidates | null {
  const [state, setState] = useState<{ key: string; value: Candidates | null }>({ key: '', value: null });
  const [tick, setTick] = useState(0);
  useEffect(() => cloudSyncBus.subscribe((e) => { if (e === 'projects') setTick((t) => t + 1); }), []);
  useEffect(() => subscribeOffer(() => { if (!getOfferRequest()) setTick((t) => t + 1); }), []);
  const key = account ? `${account.uid}:${tick}:${reloadKey}` : '';
  useEffect(() => {
    if (!account) return undefined;
    let live = true;
    loadCandidates(account.uid, account.repository).then(
      (value) => { if (live) setState({ key, value }); },
      () => { if (live) setState({ key, value: null }); },
    );
    return () => { live = false; };
  }, [account, key]);
  return account && state.key === key ? state.value : null;
}

/**
 * Opens the move's dialog on the offer request (`requestOffer`: after a sign-in, D10, or "Review…"), for the person it
 * was made for, while they are signed in. Rendered outside every gate, as the Account dialog is.
 */
export function MoveOfferHost() {
  const request = useSyncExternalStore(subscribeOffer, getOfferRequest, () => null);
  const account = useAccountRepository();
  const { closed } = useGate();
  const onClose = useCallback(() => { clearOfferRequest(); }, []);
  // Not while the switch gate is closed: the page is changing storage, and nothing that writes the account may open.
  if (closed || !request || !account || account.uid !== request.uid) return null;
  return (
    <MoveDialog uid={account.uid} email={account.email} repository={account.repository} reason={request.reason} onClose={onClose} />
  );
}

/**
 * The notices slot's place 6 (ACCOUNT-CONTRACT §7.4, §11.1): signed out, after a move removed projects from this browser
 * and did not keep them, "‹N› projects were moved from this browser into an account on ‹date›." with "Got it". ‹N›
 * counts every removal since the last "Got it", dated by the latest (C5). It names no project and no account.
 */
export function MovedLineNotice() {
  const session = useSession();
  const [line, setLine] = useState<{ n: number; at: string } | null>(null);
  const signedOut = session.status === 'signedOut';
  useEffect(() => {
    if (!signedOut) return;
    try {
      const v = JSON.parse(localStorage.getItem(ACCT.movedLine) ?? 'null') as { n?: unknown; at?: unknown } | null;
      // Read after hydration, as the caution is: the server render and the first client render show nothing.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLine(v && typeof v.n === 'number' && v.n > 0 && typeof v.at === 'string' ? { n: v.n, at: v.at } : null);
    } catch {
      setLine(null);
    }
  }, [signedOut]);
  if (!signedOut || !line) return null;
  return (
    <div className="sf-notice sf-notice--info" data-msb="moved-line">
      <p>{movedLine(line.n, formatDateMedium(line.at), APP_WORDS)}</p>
      <button
        type="button"
        className="sf-notice-dismiss"
        onClick={() => { try { localStorage.removeItem(ACCT.movedLine); } catch { /* ignore */ } setLine(null); }}
      >
        {GOT_IT}
      </button>
    </div>
  );
}

/** The signed-in person's candidates as last published, or null. */
export function usePublishedCandidates(uid: string | null): Candidates | null {
  const published = useSyncExternalStore(subscribeCandidates, getPublishedCandidates, () => null);
  return uid && published && published.uid === uid ? published.candidates : null;
}

/**
 * Reads the signed-in person's candidates from the server once the switch gate is open, and publishes them for the
 * Account dialog and the candidates line (`moveState.ts`, so the dialog itself imports no Firestore writer: E1/F2).
 * Re-read when the projects change, when the offer closes, and after "Don't show again for these".
 */
export function MoveCandidatesSource() {
  const account = useAccountRepository();
  const { closed } = useGate();
  const reloads = useSyncExternalStore(subscribeCandidatesReloads, getCandidatesReloads, () => 0);
  const candidates = useCandidates(closed ? null : account, reloads);
  useEffect(() => {
    publishCandidates(account && candidates ? { uid: account.uid, candidates } : null);
  }, [account, candidates]);
  return null;
}

/**
 * The notices slot's place 7 (ACCOUNT-CONTRACT §7.2, §11.1): signed in, on the Projects page only, while there are
 * countable candidates: "This browser has ‹N› projects that aren't in your account." with "Review…" and "Don't show
 * again for these" (dismissed candidates stay in "Review…"). Nothing while the account is unreachable: its read fails
 * and nothing is published.
 */
export function CandidatesLineNotice() {
  const pathname = usePathname();
  const session = useSession();
  const uid = session.status === 'signedIn' ? session.user?.uid ?? null : null;
  const candidates = usePublishedCandidates(uid);
  if (pathname !== '/' || !uid || !candidates || candidates.counted === 0) return null;
  const counted = candidates.list.filter((c) => !c.mayAlready && !c.dismissed).map((c) => c.key);
  return (
    <div className="sf-notice sf-notice--info" data-msb="candidates-line">
      <p>{candidatesText(candidates.counted, APP_WORDS)}</p>
      <button type="button" className="sf-notice-dismiss" onClick={() => requestOffer(uid, 'review')}>{REVIEW}</button>
      <button
        type="button"
        className="sf-notice-dismiss"
        onClick={() => { dismissCandidates(localStorage, uid, counted); reloadCandidates(); }}
      >
        {DONT_SHOW_AGAIN}
      </button>
    </div>
  );
}
