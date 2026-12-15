'use client';

import { useSyncExternalStore } from 'react';

import { closest, slugsOfUrl } from '../../docs/closest';
import { text, treeItems } from '../../docs/tree';
import { usePath } from '../../page-parts/navigation';
import { navName } from './DocsSidebar';
import { docsPath, useDocsTree } from './DocsShell';
import { PathLink } from './PathLink';

const noSubscription = () => () => {};

/** The rows the miss holds, drawn empty in the prerender and filled once the address is known. */
const ROWS = 3;

/**
 * The address the miss ranks pages for, or null in the prerender and the render that hydrates it.
 * A document request is answered with one prerendered miss for every unknown address (proxy.ts,
 * DOCS_MISS_URL), so the server cannot know the address: drawing `usePathname()` there ranked the
 * pages for `/docs/_miss`, and the hydrating render disagreed with it. The server snapshot keeps
 * the first client render equal to the prerender, and the next commit ranks the address asked
 * for. A client navigation to a miss ranks it in its first render (NotFoundPage.tsx draws the
 * site's not-found field the same way).
 */
function useAskedPath(): string | null {
  const path = usePath();
  const client = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  return client ? docsPath(path) : null;
}

/**
 * A miss under /docs (docs/POLISH-2.md 5.2): the docs layout with a heading, one sentence and the
 * three pages whose address or title is closest to the one asked for, as index rows. A document
 * request answers 404 with the miss's prerender (proxy.ts); a client navigation draws it in the
 * docs segment's not-found boundary, which takes no props. The address comes from `usePathname`
 * after hydration and the pages from the tree the shell holds, ranked by closest.ts; the rows
 * keep their place, empty, until then.
 */
export function DocsMiss() {
  const path = useAskedPath();
  const tree = useDocsTree();
  const pages =
    path === null
      ? null
      : closest(path, treeItems(tree), (item) => ({
          slugs: slugsOfUrl(item.url),
          title: text(item.name),
        }));
  return (
    <div className="ts-docs-page" data-control="docs.miss">
      <article className="ts-docs-article">
        <header className="ts-docs-head">
          <h1 className="ts-docs-title t-title">Not found</h1>
          <p className="ts-docs-lead t-lead">
            No documentation page is at this address. These pages have the closest names.
          </p>
        </header>
        <div className="ts-docs-body-text">
          <ul className="ts-docs-index" aria-busy={pages === null}>
            {pages === null
              ? Array.from({ length: ROWS }, (_, row) => (
                  <li key={row}>
                    <span className="ts-docs-index-row" aria-hidden="true">
                      <span className="ts-docs-index-title">&nbsp;</span>
                      <span className="ts-docs-index-text">&nbsp;</span>
                    </span>
                  </li>
                ))
              : pages.map((page) => (
                  <li key={page.url}>
                    <PathLink
                      to={page.url}
                      className="ts-docs-index-row"
                      data-control="docs.miss.page"
                    >
                      <span className="ts-docs-index-title">
                        {navName(page.url, text(page.name))}
                      </span>
                      <span className="ts-docs-index-text">{text(page.description)}</span>
                    </PathLink>
                  </li>
                ))}
          </ul>
        </div>
      </article>
    </div>
  );
}
