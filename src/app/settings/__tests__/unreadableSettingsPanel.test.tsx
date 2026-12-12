// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Settings page when the stored settings cannot be read at all (v0.49.1).
 *
 * ⚠️ Until v0.49.1 the panel said that importing a previous export "will restore
 * them". Measured at v0.49.0: an import restores unreadable settings only when
 * Settings is set to "Replace with imported", and the preview defaults to Keep in
 * this state. The panel now says which choice does it.
 *
 * ⚠️ The panel's text is its own literal in `settings/page.tsx`. It does not go
 * through `describeStorageError`, so a change to that helper cannot reach it and
 * this test is its only guard.
 *
 * The three mocks are the ones `roleRenameCascade.test.tsx` documents as needed
 * to mount this page: the repository seam, both toast exports, and `useAuth`.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { Repository } from '@/lib/storage/repository';
import { createLocalStorageRepository } from '@/lib/storage/localStorage';
import { STORAGE_KEYS } from '@/types/storage';

const { shared } = vi.hoisted(() => ({
  shared: { ctx: null as unknown as { repository: Repository; mode: string; isCloud: boolean; switchMode: () => void } },
}));

vi.mock('@/components/RepositoryProvider', () => ({ useRepository: () => shared.ctx }));
vi.mock('@/components/Toast', () => ({
  addToastGlobal: vi.fn(),
  useToast: () => ({ addToast: vi.fn() }),
}));
vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => ({ user: null, loading: false }),
}));

import SettingsPage from '../page';

beforeEach(() => {
  localStorage.clear();
  shared.ctx = { repository: createLocalStorageRepository(), mode: 'local', isCloud: false, switchMode: () => {} };
});

describe('Settings page — stored settings that cannot be read', () => {
  it('[FAILS-TODAY] says which import choice replaces them, and promises no restore', async () => {
    localStorage.setItem(STORAGE_KEYS.settings, '{not json');
    render(<SettingsPage />);

    const panel = await waitFor(() => screen.getByText(/Your saved settings could not be read/));
    expect(panel.textContent).toBe(
      'Your saved settings could not be read, so they are not shown here and cannot be edited — ' +
        'this avoids overwriting them with defaults. Nothing has been changed. To replace them, ' +
        'import a previous export from the Projects page and choose “Replace with imported” for Settings.',
    );
    expect(panel.textContent).not.toContain('will restore');
  });
});
