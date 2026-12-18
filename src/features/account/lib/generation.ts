// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The session generation (the SPEC's §4.2, C5): a number that rises at every sign-in, every ending and every change of
 * person. A save carries the generation in which its edit was made; a refusal that arrives after that generation has
 * ended belongs to nobody on screen, and is never named at a later ending (possibly another person's).
 */
let generation = 1;

export function currentGeneration(): number {
  return generation;
}

/** Called by the session at every sign-in, ending and change of person. */
export function advanceGeneration(): number {
  generation += 1;
  return generation;
}
