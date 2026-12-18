// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useId, useRef } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { TermsDialog } from '@/features/account/components/TermsDialog';
import { Segments } from '@/features/account/components/Segments';
import { ExportAttribution } from '@/features/settings/components/ExportAttribution';
import { LocalStorageWarningToggle } from '@/features/settings/components/LocalStorageWarningToggle';
import { GoogleLogo } from '@/components/icons/GoogleLogo';
import { MicrosoftLogo } from '@/components/icons/MicrosoftLogo';
import { useSignInWithTosGate } from '@/hooks/useSignInWithTosGate';
import { normalizeDisplayName } from '@/lib/utils/getFirstName';

interface CloudStorageModalProps {
  onClose: () => void;
}

export function CloudStorageModal({ onClose }: CloudStorageModalProps) {
  const {
    user,
    firebaseAvailable,
    signOut,
  } = useAuth();
  const {
    handleSignIn,
    showTosModal,
    handleTosAccepted,
    handleTosCancel,
    signInError,
  } = useSignInWithTosGate();

  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  // Focus the dialog on mount for keyboard accessibility.
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  // Escape dismissal.
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  /** The X and the backdrop. */
  const close = onClose;
  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) close();
  };

  const handleSignOut = async () => {
    // v0.50.0 (W6 of the wiring): this window keeps only sign-in and sign-out, through the session. There is no
    // storage choice and no upload here any more (C§3.1, D1); the Account dialog replaces the window at item 2.
    await signOut();
  };

  if (!firebaseAvailable) {
    // Fallback: Firebase not configured. Render a minimal placeholder modal
    // so Settings users aren't stranded; they can still dismiss.
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={handleBackdropClick}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          className="relative mx-4 w-full max-w-md rounded-lg bg-white p-6 shadow-lg outline-none dark:bg-zinc-900"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <CloseIcon />
          </button>
          <h2 id={titleId} className="text-lg font-semibold">Cloud Storage</h2>
          <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
            Cloud storage is not configured in this build.
          </p>
        </div>
      </div>
    );
  }

  const isSignedIn = !!user;
  const displayName = normalizeDisplayName(user?.displayName) || user?.email || '';

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={handleBackdropClick}
      >
        <div
          ref={dialogRef}
          tabIndex={-1}
          className="relative mx-4 w-full max-w-md rounded-lg bg-white p-6 shadow-lg outline-none dark:bg-zinc-900"
        >
          {/* Close button */}
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="absolute right-3 top-3 rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <CloseIcon />
          </button>

          {/* Title */}
          <h2 id={titleId} className="mb-1 pr-8 text-lg font-semibold">
            Cloud Storage
          </h2>

          {/* ── Storage section ───────────────────────────────────────── */}
          <section className="mt-4">
            <h3 className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Storage
            </h3>

            {/* Signed-out content */}
            {!isSignedIn && (
              <>
                <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                  Sign in to enable cloud storage and sharing.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleSignIn('google')}
                    className="flex min-w-0 flex-1 items-center justify-start gap-2 rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    <span className="flex h-[18px] w-[18px] items-center justify-center rounded-sm bg-white">
                      <GoogleLogo size={14} />
                    </span>
                    <span>Sign in with Google</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSignIn('microsoft')}
                    className="flex min-w-0 flex-1 items-center justify-start gap-2 rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                  >
                    <MicrosoftLogo size={18} />
                    <span>Sign in with Microsoft</span>
                  </button>
                </div>
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  Microsoft sign-in requires a work or school account. For a
                  personal account, use Google.
                </p>
                {signInError && (
                  <p className="mt-2 text-sm text-red-600 dark:text-red-400">
                    <Segments value={signInError} />
                  </p>
                )}
              </>
            )}

            {/* Signed-in content */}
            {isSignedIn && (
              <>
                <div className="mt-3 flex items-center justify-between rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-800">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{displayName}</p>
                    {user?.email && (
                      <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {user.email}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="ml-3 shrink-0 text-sm font-medium text-red-600 hover:text-red-700 disabled:opacity-50 dark:text-red-400 dark:hover:text-red-300"
                  >
                    Sign out
                  </button>
                </div>
              </>
            )}
          </section>

          <hr className="my-5 border-zinc-200 dark:border-zinc-800" />

          {/* ── Export Attribution section ────────────────────────────── */}
          <section>
            <ExportAttribution />
          </section>

          <hr className="my-5 border-zinc-200 dark:border-zinc-800" />

          {/* ── Notifications section ─────────────────────────────────── */}
          <section>
            <h3 className="mb-2 text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Notifications
            </h3>
            <LocalStorageWarningToggle />
          </section>
        </div>
      </div>

      {showTosModal && (
        <TermsDialog
          onAccept={handleTosAccepted}
          onCancel={handleTosCancel}
        />
      )}
    </>
  );
}

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
