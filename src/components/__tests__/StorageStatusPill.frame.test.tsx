// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The account chip on the frame's `.sf-chip` (FRAME26, v0.45.0). REWRITTEN from `StorageStatusPill.contrast.test.tsx`,
 * which pinned stage 0's classes (`text-gray-500 dark:text-gray-400` on "Local only", `text-[#0070f3]
 * dark:text-[#51a2ff]` on "Sign in", v0.44.14) — exactly what the frame's tokens replace. This pins:
 *   - the states on `.sf-chip > .sf-chip-state + .sf-chip-act`, from the SESSION (v0.50.0, ACCOUNT-CONTRACT §4: three,
 *     restoring / signed out / signed in, named by the module; with no storage mode, SPEC §1, a signed-in chip is the
 *     account's whatever the retired `msb:storageMode` says);
 *   - no colour set inline or by a utility on the chip or its segments, except the avatar's fill and the signed-in
 *     name (the stylesheet is unlayered and would win anyway);
 *   - the stylesheet's mapping (state → muted, act → link, hover → --sf-hover) and the contrast of each pair, at rest
 *     and on the hover ground, in both themes, with more contrast too: text 4.5, icons 3 (WCAG 1.4.3 / 1.4.11).
 * Values are truncated to 2 dp; the contract rounds the same pairs (4.84 / 6.82, 5.25 / 6.73, 4.63 / 5.64, 5.02 /
 * 5.56). jsdom applies no CSS, so the tokens are read from the vendored stylesheet.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { contrast, rule, token, trunc, type Theme } from '@/styles/__tests__/frameTokens.testkit';

let mockUser: { displayName: string; email: string } | null = null;
let restoring = false;
vi.mock('@/features/account/lib/sessionRuntime', () => ({
  useSession: () => (restoring
    ? { status: 'restoring', user: null }
    : { status: mockUser ? 'signedIn' : 'signedOut', user: mockUser && { uid: 'ada', ...mockUser } }),
}));

import { StorageStatusPill } from '../StorageStatusPill';

const THEMES: Theme[] = ['light', 'dark'];

function chip() {
  return screen.getByRole('button');
}
const seg = (b: HTMLElement, cls: string) => {
  const el = b.querySelector<HTMLElement>(`:scope > .${cls}`);
  if (!el) throw new Error(`no .${cls}`);
  return el;
};

beforeEach(() => {
  mockUser = null;
  restoring = false;
  localStorage.clear();
});

describe('StorageStatusPill: the states on .sf-chip', () => {
  it('restoring: the box, muted "Account", no icon and no action segment; named, aria-disabled, and a click does nothing', () => {
    restoring = true;
    const onOpen = vi.fn();
    render(<StorageStatusPill onOpen={onOpen} />);
    const b = chip();
    expect(b.className).toBe('sf-chip');
    expect(b.getAttribute('aria-label')).toBe('Account, checking sign-in');
    expect(b.getAttribute('aria-disabled')).toBe('true');
    expect(b.hasAttribute('aria-haspopup')).toBe(false);
    expect(b.getAttribute('data-sf-account')).toBe('1');
    expect(seg(b, 'sf-chip-state').textContent).toBe('Account');
    expect(b.querySelector('svg'), 'no icon').toBeNull();
    expect(b.querySelector('.sf-chip-act'), 'no action segment').toBeNull();
    fireEvent.click(b);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('signed out: "Local only" + "Sign in", named "Sign in", opening a dialog', () => {
    const onOpen = vi.fn();
    render(<StorageStatusPill onOpen={onOpen} />);
    const b = chip();
    expect(b.className).toBe('sf-chip');
    expect(b.getAttribute('data-sf')).toBe('chip');
    expect(b.getAttribute('data-sf-account')).toBe('1');
    expect(b.getAttribute('aria-haspopup')).toBe('dialog');
    expect(b.getAttribute('aria-label')).toBe('Sign in');
    fireEvent.click(b);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(seg(b, 'sf-chip-state').textContent).toBe('Local only');
    expect(seg(b, 'sf-chip-act').textContent).toBe('Sign in');
  });

  it('signed in with a legacy stored mode of local: still the account\'s chip (v0.50.0, no storage mode; W5)', () => {
    // v0.49.3 drew a "local mode" chip here, with the lock. The key is now read by the boot alone.
    mockUser = { displayName: 'Ada Lovelace', email: 'ada@example.com' };
    localStorage.setItem('msb:storageMode', 'local');
    render(<StorageStatusPill onOpen={() => {}} />);
    const b = chip();
    expect(b.getAttribute('aria-label')).toBe('Signed in as Ada. Open account.');
    expect(seg(b, 'sf-chip-state').textContent).toBe('AAda');
    const avatar = seg(b, 'sf-chip-state').firstElementChild as HTMLElement;
    expect(avatar.className.split(/\s+/)).toEqual(expect.arrayContaining(['h-[22px]', 'w-[22px]']));
    expect(seg(b, 'sf-chip-act').querySelector('svg rect'), 'no lock').toBeNull();
    expect(seg(b, 'sf-chip-act').querySelector('svg path')!.getAttribute('fill')).toBe('currentColor');
  });

  it('signed in: the cloud in the act segment, named by the module', () => {
    mockUser = { displayName: 'Ada Lovelace', email: 'ada@example.com' };
    render(<StorageStatusPill onOpen={() => {}} />);
    const b = chip();
    expect(b.getAttribute('aria-label')).toBe('Signed in as Ada. Open account.');
    const icon = seg(b, 'sf-chip-act').querySelector('svg path')!;
    expect(icon.getAttribute('fill')).toBe('currentColor');
  });
});

describe('StorageStatusPill: colours come from the frame, not from this file', () => {
  it('no inline style or colour utility on the chip, its segments or "Local only"; the avatar alone has an inline fill', () => {
    for (const user of [null, { displayName: 'Ada Lovelace', email: 'a@x.com' }]) {
      mockUser = user;
      const { unmount } = render(<StorageStatusPill onOpen={() => {}} />);
      const b = chip();
      const styled = [...b.querySelectorAll<HTMLElement>('[style]')];
      expect(b.getAttribute('style')).toBeNull();
      expect(styled.map((e) => e.getAttribute('style'))).toEqual(user ? ['background-color: rgb(0, 112, 243);'] : []);
      for (const el of [b, seg(b, 'sf-chip-state'), seg(b, 'sf-chip-act')]) {
        expect(el.className.split(/\s+/).filter((c) => /(?:^|:)(?:text|bg|border)-/.test(c)), el.className).toEqual([]);
      }
      if (!user) expect(seg(b, 'sf-chip-state').lastElementChild!.getAttribute('class')).toBeNull();
      unmount();
    }
  });

  it('the signed-out lock draws in currentColor, inheriting the state segment', () => {
    render(<StorageStatusPill onOpen={() => {}} />);
    const svg = seg(chip(), 'sf-chip-state').querySelector('svg')!;
    expect(svg.getAttribute('class')).toBeNull();
    expect([...svg.querySelectorAll('[stroke]')].map((e) => e.getAttribute('stroke'))).toEqual(['currentColor', 'currentColor']);
  });

  it('the stylesheet maps state → muted, act → link, hover → --sf-hover', () => {
    expect(rule('.sf-chip-state')).toMatch(/color:\s*var\(--sf-text-muted\)/);
    expect(rule('.sf-chip-act')).toMatch(/color:\s*var\(--sf-link\)/);
    expect(rule('.sf-chip:hover')).toMatch(/background:\s*var\(--sf-hover\)/);
  });
});

describe('StorageStatusPill: contrast of the frame tokens it wears', () => {
  const EXPECTED = {
    light: { muted: ['4.83', '4.62'], link: ['5.24', '5.01'] },
    dark: { muted: ['6.82', '5.63'], link: ['6.72', '5.56'] },
  } as const;

  for (const theme of THEMES) {
    it(`${theme}: "Local only" and "Sign in" at rest and on hover`, () => {
      const page = token(theme, '--sf-page');
      const hover = token(theme, '--sf-hover');
      const muted = token(theme, '--sf-text-muted');
      const link = token(theme, '--sf-link');
      expect([trunc(contrast(muted, page)), trunc(contrast(muted, hover))]).toEqual(EXPECTED[theme].muted);
      expect([trunc(contrast(link, page)), trunc(contrast(link, hover))]).toEqual(EXPECTED[theme].link);
    });

    it(`${theme}, more contrast: every chip text ≥ 4.5 at rest and on hover (so every icon ≥ 3)`, () => {
      for (const fg of ['--sf-text-muted', '--sf-link']) {
        for (const bg of ['--sf-page', '--sf-hover']) {
          expect(contrast(token(theme, fg, true), token(theme, bg, true)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  // v0.50.0 (W5): the signed-in-local lock's contrast case is retired with the chip it measured (no storage mode,
  // SPEC §1); DELETED-TESTS.md, W5.
});
