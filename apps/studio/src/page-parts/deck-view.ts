import { cache } from 'react';

import type { Theme } from '@turboslide/viewer/theme';

import { getDeck } from '../server/decks';
import type { DeckPayload, GetDeckInput } from '../server/decks';
import { withPageScope } from '../server/next/page-scope';

// The viewer's load (SPEC 3.4, 6.1), shared by /deck and /embed (gslides-parity SPEC-4 3.11; PP 6,
// 5 "The Blob read path"): the document carries the lead slides' HTML alone (`LEAD_CARDS` of
// @turboslide/chrome/shell-data, the stage's first slide and the sidebar's first screen of cards;
// docs/rebuild/lane-6.md P1). The load asks `getDeck` for the payload with the lead's markup
// (`slides: 'first'`) and returns the request for the other slides as `rest`, named by the
// revision the payload carries: the input DeckViewer hands to `getDeckSlides` once it has
// mounted, so the rest of the sidebar's clones and the grid fill in a moment after first paint
// while the document holds the lead alone (85 slides were 381 KB of HTML and 6,470 nodes to
// hydrate). That GET's URL names the deck, the theme and the revision, so the client's request
// is a CDN key: the answer carries `public, s-maxage=60, stale-while-revalidate=3600` when the
// reader reached the deck as anyone would and the shape is the public one (server/decks.ts
// setDeckCacheHeader), else `private, no-store`. The load once read the revision first
// (`deckRevision`) and passed it to `getDeck`, which uses an input revision only for an RPC's
// cache header: a second authorize and manifest read on every document for nothing
// (docs/rebuild/lane-1.md "The fresh presentation from the cache").
//
// The round four fixer (VERIFICATION-4 finding 6): the other slides travel as data and the viewer
// fetches them after hydration through the cacheable GET, so the document is the shell and one
// slide, and the CDN serves the other slides from its cache for a minute (stale for an hour)
// under the revision's URL; streamed inside the document they made /deck/gt-brand 481 KB and
// slower than the whole deck. `getDeck` answers null for a missing and a restricted deck alike
// (VERIFICATION-3 finding 53; ruling 3), and the load answers null: /deck draws the You need
// access page in its own streamed part, so the document the proxy answers 404 with carries the
// page (scripts/hosted-smoke.mjs `/deck/<unknown> access`), where a `notFound()` raised after the
// shell reaches the browser as a digest and the page is drawn there alone; /embed answers
// `notFound()` itself (docs/rebuild/lane-1.md).

/** What the viewer's load answers: the document's payload and the request for the rest. */
export type DeckLoaderData = {
  payload: DeckPayload;
  /**
   * the input DeckViewer hands to `getDeckSlides` after it mounts, for the other slides' HTML;
   * null when the payload carries every slide
   */
  rest: GetDeckInput | null;
};

/**
 * The load of /deck and /embed: the lead slides' payload and the request for the rest, or null
 * for a deck that is missing or that the caller may not read. `card` asks for the link card's
 * standing (GF-2.1), which /deck's title and card read and /embed does not. One read per request:
 * the page and its metadata share it (`cache`).
 */
export const loadDeckView = cache(
  (
    deckId: string,
    theme: Theme | undefined,
    p: string | undefined,
    card: boolean,
  ): Promise<DeckLoaderData | null> =>
    withPageScope(async () => {
      const input: GetDeckInput = {
        deckId,
        ...(theme === undefined ? {} : { theme }),
        ...(p === undefined ? {} : { publishToken: p }),
      };
      const payload = await getDeck({
        data: { ...input, slides: 'first', ...(card ? { card: true } : {}) },
      });
      if (!payload) return null;
      const rest = payload.partial === true ? { ...input, revision: payload.deck.revision } : null;
      return { payload, rest };
    }),
);
