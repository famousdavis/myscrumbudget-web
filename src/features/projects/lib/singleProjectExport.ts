// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What the export of ONE project holds (v0.50.3): the project, the people assigned in any of its reforecasts, and the
 * labor rates those people are priced with. Until v0.50.2 the file also held the whole team pool and every rate.
 *
 * Export All and the Settings export are backups and never come through here.
 */
import type { AppState, LaborRate, Project } from '@/types/domain';
import { peopleUsed } from '@/lib/storage/uploadMerge';
import { resolveAssignments } from '@/lib/utils/teamResolution';

/**
 * The rate each role is priced at. ⚠️ The FIRST entry of a role, as `getHourlyRate` finds it: a second one under the
 * same name prices nothing, so it stays out.
 */
function ratesFor(roles: Set<string>, laborRates: LaborRate[]): LaborRate[] {
  return laborRates.filter((rate, i) => roles.has(rate.role) && laborRates.findIndex((r) => r.role === rate.role) === i);
}

/** `project` with its two derived caches trimmed; everything the user wrote is passed through. */
function trimCaches(project: Project, used: Set<string>, roles: Set<string>): Project {
  const trimmed = { ...project };
  // The owner's WHOLE rate card, which on a shared project is another person's.
  const card = project._costSnapshot;
  if (card) trimmed._costSnapshot = { ...card, laborRates: ratesFor(roles, card.laborRates) };
  // ⚠️ Every save since v0.31.0 rewrites this map whole, but earlier ones MERGED into it, so a document last saved
  // before then can still name someone who has left the project.
  const names = project._teamSnapshot;
  if (names) trimmed._teamSnapshot = Object.fromEntries(Object.entries(names).filter(([id]) => used.has(id)));
  return trimmed;
}

/**
 * `data`, a whole export, narrowed to `project`. Pure: `data` is never changed.
 *
 * ⚠️ Roles come from `resolveAssignments`, the resolution the app prices with: the reader's own pool first, then the
 * project's `_teamSnapshot`. A person can hold another role in each, and only the resolved one prices anything. So the
 * file, priced from its own contents, gives the figures on the exporter's screen.
 */
export function narrowToProject(data: AppState, project: Project): AppState {
  const used = peopleUsed({ ...data, projects: [project] });
  const roles = new Set(project.reforecasts.flatMap((rf) =>
    resolveAssignments(rf.assignments, data.teamPool, project._teamSnapshot).map((member) => member.role)));
  return {
    ...data,
    settings: { ...data.settings, laborRates: ratesFor(roles, data.settings.laborRates) },
    teamPool: data.teamPool.filter((member) => used.has(member.id)),
    projects: [trimCaches(project, used, roles)],
  };
}
