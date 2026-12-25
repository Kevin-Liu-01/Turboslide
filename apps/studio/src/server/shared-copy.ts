import { dangerouslyDeleteByTag, waitUntil } from '@vercel/functions';
import { isTrashed } from '@turboslide/schema/deck';
import type { DeckDocument } from '@turboslide/schema/deck';
import type { HostedDecks } from '@turboslide/store/hosted';
import type { AccessStore } from '@turboslide/store/access-store';
import type { DeckStore } from '@turboslide/store/store';

import { forgetTrashState } from './trash-state';

/**
 * The copies Vercel's CDN keeps of what a stranger may read of a deck (docs/SPEED.md step 1): the
 * viewer's document (server/page-copy.ts) and the answer with its other slides (server/decks.ts
 * `getDeckSlides`). A copy answers without a function, so it holds until something deletes it:
 *
 * - every copy carries the deck's tag, and the write that could make it wrong deletes the tag. An
 *   access record's write, a move to the trash and a deletion delete it before and after the
 *   write (`purgedWrite`); a commit deletes it after (`purgingDecks`);
 * - `purgedWrite` refuses the write when the first delete fails, so a deck is never stored as
 *   restricted, trashed or deleted while a copy of it may stand;
 * - an answer that was being made while the write landed is deleted once more `LATE_PURGE_MS`
 *   later, and its maker reads the record again before it answers (`mayShare`'s callers);
 * - `COPY_MAX_AGE_S` ends a copy that a write outside this deployment made wrong (a script on the
 *   Blob store).
 *
 * The realtime Worker keeps one more copy, the first slide a share link shows before the server
 * answers (server/link-doors.ts). `purgedWrite` closes it before the write under the same rule, a
 * commit draws it again, and it is made again after the write for the links that are still live.
 *
 * The CDN keys a copy by its address and its deployment and scopes a tag to the project and the
 * environment, so a preview's write deletes a preview's copies alone.
 */

/** A browser asks the CDN again on every load; only the CDN keeps the copy. */
const BROWSER_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

/** How long the CDN may keep a deck's copy, in seconds. */
export const COPY_MAX_AGE_S = 86_400;

/** The same for a page of the build's: the CDN keys it by the deployment, which never changes. */
export const BUILT_MAX_AGE_S = 31_536_000;

/** On every deck copy, for a change that reaches all of them (the `htmlBlocks` switch). */
const EVERY_DECK_TAG = 'turboslide-decks';

/** When a write's last delete runs, after the answers that were being made when it landed. */
export const LATE_PURGE_MS = 5_000;

/** A purge past the plan's rate (200 a second) is refused with a 429 and tried again. */
const PURGE_ATTEMPTS = 3;
const PURGE_RETRY_MS = 200;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function deckTag(deckId: string): string {
  return `turboslide-deck-${deckId}`;
}

/** The cache headers of a copy: a deck's, tagged, or a page of the build's, which never changes. */
export function copyHeaders(deckId: string | null): Record<string, string> {
  return {
    'cache-control': BROWSER_CACHE_CONTROL,
    'vercel-cdn-cache-control': `max-age=${deckId === null ? BUILT_MAX_AGE_S : COPY_MAX_AGE_S}`,
    ...(deckId === null ? {} : { 'vercel-cache-tag': `${deckTag(deckId)},${EVERY_DECK_TAG}` }),
  };
}

const onVercel = (): boolean => process.env.VERCEL !== undefined && process.env.VERCEL !== '';

/**
 * Whether this request can delete copies: `dangerouslyDeleteByTag` resolves without doing
 * anything when the platform's request context carries no purge API, so its absence is read here.
 */
function canPurge(): boolean {
  const context: unknown = Reflect.get(globalThis, Symbol.for('@vercel/request-context'));
  if (typeof context !== 'object' || context === null) return false;
  const get: unknown = Reflect.get(context, 'get');
  const current: unknown = typeof get === 'function' ? get.call(context) : null;
  return (
    typeof current === 'object' &&
    current !== null &&
    typeof Reflect.get(current, 'purge') === 'object' &&
    Reflect.get(current, 'purge') !== null
  );
}

/** Deletes the copies under a tag. Rejects when the CDN did not confirm it; nothing off Vercel. */
async function purge(tag: string): Promise<void> {
  if (!onVercel()) return;
  if (!canPurge()) throw new Error('this request has no way to delete CDN copies');
  for (let attempt = 1; ; attempt += 1) {
    try {
      await dangerouslyDeleteByTag(tag);
      return;
    } catch (error) {
      if (attempt === PURGE_ATTEMPTS) throw error;
      await pause(PURGE_RETRY_MS * attempt);
    }
  }
}

/** Logs a failed step of work that runs past the answer. */
const logged =
  (what: string) =>
  (error: unknown): void => {
    console.error(
      `turboslide shared copy: ${what}: ${error instanceof Error ? error.message : String(error)}`,
    );
  };

/** Runs work past the answer. */
function later(work: Promise<void>): void {
  try {
    waitUntil(work);
  } catch {
    // no request context: the promise runs on its own
  }
}

/** Deletes the copies under a tag after each wait, past the answer; a failure is logged. */
function purgeLater(tag: string, waits: readonly number[]): void {
  if (!onVercel()) return;
  later(
    (async () => {
      for (const wait of waits) {
        await pause(wait);
        await purge(tag).catch(logged(`the copies under ${tag} were not deleted`));
      }
    })(),
  );
}

/** Makes the deck's link view past the answer, after `before`. */
export function keepLinkDoorLater(deckId: string, before?: () => Promise<void>): void {
  later(
    (async () => {
      const { keepLinkDoor } = await import('./link-doors');
      await before?.();
      await keepLinkDoor(deckId);
    })().catch(logged(`no link view was made of ${deckId}`)),
  );
}

/** Draws the deck's link view again past the answer to a commit, twice before it gives up. */
function redrawLater(deckId: string, document: DeckDocument): void {
  later(
    (async () => {
      const { redrawLinkView } = await import('./link-doors');
      const redraw = () => redrawLinkView(deckId, document);
      await redraw().catch(() => pause(LATE_PURGE_MS).then(redraw));
    })().catch(logged(`the link view of ${deckId} shows an older slide`)),
  );
}

/**
 * Runs a write that may end a stranger's right to read the deck: the copies go first, and a
 * delete that fails refuses the write. The CDN's go again before the write answers, since one may
 * have been made between the two; the Worker takes no view while the write's hold stands. A write
 * that throws may still have been stored, so its hold is left to end by itself.
 */
export async function purgedWrite<T>(deckId: string, write: () => Promise<T>): Promise<T> {
  const tag = deckTag(deckId);
  const { closeLinkDoors } = await import('./link-doors');
  const [lift] = await Promise.all([closeLinkDoors(deckId), purge(tag)]);
  const result = await write();
  const deleted = await purge(tag).then(
    () => true,
    () => false,
  );
  purgeLater(tag, deleted ? [LATE_PURGE_MS] : [0, LATE_PURGE_MS]);
  keepLinkDoorLater(deckId, lift);
  return result;
}

/**
 * Every deck's copies go, for a change to how all of them are drawn. They go again after the
 * other instances have read the change (server/flags.ts keeps a switch for 5 s).
 */
export async function purgeEveryDeck(): Promise<void> {
  const { endLinkViews } = await import('./link-doors');
  purgeLater(EVERY_DECK_TAG, [LATE_PURGE_MS, LATE_PURGE_MS * 2]);
  later(
    pause(LATE_PURGE_MS * 2)
      .then(endLinkViews)
      .catch(logged('the link views were not ended')),
  );
  await Promise.all([endLinkViews(), purge(EVERY_DECK_TAG)]);
}

/**
 * The access store with the purge around every write. A record written where none was is a new
 * deck's, which has no copy, unless the deck is open without a record (the seed deck).
 */
export function purgingAccess<TStore extends AccessStore>(
  store: TStore,
  openWithoutRecord: (deckId: string) => boolean,
): TStore {
  return {
    ...store,
    write: (deckId, record, options) =>
      options?.ifMatch === null && !openWithoutRecord(deckId)
        ? store.write(deckId, record, options)
        : purgedWrite(deckId, () => store.write(deckId, record, options)),
  };
}

/**
 * What a trash or a restore changes for the people a link brought (docs/security.md 15): this
 * instance reads the stamp again, and a deck that went to the trash stops answering the proxy as
 * open and asks its open tabs to prove their right again. The stamp is stored by then, so a step
 * that fails is logged and the tab's next request is refused.
 */
async function closedToLinks(deckId: string): Promise<void> {
  const [{ announceAccess, readAccess }, { forgetOpen }] = await Promise.all([
    import('./access'),
    import('./open-decks'),
  ]);
  await forgetOpen(deckId);
  await announceAccess(deckId, (await readAccess(deckId))?.revision ?? 0);
}

/** The deck collection with the purge around the trash and the deletion, and after every commit. */
export function purgingDecks(decks: HostedDecks): HostedDecks {
  const wrapped = new WeakMap<DeckStore, DeckStore>();
  const purging = (store: DeckStore): DeckStore => {
    const held = wrapped.get(store);
    if (held !== undefined) return held;
    const next: DeckStore = {
      ...store,
      async write(write, options) {
        const outcome = await store.write(write, options);
        if (outcome.ok) {
          purgeLater(deckTag(store.id), [0, LATE_PURGE_MS]);
          redrawLater(store.id, outcome.document);
        }
        return outcome;
      },
    };
    wrapped.set(store, next);
    return next;
  };
  return {
    ...decks,
    open: async (deckId) => purging(await decks.open(deckId)),
    trash: async (deckId, baseRevision) => {
      const state = await purgedWrite(deckId, () => decks.trash(deckId, baseRevision)).finally(() =>
        forgetTrashState(deckId),
      );
      await closedToLinks(deckId).catch(logged(`the tabs of ${deckId} were not told of its trash`));
      return state;
    },
    restore: async (deckId, baseRevision) => {
      const state = await decks
        .restore(deckId, baseRevision)
        .finally(() => forgetTrashState(deckId));
      keepLinkDoorLater(deckId);
      return state;
    },
    remove: (deckId, baseRevision) => purgedWrite(deckId, () => decks.remove(deckId, baseRevision)),
  };
}

/**
 * Whether the CDN may keep an answer about the deck: a stranger holding only the address may read
 * it and it is not in the trash, by the record and the manifest as the store holds them now and
 * never by this instance's cached ones. On Vercel also: the decks are shared by every instance,
 * and this request could delete the copy.
 */
export async function mayShare(deckId: string, publishToken?: string): Promise<boolean> {
  const { ensureDecks, storeSelection, viewStoredDeck } = await import('./root');
  if (onVercel() && (storeSelection().kind !== 'blob' || !canPurge())) return false;
  const [{ accessStore }, { cardStanding }] = await Promise.all([
    import('./access'),
    import('./deck-card'),
  ]);
  (await accessStore()).drop(deckId);
  const [{ standing }, viewed] = await Promise.all([
    cardStanding(deckId, publishToken, { probe: true, transport: 'window' }),
    viewStoredDeck(deckId),
  ]);
  if (standing === null) return false;
  const deck = viewed?.deck ?? (await (await ensureDecks()).head(deckId));
  return deck !== null && !isTrashed(deck);
}
