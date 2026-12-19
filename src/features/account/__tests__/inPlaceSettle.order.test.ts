// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * §4.6 steps 0–3 (`beforeInPlaceSettle`, W5), their order alone: every step a recorder. The page tests
 * (`gate.page.test.tsx`) hold what each step does; this file holds that the steps run, and in this order:
 * blur, then one task; this browser's saves flushed and awaited; `cancelAll()` and the gate's close in ONE task; then
 * `router.replace('/')`. Step 3's call is pinned here because at page level C2's re-issue (a closed gate sends any
 * other path home) would hide its absence (the equivalence W4-F4 measured for the endings).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const log = vi.hoisted(() => [] as string[]);

vi.mock('@/lib/storage/pendingSaveRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/storage/pendingSaveRegistry')>()),
  flushAllAndWait: async () => { log.push('flush:start'); await Promise.resolve(); log.push('flush:end'); },
  cancelAll: () => { log.push('cancelAll'); },
}));
vi.mock('@/features/account/lib/routerBridge', () => ({ navigateHome: () => { log.push('replace /'); return true; } }));
vi.mock('@/features/account/lib/sessionRuntime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account/lib/sessionRuntime')>()),
  getSwitchGate: () => ({ close: () => { log.push('gate:close'); } }),
}));
vi.mock('@/lib/firebase/config', () => ({ db: null, auth: null, functions: null, app: null, isFirebaseAvailable: false, replaceFirestore: () => {} }));

import { beforeInPlaceSettle } from '@/features/account/lib/endingSteps';

beforeEach(() => { log.length = 0; });

describe('beforeInPlaceSettle (§4.6 steps 0–3)', () => {
  it('blur, flush and wait, then cancelAll and the gate in one task, then replace("/")', async () => {
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.addEventListener('blur', () => { log.push('blur'); });
    input.focus();

    let cancelTask = -1;
    let closeTask = -1;
    let task = 0;
    const tick = setInterval(() => { task++; }, 0);
    const done = beforeInPlaceSettle();
    const watch = (): void => {
      if (cancelTask < 0 && log.includes('cancelAll')) cancelTask = task;
      if (closeTask < 0 && log.includes('gate:close')) closeTask = task;
    };
    const w = setInterval(watch, 0);
    await done;
    watch();
    clearInterval(tick);
    clearInterval(w);
    input.remove();

    expect(log).toEqual(['blur', 'flush:start', 'flush:end', 'cancelAll', 'gate:close', 'replace /']);
    expect(closeTask, 'cancelAll and the close in one task').toBe(cancelTask);
  });

  it('with nothing focused there is nothing to blur, and the rest runs as before', async () => {
    await beforeInPlaceSettle();
    expect(log).toEqual(['flush:start', 'flush:end', 'cancelAll', 'gate:close', 'replace /']);
  });
});
