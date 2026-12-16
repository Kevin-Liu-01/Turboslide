import type { Metadata } from 'next';
import { io } from 'next/cache';
import { headers } from 'next/headers';

import { HOME } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { parseHomeCookie } from '../../../page-parts/decks-home-cookie';
import { HomePage } from '../../../page-parts/decks-page';
import type { HomeFacts } from '../../../page-parts/decks-page';
import { firstValues } from '../../../page-parts/deck-search';
import { parseRecentCookie } from '../../../page-parts/recent';
import { listHomeDecks } from '../../../server/decks';
import { getServerHealth } from '../../../server/health';
import { withPageScope } from '../../../server/next/page-scope';
import { readSignInFacts } from '../../../server/sign-in-fns';

/**
 * The home page, /decks (gslides-parity SPEC 6.2; page-parts/decks-page.tsx carries the page and
 * its record). The page itself reads no request, so its bar, search field, start band and list
 * frame are the route's static shell (docs/REBUILD.md D1, docs/rebuild/lane-5.md): prerendered,
 * prefetched by every link to /decks and drawn by a navigation in its first frame. The request's
 * facts (the saved view and sort, the Recent mirror, the server facts, the sign in facts) are one
 * promise the page hands over unawaited, and the store listing inside it is a second one, so the
 * client reads each under its own boundary (SPEC-4 0.29). `?show=all` is the admin's filter
 * (docs/NEXT.md 3.2 H2): the server answers anyone else their own listing. The health call keeps
 * the server-only marker in every build (scripts/check-client-bundle.mjs; AGENTS.md).
 */
export const metadata: Metadata = { title: `${HOME.recent}, Turboslide` };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function readHome(searchParams: SearchParams): Promise<HomeFacts> {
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

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function DecksRoute({ searchParams }: { searchParams: SearchParams }) {
  return (
    <RouteStyleScope>
      <HomePage facts={readHome(searchParams)} />
    </RouteStyleScope>
  );
}
