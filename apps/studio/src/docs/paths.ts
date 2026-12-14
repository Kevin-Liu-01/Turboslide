import type { Metadata } from 'next';

import { SITE } from '@turboslide/theme/brand/site';

import { SITE_OPEN_GRAPH } from '../page-parts/site-metadata';

/**
 * The docs' addresses and their heads (docs/POLISH-2.md 5.2), with no import of the content: the
 * twin route and the page's metadata read this module and a page's plain data, never source.ts
 * and its collection.
 */

/** The base path of every docs page. */
export const DOCS_BASE = '/docs';

/** The address of a page's markdown twin: /docs/index.md for /docs, /docs/<path>.md otherwise. */
export function twinUrl(slugs: readonly string[]): string {
  return slugs.length === 0 ? `${DOCS_BASE}/index.md` : `${DOCS_BASE}/${slugs.join('/')}.md`;
}

/** The slugs a twin's splat names (`editor/slides.md`, `index.md`), or null for another path. */
export function slugsOfTwin(splat: string): string[] | null {
  if (!splat.endsWith('.md')) return null;
  const parts = splat
    .slice(0, -'.md'.length)
    .split('/')
    .filter((part) => part !== '');
  if (parts.length === 1 && parts[0] === 'index') return [];
  return parts;
}

/** One entry of a page's on this page column: the h2 or h3 anchor, its words and its depth. */
export type DocsTocEntry = { url: string; title: string; depth: number };

/** What a docs page's server part hands its parts and its metadata: plain data, no function. */
export type DocsPageData = {
  url: string;
  slugs: string[];
  title: string;
  description: string;
  twin: string;
  /** the file under content/docs, for Edit This Page */
  file: string;
  toc: DocsTocEntry[];
};

/** The documentation's name: the index page's own title, and the end of every other page's. */
const DOCS_NAME = 'Turboslide documentation';

/** The tab title of a path that names no docs page. */
export const DOCS_MISS_TITLE = `Not found | ${DOCS_NAME}`;

/**
 * A docs page's metadata: the title, the description, the canonical address, the page's card and
 * the markdown twin as an alternate. Next replaces `openGraph` as a whole object, so the site's
 * card (page-parts/site-metadata.ts) is spread first and keeps its name, locale and picture.
 */
export function docsMetadata(data: DocsPageData | undefined): Metadata {
  if (data === undefined) return { title: DOCS_MISS_TITLE };
  const url = `${SITE.origin()}${data.url}`;
  /* the index is titled with the documentation's name (DocsSidebar.tsx), so its tab says it once */
  const title = data.title === DOCS_NAME ? DOCS_NAME : `${data.title} | ${DOCS_NAME}`;
  return {
    title,
    description: data.description,
    alternates: { canonical: url, types: { 'text/markdown': data.twin } },
    openGraph: {
      ...SITE_OPEN_GRAPH,
      type: 'article',
      title,
      description: data.description,
      url,
    },
  };
}
