import {
  unstable_doesMiddlewareMatch as proxyMatches,
  unstable_getResponseFromNextConfig as nextConfigAnswer,
} from 'next/experimental/testing/server';
import { HTML_LIMITED_BOT_UA_RE } from 'next/dist/shared/lib/router/utils/html-bots';
import { describe, expect, it } from 'vitest';

import { config } from '../../proxy';
import { DOCS_PAGE_URLS } from '../../docs/page-urls';
import {
  CARD_READERS,
  GATE_PASS_HEADER,
  LINK_REDIRECTS,
  PAGE_REWRITES,
  SITE_PAGES,
} from './page-paths';

// Who answers a page request: the proxy, a route handler behind a rewrite, or the static file
// alone. An address the proxy leaves alone and no rewrite takes would answer with no policy and
// no status of its own, so each is asked of Next's own matchers (docs/SPEED.md step 1).

const nextConfig = {
  redirects: () => Promise.resolve(LINK_REDIRECTS),
  rewrites: () => Promise.resolve({ beforeFiles: PAGE_REWRITES, afterFiles: [], fallback: [] }),
};

const DOCUMENT = { 'user-agent': 'Mozilla/5.0 (Macintosh) Safari/605.1.15' };

async function answeredBy(url: string, headers: Record<string, string> = {}): Promise<string> {
  const sent = { ...DOCUMENT, ...headers };
  if (proxyMatches({ config, url, headers: sent, nextConfig: {} })) return 'proxy';
  const answer = await nextConfigAnswer({ url, headers: sent, nextConfig });
  const target = answer.headers.get('x-middleware-rewrite');
  return target === null ? 'file' : new URL(target).pathname;
}

describe('who answers a page', () => {
  it('sends a deck page as a document to its handler', async () => {
    for (const url of [
      '/deck/gt-brand',
      '/deck/gt-brand?theme=dark&mode=grid',
      '/deck/gt-brand?p=',
    ])
      expect(await answeredBy(url), url).toBe('/api/page/deck/gt-brand');
  });

  it('sends every docs address the product could write to the docs handler', async () => {
    for (const page of [...DOCS_PAGE_URLS, '/docs/no-such-page', '/docs/a/b/c'])
      expect(await answeredBy(page), page).toBe(`/api/page${page}`);
  });

  it('leaves the site pages to their files, whose headers next.config.ts writes', async () => {
    for (const page of SITE_PAGES) expect(await answeredBy(page), page).toBe('file');
  });

  it('keeps the proxy before every other spelling and every other page', async () => {
    for (const url of [
      '/Deck/gt-brand',
      '/deck/GT-brand',
      '/dec%E2%84%AA/gt-brand',
      '/deck/gt%2Dbrand',
      '/deck/gt-brand/',
      '/deck/-gt',
      '/deck/gt_brand',
      '/deck',
      '/deck/a/b',
      '/Home',
      '/home/',
      '/%68ome',
      '/homes',
      '/Docs',
      '/docs/',
      '/docs/agents/',
      '/docs//agents',
      '/docs/_miss',
      '/docs/Agents',
      '/docs/agents%2Fcli',
      '/docsx',
      '/new',
      '/decks',
      '/signin',
      '/edit/gt-brand',
      '/embed/gt-brand',
      '/present/gt-brand',
      '/print/gt-brand',
      '/try',
    ])
      expect(await answeredBy(url), url).toBe('proxy');
  });

  it("keeps the proxy before a client navigation, a published player and a card's reader", async () => {
    expect(await answeredBy('/deck/gt-brand', { rsc: '1' })).toBe('proxy');
    expect(await answeredBy('/docs', { rsc: '1' })).toBe('proxy');
    expect(await answeredBy('/docs/agents/cli', { rsc: '1' })).toBe('proxy');
    expect(await answeredBy('/deck/gt-brand?p=abcdefghijklmnop1234')).toBe('proxy');
    for (const agent of [
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'Twitterbot/1.0',
      'facebookexternalhit/1.1',
      'LinkedInBot/1.0 (compatible; Mozilla/5.0)',
      'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      'WhatsApp/2.23.20.0',
      'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
      'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (Applebot/0.1)',
    ])
      expect(await answeredBy('/deck/gt-brand', { 'user-agent': agent }), agent).toBe('proxy');
  });

  it("names every reader of Next's own list", () => {
    for (const reader of HTML_LIMITED_BOT_UA_RE.source.split('|'))
      expect(CARD_READERS, reader).toContain(reader);
  });

  it("lets the server's own read of a page past every rewrite", async () => {
    for (const url of ['/deck/gt-brand', '/docs', '/docs/agents/cli', '/open'])
      expect(await answeredBy(url, { [GATE_PASS_HEADER]: '1' }), url).toBe('file');
  });

  it('sends the page share links open in to its handler', async () => {
    expect(await answeredBy('/open')).toBe('/api/page/open');
    for (const url of ['/Open', '/open/', '/open/a', '/opens'])
      expect(await answeredBy(url), url).toBe('proxy');
    expect(await answeredBy('/open', { rsc: '1' })).toBe('proxy');
  });
});

describe('a share link', () => {
  const TOKEN = 'abcdefghijklmnop-_1234';
  const NAVIGATION = { ...DOCUMENT, 'sec-fetch-dest': 'document' };
  const redirectOf = async (url: string, headers: Record<string, string>) =>
    (await nextConfigAnswer({ url, headers, nextConfig })).headers
      .get('location')
      ?.replace('https://example.com', '') ?? null;

  it('followed in a browser opens the one page, with the token in the fragment', async () => {
    expect(await redirectOf(`/s/${TOKEN}`, NAVIGATION)).toBe(`/open#${TOKEN}`);
    // Next's own matcher puts the query behind the fragment, and the page reads it from either side
    expect([`/open?present=1#${TOKEN}`, `/open#${TOKEN}?present=1`]).toContain(
      await redirectOf(`/s/${TOKEN}?present=1`, NAVIGATION),
    );
  });

  it('is the exchange’s for every other request', async () => {
    for (const headers of [
      DOCUMENT,
      { ...DOCUMENT, 'sec-fetch-dest': 'empty' },
      { ...NAVIGATION, 'user-agent': 'Slackbot-LinkExpanding 1.0' },
    ])
      expect(await redirectOf(`/s/${TOKEN}`, headers)).toBeNull();
    expect(await redirectOf('/s/not-a-token', NAVIGATION)).toBeNull();
    expect(await redirectOf('/s/open', NAVIGATION)).toBeNull();
  });
});
