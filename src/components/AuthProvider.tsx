// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

/**
 * The auth context, read from THE session store (v0.50.0, the SPEC's §4.2–§4.5; W2 of the wiring).
 *
 * Firebase's reports go onto the store's serial chain (`reportAuth`); the store runs the Terms check (from the server),
 * the first report's decision (once), the settle, and the after-settle writes. `useAuth()` keeps its shape: `user` is
 * the Firebase user only once the store has SETTLED that person, and `loading` is the store's `restoring`.
 *
 * ⚠️ W2 → W4 (the wiring's commits): until W4 installs the ending runner, the Terms and elsewhere endings and the
 * sign-out by choice still call v0.49.3's `performSignOutCleanup`, so this commit changes who decides, not what an
 * ending does. W4 replaces all three and deletes `signOutCleanup.ts`.
 */
import '@/features/account/lib/bootEntry';
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { isFirebaseAvailable } from '@/lib/firebase/config';
import {
  subscribeToAuth,
  signInWithMicrosoft as doSignInMicrosoft,
  signInWithGoogle as doSignInGoogle,
} from '@/lib/firebase/auth';
import { performSignOutCleanup } from '@/lib/auth/signOutCleanup';
import {
  getSessionStore, reportAuth, useSession, installSessionHandlers, beginInteractiveSignIn, endInteractiveSignIn,
} from '@/features/account/lib/sessionRuntime';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  firebaseAvailable: boolean;
  signInWithMicrosoft: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

async function interactive(run: () => Promise<void>): Promise<void> {
  beginInteractiveSignIn();
  try {
    await run();
  } catch (e) {
    endInteractiveSignIn(); // a closed or failed popup: nothing interactive follows
    throw e;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  useEffect(() => {
    const store = getSessionStore();
    // Interim (W2 → W4): v0.49.3's clean-up as the endings' steps, then the store's own completion.
    installSessionHandlers({
      termsEnding: async () => {
        try { await performSignOutCleanup(); } finally { store.completeEnding(); }
      },
      elsewhereEnding: async (u) => {
        try { await performSignOutCleanup(u.uid); } finally { store.completeEnding(); }
      },
    });
    if (!isFirebaseAvailable) {
      void reportAuth(null);
      return;
    }
    return subscribeToAuth((u) => {
      setFirebaseUser(u);
      void reportAuth(u);
    });
  }, []);

  const signInWithMicrosoft = useCallback(() => interactive(doSignInMicrosoft), []);
  const signInWithGoogle = useCallback(() => interactive(doSignInGoogle), []);
  const signOut = useCallback(async () => {
    const store = getSessionStore();
    store.beginEnding('choice'); // B7: the reason first, so the null that follows is this page's own
    try { await performSignOutCleanup(); } finally { store.completeEnding(); }
  }, []);

  const settled = session.status === 'signedIn' && firebaseUser !== null && firebaseUser.uid === session.user?.uid;
  return (
    <AuthContext.Provider value={{
      user: settled ? firebaseUser : null,
      loading: session.status === 'restoring',
      firebaseAvailable: isFirebaseAvailable,
      signInWithMicrosoft,
      signInWithGoogle,
      signOut,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
