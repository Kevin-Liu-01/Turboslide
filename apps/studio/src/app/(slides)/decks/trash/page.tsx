import type { Metadata } from 'next';
import { headers } from 'next/headers';

import { HOME } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { TrashPage } from '../../../../page-parts/trash-page';
import { browserTrashIdsOfCookies } from '../../../../page-parts/recent';
import { listTrashedDecks } from '../../../../server/decks';
import { withPageScope } from '../../../../server/next/page-scope';

/**
 * The trash, /decks/trash (gslides-parity SPEC 6.4; page-parts/trash-page.tsx carries the page and
 * its record). The listing takes the scope /decks takes (server/decks.ts listTrashedDecks; the
 * Round 1 fix round, VERIFICATION.md "Round 1, pass 1" finding 4): a signed in person's or the
 * admin's trash from the store, an anonymous visitor's from this browser's ids, which the trash
 * and Recent cookie mirrors (Path=/decks) carry on the document request and on the page's own
 * refresh alike. The listing streams behind the shell (SPEC-4 0.29). Not indexed.
 */
export const metadata: Metadata = {
  title: `${HOME.trash}, Turboslide`,
  robots: { index: false },
};

/* a blocking route on purpose (docs/rebuild/lane-1.md, G3): the `(slides)` layout holds the one
   boundary, so a navigation keeps the page it leaves until /decks/trash has rendered instead of
   committing an empty fallback and waiting out React's 300 ms reveal; `false` tells Next's
   instant navigation check so (next/dist/docs/app/guides/instant-navigation.md), whose dev error
   otherwise opens the overlay on every visit */
export const instant = false;

async function Trash() {
  const deckIds = browserTrashIdsOfCookies((await headers()).get('cookie'));
  return withPageScope(async () => <TrashPage decks={listTrashedDecks({ data: { deckIds } })} />);
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception); the
// group's layout holds the boundary it streams behind
export default function TrashRoute() {
  return (
    <RouteStyleScope>
      <Trash />
    </RouteStyleScope>
  );
}
