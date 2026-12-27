import type { Metadata } from 'next';

import { HOME } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { HomePage } from '../../../page-parts/decks-page';
import { readHome } from '../../../server/next/home-facts';
import type { HomeSearchParams } from '../../../server/next/home-facts';

/**
 * The home page, /decks (gslides-parity SPEC 6.2; page-parts/decks-page.tsx carries the page and
 * its record). The page itself reads no request, so its band, search field and list frame are the
 * route's static shell (docs/REBUILD.md D1, docs/rebuild/lane-5.md): prerendered, prefetched by
 * every link to /decks and drawn by a navigation in its first frame. The request's facts are one
 * promise the page hands over unawaited (server/next/home-facts.ts).
 */
export const metadata: Metadata = { title: `${HOME.recent}, Turboslide` };

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function DecksRoute({ searchParams }: { searchParams: HomeSearchParams }) {
  return (
    <RouteStyleScope>
      <HomePage facts={readHome(searchParams)} />
    </RouteStyleScope>
  );
}
