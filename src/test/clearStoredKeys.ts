// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { STORAGE_KEYS } from '@/types/storage';

/**
 * Tests only: removes every `STORAGE_KEYS` key, exactly what the deleted `Repository.clear()` did for this browser's
 * repository (v0.50.0, W4: SPEC §10 deletes `clear()`; tests that used it as a reset call this instead).
 */
export function clearStoredKeys(): void {
  for (const key of Object.values(STORAGE_KEYS)) localStorage.removeItem(key);
}
