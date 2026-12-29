// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import type { Settings, PoolMember, Project, AppState, ProjectPrefPatch } from '@/types/domain';

/**
 * Who owns each listed project, and this reader's role on it (v0.47.7).
 *
 * Keyed by project id. ⚠️ NEVER PUT ON A `Project`: `exportAll` returns
 * `getProjects`' output verbatim, so a field on a Project is a field in every
 * cloud export. `ownerUid` is the document's `owner` FIELD (null when the
 * document has none); `role` is `members[reader]`. The tile's Leave is gated on
 * `ownerUid`, never on `role` (A-01): `role` is carried so that rule is visible
 * and testable, not to be used as the gate.
 */
/** A row the recogniser reads (the SPEC's §7.6; `recognise.ts`'s `AccountRow`). */
export interface MoveRow {
  id: string;
  /** `projectFingerprint` of the content as this reader sees it (their colour and archive applied). */
  fp: string;
  originRef: string | null;
  /** True when the SDK's answer carried this page's own unsent write (B15: never evidence). */
  hasPendingWrites: boolean;
  isMember: boolean;
}

/** This browser's provenance, carried by a moved project's document (A.3). */
export interface MoveProvenance {
  originRef: string;
  changeLog: AppState['_changeLog'];
}

/** What the settings merge returns: the account's pool after it, and who it put in (for the second pass). */
export interface MoveMerge {
  pool: PoolMember[];
  putIn: string[];
}

/** The repository of this browser: there is no account to move into. */
export class MoveNotAvailableError extends Error {
  constructor() { super('the move needs an account'); this.name = 'MoveNotAvailableError'; }
}

export type ProjectOwnership = Record<string, { ownerUid: string | null; role: string | null }>;

export interface Repository {
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;

  getTeamPool(): Promise<PoolMember[]>;
  saveTeamPool(pool: PoolMember[]): Promise<void>;

  /**
   * Persist settings and the team pool as ONE operation.
   *
   * ⚠️ THIS EXISTS BECAUSE TWO DEBOUNCED WRITES ARE SILENT DATA LOSS ON THE
   * HAPPY PATH. A labor-rate role rename has to change `Settings.laborRates`
   * and every `PoolMember.role` holding the old name together; done as two
   * writes, a user who leaves the Settings page inside the 500 ms debounce
   * window gets a fresh `useTeamPool` reading pre-cascade storage, and the
   * next pool mutation persists that stale array over the cascade. The rename
   * is gone, with no error and no toast. In local mode that is certain —
   * `localStorage.ts` has zero `cloudSyncBus` references, so nothing tells the
   * stale hook to re-read.
   *
   * ⚠️ NO CALLER UNTIL PR C2 (2026-09-03), DELIBERATELY. This primitive and its
   * compile-time field guard land first so the guard exists before anything
   * depends on it. An unused public method sits at high test coverage and low
   * complexity, so NEITHER installed instrument reports it as dead — the
   * v0.36.13 "invisible to both instruments" finding, inverted. If C2 does not
   * land, this method and `SETTINGS_AND_POOL_MERGE_SET` in `firestoreRepo.ts`
   * should be removed rather than left standing.
   */
  saveSettingsAndTeamPool(settings: Settings, pool: PoolMember[]): Promise<void>;

  getProjects(): Promise<Project[]>;
  /**
   * The project list AND each listed project's owner, from ONE read (v0.47.7).
   * `projects` equals `getProjects()`. Local mode has no owners, so `ownership`
   * is empty there and no tile is offered Leave.
   */
  getProjectsWithOwners(): Promise<{ projects: Project[]; ownership: ProjectOwnership }>;
  getProject(id: string): Promise<Project | null>;
  saveProject(project: Project): Promise<void>;
  /**
   * v0.50.0 (E1): saves `project` only if the stored document's written fields still equal `base`'s, checked and
   * written in one transaction. `changed` (the document differs, or is gone): nothing was written. Used only by a retry
   * from a page the person has left, so a retry never writes over another person's newer change.
   */
  saveProjectIfUnchanged(project: Project, base: Project | null): Promise<'written' | 'changed'>;
  /**
   * Brings a project's stored labor rates to the ones it uses: drops the others, and adds the owner's saved rate for a
   * used role that has none. Run when its owner opens it, for a project last saved before the rates were narrowed, or
   * given a new role by another member. Changes no rate already stored and nothing else in the document; does nothing
   * for a reader who is not the owner, and nothing in this browser, where a project stores no rates of its own.
   */
  refreshStoredRates(id: string): Promise<void>;
  createProject(project: Project): Promise<void>;
  deleteProject(id: string): Promise<void>;
  /**
   * Ids in `orderedIds` take that order; ids present in storage but ABSENT from
   * `orderedIds` follow, in their existing relative order.
   *
   * ⚠️ Stated here as of v0.37.12 because this interface had NO contract and the
   * two implementations disagreed. Firestore had already implemented end-placement
   * all along, undocumented — `createProject` SET `order: projects.length` and
   * `getProjects` SORTED on it, so an unseen project kept the highest `order`;
   * localStorage instead rebuilt storage from exactly the ids it was handed and
   * PERMANENTLY DESTROYED the rest. The method is named *reorder*, not *replace*.
   *
   * ⚠️ PAST TENSE SINCE v0.42.0: no project document carries `order` any more.
   * End-placement survives as a READ rule — a document with no stored order sorts
   * after the ordered ones — and the contract above is now kept by the
   * read-modify-write of the reader's own `projectOrder`.
   *
   * ⚠️ THE EXTRA-ID DIVERGENCE IS GONE (v0.42.0), and the reason is worth
   * keeping because the old one was load-bearing for four releases. Cloud used
   * to reorder with a `writeBatch` of `{order: index}` per project, and
   * `WriteBatch.update` carries `Precondition.exists(true)`, so an `orderedIds`
   * naming a project deleted in another tab rejected the batch WHOLE. Cloud now
   * writes ONE ARRAY into the reader's own settings document; an array has no
   * existence precondition, so an id for a project that no longer exists is
   * simply carried along and ignored on read — which is what localStorage has
   * always done with an extra id.
   *
   * ⚠️ AND THE ORDER IS PER-READER IN CLOUD MODE. Reordering writes nothing to
   * any project document, so one member's drag no longer moves anybody else's
   * tiles — and a VIEWER can reorder their own dashboard, which the rules
   * refused outright while `order` lived on the shared document.
   *
   * ⚠️ DELIBERATE NON-CHOICE (2026-09-03), recorded so the surviving caller-side
   * invariant reads as CHOSEN rather than overlooked. The better shape is move
   * semantics — `moveProject(sourceId, targetId)`, each implementation replaying
   * one move against its own fresh read; `useDragReorder` already holds both ids
   * (`handleDrop:59-61`) and throws them away at :64-71. It was measured correct
   * on all three cases where end-placement is correct on one (two-tab add /
   * filtered drag / concurrent reorder). It was declined for v0.37.12 because it
   * closes the DELETION no better than end-placement, its extra value lies in one
   * case the caller invariant already guards and one that is out of scope, and its
   * blast radius — this interface, both implementations, a Firestore read path
   * that has none today with no emulator to verify it, the generic drag hook and
   * three tests — is a different size class from a data-loss fix. If the caller
   * invariant is ever to be RETIRED rather than reworded, this is the only shape
   * that does it.
   */
  reorderProjects(orderedIds: string[]): Promise<void>;

  /**
   * Change THIS reader's colour / archive preferences for one or more projects
   * (v0.42.0). `null` clears a preference; an absent key leaves it alone.
   *
   * ⚠️ CLOUD: one transaction on the reader's own settings document, per-field
   * paths only, and it SEEDS the reader first if they have never been seeded —
   * so a reader's first colour change cannot leave them marked as seeded with a
   * one-entry map, which would silently drop every other project's colour and
   * archive state they could see a moment earlier.
   *
   * ⚠️ LOCAL: the fields live on the stored project objects, exactly as they did
   * before this release, and a patch for an id that is not stored writes
   * nothing. Local mode has one reader, so there is nothing to make per-user.
   */
  writeProjectPrefs(patches: ProjectPrefPatch[]): Promise<void>;

  /**
   * Copy what this reader currently sees into their own preferences, once
   * (v0.42.0).
   *
   * Idempotent: a marker inside the same transaction decides, so a remount, a
   * second tab and a concurrent writer all converge on one seed. A failure is
   * not fatal — the reader keeps seeing the documents' values and the next load
   * tries again.
   *
   * ⚠️ NEVER CALL THIS FROM A READ. `getProjects` runs inside `exportAll`, inside
   * the import's stale-data guard and inside the team-pool delete guard; a read
   * that writes turns every one of those into a writer.
   *
   * LOCAL: a no-op.
   */
  ensureProjectPrefsSeeded(): Promise<void>;

  exportAll(): Promise<AppState>;
  // v0.50.0 item 3 (G2): `importAll` is no longer a Repository method. The account's was deleted (its merge is
  // `mergeIntoAccount`); this browser's keeps its own, as the migration's recovery path (`LocalRepository`).

  // ── The move (v0.50.0, item 3; the SPEC's §7.4–§7.6). The ACCOUNT repository answers; this browser's refuses
  // (`MoveNotAvailableError`): signed out there is nothing to move into.
  /**
   * §7.4 step 2: is the document with this id in the account, read from the SERVER. `permission-denied` is `absent`:
   * the rules refuse a `get` of a missing document exactly as of another account's, and only an id this account minted
   * is ever asked about (contract §7.1). Any other answer is `unknown` (the record stays `pending`).
   */
  existsOnServer(id: string): Promise<'exists' | 'absent' | 'unknown'>;
  /** §7.6: every project this reader can see, as the recogniser's rows (server read; prefs applied to the content). */
  readMoveRows(): Promise<MoveRow[]>;
  /**
   * §7.4 steps 3 and 6: the settings merge (`uploadMerge.ts`, R3), in one transaction on the RAW document. It adds the
   * people the moved projects use and a rate for each role with none; the account's settings are never replaced.
   */
  mergeIntoAccount(state: AppState, putInBefore?: string[]): Promise<MoveMerge>;
  /**
   * §7.4 step 4: create the moved project under `accountId` (a new id, D9): owner, `members`, `_teamSnapshot` from the
   * merged pool, `_costSnapshot: null`, the dates, `schemaVersion: 2`, and this browser's provenance (A.3).
   */
  createMovedProject(accountId: string, project: Project, pool: PoolMember[], provenance: MoveProvenance): Promise<void>;
  /** §7.4 step 5: the moved project's prefs entry; it joins the order at the end only if absent from it. */
  /**
   * §7.4 step 5: the moved project's prefs entry and its place in the order (appended only if absent). `null` is the
   * order-only form (M5g): when the browser copy is gone, its colour and archive cannot be read, and a patch from nothing
   * would delete what step 5 already wrote.
   */
  writeMovedPrefs(accountId: string, prefs: { color?: Project['color']; archived?: boolean } | null): Promise<void>;

  // v0.50.0 (W4, SPEC §10): `clear()` is deleted. Nothing in the app may remove this browser's or the account's
  // stores wholesale; an ending removes only the session's keys (I4).
  getVersion(): Promise<string>;
  migrateIfNeeded(): Promise<void>;
}

/** This browser's repository: also `importAll`, the way out of damaged storage (SPEC §10) and the migration's write. */
export interface LocalRepository extends Repository {
  importAll(state: AppState): Promise<void>;
}
