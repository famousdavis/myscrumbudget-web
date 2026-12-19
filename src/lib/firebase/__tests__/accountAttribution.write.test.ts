// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/** Settings' signed-in Export Attribution writes the account's field BY MASK (ACCOUNT-CONTRACT §11.2, v0.50.0). */
import { describe, it, expect, vi } from 'vitest';

const h = vi.hoisted(() => ({ sets: [] as unknown[][], doc: { exists: () => true, data: () => ({}) as Record<string, unknown> } }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => `${col}/${id}`,
  getDoc: async () => h.doc,
  setDoc: async (...args: unknown[]) => { h.sets.push(args); },
  runTransaction: vi.fn(),
}));
vi.mock('../config', () => ({ db: {} }));

import { readAccountAttribution, writeAccountAttribution } from '../accountAttribution';

describe('the account\'s Export Attribution', () => {
  it('is written to the settings document by mask: the field alone', async () => {
    await writeAccountAttribution('ada', { name: 'Ada', id: 'A-1' });
    expect(h.sets).toEqual([[
      'myscrumbudget_settings/ada', { exportAttribution: { name: 'Ada', id: 'A-1' } }, { mergeFields: ['exportAttribution'] },
    ]]);
  });

  it('is read from that field, and an empty or malformed one reads as none', async () => {
    h.doc.data = () => ({ exportAttribution: { name: 'Ada', id: 'A-1' }, discountRateAnnual: 0.03 });
    expect(await readAccountAttribution('ada')).toEqual({ name: 'Ada', id: 'A-1' });
    h.doc.data = () => ({ exportAttribution: 'not an object' });
    expect(await readAccountAttribution('ada')).toBeNull();
  });
});
