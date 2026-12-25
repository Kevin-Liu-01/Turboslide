import { isDocsPage } from '../docs/page-urls';
import { hashSource, scriptHashesFor } from './csp-hashes';
import { isSecureRequest, mintNonce, securityHeadersFor } from './headers';
import { fetchPage, ownAnswer, pageChain, pageRequestHeaders } from './next/page-chain';
import { ensureServerSeams } from './next/seams';
import { copyHeaders, mayShare } from './shared-copy';

/**
 * The documents the CDN keeps (docs/SPEED.md step 1): the viewer of a deck anyone may open, one
 * copy for everybody until a write to the deck deletes it, and the docs pages, one copy per
 * deployment. The next open is answered without a function.
 *
 * A copy is the page a stranger gets. It is read with no cookie and no bearer, carries no cookie
 * and asks no merge question. The viewer's payload is the same for every reader of an open deck
 * (page-parts/deck-view.ts asks for neither the notes nor the skipped slides), so its owner loses
 * nothing. Any other deck runs the ordinary page chain for its caller and is kept by no cache.
 *
 * The record and the trash stamp are read from the store before and after the page is
 * (`mayShare`), so a deck restricted while its page was being drawn is not kept.
 */

/**
 * The viewer's root (page-parts/deck-page.tsx), which the page writes only for a deck it could
 * read. A deck id cannot hold the quote or the equals sign, so no address can write it.
 */
const VIEWER_MARK = 'class="ts-deckview"';

/**
 * The hash sources of the scripts Next wrote into a page for this request. Each one carries the
 * request's nonce, a random value nothing in the deck can know, so a script a deck smuggled into
 * its markup is not in the list and stays refused, as it is under a policy that names the nonce.
 */
export function noncedScriptHashes(html: string, nonce: string): string[] {
  const hashes = new Set<string>();
  for (const [, attributes = '', text = ''] of html.matchAll(
    /<script\b([^>]*)>([\s\S]*?)<\/script>/gi,
  ))
    if (attributes.includes(` nonce="${nonce}"`) && !/\ssrc\s*=/i.test(attributes))
      hashes.add(hashSource(text));
  return [...hashes];
}

/** The copy's headers: the page's own type and preloads, the policy by hashes, the cache rules. */
function copyOf(
  request: Request,
  url: URL,
  page: Response,
  body: BodyInit | null,
  copy: { deckId: string | null; hashes: readonly string[] },
): Response {
  const headers = new Headers({
    ...securityHeadersFor(url.pathname, { secure: isSecureRequest(request), hashes: copy.hashes }),
    ...copyHeaders(copy.deckId),
    vary: 'rsc, x-turboslide-gate',
  });
  for (const name of ['content-type', 'link']) {
    const value = page.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers });
}

/** The page's public address and the request at it: a rewrite brought the request here. */
function publicRequest(request: Request, pathname: string): { asked: Request; url: URL } {
  const url = new URL(request.url);
  url.pathname = pathname;
  return { url, asked: new Request(url, { method: request.method, headers: request.headers }) };
}

/** A stranger's request for a page: nothing of the caller, whose copy this will not be. */
const STRANGER = new Headers({ accept: 'text/html', 'user-agent': 'Mozilla/5.0 turboslide-copy' });

async function sharedDeckPage(
  request: Request,
  url: URL,
  deckId: string,
): Promise<Response | null> {
  if (!(await mayShare(deckId))) return null;
  const nonce = mintNonce();
  const shell = scriptHashesFor(url.pathname);
  const facts = { secure: isSecureRequest(request), hashes: shell };
  const page = await fetchPage(
    request,
    url,
    pageRequestHeaders(STRANGER, {
      address: `${url.pathname}${url.search}`,
      nonce,
      policy: securityHeadersFor(url.pathname, { ...facts, nonce })['content-security-policy'],
    }),
  );
  const html = await page.text();
  if (page.status !== 200 || !html.includes(VIEWER_MARK) || !(await mayShare(deckId))) return null;
  return copyOf(request, url, page, html, {
    deckId,
    hashes: [...new Set([...shell, ...noncedScriptHashes(html, nonce)])],
  });
}

/** `/deck/<id>` as a document: everyone's copy, or the caller's own page. */
export async function deckDocument(request: Request, deckId: string): Promise<Response> {
  await ensureServerSeams();
  const { asked, url } = publicRequest(request, `/deck/${deckId}`);
  return (
    (await sharedDeckPage(asked, url, deckId)) ??
    pageChain(asked, url, async (forwarded) =>
      ownAnswer(asked, await fetchPage(asked, url, forwarded)),
    )
  );
}

/** A docs page as a document: its prerendered shell, or the chain's 404 where no page is. */
export async function docsDocument(request: Request, path: readonly string[]): Promise<Response> {
  const { asked, url } = publicRequest(request, ['/docs', ...path].join('/'));
  if (isDocsPage(url.pathname)) {
    const page = await fetchPage(asked, url, STRANGER);
    if (page.status === 200)
      return copyOf(asked, url, page, page.body, {
        deckId: null,
        hashes: scriptHashesFor(url.pathname),
      });
  }
  return pageChain(asked, url, async (forwarded) =>
    ownAnswer(asked, await fetchPage(asked, url, forwarded)),
  );
}
