import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DocsArticle, pageData } from '../../../../components/docs/DocsArticle';
import { DocsMiss } from '../../../../components/docs/DocsMiss';
import { DOCS_MISS_URL } from '../../../../docs/page-urls';
import { DOCS_MISS_TITLE, docsMetadata } from '../../../../docs/paths';
import { source } from '../../../../docs/source';

/**
 * A docs page, /docs and /docs/<path> (docs/POLISH-2.md 5.2; docs/REBUILD.md 4.3 item 12): every
 * page of the collection is a param of `generateStaticParams`, so every page prerenders at build
 * with its body drawn on the server, and a move between pages is Next's navigation to that
 * page's prerender. The docs miss (DocsMiss.tsx) prerenders too, at DOCS_MISS_URL
 * (docs/page-urls.ts): under Cache Components a document request for an unknown path rendered on
 * request streamed a 200 shell before `notFound()` and kept the first request's nonce in the
 * cached HTML, so the proxy answers every docs address that names no page with that shell's body
 * and 404 (proxy.ts; Next's loading.md "Status codes" checks the slug in the proxy). A client
 * navigation to an unknown path still renders here and calls `notFound()`, which draws the same
 * miss inside the docs layout (../not-found.tsx). The params are read outside any `<Suspense>`.
 */

type Params = Promise<{ slug?: string[] }>;

/** The miss's slugs, `_miss`. */
const MISS_SLUGS = DOCS_MISS_URL.split('/').slice(2);

/** Whether the params name the miss's own prerender. */
async function isMiss(params: Params): Promise<boolean> {
  return ((await params).slug ?? []).join('/') === MISS_SLUGS.join('/');
}

/** The page a docs address names, or undefined. */
async function pageOf(params: Params) {
  return source.getPage((await params).slug ?? []);
}

/** Every page's slugs; `[]` is /docs itself (an optional catch all, Next's dynamic-routes.md). */
export function generateStaticParams(): { slug: string[] }[] {
  return [...source.getPages().map((page) => ({ slug: page.slugs })), { slug: MISS_SLUGS }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  /* the miss answers 404 through the proxy, and a 404 is not indexed (Next adds the noindex to a
     not-found answer, which this prerender is not) */
  if (await isMiss(params)) return { title: DOCS_MISS_TITLE, robots: { index: false } };
  const page = await pageOf(params);
  return docsMetadata(page === undefined ? undefined : pageData(page));
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default async function DocsPageRoute({ params }: { params: Params }) {
  if (await isMiss(params)) return <DocsMiss />;
  const page = await pageOf(params);
  if (page === undefined) notFound();
  return <DocsArticle page={page} />;
}
