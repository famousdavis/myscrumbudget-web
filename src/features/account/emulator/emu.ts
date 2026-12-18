// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

// Emulator helpers for the *.emu.test files. Synthetic data only.
import { initializeApp } from 'firebase/app';
import { initializeFirestore, memoryLocalCache, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import type { Project } from '@/types/domain';

export const EMU_PROJECT = 'demo-acct26-msb-build';
export const PORT = Number(process.env.MSB_EMU_PORT ?? 10160);

let n = 0;
/** A client signed in as `uid` (the emulator's mock token), with the app's own cache settings. */
export function client(uid: string): Firestore {
  const app = initializeApp({ projectId: EMU_PROJECT, apiKey: 'demo' }, `emu${++n}-${Date.now()}`);
  const db = initializeFirestore(app, { localCache: memoryLocalCache() });
  connectFirestoreEmulator(db, '127.0.0.1', PORT, { mockUserToken: { user_id: uid } });
  return db;
}

/** Admin write through the emulator's REST API (`Bearer owner` bypasses the rules): sets a project's members map. */
export async function adminSetMembers(projectId: string, members: Record<string, string>): Promise<number> {
  const url = `http://127.0.0.1:${PORT}/v1/projects/${EMU_PROJECT}/databases/(default)/documents/myscrumbudget_projects/${projectId}?updateMask.fieldPaths=members`;
  const fields: Record<string, { stringValue: string }> = {};
  for (const [k, v] of Object.entries(members)) fields[k] = { stringValue: v };
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { members: { mapValue: { fields } } } }),
  });
  return res.status;
}

export function fixture(id: string, name = 'Lantern Example'): Project {
  return {
    id, name, startDate: '2027-01-04', endDate: '2027-06-30', activeReforecastId: 'rf1',
    reforecasts: [{
      id: 'rf1', name: 'Baseline', createdAt: '2026-12-01T00:00:00.000Z', startDate: '2027-01-04', endDate: '2027-06-30',
      reforecastDate: '2026-12-01', allocations: [], assignments: [], productivityWindows: [], actualCost: 0, baselineBudget: 10000,
    }],
  } as Project;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
