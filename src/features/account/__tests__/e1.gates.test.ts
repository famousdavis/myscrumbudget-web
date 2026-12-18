// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Orch's E1 (the 2E GO, on W3's decision 1): a consumer that outlives the switch gate and takes input while it is closed
 * would have its write refused by the sentinel with no notice. So every `RepositoryGate` outside `PageGate`'s subtree is
 * listed here, by a source walk, and each one's whole import tree is checked for a way to write through the repository.
 *
 * The list (Build-ACCT-MSB7, item 2): the invitation banner (`AppShell.tsx`, under a `RepositoryGate` outside `PageGate`)
 * and the Account dialog (`AppHeader.tsx`, outside every gate since it replaced the Cloud Storage modal: it stays open
 * through a sign-in). Neither reaches `useRepository`: the banner's hook claims through a Cloud Function, and the
 * dialog's only actions are the session's (sign in, sign out). Export Attribution and the caution switch left it for
 * Settings, inside `PageGate` (§11.2).
 *
 * F2 (Orch, the 2F GO): a consumer could also write the account by a DIRECT Firestore call, which a `useRepository`
 * walk never sees. So each consumer's tree is also checked for `setDoc`, `updateDoc`, `runTransaction`, `writeBatch` or
 * the account-attribution writer. ⚠️ The walk stops at the session layer (`AuthProvider`, `sessionRuntime`): its writes
 * (the acceptance record, the attribution fill, the profiles) run at the session's settle, inside its generation, never
 * from a consumer's input. A consumer that imports a Firestore writer itself is flagged; the controls show the walk
 * finds one where one is.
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

/** A call to a Firestore writer, or to the account-attribution writer, outside a comment line (F2). */
const DIRECT_WRITE = /\b(setDoc|updateDoc|runTransaction|writeBatch|fillAccountAttributionIfEmpty)\s*\(/;
const writesFirestoreDirectly = (files: string[]) => files
  .filter((f) => readFileSync(f, 'utf8').split('\n').some((l) => DIRECT_WRITE.test(l) && !/^\s*(\/\/|\*)/.test(l)))
  .map((f) => relative(SRC, f));

const writesThroughRepository = (files: string[]) =>
  files.filter((f) => /\buseRepository\s*\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(SRC, f));

describe('E1: every RepositoryGate outside PageGate, and what it can write while the gate is closed', () => {
  const gates = sourceFiles(SRC).flatMap((f) => readFileSync(f, 'utf8').split('\n')
    .map((l, i) => ({ at: `${relative(SRC, f)}:${i + 1}`, l, f }))
    .filter(({ l }) => /<RepositoryGate\b/.test(l) && !/^\s*(\/\/|\*)/.test(l)));

  it('the walk finds exactly two gates: PageGate\'s own (its control) and the invitation banner\'s', () => {
    expect(gates.map((g) => g.at.replace(/:\d+$/, ''))).toEqual([
      'components/AppShell.tsx', 'components/RepositoryProvider.tsx',
    ]);
  });

  // The provider module itself is where `useRepository` is defined; a consumer's tree reaches it, and is judged by
  // whether a file it imports CALLS it.
  const provider = join(SRC, 'components/RepositoryProvider.tsx');

  /** The session layer: where the walk stops (see the header). */
  const SESSION = [provider, join(SRC, 'components/AuthProvider.tsx'), join(SRC, 'features/account/lib/sessionRuntime.ts')];
  const OUTLIVERS = [
    ['the invitation banner', 'components/InvitationBanner.tsx'],
    ['the Account dialog', 'features/account/components/AccountDialog.tsx'],
  ] as const;

  it.each(OUTLIVERS)('%s: nothing in its import tree writes through the repository', (_name, entry) => {
    const tree = importTree(join(SRC, entry), [provider]);
    expect(tree.length, 'the walk reached its imports').toBeGreaterThan(3);
    expect(writesThroughRepository(tree)).toEqual([]);
  });

  /**
   * ⚠️ `lib/firebase/invitations.ts` holds writers (`removeCollaborator`, `leaveProject`: transactions) beside a pure one
   * the banner's hook uses (`mapInvitationError`). The walk is per file, so that file is judged by WHAT is imported from
   * it: the next test pins the names, and importing a writer from it into an outliver's tree fails it.
   */
  const SHARED_MODULES: Record<string, string[]> = { 'lib/firebase/invitations.ts': ['mapInvitationError'] };

  it.each(OUTLIVERS)('%s: nothing in its import tree, short of the session layer, writes Firestore directly (F2)', (_name, entry) => {
    const tree = importTree(join(SRC, entry), SESSION);
    expect(tree.length, 'the walk reached its imports').toBeGreaterThan(3);
    expect(writesFirestoreDirectly(tree).filter((f) => !(f in SHARED_MODULES))).toEqual([]);
  });

  it('the outlivers import only the pure names from a module that also holds writers (F2)', () => {
    const trees = OUTLIVERS.flatMap(([, entry]) => importTree(join(SRC, entry), SESSION));
    for (const [mod, allowed] of Object.entries(SHARED_MODULES)) {
      const names = new Set<string>();
      for (const f of new Set(trees)) {
        for (const m of readFileSync(f, 'utf8').matchAll(/^import\s+(?!type\b)\{([^}]*)\}\s+from\s+'([^']+)'/gm)) {
          if (resolve(f, m[2]) === join(SRC, mod)) m[1].split(',').map((n) => n.trim()).filter(Boolean).forEach((n) => names.add(n));
        }
      }
      expect([...names].sort(), mod).toEqual(allowed);
    }
  });

  it('control: the same walk from a page inside PageGate finds useRepository', () => {
    const tree = importTree(join(SRC, 'app/page.tsx'), [provider]);
    expect(writesThroughRepository(tree).length).toBeGreaterThan(0);
  });

  it('control (F2): the direct-write walk finds the session layer\'s own writers when it is not stopped there', () => {
    const tree = importTree(join(SRC, 'features/account/components/AccountDialog.tsx'), [provider]);
    expect(writesFirestoreDirectly(tree)).toEqual(expect.arrayContaining([
      'features/account/lib/sessionRuntime.ts', 'lib/firebase/accountAttribution.ts',
    ]));
  });
});
