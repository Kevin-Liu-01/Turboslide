import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { pageChain } from './server/next/page-chain';
import { GATE_PASS_HEADER } from './server/next/page-paths';

/**
 * The proxy: the page chain (server/next/page-chain.ts) before every page whose answer depends on
 * the request. Every route handler runs its own chain (server/next/route.ts), so the matcher
 * leaves the handlers' addresses out. The request goes on marked as checked: a rewrite minds no
 * case, and `/Deck/<id>` answered here must not reach the deck page's handler as well.
 */
export function proxy(request: NextRequest): Promise<Response> {
  return pageChain(request, request.nextUrl, (forwarded) => {
    forwarded.set(GATE_PASS_HEADER, '1');
    return NextResponse.next({ request: { headers: forwarded } });
  });
}

/**
 * The page addresses: everything but the route handlers (the API, MCP, the share exchange, the
 * fonts, a deck's assets, the docs' markdown twins), Next's own files, every address with a file
 * extension (the public files, the contracts and the twins), and the pages that answer without
 * the proxy (server/next/page-paths.ts): the site pages, and a deck page, a docs page or the opening
 * page as its exact address. The entries after the first bring back the requests for those three
 * that no rewrite takes: a client navigation, a published player's address and a link card's
 * reader (`CARD_READERS`). Next reads this from the source, so it is a literal.
 */
export const config = {
  matcher: [
    '/((?!api/|_next/|__nextjs|mcp(?:/|$)|s/|fonts/|docs-md/|decks/[^/]+/assets/|(?:home|about|features|faq|open)$|deck/[a-z0-9][a-z0-9-]*$|docs(?:/[a-z0-9-]+)*$|.*\\.[A-Za-z0-9]+$).*)',
    { source: '/deck/:path*', has: [{ type: 'header', key: 'rsc' }] },
    { source: '/deck/:path*', has: [{ type: 'query', key: 'p' }] },
    {
      source: '/deck/:path*',
      has: [
        {
          type: 'header',
          key: 'user-agent',
          value:
            '.*(?:Applebot|YandexBot|Yandex|bingbot|[\\w-]-Google|Google-[\\w-]|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight).*',
        },
      ],
    },
    { source: '/docs/:path*', has: [{ type: 'header', key: 'rsc' }] },
    { source: '/open', has: [{ type: 'header', key: 'rsc' }] },
  ],
};
