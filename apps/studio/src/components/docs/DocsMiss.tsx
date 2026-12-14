'use client';

import { closest, slugsOfUrl } from '../../docs/closest';
import { text, treeItems } from '../../docs/tree';
import { usePath } from '../../page-parts/navigation';
import { navName } from './DocsSidebar';
import { docsPath, useDocsTree } from './DocsShell';
import { PathLink } from './PathLink';

/**
 * A miss under /docs (docs/POLISH-2.md 5.2): the docs layout with a heading, one sentence and the
 * three pages whose address or title is closest to the one asked for, as index rows. The page
 * answers 404 (app/(chrome)/docs/[[...slug]]/page.tsx calls `notFound()`) and this draws in the
 * docs segment's not-found boundary, which takes no props, so the address comes from
 * `usePathname` and the pages from the tree the shell holds, ranked as source.ts
 * `closestPages` ranks them (closest.ts).
 */
export function DocsMiss() {
  const path = docsPath(usePath());
  const pages = closest(path, treeItems(useDocsTree()), (item) => ({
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
          <ul className="ts-docs-index">
            {pages.map((page) => (
              <li key={page.url}>
                <PathLink to={page.url} className="ts-docs-index-row" data-control="docs.miss.page">
                  <span className="ts-docs-index-title">{navName(page.url, text(page.name))}</span>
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
