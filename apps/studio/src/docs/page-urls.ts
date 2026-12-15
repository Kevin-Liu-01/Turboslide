/**
 * Every docs page's address (/docs and /docs/<path>), for code that must not import the MDX
 * collection: the proxy answers a document request for any other /docs address as the docs miss.
 * Written from the MDX files under apps/studio/content/docs and held to them by page-urls.test.ts;
 * run `vitest run apps/studio/src/docs/page-urls.test.ts -u` after adding, moving or removing a
 * page. Generated: do not edit by hand.
 */
export const DOCS_PAGE_URLS: readonly string[] = [
  '/docs',
  '/docs/agents',
  '/docs/agents/browser',
  '/docs/agents/cli',
  '/docs/agents/grammar',
  '/docs/agents/http',
  '/docs/agents/mcp',
  '/docs/agents/skills',
  '/docs/editor',
  '/docs/editor/advanced-tools',
  '/docs/editor/objects',
  '/docs/editor/slides',
  '/docs/export',
  '/docs/presenting',
  '/docs/reference',
  '/docs/reference/account',
  '/docs/reference/admin',
  '/docs/reference/asset',
  '/docs/reference/block',
  '/docs/reference/comment',
  '/docs/reference/deck',
  '/docs/reference/export',
  '/docs/reference/lint',
  '/docs/reference/presence',
  '/docs/reference/render',
  '/docs/reference/share',
  '/docs/reference/slide',
  '/docs/reference/studio',
  '/docs/reference/sync',
  '/docs/reference/version',
  '/docs/reference/view',
  '/docs/self-hosting',
  '/docs/sharing',
  '/docs/shortcuts',
  '/docs/themes',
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
