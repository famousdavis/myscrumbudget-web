// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * What the move's surfaces share, with no Firestore import (so the Account dialog's import tree writes nothing: E1/F2):
 * whether a move is running (Sign out is refused meanwhile, §7.4), and the signed-in person's candidates as last read
 * (`MoveCandidatesSource` publishes them; the Account dialog and the candidates line read them).
 */
import type { Candidates } from './candidates';

let running = false;
const runningListeners = new Set<() => void>();
export function isMoveRunning(): boolean { return running; }
export function subscribeMoveRunning(l: () => void): () => void {
  runningListeners.add(l);
  return () => { runningListeners.delete(l); };
}
export function setMoveRunning(v: boolean): void {
  running = v;
  for (const l of runningListeners) l();
}

let published: { uid: string; candidates: Candidates } | null = null;
const candidateListeners = new Set<() => void>();
export function publishCandidates(value: { uid: string; candidates: Candidates } | null): void {
  published = value;
  for (const l of candidateListeners) l();
}
export function getPublishedCandidates(): typeof published { return published; }
export function subscribeCandidates(l: () => void): () => void {
  candidateListeners.add(l);
  return () => { candidateListeners.delete(l); };
}

/** Test-only. */
export function resetMoveStateForTests(): void {
  running = false;
  runningListeners.clear();
  published = null;
  candidateListeners.clear();
}

let reloads = 0;
const reloadListeners = new Set<() => void>();
/** Ask the candidates' source to read them again (after "Don't show again for these"). */
export function reloadCandidates(): void {
  reloads += 1;
  for (const l of reloadListeners) l();
}
export function getCandidatesReloads(): number { return reloads; }
export function subscribeCandidatesReloads(l: () => void): () => void {
  reloadListeners.add(l);
  return () => { reloadListeners.delete(l); };
}
