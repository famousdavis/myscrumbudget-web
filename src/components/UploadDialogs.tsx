// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect } from 'react';
import { BaseDialog, ConfirmDialog } from '@/components/BaseDialog';
import { CLEAR_LOCAL_DATA_QUESTION } from '@/lib/storage/localUpload';

/**
 * While this is on screen no key reaches the page's own shortcuts (Ctrl+Z, the
 * allocation grid's keys, the window's Escape). They listen on `document`; this
 * listens on `window`, in the capture phase, which comes first. Tab, Enter and
 * Space keep working: those are the browser's, not a listener's.
 */
export function PageShortcutsOff({ onEscape }: { onEscape?: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') onEscape?.();
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [onEscape]);
  return null;
}

/** Covers the page while an upload started in Settings runs. Nothing closes it but the end of the upload. */
export function UploadingDialog() {
  return (
    <BaseDialog title="Upload Local Data to Cloud">
      <PageShortcutsOff />
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Uploading data to cloud...
      </p>
    </BaseDialog>
  );
}

/** Asked after an upload. Every way out of it reloads the page (see `useLocalUpload`), so Escape is Cancel. */
export function ClearLocalDataDialog({ onClear, onKeep }: { onClear: () => void; onKeep: () => void }) {
  return (
    <>
      <PageShortcutsOff onEscape={onKeep} />
      <ConfirmDialog
        title="Clear Local Data"
        message={CLEAR_LOCAL_DATA_QUESTION}
        confirmLabel="Clear Local Data"
        onConfirm={onClear}
        onCancel={onKeep}
      />
    </>
  );
}
