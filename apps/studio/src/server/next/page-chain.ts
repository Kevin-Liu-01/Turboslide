import { DOCS_MISS_URL, isDocsAddress, isDocsPage } from '../../docs/page-urls';
import { validatePresentSearch } from '../../page-parts/present-search';
import { mergeAskStep, principalStep } from '../auth/middleware';
import { scriptHashesFor } from '../csp-hashes';
import { isSecureRequest, mintNonce, requestIdOf, securityHeadersFor } from '../headers';
import { instanceFacts, newRequestTiming, serverTimingValue } from '../server-timing';
import { PAGE_NONCE_HEADER, PAGE_URL_HEADER } from './page-headers';
import { GATE_PASS_HEADER } from './page-paths';
import { ensureServerSeams } from './seams';

/**
 * What a page request needs before Next renders or serves it (docs/REBUILD.md 4.3 items 9, 13, 19
 * and 20), the half of the old request middleware chain (start.ts until lane 1) that a document
 * needs. The proxy (proxy.ts) runs it before the pages it covers, and a deck page's route handler
 * runs it for a deck whose page is not everyone's (server/page-copy.ts). In order:
 *
 * 1. `/present/<id>?screen=1`, the audience form docs/spec/SPEC.md 6.10 gave, is a 307 to
 *    `/deck/<id>?present=1` before any shell (the page repeats it for a client navigation).
 * 2. The principal (`principalStep`, server/auth/middleware.ts): the sealed `__Host-ts_id` is
 *    read or minted for a document load, set on the answer, and added to the request's cookie
 *    header, so the page's scope (server/next/page-scope.ts) reads the same identity on the first
 *    visit.
 * 3. The merge question (`mergeAskStep`): a document load of a page that lists or opens decks
 *    goes to /signin while the browser's merge question is open (HR-SA#2b).
 * 4. The docs miss on a document load of a docs address that names no page (docs/page-urls.ts):
 *    404 with the body of the miss's prerender at DOCS_MISS_URL, read by a second request past
 *    the check, so the answer is one static shell whose scripts the policy admits by their hashes.
 *    The page rendered on request for an unknown address streamed a 200 shell before `notFound()`
 *    and cached the first request's nonce in its HTML (Next's loading.md "Status codes").
 * 5. The deck read check on a document load of a deck page (server/document-gate.ts): a revoked
 *    publish token is the 410 page, and a missing or unreadable deck is 404 with the page's own
 *    body, read by requesting the same address again past the check.
 * 6. The security headers of SPEC-3 8.8 with a nonce minted for this request and the script
 *    policy's hashes for the route (server/csp-hashes.ts), set on the answer; the policy also goes
 *    on the request Next renders, which is where Next reads the nonce it writes on its scripts.
 *    The page reads the nonce and its own address from two request headers
 *    (server/next/page-headers.ts). A published player's address (`?p=`) also carries
 *    `x-robots-tag: noindex` (SPEC-3 6.4).
 */

/**
 * A document load: a browser's navigation by its fetch metadata, or any GET from a client that
 * sends none (curl, an agent, a link checker, a spec's request context), which reads the status
 * the old route loaders answered to every GET: a missing deck is 404 whatever the `accept` header
 * (docs/rebuild/lane-1.md). A browser's own `fetch()` says `empty` and streams the page.
 */
function isDocumentRequest(request: Request): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  /* a client navigation's flight request or a prefetch */
  if (request.headers.get('rsc') !== null || request.headers.get('next-router-prefetch') !== null)
    return false;
  const dest = request.headers.get('sec-fetch-dest');
  if (dest !== null) return dest === 'document' || dest === 'iframe';
  return true;
}

/** The `name=value` pair of a `Set-Cookie` value added to a request's cookie header. */
function withCookie(header: string | null, setCookie: string): string {
  const pair = setCookie.split(';')[0] ?? '';
  const name = pair.slice(0, pair.indexOf('='));
  const kept = (header ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part !== '' && !part.startsWith(`${name}=`));
  return [...kept, pair].join('; ');
}

/** The header Vercel's Trusted Sources reads an OIDC token from (Deployment Protection). */
const TRUSTED_OIDC_HEADER = 'x-vercel-trusted-oidc-idp-token';

/** The headers Next's page reads the request's address, nonce and policy from. */
export function pageRequestHeaders(
  base: Headers,
  page: { address: string; nonce: string; policy: string | undefined },
): Headers {
  const headers = new Headers(base);
  headers.set(PAGE_URL_HEADER, page.address);
  headers.set(PAGE_NONCE_HEADER, page.nonce);
  if (page.policy !== undefined) headers.set('content-security-policy', page.policy);
  return headers;
}

/**
 * The page Next answers at an address of this deployment, past the checks and the rewrites. A
 * preview sits behind Vercel Authentication, which refused this second request to the deployment's
 * own address: the held preview of bdcd4f3b5 answered a missing deck with a sign-in redirect and
 * no access page (docs/rebuild/lane-1.md, "The held preview"). The function's own OIDC token (the
 * `x-vercel-oidc-token` Vercel adds to the function's request, else `VERCEL_OIDC_TOKEN`) is a
 * trusted source for its project's previews, so the request carries it in the header Trusted
 * Sources reads. The token goes only to this deployment's own address.
 */
export async function fetchPage(request: Request, target: URL, sent: Headers): Promise<Response> {
  const headers = new Headers(sent);
  headers.set(GATE_PASS_HEADER, '1');
  const oidc = request.headers.get('x-vercel-oidc-token') ?? process.env.VERCEL_OIDC_TOKEN ?? '';
  if (oidc !== '' && !headers.has(TRUSTED_OIDC_HEADER)) headers.set(TRUSTED_OIDC_HEADER, oidc);
  const page = await fetch(target, { headers, redirect: 'manual' });
  const answered = new Headers(page.headers);
  /* fetch decoded the body, so its length and coding no longer describe it */
  for (const name of ['content-encoding', 'content-length', 'transfer-encoding'])
    answered.delete(name);
  return new Response(page.body, { status: page.status, headers: answered });
}

/** The same page as this caller's own answer, kept by no cache. */
export function ownAnswer(request: Request, page: Response, status = page.status): Response {
  const headers = new Headers(page.headers);
  if (status === 404) headers.delete('location');
  headers.set('cache-control', 'private, no-store');
  return new Response(request.method === 'HEAD' ? null : page.body, { status, headers });
}

/**
 * Runs the chain. `url` is the page's public address, and `pass` answers with the page itself
 * from the headers it is given: the proxy hands the request on, a route handler reads the page.
 */
export async function pageChain(
  request: Request,
  url: URL,
  pass: (forwarded: Headers) => Response | Promise<Response>,
): Promise<Response> {
  await ensureServerSeams();
  const pathname = url.pathname;
  const nonce = mintNonce();
  const requestId = requestIdOf(request);
  const headers: Record<string, string> = {
    ...securityHeadersFor(pathname, {
      nonce,
      requestId,
      secure: isSecureRequest(request),
      hashes: scriptHashesFor(pathname),
    }),
    'server-timing': serverTimingValue(newRequestTiming(), instanceFacts()),
  };
  if (/^\/(?:deck|embed)\//i.test(pathname) && url.searchParams.has('p'))
    headers['x-robots-tag'] = 'noindex';
  let cookie: string | null = null;
  const finish = (response: Response): Response => {
    for (const [name, value] of Object.entries(headers))
      if (!response.headers.has(name)) response.headers.set(name, value);
    if (cookie !== null) response.headers.append('set-cookie', cookie);
    return response;
  };
  const redirect = (target: URL, status: 307 | 308): Response =>
    finish(new Response(null, { status, headers: { location: target.toString() } }));

  /* the trailing slash redirect is the proxy's (next.config.ts `skipTrailingSlashRedirect`), so it
     carries the page headers: Next's own 308 runs before the proxy and the header rules and
     answered /home/ with none on the held preview of bdcd4f3b5. The target is an absolute plain
     URL: Next's proxy adapter parses the location as a URL (a relative one answered 500), and a
     clone of `nextUrl` keeps the request's trailing slash flag and wrote the slash back. */
  if (pathname.length > 1 && pathname.endsWith('/'))
    return redirect(
      new URL(`${pathname.replace(/\/+$/, '') || '/'}${url.search}`, request.url),
      308,
    );

  const present = /^\/present\/([^/]+)\/?$/i.exec(pathname);
  if (present !== null) {
    const search = validatePresentSearch(Object.fromEntries(url.searchParams));
    if (search.screen === 1) {
      const target = new URL(`/deck/${present[1] ?? ''}`, request.url);
      target.searchParams.set('present', '1');
      if (search.agent === 1) target.searchParams.set('agent', '1');
      return redirect(target, 307);
    }
  }

  cookie = await principalStep(request, pathname);
  const asked = await mergeAskStep(request, pathname);
  if (asked !== null) return finish(asked);

  const forwarded = pageRequestHeaders(request.headers, {
    address: `${pathname}${url.search}`,
    nonce,
    policy: headers['content-security-policy'] ?? headers['content-security-policy-report-only'],
  });
  if (cookie !== null) forwarded.set('cookie', withCookie(forwarded.get('cookie'), cookie));

  if (isDocumentRequest(request) && request.headers.get(GATE_PASS_HEADER) === null) {
    const missing = async (target: URL) =>
      finish(ownAnswer(request, await fetchPage(request, target, forwarded), 404));
    if (isDocsAddress(pathname) && !isDocsPage(pathname))
      return missing(new URL(DOCS_MISS_URL, request.url));
    const { documentGate } = await import('../document-gate');
    const gate = await documentGate(request, { nonce, requestId });
    if (gate === 'missing') return missing(url);
    if (gate !== null) return finish(gate);
  }
  return finish(await pass(forwarded));
}
