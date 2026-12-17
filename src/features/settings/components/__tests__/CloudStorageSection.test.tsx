// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The Settings page's Cloud Storage section: its two uploads, and the Sign out
 * button while one runs.
 *
 * The uploads are driven end to end in `components/__tests__/keepWork.test.tsx`;
 * here each is held open so the moments before and after it can be looked at.
 *
 * ⚠️ THE MIGRATION STATE IS DRIVEN, NOT FORCED. `migrating` is this component's
 * own `useState`, so these tests click the real path.
 *
 * ⚠️ An upload never calls `switchMode` (`state.modes`): it writes the stored
 * mode and the page reloads, so no open page ever changes storage.
 *
 * (Until v0.49.3 this file also pinned an upload-in-flight flag that kept a
 * sign-out from deleting local data mid-upload. A sign-out deletes none now.)
 */

import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, cleanup } from '@testing-library/react';
import type { Project } from '@/types/domain';

const { state } = vi.hoisted(() => ({
  state: {
    mode: 'local' as 'local' | 'cloud',
    uploads: 0,
    finishUpload: () => {},
    failUpload: (_e: Error) => { void _e; },
    cleared: [] as unknown[][],
    modes: [] as string[],
    toasts: [] as string[],
    signOutCalls: 0,
  },
}));

const projects = [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }] as unknown as Project[];

vi.mock('@/components/AuthProvider', () => ({
  useAuth: () => ({
    user: { uid: 'u1', displayName: 'Ada Lovelace', email: 'ada@example.com' },
    loading: false,
    firebaseAvailable: true,
    signOut: async () => { state.signOutCalls += 1; },
  }),
}));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (message: string) => { state.toasts.push(message); } }),
  addToastGlobal: vi.fn(),
}));
vi.mock('@/components/RepositoryProvider', () => ({
  useRepository: () => ({
    repository: { getProjects: async () => projects },
    mode: state.mode,
    switchMode: (mode: string) => { state.modes.push(mode); },
    isCloud: state.mode === 'cloud',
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
vi.mock('@/hooks/useSignInWithTosGate', () => ({
  useSignInWithTosGate: () => ({
    handleSignIn: vi.fn(),
    showTosModal: false,
    handleTosAccepted: vi.fn(),
    handleTosCancel: vi.fn(),
    signInError: null,
  }),
}));

import { CloudStorageSection } from '../CloudStorageSection';

const signOutButton = () => screen.getByRole('button', { name: 'Sign out' }) as HTMLButtonElement;
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });

const storedMode = () => localStorage.getItem('msb:storageMode');
/** A browser whose storage has no room left for the mode, and only for that. */
function modeCannotBeStored() {
  const setItem = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (key === 'msb:storageMode') throw new DOMException('full', 'QuotaExceededError');
    setItem.call(this, key, value);
  });
}
/** Whether a page shortcut's listener (they are all on `document`) hears a key now. */
function keysReachThePage(): boolean {
  let heard = false;
  const listener = () => { heard = true; };
  document.addEventListener('keydown', listener);
  fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
  document.removeEventListener('keydown', listener);
  return heard;
}

/** The section is a CollapsibleSection and is closed on mount. */
async function openSection() {
  render(<CloudStorageSection />);
  await press(/Cloud Storage/i);
}
/** Cloud radio, then the question. */
async function askToUpload() {
  await openSection();
  await act(async () => {
    fireEvent.click(screen.getByRole('radio', { name: /Cloud \(sync across devices\)/i }));
  });
  await waitFor(() => screen.getByRole('button', { name: 'Upload to Cloud' }));
}
async function startUpload() {
  await askToUpload();
  await press('Upload to Cloud');
  // Asserted, not assumed: these tests are worthless if the flow never started.
  expect(state.uploads).toBe(1);
}
/** "Upload local data to cloud": the app is in cloud mode already. */
async function askToUploadAgain() {
  state.mode = 'cloud';
  await openSection();
  await press('Upload local data to cloud');
}

let realLocation: Location;
const reload = vi.fn();
beforeEach(() => {
  Object.assign(state, { mode: 'local', uploads: 0, cleared: [], modes: [], toasts: [], signOutCalls: 0 });
  localStorage.clear();
  localStorage.setItem('msb:projects', JSON.stringify(projects));
  reload.mockReset();
  realLocation = window.location;
  Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } });
});
afterEach(() => {
  cleanup(); // while reload is still the fake one: leaving at the question reloads
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

describe('CloudStorageSection — Sign out during an upload', () => {
  it('the Sign out button is disabled while an upload runs, and a click does nothing', async () => {
    await startUpload();
    expect(signOutButton().disabled).toBe(true);
    fireEvent.click(signOutButton());
    expect(state.signOutCalls).toBe(0);
  });

  it('it is usable again once the upload fails', async () => {
    await startUpload();
    await act(async () => { state.failUpload(new Error('network')); });
    expect(signOutButton().disabled).toBe(false);
  });
});

describe('CloudStorageSection — the first upload (v0.49.3)', () => {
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

  it('writes the mode when the upload has succeeded, and changes nothing under the open page', async () => {
    await startUpload();
    expect(storedMode(), 'the app is still in local storage').toBeNull();
    await act(async () => { state.finishUpload(); });
    expect(storedMode()).toBe('cloud');
    expect(state.modes, 'the repository does not change before the reload').toEqual([]);
    expect(reload, 'the question comes first').not.toHaveBeenCalled();
  });

  it('a failed upload uncovers the page, which is as it was', async () => {
    await startUpload();
    await act(async () => { state.failUpload(new Error('network')); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(state.modes).toEqual([]);
    expect(storedMode()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(keysReachThePage()).toBe(true);
    expect(screen.getByText(/^Upload failed: /)).toBeTruthy();
    expect(state.toasts).toEqual(["Upload failed. You're still using local storage."]);
    expect(screen.queryByRole('button', { name: 'Clear Local Data' })).toBeNull();
  });

  it('then offers to clear, says what stays, and clears only what was sent', async () => {
    await startUpload();
    await act(async () => { state.finishUpload(); });
    expect(screen.getByRole('dialog', { name: 'Clear Local Data' }).textContent).toContain(
      "Your uploaded projects are now in the cloud, and use the rates, holidays and team pool in your account. Clear their local copies to prevent duplicates on future sign-ins? Anything left here stays after you sign out, for anyone who uses this browser, including rates and people your account doesn't have.");
    await press('Clear Local Data');
    expect(state.cleared).toEqual([[projects, 'u1']]);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  ['the first upload', async () => { await startUpload(); }],
  ['"Upload local data to cloud"', async () => { await askToUploadAgain(); await press('Upload to Cloud'); }],
])('CloudStorageSection — nobody works under %s (v0.49.3)', (_which, start) => {
  it('the page is covered while it runs: nothing closes it, and no key reaches the page', async () => {
    expect(keysReachThePage(), 'control').toBe(true);
    await start();
    const cover = screen.getByRole('dialog', { name: 'Upload Local Data to Cloud' });
    expect(cover.textContent).toContain('Uploading data to cloud...');
    expect(cover.querySelectorAll('button')).toHaveLength(0);
    expect(keysReachThePage()).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(cover); fireEvent.click(cover);
    expect(screen.getByRole('dialog', { name: 'Upload Local Data to Cloud' })).toBe(cover);
  });

  it('folding the section away takes neither the cover nor the question with it', async () => {
    await start();
    await press(/^.?Cloud Storage/);
    expect(screen.queryByRole('radio'), 'it is folded').toBeNull();
    expect(screen.getByRole('dialog').textContent).toContain('Uploading data to cloud...');
    await act(async () => { state.finishUpload(); });
    expect(screen.getByRole('dialog', { name: 'Clear Local Data' })).toBeTruthy();
  });

  it.each([
    ['Clear Local Data', () => press('Clear Local Data')],
    ['Cancel', () => press('Cancel')],
    ['Escape', () => act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); })],
  ])('at the question no key reaches the page, and %s reloads', async (_way, leave) => {
    await start();
    await act(async () => { state.finishUpload(); });
    expect(keysReachThePage()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    await leave();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('left by the browser’s Back, it reloads as soon as the upload is done, with no question', async () => {
    await start();
    cleanup();
    expect(reload).not.toHaveBeenCalled();
    await act(async () => { state.finishUpload(); });
    expect(storedMode()).toBe(state.mode === 'local' ? 'cloud' : null);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('left by Back AT THE QUESTION, it reloads too', async () => {
    await start();
    await act(async () => { state.finishUpload(); });
    expect(screen.getByRole('dialog', { name: 'Clear Local Data' })).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
    cleanup();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('left by Back and failed, it changes nothing and says so', async () => {
    await start();
    cleanup();
    await act(async () => { state.failUpload(new Error('network')); });
    expect(storedMode()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(state.toasts[0]).toMatch(/^Upload failed\./);
  });

  it('clears what was sent, not what is stored by then', async () => {
    await start();
    await act(async () => { state.finishUpload(); });
    localStorage.setItem('msb:projects', JSON.stringify([...projects, { id: 'p3', name: 'Another tab’s' }]));
    await press('Clear Local Data');
    expect(state.cleared).toEqual([[projects, 'u1']]);
  });
});

describe('CloudStorageSection — what must not reload, and what must uncover (v0.49.3)', () => {
  it('leaving Settings reloads nothing when no upload was made, or when one failed', async () => {
    await openSection();
    cleanup();
    expect(reload).not.toHaveBeenCalled();
    await startUpload();
    await act(async () => { state.failUpload(new Error('network')); });
    cleanup();
    expect(reload).not.toHaveBeenCalled();
  });

  it('React starting the section’s effects twice (strict mode) is not somebody leaving', async () => {
    render(<StrictMode><CloudStorageSection /></StrictMode>);
    expect(reload, 'the clean-up ran once already').not.toHaveBeenCalled();
    await press(/Cloud Storage/i);
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: /^Cloud/ })); });
    await press('Upload to Cloud');
    await act(async () => { state.finishUpload(); });
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Clear Local Data' })).toBeTruthy();
  });

  it('when the browser cannot store the mode, the page is uncovered and says which storage is in use', async () => {
    await startUpload();
    const full = modeCannotBeStored();
    await act(async () => { state.finishUpload(); });
    full.mockRestore();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(storedMode()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(keysReachThePage()).toBe(true);
    expect(state.toasts).toEqual(["Upload failed. You're still using local storage."]);
  });
});

describe('CloudStorageSection — "Upload local data to cloud" (v0.49.3)', () => {
  it('says how many projects are here and that they will be new copies; it has two answers', async () => {
    await askToUploadAgain();
    const dialog = screen.getByRole('dialog', { name: 'Upload Local Data to Cloud' });
    expect(dialog.textContent).toContain(
      'You have 2 local projects in this browser. Upload them now?Projects you uploaded before will be added again, as new copies.');
    expect([...dialog.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Cancel', 'Upload to Cloud']);
  });

  it('says so when there is no local project', async () => {
    localStorage.removeItem('msb:projects');
    await askToUploadAgain();
    expect(state.toasts).toEqual(['No local projects to upload.']);
  });

  it('never touches the mode, and offers to clear what it sent', async () => {
    await askToUploadAgain();
    await press('Upload to Cloud');
    await act(async () => { state.finishUpload(); });
    expect(state.modes).toEqual([]);
    expect(storedMode()).toBeNull();
    await press('Clear Local Data');
    expect(state.cleared).toEqual([[projects, 'u1']]);
  });
});
