// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { ACCOUNT_VERSION } from '@/lib/spert-account';

/**
 * T10: the SPERT® Suite account module (ACCOUNT-CONTRACT §13), vendored byte for byte from
 * spert-suite-docs/suite/frame/spert-account.ts. Every adopting app pins the same md5. Never edit the vendored copy:
 * re-vendor with `cp`, check `md5 -q`, and move PINNED in the same commit.
 */
const PINNED = '92b4b85e8e0f9dc1933775d96ffab478';
const VENDORED = join(process.cwd(), 'src', 'lib', 'spert-account.ts');

describe('the vendored account module', () => {
  it('is byte-identical to the canonical copy whose md5 is pinned here', () => {
    // md5 is the campaign's identifier for the file (a byte-identity check, not a security use).
    const md5 = createHash('md5').update(readFileSync(VENDORED)).digest('hex');
    expect(md5).toBe(PINNED);
  });

  it('declares the version the pin was taken at', () => {
    expect(ACCOUNT_VERSION).toBe('2');
  });
});
