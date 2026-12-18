// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * A ratchet on the v0.49.3 cases skipped while v0.50.0 is built (SPEC §16: "rewritten in place").
 *
 * The count must equal REWRITE_IN_PLACE_MAX exactly: lower the constant as cases are rewritten. ⚠️ The release sets it
 * to 0; no build ships while a marker remains. The marker is matched whole on a comment line, so this file's own prose
 * does not count (the walker's control below proves the walk reached the marked file).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const REWRITE_IN_PLACE_MAX = 25; // W7 (Build-ACCT-MSB7): the ten sign-in/sign-out declarations rewritten (8 markers); the upload ones wait for the move
const MARKER = /^\s*\/\/ REWRITE-IN-PLACE \(v0\.50\.0/;

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe('REWRITE-IN-PLACE markers', () => {
  const files = walk(join(process.cwd(), 'src'), []);
  const counts = files.map((f) => [f, readFileSync(f, 'utf8').split('\n').filter((l) => MARKER.test(l)).length] as const);
  const total = counts.reduce((n, [, c]) => n + c, 0);

  it('the walk read the source tree (control)', () => {
    expect(files.length).toBeGreaterThan(150);
  });

  it(`exactly ${REWRITE_IN_PLACE_MAX} remain`, () => {
    expect(total, counts.filter(([, c]) => c > 0).map(([f, c]) => `${f}: ${c}`).join('\n')).toBe(REWRITE_IN_PLACE_MAX);
  });
});
