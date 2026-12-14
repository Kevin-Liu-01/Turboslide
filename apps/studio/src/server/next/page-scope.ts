import { io } from 'next/cache';
import { headers } from 'next/headers';

import { principalStep } from '../auth/middleware';
import { requestIdOf } from '../headers';
import { PAGE_NONCE_HEADER, PAGE_URL_HEADER } from './page-headers';
import { newScope, runInScope } from './request-scope';
import { ensureServerSeams } from './seams';

/**
 * The request scope of a server component's read (docs/REBUILD.md 4.3 items 1 and 9): a page that
 * reads a deck, a listing or the identity facts calls the server function's handler directly
 * inside this scope, so `getRequest()` and `requestIdentity()` below it see the document request.
 *
 * A server component has no `Request`. The proxy (proxy.ts) forwards the document's path and
 * search as `x-turboslide-url` and its nonce as `x-nonce` on the request it passes on, beside
 * the cookie header it may have added the minted identity to, and this function builds a
 * `Request` with those headers. The principal is bound to that `Request` as the handler chain
 * binds it; a page scope never writes a cookie (the proxy did).
 */

export async function pageRequest(): Promise<Request> {
  const incoming = await headers();
  const host = incoming.get('x-forwarded-host') ?? incoming.get('host') ?? 'localhost';
  const proto =
    incoming.get('x-forwarded-proto')?.split(',')[0]?.trim() ??
    (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https');
  const path = incoming.get(PAGE_URL_HEADER) ?? '/';
  return new Request(`${proto}://${host}${path.startsWith('/') ? path : `/${path}`}`, {
    headers: new Headers(incoming),
  });
}

export async function withPageScope<T>(work: () => Promise<T>): Promise<T> {
  /* the identity check reads the clock and the store at request time: no prerender, at build or
     for a prefetch, runs what follows (Next's `io()`; the dev server's prerender check reported
     `Date.now()` in ensurePrincipal without it) */
  await io();
  await ensureServerSeams();
  const request = await pageRequest();
  const pathname = new URL(request.url).pathname;
  await principalStep(request, pathname);
  const nonce = request.headers.get(PAGE_NONCE_HEADER) ?? '';
  const scope = newScope(request, { nonce, requestId: requestIdOf(request), kind: 'page' });
  return runInScope(scope, work);
}
