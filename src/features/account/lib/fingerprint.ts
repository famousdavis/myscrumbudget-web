// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The move's content fingerprint (the SPEC's §7.2): canonical JSON (keys sorted, `undefined` absent) of `name`,
 * `startDate`, `endDate`, `activeReforecastId` and `reforecasts`, then `color` and `archived`, hashed synchronously.
 * Two copies with the same fingerprint are the same project as the person sees it; ids, owners and provenance are not
 * part of it.
 */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonicalJson(x))).join(',')}]`;
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}

/** cyrb53: a fast synchronous 53-bit string hash (not cryptographic; equality of content, not secrecy). */
function hash53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

interface FingerprintFields {
  name?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  activeReforecastId?: unknown;
  reforecasts?: unknown;
  color?: unknown;
  archived?: unknown;
}

export function projectFingerprint(p: object): string {
  const { name, startDate, endDate, activeReforecastId, reforecasts, color, archived } = p as FingerprintFields;
  return hash53(canonicalJson({ name, startDate, endDate, activeReforecastId, reforecasts, color, archived }));
}
