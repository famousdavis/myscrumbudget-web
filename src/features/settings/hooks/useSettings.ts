// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Settings } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { addToastGlobal } from '@/components/Toast';
import { describeStorageError, describeWriteError } from '@/lib/storage/localStorage';

export function useSettings() {
  const { repository } = useRepository();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);

  // ── v0.49.2: a reload from the account never overwrites an unsent edit ──
  // Settings live in the settings document, and the settings listener
  // emits on any non-pending snapshot of it: this person's other tab or
  // device, and a per-user preference transaction (v0.42.0), whose own write
  // reaches the listener as non-pending even in this tab. Until v0.49.2 the
  // reload replaced them at once, even with an edit still in the 500 ms
  // debounce or its save not yet settled; the save then landed, and the next
  // edit was built on the reverted copy and wrote the old value back. The rule
  // is `useProject`'s: while an edit is unsent a reload is DEFERRED until the
  // last save settles (resolved or rejected), and a read an edit overtook is
  // discarded and re-run. When and what a save writes is unchanged.
  const inFlightRef = useRef(0);
  const editGenRef = useRef(0);
  const reloadDeferredRef = useRef(false);
  const afterSaveSettledRef = useRef<() => void>(() => {});

  const persistSettingsFn = useCallback(async (s: Settings) => {
    inFlightRef.current += 1;
    try {
      await repository.saveSettings(s);
    } catch (err) {
      addToastGlobal(
        describeWriteError(err, 'Failed to save settings. Please check your connection.'),
        'error',
      );
      throw err;
    } finally {
      inFlightRef.current -= 1;
      afterSaveSettledRef.current();
    }
  }, [repository]);
  const { save: queueSave, flush, isPending } = useDebouncedSave<Settings>(persistSettingsFn);
  // v0.49.2: every edit goes through here, so the edit counter sees it.
  const persistSettings = useCallback((value: Settings) => {
    editGenRef.current += 1;
    queueSave(value);
  }, [queueSave]);

  const hasUnsentEdit = useCallback(
    () => isPending() || inFlightRef.current > 0,
    [isPending],
  );

  const reload = useCallback(async () => {
    if (hasUnsentEdit()) {
      reloadDeferredRef.current = true;
      return;
    }
    const gen = editGenRef.current;
    try {
      const s = await repository.getSettings();
      if (editGenRef.current !== gen) {
        // v0.49.2: an edit was made while this read was out, so its answer
        // predates it. Do not apply it; read again once the edit has landed.
        reloadDeferredRef.current = true;
        afterSaveSettledRef.current();
        return;
      }
      setSettings(s);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'permission-denied') {
        // v0.31.0 (I2): permission-denied is silent across the cloud-sync
        // chain. The listener emitted a bus event that brought us here;
        // useSettings and useTeamPool both react to the same event, so
        // toasting in either would produce a confusing duplicate. Silent
        // eviction is intentional — users who lost access (sign-out
        // cascade, admin revocation) typically already know.
        //
        // ⚠️ CHECKED 2026-09-14 (v0.41.0) AND UNAFFECTED: the guard above
        // returns before any describe* helper, so giving the WRITE path a
        // permission-aware message (`describeWriteError`, in `persistSettingsFn`) cannot
        // un-silence this. See the reason for the asymmetry at that helper.
        addToastGlobal(
          describeStorageError(err, 'Failed to load settings. Please check your connection.'),
          'error',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [repository, hasUnsentEdit]);

  // v0.49.2: runs a deferred reload once nothing is unsent.
  useEffect(() => {
    afterSaveSettledRef.current = () => {
      if (!reloadDeferredRef.current || hasUnsentEdit()) return;
      reloadDeferredRef.current = false;
      void reload();
    };
  }, [reload, hasUnsentEdit]);

  // Fetch-on-mount + cloudSyncBus subscription — externally driven, not cascading.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  // Subscribe to cloud sync events for settings
  useEffect(() => {
    return cloudSyncBus.subscribe((event) => {
      if (event === 'settings') reload();
    });
  }, [reload]);


  const updateSettings = useCallback(
    (updater: (prev: Settings) => Settings) => {
      setSettings((prev) => {
        if (!prev) return prev;
        const updated = updater(prev);
        persistSettings(updated);
        return updated;
      });
    },
    [persistSettings]
  );

  return { settings, loading, updateSettings, flush };
}
