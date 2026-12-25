import { deckStanding } from './decks';
import { newScope, runInScope } from './next/request-scope';
import { isKnownOpen, noteOpen } from './open-decks';
import { PUBLISH_TOKEN_PATTERN, publishedPlayerGate } from './published';

/**
 * The deck read check the proxy runs on a document load of a deck page (docs/REBUILD.md 4.3 item
 * 20). With Cache Components the prerendered shell starts the answer, so a page's own
 * `notFound()` streams the You need access page under a 200. The check answers first:
 *
 * - a published player address (`/deck/<id>?p=` or `/embed/<id>?p=`) whose token was revoked is
 *   the 410 page (SPEC-3 6.4; server/published.ts), as the old route's GET handler answered;
 * - a deck the request may not read, or one that does not exist, is `missing`: the proxy answers
 *   404 with the page's own body (proxy.ts), the one answer for both, so a stranger learns
 *   nothing (H3, DATA-1).
 *
 * The read is `deckStanding` (server/decks.ts), the authorize cell and the manifest's head, inside a
 * request scope over the proxy's `Request`, to which `principalStep` bound the principal. A deck
 * open to anyone keeps that answer for a minute (server/open-decks.ts), so its next documents
 * skip the read; a request with a publish token always reads. A client navigation is not
 * checked: the page streams the same page.
 */

/** The deck pages the check covers, with the deck id as the second segment. */
const GATED_PAGE = /^\/(edit|deck|embed|present|print)\/([^/]+)\/?$/i;

/** A deck id, as the deck reads' validators take it (server/decks.ts). */
const DECK_ID = /^[a-z0-9][a-z0-9-]*$/i;

export type GateFacts = { nonce: string; requestId: string };

/** The deck page a path names, or null. */
function gatedPage(pathname: string): { page: string; deckId: string } | null {
  const match = GATED_PAGE.exec(pathname);
  if (match === null) return null;
  try {
    return { page: (match[1] ?? '').toLowerCase(), deckId: decodeURIComponent(match[2] ?? '') };
  } catch {
    return null;
  }
}

/**
 * The 410 answer of a revoked token, `missing` for a deck the request cannot read, or null to let
 * the page answer. A read that fails for another reason lets the page answer and report it.
 */
export async function documentGate(
  request: Request,
  facts: GateFacts,
): Promise<Response | 'missing' | null> {
  const url = new URL(request.url);
  const gated = gatedPage(url.pathname);
  if (gated === null) return null;
  const token = url.searchParams.get('p');
  const publishToken =
    (gated.page === 'deck' || gated.page === 'embed') &&
    token !== null &&
    PUBLISH_TOKEN_PATTERN.test(token)
      ? token
      : undefined;
  if (publishToken !== undefined) {
    const gone = await publishedPlayerGate(request, gated.deckId);
    if (gone !== null) return gone;
  }
  /* no deck has an id that is not a slug (`deckRevision`'s validator) */
  if (!DECK_ID.test(gated.deckId)) return 'missing';
  if (publishToken === undefined && (await isKnownOpen(gated.deckId))) return null;
  const scope = newScope(request, { ...facts, kind: 'page' });
  try {
    const standing = await runInScope(scope, () =>
      deckStanding({
        deckId: gated.deckId,
        ...(publishToken === undefined ? {} : { publishToken }),
      }),
    );
    if (standing === null) return 'missing';
    if (publishToken === undefined && standing.via === 'open') noteOpen(gated.deckId);
    return null;
  } catch {
    return null;
  }
}
