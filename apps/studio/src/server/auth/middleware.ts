// The request step that mints the identity cookie on the first request (gslides-parity SPEC-3
// 7.1): `principalStep()` runs first in the request chain of every route handler and server
// function (server/next/route.ts) and in the proxy for a document (proxy.ts), ahead of the CSRF
// check (b3.md request R3). It reads the cookie, mints one when the request carries none and no
// bearer, and answers the `Set-Cookie` value the caller writes on whatever response the handler
// returns, on a document load or a server function alone (`mintsIdentityCookie`, hardening PS#9).
// Routes and server functions read the principal through room.ts `requestIdentity`
// (authorize.ts `requestContext` for the server functions), which takes the principal bound here
// before the cookie; nothing is put on the request context.
import { SERVER_FN_PREFIX } from '../next/server-fn-path';
import { serializeCookie } from '../next/request-scope';
import { stateDir } from '../root';
import { sessionSecret } from './secret.ts';
import {
  ANON_COOKIE,
  ANON_COOKIE_MAX_AGE_S,
  bindRequestPrincipal,
  ensurePrincipal,
} from './session.ts';

/** `POST /s/open` (server/link-exchange.ts). */
const LINK_EXCHANGE = '/s/open';

let cached: string | undefined;

/** The process wide session secret, resolved once (secret.ts says where it comes from). */
export function studioSessionSecret(): string {
  if (cached === undefined) {
    const hosted = process.env.VERCEL !== undefined && process.env.VERCEL !== '';
    cached = sessionSecret(process.env, hosted ? undefined : stateDir()).secret;
  }
  return cached;
}

/**
 * True when a request that carries no identity cookie gets one minted (hardening PS#9, PERF-14):
 * a server function (`/api/s/<name>`), the opening page's exchange of a share link, whose grant is
 * the new identity's, and a document load, which every other browser visit starts with.
 * A document load is `sec-fetch-dest: document` or `iframe` (the embed), or, from a client that
 * sends no fetch metadata, a GET or HEAD that accepts HTML. Every other request (an API route, a
 * file, a contract such as `/llms.txt` read by an agent or a CDN) is answered with a principal
 * of its own for that request alone and no cookie, so the CDN can keep a public answer, which
 * it never stores beside a Set-Cookie.
 */
export function mintsIdentityCookie(request: Request, pathname: string): boolean {
  if (pathname.startsWith(SERVER_FN_PREFIX) || pathname === LINK_EXCHANGE) return true;
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const dest = request.headers.get('sec-fetch-dest');
  if (dest !== null) return dest === 'document' || dest === 'iframe';
  return (request.headers.get('accept') ?? '').includes('text/html');
}

/**
 * The principal of one request: a bearer is primed, the sealed identity is read or minted and
 * bound to the `Request`, and the answer is the `Set-Cookie` value to send when the request is
 * one that receives the cookie, else null.
 */
export async function principalStep(request: Request, pathname: string): Promise<string | null> {
  // a request with a bearer: the key is read by its hash before the routes' synchronous checks
  // when this instance has not read it within KEY_CACHE_MS (HR-SA#6, AUTH-5; auth/tokens.ts)
  if (request.headers.get('authorization') !== null) await primeBearer(request);
  const ensured = await ensurePrincipal(request, studioSessionSecret());
  if (ensured !== null) bindRequestPrincipal(request, ensured);
  // a minted id, or an id whose seal is older than 30 days and is re-sealed (HR-SA#9, AUTH-10)
  if (!ensured?.setCookie || !mintsIdentityCookie(request, pathname)) return null;
  const value = ensured.setCookie.split(';')[0]?.slice(ensured.cookieName.length + 1) ?? '';
  return serializeCookie(ensured.cookieName, decodeURIComponent(value), {
    path: '/',
    maxAge: ANON_COOKIE_MAX_AGE_S,
    httpOnly: true,
    sameSite: 'lax',
    secure: ensured.cookieName === ANON_COOKIE,
  });
}

/**
 * The merge question before the pages that list or open decks (HR-SA#2b; verifier pass 2,
 * regression finding 1): a document load of such a page by a signed in browser whose decks made
 * before the sign in wait for an answer goes to /signin with the page as `next` (307), where the
 * question is asked; the answer returns to the page. A runtime that cannot answer lets the
 * request through, as an unanswered store does in `linkOrAsk`.
 */
/**
 * Primes the identity runtime's key store for the request's bearer (HR-SA#6). The runtime loads
 * here, as mergeAskMiddleware loads it, so identity.ts stays out of this module's graph; a store
 * that cannot be read leaves the request to the routes, which refuse an unread key.
 */
async function primeBearer(request: Request): Promise<void> {
  try {
    const [{ identityRuntime }, { bearerToken }] = await Promise.all([
      import('./identity.ts'),
      import('@turboslide/agent/http/auth'),
    ]);
    const bearer = bearerToken(request);
    if (bearer !== undefined && bearer !== '') await identityRuntime().keys.prime(bearer);
  } catch {
    // the routes answer the request as they would with a cold store
  }
}

/** The merge question's redirect for one request, or null when it asks nothing. */
export async function mergeAskStep(request: Request, pathname: string): Promise<Response | null> {
  let location: string | null = null;
  try {
    // the runtime's module loads with the first request: room.ts and authorize.ts import this
    // file for the session secret, and identity.ts stays out of their graph
    const { identityRuntime, mergeAskLocation } = await import('./identity.ts');
    location = await mergeAskLocation(identityRuntime(), request, pathname);
  } catch {
    location = null;
  }
  if (location === null) return null;
  return new Response(null, {
    status: 307,
    headers: { location, 'cache-control': 'no-store' },
  });
}
