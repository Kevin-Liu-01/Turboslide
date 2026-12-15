'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';

import { tipProps } from '@turboslide/chrome/Tooltip';
import { TurboslideMark } from '@turboslide/chrome/TurboslideMark';

import { usePath } from '../../page-parts/navigation';

import './site.css';

/**
 * The Not found page's words: one heading in sentence case and the three buttons in Title Case
 * (DECK-GRAMMAR 22), the labels the matrix rows decks.notfound.page and
 * decks.notfound.sentence-case read.
 */
const NOT_FOUND = {
  title: 'Page not found',
  lockup: 'Turboslide home',
  figure: (path: string): string => `404, drawn in the characters of ${path}`,
  figureBare: '404',
  newPresentation: 'New Presentation',
  decks: 'Your Presentations',
  about: 'About Turboslide',
} as const;

/** The field's grid in viewBox units: 1600 wide, one row of 14 unit glyphs every 18 units. */
const FIELD_W = 1600;
const FIELD_H = 560;
const ROW_H = 18;
const GLYPH = 14;
/*
 * The faces and sizes sit on the referenced elements as inline styles: Chrome matches no class
 * rule against the copies a `use` draws, and the copies keep the attributes and inherit the
 * page's custom properties from the `use`.
 */
const ROWS: CSSProperties = { fontFamily: 'var(--site-code)', fontSize: GLYPH };
const DIGITS: CSSProperties = { fontFamily: 'var(--site-text)', fontSize: 600, fontWeight: 800 };
/** Katagami Mono's advance is 0.6 em, so a row holds this many characters. */
const ROW_CHARS = Math.ceil(FIELD_W / (GLYPH * 0.6)) + 1;

/** The rows of the field: the address repeated, each row starting three characters on. */
function fieldRows(path: string): string[] {
  const unit = `${path} `;
  const long = unit.repeat(Math.ceil((ROW_CHARS + unit.length * 3) / unit.length) + 1);
  return Array.from({ length: Math.ceil(FIELD_H / ROW_H) }, (_, row) => {
    const from = (row * 3) % unit.length;
    return long.slice(from, from + ROW_CHARS);
  });
}

const noSubscription = () => () => {};

/**
 * The address the field draws, or null in the prerender and the render that hydrates it. Next
 * prerenders this page once, for `/_not-found`, and answers every unknown address with that HTML,
 * so the server cannot know the address: drawing `usePathname()` there wrote "/_not-found" into
 * the field and the hydrating render disagreed with it (React's text mismatch, then a redraw).
 * The server snapshot keeps the first client render equal to the prerender, and the next commit
 * draws the address, which fades in over the field's ground (site.css `.site-nf-rows-in`). A
 * client navigation to the page draws the address in its first render.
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
 * The page at an address the router does not know (gslides-parity SPEC-4 1.10; Kevin,
 * 2026-11-01: "404 page needs to be updated to[o]"): the site's paper, its lockup, and across the
 * window a field of the missing address in Katagami Mono, faint everywhere and in full ink inside
 * a 404 set in Katagami Text at 800 over a ground of the same figures, so the page draws the
 * address that was asked for. Under it the one
 * heading and the three links: the two App Router pages through the router, /home as a document
 * (a static page, page-parts/static-pages.ts). One inline SVG; the site's stylesheet is imported
 * here (its every rule names `.ts-site`, so it styles no other page).
 */
export function NotFoundPage() {
  const path = useDrawnPath();
  const rows = path === null ? [] : fieldRows(path);
  return (
    <div className="ts-site ts-notfound" data-page="notfound">
      <main className="site-nf" data-control="notfound">
        <div className="site-nf-bar site-wrap">
          <a
            href="/home"
            className="site-lockup"
            data-control="notfound.lockup"
            aria-label={NOT_FOUND.lockup}
            {...tipProps({ name: 'Turboslide', doc: 'Opens the Turboslide home page.' })}
          >
            <TurboslideMark size={24} aria-hidden="true" />
            <span>Turboslide</span>
          </a>
        </div>
        <svg
          className="site-nf-fig"
          viewBox={`0 0 ${FIELD_W} ${FIELD_H}`}
          role="img"
          aria-label={path === null ? NOT_FOUND.figureBare : NOT_FOUND.figure(path)}
          data-drawn={path === null ? undefined : ''}
        >
          <defs>
            <text
              id="site-nf-digits"
              style={DIGITS}
              x={FIELD_W / 2}
              y={FIELD_H - 70}
              textAnchor="middle"
            >
              404
            </text>
            <mask id="site-nf-mask" maskUnits="userSpaceOnUse">
              <rect width={FIELD_W} height={FIELD_H} fill="black" />
              <use href="#site-nf-digits" fill="white" />
            </mask>
            <g id="site-nf-rows" style={ROWS}>
              {rows.map((row, i) => (
                <text key={i} x={0} y={(i + 1) * ROW_H - 4} xmlSpace="preserve">
                  {row}
                </text>
              ))}
            </g>
          </defs>
          <g className="site-nf-rows-in">
            <use href="#site-nf-rows" className="site-nf-faint" />
          </g>
          <use href="#site-nf-digits" className="site-nf-ground" />
          <g className="site-nf-rows-in">
            <use href="#site-nf-rows" mask="url(#site-nf-mask)" />
          </g>
        </svg>
        <div className="site-nf-copy site-wrap">
          <h1 className="site-nf-title t-title">{NOT_FOUND.title}</h1>
          <div className="site-btns">
            <Link
              href="/new"
              className="site-btn site-btn-ink"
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
              className="site-btn site-btn-line"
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
              className="site-btn site-btn-line"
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
