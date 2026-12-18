// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Where an import's preview places what it reads (`MergePreview.mode`, fed from the provider's `isCloud`).
 *
 * v0.50.0: there is no storage mode (SPEC §1). `msb:storageMode` is a retired key, read by the boot alone
 * (`features/account/lib/boot.ts`, through `LEGACY.mode`); its writer went at W4 and its live reader at W5.
 */
export type StorageMode = 'local' | 'cloud';
