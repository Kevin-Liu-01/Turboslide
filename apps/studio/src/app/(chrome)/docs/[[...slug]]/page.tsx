import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DocsArticle, pageData } from '../../../../components/docs/DocsArticle';
import { docsMetadata } from '../../../../docs/paths';
import { source } from '../../../../docs/source';

/**
 * A docs page, /docs and /docs/<path> (docs/POLISH-2.md 5.2; docs/REBUILD.md 4.3 item 12): every
 * page of the collection is a param of `generateStaticParams`, so every page prerenders at build
 * with its body drawn on the server, and a move between pages is Next's navigation to that
 * page's prerender. A path that names no page renders on request and calls `notFound()` before
 * anything streams, so it answers 404 and draws the docs miss (../not-found.tsx, DocsMiss.tsx)
 * inside the docs layout. The params are read outside any `<Suspense>`: a boundary around them
 * would let an unknown path stream the shell with 200 first (Next's
 * incremental-static-regeneration-cache-components.md).
 */

type Params = Promise<{ slug?: string[] }>;

/** The page a docs address names, or undefined. */
async function pageOf(params: Params) {
  return source.getPage((await params).slug ?? []);
}

/** Every page's slugs; `[]` is /docs itself (an optional catch all, Next's dynamic-routes.md). */
export function generateStaticParams(): { slug: string[] }[] {
  return source.getPages().map((page) => ({ slug: page.slugs }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = await pageOf(params);
  return docsMetadata(page === undefined ? undefined : pageData(page));
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default async function DocsPageRoute({ params }: { params: Params }) {
  const page = await pageOf(params);
  if (page === undefined) notFound();
  return <DocsArticle page={page} />;
}
