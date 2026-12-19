// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Tests against the Firestore emulator with the real SDK (firebase 12.12.1) and the deployed rules. Start the emulator
 * first on 127.0.0.1:10160 (websocket 10161) with spert-landing-page's `firestore.rules`; see
 * src/features/account/emulator/README.md. The runner fails on any failed test, any unhandled error and zero rows (E7):
 * read its exit code, never the "Tests" line.
 */
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/features/account/emulator/**/*.emu.test.{ts,tsx}'],
    passWithNoTests: false,
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
