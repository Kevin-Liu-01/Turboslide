import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DOCS_PAGE_URLS, isDocsPage } from './page-urls';

// page-urls.ts is written from the MDX files under apps/studio/content/docs, the files
// fumadocs-mdx compiles into source.ts's pages (source.ts itself needs the Next build's MDX
// plugin, so a test reads the files the same way content.test.ts does). A page added, moved or
// removed without the list changing fails here; `vitest run -u` rewrites the list.

const DIR = fileURLToPath(new URL('../../content/docs', import.meta.url));

function mdxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...mdxFiles(full));
    else if (name.endsWith('.mdx')) out.push(full);
  }
  return out;
}

/** A page's address from its file: `.mdx` and a folder's `index` dropped (source.ts's loader). */
function urlOf(file: string): string {
  const parts = relative(DIR, file).slice(0, -'.mdx'.length).split(sep);
  if (parts[parts.length - 1] === 'index') parts.pop();
  return parts.length === 0 ? '/docs' : `/docs/${parts.join('/')}`;
}

function moduleText(urls: string[]): string {
  return `/**
 * Every docs page's address (/docs and /docs/<path>), for code that must not import the MDX
 * collection: the proxy answers a document request for any other /docs address as the docs miss.
 * Written from the MDX files under apps/studio/content/docs and held to them by page-urls.test.ts;
 * run \`vitest run apps/studio/src/docs/page-urls.test.ts -u\` after adding, moving or removing a
 * page. Generated: do not edit by hand.
 */
export const DOCS_PAGE_URLS: readonly string[] = [
${urls.map((url) => `  '${url}',`).join('\n')}
];

const PAGES = new Set(DOCS_PAGE_URLS);

/**
 * Whether a pathname names a docs page. One trailing slash is ignored, as Next redirects it;
 * a query or an anchor is the caller's to strip (a pathname carries neither).
 */
export function isDocsPage(pathname: string): boolean {
  const bare = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return PAGES.has(bare);
}
`;
}

describe('docs page addresses', () => {
  it('lists every page of content/docs, and nothing else', async () => {
    const urls = mdxFiles(DIR).map(urlOf).sort();
    await expect(moduleText(urls)).toMatchFileSnapshot('./page-urls.ts');
  });

  it('answers for a page, its trailing slash, and nothing else', () => {
    expect(isDocsPage('/docs')).toBe(true);
    expect(isDocsPage('/docs/')).toBe(true);
    expect(isDocsPage('/docs/editor/slides')).toBe(true);
    expect(isDocsPage('/docs/editor/slides/')).toBe(true);
    expect(isDocsPage('/docs/editr')).toBe(false);
    expect(isDocsPage('/docs/editor/slides/x')).toBe(false);
    expect(isDocsPage('/docs//')).toBe(false);
    expect(isDocsPage('/doc')).toBe(false);
  });
});
