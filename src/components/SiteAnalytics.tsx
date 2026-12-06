// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

'use client';

import { usePathname } from 'next/navigation';
import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';

/**
 * Vercel Web Analytics, with the page address cleaned first. Privacy Policy 1.5 §2.8 says page addresses reach
 * Vercel "with any query string or project identifier removed". Vercel sends the full address by default, so every
 * event passes through `redactEvent` before it leaves the browser:
 *
 * - the query string goes (`/?invite=<token>`, `/settings?section=rates`), and so does the fragment (this app does
 *   not route by hash);
 * - every path segment that is not a known static segment of a route becomes `[id]`.
 *
 * The address is not the only place a path goes. The Next wrapper also sends the route (`dp`) and a `path`, and
 * `beforeSend` never sees either: it computes them from `usePathname()` and `useParams()`, replacing only the values of
 * dynamic params. On a path no page matches (a 404 such as `/projects/<id>/history`) there are no params, so the route
 * would go out raw, ID included. So `SiteAnalytics` passes its own `route` and `path`, both redacted; the wrapper
 * spreads our props after its own, so ours win. (The script also builds the address from `path`, then `beforeSend`
 * cleans it again.)
 *
 * The route table below is an ALLOWLIST. A segment it does not know is replaced, and once a segment is unknown every
 * segment after it is replaced too, so a new route that nobody added here loses detail rather than leaking an ID.
 * `SiteAnalytics.test.ts` walks `src/app` and fails when a page's static segments are missing from the table.
 */

/** What every identifier segment becomes. */
export const ID_PLACEHOLDER = '[id]';

interface RouteNode {
  /** Segments kept as they are, each with what may follow it. */
  readonly fixed?: Readonly<Record<string, RouteNode>>;
  /** What may follow an identifier segment in this position (absent: nothing is expected here). */
  readonly id?: RouteNode;
}

/** The app's routes (every `page.tsx` under `src/app`): `/`, `/about`, `/changelog`, `/settings`, `/team`, `/projects/new`,
 *  `/projects/[id]`, `/projects/[id]/edit`. */
const ROUTES: RouteNode = {
  fixed: {
    about: {},
    changelog: {},
    settings: {},
    team: {},
    projects: {
      fixed: { new: {} },
      id: { fixed: { edit: {} } },
    },
  },
};

function knownChild(node: RouteNode | undefined, segment: string): RouteNode | undefined {
  const fixed = node?.fixed;
  // hasOwnProperty, so `/constructor` or `/__proto__` is never read off Object.prototype as a known route.
  return fixed && Object.prototype.hasOwnProperty.call(fixed, segment) ? fixed[segment] : undefined;
}

/** Replaces every identifier segment of a path with `[id]`. */
export function redactPath(pathname: string): string {
  let node: RouteNode | undefined = ROUTES;
  return pathname
    .split('/')
    .map((segment, index) => {
      if (index === 0 || segment === '') return segment; // the leading slash, a trailing slash
      const known = knownChild(node, segment);
      if (known) {
        node = known;
        return segment;
      }
      node = node?.id; // undefined when nothing was expected here: every later segment is replaced too
      return ID_PLACEHOLDER;
    })
    .join('/');
}

/** The address as Vercel may see it: origin and redacted path, no query string, no fragment. */
export function redactUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return ID_PLACEHOLDER; // not an address we can read: send nothing of it
  }
  parsed.search = '';
  parsed.hash = '';
  parsed.username = '';
  parsed.password = '';
  parsed.pathname = redactPath(parsed.pathname);
  return parsed.toString();
}

/** `beforeSend` for every event type. Never returns null, so the visit is still counted. */
export function redactEvent(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: redactUrl(event.url) };
}

export default function SiteAnalytics() {
  // usePathname() is typed string in the App Router; `?? '/'` keeps a null from ever reaching the SDK's own route.
  const redacted = redactPath(usePathname() ?? '/');
  // The Next wrapper's TYPES leave out `route` and `path`, but at runtime it spreads every prop after the ones it
  // computes (dist/next/index.mjs, 2.0.1), so these win. Passed by spread because the JSX attribute form does not
  // type-check. SiteAnalytics.mount.test.tsx runs the real SDK and fails if an upgrade stops honouring them.
  const props = { beforeSend: redactEvent, route: redacted, path: redacted };
  return <Analytics {...props} />;
}
