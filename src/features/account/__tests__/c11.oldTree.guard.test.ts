// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * C11's old tab runs v0.49.3's OWN code (SPEC §16 [E4]; RULING-C11-ROUTE: William's "Narrow" route). `testdata/v0.49.3/`
 * holds, byte for byte, v0.49.3's `AuthProvider` import closure (14 files) and `lib/storage/fingerprint.ts` with its
 * closure (2 more: itself and `types/storage.ts`), each the blob at the `v0.49.3` tag (`218482c`).
 *
 * This guard proves it in CI with no git history: each file's git blob id (sha1 of `blob <length>\0` + bytes) must equal
 * the id `MANIFEST.json` records from `git ls-tree 218482c`, the count is 16, and the folder holds nothing else.
 * ⚠️ Never edit a file under `testdata/v0.49.3/`: it would then no longer be v0.49.3's code. Its `@/` imports resolve
 * inside the tree through `vitest.config.ts`'s importer-aware alias; `tsconfig.json` and `eslint.config.mjs` exclude it.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(process.cwd(), 'testdata', 'v0.49.3');
const manifest = JSON.parse(readFileSync(join(ROOT, 'MANIFEST.json'), 'utf8')) as {
  tag: string; commit: string; files: { path: string; blob: string }[];
};

/** Git's blob id for these bytes. */
function blobId(bytes: Buffer): string {
  return createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest('hex');
}

function walk(dir: string, out: string[]): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(relative(ROOT, p).split(sep).join('/'));
  }
  return out;
}

describe('C11: the old tree is v0.49.3, byte for byte', () => {
  it('the manifest names the tag and 16 files', () => {
    expect(manifest.tag).toBe('v0.49.3');
    expect(manifest.commit).toBe('218482cf60cbdb3272e6876ff6dcb63ed70b7320');
    expect(manifest.files).toHaveLength(16);
  });

  it('every file is the tag’s blob', () => {
    const wrong = manifest.files.filter((f) => blobId(readFileSync(join(ROOT, f.path))) !== f.blob).map((f) => f.path);
    expect(wrong).toEqual([]);
  });

  it('the folder holds the manifest and those files, nothing else', () => {
    expect(walk(ROOT, []).sort()).toEqual(['MANIFEST.json', ...manifest.files.map((f) => f.path)].sort());
  });

  it('control: one byte changed gives another id', () => {
    const first = manifest.files[0];
    const bytes = Buffer.from(readFileSync(join(ROOT, first.path)));
    expect(blobId(bytes)).toBe(first.blob);
    bytes[bytes.length - 1] ^= 1;
    expect(blobId(bytes)).not.toBe(first.blob);
  });
});
