import type { CopyDeckResult, CreateDeckResult, TrashState } from '@turboslide/store/templates';

import type * as S from '../server/decks';
import type {
  CopyDeckRequest,
  CreateDeckInput,
  DeckCard,
  DeckIdRequest,
  RenameDeckInput,
  RenameDeckResult,
  SourceDeckSlides,
} from '../server/decks';
import { rpcFn } from './call';

/**
 * The browser side of server/decks.ts (docs/REBUILD.md 4.3 item 1): the home page's, the trash's
 * and the File menu's wrappers, moved here with their bodies unchanged, and the stubs of the
 * server functions the pages call by name (`listDecks`, `getDeck`, `getDeckSlides` and the
 * rest), each calling `/api/s/decks.<name>`. A page's server component calls the server function
 * of server/decks.ts directly instead.
 */

export const listDecks = rpcFn<typeof S.listDecks>('decks.listDecks', 'GET');
export const listHomeDecks = rpcFn<typeof S.listHomeDecks>('decks.listHomeDecks', 'GET');
export const listTrashedDecks = rpcFn<typeof S.listTrashedDecks>('decks.listTrashedDecks', 'GET');
export const deckRevision = rpcFn<typeof S.deckRevision>('decks.deckRevision', 'GET');
export const getDeck = rpcFn<typeof S.getDeck>('decks.getDeck', 'GET');
export const getDeckSlides = rpcFn<typeof S.getDeckSlides>('decks.getDeckSlides', 'GET');

const createDeckFn = rpcFn<typeof S.createDeckFn>('decks.createDeck', 'POST');
const renameDeckFn = rpcFn<typeof S.renameDeckFn>('decks.renameDeck', 'POST');
const copyDeckFn = rpcFn<typeof S.copyDeckFn>('decks.copyDeck', 'POST');
const trashDeckFn = rpcFn<typeof S.trashDeckFn>('decks.trashDeck', 'POST');
const restoreDeckFn = rpcFn<typeof S.restoreDeckFn>('decks.restoreDeck', 'POST');
const removeDeckFn = rpcFn<typeof S.removeDeckFn>('decks.removeDeck', 'POST');
const readDeckCardFn = rpcFn<typeof S.readDeckCardFn>('decks.readDeckCard', 'GET');
const sourceDeckSlidesFn = rpcFn<typeof S.sourceDeckSlidesFn>('decks.sourceDeckSlides', 'GET');

export async function createNewDeck(input: CreateDeckInput): Promise<CreateDeckResult> {
  return createDeckFn({ data: input });
}

export async function renameStoredDeck(input: RenameDeckInput): Promise<RenameDeckResult> {
  return renameDeckFn({ data: input });
}

export async function copyStoredDeck(input: CopyDeckRequest): Promise<CopyDeckResult> {
  return copyDeckFn({ data: input });
}

export async function trashStoredDeck(input: DeckIdRequest): Promise<TrashState> {
  return trashDeckFn({ data: input });
}

export async function restoreStoredDeck(input: DeckIdRequest): Promise<TrashState> {
  return restoreDeckFn({ data: input });
}

export async function removeStoredDeck(
  input: DeckIdRequest,
): Promise<{ id: string; removed: true }> {
  return removeDeckFn({ data: input });
}

export async function readDeckCard(input: { deckId: string }): Promise<DeckCard | null> {
  return readDeckCardFn({ data: input });
}

export async function readSourceDeckSlides(input: {
  deckId: string;
}): Promise<SourceDeckSlides | null> {
  return sourceDeckSlidesFn({ data: input });
}
