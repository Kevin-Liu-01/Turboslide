import type { Author, Lease, Version } from '@turboslide/schema/mutations';

import type * as S from '../server/write';
import type {
  DeckCreatedDetail,
  EditorDeck,
  LeaseSlideInput,
  StoreBusyAnswer,
  WriteDeckInput,
  WriteDeckResult,
} from '../server/write';
import { rpcFn } from './call';

/**
 * The browser side of server/write.ts (docs/REBUILD.md 4.3 item 1): the wrappers the editor and
 * /new call, moved here with their bodies unchanged, over stubs that call the server functions at
 * `/api/s/write.<name>`. The boundary stays JSON text, as server/write.ts explains; the types stay
 * in server/write.ts and come here as types alone.
 */

const readEditorDeckFn = rpcFn<typeof S.readEditorDeckFn>('write.readEditorDeck', 'GET');
const heldOpIdsFn = rpcFn<typeof S.heldOpIdsFn>('write.heldOpIds', 'POST');
const readDraftDeckFn = rpcFn<typeof S.readDraftDeckFn>('write.readDraftDeck', 'GET');
const writeDeckFn = rpcFn<typeof S.writeDeckFn>('write.writeDeck', 'POST');
const saveVersionFn = rpcFn<typeof S.saveVersionFn>('write.saveVersion', 'POST');
const listVersionsFn = rpcFn<typeof S.listVersionsFn>('write.listVersions', 'GET');
const leaseSlideFn = rpcFn<typeof S.leaseSlideFn>('write.leaseSlide', 'POST');

export async function heldOpIds(input: {
  deckId: string;
  opIds: string[];
}): Promise<{ held: string[] }> {
  return heldOpIdsFn({ data: input });
}

/**
 * The raw normalized document with the trimmed version log (SPEC-4 0.34: the newest 50 records
 * without their mutations, and `versionCount`) and the unexpired leases, for the editor's loader.
 */
export async function readEditorDeck(input: {
  deckId: string;
  /** a revision the caller knows the store reached; the answer is at or above it on the blob tier */
  atLeast?: number;
  /**
   * the tab's stream position before a resync (docs/archive/rounds/SYNC.md 3.2): the answer then carries
   * `origins`, the records above it that name the ops they folded, so the client acknowledges
   * a pending op whose first attempt committed instead of sending it again
   */
  since?: number;
}): Promise<EditorDeck | null> {
  return JSON.parse(await readEditorDeckFn({ data: JSON.stringify(input) })) as EditorDeck | null;
}

/* the drafts an editor on /new holds open in this page (holdDraft), and the last draft read */
const heldDrafts = new Set<string>();
let lastDraft: EditorDeck | null = null;

/**
 * Marks a draft as open in an editor of this page, until the disposer runs (the editor's
 * unmount). While a draft is held, `readDraftDeck` answers it again instead of minting another:
 * the router reruns /new's loader on every search change (a Mode or View toggle after the first
 * save), and a fresh id would remount the editor on a phantom draft at revision 0 and hand the
 * window API to it (VERIFICATION-3 finding 2). A reload starts a new module, so /new before any
 * write still shows a fresh draft; two tabs are two modules, so two decks.
 */
export function holdDraft(deckId: string): () => void {
  heldDrafts.add(deckId);
  return () => {
    heldDrafts.delete(deckId);
    if (lastDraft?.deckId === deckId) lastDraft = null;
  };
}

/**
 * The document /new edits (gslides-parity SPEC 6.1): the blank template (one Title slide with
 * empty heading and lead, the theme starter pictures, title "Untitled presentation") under a
 * fresh draft id at revision 0, with no version log and no leases. Nothing is written; the first
 * `writeDeck` against the id creates the deck. Two calls give two ids (two tabs, two decks),
 * except while an editor of this page holds the last draft open (`holdDraft`).
 */
export async function readDraftDeck(): Promise<EditorDeck> {
  if (lastDraft !== null && heldDrafts.has(lastDraft.deckId)) return lastDraft;
  const payload = JSON.parse(await readDraftDeckFn()) as EditorDeck;
  lastDraft = payload;
  return payload;
}

/**
 * `writeDeck`'s answer as the page reads it: a store refusal is thrown as an Error with the
 * refusal's name, its sentence, `status` 503 and `retryAfter`, so `sendThroughFreeze` waits and
 * sends the write again (editor/draft-retry.ts `storeWaitMs`), and any other caller gets the
 * sentence as before.
 */
export function readWriteDeckAnswer(raw: string): WriteDeckResult {
  const answer = JSON.parse(raw) as WriteDeckResult | StoreBusyAnswer;
  if (!answer.ok && answer.code === 'busy')
    throw Object.assign(new Error(answer.message), {
      name: answer.name,
      status: 503,
      retryAfter: answer.retryAfter,
    });
  return answer;
}

/**
 * The event the page raises when a write created the deck (the first save of a draft, SPEC
 * 6.1); /new listens for it and moves the address to /edit/<deckId> without a reload.
 */
export const DECK_CREATED_EVENT = 'turboslide:deck-created';

/** One Write through the store: the authority behind every editor gesture and window action. */
export async function writeDeck(input: WriteDeckInput): Promise<WriteDeckResult> {
  const result = readWriteDeckAnswer(await writeDeckFn({ data: JSON.stringify(input) }));
  if (result.ok && result.created === true && typeof window !== 'undefined') {
    const detail: DeckCreatedDetail = {
      deckId: input.deckId,
      revision: result.revision,
      ...(result.link === undefined ? {} : { link: result.link }),
    };
    window.dispatchEvent(new CustomEvent(DECK_CREATED_EVENT, { detail }));
  }
  return result;
}

/** version.save: a named version at the current revision. */
export async function saveVersion(input: {
  deckId: string;
  author: Author;
  note: string;
}): Promise<Version> {
  return JSON.parse(await saveVersionFn({ data: JSON.stringify(input) })) as Version;
}

/** version.list: every log entry, oldest first; the server log the undo spec counts. */
export async function listVersions(input: { deckId: string }): Promise<Version[]> {
  return JSON.parse(await listVersionsFn({ data: JSON.stringify(input) })) as Version[];
}

/** slide.lease: take, renew or release the author's advisory lease on a slide (SPEC 6.7). */
export async function leaseSlide(input: LeaseSlideInput): Promise<Lease> {
  return JSON.parse(await leaseSlideFn({ data: JSON.stringify(input) })) as Lease;
}
