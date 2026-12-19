// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * `provenance.ts` on its own (B21, A.2; I8): where an operation is recorded, and what is never written.
 * The page-level proof over every call site is `b21.provenance.test.tsx`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const s = vi.hoisted(() => ({ status: 'signedOut' as string, uid: null as string | null }));
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  getSessionStore: () => ({ getState: () => ({ status: s.status, user: s.uid ? { uid: s.uid } : null }) }),
  isCurrentSessionUid: (uid: string) => s.status === 'signedIn' && s.uid === uid,
}));

import { placeNow, readSessionLog, recordOperation } from '@/features/account/lib/provenance';
import { CHANGELOG_MAX_ENTRIES } from '@/lib/storage/fingerprint';

const ORIGIN = 'msb:originRef';
const LOG = 'msb:changeLog';
const SESSION = 'msb:acct:session:ada';

beforeEach(() => {
  localStorage.clear();
  s.status = 'signedOut';
  s.uid = null;
});

describe('provenance: where an operation is recorded', () => {
  it('signed out: this browser’s pair, with the token set on an add, as before v0.50.0', () => {
    localStorage.setItem('msb-workspace-id', 'ws-1');
    expect(placeNow()).toBeNull();
    recordOperation(null, { op: 'delete', entity: 'project', id: 'x' });
    expect(localStorage.getItem(ORIGIN), 'a delete never set the token').toBeNull();
    recordOperation(null, { op: 'add', entity: 'project', id: 'y' }, { origin: true });
    expect(localStorage.getItem(ORIGIN)).toBe('ws-1');
    expect(JSON.parse(localStorage.getItem(LOG)!).map((e: { id: string }) => e.id)).toEqual(['x', 'y']);
  });

  it('signed in: that sign-in’s own diagnostics; this browser’s pair byte-equal', () => {
    s.status = 'signedIn';
    s.uid = 'ada';
    localStorage.setItem(LOG, '[{"t":1,"op":"add","entity":"project","id":"mine"}]');
    expect(placeNow()).toBe('ada');
    recordOperation('ada', { op: 'add', entity: 'project', id: 'p' }, { origin: true });
    expect(localStorage.getItem(ORIGIN)).toBeNull();
    expect(localStorage.getItem(LOG)).toBe('[{"t":1,"op":"add","entity":"project","id":"mine"}]');
    expect(readSessionLog('ada').map((e) => e.id)).toEqual(['p']);
  });

  it('a record for a session that has ended is dropped: no account id is written back into this browser (I8), and nothing reaches this browser’s pair', () => {
    s.status = 'signedOut';
    recordOperation('ada', { op: 'add', entity: 'project', id: 'late' }, { origin: true });
    expect(localStorage.getItem(SESSION)).toBeNull();
    expect(localStorage.getItem(ORIGIN)).toBeNull();
    expect(localStorage.getItem(LOG)).toBeNull();
    // Another person now settled: still dropped.
    s.status = 'signedIn';
    s.uid = 'bob';
    recordOperation('ada', { op: 'add', entity: 'project', id: 'late' });
    expect(localStorage.getItem(SESSION)).toBeNull();
  });

  it(`the sign-in’s record is capped at ${CHANGELOG_MAX_ENTRIES}, as this browser’s is; an unreadable one reads as []`, () => {
    s.status = 'signedIn';
    s.uid = 'ada';
    localStorage.setItem(SESSION, '{not a list');
    expect(readSessionLog('ada')).toEqual([]);
    for (let i = 0; i < CHANGELOG_MAX_ENTRIES + 3; i++) recordOperation('ada', { op: 'add', entity: 'project', id: `p${i}` });
    const log = readSessionLog('ada');
    expect(log.length).toBe(CHANGELOG_MAX_ENTRIES);
    expect(log[0].id).toBe('p3');
  });
});

/**
 * Nothing records an operation around `provenance.ts`. The two writers of this browser's pair may be called only by it,
 * by their own module, and by the local repository's own export (signed out by construction).
 */
describe('provenance: no call site writes this browser’s pair directly', () => {
  const ALLOWED = new Set([
    'src/features/account/lib/provenance.ts',
    'src/lib/storage/fingerprint.ts',
    'src/lib/storage/localStorage.ts',
  ]);
  const CALL = /\b(appendToChangeLog|ensureOriginRef)\(/;
  function walk(dir: string, out: string[]): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (name !== '__tests__') walk(p, out); } else if (/\.(ts|tsx)$/.test(name)) out.push(p);
    }
    return out;
  }
  const root = process.cwd();
  const hits = walk(join(root, 'src'), [])
    .map((f) => relative(root, f))
    .flatMap((f) => readFileSync(join(root, f), 'utf8').split('\n')
      .map((line, i) => ({ f, i: i + 1, line }))
      .filter(({ line }) => CALL.test(line) && !/^\s*(\*|\/\/)/.test(line)));

  it('control: the walk finds provenance.ts’s own calls', () => {
    expect(hits.filter(({ f }) => f === 'src/features/account/lib/provenance.ts').length).toBe(2);
  });

  it('no other module calls them', () => {
    expect(hits.filter(({ f }) => !ALLOWED.has(f)).map(({ f, i }) => `${f}:${i}`)).toEqual([]);
  });
});
