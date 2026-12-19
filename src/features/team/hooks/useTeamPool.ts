// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { PoolMember, Project } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';
import { generateId } from '@/lib/utils/id';
import { recordOperation } from '@/features/account/lib/provenance';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { addToastGlobal } from '@/components/Toast';
import { describeStorageError, describeWriteError } from '@/lib/storage/localStorage';
import { samePoolContent } from '@/lib/storage/sameContent';

/** How often a pool that has never been read is read again (§6.2; the SPEC's B1). */
export const POOL_RETRY_MS = 15_000;

/** `loading` until the first read settles; `unreachable` while no read has ever applied; `loaded` after. */
export type TeamPoolLoadState = 'loading' | 'unreachable' | 'loaded';

export function useTeamPool() {
  // `uid`: where this page's writes go, so where their operations are recorded (provenance.ts, B21).
  const { repository, uid } = useRepository();
  // v0.50.0 (the SPEC's §6.1, LIVE-01; William: "Fold into v0.50.0"): `pool` is for display and is [] until a read has
  // applied; `poolRef.current` is null until then, and every edit is refused while it is null (as `useSettings` does),
  // because every edit writes the WHOLE pool, and an edit built on [] replaced the account's pool at 218482c.
  const [pool, setPool] = useState<PoolMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadState, setLoadState] = useState<TeamPoolLoadState>('loading');
  const failToastShownRef = useRef(false);

  // ── v0.49.2: a reload from the account never overwrites an unsent edit ──
  // The team pool lives in the settings document, and the settings listener
  // emits on any non-pending snapshot of it: this person's other tab or
  // device, and a per-user preference transaction (v0.42.0), whose own write
  // reaches the listener as non-pending even in this tab. Until v0.49.2 the
  // reload replaced the team pool at once, even with an edit still in the 500 ms
  // debounce or its save not yet settled; the save then landed, and the next
  // edit was built on the reverted copy and wrote the old value back. The rule
  // is `useProject`'s (read its comment): `baseRef` is the last copy this hook
  // knows, and an answer that arrives while an edit is unsent is applied only
  // if someone else changed the pool, exactly as v0.49.1 did; otherwise the
  // person's copy is kept.
  //
  // v0.49.2 (F4): the live pool is held in `poolRef` and every edit is
  // computed from it and saved OUTSIDE any `setState` updater, as in
  // `useProject`, so whether an edit is unsent never depends on when React
  // runs an updater.
  const poolRef = useRef<PoolMember[] | null>(null);
  // Fix round 2 (M-10, M-11): the copies handed to a save that has not
  // settled, and the read order. See `useProject`.
  const inFlightRef = useRef(0);
  const inFlightCopiesRef = useRef(new Set<{ copy: PoolMember[] }>());
  const baseRef = useRef<PoolMember[] | null>(null);
  const saveVersionRef = useRef(0);
  const readSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  const persistFn = useCallback(async (p: PoolMember[]) => {
    inFlightRef.current += 1;
    // Registered BEFORE the save is called: from here a read may show it.
    const entry = { copy: p };
    inFlightCopiesRef.current.add(entry);
    try {
      await repository.saveTeamPool(p);
      baseRef.current = p; // a save this hook saw land
      saveVersionRef.current += 1; // rule 2
    } catch (err) {
      addToastGlobal(
        describeWriteError(err, 'Failed to save team pool. Please check your connection.'),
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
  const { save: persist, flush, isPending, supersedeFailed } = useDebouncedSave<PoolMember[]>(persistFn, undefined, {
    current: () => poolRef.current,
  });

  /** v0.49.2 (F4): every edit goes through here, outside any updater. */
  const commit = useCallback((updated: PoolMember[]) => {
    poolRef.current = updated;
    setPool(updated);
    persist(updated);
  }, [persist]);

  const hasUnsentEdit = useCallback(
    () => isPending() || inFlightRef.current > 0,
    [isPending],
  );

  /** Rule 4: the answer is a copy this hook already knows (base or in flight). */
  const isOwnCopy = useCallback((p: PoolMember[] | null) => {
    if (samePoolContent(p, baseRef.current)) return true;
    for (const { copy } of inFlightCopiesRef.current) {
      if (samePoolContent(p, copy)) return true;
    }
    return false;
  }, []);

  /** A read failed: the pool keeps what loaded; one that never loaded is unreachable (§6.2). */
  const readFailed = useCallback((err: unknown) => {
    const code = (err as { code?: string })?.code;
    // A failed read never empties a pool that has loaded; one that never loaded stays unreachable until a retry applies.
    if (poolRef.current === null) setLoadState('unreachable');
    // One toast per run of failures, not one per automatic retry.
    if (code !== 'permission-denied' && !failToastShownRef.current) {
      failToastShownRef.current = true;
      // v0.31.0 (I2): see useSettings.reload for rationale. Silent on
      // permission-denied to avoid double-toasting with useSettings,
      // since both react to the same settings-listener bus emit.
      //
      // ⚠️ CHECKED 2026-09-14 (v0.41.0) AND UNAFFECTED: the guard above
      // returns before any describe* helper, so the write path's new
      // permission-aware message (`describeWriteError`, in `persistFn`) cannot
      // un-silence this. `deletePoolMember`'s read failure also stays on `describeStorageError` — it
      // returns a `reason` and never toasts, so it is neither path.
      addToastGlobal(
        describeStorageError(err, 'Failed to load team pool. Please check your connection.'),
        'error',
      );
    }
  }, []);

  const reload = useCallback(async () => {
    const seq = ++readSeqRef.current;
    const saveVersion = saveVersionRef.current;
    try {
      const p = await repository.getTeamPool();
      if (!mountedRef.current) return; // v0.49.2 rule 1
      if (seq < appliedSeqRef.current) return; // older than the read last applied
      if (saveVersionRef.current !== saveVersion) {
        // v0.49.2 rule 2: a save landed while this read was out. Read again,
        // unless a newer read is already out.
        if (seq === readSeqRef.current) void reloadRef.current();
        return;
      }
      // v0.49.2 rule 4: nobody else changed it; keep the person's copy.
      if (hasUnsentEdit() && isOwnCopy(p)) return;
      if (hasUnsentEdit()) supersedeFailed(); // C6
      baseRef.current = p; // rules 3 and 5
      appliedSeqRef.current = seq;
      poolRef.current = p;
      setPool(p);
      setLoadState('loaded');
      failToastShownRef.current = false;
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

  // §6.2: while no read has applied, read again every POOL_RETRY_MS and when the browser comes back online.
  useEffect(() => {
    if (loadState !== 'unreachable') return;
    const retry = () => { void reloadRef.current(); };
    const timer = setInterval(retry, POOL_RETRY_MS);
    window.addEventListener('online', retry);
    return () => { clearInterval(timer); window.removeEventListener('online', retry); };
  }, [loadState]);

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

  // Subscribe to cloud sync events for team pool
  useEffect(() => {
    return cloudSyncBus.subscribe((event) => {
      if (event === 'teamPool') reload();
    });
  }, [reload]);


  const addPoolMember = useCallback(
    (name: string, role: string): PoolMember | null => {
      const current = poolRef.current;
      if (current === null) return null; // not loaded: refused (LIVE-01)
      const member: PoolMember = { id: generateId(), name, role };
      commit([...current, member]);
      recordOperation(uid, { op: 'add', entity: 'pool-member', id: member.id }, { origin: true });
      return member;
    },
    [commit, uid],
  );

  const updatePoolMember = useCallback(
    (id: string, updates: Partial<Omit<PoolMember, 'id'>>) => {
      const current = poolRef.current;
      if (current === null) return; // not loaded: refused
      commit(current.map((m) =>
        m.id === id ? { ...m, ...updates } : m,
      ));
    },
    [commit],
  );

  const archivePoolMember = useCallback(
    (id: string) => {
      const current = poolRef.current;
      if (current === null) return; // not loaded: refused
      commit(current.map((m) =>
        m.id === id ? { ...m, archived: true } : m,
      ));
      recordOperation(uid, { op: 'update', entity: 'pool-member', id }, { origin: true });
    },
    [commit, uid],
  );

  const unarchivePoolMember = useCallback(
    (id: string) => {
      const current = poolRef.current;
      if (current === null) return; // not loaded: refused
      commit(current.map((m) => {
        if (m.id !== id) return m;
        // Strip the archived field rather than setting false — keeps round-trip
        // exports clean (no `archived: false` noise).
        const { archived: _drop, ...rest } = m;
        void _drop;
        return rest;
      }));
      recordOperation(uid, { op: 'update', entity: 'pool-member', id }, { origin: true });
    },
    [commit, uid],
  );

  const deletePoolMember = useCallback(
    async (id: string): Promise<{ ok: boolean; reason?: string; canArchive?: boolean }> => {
      // ⚠️ v0.38.0: this read decides whether a member is safe to delete. If it
      // throws, the honest answer is REFUSE, not "not in use" — an unreadable
      // project could be the one holding this member, and deleting on a failed
      // check is exactly the class of mistake this release exists to remove.
      let projects: Project[];
      try {
        projects = await repository.getProjects();
      } catch (err) {
        return {
          ok: false,
          reason: describeStorageError(
            err,
            'Could not check whether this member is in use. Please try again.',
          ),
          canArchive: false,
        };
      }
      const inUse = projects.some((p) =>
        (p.reforecasts ?? []).some((rf) =>
          (rf.assignments ?? []).some((a) => a.poolMemberId === id),
        ),
      );
      if (inUse) {
        // Reading from the same hook closure as the inUse check above — both share
        // the same staleness window. Do NOT "fix" this by reading from `poolRef`
        // prev parameter without also moving the inUse check, or the two lookups
        // will diverge.
        const member = pool.find((m) => m.id === id);
        if (member?.archived === true) {
          return {
            ok: false,
            reason:
              'This member appears in one or more reforecast scenarios and cannot be deleted. They are already archived and will not appear in future staffing.',
            canArchive: false,
          };
        }
        return {
          ok: false,
          reason:
            'This member appears in one or more reforecast scenarios. Because reforecasts preserve their own team snapshots, tracking down every assignment would be impractical. Archive this member instead to keep historical records intact while removing them from future staffing.',
          canArchive: true,
        };
      }
      const current = poolRef.current;
      if (current === null) return { ok: false, canArchive: false }; // not loaded: refused
      commit(current.filter((m) => m.id !== id));
      recordOperation(uid, { op: 'delete', entity: 'pool-member', id });
      return { ok: true };
    },
    [commit, pool, repository, uid],
  );

  return {
    pool,
    loading,
    /** `loaded` once a read has applied; edits are refused until then (LIVE-01). */
    loadState,
    retryLoad: reload,
    addPoolMember,
    updatePoolMember,
    archivePoolMember,
    unarchivePoolMember,
    deletePoolMember,
    flush,
  };
}
