// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * The route (`dp`) and `path` the Next wrapper sends (v0.48.0). `beforeSend` cleans only the address; the wrapper
 * computes the route from `usePathname()` and `useParams()` and replaces only dynamic-param values, so on a 404 such
 * as `/projects/<id>/history` (no params) it would send the path raw, ID included. `SiteAnalytics` passes its own
 * redacted `route` and `path`. This mounts it and reads the page view it queues on `window.vaq`, which is what the
 * Vercel script reads when it loads.
 */
import { render, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PROJECT_ID = '3f2b9c4e-8d1a-4b7e-9f60-2c5d8a1e7b34';

const { nav, navigationMock } = vi.hoisted(() => {
  const nav = { pathname: '/', params: {} as Record<string, string>, search: '' };
  // Both specifiers get it: our component imports `next/navigation`, the SDK imports `next/navigation.js`.
  const navigationMock = () => ({
    usePathname: () => nav.pathname,
    useParams: () => nav.params,
    useSearchParams: () => new URLSearchParams(nav.search),
    useRouter: () => ({ push: () => {}, replace: () => {} }),
  });
  return { nav, navigationMock };
});
vi.mock('next/navigation', navigationMock);
vi.mock('next/navigation.js', navigationMock);

import SiteAnalytics from '../SiteAnalytics';

type VaWindow = Window & { va?: unknown; vaq?: unknown[][] };

function pageviews(): { route?: string; path?: string }[] {
  const queue = (window as VaWindow).vaq ?? [];
  return queue.filter((entry) => entry[0] === 'pageview').map((entry) => entry[1] as { route?: string; path?: string });
}

beforeEach(() => {
  delete (window as VaWindow).va;
  delete (window as VaWindow).vaq;
  document.head.querySelectorAll('script').forEach((s) => s.remove());
});

afterEach(() => {
  cleanup();
});

describe('SiteAnalytics: the route and path it queues are redacted', () => {
  it('a 404 under a project (/projects/<id>/history, no params) queues /projects/[id]/[id]', () => {
    nav.pathname = `/projects/${PROJECT_ID}/history`;
    nav.params = {};
    nav.search = 'invite=abc123';
    render(<SiteAnalytics />);
    const views = pageviews();
    expect(views).toHaveLength(1); // must-find: a page view was queued
    expect(views[0]).toEqual({ route: '/projects/[id]/[id]', path: '/projects/[id]/[id]' });
    expect(JSON.stringify((window as VaWindow).vaq)).not.toContain(PROJECT_ID);
  });

  it('a project page (/projects/<id>) queues /projects/[id]', () => {
    nav.pathname = `/projects/${PROJECT_ID}`;
    nav.params = { id: PROJECT_ID };
    nav.search = '';
    render(<SiteAnalytics />);
    expect(pageviews()).toEqual([{ route: '/projects/[id]', path: '/projects/[id]' }]);
  });

  it('a static page queues its own path', () => {
    nav.pathname = '/team';
    nav.params = {};
    nav.search = '';
    render(<SiteAnalytics />);
    expect(pageviews()).toEqual([{ route: '/team', path: '/team' }]);
  });
});
