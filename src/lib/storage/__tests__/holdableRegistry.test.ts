// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/** The SPEC's §9: the ending's snapshot tells held work (the open project page's) from unholdable work. */
import { describe, it, expect, afterEach } from 'vitest';
import { register, registerHoldable, takeHolds, unholdableUnsent, trackSave, cancelAll } from '../pendingSaveRegistry';

const offs: (() => void)[] = [];
afterEach(() => { while (offs.length) offs.pop()!(); cancelAll(); });

function queue(unsent: { v: boolean }) {
  const probe = () => unsent.v;
  offs.push(register(() => {}, async () => {}, probe));
  return probe;
}

describe('holdable registry', () => {
  it('a holdable project page with an unsent edit is held; nothing else is unsent', () => {
    const u = { v: true };
    const probe = queue(u);
    offs.push(registerHoldable({ isUnsent: probe, hold: () => ({ sourceId: 'p1', name: 'Lantern', shared: false, project: { id: 'p1' } }) }));
    expect(takeHolds().map((h) => h.sourceId)).toEqual(['p1']);
    expect(unholdableUnsent()).toBe(false);
    u.v = false;
    expect(takeHolds()).toEqual([]);
  });
  it('another queue unsent (settings, the pool) is unholdable', () => {
    const probe = queue({ v: false });
    offs.push(registerHoldable({ isUnsent: probe, hold: () => null }));
    queue({ v: true });
    expect(takeHolds()).toEqual([]);
    expect(unholdableUnsent()).toBe(true);
  });
  it('a holdable with no copy in memory is not held, so its unsent queue is unholdable', () => {
    const probe = queue({ v: true });
    offs.push(registerHoldable({ isUnsent: probe, hold: () => null }));
    expect(unholdableUnsent()).toBe(true);
  });
  it('a tracked write (create, rename, prefs) is unholdable', () => {
    void trackSave(new Promise(() => {}));
    expect(unholdableUnsent()).toBe(true);
  });
});
