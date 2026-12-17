// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useRepository } from '@/components/RepositoryProvider';
import type { Repository } from '@/lib/storage/repository';
import { clearUploaded, finishFocusedEdit, uploadLocalProjects } from '@/lib/storage/localUpload';
import { flushAllAndWait } from '@/lib/storage/pendingSaveRegistry';
import { setHasUploaded } from '@/lib/storage/cloudFlipHelpers';
import { setStorageMode } from '@/lib/storage/storageMode';
import type { Project } from '@/types/domain';

/** `asking`: the upload is done, and "Clear Local Data" is on screen. The only way on is a reload. */
export type UploadPhase = 'idle' | 'uploading' | 'asking';

/**
 * An upload of this browser's projects, from the click to the reload, for the
 * Cloud Storage window and the Settings section alike (v0.49.3).
 *
 * ⚠️ THE APP NEVER CHANGES STORAGE UNDER AN OPEN PAGE. An upload ends by WRITING
 * the mode and reloading; it never calls `switchMode`. Every open page still
 * holds this browser's settings, people and projects, and saves them whole. Once
 * the account was its repository, one edit in the round trip before the
 * account's own copy arrived saved this browser's rates over the account's, and
 * an import preview opened before it replaced a live shared project. Until the
 * reload, every page keeps reading and writing this browser.
 */
export function useLocalUpload() {
  const { user } = useAuth();
  const { mode } = useRepository();
  const [phase, setPhase] = useState<UploadPhase>('idle');
  // What the upload sent: the only projects "Clear Local Data" may remove.
  const sentRef = useRef<Project[]>([]);
  // False once the person has left (the browser's Back): nobody is there to ask.
  const onScreenRef = useRef(false);
  const askingRef = useRef(false);
  useEffect(() => {
    onScreenRef.current = true;
    return () => {
      onScreenRef.current = false;
      // Left at the question, by Back or a link reached with the keyboard. The
      // stored mode and the header say Cloud while this page load still uses this
      // browser. (Strict mode's extra clean-up runs when the component first
      // appears, long before there can be a question.)
      if (askingRef.current) window.location.reload();
    };
  }, []);

  /** Upload, and return how many projects were sent. A failure rejects, and leaves everything as it was. */
  const upload = async (source: Repository, uid: string): Promise<number> => {
    setPhase('uploading');
    try {
      sentRef.current = await uploadLocalProjects(source, uid);
      // The last edit has to be saved BEFORE the mode says Cloud: from then on a
      // page that closes with no session drops what is still waiting.
      finishFocusedEdit();
      await flushAllAndWait();
      // Throws when the browser's storage is full. The projects have arrived by
      // then, but the app stays in local storage, so it must uncover the page.
      if (mode === 'local') setStorageMode('cloud');
    } catch (error) {
      setPhase('idle');
      throw error;
    }
    setHasUploaded();
    askingRef.current = onScreenRef.current;
    if (askingRef.current) setPhase('asking');
    else window.location.reload();
    return sentRef.current.length;
  };

  /** The question's answers. Both reload. */
  const keepAndReload = () => { window.location.reload(); };
  const clearAndReload = async () => {
    try {
      if (user) await clearUploaded(sentRef.current, user.uid);
    } catch {
      // Best-effort
    }
    window.location.reload();
  };

  return { phase, upload, clearAndReload, keepAndReload };
}
