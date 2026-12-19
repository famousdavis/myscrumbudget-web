// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Account dialog (ACCOUNT-CONTRACT §5, v0.50.0): its two views and the no-Firebase build, every word from the module;
 * the popup's disabled state; errors in an alert; focus on the title at opening and back to the chip at closing; three
 * ways to close; and it stays open through a sign-in, switching to the signed-in view (§6.2).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  ACCOUNT_SIGNED_IN_TITLE, ACCOUNT_SIGNED_OUT_TITLE, MICROSOFT_NOTE, NO_FIREBASE_TEXT, SIGN_IN_WITH_GOOGLE,
  SIGN_IN_WITH_MICROSOFT, SIGN_OUT, SIGNING_IN, SIGNING_OUT, accountSavedText, accountSignedOutText, plainText,
  signInErrorMessage, signOutHint,
} from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';
import { TOS_STORAGE_KEY, TOS_VERSION } from '@/lib/tos/tosConstants';

const h = vi.hoisted(() => ({
  session: { status: 'signedOut', user: null } as { status: string; user: null | { uid: string; displayName: string | null; email: string | null } },
  listeners: new Set<() => void>(),
  firebaseAvailable: true,
  google: vi.fn(),
  microsoft: vi.fn(),
  signOut: vi.fn(),
  setupFailed: null as null | (() => void),
}));
vi.mock('@/features/account/lib/sessionRuntime', async () => {
  const React = await import('react');
  return {
    useSession: () => React.useSyncExternalStore(
      (l: () => void) => { h.listeners.add(l); return () => { h.listeners.delete(l); }; },
      () => h.session,
    ),
    onSetupFailed: (l: () => void) => { h.setupFailed = l; return () => { h.setupFailed = null; }; },
  };
});
vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => ({
    firebaseAvailable: h.firebaseAvailable, signOut: h.signOut, signInWithGoogle: h.google, signInWithMicrosoft: h.microsoft,
  }),
}));

import { AccountDialog } from '../components/AccountDialog';

const ADA = { uid: 'ada', displayName: 'Lovelace, Ada', email: 'ada@example.com' };
const setSession = (s: typeof h.session) => act(() => { h.session = s; for (const l of h.listeners) l(); });

function mount() {
  const onClose = vi.fn();
  render(<><button type="button" data-sf="chip">chip</button><AccountDialog onClose={onClose} /></>);
  return { onClose, dialog: screen.getByRole('dialog') };
}

beforeEach(() => {
  h.session = { status: 'signedOut', user: null };
  h.firebaseAvailable = true;
  h.google.mockReset().mockResolvedValue(undefined);
  h.microsoft.mockReset().mockResolvedValue(undefined);
  h.signOut.mockReset().mockResolvedValue(undefined);
  localStorage.clear();
  localStorage.setItem(TOS_STORAGE_KEY, TOS_VERSION);
});

describe('AccountDialog', () => {
  it('a modal dialog named by its title, carrying data-sf="account"; focus starts on the title', () => {
    const { dialog } = mount();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('data-sf', 'account');
    expect(screen.getByRole('dialog', { name: ACCOUNT_SIGNED_OUT_TITLE })).toBe(dialog);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: ACCOUNT_SIGNED_OUT_TITLE }));
  });

  it('signed out: the module\'s text, both providers side by side, the note; no radios and no settings', () => {
    const { dialog } = mount();
    expect(dialog.textContent).toContain(plainText(accountSignedOutText(APP_WORDS)));
    const google = screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE });
    const microsoft = screen.getByRole('button', { name: SIGN_IN_WITH_MICROSOFT });
    expect(google.parentElement).toBe(microsoft.parentElement);
    expect(google.className).toBe(microsoft.className);
    expect(dialog.textContent).toContain(MICROSOFT_NOTE);
    expect(dialog.querySelectorAll('input, select, textarea')).toHaveLength(0);
  });

  it('while the popup is open both buttons are disabled and the pressed one reads "Signing in…"', async () => {
    let finish = () => {};
    h.microsoft.mockImplementation(() => new Promise<void>((r) => { finish = r; }));
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: SIGN_IN_WITH_MICROSOFT })); });
    expect(screen.getByRole('button', { name: SIGNING_IN })).toBeDisabled();
    expect(screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE })).toBeDisabled();
    await act(async () => { finish(); });
    expect(screen.getByRole('button', { name: SIGN_IN_WITH_MICROSOFT })).toBeEnabled();
  });

  it('a failed sign-in shows the module\'s words in an alert under the note', async () => {
    h.google.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/popup-blocked' }));
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE })); });
    expect(screen.getByRole('alert').textContent).toBe(plainText(signInErrorMessage('auth/popup-blocked', 'google', APP_WORDS)!));
  });

  it('[FAILS-TODAY] signed in, the Terms record then fails: the approved setup-failed line shows in an alert (the blind PR reviews\' P-02; contract §6.3)', async () => {
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE })); });
    setSession({ status: 'signedIn', user: ADA }); // the popup reported Ada; the dialog stays open, signed in
    expect(screen.getByRole('dialog', { name: ACCOUNT_SIGNED_IN_TITLE }), 'precondition: the signed-in view').toBeTruthy();
    expect(screen.queryByRole('alert'), 'no alert before the failure').toBeNull();
    act(() => { h.setupFailed!(); }); // the acceptance-record write fails after the settle (unawaited)
    expect(screen.getByRole('alert').textContent).toBe(plainText(signInErrorMessage('spert/setup-failed', 'google', APP_WORDS)!));
  });

  it('[REGRESSION] a failed attempt\'s error does not follow the person into the signed-in view', async () => {
    h.google.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/popup-blocked' }));
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE })); });
    expect(screen.getByRole('alert'), 'precondition: the signed-out alert').toBeTruthy();
    setSession({ status: 'signedIn', user: ADA }); // signed in elsewhere; this dialog stayed open
    expect(screen.getByRole('dialog', { name: ACCOUNT_SIGNED_IN_TITLE }), 'precondition: the signed-in view').toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('with no acceptance, the Terms dialog opens first and no popup', async () => {
    localStorage.clear();
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE })); });
    expect(screen.getByRole('dialog', { name: 'Enable Cloud Storage' })).toBeTruthy();
    expect(h.google).not.toHaveBeenCalled();
  });

  it('no Firebase in the build: the title, both buttons disabled, the note, and the line saying so', () => {
    h.firebaseAvailable = false;
    const { dialog } = mount();
    expect(screen.getByRole('button', { name: SIGN_IN_WITH_GOOGLE })).toBeDisabled();
    expect(screen.getByRole('button', { name: SIGN_IN_WITH_MICROSOFT })).toBeDisabled();
    expect(dialog.textContent).toContain(MICROSOFT_NOTE);
    expect(dialog.textContent).toContain(NO_FIREBASE_TEXT);
  });

  it('signed in: "Account", the identity card in reading order with the email, the saved line, Sign out and its hint', () => {
    h.session = { status: 'signedIn', user: ADA };
    const { dialog } = mount();
    expect(screen.getByRole('dialog', { name: ACCOUNT_SIGNED_IN_TITLE })).toBe(dialog);
    const card = dialog.querySelector('[data-msb="identity"]')!;
    expect(card.textContent).toContain('Ada Lovelace');
    expect(card.textContent).toContain('ada@example.com');
    expect(dialog.textContent).toContain(accountSavedText(APP_WORDS));
    expect(dialog.textContent).toContain(plainText(signOutHint(APP_WORDS)));
    expect(screen.queryByRole('button', { name: SIGN_IN_WITH_GOOGLE })).toBeNull();
  });

  it('Sign out reads "Signing out…" while it works, and is the session\'s', async () => {
    h.session = { status: 'signedIn', user: ADA };
    let finish = () => {};
    h.signOut.mockImplementation(() => new Promise<void>((r) => { finish = r; }));
    mount();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: SIGN_OUT })); });
    expect(screen.getByRole('button', { name: SIGNING_OUT })).toBeDisabled();
    expect(h.signOut).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
  });

  it('stays open through a sign-in and switches to the signed-in view, focus on its title (§6.2)', () => {
    const { onClose } = mount();
    setSession({ status: 'signedIn', user: ADA });
    expect(screen.getByRole('dialog', { name: ACCOUNT_SIGNED_IN_TITLE })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: ACCOUNT_SIGNED_IN_TITLE }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each(['×', 'Escape', 'the backdrop'] as const)('%s closes it', (how) => {
    const { onClose, dialog } = mount();
    if (how === '×') fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    else if (how === 'Escape') fireEvent.keyDown(document, { key: 'Escape' });
    else fireEvent.mouseDown(dialog.parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a click inside the dialog does not close it', () => {
    const { onClose, dialog } = mount();
    fireEvent.mouseDown(dialog);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('focus returns to the chip when it closes', () => {
    const { unmount } = render(<><button type="button" data-sf="chip">chip</button><AccountDialog onClose={() => {}} /></>);
    unmount();
    // unmount removes the chip too: re-check with a chip that outlives the dialog
    render(<button type="button" data-sf="chip">chip</button>);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { unmount: closeDialog } = render(<AccountDialog onClose={() => {}} />, { container: host });
    expect(document.activeElement?.getAttribute('data-sf')).toBeNull();
    closeDialog();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'chip' }));
  });
});
