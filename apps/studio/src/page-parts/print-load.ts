import { cache } from 'react';

import type { Theme } from '@turboslide/viewer/theme';

import { getDeck } from '../server/decks';
import type { DeckPayload } from '../server/decks';
import { withPageScope } from '../server/next/page-scope';

/** True for the store's "not now" answers (packages/store/src/pulse.ts isStoreBusy's words). */
export function isBusyRefusal(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /too many requests|currently not available|failed to fetch blob|fetch failed|network|socket hang up|ECONNRESET|ETIMEDOUT|EAI_AGAIN|did not answer|store is busy/i.test(
    message,
  );
}

/** The pauses before the load's second and third read of a busy store. */
export const PRINT_READ_RETRY_MS: ReadonlyArray<number> = [400, 900];

/**
 * The deck for the print page (docs/archive/rounds/POLISH.md item 83): the same read the viewer
 * makes, with the notes, the skipped slides and a deck in the trash, tried again twice when the
 * store answers "not now" (a 429, a deadline: the polish audit met the refusal on a deck four
 * writes old and the page drew the error card at once), so the preview opens on the head the
 * editor holds; a refusal that stands is the product's page with Reload, never an aborted
 * document. One read per request: the page and its title share it (`cache`).
 */
export const readPrintDeck = cache(
  (
    deckId: string,
    theme: Theme | undefined,
    sleep: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ): Promise<DeckPayload | null> =>
    withPageScope(async () => {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await getDeck({
            data: { deckId, theme, notes: true, includeSkipped: true, includeTrashed: true },
          });
        } catch (error) {
          const wait = PRINT_READ_RETRY_MS[attempt];
          if (wait === undefined || !isBusyRefusal(error)) throw error;
          await sleep(wait);
        }
      }
    }),
);
