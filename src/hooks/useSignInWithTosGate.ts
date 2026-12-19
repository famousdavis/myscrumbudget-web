// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { isTosAccepted, setTosAcceptedVersion } from '@/lib/tos/tosHelpers';
import { TOS_STORAGE_KEY, TOS_VERSION } from '@/lib/tos/tosConstants';
import { SETUP_FAILED, signInErrorMessage, type Provider, type Segments } from '@/lib/spert-account';
import { APP_WORDS } from '@/features/account/lib/words';
import { onSetupFailed } from '@/features/account/lib/sessionRuntime';

/**
 * The one sign-in of every place that can start one (the Account dialog and the invitation banner; ACCOUNT-CONTRACT
 * §6, v0.50.0). Consumers render `<TermsDialog>` while `showTosModal`.
 *
 * - **The Terms gate (§6.1):** with no current acceptance in this browser, the dialog opens first; accepting stores the
 *   version, then opens the popup. Cancel shows nothing.
 * - **D22:** if the popup closes or fails, the stored acceptance is removed, so the next sign-in in this browser shows
 *   the Terms again.
 * - **Errors (§6.3):** `signInErrorMessage` from the module, the same words everywhere; the next attempt clears them. A
 *   failed acceptance-record write after the sign-in (`spert/setup-failed`) is shown here too.
 * - **While the popup is open** `signingIn` names the provider: both buttons are disabled and the pressed one reads
 *   "Signing in…".
 */
export function useSignInWithTosGate(): {
  handleSignIn: (provider: Provider) => void;
  showTosModal: boolean;
  handleTosAccepted: () => void;
  handleTosCancel: () => void;
  signInError: Segments | null;
  /**
   * The setup-failed line alone, for the dialog's signed-in view (contract §6.3; the blind PR reviews' P-02): it fires
   * after the settle, when the signed-out view is gone. Kept apart from `signInError` so an earlier attempt's error is
   * never shown to a person who has since signed in. Cleared when a sign-in starts.
   */
  setupFailed: Segments | null;
  signingIn: Provider | null;
} {
  const { signInWithGoogle, signInWithMicrosoft } = useAuth();

  const [signInError, setSignInError] = useState<Segments | null>(null);
  const [setupFailed, setSetupFailed] = useState<Segments | null>(null);
  const [pendingProvider, setPendingProvider] = useState<Provider | null>(null);
  const [showTosModal, setShowTosModal] = useState(false);
  const [signingIn, setSigningIn] = useState<Provider | null>(null);

  useEffect(() => onSetupFailed(() => {
    const line = signInErrorMessage(SETUP_FAILED, 'google', APP_WORDS);
    setSignInError(line);
    setSetupFailed(line);
  }), []);

  const doSignIn = useCallback(async (provider: Provider) => {
    setSignInError(null);
    setSetupFailed(null);
    setSigningIn(provider);
    try {
      await (provider === 'google' ? signInWithGoogle() : signInWithMicrosoft());
    } catch (error) {
      try { localStorage.removeItem(TOS_STORAGE_KEY); } catch { /* unavailable */ } // D22
      const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
      setSignInError(signInErrorMessage(code, provider, APP_WORDS));
    } finally {
      setSigningIn(null);
    }
  }, [signInWithGoogle, signInWithMicrosoft]);

  const handleSignIn = useCallback((provider: Provider) => {
    if (signingIn) return;
    if (!isTosAccepted()) {
      setPendingProvider(provider);
      setShowTosModal(true);
      return;
    }
    void doSignIn(provider);
  }, [doSignIn, signingIn]);

  const handleTosAccepted = useCallback(() => {
    setShowTosModal(false);
    setTosAcceptedVersion(TOS_VERSION);
    if (pendingProvider) void doSignIn(pendingProvider);
    setPendingProvider(null);
  }, [pendingProvider, doSignIn]);

  const handleTosCancel = useCallback(() => {
    setShowTosModal(false);
    setPendingProvider(null);
  }, []);

  return { handleSignIn, showTosModal, handleTosAccepted, handleTosCancel, signInError, setupFailed, signingIn };
}
