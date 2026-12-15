'use client';

import '@turboslide/schema/jitless';

import { useEffect } from 'react';

import { installFeel } from '@turboslide/chrome/feel';
import { setDitherWorkerFactory } from '@turboslide/viewer/dither-factory';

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
export function routeOfPath(pathname: string): string {
  const deck = /^\/(edit|deck|embed|present|print)\/[^/]+/.exec(pathname);
  if (deck !== null) return `/${deck[1] ?? ''}/$deckId`;
  if (/^\/s\/[^/]+/.test(pathname)) return '/s/$token';
  return pathname;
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
  useEffect(() => {
    if (!isMeasuredPath(pathname)) stopAnalytics();
  }, [pathname]);
  return null;
}
