// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * T9 (the SPEC's §1; contract §6.2, §8): no page reload anywhere in the app's source, except the crash screen's own
 * "Reload" button (`global-error.tsx`), which is this walk's must-find control. `signOutCleanup.ts:164`, the last reload
 * of a sign-out, was deleted in W4. The page half (no ending and no sign-in reloads, `window.location` replaced by a
 * recorder) is in `endings.page.test.tsx`.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..', '..', '..'); // src/
const RELOAD = /\blocation\.reload\s*\(/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === '__tests__' || name === 'node_modules') continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== 'changelogData.ts') {
      // changelogData.ts is the release history's TEXT: it quotes past releases' code (v0.20.0's reload), it runs none.
      out.push(p);
    }
  }
  return out;
}

describe('T9: no page reload in the source', () => {
  const files = walk(ROOT);
  const hits = files.flatMap((f) => readFileSync(f, 'utf8').split('\n')
    .map((line, i) => ({ at: `${relative(ROOT, f)}:${i + 1}`, line }))
    .filter(({ line }) => RELOAD.test(line) && !/^\s*(\/\/|\*)/.test(line)));

  it('control: the walk reached the source and finds the crash screen\'s Reload', () => {
    expect(files.length).toBeGreaterThan(150);
    expect(hits.map((x) => x.at)).toContain('app/global-error.tsx:57');
  });

  it('nothing else reloads the page', () => {
    expect(hits.map((x) => x.at)).toEqual(['app/global-error.tsx:57']);
  });
});
