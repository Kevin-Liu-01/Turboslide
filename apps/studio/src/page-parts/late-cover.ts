/**
 * The cover that lands after the list has opened. Leaving a deck right after typing opens /decks
 * before the save's render is stored, and the render route answers with the picture it has: the
 * one from before the edit, marked `x-turboslide-fresh: 0` (server/thumbs.ts). An `<img>` cannot
 * read that header, so the page looks it up for a deck edited just now (deck-card-parts.tsx) and
 * asks again until the current picture is there.
 */

/** The waits between the asks for a deck edited just now, shared with a card that has no picture. */
export const FRESH_ASKS_MS = [1500, 3000, 6000, 12_000];

type Ask = (url: string, init?: RequestInit) => Promise<Response>;

/** One look per picture in a page's life, shared by every card that draws it (the cover, the dock). */
const looks = new Map<string, Promise<string | null>>();

async function isCurrent(ask: Ask, url: string, init?: RequestInit): Promise<boolean> {
  try {
    const answer = await ask(url, init);
    return answer.status === 200 && answer.headers.get('x-turboslide-fresh') === '1';
  } catch {
    return false;
  }
}

/**
 * What to add to `base` to draw the current picture, once it is there; null when the drawn one is
 * current already or no newer one came. A current answer is kept by the browser and an older one
 * is not, so the first look reads the browser's cache alone and a current cover costs no request.
 */
export function lateCover(
  base: string,
  drawn: string,
  options: { ask?: Ask; wait?: (ms: number) => Promise<void> } = {},
): Promise<string | null> {
  const known = looks.get(base);
  if (known !== undefined) return known;
  const ask = options.ask ?? ((url, init) => fetch(url, init));
  const wait = options.wait ?? ((ms) => new Promise<void>((done) => setTimeout(done, ms)));
  const look = (async () => {
    if (await isCurrent(ask, drawn, { cache: 'only-if-cached', mode: 'same-origin' })) return null;
    for (const ms of FRESH_ASKS_MS) {
      await wait(ms);
      // a name of its own, so no cache answers it with an older ask's picture
      const added = `&retry=${crypto.randomUUID().slice(0, 8)}`;
      if (await isCurrent(ask, `${base}${added}`)) return added;
    }
    return null;
  })();
  looks.set(base, look);
  return look;
}
