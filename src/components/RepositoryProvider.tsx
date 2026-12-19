// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

// v0.50.0: the boot phase runs at this module's evaluation, before any store is read (SPEC §4.1).
import '@/features/account/lib/bootEntry';

import {
  createContext, Fragment, useContext, useMemo, type ReactNode,
} from 'react';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import { createSentinelRepository } from '@/lib/storage/sentinelRepo';
import type { Repository } from '@/lib/storage/repository';
import { getSessionStore, sessionStorageKey, useGate, useSession } from '@/features/account/lib/sessionRuntime';
import { CONTINUE_WITHOUT_SIGNING_IN, RESTORE_TIMEOUT_TEXT, TRY_AGAIN } from '@/lib/spert-account';

/**
 * The active repository, DERIVED from the SESSION (v0.50.0, SPEC §1: there is no storage mode).
 *
 * - Signed in and settled → `createFirestoreRepository(uid)`: the account.
 * - Signed out → the localStorage repository: this browser.
 * - **While the switch gate is closed → the sentinel**, which refuses every write (§4.6 step 2, §8 step 2), so nothing a
 *   page held over the change can reach the other store (C11's §5.1 rows).
 *
 * ⚠️ WHY A DERIVED VALUE (v0.37.0). Until v0.36.16 the active repository was a module global mutated by four call
 * sites, two of which reloaded the page right after setting it: cloud mode read and wrote localStorage while the UI said
 * cloud. "Which repository is active?" must be a question with an answer, asserted in
 * `__tests__/RepositoryProvider.test.tsx`. v0.37.0 derived it from (stored mode, user); v0.50.0 derives it from the
 * session alone, and `msb:storageMode` is read only by the boot (§4.1).
 *
 * ⚠️ DERIVATION IS TOTAL — there is no fallback. Signed in, this constructs the Firestore repository or it throws.
 * Falling back to localStorage would put a page on this browser under a signed-in chip. Under vitest `db` is null, so a
 * test of the signed-in path must mock `@/lib/firebase/config` (see `firestoreRepo.test.ts`).
 */
interface RepositoryContextValue {
  /** The repository every data hook must read and write through. */
  repository: Repository;
  /** True when the session is signed in and settled: the page uses the account. */
  isCloud: boolean;
  /** The settled person's uid when `isCloud`, else null (B4 reads this person's holds). */
  uid: string | null;
}

const RepositoryContext = createContext<RepositoryContextValue | null>(null);

/** What the provider holds: the derived value, plus whether a consumer may see it yet. Only `RepositoryGate` reads it. */
interface RepositoryState {
  value: RepositoryContextValue;
  /** False only while a restore with the hint is unsettled (§4.2). */
  ready: boolean;
}
const RepositoryStateContext = createContext<RepositoryState | null>(null);

/** One sentinel per page: its identity is stable across the gate, so a hook keyed on the repository re-runs once. */
let sentinel: Repository | null = null;
function theSentinel(): Repository {
  sentinel ??= createSentinelRepository();
  return sentinel;
}

/**
 * ⚠️ THE PROVIDER NEVER BLANKS, AND THE CONTEXT COMES FROM `RepositoryGate` (FRAME26, v0.45.0). The providers wrap the
 * whole frame, because the chip and the notices are outside `<main>`; a provider returning `null` there would blank the
 * brand, the navigation and the footer. The `null` lives in `RepositoryGate`, which wraps the page body, the invitation
 * banner and the Cloud Storage modal, and which is ALSO what provides `RepositoryContext`, so `useRepository()` outside a
 * gate throws. No consumer sees a repository before a restore settles, by construction.
 *
 * The session's server snapshot is the constant `SERVER_SESSION_STATE` (`restoring`, nobody), and the gate's is open;
 * React uses them for the server render AND the client's hydrating render, so the two agree, and the server never builds
 * the store (it reads `window`; `serverRender.node.test.tsx`). Every gate sits inside a `MigrationGuard` besides
 * (`shell.hydration.test.tsx`).
 */
export function RepositoryProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const { closed } = useGate();
  const uid = session.status === 'signedIn' ? session.user?.uid ?? null : null;

  const target = useMemo<Repository>(
    () => (uid ? createFirestoreRepository(uid) : createLocalStorageRepository()),
    [uid],
  );
  const repository = closed ? theSentinel() : target;

  const value = useMemo<RepositoryContextValue>(
    () => ({ repository, isCloud: uid !== null, uid }),
    [repository, uid],
  );

  const ready = session.status !== 'restoring';
  const state = useMemo<RepositoryState>(() => ({ value, ready }), [value, ready]);

  return <RepositoryStateContext.Provider value={state}>{children}</RepositoryStateContext.Provider>;
}

/**
 * Renders its children only once a consumer may see the repository: never while a restore with the hint is unsettled.
 * Every gate shares the provider's one state. While the switch gate is closed it stays mounted and hands out the
 * sentinel: the invitation banner lives through the gate (I1), and anything written under it then is refused.
 */
export function RepositoryGate({ children }: { children: ReactNode }) {
  const state = useContext(RepositoryStateContext);
  if (!state) throw new Error('RepositoryGate must be used within RepositoryProvider');
  if (!state.ready) return null;
  return <RepositoryContext.Provider value={state.value}>{children}</RepositoryContext.Provider>;
}

/** The body while the switch gate is closed (§4.6 step 2). */
function GateLoading() {
  return (
    <p className="text-sm text-zinc-500 dark:text-zinc-400" role="status" data-msb="gate-loading">
      Loading…
    </p>
  );
}

/**
 * The body while a restore with the hint is unsettled (ACCOUNT-CONTRACT §9.1): the frame's loading state, as the gate's.
 * Past the 8 s bound (the store's `restoreTimedOut`): "Couldn't check your sign-in." with "Try again" (the store arms the
 * bound again) and "Continue without signing in" (a sign-out by choice that keeps the invite token, §9.1, [E5]). Every
 * word is the module's.
 */
function RestoreBody({ timedOut }: { timedOut: boolean }) {
  if (!timedOut) return <GateLoading />;
  return (
    <div className="space-y-3" data-msb="restore-timeout">
      <p className="text-sm text-zinc-700 dark:text-zinc-300" role="alert">{RESTORE_TIMEOUT_TEXT}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => getSessionStore().tryAgain()}
          className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          {TRY_AGAIN}
        </button>
        <button
          type="button"
          onClick={() => { void getSessionStore().continueWithoutSigningIn(); }}
          className="rounded border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          {CONTINUE_WITHOUT_SIGNING_IN}
        </button>
      </div>
    </div>
  );
}

/**
 * The page body's gate.
 *
 * - **While the switch gate is closed** (§4.6 step 2, §8): the body is "Loading…", and no page is mounted. It opens when
 *   `/` has committed AND the new store's first Projects load has settled (C1); `AppShell` reports the paths (C2).
 * - **While a restore with the hint is unsettled** (§9.1): the restore body (above), never a page and never this
 *   browser's items.
 * - **Otherwise** a `RepositoryGate` whose children START AGAIN when the store behind them changes: every page holds
 *   what it read and saves it whole, so a page that starts again holds nothing of the old store (v0.49.3).
 *
 * ⚠️ The key is WHICH store, from the session (`cloud:{uid}` / `local`), never a stored mode. The invitation banner is
 * outside it on purpose: it lives through the very change its link makes.
 */
export function PageGate({ children }: { children: ReactNode }) {
  const { closed } = useGate();
  const session = useSession();
  if (closed) return <GateLoading />;
  if (session.status === 'restoring') return <RestoreBody timedOut={session.restoreTimedOut} />;
  return <RepositoryGate><PageOfOneStorage>{children}</PageOfOneStorage></RepositoryGate>;
}

function PageOfOneStorage({ children }: { children: ReactNode }) {
  const session = useSession();
  return <Fragment key={sessionStorageKey(session)}>{children}</Fragment>;
}

export function useRepository(): RepositoryContextValue {
  const ctx = useContext(RepositoryContext);
  if (!ctx) throw new Error('useRepository must be used within RepositoryProvider, under a RepositoryGate');
  return ctx;
}

/** For tests: forget this page's sentinel. */
export function resetRepositoryProviderForTests(): void {
  sentinel = null;
}
