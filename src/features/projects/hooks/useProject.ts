// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { Project } from '@/types/domain';
import { useRepository } from '@/components/RepositoryProvider';
import { useDebouncedSave } from '@/hooks/useDebouncedSave';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { UNDO_STACK_LIMIT } from '@/lib/constants';
import { addToastGlobal } from '@/components/Toast';
import { describeStorageError, describeWriteError } from '@/lib/storage/localStorage';
import { useUnreachableRetry, isFirstLoadUnreachable, type LoadState } from '@/features/account/hooks/useUnreachableRetry';
import { isLeaving } from '@/lib/firebase/leftProjects';
import { sameProjectContent } from '@/lib/storage/sameContent';
import { registerHoldable } from '@/lib/storage/pendingSaveRegistry';
import { refusedUrlGoesHome } from '@/features/account/lib/refusedUrl';
import { navigateHome } from '@/features/account/lib/routerBridge';

function pushBounded(stack: Project[], snapshot: Project): Project[] {
  const next = [...stack, snapshot];
  return next.length > UNDO_STACK_LIMIT
    ? next.slice(next.length - UNDO_STACK_LIMIT)
    : next;
}

export function useProject(id: string) {
  const { repository, uid } = useRepository();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  // v0.50.0 (§6.1–§6.2): a first load that failed is unreachable; a later failed read keeps what loaded.
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const loadedRef = useRef(false);

  // The live project is mirrored into a ref so mutators can read the latest
  // value and persist SYNCHRONOUSLY (see updateProject). This is load-bearing:
  // the Edit page builds several updateProject calls then `await flush()` before
  // navigating away. React defers setState updater functions, so persisting from
  // inside an updater (the pre-v0.33.0 pattern) left `flush()` with nothing
  // queued — the real write landed ~500ms later via the debounce, AFTER
  // navigation, and the detail page re-read stale data (the v0.29.2 "await
  // flush" fix could not work). Persisting from the ref, synchronously, fixes it.
  const projectRef = useRef<Project | null>(null);

  // Session-scoped undo/redo held in refs (so updateProject can read fresh
  // values without stale closures) with boolean state mirrors that drive the
  // toolbar buttons. Snapshots are stored by reference — every mutation produces
  // a new Project tree via spread updates, so the live tree can never mutate a
  // snapshot in place. Do NOT introduce in-place array mutation in mutators
  // without revisiting this assumption.
  const undoRef = useRef<Project[]>([]);
  const redoRef = useRef<Project[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  // useRef (not useState) — flipping the group flag must NOT trigger renders.
  const undoGroupActiveRef = useRef<boolean>(false);

  const syncStackFlags = useCallback(() => {
    setCanUndo(undoRef.current.length > 0);
    setCanRedo(redoRef.current.length > 0);
  }, []);

  // Apply an externally-sourced project (initial load / cloud sync) WITHOUT
  // touching the undo stacks — another user's write must not enter this user's
  // undo history.
  const applyProject = useCallback((p: Project | null) => {
    projectRef.current = p;
    setProject(p);
  }, []);

  // ── v0.49.2: a reload from the account never overwrites an unsent edit ──
  //
  // A projects-listener emission reloads the open project. Any non-pending
  // snapshot of the projects QUERY does it: a membership change on the server
  // (an invitation claimed from any SPERT app's tab, a share, a removal) and a
  // collaborator's write to ANY project this person can see. Until v0.49.2 the
  // reload replaced the open project at once, even while the person's last
  // edit was still in the 500 ms debounce or its save was still on its way
  // (`saveProject` awaits a settings read before its `setDoc`). The read
  // answered with the pre-edit copy, the screen and `projectRef` reverted, the
  // queued save landed anyway, and its confirmation raised no event (the
  // listener skips our own pending echo, and the server's acknowledgement is
  // not an event without `includeMetadataChanges`). The person's NEXT edit was
  // then built on the reverted copy and wrote the old value back.
  //
  // The rule now. `baseRef` is the last copy of the account this hook KNOWS:
  // set by a read it applied and by a save it saw land (a save writes every
  // content field, so the sent copy IS the account's). `baseVersionRef` moves
  // whenever `baseRef` is set. An emission reads at once, and the answer is:
  //   1. dropped, if the hook has unmounted;
  //      dropped, if it is older than the read last APPLIED (fix round 2).
  //      This does not drop an older answer that arrives after a newer one
  //      was KEPT by rule 4 (nothing applied, so the mark does not move): that
  //      case is v0.49.1's outcome and belongs to the later simultaneous-
  //      editing design item;
  //   2. dropped, if a save of this hook landed while the read was out (the
  //      answer may be older than what the hook already knows), and read again
  //      if it is the newest read issued (a newer read answers for it);
  //   3. applied, if nothing is unsent (as before v0.49.2);
  //   4. NOT applied, if something is unsent and the answer's content equals
  //      `baseRef` OR a copy this hook has handed to a save that has not settled
  //      (the answer is then the person's own write, which a read shows once
  //      the SDK holds it): nobody else changed this project, so the person's
  //      copy is kept and their queued save writes it;
  //   5. applied, if something is unsent and the answer differs from all of
  //      those: someone else changed this project, and the hook does exactly
  //      what v0.49.1 did (the queued save is left as it is). Concurrent edits
  //      to the same project are a later design item.
  // "Unsent" = waiting in the debounce, or its save not yet settled (resolved
  // or rejected). A refused save does not move `baseRef`.
  //
  // Fix round 2 (the review's M-10, M-11). Rule 4 used to compare with `baseRef`
  // only, and `baseRef` moves when a save RESOLVES. Between `setDoc` being
  // handed to the SDK and its acknowledgement, a read answers with the
  // person's own write, which differs from `baseRef`; rule 5 then applied it
  // over a second edit still in the debounce, and the next edit wrote the old
  // value back. `inFlightCopiesRef` closes that window. And rule 2 used to
  // re-read whenever `baseRef` moved, including when another read's answer was
  // applied, so a burst of n emissions cost n(n+1)/2 reads; now only a landed
  // save sends a read again, once.
  const inFlightRef = useRef(0);
  const inFlightCopiesRef = useRef(new Set<{ copy: Project }>());
  const baseRef = useRef<Project | null>(null);
  const saveVersionRef = useRef(0);
  const readSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  const persistProjectFn = useCallback(async (p: Project) => {
    inFlightRef.current += 1;
    // Registered BEFORE the save is called: from here a read may show it.
    const entry = { copy: p };
    inFlightCopiesRef.current.add(entry);
    try {
      await repository.saveProject(p);
      baseRef.current = p; // a save this hook saw land
      saveVersionRef.current += 1; // rule 2
    } catch (err) {
      addToastGlobal(
        describeWriteError(err, 'Failed to save project. Please check your connection.'),
        'error',
      );
      throw err;
    } finally {
      inFlightRef.current -= 1;
      inFlightCopiesRef.current.delete(entry);
    }
  }, [repository]);
  // v0.50.0 (the SPEC's §5.3): a retry sends the page's current copy (C6). After the page is left, a retry is written
  // only if the document is still as it was at the edit, checked in one transaction (E1); otherwise it is recorded lost
  // and named at the next ending, never written over a collaborator's newer change.
  const guardedSave = useCallback(
    (p: Project, base: Project | null) => repository.saveProjectIfUnchanged(p, base),
    [repository],
  );
  const { save: persistProject, flush, isPending, isUnsent, supersedeFailed } = useDebouncedSave<Project>(persistProjectFn, id, {
    current: () => projectRef.current,
    baseAtEdit: () => baseRef.current,
    guardedSave,
  });

  const hasUnsentEdit = useCallback(
    () => isPending() || inFlightRef.current > 0,
    [isPending],
  );

  /** Rule 4: the answer is a copy this hook already knows (base or in flight). */
  const isOwnCopy = useCallback((p: Project | null) => {
    if (sameProjectContent(p, baseRef.current)) return true;
    for (const { copy } of inFlightCopiesRef.current) {
      if (sameProjectContent(p, copy)) return true;
    }
    return false;
  }, []);

  /**
   * A read failed: a first load is unreachable (§6.2); a later one keeps what loaded (§6.1) and toasts. Returns
   * `'home'` when the page is leaving for Projects (B4), so the skeleton stays up until it does.
   */
  const readFailed = useCallback((err: unknown): 'home' | void => {
    // v0.47.6 (A-01): the reader is leaving this project, so a refused read is
    // the expected result, not a fault. Stay quiet and keep what is on screen
    // until the page navigates away. See `leftProjects.ts`.
    if ((err as { code?: string })?.code === 'permission-denied' && isLeaving(id)) return;
    // B4 (§4.6; contract §6.2): a restore kept a URL the account refuses, and the id is this browser's or held. Go to
    // Projects with no notice and no toast; nothing on this page is applied or cleared.
    // `navigateHome()` is false only with no router registered: the usual handling then follows, never a skeleton left up.
    if (refusedUrlGoesHome(err, !loadedRef.current, id, uid, window.localStorage) && navigateHome()) return 'home';
    if (isFirstLoadUnreachable(err, loadedRef.current ? true : null)) {
      setLoadState('unreachable'); // §6.2: the body says so and the hook keeps trying; no toast
      return;
    }
    addToastGlobal(
      describeStorageError(err, 'Failed to load project. Please check your connection.'),
      'error',
    );
    // §6.1: a later failed read keeps the project that loaded (v0.49.3 blanked it here). A refusal still clears it:
    // the reader lost access (v0.47.6's owner removal), and a copy kept on screen would take edits that cannot land.
    if (!loadedRef.current || (err as { code?: string })?.code === 'permission-denied') applyProject(null);
  }, [id, uid, applyProject]);

  const reload = useCallback(async () => {
    const seq = ++readSeqRef.current;
    const saveVersion = saveVersionRef.current;
    let goingHome = false;
    // v0.38.0: `getProject` reads through `getProjects`, which now THROWS when
    // stored data is unreadable rather than silently reporting an empty list.
    // Without this catch that rejection is unhandled and the page sits on the
    // skeleton forever with nothing said. There is no error boundary in this
    // app, so a read that can throw needs its handler at the call site.
    try {
      const p = await repository.getProject(id);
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
      // C6: applying the account's value over an unsent edit (rule 5) drops a FAILED save waiting for its retry, and
      // records it lost, rather than writing it over the change it was just replaced by.
      if (hasUnsentEdit()) supersedeFailed();
      baseRef.current = p; // rules 3 and 5
      appliedSeqRef.current = seq;
      applyProject(p);
      loadedRef.current = true;
      setLoadState('loaded');
    } catch (err) {
      if (!mountedRef.current) return; // v0.49.2 rule 1
      if (readFailed(err) === 'home') goingHome = true;
    } finally {
      // B4: leaving for Projects; "Project not found." must not flash before the route changes.
      if (mountedRef.current && !goingHome) setLoading(false);
    }
  }, [id, applyProject, repository, hasUnsentEdit, isOwnCopy, supersedeFailed, readFailed]);

  useEffect(() => {
    reloadRef.current = reload;
  }, [reload]);

  // The SPEC's §9: while this page is open, its copy is holdable at an ending, whole, from memory (M5). `isUnsent` is the
  // queue's own probe, so the ending's snapshot tells this held work apart from unholdable work.
  useEffect(() => registerHoldable({
    isUnsent,
    hold: () => {
      const p = projectRef.current;
      if (!p) return null;
      // Only the owner's read carries `_isOwner`; any other reader holds a project someone shared with them.
      return { sourceId: p.id, name: p.name, shared: (p as { _isOwner?: boolean })._isOwner !== true, project: p };
    },
  }), [isUnsent]);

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

  // Subscribe to cloud sync events for projects.
  // reload() calls setProject directly (not updateProject), so inbound cloud
  // changes do NOT push onto the local undo stack. This is intentional —
  // another user's write should not appear on this user's undo history.
  useEffect(() => {
    return cloudSyncBus.subscribe((event) => {
      if (event === 'projects') reload();
    });
  }, [reload]);

  const updateProject = useCallback(
    (updater: (prev: Project) => Project) => {
      const prev = projectRef.current;
      if (!prev) return;
      const updated = updater(prev);

      // Snapshot the PRE-update project onto the undo stack. Skipped during
      // a notes edit session so the entire focus → blur span collapses to
      // a single undo entry (the one captured at focus / first keystroke).
      if (!undoGroupActiveRef.current) {
        undoRef.current = pushBounded(undoRef.current, prev);
        // Any new user mutation invalidates the redo branch.
        redoRef.current = [];
      }

      projectRef.current = updated;
      setProject(updated);
      // Persist SYNCHRONOUSLY (not inside a deferred setState updater) so a
      // subsequent flush() reliably captures this value before navigation.
      persistProject(updated);
      syncStackFlags();
    },
    [persistProject, syncStackFlags]
  );

  const beginUndoGroup = useCallback(() => {
    if (undoGroupActiveRef.current) return; // idempotent — keystrokes 2..N
    const prev = projectRef.current;
    if (!prev) return;
    // Push pre-edit snapshot exactly once for the entire focus session.
    undoRef.current = pushBounded(undoRef.current, prev);
    redoRef.current = [];
    undoGroupActiveRef.current = true;
    syncStackFlags();
  }, [syncStackFlags]);

  const endUndoGroup = useCallback(() => {
    undoGroupActiveRef.current = false;
  }, []);

  const undo = useCallback(() => {
    // Close any active group BEFORE popping. Required so that if the user
    // hits Ctrl+Z while still focused on the notes textarea, the next
    // keystroke's defensive onBeginEdit() seeds a fresh group around the
    // continuing typing. Without this, the flag stays true, beginUndoGroup
    // early-returns on every keystroke, and the new typing is unrecoverable.
    undoGroupActiveRef.current = false;

    if (undoRef.current.length === 0) return;
    const snapshot = undoRef.current[undoRef.current.length - 1];
    undoRef.current = undoRef.current.slice(0, -1);
    const current = projectRef.current;
    if (current) redoRef.current = pushBounded(redoRef.current, current);

    projectRef.current = snapshot;
    setProject(snapshot);
    // Persist immediately, bypassing the 500ms debounce. persistProject queues
    // into the debounce; flush() then writes synchronously and cancels the
    // pending timer so a stale in-flight save can't clobber.
    persistProject(snapshot);
    flush();
    syncStackFlags();
  }, [persistProject, flush, syncStackFlags]);

  const redo = useCallback(() => {
    // Same reason as undo() — clear the group flag first so a continuing
    // edit session after a mid-edit redo gets a fresh snapshot on the
    // next keystroke.
    undoGroupActiveRef.current = false;

    if (redoRef.current.length === 0) return;
    const snapshot = redoRef.current[redoRef.current.length - 1];
    redoRef.current = redoRef.current.slice(0, -1);
    const current = projectRef.current;
    if (current) undoRef.current = pushBounded(undoRef.current, current);

    projectRef.current = snapshot;
    setProject(snapshot);
    persistProject(snapshot);
    flush();
    syncStackFlags();
  }, [persistProject, flush, syncStackFlags]);

  useUnreachableRetry(loadState === 'unreachable', reload);

  return {
    project,
    loading,
    loadState,
    retryLoad: reload,
    updateProject,
    flush,
    undo,
    redo,
    canUndo,
    canRedo,
    beginUndoGroup,
    endUndoGroup,
  };
}
