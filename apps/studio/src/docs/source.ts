import { loader } from 'fumadocs-core/source';
import type { InferPageType } from 'fumadocs-core/source';
import { defineDocs } from 'fumadocs-mdx/macro';

import { closest } from './closest';
import { DOCS_MARKDOWN } from './markdown';
import { DOCS_BASE } from './paths';
import { treeItems } from './tree';

/**
 * The docs at /docs (docs/POLISH-2.md 5.1 to 5.3): the MDX pages under `apps/studio/content/docs`
 * with their `meta.json` order, compiled at build by fumadocs-mdx's Next plugin (next.config.ts,
 * source.config.ts; docs/REBUILD.md 4.3 item 12) and read through fumadocs-core's loader, with no
 * fumadocs-ui. The collection is asynchronous: every page's frontmatter and every `meta.json` are
 * in this module, and each page's body is a chunk of its own that `load()` imports. Only the
 * server reads this module: the docs pages render their bodies as server components
 * (app/(chrome)/docs/[[...slug]]/page.tsx), the layout hands the browser the page tree as plain
 * data (tree.ts), and a move between pages is Next's navigation to the next page's prerender.
 *
 * `includeProcessedMarkdown` writes each page's markdown twin at compile time with every
 * component in its markdown form (markdown.ts, C27); the twin route, Copy Page, the search index
 * and the agents' full text read it through `getText('processed')`.
 */
export const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    async: true,
    postprocess: { includeProcessedMarkdown: DOCS_MARKDOWN },
  },
});

export const source = loader({ source: docs.toFumadocsSource(), baseUrl: DOCS_BASE });

export type DocsPage = InferPageType<typeof source>;

/** Every page in the sidebar's order (the page tree flattened), each once. */
export function pagesInOrder(): DocsPage[] {
  const out: DocsPage[] = [];
  const seen = new Set<string>();
  for (const item of treeItems(source.getPageTree())) {
    const page = source.getPageByUrl(item.url);
    if (page && !seen.has(page.url)) {
      seen.add(page.url);
      out.push(page);
    }
  }
  /* a page no meta.json lists still has an address: it follows the listed ones */
  for (const page of source.getPages())
    if (!seen.has(page.url)) {
      seen.add(page.url);
      out.push(page);
    }
  return out;
}

/** The page before and after one in the sidebar's order. */
export function neighbours(url: string): { previous?: DocsPage; next?: DocsPage } {
  const order = pagesInOrder();
  const at = order.findIndex((page) => page.url === url);
  if (at === -1) return {};
  const previous = order[at - 1];
  const next = order[at + 1];
  return {
    ...(previous === undefined ? {} : { previous }),
    ...(next === undefined ? {} : { next }),
  };
}

/**
 * The three pages whose address or title is closest to a path that names no page, for the docs
 * miss (5.2; closest.ts ranks them, the browser's miss over the page tree the same way).
 */
export function closestPages(path: string, count = 3): DocsPage[] {
  return closest(
    path,
    pagesInOrder(),
    (page) => ({ slugs: page.slugs, title: page.data.title }),
    count,
  );
}
