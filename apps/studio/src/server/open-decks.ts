import { getCache, waitUntil } from '@vercel/functions';

/**
 * The decks the proxy's document check found open to anyone (docs/rebuild/lane-1.md "The fresh
 * presentation from the cache"). The check (server/document-gate.ts) reads the access record and
 * the manifest's head before the first byte of an /edit, /embed, /present or /print document, and
 * of a /deck one the CDN keeps no copy of (server/page-copy.ts), so a missing or restricted deck answers 404 with the page's own body; on production
 * that read held /deck/gt-brand's first byte 0.38 to 0.75 s behind a prerendered shell the CDN
 * already had (docs/rebuild/feel-after-prod-838ec74.md). A deck whose general access lets anyone
 * read it (`via: 'open'`) answers the check the same way for every caller without a publish
 * token, so the check keeps that answer for `OPEN_DECK_TTL_S` in Vercel's Runtime Cache (shared
 * by the region's instances; an in-memory map on a checkout) and skips the read while it holds.
 *
 * What the entry can get wrong, and for how long: a deck made restricted or deleted within the
 * minute answers this check as open, so the page answers 200 with the You need access page its own
 * `getDeck` draws (the read is authorized there, so no slide reaches the caller) where the check
 * would have answered 404. A share write forgets the entry at once on its region
 * (server/access.ts); another region's entry, or a deletion, ages out.
 */

/** How long an open deck's entry holds, in seconds. */
export const OPEN_DECK_TTL_S = 60;

type VerdictCache = Pick<ReturnType<typeof getCache>, 'get' | 'set' | 'delete'>;

let bound: VerdictCache | null = null;

/** Replaces the Runtime Cache in a test; null restores it. */
export function bindOpenDeckCache(cache: VerdictCache | null): void {
  bound = cache;
}

function verdicts(): VerdictCache {
  return bound ?? getCache({ namespace: 'ts-open-deck' });
}

/** Whether the deck's entry says anyone may read it. A cache that fails answers no. */
export async function isKnownOpen(deckId: string): Promise<boolean> {
  try {
    return (await verdicts().get(deckId)) === true;
  } catch {
    return false;
  }
}

/** Keeps the deck's open answer, after the response where a request context exists. */
export function noteOpen(deckId: string): void {
  settleLater(verdicts().set(deckId, true, { ttl: OPEN_DECK_TTL_S }));
}

/** Forgets the deck's entry (a share write changed who may read it). */
export async function forgetOpen(deckId: string): Promise<void> {
  try {
    await verdicts().delete(deckId);
  } catch {
    // the entry ages out
  }
}

function settleLater(work: Promise<unknown>): void {
  const settled = work.catch(() => undefined);
  try {
    waitUntil(settled);
  } catch {
    // no request context (a checkout, a test): the promise runs on its own
  }
}
