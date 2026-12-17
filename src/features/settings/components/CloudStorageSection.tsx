// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useCallback, useRef } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { CollapsibleSection } from '@/components/CollapsibleSection';
import { ConfirmDialog } from '@/components/BaseDialog';
import { TosConsentModal } from '@/components/TosConsentModal';
import { useToast } from '@/components/Toast';
import type { StorageMode } from '@/lib/storage/storageMode';
import { useRepository } from '@/components/RepositoryProvider';
import { createLocalStorageRepository, describeStorageError } from '@/lib/storage/localStorage';
import {
  clearUploaded, finishFocusedEdit, uploadLocalProjects,
  CLEAR_LOCAL_DATA_QUESTION, UPLOAD_MAKES_NEW_COPIES, USE_CLOUD_WITHOUT_UPLOADING,
} from '@/lib/storage/localUpload';
import type { Project } from '@/types/domain';
import { sanitizeFirebaseError } from '@/lib/firebase/errors';
import { setOriginRef } from '@/lib/storage/fingerprint';
import { setHasUploaded } from '@/lib/storage/cloudFlipHelpers';
import { useSignInWithTosGate } from '@/hooks/useSignInWithTosGate';

export function CloudStorageSection() {
  const { user, loading: authLoading, firebaseAvailable, signOut } = useAuth();
  const { addToast } = useToast();
  const {
    handleSignIn,
    showTosModal,
    handleTosAccepted,
    handleTosCancel,
    signInError,
  } = useSignInWithTosGate();

  const { repository, mode, switchMode } = useRepository();
  const [showUploadConfirm, setShowUploadConfirm] = useState(false);
  const [showReuploadConfirm, setShowReuploadConfirm] = useState(false);
  const [showCleanupConfirm, setShowCleanupConfirm] = useState(false);
  const [showSwitchToLocalConfirm, setShowSwitchToLocalConfirm] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationResult, setMigrationResult] = useState<string | null>(null);
  const [localProjectCount, setLocalProjectCount] = useState(0);
  // What the last upload sent: the only projects "Clear Local Data" may remove.
  const sentRef = useRef<Project[]>([]);

  // Hoisted above the firebaseAvailable early-return so all hooks run in the
  // same order on every render. In practice firebaseAvailable is derived from
  // env vars and is constant at runtime, but placing a useCallback AFTER an
  // early return is still a Rules-of-Hooks violation.
  const switchToCloud = useCallback(() => {
    if (!user) return;
    switchMode('cloud');
    setHasUploaded();
    // In cloud mode, origin ref is the Firebase UID
    setOriginRef(user.uid);
    // ⚠️ The reload is now REDUNDANT, and is kept deliberately (v0.37.0).
    // switchMode re-derives the repository and re-runs the cloud-sync effect
    // on its own, so nothing here depends on the remount any more — which is
    // exactly the claim the old comment got wrong (it said the reload was what
    // made hooks fetch from Firestore; the reload actually DESTROYED the
    // module global that had just been set). Removing it is a separate
    // behaviour change with its own risks; it is a deliberate follow-up.
    window.location.reload();
  }, [user, switchMode]);

  // If Firebase is not configured, hide entirely
  if (!firebaseAvailable) return null;

  const handleModeChange = async (newMode: StorageMode) => {
    if (newMode === mode) return;

    if (newMode === 'cloud') {
      if (!user) return; // Can't switch to cloud without auth

      // Read through the ACTIVE repository — localStorage here, since this
      // branch only runs while mode !== 'cloud'.
      // ⚠️ v0.38.0: this read decides whether to offer an upload. On unreadable
      // storage it now throws; without this the mode switch aborts silently
      // mid-flow. Reporting and declining the switch is the safe direction — a
      // local→cloud upload built on a failed read would push a short dataset.
      let localProjects;
      try {
        localProjects = await repository.getProjects();
      } catch (err) {
        addToast(describeStorageError(err, 'Could not read local data.'), 'error');
        return;
      }

      if (localProjects.length > 0) {
        setLocalProjectCount(localProjects.length);
        setShowUploadConfirm(true);
      } else {
        // No local data — switch directly
        switchToCloud();
      }
    } else {
      // Switching to local — confirm first
      setShowSwitchToLocalConfirm(true);
    }
  };

  const confirmUpload = async () => {
    if (!user) return;
    setShowUploadConfirm(false);
    setMigrating(true);
    setMigrationResult(null);
    try {
      // Read through the ACTIVE repository, which is localStorage here: the
      // person is choosing Cloud.
      sentRef.current = await uploadLocalProjects(repository, user.uid);
      // ⚠️ ONLY NOW (v0.49.3). Switching first left this Settings page holding
      // this browser's settings with the account as its repository, so one edit
      // during the upload saved this browser's rates over the account's. And a
      // failed upload has nothing to undo.
      finishFocusedEdit();
      switchMode('cloud');
      setHasUploaded();
      reportUploaded(sentRef.current.length);
    } catch (error) {
      const msg = sanitizeFirebaseError(error);
      setMigrationResult(`Upload failed: ${msg}`);
      addToast('Upload failed. You\'re still using local storage.', 'error');
    } finally {
      setMigrating(false);
    }
  };

  /** Say what was uploaded, then offer to clear it here. */
  const reportUploaded = (count: number) => {
    setMigrationResult(`Uploaded ${count} project${count !== 1 ? 's' : ''} to cloud.`);
    addToast(`${count} project${count !== 1 ? 's' : ''} uploaded to cloud.`, 'success');
    setShowCleanupConfirm(true);
  };

  const confirmReupload = async () => {
    if (!user) return;
    setShowReuploadConfirm(false);
    setMigrating(true);
    setMigrationResult(null);
    try {
      // Reads localStorage directly because the active repository is Firestore in
      // cloud mode; this link exists to reach projects still in this browser.
      // ⚠️ They need not be this person's: since v0.49.3 a sign-out leaves them
      // here, for anyone who uses this browser.
      sentRef.current = await uploadLocalProjects(createLocalStorageRepository(), user.uid);
      setHasUploaded();
      reportUploaded(sentRef.current.length);
    } catch (error) {
      const msg = sanitizeFirebaseError(error);
      setMigrationResult(`Upload failed: ${msg}`);
      addToast('Upload failed.', 'error');
    } finally {
      setMigrating(false);
    }
  };

  const confirmSwitchToLocal = () => {
    switchMode('local');
    // Redundant since v0.37.0 — see the note in switchToCloud. Kept deliberately.
    window.location.reload();
  };

  const handleClearLocalData = async () => {
    setShowCleanupConfirm(false);
    try {
      if (user) await clearUploaded(sentRef.current, user.uid);
    } catch {
      // Ignore — clearing local data is best-effort
    }
    // Reload so hooks fetch from Firestore and cloud sync listeners are set up
    window.location.reload();
  };

  const handleSignOut = async () => {
    // Thin wrapper: performSignOutCleanup (invoked via useAuth().signOut) is
    // the canonical path. It saves the last edit, clears per-user keys,
    // resets storage mode (which re-derives the repository), revokes Firebase
    // credentials, and reloads. No component-local cleanup is needed.
    await signOut();
  };

  return (
    <div id="cloud-storage" className="scroll-mt-4">
    <CollapsibleSection title="Cloud Storage">
      <div className="space-y-4">
        {/* Storage mode toggle */}
        <div className="flex gap-6">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="storageMode"
              value="local"
              checked={mode === 'local'}
              onChange={() => handleModeChange('local')}
              disabled={migrating}
            />
            Local (browser only)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="storageMode"
              value="cloud"
              checked={mode === 'cloud'}
              onChange={() => handleModeChange('cloud')}
              disabled={migrating || !user}
            />
            Cloud (sync across devices)
          </label>
        </div>

        {/* Status indicator */}
        <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              mode === 'cloud' ? 'bg-green-500' : 'bg-zinc-400'
            }`}
          />
          {mode === 'cloud' && user
            ? `Cloud storage active — ${user.email}`
            : 'Using local storage'}
        </div>

        {/* Sign-in section */}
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
              <p className="text-sm text-red-600 dark:text-red-400">{signInError}</p>
            )}
          </div>
        )}

        {/* Account info */}
        {user && (
          <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-4 py-3 dark:bg-zinc-800">
            <div>
              <p className="text-sm font-medium">{user.displayName}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{user.email}</p>
            </div>
            <button
              onClick={handleSignOut}
              // Mirrors the two sibling controls in this file (:204, :215) and the
              // modal's own Sign out. This surface predates the modal by five
              // minor versions and the guard was never back-ported to it.
              disabled={migrating}
              className="rounded border border-red-300 px-3 py-1 text-sm text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-red-700 dark:text-red-400 dark:hover:bg-red-900/30"
            >
              Sign out
            </button>
          </div>
        )}

        {/* Re-upload button (cloud mode, already uploaded, idle) */}
        {mode === 'cloud' && user && !migrating && !showUploadConfirm && !showReuploadConfirm && (
          <button
            onClick={async () => {
              // Reads localStorage directly because the active repository is
              // Firestore in cloud mode; this button surfaces localStorage
              // stragglers left behind after a prior migration.
              const localRepo = createLocalStorageRepository();
              let localProjects;
              try {
                localProjects = await localRepo.getProjects();
              } catch (err) {
                addToast(describeStorageError(err, 'Could not read local data.'), 'error');
                return;
              }
              if (localProjects.length > 0) {
                setLocalProjectCount(localProjects.length);
                setShowReuploadConfirm(true);
              } else {
                addToast('No local projects to upload.', 'info');
              }
            }}
            className="text-sm text-blue-600 underline hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            Upload local data to cloud
          </button>
        )}

        {/* Migration progress */}
        {migrating && (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Uploading data to cloud...
          </p>
        )}

        {/* Migration result */}
        {migrationResult && !migrating && (
          <div className={`rounded border px-3 py-2 text-sm ${
            migrationResult.startsWith('Upload failed')
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-400'
              : 'border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/30 dark:text-green-400'
          }`}>
            {migrationResult}
            <button
              onClick={() => setMigrationResult(null)}
              className="ml-2 text-xs underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Upload confirmation dialog (main local→cloud migration) */}
      {showUploadConfirm && (
        <ConfirmDialog
          title="Upload Local Data to Cloud"
          message={
            <>
              You have {localProjectCount} local project{localProjectCount !== 1 ? 's' : ''}.
              Upload them to the cloud?
              <span className="block mt-1 text-zinc-500 dark:text-zinc-400">
                {UPLOAD_MAKES_NEW_COPIES}
              </span>
            </>
          }
          confirmLabel="Upload to Cloud"
          alternative={{ label: USE_CLOUD_WITHOUT_UPLOADING, onSelect: switchToCloud }}
          onConfirm={confirmUpload}
          onCancel={() => setShowUploadConfirm(false)}
        />
      )}

      {/* Re-upload confirmation dialog (cloud-mode stragglers in localStorage) */}
      {showReuploadConfirm && (
        <ConfirmDialog
          title="Upload Local Data to Cloud"
          message={
            <>
              You have {localProjectCount} local project{localProjectCount !== 1 ? 's' : ''} in
              this browser.
              Upload them now?
              <span className="block mt-1 text-zinc-500 dark:text-zinc-400">
                {UPLOAD_MAKES_NEW_COPIES}
              </span>
            </>
          }
          confirmLabel="Upload to Cloud"
          onConfirm={confirmReupload}
          onCancel={() => setShowReuploadConfirm(false)}
        />
      )}

      {/* Cleanup dialog */}
      {showCleanupConfirm && (
        <ConfirmDialog
          title="Clear Local Data"
          message={CLEAR_LOCAL_DATA_QUESTION}
          confirmLabel="Clear Local Data"
          onConfirm={handleClearLocalData}
          onCancel={() => {
            // Mode already switched to cloud in confirmUpload — reload to sync hooks
            window.location.reload();
          }}
        />
      )}

      {/* Switch to local confirmation */}
      {showSwitchToLocalConfirm && (
        <ConfirmDialog
          title="Switch to Local Storage"
          message="Your cloud data will remain in the cloud but this device will use local storage. Continue?"
          confirmLabel="Switch to Local"
          onConfirm={confirmSwitchToLocal}
          onCancel={() => setShowSwitchToLocalConfirm(false)}
        />
      )}

      {/* ToS consent modal */}
      {showTosModal && (
        <TosConsentModal
          onAccept={handleTosAccepted}
          onCancel={handleTosCancel}
        />
      )}

    </CollapsibleSection>
    </div>
  );
}
