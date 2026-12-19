// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Settings } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { useUnreachableRetry, isFirstLoadUnreachable, type LoadState } from '@/features/account/hooks/useUnreachableRetry';
import { addToastGlobal } from '@/components/Toast';
import { describeStorageError, describeWriteError } from '@/lib/storage/localStorage';
import { sameSettingsContent } from '@/lib/storage/sameContent';

export function useSettings() {
  const { repository } = useRepository();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  // v0.50.0 (§6.2): a first load that failed is unreachable; the page shows the body and the hook keeps trying.
  const [loadState, setLoadState] = useState<LoadState>('loading');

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
  // Fix round 2 (M-10, M-11): the copies handed to a save that has not
  // settled, and the read order. See `useProject`.
  const inFlightRef = useRef(0);
  const inFlightCopiesRef = useRef(new Set<{ copy: Settings }>());
  const baseRef = useRef<Settings | null>(null);
  const saveVersionRef = useRef(0);
  const readSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  const persistSettingsFn = useCallback(async (s: Settings) => {
    inFlightRef.current += 1;
    // Registered BEFORE the save is called: from here a read may show it.
    const entry = { copy: s };
    inFlightCopiesRef.current.add(entry);
    try {
      await repository.saveSettings(s);
      baseRef.current = s; // a save this hook saw land
      saveVersionRef.current += 1; // rule 2
    } catch (err) {
      addToastGlobal(
        describeWriteError(err, 'Failed to save settings. Please check your connection.'),
        'error',
      );
      throw err;
    } finally {
      inFlightRef.current -= 1;
      inFlightCopiesRef.current.delete(entry);
    }
  }, [repository]);
  // v0.50.0 (the SPEC's §5.3): a retry sends the current value (C6). A retry after the page is left writes nothing and
  // is recorded lost (E1: no guarded write here), so it never lands over another device's newer change.
  const { save: persistSettings, flush, isPending, supersedeFailed } = useDebouncedSave<Settings>(persistSettingsFn, undefined, {
    current: () => settingsRef.current,
  });

  const hasUnsentEdit = useCallback(
    () => isPending() || inFlightRef.current > 0,
    [isPending],
  );

  /** Rule 4: the answer is a copy this hook already knows (base or in flight). */
  const isOwnCopy = useCallback((s: Settings | null) => {
    if (sameSettingsContent(s, baseRef.current)) return true;
    for (const { copy } of inFlightCopiesRef.current) {
      if (sameSettingsContent(s, copy)) return true;
    }
    return false;
  }, []);

  /** A read failed: a first load is unreachable (§6.2); a later one keeps what loaded and toasts (I2: never a refusal). */
  const readFailed = useCallback((err: unknown) => {
    const code = (err as { code?: string })?.code;
    if (isFirstLoadUnreachable(err, settingsRef.current)) {
      setLoadState('unreachable'); // §6.2: the body says so and the hook keeps trying; no toast
      return;
    }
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
  }, []);

  const reload = useCallback(async () => {
    const seq = ++readSeqRef.current;
    const saveVersion = saveVersionRef.current;
    try {
      const s = await repository.getSettings();
      if (!mountedRef.current) return; // v0.49.2 rule 1
      if (seq < appliedSeqRef.current) return; // older than the read last applied
      if (saveVersionRef.current !== saveVersion) {
        // v0.49.2 rule 2: a save landed while this read was out. Read again,
        // unless a newer read is already out.
        if (seq === readSeqRef.current) void reloadRef.current();
        return;
      }
      // v0.49.2 rule 4: nobody else changed them; keep the person's copy.
      if (hasUnsentEdit() && isOwnCopy(s)) return;
      if (hasUnsentEdit()) supersedeFailed(); // C6
      baseRef.current = s; // rules 3 and 5
      appliedSeqRef.current = seq;
      settingsRef.current = s;
      setSettings(s);
      setLoadState('loaded');
    } catch (err) {
      if (!mountedRef.current) return; // v0.49.2 rule 1
      readFailed(err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [repository, hasUnsentEdit, isOwnCopy, supersedeFailed, readFailed]);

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

  useUnreachableRetry(loadState === 'unreachable', reload);

  return { settings, loading, loadState, retryLoad: reload, updateSettings, flush };
}
