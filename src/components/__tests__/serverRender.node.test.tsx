// @vitest-environment node
// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The provider tree renders on a server that has no `window` (v0.50.0, S1).
 *
 * Next.js renders client components on the server too (and prerenders `/` at `next build`). At 6e7c1de the session
 * store's server snapshot built the store from `window.localStorage`, so the build stopped prerendering `/` with
 * `ReferenceError: window is not defined`. No jsdom test could see it: jsdom has a `window` during `renderToString`.
 * This file runs in vitest's NODE environment, where there is none, and renders the tree exactly as `layout.tsx`
 * assembles it, every provider real.
 *
 * What the server must render (the server snapshot is a constant, `SERVER_SESSION_STATE`): the frame, and a body that
 * is neither a page nor signed-out content. A person restoring a session must not see signed-out content flash.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToString } from 'react-dom/server';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
}));
vi.mock('next/link', () => ({
  default: ({ children, ...rest }: { children: React.ReactNode }) => <a {...rest}>{children}</a>,
}));

import { AuthProvider } from '@/components/AuthProvider';
import { MigrationProvider } from '@/components/MigrationGuard';
import { RepositoryProvider } from '@/components/RepositoryProvider';
import { ToastProvider } from '@/components/Toast';
import { AppShell } from '@/components/AppShell';
import { resetSessionRuntimeForTests, SERVER_SESSION_STATE } from '@/features/account/lib/sessionRuntime';

/** `layout.tsx`'s tree, below `<body>` (the layout itself imports `next/font`, which vitest cannot load). */
function Tree({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <MigrationProvider>
        <RepositoryProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </RepositoryProvider>
      </MigrationProvider>
    </AuthProvider>
  );
}

beforeEach(() => {
  resetSessionRuntimeForTests();
});

describe('the provider tree on a server (no window)', () => {
  it('control: this file really runs without a window, localStorage or sessionStorage', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof localStorage).toBe('undefined');
    expect(typeof sessionStorage).toBe('undefined');
  });

  it('renders without throwing, with the frame and an empty main (no page, no signed-out content)', () => {
    const html = renderToString(<Tree><p>the page</p></Tree>);
    for (const hook of ['skip', 'brand', 'chip', 'nav', 'notices', 'main', 'footer']) {
      expect(html, hook).toContain(`data-sf="${hook}"`);
    }
    expect(html).toMatch(/<main[^>]*><\/main>/);
    expect(html).not.toContain('the page');
  });

  it('renders the same HTML twice: the server snapshot is a constant, not a store built on the server', () => {
    const a = renderToString(<Tree><p>x</p></Tree>);
    const b = renderToString(<Tree><p>x</p></Tree>);
    expect(a).toBe(b);
  });

  it('the server state is restoring with nobody: the neutral first state, never signed out', () => {
    expect(SERVER_SESSION_STATE.status).toBe('restoring');
    expect(SERVER_SESSION_STATE.user).toBeNull();
    expect(SERVER_SESSION_STATE.ending).toBeNull();
    expect(SERVER_SESSION_STATE.restoreTimedOut).toBe(false);
  });
});
