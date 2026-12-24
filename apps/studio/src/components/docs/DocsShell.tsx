'use client';

import type * as PageTree from 'fumadocs-core/page-tree';
import { Suspense, createContext, lazy, use, useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/* the base glyphs alone, without the editor's set */
import { Icon } from '@turboslide/chrome/icons-base';
import { DEFAULT_ROOM, roomStyle } from '@turboslide/chrome/room';
import { tipProps } from '@turboslide/chrome/Tooltip';

import { usePath } from '../../page-parts/navigation';
import { SiteBar } from '../site/SiteBar';
import { SiteFooter } from '../site/SiteFooter';
import { SiteIcon } from '../site/SiteIcon';
import { SiteLink } from '../site/SiteLink';
import { useMountEffect } from '../useMountEffect';
import { DocsSidebar, placeOf } from './DocsSidebar';
import { revealIn } from './reveal';

const SearchWindow = lazy(() => import('./SearchWindow'));

/** The docs' words outside the pages. */
export const DOCS_WORDS = {
  documentation: 'Documentation',
  search: 'Search the documentation',
  contents: 'Contents',
} as const;

/** The path of a docs address without a trailing slash, the form the page tree's urls take. */
export function docsPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

/** The page tree the layout handed the shell, for the parts under it (the docs miss). */
const DocsTree = createContext<PageTree.Root>({ name: '', children: [] });

/** The page tree of the docs, read by a part the shell draws (DocsMiss.tsx). */
export function useDocsTree(): PageTree.Root {
  return use(DocsTree);
}

/** The docs page the address names, in the page tree's form. */
function useCurrent(): string {
  return docsPath(usePath());
}

/**
 * The docs layout: the room across the window, on it the site's band with Documentation and the
 * search, the navigation, and the page as one solid surface (the route's page), then the site's
 * footer. Under 1280 px the on this page column leaves; under 1024 px it is one column, where the
 * navigation becomes the Contents disclosure over the page and the search field its icon button.
 *
 * The App Router keeps the layout mounted while the reader moves between pages; the parts that
 * mark the current page read the address (`usePathname`), which every prerendered page knows. Each
 * sits in a `<Suspense>` whose fallback is the same part with no current page, so a render whose
 * address is not known yet draws the navigation and keeps the rest of the shell.
 *
 * Cmd+K, Ctrl+K and / open the search; the window and the index load on the first open.
 */
export function DocsShell({ tree, children }: { tree: PageTree.Root; children: ReactNode }) {
  const [searching, setSearching] = useState(false);
  const [mac, setMac] = useState(true);
  const opener = useRef<HTMLElement | null>(null);
  const contents = useRef<HTMLDetailsElement>(null);
  const closeContents = (): void => {
    if (contents.current !== null) contents.current.open = false;
  };

  const openSearch = (): void => {
    /* a second Cmd+K, or "/" on a result, from inside the open window keeps the first opener:
       the field it would record leaves the page with the window, and the focus fell to the body */
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) opener.current = null;
    else if (active.closest('[data-control="docs.search.window"]') === null)
      opener.current = active;
    closeContents();
    setSearching(true);
  };
  const closeSearch = (): void => {
    setSearching(false);
    opener.current?.focus();
  };

  useMountEffect(() => {
    /* the rows wait for this, as /home's wait for its own `data-hydrated` */
    document.querySelector('[data-control="docs"]')?.setAttribute('data-hydrated', '');
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const keys = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      const typing =
        target !== null &&
        (target.isContentEditable || /^(?:INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      const chord =
        (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k';
      const slash =
        event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey;
      if (!chord && !slash) return;
      event.preventDefault();
      openSearch();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });

  const slot = (
    <>
      <SiteLink href="/docs" control="docs.bar.documentation" className="pt-ib ts-docs-crumb">
        {DOCS_WORDS.documentation}
      </SiteLink>
      <button
        type="button"
        className="ts-docs-search"
        data-control="docs.search.open"
        aria-label={DOCS_WORDS.search}
        aria-haspopup="dialog"
        onClick={openSearch}
        {...tipProps({ name: DOCS_WORDS.search, key: mac ? '⌘K' : 'Ctrl+K' })}
      >
        <Icon name="search" />
        <span className="ts-docs-search-label">{DOCS_WORDS.search}</span>
        <kbd className="pt-kbd">{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
    </>
  );

  return (
    <DocsTree value={tree}>
      <div
        className="ts-site ts-docs"
        id="top"
        data-control="docs"
        data-room=""
        style={roomStyle(DEFAULT_ROOM)}
      >
        <SiteBar docs slot={slot} />
        <div className="site-wrap ts-docs-body">
          <Suspense
            fallback={
              <aside className="ts-docs-side pt-scroll">
                <DocsSidebar tree={tree} current="" />
              </aside>
            }
          >
            <SideNav tree={tree} />
          </Suspense>
          <main id="main" className="ts-docs-main">
            <details ref={contents} className="ts-docs-contents" data-control="docs.contents">
              <Suspense fallback={<Contents tree={tree} current="" onNavigate={closeContents} />}>
                <CurrentContents tree={tree} onNavigate={closeContents} />
              </Suspense>
            </details>
            {children}
          </main>
        </div>
        <SiteFooter />
        {searching ? (
          <Suspense fallback={null}>
            <SearchWindow onClose={closeSearch} />
          </Suspense>
        ) : null}
      </div>
    </DocsTree>
  );
}

/**
 * The navigation beside the page, its current page marked. The column scrolls on its own: on
 * every page it brings the page's entry into view (a new ref for each page, which React calls
 * once the page's entry is drawn).
 */
function SideNav({ tree }: { tree: PageTree.Root }) {
  const current = useCurrent();
  const side = useCallback(
    (column: HTMLElement | null): void => {
      if (column !== null) revealIn(column, column.querySelector(`a[href="${current}"]`), 'center');
    },
    [current],
  );
  return (
    <aside className="ts-docs-side pt-scroll" ref={side}>
      <DocsSidebar tree={tree} current={current} />
    </aside>
  );
}

function CurrentContents({ tree, onNavigate }: { tree: PageTree.Root; onNavigate: () => void }) {
  return <Contents tree={tree} current={useCurrent()} onNavigate={onNavigate} />;
}

/**
 * The Contents disclosure under 1024 px: its summary names the current page, and it opens on the
 * same navigation, which closes it when a page is chosen.
 */
function Contents({
  tree,
  current,
  onNavigate,
}: {
  tree: PageTree.Root;
  current: string;
  onNavigate: () => void;
}) {
  const here = placeOf(tree, current)?.name ?? DOCS_WORDS.documentation;
  return (
    <>
      <summary aria-label={`${DOCS_WORDS.contents}, ${here}`}>
        {here}
        <SiteIcon name="chevron-down" />
      </summary>
      <DocsSidebar
        tree={tree}
        current={current}
        control="docs.contents.nav"
        onNavigate={onNavigate}
      />
    </>
  );
}
