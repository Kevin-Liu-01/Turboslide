import '../../../components/site/site.css';
import '../../../components/docs/docs.css';

import type { ReactNode } from 'react';

import { DocsShell } from '../../../components/docs/DocsShell';
import katagamiTextWoff2 from '../../../components/site/fonts/katagami-text-core.woff2';
import { source } from '../../../docs/source';
import { plainTree } from '../../../docs/tree';
import { preloadFont } from '../../../page-parts/font-preload';

/**
 * The docs layout, /docs and every page under it: the site's stylesheet and then the docs' own, so
 * the docs' rules follow the site's, Katagami Text's core file (the article) preloaded beside the
 * root layout's Katagami Round, and the shell (DocsShell.tsx) around the page. A page that sets
 * code preloads Katagami Mono itself (components/docs/mdx.tsx). The App Router keeps the layout mounted while the reader moves between pages;
 * only the page changes. The shell is a client component, so it takes the page tree as plain data
 * (src/docs/tree.ts) and never imports the collection.
 */
// a default export: the App Router requires one for a layout (AGENTS.md, framework exception)
export default function DocsLayout({ children }: { children: ReactNode }) {
  preloadFont(katagamiTextWoff2);
  return <DocsShell tree={plainTree(source.getPageTree())}>{children}</DocsShell>;
}
