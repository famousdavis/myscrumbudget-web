// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * `replaceFirestore()` (the SPEC's §4.7, B6): terminate, then a fresh instance on the same app in the same task; `db`
 * is a live binding. (B6 measured the SDK half on the emulator; this pins the order and the binding.)
 */
import { describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ calls: [] as string[], n: 0 }));
vi.mock('firebase/app', () => ({ initializeApp: () => ({ app: 1 }), getApps: () => [], getApp: () => ({ app: 1 }) }));
vi.mock('firebase/firestore', () => ({
  initializeFirestore: () => { h.n += 1; h.calls.push(`init:${h.n}`); return { instance: h.n }; },
  getFirestore: () => ({ instance: 0 }),
  memoryLocalCache: () => ({}),
  terminate: (db: { instance: number }) => { h.calls.push(`terminate:${db.instance}`); return Promise.resolve(); },
}));
vi.mock('firebase/auth', () => ({ getAuth: () => ({}) }));
vi.mock('firebase/functions', () => ({ getFunctions: () => ({}) }));

describe('replaceFirestore', () => {
  it('terminates the old instance and installs a new one in the same task; importers see it', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_API_KEY', 'k');
    const mod = await import('../config');
    const before = mod.db;
    const next = mod.replaceFirestore();
    expect(h.calls).toEqual(['init:1', 'terminate:1', 'init:2']);
    expect(mod.db, 'a live binding').toBe(next);
    expect(mod.db).not.toBe(before);
    vi.unstubAllEnvs();
  });
});
