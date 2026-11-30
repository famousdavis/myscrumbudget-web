// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

// The v0.47.2 contrast pass. A browser sweep of every text run, form value, placeholder and icon-only button on twelve
// screens in both themes found the colours below under WCAG's bar (4.5:1 for text, 3:1 for an icon that is the whole
// control). jsdom applies no Tailwind, so this file pins the CLASS TOKENS in source and checks the ratios of the
// palette values they stand for: Tailwind v4's oklch converted to sRGB, which is what Chrome painted in the sweep
// (zinc-400 #9f9fa9, amber-600 #e17100, green-600 #00a63e, blue-600 #155dfc, all equal).
//
//   1. No resting text token known to fall under the bar appears anywhere in src (a ratchet), apart from two named
//      exceptions, and the replacements reach the bar on every ground they sit on.
//   2. Status colours (traffic light, tiles): -700 shades, 4.5:1 on white and on every tile tint.
//   3. The dashboard tile's muted text is zinc-600, because zinc-500 falls under 4.5 on four of the five tints.
//   4. Icon-only buttons rest in ICON_REST; the grid's dark 100% band has white text; placeholders are zinc-500 / 400.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getTrafficLightDisplay } from '@/lib/calc/trafficLight';
import { getAllocationColor } from '@/features/reforecast/lib/gridHelpers';
import { ICON_REST } from '@/components/icons/iconRest';
import type { TrafficLightStatus } from '@/types/domain';

const SRC = join(process.cwd(), 'src');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === '__tests__' ? [] : walk(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
const FILES = walk(SRC).map((p) => ({ path: relative(SRC, p), text: readFileSync(p, 'utf8') }));
// Whole tokens only: `dark:hover:text-zinc-300` must never count as `text-zinc-300`.
const tokensOf = (text: string) => text.split(/[\s"'`{}()]+/);
const read = (...p: string[]) => readFileSync(join(SRC, ...p), 'utf8');

const HEX: Record<string, string> = {
  white: '#ffffff', page: '#101828',
  'zinc-50': '#fafafa', 'zinc-100': '#f4f4f5', 'zinc-300': '#d4d4d8', 'zinc-400': '#9f9fa9', 'zinc-500': '#71717b',
  'zinc-600': '#52525c', 'zinc-800': '#27272a', 'zinc-900': '#18181b', 'zinc-950': '#09090b',
  'amber-400': '#ffb900', 'amber-500': '#fe9a00', 'amber-600': '#e17100', 'amber-700': '#bb4d00',
  'green-400': '#05df72', 'green-500': '#00c950', 'green-600': '#00a63e', 'green-700': '#008236',
  'red-400': '#ff6467', 'red-500': '#fb2c36', 'red-600': '#e7000b', 'red-700': '#c10007',
  'violet-400': '#a684ff', 'violet-600': '#7f22fe', 'blue-600': '#155dfc',
  // The five light tile tints (projectColors.ts).
  'blue-50': '#eff6ff', 'teal-50': '#f0fdfa', 'slate-100': '#f1f5f9', 'purple-50': '#faf5ff', 'pink-50': '#fdf2f8',
};
const TINTS = ['blue-50', 'teal-50', 'slate-100', 'purple-50', 'pink-50'];
const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** WCAG ratio, truncated to two places (never rounded up past a bar). */
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(HEX[a] ?? a), lum(HEX[b] ?? b)];
  return Math.floor(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
};

/** Each banned token, the ground it was measured on, and why it is banned. Every one is checked to really fall short. */
const BANNED: [token: string, ground: string, bar: number][] = [
  ['text-zinc-300', 'white', 4.5], // 1.47: the grid's past months, its ✕
  ['text-zinc-400', 'white', 4.5], // 2.62: helper text, empty fields, icon-only buttons
  ['dark:text-zinc-500', 'page', 4.5], // 3.67
  ['dark:text-zinc-600', 'page', 4.5], // 2.29
  ['text-amber-500', 'white', 4.5], // 2.13: "At Risk"
  ['text-amber-600', 'white', 4.5], // 3.19
  ['text-green-500', 'white', 4.5],
  ['text-green-600', 'white', 4.5], // 3.21: "On Track", "under plan"
  ['text-red-500', 'white', 4.5], // 3.80
  ['placeholder:text-zinc-400', 'white', 4.5],
  ['dark:placeholder:text-zinc-500', 'zinc-800', 4.5],
];
/** The only places a banned token may stay, with the count that must still be there (a stale entry fails too). */
const ALLOWED: { path: string; token: string; count: number; why: string }[] = [
  { path: 'components/PrintableReport.tsx', token: 'text-zinc-400', count: 2,
    why: 'the printed report’s light-grey brand line (the suite’s shared print header); hidden on screen' },
  { path: 'components/Toast.tsx', token: 'text-green-600', count: 1,
    why: 'the success toast’s ✓ glyph, beside a message in zinc-700: an icon at 3.21:1, over 3:1' },
];

describe('1. the ratchet: no resting text token known to fall under the bar', () => {
  it('the scan reads the whole tree (control: a broken walker or tokenizer cannot pass)', () => {
    expect(FILES.length).toBeGreaterThan(150);
    const zinc500 = FILES.reduce((n, f) => n + tokensOf(f.text).filter((t) => t === 'text-zinc-500').length, 0);
    expect(zinc500).toBeGreaterThan(50);
  });

  it.each(BANNED)('%s really is under the bar on %s', (token, ground, bar) => {
    const colour = token.replace(/^(dark:)?(placeholder:)?text-/, '');
    expect(ratio(colour, ground)).toBeLessThan(bar);
  });

  it('no file uses a banned token outside the named exceptions', () => {
    const banned = new Set(BANNED.map(([t]) => t));
    const offenders: string[] = [];
    for (const f of FILES) {
      const counts = new Map<string, number>();
      for (const t of tokensOf(f.text)) if (banned.has(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
      for (const [t, n] of counts) {
        const allowed = ALLOWED.find((a) => a.path === f.path && a.token === t);
        if (!allowed || n !== allowed.count) offenders.push(`${f.path}: ${t} ×${n}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it.each(ALLOWED)('the exception in $path is still there, $count × $token', ({ path, token, count }) => {
    expect(tokensOf(read(path)).filter((t) => t === token)).toHaveLength(count);
  });

  it('the replacements reach the bar on the grounds they sit on', () => {
    for (const g of ['white', 'zinc-50']) expect(ratio('zinc-500', g), `zinc-500 on ${g}`).toBeGreaterThanOrEqual(4.5);
    for (const g of ['page', 'zinc-900', 'zinc-950', 'zinc-800']) expect(ratio('zinc-400', g), `zinc-400 on ${g}`).toBeGreaterThanOrEqual(4.5);
    for (const g of ['white', 'zinc-50', 'zinc-100', ...TINTS]) expect(ratio('zinc-600', g), `zinc-600 on ${g}`).toBeGreaterThanOrEqual(4.5);
    for (const c of ['amber-700', 'green-700', 'red-600']) expect(ratio(c, 'white'), `${c} on white`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('2. status colours read on white and on every tile tint', () => {
  const STATUSES: TrafficLightStatus[] = ['green', 'amber', 'red', 'violet'];
  it.each(STATUSES)('%s', (status) => {
    const tokens = getTrafficLightDisplay(status).color.split(' ');
    const light = tokens.find((t) => t.startsWith('text-'))!.replace('text-', '');
    const dark = tokens.find((t) => t.startsWith('dark:text-'))!.replace('dark:text-', '');
    for (const g of ['white', ...TINTS]) expect(ratio(light, g), `${status} ${light} on ${g}`).toBeGreaterThanOrEqual(4.5);
    for (const g of ['page', 'zinc-900']) expect(ratio(dark, g), `${status} ${dark} on ${g}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe('3. the dashboard tile’s muted text', () => {
  const card = read('features', 'projects', 'components', 'ProjectCard.tsx');
  it('is zinc-600 / dark zinc-400, which reads on every tint', () => {
    const m = /const TILE_MUTED = '([^']+)';/.exec(card);
    expect(m, 'TILE_MUTED is declared').not.toBeNull();
    expect(m![1]).toBe('text-zinc-600 dark:text-zinc-400');
    for (const g of ['white', ...TINTS]) expect(ratio('zinc-600', g), `zinc-600 on ${g}`).toBeGreaterThanOrEqual(4.5);
    // Why not the page's zinc-500: it falls short on four of the five tints.
    expect(TINTS.filter((g) => ratio('zinc-500', g) < 4.5)).toHaveLength(4);
  });
  it('carries the dates, the Budget and EAC labels and the "as of" line', () => {
    expect(card).toContain('<p className={`mt-1 text-sm ${TILE_MUTED}`}>');
    expect(card).toContain('<span className={TILE_MUTED}>Budget: </span>');
    expect(card).toContain('<span className={TILE_MUTED}>EAC: </span>');
    expect(card).toMatch(/\? 'text-amber-700 dark:text-amber-400'\s*: TILE_MUTED/);
  });
});

describe('4. icon-only buttons, the grid’s dark 100% band, and placeholders', () => {
  it('ICON_REST is 3:1 or better on every ground an icon-only button sits on', () => {
    expect(ICON_REST).toBe('text-[#808080] dark:text-[#9ca3af]');
    for (const g of ['white', 'zinc-50', ...TINTS]) expect(ratio('#808080', g), `#808080 on ${g}`).toBeGreaterThanOrEqual(3);
    for (const g of ['page', 'zinc-900', 'zinc-950']) expect(ratio('#9ca3af', g), `#9ca3af on ${g}`).toBeGreaterThanOrEqual(3);
  });

  it('a 100% cell has white text in the dark theme (the page’s #e2e8f0 is 4.25 on blue-600)', () => {
    expect(getAllocationColor(1).split(' ')).toContain('dark:text-white');
    expect(getAllocationColor(1.5).split(' ')).toContain('dark:text-white');
    expect(ratio('#e2e8f0', 'blue-600')).toBeLessThan(4.5);
    expect(ratio('white', 'blue-600')).toBeGreaterThanOrEqual(4.5);
  });

  it('placeholders are zinc-500, and zinc-400 in the dark theme, in the base layer', () => {
    const css = read('app', 'globals.css');
    const base = /@layer base \{([\s\S]*?)\n\}/.exec(css);
    expect(base, 'a base-layer block').not.toBeNull();
    expect(base![1]).toMatch(/(^|\n)\s*::placeholder \{\s*color: var\(--color-zinc-500\);\s*\}/);
    expect(base![1]).toMatch(/\.dark ::placeholder \{\s*color: var\(--color-zinc-400\);\s*\}/);
    for (const g of ['white', 'zinc-50']) expect(ratio('zinc-500', g)).toBeGreaterThanOrEqual(4.5);
    for (const g of ['zinc-900', 'zinc-800']) expect(ratio('zinc-400', g)).toBeGreaterThanOrEqual(4.5);
  });
});
