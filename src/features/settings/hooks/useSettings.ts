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
import { sameSettingsContent } from '@/lib/storage/sameContent';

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
  // is `useProject`'s (read its comment): `baseRef` is the last copy this hook
  // knows, and an answer that arrives while an edit is unsent is applied only
  // if someone else changed the four keys this hook writes, exactly as v0.49.1
  // did; otherwise the person's copy is kept.
  //
  // v0.49.2 (F4): the live value is held in `settingsRef` and every edit is
  // computed from it and saved OUTSIDE any `setState` updater, as in
  // `useProject`, so whether an edit is unsent never depends on when React
  // runs an updater.
  const settingsRef = useRef<Settings | null>(null);
  const inFlightRef = useRef(0);
  const baseRef = useRef<Settings | null>(null);
  const baseVersionRef = useRef(0);
  const mountedRef = useRef(true);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  const setBase = useCallback((s: Settings | null) => {
    baseRef.current = s;
    baseVersionRef.current += 1;
  }, []);

  const persistSettingsFn = useCallback(async (s: Settings) => {
    inFlightRef.current += 1;
    try {
      await repository.saveSettings(s);
      setBase(s);
    } catch (err) {
      addToastGlobal(
        describeWriteError(err, 'Failed to save settings. Please check your connection.'),
        'error',
      );
      throw err;
    } finally {
      inFlightRef.current -= 1;
    }
  }, [repository, setBase]);
  const { save: persistSettings, flush, isPending } = useDebouncedSave<Settings>(persistSettingsFn);

  const hasUnsentEdit = useCallback(
    () => isPending() || inFlightRef.current > 0,
    [isPending],
  );

  const reload = useCallback(async () => {
    const version = baseVersionRef.current;
    try {
      const s = await repository.getSettings();
      if (!mountedRef.current) return; // v0.49.2 rule 1
      if (baseVersionRef.current !== version) {
        // v0.49.2 rule 2: older than what this hook already knows. Read again.
        void reloadRef.current();
        return;
      }
      // v0.49.2 rule 4: nobody else changed them; keep the person's copy.
      if (hasUnsentEdit() && sameSettingsContent(s, baseRef.current)) return;
      setBase(s); // rules 3 and 5
      settingsRef.current = s;
      setSettings(s);
    } catch (err) {
      if (!mountedRef.current) return; // v0.49.2 rule 1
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
      if (mountedRef.current) setLoading(false);
    }
  }, [repository, hasUnsentEdit, setBase]);

  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);

  // v0.49.2 rule 1: nothing this hook started runs on after it unmounts.
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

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
      const prev = settingsRef.current;
      if (!prev) return;
      const updated = updater(prev);
      settingsRef.current = updated;
      setSettings(updated);
      persistSettings(updated);
    },
    [persistSettings]
  );

  return { settings, loading, updateSettings, flush };
}
