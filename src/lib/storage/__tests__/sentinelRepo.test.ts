// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The sentinel repository (the SPEC's §8 step 2, B2): every call refused, silently. Falsifier: the save-failure toast
 * restored (describeWriteError's fallback for the sentinel's code).
 */
import { describe, it, expect, vi } from 'vitest';
import { createSentinelRepository, isWriteTargetClosed } from '../sentinelRepo';
import { describeWriteError } from '../localStorage';

describe('the sentinel repository', () => {
  it('refuses every write and read with the closed code', async () => {
    const repo = createSentinelRepository();
    for (const call of [
      () => repo.saveProject({} as never), () => repo.saveSettings({} as never), () => repo.saveTeamPool([]),
      () => repo.createProject({} as never), () => repo.deleteProject('p'), () => repo.writeProjectPrefs([]),
      () => repo.reorderProjects([]), () => repo.getProjects(),
    ]) {
      const err = await call().then(() => null, (e: unknown) => e);
      expect(isWriteTargetClosed(err)).toBe(true);
    }
  });
  it('is not a thenable (so awaiting a holder of it does not hang)', () => {
    expect((createSentinelRepository() as unknown as { then?: unknown }).then).toBeUndefined();
  });
  it('B2: its refusal shows no save-failure toast', async () => {
    const err = await createSentinelRepository().saveProject({} as never).catch((e: unknown) => e);
    expect(describeWriteError(err, 'Failed to save project. Please check your connection.')).toBe('');
    const shown = vi.fn();
    const { addToastGlobal } = await import('@/components/Toast');
    const spy = vi.spyOn(console, 'warn').mockImplementation(shown);
    addToastGlobal('');
    expect(shown, 'an empty message reaches nothing').not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
