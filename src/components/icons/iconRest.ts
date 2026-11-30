// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The resting grey of an icon-only button: `#808080` in the light theme, `#9ca3af` in the dark. It is the SPERT®
 * Suite's shared value (GanttApp's REST_GRAY, Forecaster's and Story Map's ICON_REST).
 *
 * An icon-only button's glyph is aria-hidden and drawn in currentColor, so the glyph IS the control and WCAG 1.4.11
 * asks for 3:1 against what is behind it. Measured against the Tailwind v4 tokens this app paints (oklch converted to
 * sRGB): light 3.94:1 on white, 3.78 on zinc-50, lowest 3.60 on the slate tile tint; dark 6.75 on zinc-900 and 6.76 on
 * the page ground (#101828).
 *
 * The dashboard tiles adopted it in v0.44.13, where it was module-local to `ProjectCard`. It moved here in v0.47.2,
 * when the project page's Delete button, the reforecast toolbar's Rename and Delete, the allocation grid's row handle
 * and ✕, and the toast's dismiss button took it too. They were zinc-300 or zinc-400 (1.47 to 2.62:1 in light).
 */
export const ICON_REST = 'text-[#808080] dark:text-[#9ca3af]';
