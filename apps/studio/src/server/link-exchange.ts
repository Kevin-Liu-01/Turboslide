import type { LinkGrant } from '@turboslide/identity/access';

import { noteLinkGrant } from './access';
import { identityRuntime, mergeAskLocation, requestIdentity } from './auth/identity';
import {
  exchangeShareToken,
  fileLinkLookup,
  grantShareLink,
  notNavigationSentence,
} from './auth/links';
import type { IdentityRuntime } from './auth/identity';
import type { ExchangeDeps, ExchangeOutcome } from './auth/links';
import { studioSessionSecret } from './auth/middleware';
import { linkGrantSetCookie } from './auth/session';
import { COOKIES_NEEDED, LINK_REFUSED, NOT_AVAILABLE } from '../page-parts/link-words';
import { deckDir, ensureDecks } from './root';
import { keepLinkDoorLater } from './shared-copy';
import { EXCHANGE_HEADERS } from './static-headers';
import { inTrash } from './trash-state';

/**
 * The two addresses that turn a share link's token into a grant (gslides-parity SPEC-3 0.13, 0.15,
 * 6.4). Both run one exchange (auth/links.ts `grantShareLink`): a fresh lookup of the token's hash,
 * the grant on the principal record and on its deck index, the cookie that carries the grant for
 * two minutes, and the landing, which holds no token.
 *
 * - `POST /s/open` is the opening page's (page-parts/open-page.tsx; docs/SPEED.md "Decks shared by
 *   link"), which a browser's navigation to `/s/<token>` is sent to before any function runs. The
 *   token is in the body, and the CSRF rule of the `/s/` paths admits this origin alone.
 * - `GET /s/<token>` serves every other request: a browser without fetch metadata, a link card's
 *   reader, a script that navigates. It answers a redirect, or a small page in the studio's words.
 */

type Exchanged<T extends ExchangeOutcome = ExchangeOutcome> = { outcome: T; cookies: string[] };

/** Runs an exchange for the request's own identity, and names the cookies its answer sets. */
async function exchanged<T extends ExchangeOutcome>(
  request: Request,
  run: (deps: ExchangeDeps) => Promise<T>,
): Promise<Exchanged<T>> {
  const runtime = identityRuntime();
  const identity = await requestIdentity(request, runtime);
  // a checkout without the access store's index reads the record file of every deck
  const lookup =
    runtime.hooks.findShareLink ??
    fileLinkLookup(async () =>
      (await (await ensureDecks()).list({ includeTrashed: true })).map((head) => ({
        deckId: head.id,
        dir: deckDir(head.id),
      })),
    );
  const outcome = await run({
    runtime,
    identity,
    // a link to a deck in the trash does not open, and works again once the deck is restored
    lookup: async (hash, options) => {
      const hit = await lookup(hash, options);
      return hit !== null && (await inTrash(hit.deckId)) ? null : hit;
    },
    noteGrant: noteLinkGrant,
  });
  const cookies = identity.minted?.setCookie === undefined ? [] : [identity.minted.setCookie];
  if (outcome.kind === 'redirect') {
    // the landing's requests run on instances whose stores have not seen the grant yet
    // (auth/session.ts, the link grant cookie)
    if (identity.principalId !== null)
      cookies.push(
        await linkGrantSetCookie(
          request,
          identity.principalId,
          outcome.grant,
          studioSessionSecret(),
        ),
      );
    keepLinkDoorLater(outcome.grant.deckId);
  }
  return { outcome, cookies };
}

/**
 * The Present link of the Share dialog (docs/FOCUS.md 2.7, the row `share.copy-present-link`): a
 * viewer link with `?present=1` on its address lands on the show at `/deck/<id>?present=1`. A
 * commenter's or an editor's link lands in the editor whatever its address carried.
 */
function landing(location: string, grant: LinkGrant, present: boolean): string {
  return present && grant.role === 'viewer' ? `/deck/${grant.deckId}?present=1` : location;
}

function answer(body: BodyInit | null, status: number, type: string, cookies: string[]): Response {
  const headers = new Headers({ 'content-type': type, ...EXCHANGE_HEADERS });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(body, { status, headers });
}

const JSON_TYPE = 'application/json; charset=utf-8';

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A small server rendered page in the studio's words; the You need access component is B6's. */
function page(sentence: string, status: number, cookies: string[]): Response {
  const title = LINK_REFUSED;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font-family: Inter, system-ui, sans-serif; margin: 0; padding: 48px 24px; color: #070707; background: #ffffff;"><main class="ts-access-page" style="max-width: 520px; margin: 0 auto;"><h1 style="font-size: 20px; font-weight: 500; margin: 0 0 12px;">${escapeHtml(title)}</h1><p style="margin: 0 0 16px;">${escapeHtml(sentence)}</p><p style="margin: 0;"><a href="/decks">Your presentations</a></p></main></body></html>`;
  return answer(html, status, 'text/html; charset=utf-8', cookies);
}

/** `GET /s/<token>`. */
export async function followShareLink(request: Request, token: string): Promise<Response> {
  const { outcome, cookies } = await exchanged(request, (deps) =>
    exchangeShareToken(token, request, deps),
  );
  switch (outcome.kind) {
    case 'redirect': {
      const present = new URL(request.url).searchParams.get('present') === '1';
      const headers = new Headers({
        location: landing(outcome.location, outcome.grant, present),
        ...EXCHANGE_HEADERS,
      });
      for (const cookie of cookies) headers.append('set-cookie', cookie);
      return new Response(null, { status: 303, headers });
    }
    case 'not_navigation':
      return answer(
        JSON.stringify({
          error: {
            name: 'Error',
            status: 403,
            code: 'forbidden',
            message: notNavigationSentence(request),
          },
        }),
        403,
        JSON_TYPE,
        [],
      );
    case 'no_cookie':
      return page(COOKIES_NEEDED, 403, cookies);
    case 'not_found':
      return page(NOT_AVAILABLE, 404, cookies);
  }
}

/** What `POST /s/open` answers: where the link leads, or why it does not open. */
export type LinkOpened = { deckId: string; location: string } | { refused: string };

/** The page a signed in person's browser goes to first while its merge question is open. */
export async function askedFirst(
  runtime: IdentityRuntime,
  request: Request,
  location: string,
): Promise<string | null> {
  const headers = new Headers(request.headers);
  headers.set('sec-fetch-dest', 'document');
  const url = new URL(location, request.url);
  return mergeAskLocation(runtime, new Request(url, { headers }), url.pathname).catch(() => null);
}

/** `POST /s/open` with `{ token, present }`. */
export async function openShareLink(request: Request): Promise<Response> {
  const json = (request.headers.get('content-type') ?? '').startsWith('application/json');
  const body: unknown = json ? await request.json().catch(() => null) : null;
  const field = (name: string): unknown =>
    typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined;
  const token = field('token');
  const { outcome, cookies } = await exchanged(request, (deps) =>
    grantShareLink(typeof token === 'string' ? token : '', deps),
  );
  const say = (opened: LinkOpened, status: number) =>
    answer(JSON.stringify(opened), status, JSON_TYPE, cookies);
  if (outcome.kind === 'no_cookie') return say({ refused: COOKIES_NEEDED }, 403);
  if (outcome.kind === 'not_found') return say({ refused: NOT_AVAILABLE }, 404);
  const location = landing(outcome.location, outcome.grant, field('present') === true);
  return say(
    {
      deckId: outcome.grant.deckId,
      location: (await askedFirst(identityRuntime(), request, location)) ?? location,
    },
    200,
  );
}
