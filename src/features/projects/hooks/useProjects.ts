// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { AppState, Project, ProjectColor } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import type { ProjectOwnership } from '@/lib/storage/repository';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { generateId } from '@/lib/utils/id';
import { createBaselineReforecast } from '@/lib/utils/reforecast';
import { recordOperation } from '@/features/account/lib/provenance';
import { cancelByKey, trackSave } from '@/lib/storage/pendingSaveRegistry';
import { nextCopyName, cloneProjectData } from '@/features/projects/lib/dashboardCard';
import { narrowToProject } from '@/features/projects/lib/singleProjectExport';
import { addToastGlobal } from '@/components/Toast';
import { useUnreachableRetry, type LoadState } from '@/features/account/hooks/useUnreachableRetry';
import { describeStorageError, describeWriteError, StorageIntegrityError } from '@/lib/storage/localStorage';

export function useProjects() {
  // `uid`: where this page's writes go, so where their operations are recorded (provenance.ts, B21).
  const { repository, isCloud, uid } = useRepository();
  const [projects, setProjects] = useState<Project[]>([]);
  // v0.47.7: who owns each listed project, for the tile's Leave. Held BESIDE the
  // projects and never on them: the Project objects are what an export writes.
  const [ownership, setOwnership] = useState<ProjectOwnership>({});
  const [loading, setLoading] = useState(true);
  // v0.49.1: the stored project list exists but cannot be read at all. The
  // Projects page shows its own line for this state instead of the Welcome panel.
  const [unreadable, setUnreadable] = useState(false);
  // v0.50.0 (§6.2): a first load that failed is unreachable: never the Welcome panel, never an empty list.
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const loadedRef = useRef(false);

  /**
   * One preference seed per repository instance (v0.42.0).
   *
   * ⚠️ A REF, NOT STATE: this must not re-render anything, and it must reset when
   * the repository does — a sign-out, a mode flip or a different uid is a
   * different reader, and their seed is their own.
   */
  const seedRef = useRef<{ repository: unknown; status: 'idle' | 'running' | 'done' }>({
    repository: null,
    status: 'idle',
  });

  /**
   * Copy what this reader currently sees into their own preferences, once
   * (v0.42.0).
   *
   * ⚠️ AFTER A SUCCESSFUL LOAD, NEVER INSIDE THE REPOSITORY READ. `getProjects`
   * also runs inside `exportAll`, inside the import's stale-data guard and
   * inside the team-pool delete guard; a read that writes would turn every one of those into a writer.
   *
   * ⚠️ GATED ON `isCloud` FROM THE PROVIDER, never on `getStorageMode()`. The
   * stored mode can say "cloud" while nobody is signed in, and in that state the
   * provider hands out the LOCAL repository — the v0.41.0 finding. Seeding is a
   * no-op locally anyway; this keeps it from being attempted at all.
   *
   * ⚠️ A FAILURE IS LOGGED, NOT TOASTED, and leaves the reader unseeded: they go
   * on seeing the documents' values, which is what they saw yesterday, and the
   * next successful load tries again. The code only — never the payload
   * (v0.28.2 log hygiene).
   */
  const seedProjectPrefs = useCallback(() => {
    const state = seedRef.current;
    if (state.repository !== repository) {
      state.repository = repository;
      state.status = 'idle';
    }
    if (state.status !== 'idle') return;
    state.status = 'running';
    repository.ensureProjectPrefsSeeded()
      .then(() => { state.status = 'done'; })
      .catch((err) => {
        state.status = 'idle';
        console.warn(
          '[useProjects] preference seed failed:',
          (err as { code?: string })?.code ?? 'unknown',
        );
      });
  }, [repository]);

  // v0.50.0 (the SPEC's §5.3): every write here is tracked by the registry, so an ending and Leave see it; and the
  // preference writes (colour, archive, order) go ONE AT A TIME per page, each after the last settles: two
  // overlapping transactions on the settings document can end on the earlier click (P15, measured up to 22/50).
  const prefsChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const inPrefsTurn = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    const next = prefsChainRef.current.then(write, write);
    prefsChainRef.current = next.catch(() => undefined);
    return trackSave(next);
  }, []);

  const reload = useCallback(async () => {
    try {
      const { projects: all, ownership: owners } = await repository.getProjectsWithOwners();
      setProjects(all);
      setOwnership(owners);
      setUnreadable(false);
      loadedRef.current = true;
      setLoadState('loaded');
      if (isCloud) seedProjectPrefs();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied') {
        // v0.31.0 (I2): silent eviction of inaccessible projects. Listener
        // emitted a bus event that brought us here; user notification is
        // suppressed end-to-end (sign-out cascade, role revocation —
        // the user typically already knows).
        //
        // ⚠️ CHECKED 2026-09-14 (v0.41.0) AND UNAFFECTED. That release gave the
        // WRITE path a permission-aware message (`describeWriteError`). This
        // branch returns BEFORE any describe* helper is reached, so I2's silence
        // is untouched here and at the two sibling sites (`useSettings.ts`,
        // `useTeamPool.ts`). The asymmetry is deliberate and its reason is at
        // `describeWriteError`: a failed read evicts data and is recoverable by
        // reloading; a failed save loses the edit. Pinned by row C3.
        setProjects([]);
        setOwnership({});
      } else if (err instanceof StorageIntegrityError) {
        // v0.49.1: stored data that cannot be read is not a connection problem,
        // and there is no connection in local mode to check. NO TOAST: the
        // Projects page says so in its empty slot, once, with a Help Center
        // link. Other pages that mount this hook say nothing here; a project
        // page toasts through `useProject`, and Create through the write path.
        // The list is cleared rather than kept: tiles from an earlier read would
        // offer actions on data that can no longer be read.
        setProjects([]);
        setOwnership({});
        setUnreadable(true);
      } else if (!loadedRef.current) {
        setLoadState('unreachable'); // §6.2: the body says so and the hook keeps trying; no toast
      } else {
        // A later reload: the list keeps what loaded (§6.1) and the kept toast says why.
        addToastGlobal('Failed to load projects. Please check your connection.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [repository, isCloud, seedProjectPrefs]);

  useUnreachableRetry(loadState === 'unreachable', reload);

  // Fetch-on-mount + cloudSyncBus subscription — externally driven, not cascading.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  // Subscribe to cloud sync events for projects — and, since v0.42.0, settings.
  //
  // ⚠️ 'settings' TOO, BECAUSE THE PREFERENCES LIVE THERE NOW. Colour, archive
  // state and order are in the reader's settings document, and the settings
  // listener is the only event a change to it produces. Without this line a
  // preference changed in one tab or on another device never reaches this one —
  // the dashboard would keep showing the old colours until a manual reload.
  // (`useProject`, the detail page, is deliberately NOT subscribed: it displays
  // neither, and `saveProject` no longer writes either.)
  useEffect(() => {
    return cloudSyncBus.subscribe((event) => {
      if (event === 'projects' || event === 'settings') reload();
    });
  }, [reload]);

  const createProject = useCallback(
    async (data: { name: string; startDate: string; endDate: string; baselineBudget: number }) => {
      const { baselineBudget, ...projectData } = data;
      const baseline = createBaselineReforecast(projectData.startDate, projectData.endDate, baselineBudget);
      const project: Project = {
        ...projectData,
        id: generateId(),
        reforecasts: [baseline],
        activeReforecastId: baseline.id,
      };
      try {
        await trackSave(repository.createProject(project));
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to create project. Please check your connection.'),
          'error',
        );
        throw err;
      }
      recordOperation(uid, { op: 'add', entity: 'project', id: project.id }, { origin: true });
      await reload();
      return project;
    },
    [reload, repository, uid]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      // Cancel pending debounced save before deleting. Closes the race where
      // a pending timer fires after deleteDoc and re-creates the document via
      // setDoc(merge:true). Limitation: cancels the timer only; a setDoc
      // already in-flight over the network is not aborted (~200ms residual).
      cancelByKey(id);
      try {
        await trackSave(repository.deleteProject(id));
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to delete project. Please check your connection.'),
          'error',
        );
        return;
      }
      recordOperation(uid, { op: 'delete', entity: 'project', id });
      await reload();
    },
    [reload, repository, uid]
  );

  const reorderProjects = useCallback(
    async (orderedIds: string[]) => {
      // Optimistic update
      setProjects((prev) => {
        const byId = new Map(prev.map((p) => [p.id, p]));
        return orderedIds
          .map((id) => byId.get(id))
          .filter((p): p is Project => p !== undefined);
      });
      try {
        await inPrefsTurn(() => repository.reorderProjects(orderedIds));
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to reorder projects. Please check your connection.'),
          'error',
        );
        // ⚠️ The optimistic update above already moved the tiles. Re-read so the
        // screen goes back to what is actually stored — otherwise the user is
        // looking at an order that was never written.
        await reload();
        return;
      }
      // ⚠️ A RELOAD, not a second append inside the optimistic update above.
      // In the two-tab case `prev` NEVER held the foreign project — it was
      // created in another tab and this tab never loaded it — so there is
      // nothing here to append and a hook-side merge is measurably a no-op
      // (2026-09-03: storage AND DOM identical with and without it). The
      // repository fix keeps the project in STORAGE; only a re-read puts it on
      // SCREEN. This is also the house pattern — createProject, deleteProject,
      // setProjectColor, archiveProject, unarchiveProject and cloneProject all
      // reload already; reorderProjects was the sole exception. Cost is one
      // extra read per drag (a getDocs round trip in cloud mode), which is what
      // every sibling mutation already pays.
      await reload();
    },
    [reload, repository, inPrefsTurn]
  );

  /**
   * Set (or clear) a project's Dashboard tile tint (v0.33.0). Passing
   * `undefined` strips the field — keeping the optional-absent semantic so
   * round-trip exports stay clean. Reads the project fresh from the repo to
   * avoid clobbering concurrent edits from the detail page. Cosmetic — not
   * logged to the change log.
   */
  const setProjectColor = useCallback(
    async (id: string, color: ProjectColor | undefined) => {
      try {
        // ⚠️ NO `getProject` FIRST, AND NO `saveProject` (v0.42.0). The colour is
        // this reader's own preference now: writing it through the project would
        // change it for every member of a shared project, and reading the project
        // first only ever existed to avoid clobbering a concurrent edit with a
        // whole-object save. A patch clobbers nothing.
        await inPrefsTurn(() => repository.writeProjectPrefs([{ id, color: color ?? null }]));
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to update project colour. Please check your connection.'),
          'error',
        );
        return;
      }
      await reload();
    },
    [reload, repository, inPrefsTurn]
  );

  /**
   * Archive a project (v0.34.0) — a visibility flag, not deletion. Reads fresh
   * from the repo (matching setProjectColor) so a concurrent detail-page edit
   * isn't clobbered, then persists archived: true. Logged to the change log
   * (unlike the cosmetic color flag) because archiving changes what's visible
   * and exportable by default. Does NOT call ensureOriginRef — it mutates an
   * existing project rather than creating new identity (same category as
   * deleteProject).
   */
  const archiveProject = useCallback(
    async (id: string) => {
      try {
        // v0.42.0: archiving hides the project from THIS reader's dashboard. It
        // used to hide it from everyone's, the owner's included.
        await inPrefsTurn(() => repository.writeProjectPrefs([{ id, archived: true }]));
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to archive project. Please check your connection.'),
          'error',
        );
        return;
      }
      recordOperation(uid, { op: 'archive', entity: 'project', id });
      await reload();
    },
    [reload, repository, inPrefsTurn, uid]
  );

  /**
   * Unarchive a project (v0.34.0). Strips the archived field (rather than
   * setting false) so round-trip exports stay clean — mirrors the PoolMember
   * unarchive idiom. Same re-fetch + change-log + no-ensureOriginRef shape as
   * archiveProject.
   */
  const unarchiveProject = useCallback(
    async (id: string) => {
      try {
        // `null` CLEARS the preference — the same "strip, never store false"
        // semantic the field has always had on a stored project.
        await inPrefsTurn(() => repository.writeProjectPrefs([{ id, archived: null }]));
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to unarchive project. Please check your connection.'),
          'error',
        );
        return;
      }
      recordOperation(uid, { op: 'unarchive', entity: 'project', id });
      await reload();
    },
    [reload, repository, inPrefsTurn, uid]
  );

  /**
   * Clone a project (v0.33.0). Deep-copies the source, assigns a fresh project
   * id and a unique "<base> - Copy (N)" name, and persists via createProject so
   * the clone is owned by the current user in cloud mode. Internal ids are
   * preserved (project-scoped → no collision; keeps allocation linkage intact).
   * Structural op → logged to the change log.
   */
  const cloneProject = useCallback(
    async (id: string): Promise<Project | null> => {
      let clone: Project;
      try {
        const source = await repository.getProject(id);
        if (!source) return null;
        const all = await repository.getProjects();
        const newName = nextCopyName(source.name, all.map((p) => p.name));
        clone = cloneProjectData(source, newName);
        await trackSave(repository.createProject(clone));
        // v0.42.0: the clone keeps the colour the CLONER sees on the source —
        // `createProject` no longer carries it — while `archived` is dropped by
        // `cloneProjectData`, so a clone of an archived project is born active.
        // In local mode this is a second write of a value `createProject` already
        // stored, and harmless; in cloud mode it is the only thing that carries
        // the colour at all.
        if (clone.color) {
          await inPrefsTurn(() => repository.writeProjectPrefs([{ id: clone.id, color: clone.color }]));
        }
      } catch (err) {
        addToastGlobal(
          describeWriteError(err, 'Failed to clone project. Please check your connection.'),
          'error',
        );
        return null;
      }
      recordOperation(uid, { op: 'add', entity: 'project', id: clone.id }, { origin: true });
      await reload();
      return clone;
    },
    [reload, repository, inPrefsTurn, uid]
  );

  /**
   * Build a single-project export (v0.33.0): the standard `dataset` export shape
   * with `projects` filtered to one. Reuses `exportAll` so the file carries the
   * settings and the workspace reconciliation tokens, and stays importable by the
   * existing Dashboard import flow. Returns null if the project is absent.
   *
   * v0.50.3: the team pool and the labor rates are narrowed to the project's own
   * (`narrowToProject`). The file used to hold everyone's name and every rate.
   */
  const exportProject = useCallback(
    async (id: string): Promise<AppState | null> => {
      // ⚠️ RETHROWS rather than returning null, and that distinction is this
      // release's own subject in miniature. `null` already means "no project
      // with that id". Returning null on a READ FAILURE too would make one value
      // mean two things and leave the caller unable to tell them apart — which is
      // exactly the `[]`-means-both defect WI-20 exists to remove. Measured in
      // the browser before this was fixed: a failed export toasted the storage
      // error AND "Project not found.", the second of which is false.
      let data: AppState;
      try {
        data = await repository.exportAll();
      } catch (err) {
        addToastGlobal(
          describeStorageError(err, 'Failed to export project. Please check your connection.'),
          'error',
        );
        throw err;
      }
      const one = data.projects.find((p) => p.id === id);
      if (!one) return null;
      return narrowToProject(data, one);
    },
    [repository]
  );

  return {
    projects,
    ownership,
    loading,
    unreadable,
    loadState,
    reload,
    createProject,
    deleteProject,
    reorderProjects,
    setProjectColor,
    cloneProject,
    exportProject,
    archiveProject,
    unarchiveProject,
  };
}
