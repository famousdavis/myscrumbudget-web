// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/** Holds (§9) and upload records (§7.1): written whole; a refused write is reported; a record is read back. */
import { describe, it, expect, beforeEach } from 'vitest';
import { writeHolds, readHolds, removeHold, writeUploadRecord, readUploadRecord } from '../lib/holds';
import { projectFingerprint } from '../lib/fingerprint';

const PROJECT = { id: 'p1', name: 'Lantern Example', reforecasts: [] };
const HOLD = { sourceId: 'p1', name: 'Lantern Example', shared: false, project: PROJECT };
const at = () => new Date('2026-12-18T10:00:00Z');

beforeEach(() => { localStorage.clear(); });

describe('holds', () => {
  it('are written whole with their fingerprint, read back per account, and removed by id', () => {
    expect(writeHolds(localStorage, 'ada', [HOLD], at)).toEqual([]);
    const [h] = readHolds(localStorage, 'ada');
    expect(h.project).toEqual(PROJECT);
    expect(h.fp).toBe(projectFingerprint(PROJECT));
    expect(readHolds(localStorage, 'bob'), 'another account sees none').toEqual([]);
    removeHold(localStorage, 'ada', h.heldId);
    expect(readHolds(localStorage, 'ada')).toEqual([]);
  });
  it('a write storage refuses is reported, so the ending can name it lost', () => {
    const full = { ...localStorage, length: 0, key: () => null, getItem: () => null,
      setItem: () => { throw new DOMException('full', 'QuotaExceededError'); }, removeItem: () => {}, clear: () => {} };
    expect(writeHolds(full as unknown as Storage, 'ada', [HOLD], at)).toEqual(['p1']);
  });
});

describe('upload records (§7.1)', () => {
  const rec = { accountId: 'acct-1', at: '2026-12-18', fp: 'f', state: 'pending' as const, name: 'Lantern' };
  it('are read back after the write', () => {
    expect(writeUploadRecord(localStorage, 'ada', 'p1', rec)).toBe(true);
    expect(readUploadRecord(localStorage, 'ada', 'p1')).toEqual(rec);
  });
  it('a write that does not stick is not a record: the move must not start', () => {
    const lossy = { setItem: () => {}, getItem: () => null } as unknown as Storage;
    expect(writeUploadRecord(lossy, 'ada', 'p1', rec)).toBe(false);
  });
});
