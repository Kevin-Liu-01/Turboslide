import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';

import { HOME } from '@turboslide/chrome/menus/page-words';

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

async function Trash() {
  const deckIds = browserTrashIdsOfCookies((await headers()).get('cookie'));
  return withPageScope(async () => <TrashPage decks={listTrashedDecks({ data: { deckIds } })} />);
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function TrashRoute() {
  return (
    <Suspense fallback={null}>
      <Trash />
    </Suspense>
  );
}
