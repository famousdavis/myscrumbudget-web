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
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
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
const storedMode = () => localStorage.getItem('msb:storageMode');
/** Whether a page shortcut's listener (they are all on `document`) hears a key now. */
function keysReachThePage(): boolean {
  let heard = false;
  const listener = () => { heard = true; };
  document.addEventListener('keydown', listener);
  fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
  document.removeEventListener('keydown', listener);
  return heard;
}
const onClose = vi.fn();
async function askToUpload() {
  render(<CloudStorageModal onClose={onClose} />);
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
  onClose.mockReset();
  realLocation = window.location;
  Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } });
});
afterEach(() => {
  cleanup(); // while reload is still the fake one: leaving at the question reloads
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

  it('writes the mode when the upload has succeeded, and changes nothing under the open page', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    expect(state.uploads, 'the upload is running').toBe(1);
    expect(storedMode(), 'and the app is still in local storage').toBeNull();
    await act(async () => { state.finishUpload(); });
    expect(storedMode()).toBe('cloud');
    expect(state.modes, 'the repository does not change before the reload').toEqual([]);
    expect(reload, 'the question comes first').not.toHaveBeenCalled();
    expect(state.toasts).toEqual(['2 projects uploaded to cloud.']);
  });

  it('while it runs, nothing closes the window and no key reaches the page', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    expect(keysReachThePage()).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.mouseDown(screen.getByRole('dialog', { name: 'Cloud Storage' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['Clear Local Data', () => press('Clear Local Data')],
    ['Cancel', () => press('Cancel')],
    ['Escape', () => act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); })],
    ['the window’s own X', () => press('Close')],
    ['the window’s backdrop', () => act(async () => { fireEvent.mouseDown(screen.getByRole('dialog', { name: 'Cloud Storage' })); })],
  ])('at the question no key reaches the page, and %s reloads rather than closing', async (_way, leave) => {
    await askToUpload();
    await press('Upload to Cloud');
    await act(async () => { state.finishUpload(); });
    expect(keysReachThePage()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    await leave();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('when the browser cannot store the mode, the window can be closed again', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await act(async () => { state.finishUpload(); });
    setItem.mockRestore();
    expect(storedMode()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Clear Local Data' })).toBeNull();
    await press('Close');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a failed upload leaves the window and the app as they were', async () => {
    await askToUpload();
    await press('Upload to Cloud');
    await act(async () => { state.failUpload(new Error('network')); });
    expect(state.modes).toEqual([]);
    expect(storedMode()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(keysReachThePage()).toBe(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose, 'and it closes again').toHaveBeenCalledTimes(1);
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
