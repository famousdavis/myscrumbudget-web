// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The regression guard for the v0.37.0 cloud-storage defect.
 *
 * ⚠️ WHAT THE DEFECT WAS. The active repository was a module global in
 * `src/lib/storage/repo.ts`, initialised to localStorage on every module load
 * and mutated only from user-action handlers — none of which ran on the boot
 * path, and two of which called `window.location.reload()` immediately after
 * mutating it. So after ANY page load, cloud mode read and wrote localStorage
 * while the UI showed the cloud badge. Nothing threw; the data went to the
 * wrong store, silently.
 *
 * ⚠️ WHY THIS FILE IS THE DELIVERABLE AND THE REFACTOR IS THE MEANS. No test
 * of this shape could be written against a module global mutated from event
 * handlers — "which repository is active on a fresh cloud-mode boot?" had no
 * addressable answer. Making the answer addressable is the fix; this file is
 * what collects on it. The FIRST test below is the one that matters: a fresh
 * mount, cloud mode, authenticated user, and NO prior mode-switch action.
 *
 * ⚠️ THE FACTORIES ARE REAL, only spied. A branded stub (`{ __impl: 'cloud' }`)
 * would pass just as well against a provider that returns the wrong thing for
 * the right reason, because the brand would be whatever the test author wrote.
 * Here the assertions are identity assertions against what the REAL factory
 * returned, plus the uid it was called with.
 *
 * ⚠️ v0.50.0: the derivation's input is the SESSION, not a stored mode (SPEC §1). The session and the switch gate are
 * driven from here (`useSession`, `useGate` mocked over the real module); every case that flipped `msb:storageMode`
 * now flips the session, and the stored key is set against the answer to show it is no longer read.
 *
 * ⚠️ `db` is null under vitest (no `.env.local`), and
 * `createFirestoreRepository` opens with `if (!db) throw` — so the config mock
 * below is load-bearing, not decorative. Same trap as firestoreRepo.test.ts.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useEffect, useRef } from 'react';
import { render, screen } from '@testing-library/react';

const sess = vi.hoisted(() => ({
  state: {
    session: { status: 'signedOut', user: null, generation: 0, restoreTimedOut: false, ending: null, nullDuringEnding: false } as {
      status: 'restoring' | 'signedOut' | 'signedIn'; user: { uid: string; displayName: null; email: null } | null;
      generation: number; restoreTimedOut: boolean; ending: null; nullDuringEnding: boolean;
    },
    gate: { closed: false },
  },
}));

vi.mock('@/lib/firebase/config', () => ({ db: {} }));
// `createFirestoreRepository` builds one DocumentReference at construction
// time, and the real `doc()` rejects a stub db. Only that one call is replaced;
// the repository factory itself stays real, and no Firestore I/O is performed
// by any test in this file — construction is the whole of what is exercised.
vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return { ...actual, doc: (_db: unknown, col: string, id: string) => ({ __doc: `${col}/${id}` }) };
});
vi.mock('@/features/account/lib/sessionRuntime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/account/lib/sessionRuntime')>();
  return { ...actual, useSession: () => sess.state.session, useGate: () => sess.state.gate };
});
vi.mock('@/lib/storage/firestoreRepo', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage/firestoreRepo')>();
  return { createFirestoreRepository: vi.fn(actual.createFirestoreRepository) };
});
vi.mock('@/lib/storage/localStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/storage/localStorage')>();
  return { ...actual, createLocalStorageRepository: vi.fn(actual.createLocalStorageRepository) };
});

import {
  RepositoryProvider, RepositoryGate, PageGate, useRepository, resetRepositoryProviderForTests,
} from '../RepositoryProvider';
import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import { isWriteTargetClosed } from '@/lib/storage/sentinelRepo';
import type { Repository } from '@/lib/storage/repository';

const makeCloud = vi.mocked(createFirestoreRepository);
const makeLocal = vi.mocked(createLocalStorageRepository);

function signedIn(uid: string) {
  sess.state.session = { ...sess.state.session, status: 'signedIn', user: { uid, displayName: null, email: null } };
}
function signedOut() {
  sess.state.session = { ...sess.state.session, status: 'signedOut', user: null };
}
function restoring() {
  sess.state.session = { ...sess.state.session, status: 'restoring', user: null };
}

/**
 * What the last consumer COMMIT saw.
 *
 * ⚠️ Published from an effect, not during render. React's compiler lint rule
 * rejects a component mutating anything declared outside it during render —
 * correctly, since render must be pure — and that includes writing properties
 * of an outer object, not just reassigning a binding. `render()` and `act()`
 * both flush effects, so every assertion below still reads the current commit.
 *
 * `instance` is a per-mount ref identity. Comparing it across a session change
 * is a direct test of "the component did not remount", where a render counter
 * would only be circumstantial — a remount also increments a counter.
 */
const capture = {
  seen: null as { repository: Repository; isCloud: boolean } | null,
  instance: null as object | null,
  commits: 0,
};

function Probe() {
  const ctx = useRepository();
  const instanceRef = useRef({});
  useEffect(() => {
    capture.seen = { repository: ctx.repository, isCloud: ctx.isCloud };
    capture.instance = instanceRef.current;
    capture.commits += 1;
  });
  return <div data-testid="probe">rendered</div>;
}

/**
 * The provider and its gate together: what wrapped the page before v0.45.0 as one component. Since FRAME26 the
 * provider holds the state at the root and never blanks; the gate holds the null and provides the context.
 */
function tree() {
  return <RepositoryProvider><RepositoryGate><Probe /></RepositoryGate></RepositoryProvider>;
}

function mount() {
  return render(tree());
}

/** The value the spied cloud factory most recently returned. */
function lastCloudResult() {
  const results = makeCloud.mock.results;
  return results[results.length - 1]?.value;
}
function lastLocalResult() {
  const results = makeLocal.mock.results;
  return results[results.length - 1]?.value;
}

beforeEach(() => {
  localStorage.clear();
  signedOut();
  sess.state.gate = { closed: false };
  resetRepositoryProviderForTests();
  capture.seen = null;
  capture.instance = null;
  capture.commits = 0;
  makeCloud.mockClear();
  makeLocal.mockClear();
});

describe('mock self-check — nothing below means anything without this', () => {
  it('the two factories are distinguishable and both are really invoked', () => {
    mount();
    expect(makeLocal).toHaveBeenCalledTimes(1);
    expect(makeCloud).not.toHaveBeenCalled();
    // The spies wrap the REAL factories, so a returned value is a real
    // Repository — not a brand this test invented.
    expect(typeof lastLocalResult().getProjects).toBe('function');
  });
});

describe('RepositoryProvider — derivation on a FRESH MOUNT', () => {
  it('signed in yields the Firestore repository, whatever msb:storageMode says', () => {
    // ⚠️ THE REGRESSION GUARD, on the session. A boot with a settled person uses
    // the account; the legacy key, set against it here, is not read (SPEC §1).
    localStorage.setItem('msb:storageMode', 'local');
    signedIn('uid-boot-1');

    mount();

    expect(makeCloud).toHaveBeenCalledTimes(1);
    expect(makeCloud).toHaveBeenCalledWith('uid-boot-1');
    expect(capture.seen!.repository).toBe(lastCloudResult());
    expect(capture.seen!.isCloud).toBe(true);
    // And it is NOT the localStorage implementation — asserted directly rather
    // than inferred, because "is cloud" and "is not local" failed together in
    // the defect and must be able to fail apart here.
    expect(makeLocal).not.toHaveBeenCalled();
  });

  it('signed out yields the localStorage repository, whatever msb:storageMode says', () => {
    localStorage.setItem('msb:storageMode', 'cloud');

    mount();

    expect(capture.seen!.repository).toBe(lastLocalResult());
    expect(capture.seen!.isCloud).toBe(false);
    expect(makeCloud).not.toHaveBeenCalled();
  });

  it('a closed switch gate yields the sentinel, which refuses writes, and never the target', async () => {
    // §4.6 step 2 / §8 step 2: while the gate is closed no write reaches either store.
    signedIn('uid-gated');
    sess.state.gate = { closed: true };

    mount();

    expect(capture.seen!.repository).not.toBe(lastCloudResult());
    await expect(capture.seen!.repository.saveSettings({} as never)).rejects.toSatisfy(isWriteTargetClosed);
    await expect(capture.seen!.repository.saveProject({} as never)).rejects.toSatisfy(isWriteTargetClosed);
  });

  it('gates rendering while a restore with the hint is unsettled', () => {
    // Deriving localStorage during the restore and flipping a tick later
    // would put the boot-state question back in play — every data hook
    // fetches on mount.
    restoring();

    mount();

    expect(screen.queryByTestId('probe')).toBeNull();
    expect(makeCloud).not.toHaveBeenCalled();
  });

  it('does NOT gate signed out — there is no restore to wait for', () => {
    mount();

    expect(screen.getByTestId('probe')).toBeTruthy();
  });
});

describe('RepositoryProvider — the session changes the repository', () => {
  it('a sign-in settling flips the yielded repository WITHOUT a remount of a gate consumer', () => {
    mount();

    expect(capture.seen!.repository).toBe(lastLocalResult());
    const instanceBefore = capture.instance;
    const commitsBefore = capture.commits;

    signedIn('uid-flip');
    render(tree(), { container: document.body.firstElementChild as HTMLElement });

    expect(makeCloud).toHaveBeenCalledWith('uid-flip');
    expect(capture.seen!.repository).toBe(lastCloudResult());
    expect(capture.seen!.isCloud).toBe(true);
    // It re-rendered...
    expect(capture.commits).toBeGreaterThan(commitsBefore);
    // ...and it is the SAME component instance: a `RepositoryGate` consumer
    // outside `PageGate` (the invitation banner) lives through the change.
    expect(capture.instance).toBe(instanceBefore);
  });

  it('a session change writes no msb:storageMode (there is no mode to persist)', () => {
    mount();

    signedIn('uid-persist');
    render(tree(), { container: document.body.firstElementChild as HTMLElement });

    expect(localStorage.getItem('msb:storageMode')).toBeNull();
  });
});

describe('RepositoryProvider — identity stability', () => {
  it('yields the SAME repository across re-renders that change neither input', () => {
    // ⚠️ Load-bearing, not cosmetic. Consumer hooks memoise `reload` on the
    // repository and their mount effect on `reload`, so an unstable identity is
    // an unbounded re-fetch loop rather than a visible failure. Found the hard
    // way while migrating useProjects' tests.
    signedIn('uid-stable');
    const { rerender } = mount();
    const first = capture.seen!.repository;

    rerender(tree());
    rerender(tree());

    expect(capture.seen!.repository).toBe(first);
    expect(makeCloud).toHaveBeenCalledTimes(1);
  });

  it('rebuilds when the user identity changes', () => {
    signedIn('uid-a');
    const { rerender } = mount();
    const first = capture.seen!.repository;

    signedIn('uid-b');
    rerender(tree());

    expect(capture.seen!.repository).not.toBe(first);
    expect(makeCloud).toHaveBeenLastCalledWith('uid-b');
  });
});

describe('PageGate', () => {
  it('shows "Loading…" and mounts no page while the switch gate is closed', () => {
    sess.state.gate = { closed: true };
    render(<RepositoryProvider><PageGate><Probe /></PageGate></RepositoryProvider>);

    expect(screen.queryByTestId('probe')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Loading…');
  });

  it('starts the page again when the session names another store, keyed by the session', () => {
    const { rerender } = render(<RepositoryProvider><PageGate><Probe /></PageGate></RepositoryProvider>);
    const before = capture.instance;

    signedIn('uid-key');
    rerender(<RepositoryProvider><PageGate><Probe /></PageGate></RepositoryProvider>);

    expect(capture.instance).not.toBe(before);
    const again = capture.instance;
    rerender(<RepositoryProvider><PageGate><Probe /></PageGate></RepositoryProvider>);
    expect(capture.instance).toBe(again); // the same store: no restart
  });
});

describe('useRepository outside the provider', () => {
  it('throws rather than silently handing back a default', () => {
    // A default here would be a localStorage repository — i.e. exactly the
    // defect, reintroduced as a convenience.
    expect(() => render(<Probe />)).toThrow(/must be used within RepositoryProvider/);
  });

  it('[FALSIFY-AFTER] throws under the provider but outside a RepositoryGate, too (v0.45.0)', () => {
    // The provider wraps the whole frame since v0.45.0 and never blanks. If it handed out the context itself, a
    // consumer placed in the frame without a gate would read a repository before a restore settles — the v0.37.0
    // defect again. The context comes from the gate, so that placement fails loudly instead.
    expect(() => render(<RepositoryProvider><Probe /></RepositoryProvider>)).toThrow(/under a RepositoryGate/);
  });
});
