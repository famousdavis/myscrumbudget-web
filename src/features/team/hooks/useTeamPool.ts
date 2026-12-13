// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { PoolMember, Project } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';
import { generateId } from '@/lib/utils/id';
import { ensureOriginRef, appendToChangeLog } from '@/lib/storage/fingerprint';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { addToastGlobal } from '@/components/Toast';
import { describeStorageError, describeWriteError } from '@/lib/storage/localStorage';

export function useTeamPool() {
  const { repository } = useRepository();
  const [pool, setPool] = useState<PoolMember[]>([]);
  const [loading, setLoading] = useState(true);

  // ── v0.49.2: a reload from the account never overwrites an unsent edit ──
  // The team pool lives in the settings document, and the settings listener
  // emits on any non-pending snapshot of it: this person's other tab or
  // device, and a per-user preference transaction (v0.42.0), whose own write
  // reaches the listener as non-pending even in this tab. Until v0.49.2 the
  // reload replaced the team pool at once, even with an edit still in the 500 ms
  // debounce or its save not yet settled; the save then landed, and the next
  // edit was built on the reverted copy and wrote the old value back. The rule
  // is `useProject`'s: while an edit is unsent a reload is DEFERRED until the
  // last save settles (resolved or rejected), and a read an edit overtook is
  // discarded and re-run. When and what a save writes is unchanged.
  const inFlightRef = useRef(0);
  const editGenRef = useRef(0);
  const reloadDeferredRef = useRef(false);
  const afterSaveSettledRef = useRef<() => void>(() => {});

  const persistFn = useCallback(async (p: PoolMember[]) => {
    inFlightRef.current += 1;
    try {
      await repository.saveTeamPool(p);
    } catch (err) {
      addToastGlobal(
        describeWriteError(err, 'Failed to save team pool. Please check your connection.'),
        'error',
      );
      throw err;
    } finally {
      inFlightRef.current -= 1;
      afterSaveSettledRef.current();
    }
  }, [repository]);
  const { save: queueSave, flush, isPending } = useDebouncedSave<PoolMember[]>(persistFn);
  // v0.49.2: every edit goes through here, so the edit counter sees it.
  const persist = useCallback((value: PoolMember[]) => {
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
      const p = await repository.getTeamPool();
      if (editGenRef.current !== gen) {
        // v0.49.2: an edit was made while this read was out, so its answer
        // predates it. Do not apply it; read again once the edit has landed.
        reloadDeferredRef.current = true;
        afterSaveSettledRef.current();
        return;
      }
      setPool(p);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'permission-denied') {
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

  // Subscribe to cloud sync events for team pool
  useEffect(() => {
    return cloudSyncBus.subscribe((event) => {
      if (event === 'teamPool') reload();
    });
  }, [reload]);


  const addPoolMember = useCallback(
    (name: string, role: string) => {
      const member: PoolMember = { id: generateId(), name, role };
      setPool((prev) => {
        const updated = [...prev, member];
        persist(updated);
        return updated;
      });
      ensureOriginRef();
      appendToChangeLog({ op: 'add', entity: 'pool-member', id: member.id });
      return member;
    },
    [persist],
  );

  const updatePoolMember = useCallback(
    (id: string, updates: Partial<Omit<PoolMember, 'id'>>) => {
      setPool((prev) => {
        const updated = prev.map((m) =>
          m.id === id ? { ...m, ...updates } : m,
        );
        persist(updated);
        return updated;
      });
    },
    [persist],
  );

  const archivePoolMember = useCallback(
    (id: string) => {
      setPool((prev) => {
        const updated = prev.map((m) =>
          m.id === id ? { ...m, archived: true } : m,
        );
        persist(updated);
        return updated;
      });
      ensureOriginRef();
      appendToChangeLog({ op: 'update', entity: 'pool-member', id });
    },
    [persist],
  );

  const unarchivePoolMember = useCallback(
    (id: string) => {
      setPool((prev) => {
        const updated = prev.map((m) => {
          if (m.id !== id) return m;
          // Strip the archived field rather than setting false — keeps round-trip
          // exports clean (no `archived: false` noise).
          const { archived: _drop, ...rest } = m;
          void _drop;
          return rest;
        });
        persist(updated);
        return updated;
      });
      ensureOriginRef();
      appendToChangeLog({ op: 'update', entity: 'pool-member', id });
    },
    [persist],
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
        // the same staleness window. Do NOT "fix" this by reading from setPool's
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
      setPool((prev) => {
        const updated = prev.filter((m) => m.id !== id);
        persist(updated);
        return updated;
      });
      appendToChangeLog({ op: 'delete', entity: 'pool-member', id });
      return { ok: true };
    },
    [persist, pool, repository],
  );

  return {
    pool,
    loading,
    addPoolMember,
    updatePoolMember,
    archivePoolMember,
    unarchivePoolMember,
    deletePoolMember,
    flush,
  };
}
