// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The switch gate (the SPEC's §4.6 steps 2 and 5; C1, C2), pure and outside React.
 *
 * `close()` enters it (the body shows the frame's "Loading…", and the repository is the sentinel). It opens only when
 * BOTH hold: `/` has committed, and the new store's first Projects load has SETTLED (applied, or unreachable, so never
 * "Loading…" without end, C1). While it is closed, any committed path other than `/` re-issues `replace('/')` (C2), so
 * no page mounts on another route. A restore with the hint never closes it (C§6.2).
 */
export interface GateState {
  closed: boolean;
}

export interface SwitchGate {
  getState(): GateState;
  subscribe(listener: () => void): () => void;
  close(): void;
  /** A path the router committed. */
  pathCommitted(path: string): void;
  /** The new store's first Projects load settled (applied or failed). */
  firstLoadSettled(): void;
}

export function createSwitchGate(navigateHome: () => void): SwitchGate {
  let state: GateState = { closed: false };
  let atHome = false;
  let loaded = false;
  const listeners = new Set<() => void>();
  const set = (closed: boolean): void => {
    if (state.closed === closed) return;
    state = { closed };
    for (const l of listeners) l();
  };
  const maybeOpen = (): void => { if (state.closed && atHome && loaded) set(false); };
  return {
    getState: () => state,
    subscribe(l) {
      listeners.add(l);
      return () => { listeners.delete(l); };
    },
    close() {
      atHome = false;
      loaded = false;
      set(true);
    },
    pathCommitted(path) {
      if (!state.closed) return;
      if (path === '/') {
        atHome = true;
        maybeOpen();
      } else {
        atHome = false;
        navigateHome(); // C2
      }
    },
    firstLoadSettled() {
      if (!state.closed) return;
      loaded = true;
      maybeOpen();
    },
  };
}
