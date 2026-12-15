import type { Metadata } from 'next';
import { io } from 'next/cache';
import { headers } from 'next/headers';

import { HOME } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { parseHomeCookie } from '../../../page-parts/decks-home-cookie';
import { HomePage } from '../../../page-parts/decks-page';
import { firstValues } from '../../../page-parts/deck-search';
import { parseRecentCookie } from '../../../page-parts/recent';
import { listHomeDecks } from '../../../server/decks';
import { getServerHealth } from '../../../server/health';
import { withPageScope } from '../../../server/next/page-scope';
import { readSignInFacts } from '../../../server/sign-in-fns';

/**
 * The home page, /decks (gslides-parity SPEC 6.2; page-parts/decks-page.tsx carries the page and
 * its record). The server part reads the request's two cookies (the saved view and sort, the
 * Recent mirror), the server facts and the sign in facts, and hands the store listing over
 * unawaited, so the shell and the Recent row render at first byte and the cards stream behind
 * them (SPEC-4 0.29). `?show=all` is the admin's filter (docs/NEXT.md 3.2 H2): the server answers
 * anyone else their own listing. The health call keeps the server-only marker in every build
 * (scripts/check-client-bundle.mjs; AGENTS.md).
 */
export const metadata: Metadata = { title: `${HOME.recent}, Turboslide` };

/* a blocking route on purpose (docs/rebuild/lane-1.md, G3): the `(slides)` layout holds the one
   boundary, so a navigation keeps the page it leaves until /decks has rendered instead of
   committing an empty fallback and waiting out React's 300 ms reveal; `false` tells Next's
   instant navigation check so (next/dist/docs/app/guides/instant-navigation.md), whose dev error
   otherwise opens the overlay on every visit */
export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Home({ searchParams }: { searchParams: SearchParams }) {
  const show = firstValues(await searchParams).show === 'all' ? ('all' as const) : undefined;
  const cookie = (await headers()).get('cookie');
  /* the request's time, read at request time (`io()`), so the dates the server words agree with
     the first client render (docs/archive/rounds/POLISH.md item 112) */
  await io();
  const now = new Date().toISOString();
  return withPageScope(async () => {
    const [health, signIn] = await Promise.all([getServerHealth(), readSignInFacts()]);
    // the store listing is not awaited: it streams behind the shell (SPEC-4 0.29)
    const listing = listHomeDecks({ data: show === 'all' ? { show } : {} });
    return (
      <HomePage
        decks={listing.then((answer) => answer.cards)}
        admin={listing.then((answer) => answer.admin)}
        node={health.node}
        prefs={parseHomeCookie(cookie)}
        recent={parseRecentCookie(cookie)}
        now={now}
        signIn={signIn}
        show={show}
      />
    );
  });
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception); the
// group's layout holds the boundary it streams behind
export default function DecksRoute({ searchParams }: { searchParams: SearchParams }) {
  return (
    <RouteStyleScope>
      <Home searchParams={searchParams} />
    </RouteStyleScope>
  );
}
