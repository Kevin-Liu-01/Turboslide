/**
 * The page addresses the proxy leaves alone (docs/SPEED.md step 1), in one place: next.config.ts
 * writes the site pages' headers and the two rewrites from this module, and proxy.ts excludes the
 * same addresses in its matcher, which Next reads from the source and so cannot import them
 * (page-paths.test.ts holds the two equal, since an address in one alone would answer without a
 * policy or without its status). Every pattern is the address as the product writes it: another
 * case, an encoded letter or a trailing slash stays the proxy's.
 *
 * - The site pages are one static file each, so their headers are the build's.
 * - A deck page and a docs page go to a route handler (app/api/page), whose answer the CDN can
 *   keep (server/page-copy.ts). A client navigation (`rsc`) and a published player's address
 *   (`?p=`) stay the proxy's, and so does a deck page asked for by a link card's reader.
 * - A share link followed in a browser is a redirect to the opening page, `/open`, with the token
 *   in the fragment, which reaches no server and no log (docs/SPEED.md "Decks shared by link").
 *   `/open` is one page for every link, so it is kept as the docs pages are. Any other request for
 *   a link, a card's reader included, is the exchange's own (app/s/[token]/route.ts).
 */

/** The request header of the server's own read of a page, which no check or rewrite applies to. */
export const GATE_PASS_HEADER = 'x-turboslide-gate';

export const SITE_PAGES: readonly string[] = ['/home', '/about', '/features', '/faq'];

/**
 * The readers that take a link card from the head alone, as a `user-agent` pattern: Next's own
 * list (dist/shared/lib/router/utils/html-bots.js) with the names as those readers write them,
 * since a condition minds the case. Next writes a page's title and card into the head for them and
 * streams both after it for a browser, so a browser's copy would leave their card empty.
 */
export const CARD_READERS =
  '.*(?:Applebot|YandexBot|Yandex|bingbot|[\\w-]-Google|Google-[\\w-]|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight).*';

type Condition = { type: 'header' | 'query'; key: string; value?: string };

/** The page a share link opens in (page-parts/open-page.tsx). */
export const OPEN_PAGE = '/open';

const LINK_NAVIGATION = {
  source: '/s/:token([A-Za-z0-9_-]{22})',
  missing: [{ type: 'header', key: 'user-agent', value: CARD_READERS }] as Condition[],
  permanent: false,
};
const DOCUMENT: Condition = { type: 'header', key: 'sec-fetch-dest', value: 'document' };

/**
 * The Present link first: its destination names the query itself, because a query a redirect passes
 * on may land behind the fragment.
 */
export const LINK_REDIRECTS = [
  {
    ...LINK_NAVIGATION,
    has: [DOCUMENT, { type: 'query', key: 'present', value: '1' } satisfies Condition],
    destination: `${OPEN_PAGE}?present=1#:token`,
  },
  { ...LINK_NAVIGATION, has: [DOCUMENT], destination: `${OPEN_PAGE}#:token` },
];

const NOT_A_DOCUMENT: Condition[] = [
  { type: 'header', key: 'rsc' },
  { type: 'header', key: GATE_PASS_HEADER },
];

export type PageRewrite = { source: string; destination: string; missing: Condition[] };

export const PAGE_REWRITES: PageRewrite[] = [
  { source: OPEN_PAGE, destination: '/api/page/open', missing: NOT_A_DOCUMENT },
  {
    source: '/deck/:deckId([a-z0-9][a-z0-9-]*)',
    destination: '/api/page/deck/:deckId',
    missing: [
      ...NOT_A_DOCUMENT,
      { type: 'query', key: 'p' },
      { type: 'header', key: 'user-agent', value: CARD_READERS },
    ],
  },
  { source: '/docs', destination: '/api/page/docs', missing: NOT_A_DOCUMENT },
  {
    source: '/docs/:path((?:[a-z0-9-]+/)*[a-z0-9-]+)',
    destination: '/api/page/docs/:path',
    missing: NOT_A_DOCUMENT,
  },
];
