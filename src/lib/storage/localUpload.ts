// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Uploading this browser's projects, and clearing them afterwards: the half the
 * Cloud Storage window and the Settings section share (v0.49.3).
 */

import type { PoolMember, Project, Settings } from '@/types/domain';
import { STORAGE_KEYS } from '@/types/storage';
import type { Repository } from './repository';
import { createFirestoreRepository } from './firestoreRepo';
import { readRaw } from './localStorage';
import { flushAll, flushAllAndWait } from './pendingSaveRegistry';
import { sameContent, sameSettingsContent } from './sameContent';
import { isValidPoolMemberEntry, isValidSettings } from '@/lib/utils/validation';

// ── Words both screens show ─────────────────────────────────────────────────
export const USE_CLOUD_WITHOUT_UPLOADING = 'Use Cloud Without Uploading';
export const UPLOAD_MAKES_NEW_COPIES =
  'Projects you uploaded before will be added again, as new copies.';
export const CLEAR_LOCAL_DATA_QUESTION =
  'Your uploaded projects are now in the cloud, and use the rates, holidays and team pool in your account. ' +
  'Clear their local copies to prevent duplicates on future sign-ins? Anything left here stays after you sign ' +
  'out, for anyone who uses this browser, including rates and people your account doesn\'t have.';

/**
 * Upload every readable project in `source` as a NEW project, and return what
 * was sent. The caller keeps it: it is what `clearUploaded` may remove.
 */
export async function uploadLocalProjects(source: Repository, uid: string): Promise<Project[]> {
  // The last edit has to be in storage before it is read.
  await flushAllAndWait();
  const state = await source.exportAll();
  await createFirestoreRepository(uid).importAll(state);
  return state.projects;
}

/**
 * Finish the edit in the focused box, before the page reloads.
 *
 * Some boxes save when they lose the focus, and a reload does not take it from
 * them. Someone who left Settings during the upload can be typing in one.
 */
export function finishFocusedEdit(): void {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

async function readAccount(uid: string): Promise<{ pool: PoolMember[]; settings: Settings } | null> {
  try {
    const repository = createFirestoreRepository(uid);
    const [pool, settings] = await Promise.all([repository.getTeamPool(), repository.getSettings()]);
    return { pool, settings };
  } catch {
    return null;
  }
}

/** Remove each project that was sent and has not changed since. True when none is left. */
function removeSentProjects(sent: readonly Project[]): boolean {
  const stored = readRaw(STORAGE_KEYS.projects);
  if (stored.state === 'absent') return true;
  if (stored.state === 'unparseable' || !Array.isArray(stored.value)) return false;
  const left = stored.value.filter((entry) => !sent.some((project) => sameContent(project, entry)));
  if (left.length === 0) localStorage.removeItem(STORAGE_KEYS.projects);
  else if (left.length < stored.value.length) {
    localStorage.setItem(STORAGE_KEYS.projects, JSON.stringify(left));
  }
  return left.length === 0;
}

function accountHasThisPool(accountPool: PoolMember[]): boolean {
  const stored = readRaw(STORAGE_KEYS.teamPool);
  if (stored.state !== 'value' || !Array.isArray(stored.value)) return false;
  return stored.value.every((entry) =>
    isValidPoolMemberEntry(entry) && accountPool.some((member) => sameContent(member, entry)));
}

function accountHasTheseSettings(accountSettings: Settings): boolean {
  const stored = readRaw(STORAGE_KEYS.settings);
  return stored.state === 'value' && isValidSettings(stored.value)
    && sameSettingsContent(stored.value, accountSettings);
}

/**
 * "Clear Local Data": remove only what the account now has (v0.49.3).
 *
 * `Repository.clear()`, which this replaces, removed everything: an entry that
 * could not be read and so was never uploaded, a project another tab had added
 * since, and the rates and people the account does not take from an upload.
 *
 * ⚠️ WHILE ANY PROJECT IS LEFT, NOTHING ELSE IS REMOVED. A project kept here is
 * priced with this browser's people and rates; without them it costs $0.
 *
 * ⚠️ The account is read FIRST. Everything after it is synchronous, so another
 * tab cannot write between the check and the removal.
 *
 * ⚠️ That includes saving this tab's own last edit. Saved later, it would put its
 * project back without the people and rates just removed. Not waited for: a
 * save to this browser is done when the call returns, and one to the account (the
 * second upload's page) has nothing to do with what is stored here.
 */
export async function clearUploaded(sent: readonly Project[], uid: string): Promise<void> {
  const account = await readAccount(uid);
  void flushAll();
  if (!removeSentProjects(sent)) return;
  localStorage.removeItem(STORAGE_KEYS.changeLog);
  localStorage.removeItem(STORAGE_KEYS.originRef);
  if (!account) return;
  if (accountHasThisPool(account.pool)) localStorage.removeItem(STORAGE_KEYS.teamPool);
  if (accountHasTheseSettings(account.settings)) localStorage.removeItem(STORAGE_KEYS.settings);
}
