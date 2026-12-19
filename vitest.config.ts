// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { ResolverFunction } from 'vite';

const SRC = path.resolve(__dirname, './src');
const OLD_ROOT = path.resolve(__dirname, './testdata/v0.49.3') + path.sep;
const OLD_SRC = path.resolve(__dirname, './testdata/v0.49.3/src');

/** An `@/` import from a file under `testdata/v0.49.3/` resolves in that tree; any other, in `src/`. */
const oldTreeResolver: ResolverFunction = function (id, importer, options) {
  const target = importer?.startsWith(OLD_ROOT) ? OLD_SRC + id.slice(SRC.length) : id;
  return this.resolve(target, importer, { ...options, skipSelf: true });
};

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Never glob stale per-session git worktrees under .claude/worktrees/* —
    // they duplicate the entire suite N× in parallel, and the CPU contention
    // makes timing-sensitive debounce/waitFor hook tests flake out. (node_modules
    // and dist are vitest defaults; restated here since we override `exclude`.)
    //
    // .stryker-tmp holds Stryker's sandbox COPIES of the whole project, each with
    // a full duplicate of the suite — and, mid-run, with mutated source. Globbing
    // them made `npm test` report 238 files / 3728 tests with 8 failures that were
    // surviving mutants, not real regressions. Same failure shape as the worktrees
    // above: the suite silently triples and starts reporting another run's results.
    // `*.emu.test.*` run against the Firestore emulator only (vitest.emulator.config.ts, `npm run test:emulator`).
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**', '**/.stryker-tmp/**', '**/*.emu.test.*'],
    // Run @vercel/analytics through Vite rather than Node, so vi.mock('next/navigation.js') reaches the SDK's own
    // useRoute(). Without it the SDK reads the real next/navigation, sees no router and queues no page view, and
    // SiteAnalytics.mount.test.tsx could not show what the SDK would send if our redacted route were removed.
    server: { deps: { inline: ['@vercel/analytics'] } },
  },
  resolve: {
    alias: [
      {
        find: '@',
        replacement: SRC,
        // C11 (SPEC §16 [E4]): `testdata/v0.49.3/` holds v0.49.3's own files, byte for byte. Their `@/` imports resolve
        // inside that tree, so the old tab runs v0.49.3's code beside v0.50.0's. Every other importer resolves as before.
        customResolver: oldTreeResolver,
      },
    ],
  },
});
