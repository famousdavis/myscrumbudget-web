// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The body while a restore with the hint is unsettled (ACCOUNT-CONTRACT §9.1, v0.50.0): the frame's loading state, never
 * a page; past the 8 s bound, "Couldn't check your sign-in." with "Try again" and "Continue without signing in", each the
 * store's. Before item 2 the body was empty.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CONTINUE_WITHOUT_SIGNING_IN, RESTORE_TIMEOUT_TEXT, TRY_AGAIN } from '@/lib/spert-account';

const h = vi.hoisted(() => ({
  session: { status: 'restoring', restoreTimedOut: false, user: null } as Record<string, unknown>,
  tryAgain: vi.fn(),
  continueWithoutSigningIn: vi.fn(),
}));
vi.mock('@/features/account/lib/sessionRuntime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account/lib/sessionRuntime')>()),
  useSession: () => h.session,
  useGate: () => ({ closed: false }),
  getSessionStore: () => ({ tryAgain: h.tryAgain, continueWithoutSigningIn: h.continueWithoutSigningIn }),
}));
vi.mock('@/lib/firebase/config', () => ({ db: null, auth: null, functions: null, app: null, isFirebaseAvailable: false }));

import { PageGate } from '@/components/RepositoryProvider';

const page = <p>the page</p>;

beforeEach(() => {
  h.session = { status: 'restoring', restoreTimedOut: false, user: null };
  h.tryAgain.mockReset();
  h.continueWithoutSigningIn.mockReset().mockResolvedValue(undefined);
});

describe('the restore body', () => {
  it('restoring: the loading state, and no page', () => {
    render(<PageGate>{page}</PageGate>);
    expect(screen.getByRole('status').textContent).toBe('Loading…');
    expect(screen.queryByText('the page')).toBeNull();
  });

  it('past the bound: the module\'s line in an alert, with its two buttons, and no page', () => {
    h.session = { status: 'restoring', restoreTimedOut: true, user: null };
    render(<PageGate>{page}</PageGate>);
    expect(screen.getByRole('alert').textContent).toBe(RESTORE_TIMEOUT_TEXT);
    expect(screen.queryByText('the page')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: TRY_AGAIN }));
    expect(h.tryAgain).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: CONTINUE_WITHOUT_SIGNING_IN }));
    expect(h.continueWithoutSigningIn).toHaveBeenCalledTimes(1);
  });
});
