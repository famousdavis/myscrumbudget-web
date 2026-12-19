// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { GoogleLogo } from '@/components/icons/GoogleLogo';
import { MicrosoftLogo } from '@/components/icons/MicrosoftLogo';
import { useSignInWithTosGate } from '@/hooks/useSignInWithTosGate';
import {
  ACCOUNT_SIGNED_IN_TITLE, ACCOUNT_SIGNED_OUT_TITLE, MICROSOFT_NOTE, NO_FIREBASE_TEXT, REVIEW, SIGN_IN_WITH_GOOGLE,
  SIGN_IN_WITH_MICROSOFT, SIGN_OUT, SIGNING_IN, SIGNING_OUT, accountFullName, accountSavedText, accountSignedOutText,
  candidatesText, chipFirstName, signOutHint, type Provider,
} from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';
import { useSession } from '@/features/account/lib/sessionRuntime';
import { Segments } from './Segments';
import { CloseIcon } from './CloseIcon';
import { TermsDialog } from './TermsDialog';
import { requestOffer } from '@/features/account/lib/offer';
import {
  getPublishedCandidates, isMoveRunning, subscribeCandidates, subscribeMoveRunning,
} from '@/features/account/lib/moveState';

const AVATAR_FILL = '#0070f3'; // the chip's avatar fill (4.55 : 1 under the white initial)

/**
 * The Account dialog (ACCOUNT-CONTRACT §5, v0.50.0). It replaces the Cloud Storage modal: no radios, no settings (Export
 * Attribution and the caution switch are Settings', §11.2), and it writes nothing but the session.
 *
 * - `role="dialog"`, `aria-modal`, labelled by its title, `data-sf="account"`. ×, Escape and the backdrop close it.
 * - Focus starts on the title (`tabindex="-1"`) at every opening, and returns to the chip on close.
 * - It stays open through a sign-in and switches to its signed-in view (§6.2): it renders outside `RepositoryGate`, so
 *   the switch gate closing does not unmount it.
 * - Signed in: the candidates line and "Review…" (§5, §7.2): the count states only what is certain; with only uncounted
 *   candidates, "Review…" alone. "Review…" closes this dialog and opens the move's.
 * - **Sign out is refused while a move runs** (§7.4: the move holds the account's lock and its records must settle).
 */
export function AccountDialog({ onClose }: { onClose: () => void }) {
  const { firebaseAvailable, signOut } = useAuth();
  const session = useSession();
  const { handleSignIn, showTosModal, handleTosAccepted, handleTosCancel, signInError, setupFailed, signingIn } = useSignInWithTosGate();
  const [signingOut, setSigningOut] = useState(false);
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const user = session.status === 'signedIn' ? session.user : null;
  // The candidates as `MoveCandidatesSource` last read them; this dialog imports no Firestore writer (E1/F2).
  const published = useSyncExternalStore(subscribeCandidates, getPublishedCandidates, () => null);
  const candidates = user && published?.uid === user.uid ? published.candidates : null;
  const moveRunning = useSyncExternalStore(subscribeMoveRunning, isMoveRunning, () => false);

  useEffect(() => {
    titleRef.current?.focus();
    return () => { document.querySelector<HTMLElement>('[data-sf="chip"]')?.focus(); };
  }, []);
  useEffect(() => { titleRef.current?.focus(); }, [user?.uid]); // the view changed under the open dialog

  useEffect(() => {
    if (showTosModal) return undefined; // Escape belongs to the Terms dialog while it is open
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, showTosModal]);

  const handleSignOut = async () => {
    if (isMoveRunning()) return; // refused while a move runs (§7.4)
    setSigningOut(true);
    try { await signOut(); } finally { setSigningOut(false); }
  };

  const providerButton = (provider: Provider, label: string, logo: React.ReactNode) => (
    <button
      type="button"
      onClick={() => handleSignIn(provider)}
      disabled={!firebaseAvailable || signingIn !== null}
      className="flex min-w-0 flex-1 basis-0 items-center justify-center gap-2 rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {logo}
      <span>{signingIn === provider ? SIGNING_IN : label}</span>
    </button>
  );

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 font-sans"
        onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-sf="account"
          className="relative mx-4 w-full max-w-md rounded-lg bg-white p-6 shadow-lg dark:bg-zinc-900"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <CloseIcon />
          </button>
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="pr-8 text-lg font-semibold outline-none">
            {user ? ACCOUNT_SIGNED_IN_TITLE : ACCOUNT_SIGNED_OUT_TITLE}
          </h2>

          {!user && (
            <>
              <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                <Segments value={accountSignedOutText(APP_WORDS)} />
              </p>
              <div className="mt-4 flex gap-2">
                {providerButton('google', SIGN_IN_WITH_GOOGLE, (
                  <span className="flex h-[18px] w-[18px] items-center justify-center rounded-sm bg-white">
                    <GoogleLogo size={14} />
                  </span>
                ))}
                {providerButton('microsoft', SIGN_IN_WITH_MICROSOFT, <MicrosoftLogo size={18} />)}
              </div>
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{MICROSOFT_NOTE}</p>
              {!firebaseAvailable && <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{NO_FIREBASE_TEXT}</p>}
              {signInError && (
                <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
                  <Segments value={signInError} />
                </p>
              )}
            </>
          )}

          {user && (
            <>
              <div className="mt-3 flex items-center gap-3 rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-800" data-msb="identity">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white"
                  style={{ backgroundColor: AVATAR_FILL }}
                  aria-hidden="true"
                >
                  {chipFirstName(user.displayName, user.email).charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{accountFullName(user.displayName, user.email)}</p>
                  {user.email && <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{user.email}</p>}
                </div>
              </div>
              <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">{accountSavedText(APP_WORDS)}</p>
              {user && candidates && candidates.list.length > 0 && (
                <p className="mt-3 text-sm" data-msb="account-candidates">
                  {candidates.counted > 0 && <>{candidatesText(candidates.counted, APP_WORDS)}{' '}</>}
                  <button
                    type="button"
                    className="font-medium text-blue-600 underline hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                    onClick={() => { requestOffer(user.uid, 'review'); onClose(); }}
                  >
                    {REVIEW}
                  </button>
                </p>
              )}
              <button
                type="button"
                onClick={() => { void handleSignOut(); }}
                disabled={signingOut || moveRunning}
                className="mt-4 rounded border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {signingOut ? SIGNING_OUT : SIGN_OUT}
              </button>
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400"><Segments value={signOutHint(APP_WORDS)} /></p>
              {setupFailed && (
                <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
                  <Segments value={setupFailed} />
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {showTosModal && <TermsDialog onAccept={handleTosAccepted} onCancel={handleTosCancel} />}
    </>
  );
}
