// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

/**
 * v0.50.0 (W6 of the wiring): the Settings section keeps only sign-in and sign-out, through the session. The storage
 * choice, both uploads and "Switch to Local" are gone with v0.49.3's storage mode (C§3.1, D1): signing in IS using the
 * account. The move (item 3) replaces the upload; item 2 removes this section (SPEC §11).
 */
import { useAuth } from '@/components/AuthProvider';
import { CollapsibleSection } from '@/components/CollapsibleSection';
import { TermsDialog } from '@/features/account/components/TermsDialog';
import { Segments } from '@/features/account/components/Segments';
import { useSignInWithTosGate } from '@/hooks/useSignInWithTosGate';

export function CloudStorageSection() {
  const { user, loading: authLoading, firebaseAvailable, signOut } = useAuth();
  const {
    handleSignIn,
    showTosModal,
    handleTosAccepted,
    handleTosCancel,
    signInError,
  } = useSignInWithTosGate();

  if (!firebaseAvailable) return null;

  return (
    <div id="cloud-storage" className="scroll-mt-4">
    <CollapsibleSection title="Cloud Storage">
      <div className="space-y-4">
        {!authLoading && !user && (
          <div className="space-y-2">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Sign in to enable cloud storage.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => handleSignIn('google')}
                className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Sign in with Google
              </button>
              <button
                onClick={() => handleSignIn('microsoft')}
                className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                Sign in with Microsoft
              </button>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Microsoft sign-in requires a work or school account. For a
              personal account, use Google.
            </p>
            {signInError && (
              <p className="text-sm text-red-600 dark:text-red-400"><Segments value={signInError} /></p>
            )}
          </div>
        )}

        {user && (
          <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-800">
            <div>
              <p className="text-sm font-medium">{user.displayName}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{user.email}</p>
            </div>
            <button
              onClick={() => { void signOut(); }}
              className="rounded border border-red-300 px-3 py-1 text-sm text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-900/30"
            >
              Sign out
            </button>
          </div>
        )}
      </div>

      {showTosModal && (
        <TermsDialog
          onAccept={handleTosAccepted}
          onCancel={handleTosCancel}
        />
      )}
    </CollapsibleSection>
    </div>
  );
}
