import '../../../components/site/site.css';
import '../../../components/docs/docs.css';

import type { ReactNode } from 'react';

import { DocsShell } from '../../../components/docs/DocsShell';
import katagamiMonoWoff2 from '../../../components/site/fonts/katagami-mono-core.woff2';
import { source } from '../../../docs/source';
import { plainTree } from '../../../docs/tree';
import { preloadFont } from '../../../page-parts/font-preload';

/**
 * The docs layout, /docs and every page under it (docs/POLISH-2.md 5.2; docs/SITE.md section 6;
 * docs/REBUILD.md 4.3 item 12): the site's stylesheet and then the docs' own, so no other route
 * carries either and the docs' rules follow the site's, Katagami Mono's core file preloaded (the
 * code and the numerals of the first screen), and the shell (DocsShell.tsx: the site's bar, the
 * navigation, the footer) around the page. The App Router keeps the layout mounted while the
 * reader moves between pages; only the page changes. The shell is a client component, so it
 * takes the page tree as plain data (src/docs/tree.ts) and never imports the collection.
 */
// a default export: the App Router requires one for a layout (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function DocsLayout({ children }: { children: ReactNode }) {
  preloadFont(katagamiMonoWoff2);
  return <DocsShell tree={plainTree(source.getPageTree())}>{children}</DocsShell>;
}
