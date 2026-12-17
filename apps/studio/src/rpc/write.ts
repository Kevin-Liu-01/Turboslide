import type { Author, Lease, Version } from '@turboslide/schema/mutations';

import type * as S from '../server/write';
import type {
  DeckCreatedDetail,
  DraftBase,
  EditorDeck,
  EditorIdentity,
  LeaseSlideInput,
  StoreBusyAnswer,
  WriteDeckInput,
  WriteDeckResult,
} from '../server/write';
import { SERVER_FN_PREFIX } from '../server/next/server-fn-path';
import { rpcFn } from './call';

/**
 * The browser side of server/write.ts (docs/REBUILD.md 4.3 item 1): the wrappers the editor and
 * /new call, moved here with their bodies unchanged, over stubs that call the server functions at
 * `/api/s/write.<name>`. The boundary stays JSON text, as server/write.ts explains; the types stay
 * in server/write.ts and come here as types alone.
 */

const readEditorDeckFn = rpcFn<typeof S.readEditorDeckFn>('write.readEditorDeck', 'GET');
const readDraftBaseFn = rpcFn<typeof S.readDraftBaseFn>('write.readDraftBase', 'GET');
const readOwnIdentityFn = rpcFn<typeof S.readOwnIdentityFn>('write.readOwnIdentity', 'GET');
const heldOpIdsFn = rpcFn<typeof S.heldOpIdsFn>('write.heldOpIds', 'POST');
const writeDeckFn = rpcFn<typeof S.writeDeckFn>('write.writeDeck', 'POST');
const saveVersionFn = rpcFn<typeof S.saveVersionFn>('write.saveVersion', 'POST');
const listVersionsFn = rpcFn<typeof S.listVersionsFn>('write.listVersions', 'GET');
const leaseSlideFn = rpcFn<typeof S.leaseSlideFn>('write.leaseSlide', 'POST');

/**
 * The address of `readDraftBase`, which /new's document preloads at its first byte
 * (app/(slides)/new/page.tsx) so the request `readDraftBase` sends finds its answer there.
 */
export const DRAFT_BASE_ADDRESS = `${SERVER_FN_PREFIX}write.readDraftBase`;

/** The part of /new's payload every visitor shares, from the CDN (server/write.ts `readDraftBaseFn`). */
export async function readDraftBase(): Promise<DraftBase> {
  return JSON.parse(await readDraftBaseFn()) as DraftBase;
}

/** The caller's own identity, for the draft of /new (server/write.ts `readOwnIdentityFn`). */
export async function readOwnIdentity(): Promise<EditorIdentity> {
  return JSON.parse(await readOwnIdentityFn()) as EditorIdentity;
}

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
