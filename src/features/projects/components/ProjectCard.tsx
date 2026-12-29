// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { Project, Settings, PoolMember, ProjectColor } from '@/types/domain';
import { formatCurrency, formatDateMedium } from '@/lib/utils/format';
import { formatMonthLabel } from '@/lib/utils/dates';
import { calculateProjectMetrics, getTrafficLightStatus, getTrafficLightDisplay } from '@/lib/calc';
import { ICON_REST } from '@/components/icons/iconRest';
import { resolveAssignments, getMostRecentReforecast } from '@/lib/utils/teamResolution';
import type { ProjectWithOwnership } from '@/lib/utils/costSnapshot';
import { getProjectTileTint, PROJECT_COLOR_OPTIONS } from '@/features/projects/lib/projectColors';
import { isReforecastStale } from '@/features/projects/lib/dashboardCard';
import { TrashIcon } from '@/components/icons/TrashIcon';
import { LeaveIcon } from '@/components/icons/LeaveIcon';
import { ExportIcon } from '@/components/icons/ExportIcon';
import { CloneIcon } from '@/components/icons/CloneIcon';
import { ArchiveIcon } from '@/components/icons/ArchiveIcon';
import { ForecastWindowMarker } from '@/features/projects/components/ForecastWindowNotice';
import { KEPT_COPY_MARKER } from '@/lib/spert-account';

interface ProjectCardProps {
  project: Project;
  settings?: Settings | null;
  pool: PoolMember[];
  /**
   * The reader owns this project (the page knows from `getProjectsWithOwners`; the listed project never says). It prices
   * the tile as the project's own page does: see `effectiveSettings`.
   */
  isOwner?: boolean;
  onDelete: (id: string) => void;
  /**
   * Given only for a cloud member who is not the project's `owner` field
   * (A-01 tile Leave, v0.47.7; the page decides). When present the tile shows
   * Leave IN Delete's place and no Delete: never both, and the corner cluster
   * keeps its five icons.
   */
  onLeave?: (id: string) => void;
  onExport?: (id: string) => void;
  onClone?: (id: string) => void;
  onArchive?: (id: string) => void;
  onUnarchive?: (id: string) => void;
  onColorChange?: (id: string, color: ProjectColor | undefined) => void;
  isShared?: boolean;
  /**
   * A copy kept in this browser after a move (contract §7.4; the page passes it signed out only): the tile says so, in
   * the module's words, because changes made here don't reach the account.
   */
  kept?: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragEnter?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  /**
   * Emitted by `useDragReorder.handlersFor` and forwarded to the root element, so
   * the dashboard grid container can hit-test cards with
   * `closest('[data-drag-id]')` and read their rects when a drop lands in the
   * space BETWEEN or AFTER them (v0.37.17).
   *
   * ⚠️ DECLARING IT IS NOT OPTIONAL BOOKKEEPING — it is what makes the attribute
   * exist. This component destructures a fixed prop list with no `...rest`, so a
   * prop it does not name is silently discarded, and JSX spreads skip
   * excess-property checking, so TypeScript reports nothing. Delete the
   * declaration or the forwarding below and the container fix becomes a no-op
   * with every unit test still green.
   */
  'data-drag-id'?: string;
}

// Local-time YYYY-MM-DD for "today" — avoids the UTC drift that toISOString
// would introduce on evenings west of GMT.
function todayLocalYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Resting grey of every tile action button (export, clone, archive, unarchive,
// colour, delete): the SPERT Suite's tile-icon grey, as GanttApp, Forecaster and
// Story Map use it. The icon IS the control (each glyph is aria-hidden, drawn in
// currentColor), so WCAG 1.4.11 asks for 3:1 against the tile.
//
// Measured 2026-11-21 against the Tailwind v4 tokens this app paints (oklch
// converted to sRGB), on the plain tile and all five tints:
//   light #808080: 3.95:1 on white, lowest 3.60:1 on the slate tint
//   dark  #9ca3af: 7.80:1 on #0a0a0a, lowest 6.45:1 on the slate tint
// It replaced zinc-300 / dark zinc-600, which measured 1.35–1.48:1 and 2.12–2.56:1.
//
// ⚠️ An archived tile used to be drawn at opacity-60 as a WHOLE, which faded this
// grey with it: 1.99–2.10:1 in light. Opacity on an ancestor cannot be undone by
// a child, so the archived fade now sits on the tile's CONTENT (the link) and never
// on an ancestor of these buttons. See `archivedDim` below. Since v0.46.0 the grip
// is outside it too: it still drags, so it is held to 3:1 archived or not.
// ICON_REST lives in `@/components/icons/iconRest` since v0.47.2, shared with the project page, the grid and toasts.

// The tile's muted text (dates, "Budget:", "EAC:", "as of"). zinc-500, the page's muted grey, measured 4.40:1 on the
// slate tint and 4.42 to 4.49 on the blue, pink and purple tints (4.82 on a plain tile); zinc-600 measures 7.04 or
// better on every tint. Dark stays zinc-400. Before v0.47.2 the "as of" line was zinc-400 (2.62 on a plain tile).
const TILE_MUTED = 'text-zinc-600 dark:text-zinc-400';

const actionButtonClass = `rounded p-1 ${ICON_REST} hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300`;

// Delete and Leave (the same slot): grey at rest, red on hover AND on keyboard focus, alike (v0.47.7 added the focus
// red to both).
const removeButtonClass = `rounded p-1 ${ICON_REST} hover:bg-red-50 hover:text-red-500 focus-visible:text-red-500 dark:hover:bg-red-950 dark:hover:text-red-400 dark:focus-visible:text-red-400`;

export function ProjectCard({
  project,
  settings,
  pool,
  isOwner,
  onDelete,
  onLeave,
  onExport,
  onClone,
  onArchive,
  onUnarchive,
  onColorChange,
  isShared,
  kept,
  isDragging,
  isDragOver,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragEnter,
  onDragLeave,
  onDrop,
  'data-drag-id': dataDragId,
}: ProjectCardProps) {
  const [colorOpen, setColorOpen] = useState(false);

  // Dashboard uses the most-recent reforecast by date — its window AND metrics.
  // (Project-level startDate/endDate are frozen creation-time metadata since
  // v0.29.0; reading them here would show stale dates after any reforecast edit.)
  const mostRecentRf = useMemo(
    () => getMostRecentReforecast(project),
    [project],
  );

  const startLabel = formatMonthLabel(mostRecentRf?.startDate ?? project.startDate);
  const endLabel = formatMonthLabel(mostRecentRf?.endDate ?? project.endDate);

  const metrics = useMemo(() => {
    if (!settings) return null;
    if (!mostRecentRf || mostRecentRf.allocations.length === 0) return null;
    // Build a view of the project with the most-recent RF as active
    const dashProject: ProjectWithOwnership = {
      ...project,
      activeReforecastId: mostRecentRf.id,
      ...(isOwner ? { _isOwner: true as const } : {}),
    };
    const teamMembers = resolveAssignments(mostRecentRf.assignments ?? [], pool, project._teamSnapshot);
    return calculateProjectMetrics(dashProject, settings, teamMembers);
  }, [project, settings, pool, mostRecentRf, isOwner]);

  const budget = mostRecentRf?.baselineBudget ?? 0;

  const trafficLight = useMemo(() => {
    if (!metrics || !settings) return null;
    const status = getTrafficLightStatus(metrics, settings.trafficLightThresholds);
    return getTrafficLightDisplay(status);
  }, [metrics, settings]);

  const tint = getProjectTileTint(project.color);
  const reforecastStale = mostRecentRf
    ? isReforecastStale(mostRecentRf.reforecastDate, todayLocalYmd())
    : false;
  const currentSwatch = PROJECT_COLOR_OPTIONS.find((o) => o.key === project.color)?.swatch;

  // An archived tile's fade: on the link only (v0.46.0: no longer the grip), so the grip and the action buttons
  // keep their full contrast (they sit outside it). Hovering anywhere on the tile
  // lifts it, as the card's own `hover:opacity-100` did before. Not applied while
  // the card is dragged or dragged over, where the card's own styling takes over —
  // the same states in which the old card-level fade was skipped.
  const archivedDim =
    project.archived && !isDragging && !isDragOver ? 'opacity-60 group-hover:opacity-100' : '';

  return (
    <div
      // ⚠️ DISPOSITION 2026-09-04 (v0.37.17), deliberate: `draggable` is HARDCODED
      // here while `useDragReorder.handlersFor` ALSO returns `draggable: true` in
      // the props spread onto this component — which this component discards,
      // because it destructures a fixed prop list. The two agree only by
      // coincidence, and `tsc --noEmit` is clean either way.
      //
      // NOT repaired here, and not an oversight: removing the hardcode in a
      // correctness release risks disabling dragging outright, which is a worse
      // failure than the redundancy. It is left as the standing control for why
      // `data-drag-id` below needs a test asserting it reaches the rendered DOM —
      // a compile-time guarantee is not available for either attribute.
      // Follow-up: reconcile handlersFor's DOM-element props with its one
      // component consumer.
      draggable
      data-drag-id={dataDragId}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`group relative flex rounded-lg border p-5 transition-colors ${
        isDragging
          ? 'opacity-40'
          : isDragOver
            ? 'border-blue-400 bg-blue-50/50 dark:border-blue-600 dark:bg-blue-950/30'
            : `border-zinc-200 hover:border-zinc-400 dark:border-zinc-800 dark:hover:border-zinc-600 ${tint}`
      }`}
    >
      {/* Drag handle. An active control (it drags), so held to 3:1 at rest in both themes, archived or not
          (FRAME26 clean-up M2, v0.46.0; it was zinc-300 / zinc-600, 1.47 / 2.29:1, and faded further when archived).
          It rests in the action buttons' grey (ICON_REST), measured at 3.60:1 or better on every tile tint. */}
      <div className="mr-3 flex items-start pt-1">
        <div
          className={`cursor-grab ${ICON_REST} hover:text-zinc-600 active:cursor-grabbing dark:hover:text-zinc-300`}
          title="Drag to reorder"
          aria-hidden="true"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4">
            <circle cx="5" cy="3" r="1.5" />
            <circle cx="11" cy="3" r="1.5" />
            <circle cx="5" cy="8" r="1.5" />
            <circle cx="11" cy="8" r="1.5" />
            <circle cx="5" cy="13" r="1.5" />
            <circle cx="11" cy="13" r="1.5" />
          </svg>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        {/* Action cluster: export · clone · archive/unarchive · swatch · trash (Leave in trash's place for a
            cloud member who is not the owner, v0.47.7).
            Export/clone are hover/focus-revealed and COLLAPSE when hidden
            (display:none, not opacity-0) so they reserve no idle space. They
            sit to the LEFT of the always-visible swatch + trash, and the
            cluster is right-anchored — so the swatch and trash stay put,
            adjacent, at the right edge, and the hover pair slides in to their
            left without displacing them or leaving a gap. Archive follows the
            same hover-reveal rule as export/clone on an ACTIVE card. Unarchive
            is the exception: on an ARCHIVED card it's always visible, joining
            swatch + trash as a third always-on control, because it's the only
            way back for a touch-device user (no hover state to reveal it).
            Colored-hover buttons (archive/unarchive/trash) write standalone
            class strings — NOT actionButtonClass + hover:text-* — so a single
            hover:text color wins cleanly (no double hover:text-* to order). */}
        <div className="absolute right-2 top-2 z-10 flex items-center gap-0.5">
          {onExport && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onExport(project.id);
              }}
              title="Export this project (JSON)"
              aria-label="Export project as JSON"
              className={`${actionButtonClass} hidden group-hover:inline-flex group-focus-within:inline-flex`}
            >
              <ExportIcon className="h-4 w-4" />
            </button>
          )}
          {onClone && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onClone(project.id);
              }}
              title="Duplicate this project"
              aria-label="Clone project"
              className={`${actionButtonClass} hidden group-hover:inline-flex group-focus-within:inline-flex`}
            >
              <CloneIcon className="h-4 w-4" />
            </button>
          )}
          {project.archived
            ? onUnarchive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onUnarchive(project.id);
                  }}
                  title="Unarchive this project"
                  aria-label="Unarchive project"
                  className={`inline-flex rounded p-1 ${ICON_REST} hover:bg-zinc-100 hover:text-blue-500 dark:hover:bg-zinc-800 dark:hover:text-blue-400`}
                >
                  <ArchiveIcon className="h-4 w-4" />
                </button>
              )
            : onArchive && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onArchive(project.id);
                  }}
                  title="Archive this project"
                  aria-label="Archive project"
                  // Hover amber-700, not amber-500: amber-500 on the zinc-100 hover
                  // background is 1.95:1, so with the darker resting grey (3.95:1)
                  // hovering would have made the icon FAINTER. amber-700 is 4.59:1.
                  className={`hidden rounded p-1 ${ICON_REST} hover:bg-zinc-100 hover:text-amber-700 group-hover:inline-flex group-focus-within:inline-flex dark:hover:bg-zinc-800 dark:hover:text-amber-400`}
                >
                  <ArchiveIcon className="h-4 w-4" />
                </button>
              )}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setColorOpen((o) => !o);
            }}
            title="Tile color"
            aria-label="Set tile color"
            aria-haspopup="true"
            aria-expanded={colorOpen}
            className={actionButtonClass}
          >
            <span
              className={`block h-3.5 w-3.5 rounded-full border ${
                currentSwatch
                  ? `${currentSwatch} border-black/10 dark:border-white/20`
                  : // No colour set: the ring is drawn in the button's own colour, the
                    // resting grey above (zinc-400 measured 2.40–2.63:1), as the
                    // sibling apps draw their no-colour dot.
                    'border-current'
              }`}
            />
          </button>
          {/* Delete's slot: Leave for a cloud member who is not the owner field, Delete otherwise. Never both. The
              Leave button carries its project id so the page can return focus to it after Cancel or a refusal. */}
          {onLeave ? (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onLeave(project.id);
              }}
              title="Leave project"
              aria-label="Leave project"
              data-tile-leave={project.id}
              className={removeButtonClass}
            >
              <LeaveIcon />
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onDelete(project.id);
              }}
              title="Delete project"
              aria-label="Delete project"
              className={removeButtonClass}
            >
              <TrashIcon />
            </button>
          )}
        </div>

        {/* Color picker popover */}
        {colorOpen && (
          <>
            <div
              className="fixed inset-0 z-10"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setColorOpen(false);
              }}
              aria-hidden="true"
            />
            <div
              className="absolute right-2 top-11 z-20 rounded-lg border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
              role="menu"
            >
              <div className="flex items-center gap-1.5">
                {PROJECT_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onColorChange?.(project.id, opt.key);
                      setColorOpen(false);
                    }}
                    title={opt.label}
                    aria-label={opt.label}
                    className={`h-5 w-5 rounded-full ${opt.swatch} ${
                      project.color === opt.key
                        ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-zinc-900'
                        : 'border border-black/10 dark:border-white/20'
                    }`}
                  />
                ))}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onColorChange?.(project.id, undefined);
                    setColorOpen(false);
                  }}
                  title="No color"
                  aria-label="No color"
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-zinc-300 text-[11px] leading-none text-zinc-500 hover:bg-zinc-100 dark:border-zinc-600 dark:hover:bg-zinc-800"
                >
                  &times;
                </button>
              </div>
            </div>
          </>
        )}

        <Link href={`/projects/${project.id}`} className={`block ${archivedDim}`}>
          {/* pr-32 (v0.47.7): hovered, the corner cluster is 126px wide and starts 8px inside the border, so it
              reaches 134px in; the name's text stops 20px (p-5) + 128px in, 14px clear of it. pr-24 stopped at
              116px, under the icons. break-words: an unbroken word overflows any padding without it. */}
          <h3 className="pr-32 text-lg font-semibold break-words">
            {project.name}
            {isShared && (
              <span className="ml-2 inline-block rounded bg-blue-100 px-1.5 py-0.5 align-middle text-xs font-medium text-blue-700 dark:bg-blue-900 dark:text-blue-300">
                Shared
              </span>
            )}
            {project.archived && (
              <span className="ml-2 inline-block rounded bg-zinc-100 px-1.5 py-0.5 align-middle text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                Archived
              </span>
            )}
          </h3>
          <p className={`mt-1 text-sm ${TILE_MUTED}`}>
            {startLabel} &ndash; {endLabel}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <div>
              <span className={TILE_MUTED}>Budget: </span>
              <span className="font-medium">
                {formatCurrency(budget)}
              </span>
            </div>
            {metrics && trafficLight && (
              <div>
                <span className={TILE_MUTED}>EAC: </span>
                <span className={`font-medium ${trafficLight.color}`}>
                  {formatCurrency(metrics.eac)}
                </span>
                <span className={`ml-1 text-sm ${trafficLight.color}`}>
                  <span aria-hidden="true">{trafficLight.indicator}</span>
                  {' '}
                  {trafficLight.label}
                </span>
                <ForecastWindowMarker reforecast={mostRecentRf} />
              </div>
            )}
          </div>
          {mostRecentRf && (
            <p
              className={`mt-2 text-xs ${
                reforecastStale
                  ? 'text-amber-700 dark:text-amber-400'
                  : TILE_MUTED
              }`}
              title="Date of the most recent reforecast"
            >
              as of {formatDateMedium(mostRecentRf.reforecastDate)}
            </p>
          )}
          {kept && (
            <p className={`mt-2 text-xs ${TILE_MUTED}`} data-msb="kept-copy">
              {KEPT_COPY_MARKER}
            </p>
          )}
        </Link>
      </div>
    </div>
  );
}
