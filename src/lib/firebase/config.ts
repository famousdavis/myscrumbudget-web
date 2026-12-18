// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeFirestore, getFirestore, memoryLocalCache, terminate, type Firestore } from 'firebase/firestore';
import { getAuth, type Auth } from 'firebase/auth';
import { getFunctions, type Functions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

/**
 * Firebase is only initialized when config is present.
 * When env vars are missing (e.g., deployment without Firebase),
 * `db` and `auth` are null and the app operates in local-only mode.
 * The Settings UI hides the cloud toggle when Firebase is unavailable.
 */
const isFirebaseConfigured = Boolean(firebaseConfig.apiKey);

const app = isFirebaseConfigured
  ? (getApps().length === 0 ? initializeApp(firebaseConfig) : getApp())
  : null;

// Use initializeFirestore (not getFirestore) for cache configuration.
// memoryLocalCache avoids stale IndexedDB cache issues (see ARCHITECTURE.md §21.5).
// HMR guard: initializeFirestore throws if called twice with different options.
let db: Firestore | null = null;
if (app) {
  try {
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
  } catch {
    // Already initialized during HMR — return existing instance
    db = getFirestore(app);
  }
}

const auth: Auth | null = app ? getAuth(app) : null;

// Firebase Functions instance — explicit region (us-central1) per Step 0g audit.
// All four invitation callables (sendInvitationEmail, claimPendingInvitations,
// revokeInvite, resendInvite) are deployed there. Do not omit the region.
const functions: Functions | null = app ? getFunctions(app, 'us-central1') : null;

/** True when Firebase SDK is initialized and available. */
const isFirebaseAvailable = isFirebaseConfigured && app !== null;

/**
 * v0.50.0 (the SPEC's §4.7, B6): ends the current instance and installs a fresh one on the same app, in the same task
 * (measured to work after `terminate`). `db` is a live binding: every importer sees the new instance. A repository made
 * before this call keeps the old instance (§5.4), so every call it makes rejects `failed-precondition`.
 */
function replaceFirestore(): Firestore | null {
  if (!app || !db) return db;
  const old = db;
  void terminate(old).catch(() => { /* already terminated */ });
  db = initializeFirestore(app, { localCache: memoryLocalCache() });
  return db;
}

export { app, db, auth, functions, isFirebaseAvailable, replaceFirestore };
