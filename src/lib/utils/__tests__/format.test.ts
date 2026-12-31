// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

import { describe, it, expect } from 'vitest';
import { formatCurrency, formatNumber, formatPercentValue, sanitizeCurrency, formatDateSlash, formatDateLong, formatDateMedium, formatTimestampDate } from '../format';

describe('formatCurrency', () => {
  it('formats positive integers without cents by default', () => {
    expect(formatCurrency(1000)).toBe('$1,000');
    expect(formatCurrency(1234567)).toBe('$1,234,567');
  });

  it('formats zero', () => {
    expect(formatCurrency(0)).toBe('$0');
  });

  it('rounds to whole dollars by default', () => {
    expect(formatCurrency(1234.56)).toBe('$1,235');
    expect(formatCurrency(1234.4)).toBe('$1,234');
  });

  it('shows cents when showCents is true', () => {
    expect(formatCurrency(1234.56, true)).toBe('$1,234.56');
    expect(formatCurrency(1000, true)).toBe('$1,000.00');
  });

  it('formats negative values', () => {
    expect(formatCurrency(-500)).toBe('-$500');
  });

  it('formats large values with comma separators', () => {
    expect(formatCurrency(1000000)).toBe('$1,000,000');
  });
});

describe('formatNumber', () => {
  it('formats with zero decimals by default', () => {
    expect(formatNumber(1234.567)).toBe('1,235');
    expect(formatNumber(1000)).toBe('1,000');
  });

  it('formats with specified decimal places', () => {
    expect(formatNumber(1234.5, 2)).toBe('1,234.50');
    expect(formatNumber(1234.567, 1)).toBe('1,234.6');
  });

  it('formats zero', () => {
    expect(formatNumber(0)).toBe('0');
  });

  it('formats negative numbers', () => {
    expect(formatNumber(-1234)).toBe('-1,234');
  });
});

describe('formatPercentValue', () => {
  it('formats a positive percentage with 1 decimal by default', () => {
    expect(formatPercentValue(10.5)).toBe('10.5%');
  });

  it('formats zero', () => {
    expect(formatPercentValue(0)).toBe('0.0%');
  });

  it('formats negative percentages', () => {
    expect(formatPercentValue(-3.2)).toBe('-3.2%');
  });

  it('respects custom decimal places', () => {
    expect(formatPercentValue(10.567, 2)).toBe('10.57%');
    expect(formatPercentValue(10.567, 0)).toBe('11%');
  });

  it('does NOT multiply by 100 (unlike a ratio-to-percent formatter)', () => {
    // 50 → "50.0%", NOT "5000.0%"
    expect(formatPercentValue(50)).toBe('50.0%');
  });
});

/* ── Currency helpers ─────────────────────────────────────────────── */

describe('sanitizeCurrency', () => {
  it('returns the value unchanged for positive finite numbers', () => {
    expect(sanitizeCurrency(1234.56)).toBe(1234.56);
    expect(sanitizeCurrency(0.01)).toBe(0.01);
  });

  it('returns 0 for zero', () => {
    expect(sanitizeCurrency(0)).toBe(0);
  });

  it('returns 0 for NaN', () => {
    expect(sanitizeCurrency(NaN)).toBe(0);
  });

  it('returns 0 for Infinity and -Infinity', () => {
    expect(sanitizeCurrency(Infinity)).toBe(0);
    expect(sanitizeCurrency(-Infinity)).toBe(0);
  });

  it('clamps negative numbers to 0', () => {
    expect(sanitizeCurrency(-100)).toBe(0);
    expect(sanitizeCurrency(-0.01)).toBe(0);
  });
});

/* ── Date formatting ─────────────────────────────────────────────── */

describe('formatDateSlash', () => {
  it('formats YYYY-MM-DD as MM/DD/YYYY', () => {
    expect(formatDateSlash('2026-01-15')).toBe('01/15/2026');
    expect(formatDateSlash('2026-12-25')).toBe('12/25/2026');
  });
});

describe('formatDateLong', () => {
  it('formats as full long date (e.g. "January 15, 2026")', () => {
    expect(formatDateLong('2026-01-15')).toBe('January 15, 2026');
    expect(formatDateLong('2026-12-25')).toBe('December 25, 2026');
  });
});

describe('formatDateMedium', () => {
  it('formats as medium date (e.g. "Jan 15, 2026")', () => {
    expect(formatDateMedium('2026-01-15')).toBe('Jan 15, 2026');
    expect(formatDateMedium('2026-12-25')).toBe('Dec 25, 2026');
  });
});

describe('formatTimestampDate', () => {
  it.each([
    ['America/New_York', 'Jul 1, 2026'], ['UTC', 'Jul 2, 2026'], ['Pacific/Auckland', 'Jul 2, 2026'],
  ])("is the reader's own day: just after midnight UTC, read in %s", (zone, day) => {
    const before = process.env.TZ;
    process.env.TZ = zone;
    try {
      expect(formatTimestampDate('2026-07-02T03:00:00.000Z')).toBe(day);
    } finally {
      if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
    }
  });
});
