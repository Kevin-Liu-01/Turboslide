import { randomBytes, randomUUID } from 'node:crypto';

import { LINK_VIEW_MAX_AGE_MS, LINK_VIEW_MAX_CHARS, linkMark } from '@turboslide/realtime/doors';
import type { LinkDoor } from '@turboslide/realtime/doors';
import type { LinkDoors } from '@turboslide/realtime/do';
import { linkIsLive } from '@turboslide/schema/access';
import type { AccessRecord } from '@turboslide/schema/access';
import { isTrashed } from '@turboslide/schema/deck';
import type { DeckDocument } from '@turboslide/schema/deck';

/**
 * The app's side of the link doors (docs/SPEED.md "Decks shared by link"): the realtime Worker
 * keeps the first slide of a deck a share link opens, so the link draws it without a function of
 * this app. This module decides who may open what; the Worker stores and answers
 * (apps/realtime-worker/src/doors.ts).
 *
 * - `closeLinkDoors` runs before every write that can end access (server/shared-copy.ts
 *   `purgedWrite`) and throws when the Worker did not confirm it, which refuses the write.
 * - `keepLinkDoor` makes a view. It reads the Worker's generation first and the access record past
 *   every cache second, so a record that changes afterwards has raised the generation by the time
 *   the view arrives, and the Worker refuses it.
 * - `redrawLinkView` replaces the drawing after an edit. It opens nothing.
 *
 * A process without a Worker (a checkout, the blob tier) has no doors, and every call is nothing.
 */

/** A view this old is made again by the next visit, long before the Worker stops answering it. */
const RENEW_AFTER_MS = LINK_VIEW_MAX_AGE_MS / 2;
/** Edits that landed while a view was being made, before the last one is left to its own redraw. */
const KEEP_ATTEMPTS = 3;
/** A view's marks come in groups of this many, so their number says little about the links. */
const MARKS_STEP = 8;

async function linkDoors(): Promise<LinkDoors | null> {
  return (await import('./room')).linkDoors();
}

/** The deck as the store holds it now, or null when it holds none. */
async function currentDocument(deckId: string): Promise<DeckDocument | null> {
  const { hasStoredDeck, openDeckStore, viewStoredDeck } = await import('./root');
  const viewed = await viewStoredDeck(deckId);
  if (viewed !== null) return viewed;
  if (!(await hasStoredDeck(deckId))) return null;
  return (await (await openDeckStore(deckId)).read()).document;
}

/** The links a stranger holding nothing else may read the deck through, by the product's own rule. */
async function openLinks(deckId: string, record: AccessRecord): Promise<LinkDoor[]> {
  const [{ authorize }, { strangerContext }] = await Promise.all([
    import('./authorize'),
    import('./deck-card'),
  ]);
  const now = new Date().toISOString();
  const doors = await Promise.all(
    record.links
      .filter((link) => linkIsLive(link, now))
      .map(async (link): Promise<LinkDoor | null> => {
        const held = { linkId: link.id, deckId, role: link.role };
        const decision = await authorize(
          { ...strangerContext(), linkGrants: [held] },
          deckId,
          'read',
          { action: 'link.view', probe: true },
        );
        if (!decision.ok) return null;
        return {
          hash: link.hash,
          expiresAt: link.expiresAt === null ? null : Date.parse(link.expiresAt),
        };
      }),
  );
  return doors.filter((door) => door !== null);
}

/** The marks of the links that let their holders edit, among random ones (doors.ts `edits`). */
function editMarks(record: AccessRecord): string[] {
  const now = new Date().toISOString();
  const marks = record.links
    .filter((link) => link.role === 'editor' && linkIsLive(link, now))
    .map((link) => linkMark(link.hash));
  do marks.push(randomBytes(4).toString('hex'));
  while (marks.length % MARKS_STEP !== 0);
  return marks.sort();
}

/**
 * The view as the Worker stores it, or null for a deck whose first slide cannot be shown before
 * the grant: one too large, and one whose pictures answer only through this app.
 */
async function drawnView(
  deckId: string,
  document: DeckDocument,
  record: AccessRecord,
): Promise<string | null> {
  const { drawLinkView } = await import('./decks');
  const view = await drawLinkView(deckId, document);
  if (view === null || view.html.includes(`/decks/${deckId}/`)) return null;
  const text = JSON.stringify({ ...view, edits: editMarks(record) });
  return text.length > LINK_VIEW_MAX_CHARS ? null : text;
}

/** Closes the deck's doors before a write; the answer lifts the hold once the write is stored. */
export async function closeLinkDoors(deckId: string): Promise<() => Promise<void>> {
  const doors = await linkDoors();
  if (doors === null) return () => Promise.resolve();
  const hold = randomUUID();
  await doors.close(deckId, hold);
  return () => doors.lift(deckId, hold);
}

/** Ends every deck's view, for a change to how all of them are drawn. */
export async function endLinkViews(): Promise<void> {
  await (await linkDoors())?.endAll();
}

/** Makes the deck's view and opens it to its live links, unless a current one stands. */
export async function keepLinkDoor(deckId: string): Promise<void> {
  const doors = await linkDoors();
  if (doors === null) return;
  const { readStoredAccessFresh } = await import('./access');
  for (let attempt = 1; attempt <= KEEP_ATTEMPTS; attempt += 1) {
    const state = await doors.begin(deckId);
    if (state === null || state.held) return;
    const stored = await readStoredAccessFresh(deckId);
    if (stored === null) return;
    const links = await openLinks(deckId, stored.record);
    if (links.length === 0) return;
    const document = await currentDocument(deckId);
    if (document === null || isTrashed(document.deck)) return;
    const { revision } = document.deck;
    const young = state.madeAt !== null && state.madeAt > Date.now() - RENEW_AFTER_MS;
    if (young && state.revision !== null && state.revision >= revision) return;
    const view = await drawnView(deckId, document, stored.record);
    if (view === null || !(await doors.keep(deckId, { gen: state.gen, revision, links, view })))
      return;
    // an edit stored meanwhile found no view to redraw, so its revision is looked for here
  }
}

/** Replaces the drawing after a commit, when a live link may be showing it. */
export async function redrawLinkView(deckId: string, document: DeckDocument): Promise<void> {
  const doors = await linkDoors();
  if (doors === null) return;
  const { readStoredAccess } = await import('./access');
  const now = new Date().toISOString();
  const stored = await readStoredAccess(deckId);
  if (stored === null || !stored.record.links.some((link) => linkIsLive(link, now))) return;
  const view = await drawnView(deckId, document, stored.record);
  // a first slide that can no longer be shown early ends the view instead of leaving the old one
  if (view === null) await (await closeLinkDoors(deckId))();
  else await doors.redraw(deckId, document.deck.revision, view);
}
