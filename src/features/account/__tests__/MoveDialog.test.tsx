// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's dialog and result screen (v0.50.0 item 3, M6; the SPEC's §7.3, §7.6, §7.7; ACCOUNT-CONTRACT §7.3, §7.4),
 * over the REAL account repository and the storing Firestore fake, a `navigator.locks` fake and a fake session store, as
 * `move.run.test.ts`. Every word comes from `spert-account.ts` or MSB's approved B.1 / B.2 (`words.ts`).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import type { PoolMember, Project } from '@/types/domain';

const h = vi.hoisted(() => ({
  fire: null as null | import('@/test/fakeFirestore').FakeFirestore,
  listeners: new Set<() => void>(),
  session: { status: 'signedIn', user: { uid: 'ada' } as { uid: string } | null, ending: null as string | null },
}));
vi.mock('firebase/firestore', async () => {
  const { createFakeFirestore } = await import('@/test/fakeFirestore');
  h.fire ??= createFakeFirestore();
  return h.fire.sdk;
});
vi.mock('@/lib/firebase/config', () => ({ db: {} }));
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  getSessionStore: () => ({
    getState: () => h.session,
    subscribe: (l: () => void) => { h.listeners.add(l); return () => { h.listeners.delete(l); }; },
  }),
  isCurrentSessionUid: (uid: string) => h.session.status === 'signedIn' && h.session.user?.uid === uid,
}));

import { createFirestoreRepository } from '@/lib/storage/firestoreRepo';
import type { Repository } from '@/lib/storage/repository';
import { resetMoveForTests } from '@/features/account/lib/move';
import { readHolds, readUploadRecord, writeHolds, writeUploadRecord } from '@/features/account/lib/holds';
import { projectFingerprint } from '@/features/account/lib/fingerprint';
import { MoveDialog, type MoveOpenReason } from '@/features/account/components/MoveDialog';

const fire = () => h.fire!;
const ANN: PoolMember = { id: 'pm-ann', name: 'Ann', role: 'Analyst' };

function project(id: string, name: string, created = '2026-01-02T00:00:00Z'): Project {
  return {
    id, name, startDate: '2026-01-01', endDate: '2026-06-30', activeReforecastId: 'rf1',
    reforecasts: [
      { id: 'rf2', name: 'Later', createdAt: '2026-03-09T00:00:00Z', reforecastDate: '2026-03-09', startDate: '2026-01-01',
        endDate: '2026-06-30', assignments: [{ id: 'as1', poolMemberId: ANN.id }], allocations: [], productivityWindows: [],
        actualCost: 0, baselineBudget: 50000 },
      { id: 'rf1', name: 'Baseline', createdAt: created, reforecastDate: '2026-01-02', startDate: '2026-01-01',
        endDate: '2026-06-30', assignments: [{ id: 'as1', poolMemberId: ANN.id }], allocations: [], productivityWindows: [],
        actualCost: 0, baselineBudget: 50000 },
    ],
  } as Project;
}

function seed(projects: Project[]) {
  localStorage.setItem('msb:projects', JSON.stringify(projects));
  localStorage.setItem('msb:teamPool', JSON.stringify([ANN]));
  localStorage.setItem('msb:settings', JSON.stringify({ discountRateAnnual: 0.03, laborRates: [{ role: 'Analyst', hourlyRate: 80 }], holidays: [] }));
}

function locksFake() {
  const tails = new Map<string, Promise<unknown>>();
  return {
    request(name: string, _o: unknown, cb: () => Promise<unknown>) {
      const run = (tails.get(name) ?? Promise.resolve()).then(() => cb(), () => cb());
      tails.set(name, run.catch(() => undefined));
      return run;
    },
  };
}

const repo = (over: Partial<Repository> = {}): Repository => ({ ...createFirestoreRepository('ada'), ...over });
function open(reason: MoveOpenReason = 'review', r: Repository = repo()) {
  const onClose = vi.fn();
  render(<MoveDialog uid="ada" email="ada@example.com" repository={r} reason={reason} onClose={onClose} />);
  return onClose;
}
const browserIds = () => (JSON.parse(localStorage.getItem('msb:projects') ?? '[]') as { id: string }[]).map((p) => p.id);

beforeEach(() => {
  localStorage.clear();
  fire().reset();
  fire().state.uid = 'ada';
  fire().set('myscrumbudget_settings/ada', { discountRateAnnual: 0.05, laborRates: [{ role: 'Analyst', hourlyRate: 80 }], holidays: [], teamPool: [] });
  h.listeners.clear();
  Object.assign(h.session, { status: 'signedIn', user: { uid: 'ada' }, ending: null });
  resetMoveForTests();
  Object.defineProperty(navigator, 'locks', { value: locksFake(), configurable: true });
});

describe('the move dialog: the list (§7.3)', () => {
  it('lists every candidate with nothing ticked; Move is disabled at 0; the title and text are the module\'s', async () => {
    seed([project('p1', 'Plan'), project('p2', 'Pilot')]);
    open();
    expect(await screen.findByRole('heading', { name: 'Move Projects into Your Account' })).toBeInTheDocument();
    expect(screen.getByText(/These projects are saved in this browser, and anyone who uses it can see them\. They may not be yours\. Tick the ones to move into ada@example\.com\./)).toBeInTheDocument();
    const rows = screen.getAllByRole('checkbox').filter((c) => c.closest('[data-msb="move-row"]'));
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Move 0 projects' })).toBeDisabled();
  });

  it('a row shows the earliest reforecast date (B12); Select all ticks every row', async () => {
    seed([project('p1', 'Plan'), project('p2', 'Pilot')]);
    open();
    const row = (await screen.findByText('Plan')).closest('[data-msb="move-row"]') as HTMLElement;
    expect(within(row).getByText('Created Jan 2, 2026')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    expect(screen.getByRole('button', { name: 'Move 2 projects' })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    expect(screen.getByRole('button', { name: 'Move 0 projects' })).toBeDisabled();
  });

  it('a project with the same id as an account project and other content: "May already be in your account"', async () => {
    const p1 = project('p1', 'Plan');
    seed([p1]);
    fire().set('myscrumbudget_projects/p1', { ...project('p1', 'Plan (account)'), owner: 'ada', members: { ada: 'owner' } });
    open();
    const row = (await screen.findByText('Plan')).closest('[data-msb="move-row"]') as HTMLElement;
    expect(within(row).getByText('May already be in your account')).toBeInTheDocument();
  });

  it('held rows read "Unsent changes to ‹name›"; "From a project shared with you" only for a hold of someone else\'s project', async () => {
    seed([]);
    expect(writeHolds(localStorage, 'ada', [
      { sourceId: 'own', name: 'Mine', project: project('own', 'Mine'), shared: false },
      { sourceId: 'theirs', name: 'Theirs', project: project('theirs', 'Theirs'), shared: true },
    ])).toEqual([]);
    open();
    const mine = (await screen.findByText('Unsent changes to Mine')).closest('[data-msb="move-row"]') as HTMLElement;
    const theirs = screen.getByText('Unsent changes to Theirs').closest('[data-msb="move-row"]') as HTMLElement;
    expect(within(mine).queryByText('From a project shared with you'), 'the owner\'s own hold').toBeNull();
    expect(within(theirs).getByText('From a project shared with you')).toBeInTheDocument();
    expect(screen.getByText(/These projects are saved in this browser, and anyone/), 'not every row is the person\'s own').toBeInTheDocument();
  });

  it('every row the person\'s own hold: the held-only text', async () => {
    seed([]);
    writeHolds(localStorage, 'ada', [{ sourceId: 'own', name: 'Mine', project: project('own', 'Mine'), shared: false }]);
    open();
    expect(await screen.findByText('These projects were saved in this browser for ada@example.com only. Tick the ones to move into your account.')).toBeInTheDocument();
  });

  it('D10 adds the first-visit line; Review… does not', async () => {
    seed([project('p1', 'Plan')]);
    open('d10');
    expect(await screen.findByText(/now shows your account's projects whenever you're signed in\./)).toBeInTheDocument();
  });

  it('Review… has no first-visit line', async () => {
    seed([project('p1', 'Plan')]);
    open('review');
    await screen.findByText('Plan');
    expect(screen.queryByText(/now shows your account's projects whenever you're signed in\./)).toBeNull();
  });
});

describe('the page under the dialog (RULING-ITEM3 observation 1; v0.49.3\'s PageShortcutsOff)', () => {
  it('while the dialog is open, no key reaches the page\'s own shortcuts; Escape keeps the dialog\'s rules', async () => {
    seed([project('p1', 'Plan')]);
    // The page's shortcuts listen on `document` (useKeyboardShortcut), as Ctrl+Z / Ctrl+Shift+Z / Ctrl+? do.
    const page = vi.fn();
    document.addEventListener('keydown', page);
    try {
      const onClose = open();
      await screen.findByText('Plan');
      const keys = () => {
        fireEvent.keyDown(document, { key: 'z', ctrlKey: true });
        fireEvent.keyDown(document, { key: 'Z', ctrlKey: true, shiftKey: true });
        fireEvent.keyDown(document, { key: '?', ctrlKey: true, shiftKey: true });
      };
      keys();
      expect(page, 'the list: no key reaches the page').not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
      fireEvent.click(screen.getByRole('button', { name: 'Move 1 project' }));
      await waitFor(() => expect(document.querySelector('[data-msb="move-result"]')).not.toBeNull());
      keys();
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(page, 'the result screen: no key reaches the page').not.toHaveBeenCalled();
      expect(onClose, 'Escape does not close the result screen (its own rule)').not.toHaveBeenCalled();
      cleanup();
      seed([project('p2', 'Pilot')]);
      const onClose2 = open();
      await screen.findByText('Pilot');
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose2, 'Escape closes the list (its own rule)').toHaveBeenCalledTimes(1);
      expect(page).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener('keydown', page);
    }
  });
});

describe('the result screen (§7.4, §7.5, §7.7)', () => {
  async function moveAll() {
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select all' }));
    fireEvent.click(screen.getByRole('button', { name: /^Move \d+ projects?$/ }));
    await waitFor(() => expect(document.querySelector('[data-msb="move-result"]')).not.toBeNull());
  }

  it('Close without Keep removes the moved copy on a fingerprint match, and nothing else', async () => {
    seed([project('p1', 'Plan')]);
    const onClose = open();
    await moveAll();
    expect(screen.getByText('Moved 1 project into ada@example.com.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Keep a copy in this browser/ })).not.toBeChecked();
    expect(screen.getByText("Anyone who uses this browser can see a copy. Changes you make to a copy don't reach your account.")).toBeInTheDocument();
    expect(browserIds(), 'the run itself removes nothing').toEqual(['p1']);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(browserIds()).toEqual([]);
    expect(JSON.parse(localStorage.getItem('msb:teamPool')!)).toEqual([ANN]);
  });

  it('Keep: the copy stays and its record becomes `kept`', async () => {
    seed([project('p1', 'Plan')]);
    const onClose = open();
    await moveAll();
    fireEvent.click(screen.getByRole('checkbox', { name: /Keep a copy in this browser/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(browserIds()).toEqual(['p1']);
    expect(readUploadRecord(localStorage, 'ada', 'p1')?.state).toBe('kept');
  });

  it('B.1: Keep refused by storage shows the line; the copy stays; Close then closes', async () => {
    seed([project('p1', 'Plan')]);
    const onClose = open();
    await moveAll();
    fireEvent.click(screen.getByRole('checkbox', { name: /Keep a copy in this browser/ }));
    const setItem = Storage.prototype.setItem;
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.startsWith('msb:acct:upload:')) throw new DOMException('full', 'QuotaExceededError');
      return setItem.call(this, k, v);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    spy.mockRestore();
    expect(await screen.findByText('The copy stayed in this browser, but this browser has no room to mark it as a copy.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(browserIds()).toEqual(['p1']);
    expect(readUploadRecord(localStorage, 'ada', 'p1'), 'C10: the moved record removed').toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(browserIds()).toEqual(['p1']);
  });

  it('what could not move is listed with its reason; §7.7\'s line when the account prices a role differently', async () => {
    seed([project('p1', 'Plan'), project('p2', 'Pilot')]);
    fire().set('myscrumbudget_settings/ada', { discountRateAnnual: 0.05, laborRates: [{ role: 'Analyst', hourlyRate: 95 }], holidays: [], teamPool: [ANN] });
    const real = createFirestoreRepository('ada');
    const refused = Object.assign(new Error('refused'), { code: 'permission-denied' });
    open('review', repo({
      createMovedProject: async (id, p, ...rest) => { if (p.id === 'p2') throw refused; return real.createMovedProject(id, p, ...rest); },
    }));
    await moveAll();
    expect(screen.getByText('Moved 1 project into ada@example.com.')).toBeInTheDocument();
    expect(screen.getByText("1 project now uses your account's labor rates and holidays.")).toBeInTheDocument();
    expect(screen.getByText("1 project couldn't be moved. It is still in this browser:")).toBeInTheDocument();
    expect(screen.getByText("Pilot: the move didn't go through")).toBeInTheDocument();
  });

  it('a hold moved and closed goes from this browser', async () => {
    seed([]);
    writeHolds(localStorage, 'ada', [{ sourceId: 'own', name: 'Mine', project: project('own', 'Mine'), shared: false }]);
    const onClose = open();
    await moveAll();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(readHolds(localStorage, 'ada')).toEqual([]);
  });

  it('a candidate with an unchanged `kept` record is not listed', async () => {
    const p1 = project('p1', 'Plan');
    seed([p1, project('p2', 'Pilot')]);
    writeUploadRecord(localStorage, 'ada', 'p1', { accountId: 'x', at: 'x', fp: projectFingerprint(p1), state: 'kept', name: 'Plan' });
    open();
    await screen.findByText('Pilot');
    expect(screen.queryByText('Plan')).toBeNull();
  });
});
