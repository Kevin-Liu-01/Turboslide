'use client';

import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import type { DocsTocEntry } from '../../docs/paths';
import { useMountEffect } from '../useMountEffect';
import { revealIn } from './reveal';

/** The column's name and label. */
const ON_THIS_PAGE = 'On this page';

/**
 * On this page: the h2 entries numbered as their sections are (docs.css counters), the grammar
 * page's h3 entries indented under them, and the entry of the section the reader is in drawn in
 * ink (`aria-current="true"`): the last h2 whose top has passed 120 px under the window's top, or
 * the last one once the page is scrolled to its end. The entries are the page's plain data from
 * the server; the page remounts this per address, so a move to another page starts over.
 */
export function DocsToc({ toc: items }: { toc: DocsTocEntry[] }) {
  const [here, setHere] = useState('');
  const own = useRef<HTMLElement | null>(null);
  useMountEffect(() => {
    let frame = 0;
    const read = (): void => {
      frame = 0;
      /* this page's headings alone: Next keeps the pages left behind mounted and hidden (React's
         <Activity>, up to three), and their headings sit at top 0 (help.docs.page read the column
         marking another page's section) */
      const page = own.current?.closest('.ts-docs-page');
      if (page === null || page === undefined) return;
      const heads = [
        ...page.querySelectorAll<HTMLElement>('.ts-docs-body-text .ts-docs-sec > h2[id]'),
      ];
      let at = heads[0]?.id ?? '';
      for (const head of heads) if (head.getBoundingClientRect().top <= 120) at = head.id;
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (end && heads.length > 0) at = heads[heads.length - 1]?.id ?? at;
      setHere(at);
    };
    const onScroll = (): void => {
      if (frame === 0) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  });
  /* the column scrolls on its own when its entries run past the window (a reference page has
     27): it keeps the reader's section in view (a new ref for each section) */
  const toc = useCallback(
    (nav: HTMLElement | null): void => {
      own.current = nav;
      const column = nav?.closest<HTMLElement>('.ts-docs-aside');
      if (nav !== null && column !== null && column !== undefined && here !== '')
        revealIn(column, nav.querySelector(`a[href="#${CSS.escape(here)}"]`), 'nearest');
    },
    [here],
  );
  if (items.length === 0) return null;
  return (
    <nav className="ts-docs-toc" aria-label={ON_THIS_PAGE} data-control="docs.toc" ref={toc}>
      <p className="t-label">{ON_THIS_PAGE}</p>
      <ol>
        {items.map((item) => (
          <li key={item.url} data-depth={item.depth}>
            <a
              href={item.url}
              {...(item.url === `#${here}` ? { 'aria-current': 'true' as const } : {})}
            >
              <span>{breakable(item.title)}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * An action's id in the entries (`slide.setBackgroundMaterial`) may break after its group's dot
 * alone, so a long one reads "slide." over "setBackgroundMaterial" and never loses a letter or two
 * to the next line (VERIFICATION.md, polish two pass 2 finding 2).
 */
function breakable(title: string): ReactNode {
  const action = /^([a-z]+\.)([A-Za-z]+)$/.exec(title);
  if (action === null) return title;
  return (
    <>
      {action[1]}
      <wbr />
      {action[2]}
    </>
  );
}
