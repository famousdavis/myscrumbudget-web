// Copyright (C) 2026 William W. Davis, MSPM, PMP. All rights reserved.
// Licensed under the GNU General Public License v3.0.
// See LICENSE file in the project root for full license text.

/**
 * Vercel Web Analytics redaction (v0.48.0). Privacy Policy 1.5 §2.8 promises that page addresses reach Vercel
 * "with any query string or project identifier removed". If one of these cases lets an ID or a query through,
 * that sentence is false.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ID_PLACEHOLDER, redactEvent, redactPath, redactUrl } from '../SiteAnalytics';

const ORIGIN = 'https://myscrumbudget.spertsuite.com';
const PROJECT_ID = '3f2b9c4e-8d1a-4b7e-9f60-2c5d8a1e7b34'; // generateId(): crypto.randomUUID()
const NOISE = '?invite=abc123&ref=x#main-content';

describe('analytics redaction: every route that carries an identifier', () => {
  it.each([
    [`/projects/${PROJECT_ID}${NOISE}`, '/projects/[id]'],
    [`/projects/${PROJECT_ID}/edit${NOISE}`, '/projects/[id]/edit'],
  ])('%s -> %s', (path, expected) => {
    expect(redactUrl(`${ORIGIN}${path}`)).toBe(`${ORIGIN}${expected}`);
  });

  it('an invitation link (/?invite=<token>) loses its token', () => {
    expect(redactUrl(`${ORIGIN}/?invite=Zk3qPw9xVb2LmT7r#top`)).toBe(`${ORIGIN}/`);
  });

  it('the rates deep link (/settings?section=rates) loses its query', () => {
    expect(redactUrl(`${ORIGIN}/settings?section=rates`)).toBe(`${ORIGIN}/settings`);
  });
});

describe('analytics redaction: addresses with nothing to remove', () => {
  it.each(['/', '/about', '/changelog', '/settings', '/team', '/projects/new'])('%s is unchanged', (path) => {
    expect(redactUrl(`${ORIGIN}${path}`)).toBe(`${ORIGIN}${path}`);
  });

  it('a static route keeps its path but loses query and fragment', () => {
    expect(redactUrl(`${ORIGIN}/team${NOISE}`)).toBe(`${ORIGIN}/team`);
  });
});

describe('analytics redaction: an unknown path fails safe', () => {
  it.each([
    [`/projects/${PROJECT_ID}/history`, '/projects/[id]/[id]'],
    [`/projects/${PROJECT_ID}/edit/${PROJECT_ID}`, '/projects/[id]/edit/[id]'],
    ['/projects/new/abc123', '/projects/new/[id]'],
    ['/reports/abc123', '/[id]/[id]'],
    ['/about/abc123', '/about/[id]'],
    ['/About', '/[id]'], // routes are case-sensitive; an unknown spelling is not kept
    ['/%61bout', '/[id]'],
    ['/constructor', '/[id]'],
    ['/__proto__/abc123', '/[id]/[id]'],
  ])('%s -> %s', (path, expected) => {
    expect(redactPath(path)).toBe(expected);
  });

  it('an address it cannot parse is sent as the placeholder alone', () => {
    expect(redactUrl(`projects/${PROJECT_ID}?invite=abc123`)).toBe(ID_PLACEHOLDER);
  });

  it('user info in the address is removed', () => {
    expect(redactUrl(`https://user:pw@myscrumbudget.spertsuite.com/projects/${PROJECT_ID}`)).toBe(
      `${ORIGIN}/projects/[id]`,
    );
  });
});

describe('analytics redaction: the beforeSend hook', () => {
  it('redacts a page view and keeps it (never null)', () => {
    const out = redactEvent({ type: 'pageview', url: `${ORIGIN}/projects/${PROJECT_ID}${NOISE}` });
    expect(out).toEqual({ type: 'pageview', url: `${ORIGIN}/projects/[id]` });
  });

  it('redacts a custom event the same way', () => {
    const out = redactEvent({ type: 'event', url: `${ORIGIN}/projects/${PROJECT_ID}/edit${NOISE}` });
    expect(out).toEqual({ type: 'event', url: `${ORIGIN}/projects/[id]/edit` });
  });
});

// ── Source checks ────────────────────────────────────────────────────────────

const SRC = join(process.cwd(), 'src');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const SOURCE_FILES = walk(SRC).filter((f) => /\.(tsx?|jsx?|mjs|cjs)$/.test(f));

describe('analytics redaction: the route table matches src/app', () => {
  const pages = SOURCE_FILES.filter((f) => f.startsWith(join(SRC, 'app') + sep) && f.endsWith(`${sep}page.tsx`));

  it('finds the pages (must-find control)', () => {
    expect(pages.length).toBeGreaterThanOrEqual(8);
  });

  it.each(pages.map((f) => relative(SRC, f)))('%s: static segments kept, dynamic segments replaced', (page) => {
    const segments = page.split(sep).slice(1, -1); // drop "app" and "page.tsx"
    const routed = segments.filter((s) => !/^\(.*\)$/.test(s)); // route groups are not in the address
    const sample = '/' + routed.map((s) => (/^\[.*\]$/.test(s) ? PROJECT_ID : s)).join('/');
    const expected = '/' + routed.map((s) => (/^\[.*\]$/.test(s) ? ID_PLACEHOLDER : s)).join('/');
    // A failure here means a page was added without adding its static segments to ROUTES in SiteAnalytics.tsx.
    expect(redactPath(sample)).toBe(expected);
  });
});

describe('analytics redaction: one way in', () => {
  it('the root layout mounts the redacting wrapper, never a bare <Analytics />', () => {
    const layout = readFileSync(join(SRC, 'app', 'layout.tsx'), 'utf8');
    expect(layout).toContain("import SiteAnalytics from '@/components/SiteAnalytics';");
    expect(layout).toContain('<SiteAnalytics />');
    expect(layout).not.toMatch(/<Analytics\b/);
    expect(layout).not.toContain('@vercel/analytics');
  });

  it('@vercel/analytics is imported by SiteAnalytics.tsx and nothing else', () => {
    const importers = SOURCE_FILES.filter((f) =>
      /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]@vercel\/analytics/.test(readFileSync(f, 'utf8')),
    ).map((f) => relative(SRC, f));
    expect(importers).toEqual([join('components', 'SiteAnalytics.tsx')]);
  });
});
