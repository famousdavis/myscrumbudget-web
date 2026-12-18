// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * E1 (N10), on the emulator with the real SDK and the deployed rules: a retry never writes over the account's newer
 * change, page open or not. Made permanent from Rev-ACCT-MSB1-L's c6u probe (`141f6327…`).
 *
 * The failure is produced the way it happens: with Firestore a `setDoc` does not reject offline (the SDK queues it); the
 * transient failure is `saveProject`'s settings read, which rejects `unavailable` while no listener holds the settings
 * document (offline-cold). Ada (owner) has the project open offline, raises the baseline budget; the save fails, and its
 * 2 s retry fails. She goes back to Projects (the hook unmounts) while the save waits for its next retry. Bob (editor,
 * his own client) renames the project. Ada's network returns. At the design before E1 her next retry wrote her whole
 * older copy over Bob's rename, and nothing was named (the reviewer's run: name "Lantern Example", budget 25200).
 * Now the retry is written only if the document is still as it was at the edit, in one transaction; it is not, so
 * nothing is written and her next ending names the lost edit.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  disableNetwork, enableNetwork, doc, updateDoc, getDocFromServer, type Firestore,
} from 'firebase/firestore';

const H = vi.hoisted(() => ({ current: null as unknown, repo: null as unknown, toasts: [] as string[] }));
vi.mock('@/lib/firebase/config', () => ({ get db() { return H.current; }, auth: null, functions: null, app: null, isFirebaseAvailable: true }));
vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => ({ repository: H.repo, mode: 'cloud', isCloud: true, switchMode: () => {} }) }));
vi.mock('@/components/Toast', () => ({ addToastGlobal: (m: string) => { H.toasts.push(m); } }));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import { useProject } from '@/features/projects/hooks/useProject';
import { cloudSyncBus } from '@/lib/firebase/cloudSyncBus';
import { takeLostAtEnding } from '@/lib/storage/pendingSaveRegistry';
import { client, adminSetMembers, fixture, sleep } from './emu';
import type { Project } from '@/types/domain';

describe('E1: a retry from a page that was left never writes over a collaborator\'s change', () => {
  it('Ada leaves during the backoff, Bob renames, reconnect: the account keeps Bob\'s; Ada\'s ending names the lost edit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    takeLostAtEnding();
    const tag = `${Date.now()}`;
    const ada = `ada-${tag}`;
    const bob = `bob-${tag}`;
    const pid = `p-c6u-${tag}`;
    const adb: Firestore = client(ada);
    H.current = adb;
    await createFirestoreRepository(ada).createProject(fixture(pid));
    expect(await adminSetMembers(pid, { [ada]: 'owner', [bob]: 'editor' }), 'precondition: Bob is a member').toBe(200);

    const real = createFirestoreRepository(ada);
    const calls: { kind: 'plain' | 'guarded'; answer?: string }[] = [];
    H.repo = {
      ...real,
      saveProject: async (p: Project) => {
        const c: (typeof calls)[number] = { kind: 'plain' };
        calls.push(c);
        try { await real.saveProject(p); c.answer = 'ok'; } catch (e) { c.answer = (e as { code?: string }).code ?? 'unknown'; throw e; }
      },
      saveProjectIfUnchanged: async (p: Project, base: Project | null) => {
        const c: (typeof calls)[number] = { kind: 'guarded' };
        calls.push(c);
        try { const r = await real.saveProjectIfUnchanged(p, base); c.answer = r; return r; } catch (e) {
          c.answer = (e as { code?: string }).code ?? 'unknown';
          throw e;
        }
      },
    };

    const { result, unmount } = renderHook(() => useProject(pid));
    await waitFor(() => expect(result.current.project).not.toBeNull(), { timeout: 30_000 });

    await disableNetwork(adb);
    act(() => result.current.updateProject((p) => ({
      ...p, reforecasts: p.reforecasts.map((rf) => ({ ...rf, baselineBudget: 25200 })),
    })));
    // The first send after the 500 ms debounce, and retry 1 at +2 s, both fail offline.
    await waitFor(() => expect(calls.filter((c) => c.answer).length).toBeGreaterThanOrEqual(2), { timeout: 15_000 });
    expect(calls.slice(0, 2).map((c) => [c.kind, c.answer]), 'precondition: two offline failures while open')
      .toEqual([['plain', 'unavailable'], ['plain', 'unavailable']]);
    unmount(); // Ada goes back to Projects while the save waits for its retry

    const bdb = client(bob);
    await updateDoc(doc(bdb, 'myscrumbudget_projects', pid), { name: 'Lantern (renamed by Bob)', updatedAt: new Date().toISOString() });

    await enableNetwork(adb);
    act(() => cloudSyncBus.emit('projects'));
    // Retry 2 is due 4 s after retry 1; wait past it.
    await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(3), { timeout: 30_000 });
    await sleep(2_000);

    const s = (await getDocFromServer(doc(bdb, 'myscrumbudget_projects', pid))).data()!;
    expect({ name: s.name, budget: s.reforecasts[0].baselineBudget }, 'the account keeps Bob\'s change')
      .toEqual({ name: 'Lantern (renamed by Bob)', budget: 10000 });
    expect(calls[2], 'the retry after unmount was the guarded write').toEqual({ kind: 'guarded', answer: 'changed' });
    expect(calls.filter((c) => c.kind === 'plain')).toHaveLength(2);
    const named = takeLostAtEnding().filter((e) => e.key === pid);
    expect(named.map((e) => e.code), 'Ada\'s next ending names the lost edit').toEqual(['superseded-by-account']);
  });
});
