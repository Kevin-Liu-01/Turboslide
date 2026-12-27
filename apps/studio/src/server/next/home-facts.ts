import { io } from 'next/cache';
import { headers } from 'next/headers';

import { parseHomeCookie } from '../../page-parts/decks-home-cookie';
import type { HomeFacts } from '../../page-parts/decks-page';
import { firstValues } from '../../page-parts/deck-search';
import { parseRecentCookie } from '../../page-parts/recent';
import { listHomeDecks } from '../decks';
import { getServerHealth } from '../health';
import { readSignInFacts } from '../sign-in-fns';
import { withPageScope } from './page-scope';

/**
 * The deck list's request facts, one promise for /decks and /decks/stack (the saved view and sort,
 * the Recent mirror, the server facts, the sign in facts), with the store listing inside it as a
 * second one, so the client reads each under its own boundary (SPEC-4 0.29). `?show=all` is the
 * admin's filter (docs/NEXT.md 3.2 H2): the server answers anyone else their own listing. The
 * health call keeps the server-only marker in every build (scripts/check-client-bundle.mjs;
 * AGENTS.md).
 */
export type HomeSearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function readHome(searchParams: HomeSearchParams): Promise<HomeFacts> {
  const show = firstValues(await searchParams).show === 'all' ? ('all' as const) : undefined;
  const cookie = (await headers()).get('cookie');
  /* the request's time, read at request time (`io()`), so the dates the server words agree with
     the first client render (docs/archive/rounds/POLISH.md item 112) */
  await io();
  const now = new Date().toISOString();
  return withPageScope(async () => {
    const [health, signIn] = await Promise.all([getServerHealth(), readSignInFacts()]);
    // the store listing is not awaited: it streams behind the facts (SPEC-4 0.29)
    const listing = listHomeDecks({ data: show === 'all' ? { show } : {} });
    return {
      decks: listing.then((answer) => answer.cards),
      admin: listing.then((answer) => answer.admin),
      node: health.node,
      prefs: parseHomeCookie(cookie),
      recent: parseRecentCookie(cookie),
      now,
      signIn,
      ...(show === undefined ? {} : { show }),
    };
  });
}
