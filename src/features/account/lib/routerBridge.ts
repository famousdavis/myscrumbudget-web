// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The app router's `replace`, for code outside React (the session store and the endings: §4.6 step 3, §8 step 3,
 * C2). `AppShell` registers it; before that registration there is no page to move, so a call does nothing. Never a
 * page reload (contract §6.2, T9).
 */
type Replace = (href: string) => void;
let current: Replace | null = null;

export function registerRouterReplace(replace: Replace): () => void {
  current = replace;
  return () => { if (current === replace) current = null; };
}

/** `router.replace('/')`; false when no router is registered yet. */
export function navigateHome(): boolean {
  if (!current) return false;
  current('/');
  return true;
}
