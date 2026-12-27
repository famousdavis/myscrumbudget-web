// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Export Attribution follows the place (ACCOUNT-CONTRACT §11.2, v0.50.0): signed out, this browser's key as it is typed;
 * signed in, the account's field, read first (the boxes disabled until it answers, §6.1) and written by mask at blur.
 * Neither place is ever copied into the other (A.4).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  session: { status: 'signedOut', user: null } as { status: string; user: null | { uid: string } },
  read: vi.fn(),
  write: vi.fn(),
  toasts: [] as Array<{ message: string; variant?: string }>,
}));
vi.mock('@/features/account/lib/sessionRuntime', () => ({ useSession: () => h.session }));
vi.mock('@/lib/firebase/accountAttribution', () => ({ readAccountAttribution: h.read, writeAccountAttribution: h.write }));
vi.mock('@/components/Toast', () => ({
  useToast: () => ({ addToast: (message: string, variant?: string) => { h.toasts.push({ message, variant }); } }),
}));

import { ExportAttribution } from '../ExportAttribution';

const KEY = 'msb:acct:attribution';
const BROWSER = JSON.stringify({ name: 'Browser Name', id: 'B-1' });
const nameBox = () => screen.getByLabelText('Name');
const idBox = () => screen.getByLabelText('Identifier');
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  h.session = { status: 'signedOut', user: null };
  h.read.mockReset();
  h.write.mockReset().mockResolvedValue(undefined);
  h.toasts = [];
  localStorage.clear();
  localStorage.setItem(KEY, BROWSER);
});

describe('Export Attribution, signed out', () => {
  it('the Identifier box suggests a team name, and nothing about a person', () => {
    render(<ExportAttribution />);
    expect(idBox()).toHaveAttribute('placeholder', 'e.g., team name');
  });

  it('shows this browser\'s value and saves it as it is typed; the account is never touched', () => {
    render(<ExportAttribution />);
    expect(nameBox()).toHaveValue('Browser Name');
    fireEvent.change(idBox(), { target: { value: 'B-2' } });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ name: 'Browser Name', id: 'B-2' });
    fireEvent.blur(idBox());
    expect(h.read).not.toHaveBeenCalled();
    expect(h.write).not.toHaveBeenCalled();
  });
});

describe('Export Attribution, signed in', () => {
  beforeEach(() => { h.session = { status: 'signedIn', user: { uid: 'ada' } }; });

  it('the boxes are disabled until the account answers, then show the ACCOUNT\'s value, not this browser\'s', async () => {
    let answer: (v: unknown) => void = () => {};
    h.read.mockReturnValue(new Promise((r) => { answer = r; }));
    render(<ExportAttribution />);
    expect(h.read).toHaveBeenCalledWith('ada');
    expect(nameBox()).toBeDisabled();
    expect(nameBox()).toHaveValue('');
    await act(async () => { answer({ name: 'Ada Lovelace', id: 'A-1' }); });
    expect(nameBox()).toBeEnabled();
    expect(nameBox()).toHaveValue('Ada Lovelace');
    expect(idBox()).toHaveValue('A-1');
  });

  it('typing writes nothing; the blur writes the account by its writer, and this browser\'s key is unchanged (I4)', async () => {
    h.read.mockResolvedValue({ name: 'Ada Lovelace', id: 'A-1' });
    render(<ExportAttribution />);
    await flush();
    fireEvent.change(idBox(), { target: { value: 'A-2' } });
    expect(h.write).not.toHaveBeenCalled();
    fireEvent.blur(idBox());
    expect(h.write).toHaveBeenCalledWith('ada', { name: 'Ada Lovelace', id: 'A-2' });
    expect(localStorage.getItem(KEY)).toBe(BROWSER);
  });

  it('a blur with nothing changed writes nothing', async () => {
    h.read.mockResolvedValue(null);
    render(<ExportAttribution />);
    await flush();
    expect(nameBox()).toHaveValue('');
    fireEvent.blur(nameBox());
    expect(h.write).not.toHaveBeenCalled();
  });

  it('an account that cannot be read keeps the boxes disabled (§6.1: not loaded is not empty)', async () => {
    h.read.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }));
    render(<ExportAttribution />);
    await flush();
    expect(nameBox()).toBeDisabled();
    expect(idBox()).toBeDisabled();
  });

  it('a refused write says so with the kept settings line', async () => {
    h.read.mockResolvedValue(null);
    h.write.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }));
    render(<ExportAttribution />);
    await flush();
    fireEvent.change(nameBox(), { target: { value: 'Ada' } });
    fireEvent.blur(nameBox());
    await flush();
    expect(h.toasts).toEqual([{ message: 'Failed to save settings. Please check your connection.', variant: 'error' }]);
  });
});
