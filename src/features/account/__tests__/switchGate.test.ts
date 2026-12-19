// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/** The switch gate (§4.6 steps 2 and 5; C1, C2) and the router bridge, pure. */
import { describe, it, expect, vi } from 'vitest';
import { createSwitchGate } from '../lib/switchGate';
import { registerRouterReplace, navigateHome } from '../lib/routerBridge';

describe('the switch gate', () => {
  it('opens only when / has committed AND the first load settled, in either order (C1)', () => {
    for (const order of [['path', 'load'], ['load', 'path']] as const) {
      const g = createSwitchGate(() => {});
      g.close();
      expect(g.getState().closed).toBe(true);
      for (const step of order) {
        expect(g.getState().closed, `still closed before ${step}`).toBe(true);
        if (step === 'path') g.pathCommitted('/'); else g.firstLoadSettled();
      }
      expect(g.getState().closed, order.join(' then ')).toBe(false);
    }
  });
  it('a path other than / while closed re-issues replace("/") and does not count as home (C2)', () => {
    const nav = vi.fn();
    const g = createSwitchGate(nav);
    g.close();
    g.pathCommitted('/');
    g.pathCommitted('/projects/p0'); // Back during the gate
    expect(nav).toHaveBeenCalledTimes(1);
    g.firstLoadSettled();
    expect(g.getState().closed, 'the page is not on / any more').toBe(true);
    g.pathCommitted('/');
    expect(g.getState().closed).toBe(false);
  });
  it('an open gate ignores paths and loads; a second close starts over', () => {
    const nav = vi.fn();
    const g = createSwitchGate(nav);
    g.pathCommitted('/team');
    g.firstLoadSettled();
    expect(nav).not.toHaveBeenCalled();
    g.close();
    g.firstLoadSettled();
    g.pathCommitted('/');
    expect(g.getState().closed).toBe(false);
    g.close();
    g.pathCommitted('/');
    expect(g.getState().closed, 'the earlier load does not count for the new close').toBe(true);
  });
  it('notifies subscribers on each change', () => {
    const g = createSwitchGate(() => {});
    const l = vi.fn();
    g.subscribe(l);
    g.close();
    g.pathCommitted('/');
    g.firstLoadSettled();
    expect(l).toHaveBeenCalledTimes(2);
  });
});

describe('the router bridge', () => {
  it('does nothing before a router registers; then calls replace("/")', () => {
    expect(navigateHome()).toBe(false);
    const replace = vi.fn();
    const off = registerRouterReplace(replace);
    expect(navigateHome()).toBe(true);
    expect(replace).toHaveBeenCalledWith('/');
    off();
    expect(navigateHome()).toBe(false);
  });
});
