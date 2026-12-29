// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import type { AppState, Project, PoolMember, ProjectPrefPatch, Settings, LaborRate } from '@/types/domain';
import type { StorageMode } from '@/lib/storage/storageMode';
import type { ProjectOwnership, Repository } from '@/lib/storage/repository';
import { generateId } from '@/lib/utils/id';
import { placeNow, recordOperation } from '@/features/account/lib/provenance';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { StorageIntegrityError } from '@/lib/storage/localStorage';
import { effectiveLaborRates as projectLaborRates, roleHasNoRate, type ProjectWithOwnership } from '@/lib/utils/costSnapshot';

export type ImportDecision = 'add' | 'skip' | 'replace';
export type SettingsDecision = 'keep' | 'replace';
export type TeamPoolDecision = 'keep' | 'merge' | 'replace';

export interface ConflictReason {
  type: 'id' | 'name';
  existingId: string;
  existingName: string;
  /**
   * Whether the EXISTING (conflicting) project is itself archived. Surfaced in
   * the import preview so a "conflict with X" where X is hidden from the grid
   * doesn't read as data silently vanishing (v0.34.0).
   */
  existingArchived?: boolean;
}

export interface MergePreview {
  incomingState: AppState;       // de-duped; first occurrence of each ID kept
  existingProjects: Project[];   // Layer 1 snapshot — frozen at parse time
  /** Who owns each existing project, from the same read (v0.50.4). Empty signed out. See findLostRates. */
  existingOwnership: ProjectOwnership;
  /**
   * The importer's current settings and team pool, read beside the Layer 1
   * project snapshot when the file is parsed (v0.49.0). They feed the
   * unpriced-roles notice and the empty-workspace Settings default.
   *
   * ⚠️ `null` means "could not be read", NEVER "empty". A failed read must not
   * block an import that works today (before v0.49.0 the import never read the
   * settings at all), and it must not look like "every role has a rate" either:
   * see findUnpricedRoles' `unknown` result. `applyImportMerge` ignores both.
   */
  existingSettings: Settings | null;
  existingTeamPool: PoolMember[] | null;
  /**
   * Which of the two reads above failed because the STORED DATA cannot be read
   * at all (a `StorageIntegrityError`), as opposed to failing for any other
   * reason (v0.49.1). Only `true` when the matching value above is `null`.
   *
   * ⚠️ The reason is carried, never inferred from the null or from the mode. A
   * cloud read can fail for a moment over good settings; telling that user to
   * Replace would invite them to overwrite them. Firestore never throws
   * `StorageIntegrityError`, so in cloud this is always false.
   */
  unreadable: { settings: boolean; teamPool: boolean };
  decisions: Record<string, ImportDecision>;
  conflicts: Record<string, ConflictReason>;
  settingsDecision: SettingsDecision;
  teamPoolDecision: TeamPoolDecision;
  mode: StorageMode;
  /**
   * Count of incoming projects dropped before conflict detection because their
   * ID appeared more than once in the import file. Shown as a notice in the
   * preview UI. Not included in skippedCount (they never reach apply).
   */
  duplicatesDropped: number;
}

export interface ImportMergeResult {
  addedCount: number;
  replacedCount: number;
  skippedCount: number;
  errorCount: number;
  errorMessages: string[];
}

export type ImportPhase =
  | { phase: 'idle' }
  | { phase: 'preview'; preview: MergePreview }
  | { phase: 'applying' }           // carries nothing — pitfall #70
  | { phase: 'banner'; result: ImportMergeResult };

/**
 * Normalize a project name for conflict detection.
 * Applied identically in detectConflicts AND Layer 2 re-read lookup — pitfall #2.
 */
export function normalizeProjectName(name: string): string {
  return name.trim().toLowerCase().normalize('NFC');
}

/**
 * Detect ID and name conflicts between incoming and existing projects.
 *
 * Defaults:
 *   - ID conflict   → 'skip'
 *   - Name conflict → 'skip'
 *   - No conflict   → 'add'
 *
 * 'replace' is NEVER a default — it requires explicit user choice.
 * Empty/whitespace project names are excluded from name matching.
 */
export function detectConflicts(
  incoming: Project[],
  existing: Project[],
): {
  decisions: Record<string, ImportDecision>;
  conflicts: Record<string, ConflictReason>;
} {
  const decisions: Record<string, ImportDecision> = {};
  const conflicts: Record<string, ConflictReason> = {};

  const existingById = new Map(existing.map((p) => [p.id, p]));
  const existingByName = new Map(
    existing
      .filter((p) => p.name.trim().length > 0)
      .map((p) => [normalizeProjectName(p.name), p]),
  );

  for (const project of incoming) {
    const idMatch = existingById.get(project.id);
    if (idMatch) {
      decisions[project.id] = 'skip';
      conflicts[project.id] = {
        type: 'id',
        existingId: idMatch.id,
        existingName: idMatch.name,
        existingArchived: idMatch.archived,
      };
      continue;
    }

    const nameMatch =
      project.name.trim().length > 0
        ? existingByName.get(normalizeProjectName(project.name))
        : undefined;
    if (nameMatch) {
      decisions[project.id] = 'skip';
      conflicts[project.id] = {
        type: 'name',
        existingId: nameMatch.id,
        existingName: nameMatch.name,
        existingArchived: nameMatch.archived,
      };
      continue;
    }

    decisions[project.id] = 'add';
  }

  return { decisions, conflicts };
}

/**
 * Build the MergePreview from a parsed, validated, sanitized AppState.
 *
 * Duplicate incoming IDs: first occurrence kept; subsequent dropped and counted
 * in duplicatesDropped. Duplicates are NOT shown as rows in the preview and
 * are NOT counted in skippedCount — they simply do not exist in the de-duped
 * incomingState.projects array.
 */
export function buildMergePreview(
  incomingState: AppState,
  existingProjects: Project[],
  mode: StorageMode,
  existingSettings: Settings | null,
  existingTeamPool: PoolMember[] | null,
  unreadable: MergePreview['unreadable'],
  existingOwnership: ProjectOwnership = {},
): MergePreview {
  const seenIds = new Set<string>();
  const dedupedProjects: Project[] = [];
  let duplicatesDropped = 0;
  for (const p of incomingState.projects) {
    if (seenIds.has(p.id)) {
      duplicatesDropped++;
    } else {
      seenIds.add(p.id);
      dedupedProjects.push(p);
    }
  }
  const deduped: AppState = { ...incomingState, projects: dedupedProjects };

  const { decisions, conflicts } = detectConflicts(deduped.projects, existingProjects);

  const existing = { mode, existingProjects, existingSettings, existingTeamPool };

  return {
    incomingState: deduped,
    existingProjects,
    existingOwnership,
    existingSettings,
    existingTeamPool,
    unreadable,
    decisions,
    conflicts,
    // v0.49.0 (R3): in an empty local workspace there is nothing of the user's
    // to keep, and the file's settings are what price its projects. Everywhere
    // else Keep stays the default. 'replace' for a PROJECT is still never a
    // default; this is the Settings choice only.
    settingsDecision: isEmptyLocalWorkspace(existing) ? 'replace' : 'keep',
    teamPoolDecision: 'merge',
    mode,
    duplicatesDropped,
  };
}

/**
 * True when the workspace holds nothing of the user's: local mode, no projects
 * (an archived one counts), and an empty team pool, with both reads succeeded.
 * A fresh private browser window is exactly this.
 *
 * ⚠️ EACH CONDITION IS LOAD-BEARING.
 *   - LOCAL ONLY: in cloud mode `existingProjects` can be empty only because
 *     Firestore has not loaded yet (see the hydration hint in
 *     ImportPreviewSection). The default is computed once, at parse time, so a
 *     Replace default there would survive the load and overwrite a real user's
 *     settings.
 *   - AN EMPTY TEAM POOL: someone who deleted every project but kept a
 *     customised workspace is not defaulted into overwriting it.
 *   - BOTH READS SUCCEEDED: never default into overwriting a key that could not
 *     be inspected.
 */
export function isEmptyLocalWorkspace(
  w: Pick<MergePreview, 'mode' | 'existingProjects' | 'existingSettings' | 'existingTeamPool'>,
): boolean {
  return (
    w.mode === 'local' &&
    w.existingProjects.length === 0 &&
    w.existingSettings !== null &&
    w.existingTeamPool !== null &&
    w.existingTeamPool.length === 0
  );
}

/** The muted line under Settings while the empty-workspace default stands (R3). */
export function describeSettingsDefault(
  preview: Pick<
    MergePreview,
    'settingsDecision' | 'mode' | 'existingProjects' | 'existingSettings' | 'existingTeamPool'
  >,
): string | null {
  if (preview.settingsDecision !== 'replace' || !isEmptyLocalWorkspace(preview)) return null;
  return "Your workspace has no projects or team members yet, so the file's settings are selected.";
}

/**
 * The line under Settings when the stored settings cannot be read at all
 * (v0.49.1), or null.
 *
 * This is the one case where an import restores unreadable data: `saveSettings`
 * never reads, so Replace with imported overwrites the unreadable value with the
 * file's settings (pinned by an end-to-end test in importUtils.test.ts). Shown
 * under both choices, so it also explains what Keep leaves behind.
 *
 * ⚠️ Keyed on `unreadable.settings`, never on `existingSettings === null`; see
 * `MergePreview.unreadable`.
 */
export function describeUnreadableSettings(preview: Pick<MergePreview, 'unreadable'>): string | null {
  if (!preview.unreadable.settings) return null;
  return (
    'Your saved settings could not be read. Choosing “Replace with imported” replaces them ' +
    "with this file's settings; with “Keep current” they stay unreadable."
  );
}

/**
 * The line under Team Pool when the stored pool cannot be read at all
 * (v0.49.1), or null.
 *
 * Measured at v0.49.0: with an unreadable pool, Merge fails at `getTeamPool` and
 * Replace fails at `saveTeamPool`'s read of the stored value, so neither writes
 * the file's members; Keep does not try. The imported projects then resolve
 * their members against nothing, and the grid shows them as "(Unknown)".
 */
export function describeUnreadablePool(
  preview: Pick<MergePreview, 'unreadable' | 'teamPoolDecision'>,
): string | null {
  if (!preview.unreadable.teamPool || preview.teamPoolDecision === 'keep') return null;
  return (
    "Your saved team pool could not be read, so this file's team members cannot be added. " +
    'Imported projects will show them as (Unknown).'
  );
}

// ── Roles the import would leave with no rate (v0.49.0, R2) ──────────────

type UnpricedRolesInput = Pick<
  MergePreview,
  | 'incomingState'
  | 'decisions'
  | 'settingsDecision'
  | 'teamPoolDecision'
  | 'existingSettings'
  | 'existingTeamPool'
>;

export type UnpricedRolesCheck =
  | { status: 'ok'; roles: string[] }
  | { status: 'unknown'; missing: 'settings' | 'teamPool' };

/** How many role names the notice lists before "and N more". */
export const UNPRICED_ROLES_LISTED = 5;

/** The labor rates the imported projects will be priced with, as apply leaves them. */
function effectiveLaborRates(p: UnpricedRolesInput): LaborRate[] | null {
  if (p.settingsDecision === 'replace') return p.incomingState.settings.laborRates;
  return p.existingSettings === null ? null : p.existingSettings.laborRates;
}

/** The team pool the imported assignments will resolve against, as apply leaves it. */
function effectiveTeamPool(p: UnpricedRolesInput): PoolMember[] | null {
  const incoming = p.incomingState.teamPool;
  if (p.teamPoolDecision === 'replace') return incoming;
  if (p.existingTeamPool === null) return null;
  return p.teamPoolDecision === 'merge' ? mergeTeamPool(p.existingTeamPool, incoming) : p.existingTeamPool;
}

/** Add the role of every resolved assignment in every reforecast of `project`. */
function collectProjectRoles(project: Project, poolById: Map<string, PoolMember>, roles: Set<string>): void {
  for (const reforecast of project.reforecasts) {
    for (const assignment of reforecast.assignments ?? []) {
      // The pool first, then the project's own snapshot, as resolveAssignments
      // does. (An imported project has no snapshot: sanitizeImport strips it.)
      // An assignment found in neither resolves to "(Unknown)" with role '' in
      // the grid. That is a different cause with a different remedy, so it is
      // left out here; '' is never listed as a role name.
      const id = assignment.poolMemberId;
      const role = (poolById.get(id) ?? project._teamSnapshot?.[id])?.role;
      if (role) roles.add(role);
    }
  }
}

/**
 * The roles the import, as currently chosen, would leave with no labor rate,
 * so that every allocation of theirs costs $0.
 *
 * Counts the projects marked add or replace (skipped ones change nothing), all
 * of their reforecasts, against the EFFECTIVE pool (keep → current, merge →
 * mergeTeamPool exactly as apply does, so the current member wins an id clash,
 * replace → the file's) and the EFFECTIVE labor rates (keep → current, replace →
 * the file's).
 *
 * ⚠️ THE MATCH IS EXACT, AS IN getHourlyRate (`r.role === role`). Do not
 * normalise case or whitespace: the notice must agree with the number the grid
 * will show, and "it" has no rate in a table that only says "IT". A $0/hour rate
 * is an entry, so its role is priced.
 *
 * Returns `unknown` when an input the current choices need could not be read,
 * so a failed read is never mistaken for "every role is priced".
 *
 * ⚠️ Known limit, recorded rather than handled: in cloud mode a project REPLACED
 * onto an existing document that carries a published rate card is priced from
 * that card until its owner next saves or opens it (the import never seeds one,
 * v0.40.0). The card holds only the rates the project used before, so for anyone
 * but the owner a role new to the project is at $0 until then, and there this can
 * disagree with the grid. It is exact for every add, and for everything in local mode.
 */
export function findUnpricedRoles(p: UnpricedRolesInput): UnpricedRolesCheck {
  const laborRates = effectiveLaborRates(p);
  if (laborRates === null) return { status: 'unknown', missing: 'settings' };
  const pool = effectiveTeamPool(p);
  if (pool === null) return { status: 'unknown', missing: 'teamPool' };

  const poolById = new Map(pool.map((m) => [m.id, m]));
  const roles = new Set<string>();
  for (const project of p.incomingState.projects) {
    if ((p.decisions[project.id] ?? 'skip') === 'skip') continue;
    collectProjectRoles(project, poolById, roles);
  }

  const unpriced = [...roles]
    .filter((role) => !laborRates.some((r) => r.role === role))
    .sort((a, b) => a.localeCompare(b));
  return { status: 'ok', roles: unpriced };
}

function listRoles(roles: string[]): string {
  if (roles.length <= UNPRICED_ROLES_LISTED) return roles.join(', ');
  const shown = roles.slice(0, UNPRICED_ROLES_LISTED).join(', ');
  return `${shown} and ${roles.length - UNPRICED_ROLES_LISTED} more`;
}

function describeEffect(roles: string[], ratesOwner: string): string {
  // ⚠️ Agreement across the whole sentence: "1 role … has … it", "N roles … have … they".
  const head =
    roles.length === 1
      ? `1 role in the imported projects has no rate in ${ratesOwner}, so it will be costed at $0`
      : `${roles.length} roles in the imported projects have no rate in ${ratesOwner}, so they will be costed at $0`;
  return `${head}: ${listRoles(roles)}.`;
}

/**
 * The amber notice under Settings, or null when there is nothing to say.
 *
 * Under Keep the remedy is offered only when choosing Replace with imported would
 * price at least one of the listed roles. If the file's own rate table lacks them
 * too, the remedy would fix nothing, so only the effect is stated.
 */
export function describeUnpricedRoles(p: UnpricedRolesInput): string | null {
  const check = findUnpricedRoles(p);
  if (check.status === 'unknown') {
    const what = check.missing === 'settings' ? 'labor rates' : 'team pool';
    return `Your current ${what} could not be read, so this preview cannot check which imported roles have a rate.`;
  }
  const { roles } = check;
  if (roles.length === 0) return null;
  if (p.settingsDecision === 'replace') return describeEffect(roles, "the file's labor rates");

  const effect = describeEffect(roles, 'your labor rates');
  const ifReplaced = findUnpricedRoles({ ...p, settingsDecision: 'replace' });
  const replaceHelps =
    ifReplaced.status === 'ok' && roles.some((role) => !ifReplaced.roles.includes(role));
  if (!replaceHelps) return effect;
  return (
    `${effect} To use the file's own rates, choose Replace with imported. ` +
    'That also replaces your holidays, dashboard thresholds and discount rate.'
  );
}

// ── Rates the import would take from existing projects (v0.50.4) ─────────

type LostRatesInput = UnpricedRolesInput &
  Pick<MergePreview, 'existingProjects' | 'existingOwnership' | 'conflicts' | 'unreadable'>;

export type LostRatesCheck =
  | { status: 'ok'; roles: string[]; onNextEdit: boolean }
  | { status: 'unknown'; missing: 'settings' | 'teamPool' };

/** The projects already here that the import leaves in place: all but the targets of a Replace. */
function untouchedProjects(p: LostRatesInput): Project[] {
  const replaced = new Set(
    p.incomingState.projects
      .filter((project) => p.decisions[project.id] === 'replace')
      .map((project) => p.conflicts[project.id]?.existingId),
  );
  return p.existingProjects.filter((project) => !replaced.has(project.id));
}

/**
 * True when new Settings would, now or later, change the rates `project` is priced with.
 *
 * Signed out, and signed in with no published card, a project is priced from the reader's settings: at once. A card
 * (`_costSnapshot`) wins over the settings (`effectiveSettings`), and only its owner's save rewrites it, from the
 * owner's settings. So another person's card never changes, and the reader's own changes at their next edit, except
 * that a list with no rates is never published (`resolveOwnerCostSnapshot`).
 */
function followsNewRates(project: Project, p: LostRatesInput): boolean {
  if (!project._costSnapshot) return true;
  return p.existingOwnership[project.id]?.role === 'owner' && p.incomingState.settings.laborRates.length > 0;
}

/**
 * The rates `project` is priced with now, as its own page shows them: the owner's own rate stands in for a role the card
 * lacks (`effectiveLaborRates`), and a project with a card reaches here only when the reader owns it. With the settings
 * unread, the card alone answers.
 */
function ratesOnScreenNow(project: Project, settings: Settings | null): LaborRate[] | undefined {
  const owned = settings !== null && project._costSnapshot !== undefined;
  return projectLaborRates(owned ? { ...project, _isOwner: true } as ProjectWithOwnership : project, settings);
}

/**
 * The roles that have a labor rate now, in a project the import leaves in place, and would have none once the file's
 * settings replace the current ones. `onNextEdit`: at least one of those rates is on a published rate card, so it
 * drops at the project's next edit and not at Apply.
 *
 * The match is exact, as in `getHourlyRate`; see findUnpricedRoles. Roles come from the EFFECTIVE pool, then the
 * project's own `_teamSnapshot`, as `resolveAssignments` finds them. A person the import takes out of the pool
 * altogether has no role to name, so is not covered here.
 *
 * `unknown` only when a read failed and a role is at stake. Stored data that cannot be read AT ALL (`unreadable`)
 * prices nothing now, so nothing can be lost; the preview already explains that state in its own words.
 */
export function findLostRates(p: LostRatesInput): LostRatesCheck {
  const nothing: LostRatesCheck = { status: 'ok', roles: [], onNextEdit: false };
  if (p.settingsDecision !== 'replace' || p.unreadable.settings || p.unreadable.teamPool) return nothing;
  const projects = untouchedProjects(p).filter((project) => followsNewRates(project, p));
  if (projects.length === 0) return nothing;
  const pool = effectiveTeamPool(p);
  if (pool === null) return { status: 'unknown', missing: 'teamPool' };

  const poolById = new Map(pool.map((m) => [m.id, m]));
  const lost = new Set<string>();
  let onNextEdit = false;
  for (const project of projects) {
    const roles = new Set<string>();
    collectProjectRoles(project, poolById, roles);
    const unpriced = [...roles].filter((role) => roleHasNoRate(role, p.incomingState.settings.laborRates));
    if (unpriced.length === 0) continue;
    const ratesNow = ratesOnScreenNow(project, p.existingSettings);
    if (ratesNow === undefined) return { status: 'unknown', missing: 'settings' };
    const losing = unpriced.filter((role) => !roleHasNoRate(role, ratesNow));
    losing.forEach((role) => lost.add(role));
    if (losing.some((role) => project._costSnapshot?.laborRates.some((r) => r.role === role))) onNextEdit = true;
  }
  return { status: 'ok', roles: [...lost].sort((a, b) => a.localeCompare(b)), onNextEdit };
}

/** The amber notice for findLostRates, or null when there is nothing to say. The words are William's (2026-12-26). */
export function describeLostRates(p: LostRatesInput): string | null {
  const check = findLostRates(p);
  if (check.status === 'unknown') {
    const what = check.missing === 'settings' ? 'labor rates' : 'team pool';
    return `Your current ${what} could not be read, so this preview cannot check whether your existing projects would lose their rates.`;
  }
  const { roles, onNextEdit } = check;
  if (roles.length === 0) return null;
  const head =
    roles.length === 1
      ? '1 role in your existing projects would lose its rate'
      : `${roles.length} roles in your existing projects would lose their rates`;
  const later = onNextEdit ? ' A project with a published rate card changes the next time you edit it.' : '';
  return `${head} and be costed at $0: ${listRoles(roles)}. To keep your rates, choose Keep current.${later}`;
}

/**
 * Merge the team pool: add incoming members not already in the pool (by ID).
 * Existing members with the same ID are NOT overwritten — their name/role
 * may have been customized locally since the export was taken.
 * Use 'replace' decision for full override.
 */
export function mergeTeamPool(
  existing: PoolMember[],
  incoming: PoolMember[],
): PoolMember[] {
  const existingIds = new Set(existing.map((m) => m.id));
  return [...existing, ...incoming.filter((m) => !existingIds.has(m.id))];
}

/**
 * Build banner text from an ImportMergeResult.
 * Non-zero counts only. All-skip / all-keep produces "nothing applied".
 * Pitfalls #18 and #71.
 */
export function buildBannerText(result: ImportMergeResult): string {
  const parts: string[] = [];
  if (result.addedCount > 0) parts.push(`${result.addedCount} added`);
  if (result.replacedCount > 0) parts.push(`${result.replacedCount} replaced`);
  if (result.skippedCount > 0) parts.push(`${result.skippedCount} skipped`);
  return `Import complete: ${parts.length > 0 ? parts.join(', ') : 'nothing applied'}.`;
}

/**
 * Apply the import merge to storage.
 *
 * WRITE ORDER: teamPool → settings → projects.
 * Rationale: in cloud mode, createProject and saveProject each read the pool
 * back through the Firestore repository's OWN getTeamPool to build _teamSnapshot
 * for the Firestore
 * project document. If teamPool is replaced after projects are written, every
 * new/replaced project document snapshots the pre-import pool, causing stale
 * team-member display until the next manual save. Processing teamPool first
 * ensures all project writes use the final pool state.
 *
 * Layer 2 stale-data guard: always re-reads repository.getProjects() at apply time.
 * The Layer 1 snapshot (MergePreview.existingProjects) was taken at parse time.
 * Note: in cloud mode this reads from the Firestore snapshot listener cache,
 * not necessarily a network round-trip. It is more current than Layer 1 but
 * not a guaranteed just-committed read. Accepted limitation.
 *
 * Cloud hydration race: if both Layer 1 and Layer 2 reads occur before Firestore
 * hydrates (user enables cloud mode and immediately imports), both return empty
 * and all decisions default to 'add', potentially creating duplicates. This
 * window is bounded by Firestore hydration latency. The CHANGELOG documents this.
 * The invitation-landing sign-in path (useInvitationLanding — no page reload on
 * mode flip) is the highest-risk window. The preview UI shows a hint when cloud
 * mode is active and existingProjects is empty.
 *
 * cloudSyncBus race: a 'projects' event from another tab during the apply loop
 * triggers useProjects.reload() mid-import. Each awaited write is atomic at the
 * adapter level — visual re-render does not affect write correctness.
 *
 * Sign-out mid-apply: the repository is a PARAMETER, captured for the duration
 * of this call, so a sign-out cannot swap the store out from under a half-applied
 * import (v0.37.0 — before that it could, because the store was a module global
 * that performSignOutCleanup reset to localStorage). In-flight writes complete or
 * fail at the transport level against the store they started on. The result
 * reflects actual completed writes. Sign-out still implies abandonment of
 * in-flight work; it no longer implies redirected writes.
 *
 * Sequential writes (not Promise.allSettled). ⚠️ THE ORIGINAL REASON IS GONE:
 * `firestoreRepo.createProject` used to read its own `getProjects()` to assign a
 * display order, and parallel creates would have collided on it. v0.42.0 removed
 * both the field and the read. Sequential is kept because each create stamps its
 * own `createdAt`, which is what orders projects a reader has no explicit order
 * for, and because parallel transactions on one settings document would contend.
 *
 * Cloud 'add': generates a new Project.id via generateId() to avoid Firestore
 * collision with another workspace's document (unreadable due to security rules).
 * ⚠️ The importer's colour / archive preferences are keyed off THAT id, not the
 * file's — see prefPatchFor.
 * Internal IDs (Reforecast.id, Assignment.id, Allocation.memberId) are NOT
 * regenerated — they are document-internal references with no cross-document
 * addressing in MSB's data model. Pitfall #3 does not apply here.
 *
 * 'replace' uses repository.saveProject, which calls setDoc with merge: true.
 * In cloud mode, Firestore fields NOT written by saveProject (owner, members,
 * order, createdAt, _originRef, _changeLog, schemaVersion — these live on the
 * internal FirestoreProjectDoc, not on the Project domain type) are preserved
 * by merge: true automatically. No runTransaction is needed because saveProject
 * has no read step. Pitfall #63 does not apply.
 * NOTE: _teamSnapshot IS written by saveProject (regenerated from current pool).
 *
 * The import is recorded where it wrote (v0.50.0, provenance.ts): signed out,
 * this browser's export pipeline diagnostics (STORAGE_KEYS.changeLog); signed
 * in, that sign-in's own (B21: this browser's pair is never written while
 * signed in). The per-document Firestore _changeLog is separate and not updated
 * here.
 */
/*
 * ───────────────────────────────────────────────────────────────────────────
 * Cognitive complexity 69 — the highest in the repo, against a threshold of 15.
 * DECOMPOSITION DECLINED, v0.36.6. Note this declines for the OPPOSITE reason to
 * parseResourcePlanWorkbook: that one is not netted well enough to restructure
 * safely, whereas this one IS. Here it is the decomposition itself that does not
 * pay.
 *
 * Evidence, measured at v0.36.6 (`npm run mutate -- --mutate
 * 'src/lib/utils/importUtils.ts'`, then survivors classified by enclosing
 * function): mutation score 85.15%, 86 killed / 15 survived / 0 no-coverage,
 * against a pass condition fixed beforehand of ≥85% netted · 70–84% cover first
 * · <70% not netted. So restructuring would be SAFE — the tests would object to a
 * behaviour change made while moving code.
 *
 * ⚠️ That verdict sits one mutant above its own bar (a single further survivor
 * gives 84.31%). It does not matter here, because the decision is made by the
 * second gate, not the first — but do not quote 85.15% as comfortable.
 *
 * The second gate is what declines it: a decomposition is only worth adopting if
 * it reduces the number of over-threshold functions. Every available shape fails
 * that (`npm run cc <file> <start>-<end>`, regions named rather than numbered
 * because line numbers move):
 *
 *   team-pool block   cc 12     settings block   cc  6     fresh-read block cc 0
 *   PROJECTS LOOP     cc 48     changelog block  cc  1     notify block     cc 2
 *
 * Lifting all six leaves this function near zero and creates a cc 48 function —
 * one finding replaced by one barely-smaller finding. Going inside the loop does
 * not rescue it either: the target-resolution section alone prices at cc 18, and
 * is still over.
 *
 * ⚠️ And the loop is not a pure move in any case. It uses FIVE `continue`
 * statements to mean "fall back to add", so any extraction has to re-encode that
 * control flow as a return value — a behaviour-preserving rewrite, not a lift.
 * That is precisely the kind of change the 85.15% makes safe to attempt and the
 * cc numbers say is not worth attempting.
 *
 * Worth covering before any future revisit — the survivors are concentrated, not
 * scattered: 6 ConditionalExpression (the decision and conflict-type branches at
 * the top of the loop), the `p.name.trim().length > 0` filter guarding the
 * name index, and the changelog gate's `addedCount + replacedCount > 0`.
 * ───────────────────────────────────────────────────────────────────────────
 */
/**
 * The preference patch one imported project leaves for the IMPORTER (v0.42.0).
 *
 * ⚠️ `replace` IS EXACT AND `add` IS NOT, and the difference is deliberate. A
 * replace asserts the file's state over whatever the importer had, so an absent
 * colour CLEARS one (`archived: false` and an absent flag both mean "not
 * archived", so both clear). An add lands on a brand-new id where there is
 * nothing to clear, so it writes only what the file actually carries rather than
 * leaving an empty entry behind.
 *
 * Returns null when there is nothing to write.
 */
function prefPatchFor(project: Project, id: string, exact: boolean): ProjectPrefPatch | null {
  if (exact) {
    return {
      id,
      color: project.color ?? null,
      archived: project.archived === true ? true : null,
    };
  }
  const patch: ProjectPrefPatch = { id };
  if (project.color) patch.color = project.color;
  if (project.archived === true) patch.archived = true;
  return patch.color || patch.archived ? patch : null;
}

/** Collect a patch, if the project has anything to say. */
function collectPrefPatch(
  patches: ProjectPrefPatch[],
  project: Project,
  id: string,
  exact: boolean,
): void {
  const patch = prefPatchFor(project, id, exact);
  if (patch) patches.push(patch);
}

/**
 * The text for one failed step of `applyImportMerge` (v0.49.1).
 *
 * ⚠️ Only stored data that cannot be read gets its own sentence. That error's
 * own message names the storage key and says nothing about what the failure
 * means for the import, so each step passes a sentence that does. Every other
 * error keeps its message character for character.
 */
function stepErrorText(err: unknown, unreadable: string): string {
  if (err instanceof StorageIntegrityError) return unreadable;
  return err instanceof Error ? err.message : 'Unknown error';
}

const UNREADABLE_POOL_STEP = 'your saved team pool could not be read, so the imported team members were not added.';
const UNREADABLE_PROJECT = 'your saved projects could not be read, so this project was not imported.';
// No integrity error reaches the Settings or Project colours steps today:
// `saveSettings` never reads, and the colours step is cloud-only, where
// Firestore never throws it. They still go through the helper, so a future
// read in either step cannot surface a storage key.
const UNREADABLE_STEP = 'some of your stored data could not be read, so this step was not completed.';

export async function applyImportMerge(
  preview: MergePreview,
  repository: Repository,
): Promise<ImportMergeResult> {
  const {
    incomingState,
    decisions,
    conflicts,
    settingsDecision,
    teamPoolDecision,
    mode,
  } = preview;
  // Where these writes go, read before the first one: the import is recorded there (provenance.ts, B21). The Apply runs
  // on a page under `PageGate`, so this is the place `repository` writes to.
  const place = placeNow();

  let addedCount = 0;
  let replacedCount = 0;
  /**
   * The importer's own colour / archive preferences, collected as projects land
   * and written ONCE at the end (v0.42.0).
   *
   * ⚠️ ONE WRITE, NOT ONE PER PROJECT. Each preference write is a transaction on
   * the settings document, and every one of them reaches the settings listener —
   * which reloads the dashboard, the settings hook and the team-pool hook. A
   * ten-project import would pay that thirty times over.
   */
  const prefPatches: ProjectPrefPatch[] = [];
  let skippedCount = 0;
  let errorCount = 0;
  const errorMessages: string[] = [];

  // ── 1. TeamPool (FIRST — project writes need the updated pool for _teamSnapshot) ──
  let teamPoolWritten = false;
  if (teamPoolDecision === 'replace') {
    try {
      await repository.saveTeamPool(incomingState.teamPool);
      teamPoolWritten = true;
    } catch (err) {
      errorCount++;
      errorMessages.push(
        `Team pool: ${stepErrorText(err, UNREADABLE_POOL_STEP)}`,
      );
    }
  } else if (teamPoolDecision === 'merge') {
    try {
      const currentPool = await repository.getTeamPool();
      await repository.saveTeamPool(mergeTeamPool(currentPool, incomingState.teamPool));
      teamPoolWritten = true;
    } catch (err) {
      errorCount++;
      errorMessages.push(
        `Team pool merge: ${stepErrorText(err, UNREADABLE_POOL_STEP)}`,
      );
    }
  }

  // ── 2. Settings ──
  let settingsWritten = false;
  if (settingsDecision === 'replace') {
    try {
      await repository.saveSettings(incomingState.settings);
      settingsWritten = true;
    } catch (err) {
      errorCount++;
      errorMessages.push(
        `Settings: ${stepErrorText(err, UNREADABLE_STEP)}`,
      );
    }
  }

  // ── 3. Projects (Layer 2 fresh read for stale-data guard) ──
  // ⚠️ v0.38.0: every other write in this function is wrapped so its failure
  // becomes a reported error rather than an aborted import; this read sat in the
  // gap between those try blocks. It can now throw on unreadable storage, and an
  // unhandled throw here abandons the import after the team pool and settings
  // have already been written — a half-applied import with nothing said.
  let freshExisting: Project[];
  try {
    freshExisting = await repository.getProjects();
  } catch (err) {
    errorCount++;
    errorMessages.push(
      `Projects: ${stepErrorText(err, 'your saved projects could not be read, so no projects were imported.')}`,
    );
    return { addedCount, replacedCount, skippedCount, errorCount, errorMessages };
  }
  const freshById = new Map(freshExisting.map((p) => [p.id, p]));
  const freshByName = new Map(
    freshExisting
      .filter((p) => p.name.trim().length > 0)
      .map((p) => [normalizeProjectName(p.name), p]),
  );

  for (const project of incomingState.projects) {
    const decision = decisions[project.id] ?? 'skip';
    if (decision === 'skip') {
      skippedCount++;
      continue;
    }

    try {
      if (decision === 'add') {
        // Cloud: generate new Project.id to avoid Firestore collision.
        // Local: keep original ID for round-trip fidelity.
        const targetProject: Project =
          mode === 'cloud' ? { ...project, id: generateId() } : project;
        await repository.createProject(targetProject);
        collectPrefPatch(prefPatches, project, targetProject.id, false);
        addedCount++;
      } else {
        // decision === 'replace'
        const conflict = conflicts[project.id];
        let existingId: string;

        if (conflict?.type === 'id') {
          existingId = project.id;
        } else if (conflict?.type === 'name') {
          const freshNameMatch = freshByName.get(normalizeProjectName(project.name));
          if (!freshNameMatch) {
            // Name no longer conflicts at Layer 2 — target was deleted or renamed.
            // Fall back to 'add'.
            const targetProject: Project =
              mode === 'cloud' ? { ...project, id: generateId() } : project;
            await repository.createProject(targetProject);
            collectPrefPatch(prefPatches, project, targetProject.id, false);
            addedCount++;
            continue;
          }
          if (freshNameMatch.id !== conflict.existingId) {
            // A DIFFERENT project now holds this name (original target was renamed
            // and a new project took the name, or original was deleted and replaced).
            // Silently replacing the new project would clobber unrelated data.
            // Fall back to 'add' instead.
            const targetProject: Project =
              mode === 'cloud' ? { ...project, id: generateId() } : project;
            await repository.createProject(targetProject);
            collectPrefPatch(prefPatches, project, targetProject.id, false);
            addedCount++;
            continue;
          }
          existingId = freshNameMatch.id; // same project, safe to replace
        } else {
          // 'replace' with no recorded conflict — defensive; treat as 'add'.
          const targetProject: Project =
            mode === 'cloud' ? { ...project, id: generateId() } : project;
          await repository.createProject(targetProject);
          collectPrefPatch(prefPatches, project, targetProject.id, false);
          addedCount++;
          continue;
        }

        // If the target was deleted between Layer 1 and Layer 2, fall back to 'add'.
        // saveProject merge:true on a non-existent cloud doc would create a document
        // lacking owner/members, which Firestore rules would reject.
        if (!freshById.has(existingId)) {
          const targetProject: Project =
            mode === 'cloud'
              ? { ...project, id: generateId() }
              : { ...project, id: existingId };
          await repository.createProject(targetProject);
          collectPrefPatch(prefPatches, project, targetProject.id, false);
          addedCount++;
          continue;
        }

        // repository.saveProject: setDoc with merge:true. Preserves Firestore-side
        // identity fields (owner, members, order, createdAt, _originRef, etc.)
        // that live on FirestoreProjectDoc but are absent from the Project domain type.
        // _teamSnapshot is regenerated (written) from the current pool.
        //
        // ⚠️⚠️ THIS IS THE ONE `saveProject` CALL SITE THAT NEVER CARRIES
        // `_isOwner`, AND THAT IS CORRECT — DO NOT "FIX" IT (v0.40.0).
        // ⚠️ CORRECTED v0.42.0: the sentence below said "the other four
        // app-layer call sites all source from `getProject`". Three of those four
        // were `useProjects`' colour and archive writers, which no longer call
        // `saveProject` at all — `useProject.ts` is the only other one left.
        // `project` here is the loop variable of `for (const project of
        // incomingState.projects)` — it comes out of the IMPORT FILE, not from
        // `getProject`, so it has no ownership context attached and no cost
        // card is published. The other four app-layer call sites all source
        // from `getProject` and so carry the flag through their spreads.
        // Seeding here would publish the IMPORTER's rate card onto a project
        // they may not own, and it composes badly with the deferred re-upload
        // un-share defect: one action would un-share the project AND republish
        // a wrong card. A test pins this absence.
        await repository.saveProject({ ...project, id: existingId });
        // ⚠️ EXACT for a replace: the file's colour and archive state are applied
        // to the IMPORTER's view, and an absent value CLEARS. `saveProject` no
        // longer carries either field, so without this a replace would leave the
        // importer looking at their old colour on the file's data.
        collectPrefPatch(prefPatches, project, existingId, true);
        replacedCount++;
      }
    } catch (err) {
      errorCount++;
      errorMessages.push(
        `"${project.name}": ${stepErrorText(err, UNREADABLE_PROJECT)}`,
      );
    }
  }

  // ── 3b. The importer's own preferences (v0.42.0) ──
  // ⚠️ CLOUD ONLY. In local mode colour and archive state ride on the stored
  // project objects, exactly as they always have, and `createProject` /
  // `saveProject` have already written them.
  if (mode === 'cloud' && prefPatches.length > 0) {
    try {
      await repository.writeProjectPrefs(prefPatches);
    } catch (err) {
      errorCount++;
      errorMessages.push(
        `Project colours: ${stepErrorText(err, UNREADABLE_STEP)}`,
      );
    }
  }

  // ── 4. Changelog ──
  // Gate: log only when at least one write succeeded (pitfall #46).
  // Named success flags — not arithmetic — to include all write types correctly.
  // Recorded where it wrote (`place`, above; provenance.ts). Per-document
  // Firestore _changeLog is not updated here.
  if (addedCount + replacedCount > 0 || settingsWritten || teamPoolWritten) {
    recordOperation(place, {
      op: 'import',
      entity: 'dataset',
      source: 'file',
      count: addedCount + replacedCount,
    });
  }

  // ── 5. Notify consumers ──
  // Always emit 'projects' — reflects both our writes and any concurrent external
  // changes that arrived during the apply window. Intentional even for all-skip.
  cloudSyncBus.emit('projects');
  if (settingsWritten) cloudSyncBus.emit('settings');
  if (teamPoolWritten) cloudSyncBus.emit('teamPool');

  return { addedCount, replacedCount, skippedCount, errorCount, errorMessages };
}
