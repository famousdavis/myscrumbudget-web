// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

interface LeaveIconProps {
  className?: string;
}

/**
 * Leave project: a door with an arrow going out. The SPERT® Suite's one Leave
 * glyph (A-01 tile Leave), drawn exactly as GanttApp, CFD and Forecaster draw it.
 * Sized as `TrashIcon`, because it takes Delete's place on a member's tile.
 */
export function LeaveIcon({ className = 'h-4 w-4' }: LeaveIconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}
