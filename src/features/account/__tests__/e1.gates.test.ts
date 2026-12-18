// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Orch's E1 (the 2E GO, on W3's decision 1): a consumer that outlives the switch gate and takes input while it is closed
 * would have its write refused by the sentinel with no notice. So every `RepositoryGate` outside `PageGate`'s subtree is
 * listed here, by a source walk, and each one's whole import tree is checked for a way to write through the repository.
 *
 * The list (Build-ACCT-MSB5, W4): the invitation banner (`AppShell.tsx`) and the Cloud Storage modal (`AppHeader.tsx`).
 * Neither reaches `useRepository`: the banner's hook claims through a Cloud Function, and the modal's inputs (the
 * export attribution, the caution toggle) write this browser's own keys directly, which the gate does not close. So
 * nothing either accepts while the gate is closed is refused, and none needs disabling or a lost line. If one ever
 * imports `useRepository`, the second test fails and E1's rule applies to it.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const SRC = join(__dirname, '..', '..', '..');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== '__tests__') sourceFiles(p, out); }
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** Every file reachable from `entry` by static imports (type-only imports skipped), with `stopAt` not entered. */
function importTree(entry: string, stopAt: string[] = []): string[] {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gm)) {
      const r = resolve(f, m[1]);
      if (r && !stopAt.includes(r)) stack.push(r);
    }
  }
  return [...seen];
}

const writesThroughRepository = (files: string[]) =>
  files.filter((f) => /\buseRepository\s*\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f));

describe('E1: every RepositoryGate outside PageGate, and what it can write while the gate is closed', () => {
  const gates = sourceFiles(SRC).flatMap((f) => readFileSync(f, 'utf8').split('\n')
    .map((l, i) => ({ at: `${relative(SRC, f)}:${i + 1}`, l, f }))
    .filter(({ l }) => /<RepositoryGate\b/.test(l) && !/^\s*(\/\/|\*)/.test(l)));

  it('the walk finds exactly three gates: PageGate\'s own (its control) and the two outside it', () => {
    expect(gates.map((g) => g.at.replace(/:\d+$/, ''))).toEqual([
      'components/AppHeader.tsx', 'components/AppShell.tsx', 'components/RepositoryProvider.tsx',
    ]);
  });

  // The provider module itself is where `useRepository` is defined; a consumer's tree reaches it, and is judged by
  // whether a file it imports CALLS it.
  const provider = join(SRC, 'components/RepositoryProvider.tsx');

  it.each([
    ['the invitation banner', 'components/InvitationBanner.tsx'],
    ['the Cloud Storage modal', 'components/CloudStorageModal.tsx'],
  ])('%s: nothing in its import tree writes through the repository', (_name, entry) => {
    const tree = importTree(join(SRC, entry), [provider]);
    expect(tree.length, 'the walk reached its imports').toBeGreaterThan(3);
    expect(writesThroughRepository(tree)).toEqual([]);
  });

  it('control: the same walk from a page inside PageGate finds useRepository', () => {
    const tree = importTree(join(SRC, 'app/page.tsx'), [provider]);
    expect(writesThroughRepository(tree).length).toBeGreaterThan(0);
  });
});
