// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Cloud Storage window's upload (v0.49.3): what it asks, when it switches
 * the app to Cloud, and what it hands to "Clear Local Data".
 *
 * The uploads themselves are driven end to end in `keepWork.test.tsx`; here the
 * upload is held open so the moments before and after it can be looked at.
 *
 * (Until v0.49.3 this file pinned an upload-in-flight flag that kept a sign-out
 * from deleting local data mid-upload. A sign-out deletes none now.)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { Project } from '@/types/domain';

const { state } = vi.hoisted(() => ({
  state: {
    uploads: 0,
    finishUpload: () => {},
    failUpload: (_e: Error) => { void _e; },
    cleared: [] as unknown[][],
    modes: [] as string[],
    toasts: [] as string[],
  },
}));

const projects = [{ id: 'p1' }, { id: 'p2' }] as unknown as Project[];

vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => ({
    user: { uid: 'u1', displayName: 'Ada Lovelace', email: 'ada@example.com' },
    loading: false,
    firebaseAvailable: true,
    signOut: async () => {},
  }),
}));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (message: string) => { state.toasts.push(message); } }),
  addToastGlobal: vi.fn(),
}));
vi.mock('@/components/RepositoryProvider', () => ({
  useRepository: () => ({
    repository: { getProjects: async () => projects },
    mode: 'local' as const,
    switchMode: (mode: string) => { state.modes.push(mode); },
    isCloud: false,
  }),
}));
vi.mock('@/lib/storage/localUpload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/storage/localUpload')>()),
  // Never settles until the test lets it: this IS the upload.
  uploadLocalProjects: () => {
    state.uploads += 1;
    return new Promise<Project[]>((resolve, reject) => {
      state.finishUpload = () => resolve(projects);
      state.failUpload = reject;
    });
  },
  clearUploaded: async (...args: unknown[]) => { state.cleared.push(args); },
}));

const { CloudStorageModal } = await import('@/components/CloudStorageModal');

const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
async function askToUpload() {
  render(<CloudStorageModal onClose={() => {}} />);
  await act(async () => {
    fireEvent.click(screen.getByRole('radio', { name: /Cloud \(sync across devices\)/i }));
  });
  await waitFor(() => screen.getByRole('button', { name: 'Upload to Cloud' }));
}

let realLocation: Location;
const reload = vi.fn();
beforeEach(() => {
  Object.assign(state, { uploads: 0, cleared: [], modes: [], toasts: [] });
  localStorage.clear();
  reload.mockReset();
  realLocation = window.location;
  Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } });
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

describe('CloudStorageModal — the upload (v0.49.3)', () => {
  it('asks with three answers, and always says a second upload makes copies', async () => {
    await askToUpload();
    const dialog = screen.getByRole('dialog', { name: 'Upload Local Data to Cloud' });
    expect(dialog.textContent).toContain(
      'You have 2 local projects. Upload them to the cloud?Projects you uploaded before will be added again, as new copies.');
    expect([...dialog.querySelectorAll('button')].map((b) => b.textContent))
      .toEqual(['Cancel', 'Use Cloud Without Uploading', 'Upload to Cloud']);
  });

  it('"Use Cloud Without Uploading" switches to Cloud and uploads nothing', async () => {
    await askToUpload();
    await press('Use Cloud Without Uploading');
    expect(state.modes).toEqual(['cloud']);
    expect(state.uploads).toBe(0);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('"Cancel" changes nothing', async () => {
    await askToUpload();
    await press('Cancel');
    expect(state.modes).toEqual([]);
    expect(state.uploads).toBe(0);
  });

  it('switches to Cloud only when the upload has succeeded', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    expect(state.uploads, 'the upload is running').toBe(1);
    expect(state.modes, 'and the app is still in local storage').toEqual([]);
    await act(async () => { state.finishUpload(); });
    expect(state.modes).toEqual(['cloud']);
    expect(state.toasts).toEqual(['2 projects uploaded to cloud.']);
  });

  it('a failed upload never switches, so there is nothing to undo', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    await act(async () => { state.failUpload(new Error('network')); });
    expect(state.modes).toEqual([]);
    expect(state.toasts).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Clear Local Data' })).toBeNull();
  });

  it('then offers to clear, says what stays, and clears only what was sent', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    await act(async () => { state.finishUpload(); });
    expect(screen.getByRole('dialog', { name: 'Clear Local Data' }).textContent).toContain(
      "Your uploaded projects are now in the cloud, and use the rates, holidays and team pool in your account. Clear their local copies to prevent duplicates on future sign-ins? Anything left here stays after you sign out, for anyone who uses this browser, including rates and people your account doesn't have.");
    await press('Clear Local Data');
    expect(state.cleared).toEqual([[projects, 'u1']]);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
