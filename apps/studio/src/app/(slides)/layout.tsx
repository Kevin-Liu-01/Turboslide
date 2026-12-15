import '@turboslide/theme/gt-ink-paper/sheet.css';
import '@turboslide/theme/gt-ink-paper/stage.css';
import '../../styles.css';

import type { ReactNode } from 'react';
import { Suspense } from 'react';

import interWoff2 from '@turboslide/fonts/assets/InterVariable-latin.woff2';
import { PAGE_BLOCK_CSS } from '@turboslide/render/block-css-page';

import { preloadFont } from '../../page-parts/font-preload';

// The routes that draw a slide: the editor, the viewer, the presenter, print, embed, the lists of
// presentations and templates, /new and /try. Every rule of the theme's sheet.css and stage.css
// and of the renderer's block CSS sits under `.ts-sheet`, the root class of a drawn slide, so
// they load here and not in the root layout: the `(chrome)` group's documents leave all three out
// (hardening HR-PC#7, PERF-16: about 31 KB of stylesheet and 18 KB of inline CSS a page).

// a default export: the App Router requires one for a layout (AGENTS.md, framework exception)
export default function SlidesLayout({ children }: { children: ReactNode }) {
  /* Inter's Latin subset, the face of the library's themes (docs/DESIGN.md 4.4: 113 KB where the
     whole file was 352 KB); another script's subset and the extended files load through their
     unicode-range when their text is drawn */
  preloadFont(interWoff2);
  return (
    <>
      {/* the CSS the renderer owns (SPEC 5.2), after the theme's sheet.css and under the same
          .ts-sheet root, without its comments (block-css-page.ts: 10,655 B less on every page) */}
      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PAGE_BLOCK_CSS }} />
      {/* one boundary for the group's pages, kept across their navigations: a page that reads the
          request streams behind it on a document load, and a same document navigation between
          them holds the page it leaves until the next one has rendered, because React keeps a
          boundary that already shows content during a transition. A boundary each page mounted
          anew committed its empty fallback first and React held the reveal 300 ms after it, so
          /decks to /decks/trash drew its first frame in 314 ms where main took 39 ms (feel G3,
          docs/rebuild/lane-1.md) */}
      <Suspense fallback={null}>{children}</Suspense>
    </>
  );
}
