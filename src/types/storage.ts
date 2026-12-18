// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

export const STORAGE_KEYS = {
  settings: 'msb:settings',
  teamPool: 'msb:teamPool',
  projects: 'msb:projects',
  version: 'msb:version',
  theme: 'msb:theme',
  originRef: 'msb:originRef',
  changeLog: 'msb:changeLog',
  // v0.50.0: renamed from the retired `msb:exportAttribution` and `msb:ratesReviewed`, which only the boot phase reads
  // (features/account/lib/boot.ts). A v0.49.3 tab can still write the old keys; nothing here reads them.
  exportAttribution: 'msb:acct:attribution',
  ratesReviewed: 'msb:acct:ratesReviewed',
  suppressLocalStorageWarning: 'msb:suppressLocalStorageWarning',
} as const;
