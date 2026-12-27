'use client';

import '@turboslide/schema/jitless';

import { useEffect, useLayoutEffect } from 'react';

import { installFeel } from '@turboslide/chrome/feel';
import { stampRoom } from '@turboslide/chrome/room';
import { setDitherWorkerFactory } from '@turboslide/viewer/dither-factory';
import { readTheme, writeThemeColor } from '@turboslide/viewer/theme-state';

import { installErrorReporter } from '../report-errors';
import { isMeasuredPath, stopAnalytics } from './analytics';
import { usePath } from './navigation';

// What the TanStack router did for every page before a route rendered (src/router.tsx until the
// Next port, docs/REBUILD.md 4.3 table row `router.tsx`): the dither worker's factory, the page's
// error reporter and the analytics stop on a client navigation. The root layout mounts this once.

/**
 * The dither preview worker of the block level dither (gslides-parity SPEC-3 10.2, 10.3;
 * apps/studio/src/workers/dither.worker.ts): registered once in the browser, when this module
 * evaluates and before any stage draws, so every live render (the editor's stage, the viewer's
 * stage, the live clones) draws its overlays off the main thread through
 * `@turboslide/viewer/dither`'s shared host; on the server, and in a browser without workers, the
 * main thread stages stand in. Turbopack bundles the `new URL(..., import.meta.url)` worker on its
 * own. The factory goes into `@turboslide/viewer/dither-factory`, a module without imports, so
 * the dither pipeline stays out of the chunk every route loads (hardening HR-PC#2, PERF-9).
 */
if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
  setDitherWorkerFactory(
    () => new Worker(new URL('../workers/dither.worker.ts', import.meta.url), { type: 'module' }),
  );
}

/**
 * The route a report names (report-errors.ts): the page's address with a deck id, a token or a
 * device code replaced by the route's parameter, so no report carries an identifier (the old
 * router reported its route id, `/edit/$deckId`).
 */
function routeOfPath(pathname: string): string {
  const deck = /^\/(edit|deck|embed|present|print)\/[^/]+/.exec(pathname);
  if (deck !== null) return `/${deck[1] ?? ''}/$deckId`;
  if (/^\/s\/[^/]+/.test(pathname)) return '/s/$token';
  return pathname;
}

/**
 * The pages that stand in the room of a deck: the draft and the pages of one deck, and the deck
 * list with its templates and its trash, which keep the list's room between them. The page a share
 * link opens in takes the room of the slide its first script draws (link-boot.ts).
 */
function hasRoom(pathname: string): boolean {
  if (pathname === '/new' || pathname === '/try' || pathname === '/open') return true;
  if (/^\/decks(?:\/|$)/.test(pathname)) return true;
  return (
    /^\/(?:edit|deck|embed)\/[^/]+/.test(pathname) || /^\/(?:present|print)\/[^/]+/.test(pathname)
  );
}

/**
 * The root layout's client part: the error reporter under the route the address names, the kit's
 * document listeners (`@turboslide/chrome/feel`), and analytics turned off for the rest of the document after a client navigation away from the
 * measured pages (analytics.ts), so the editor's title and address never leave the browser.
 */
export function RootEffects() {
  const pathname = usePath();
  useEffect(() => {
    installErrorReporter(() => routeOfPath(globalThis.location?.pathname ?? '/'));
  }, []);
  /* the press, the finish under the pointer and keyboard-only rings (docs/REBUILD.md 2.2, R4) */
  useEffect(() => installFeel(), []);
  /* a page without a deck stands in the default room; the pages with one stamp their own
     (docs/redesign/WASH.md 2) */
  useLayoutEffect(() => {
    if (!hasRoom(pathname)) stampRoom(null);
  }, [pathname]);
  /* the browser's own bars stand in the page's room: a deck, its slide and Customize write the root */
  useEffect(() => {
    let frame = 0;
    const write = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => writeThemeColor(readTheme()));
    };
    const seen = new MutationObserver(write);
    seen.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-theme', 'data-ui-colour'],
    });
    write();
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  useEffect(() => {
    if (!isMeasuredPath(pathname)) stopAnalytics();
  }, [pathname]);
  return null;
}
