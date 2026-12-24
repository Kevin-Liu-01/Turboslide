'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';

import { tipProps } from '@turboslide/chrome/Tooltip';
import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';

import { usePath } from '../../page-parts/navigation';

import './site.css';

/** The page's words: the heading in sentence case and the three buttons in Title Case. */
const NOT_FOUND = {
  title: 'Page not found',
  lockup: 'Turboslide home',
  newPresentation: 'New Presentation',
  decks: 'Your Presentations',
  about: 'About Turboslide',
} as const;

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;

const noSubscription = () => () => {};

/**
 * The address the page names, or null in the prerender and the render that hydrates it. Next
 * prerenders this page once and answers every unknown address with that HTML, so the server
 * cannot know the address. The server snapshot keeps the first client render equal to the
 * prerender, and the next commit draws the address in the room kept for it (site.css
 * `.site-nf-path`).
 */
function useDrawnPath(): string | null {
  const path = usePath();
  const client = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  return client ? path : null;
}

/**
 * The page at an address the router does not know: the heading as the one selected object of an
 * empty slide, in the ring /home's title has, with the address that was asked for as its flag,
 * then the ways on: the two App Router pages through the router, /home as a document (a static
 * page, page-parts/static-pages.ts). The site's stylesheet is imported here (its every rule names
 * `.ts-site`, so it styles no other page).
 */
export function NotFoundPage() {
  const path = useDrawnPath();
  return (
    <div className="ts-site ts-notfound" data-page="notfound">
      <main className="site-nf site-wrap" data-control="notfound">
        <div className="site-nf-bar">
          <a
            href="/home"
            className="site-lockup"
            data-control="notfound.lockup"
            aria-label={NOT_FOUND.lockup}
            {...tipProps({ name: 'Turboslide', doc: 'Opens the Turboslide home page.' })}
          >
            <TurboslideMark size={28} aria-hidden="true" />
            <span>Turboslide</span>
          </a>
        </div>
        <div className="site-nf-copy">
          <div className="site-sel">
            <i className="site-sel-ring" aria-hidden="true">
              {HANDLES.map((at) => (
                <i key={at} className="site-sel-h" data-at={at} />
              ))}
            </i>
            <h1 className="t-display">{NOT_FOUND.title}</h1>
            {path === null ? null : <code className="site-nf-path">{path}</code>}
          </div>
          <div className="site-btns">
            <Link
              href="/new"
              className="pt-ib is-solid site-btn"
              data-control="notfound.new"
              {...tipProps({
                name: NOT_FOUND.newPresentation,
                doc: 'Starts a blank presentation.',
              })}
            >
              {NOT_FOUND.newPresentation}
            </Link>
            <Link
              href="/decks"
              className="pt-ib is-soft site-btn"
              data-control="notfound.decks"
              {...tipProps({
                name: NOT_FOUND.decks,
                doc: 'Opens your presentations and the ones shared with you.',
              })}
            >
              {NOT_FOUND.decks}
            </Link>
            <a
              href="/home"
              className="pt-ib is-soft site-btn"
              data-control="notfound.about"
              {...tipProps({ name: NOT_FOUND.about, doc: 'Opens the Turboslide home page.' })}
            >
              {NOT_FOUND.about}
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
