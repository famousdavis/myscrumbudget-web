// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's pure core: the fingerprint (§7.2), the readable predicate (§7.3, B9), the row date (B12) and the
 * recogniser (§7.6, B15). E4 names B12 and B15 as tests with falsifiers; B9's falsifier is the lenient
 * `isValidProjectEntry`.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalJson, projectFingerprint } from '../lib/fingerprint';
import { isReadableForMove, earliestCreated } from '../lib/candidates';
import { recogniseCopy, recogniseHold, type AccountRow } from '../lib/recognise';
import { isValidProjectEntry } from '@/lib/utils/validation';

const rf = (over: Record<string, unknown> = {}) => ({
  id: 'rf-1', name: 'Baseline', createdAt: '2026-06-01T00:00:00Z', startDate: '2026-06-15', endDate: '2027-01-15',
  reforecastDate: '2026-06-01', assignments: [], allocations: [], productivityWindows: [], actualCost: 0,
  baselineBudget: 1000, ...over,
});
const project = (over: Record<string, unknown> = {}) => ({
  id: 'p1', name: 'Lantern Example', startDate: '2026-06-15', endDate: '2027-01-15', activeReforecastId: 'rf-1',
  reforecasts: [rf()], ...over,
});

describe('§7.2 the fingerprint', () => {
  it('ignores key order and undefined, and not ids, owners or provenance', () => {
    expect(canonicalJson({ b: 1, a: [1, { d: undefined, c: 2 }] })).toBe('{"a":[1,{"c":2}],"b":1}');
    const a = project();
    expect(projectFingerprint({ ...a, id: 'other', owner: 'bob', _originRef: 'x' })).toBe(projectFingerprint(a));
    expect(projectFingerprint({ ...a, color: 'teal' })).not.toBe(projectFingerprint(a));
    expect(projectFingerprint({ ...a, name: 'Lantern Renamed' })).not.toBe(projectFingerprint(a));
  });
});

describe('§7.3 readable for the move (B9)', () => {
  const dir = join(process.cwd(), 'src/features/account/__tests__/fixtures/t12/t12');
  const all = readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => {
    const raw = (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { localStorage?: Record<string, string> })
      .localStorage?.['msb:projects'];
    const list: unknown[] = raw ? (JSON.parse(raw) as unknown[]) : [];
    return list.map((p) => ({ file: f, p }));
  });

  it('the fixtures were read (control)', () => {
    expect(all.length).toBeGreaterThan(50);
  });
  it('v0.21.0 (project-level assignments) is unreadable; every v0.49.3 project is readable', () => {
    const old = all.filter((x) => x.file.startsWith('v0.21.0'));
    const cur = all.filter((x) => x.file.startsWith('v0.49.3'));
    expect(old.length).toBeGreaterThan(0);
    expect(cur.length).toBeGreaterThan(0);
    expect(old.every((x) => !isReadableForMove(x.p)), 'v0.21.0 is not movable').toBe(true);
    expect(cur.every((x) => isReadableForMove(x.p))).toBe(true);
  });
  it('falsifier: the lenient isValidProjectEntry accepts the v0.21.0 store', () => {
    const old = all.filter((x) => x.file.startsWith('v0.21.0'));
    expect(old.some((x) => isValidProjectEntry(x.p))).toBe(true);
  });
  it('project-level assignments alone make a project unreadable (the fixtures cannot show this: v0.21.0 fails the dates too)', () => {
    expect(isReadableForMove(project({ assignments: [] }))).toBe(false);
  });
  it('an undated reforecast window, or missing arrays, is unreadable', () => {
    expect(isReadableForMove(project({ reforecasts: [rf({ startDate: '2026-06' })] }))).toBe(false);
    expect(isReadableForMove(project({ reforecasts: [rf({ allocations: undefined })] }))).toBe(false);
    expect(isReadableForMove(project())).toBe(true);
  });
});

describe('B12: a row shows the earliest reforecast createdAt', () => {
  it('not the active reforecast\'s', () => {
    const p = project({
      activeReforecastId: 'rf-2',
      reforecasts: [rf({ id: 'rf-2', createdAt: '2026-09-01T00:00:00Z' }), rf({ id: 'rf-1', createdAt: '2026-06-01T00:00:00Z' })],
    });
    expect(earliestCreated(p)).toBe('2026-06-01');
  });
  it('none when no reforecast carries one', () => {
    expect(earliestCreated(project({ reforecasts: [rf({ createdAt: undefined })] }))).toBeNull();
  });
});

describe('§7.6 the recogniser (B15)', () => {
  const me = { originRef: 'ws-here', workspaceId: 'ws-here' };
  const local = project();
  const fp = projectFingerprint(local);
  const row = (over: Partial<AccountRow>): AccountRow => ({
    id: 'acct-1', fp, originRef: null, hasPendingWrites: false, isMember: true, ...over,
  });

  it('(a) the same id, a member, equal content: recognised', () => {
    expect(recogniseCopy(local, [row({ id: 'p1' })], me)).toBe('recognised');
  });
  it('(b) equal content from this browser\'s origin: recognised; without the origin: listed as "may already be"', () => {
    expect(recogniseCopy(local, [row({ originRef: 'ws-here' })], me)).toBe('recognised');
    expect(recogniseCopy(local, [row({ originRef: 'elsewhere' })], me)).toBe('mayAlready');
  });
  it('the same id with different content: "may already be"', () => {
    expect(recogniseCopy(local, [row({ id: 'p1', fp: 'different' })], me)).toBe('mayAlready');
  });
  it('B15: equal only to a row with pending writes is never recognised', () => {
    expect(recogniseCopy(local, [row({ id: 'p1', hasPendingWrites: true })], me)).toBe('mayAlready');
    expect(recogniseCopy(local, [row({ originRef: 'ws-here', hasPendingWrites: true })], me)).toBe('mayAlready');
  });
  it('B15 (c): a hold is recognised only against its own source row, confirmed by the server', () => {
    const hold = { sourceId: 'acct-9', project: local };
    expect(recogniseHold(hold, [row({ id: 'acct-9' })])).toBe(true);
    expect(recogniseHold(hold, [row({ id: 'acct-9', hasPendingWrites: true })]), 'not landed: kept').toBe(false);
    expect(recogniseHold(hold, [row({ id: 'acct-other' })]), 'another row equal to it is not its source').toBe(false);
  });
  it('nothing equal: none', () => {
    expect(recogniseCopy(local, [row({ id: 'x', fp: 'other' })], me)).toBe('none');
  });
});
