import { roomIndexOf, takeNewRoom } from '@turboslide/chrome/room';

import { newDraftDeckId } from '../server/deck-id';
import type { DraftBase, EditorDeck } from '../server/write';

/**
 * A draft id with the room the page already shows: the boot script draws one of the twelve hues
 * before the first paint, and an id gives its deck a hue (room.ts), so ids are drawn until one has
 * it. Twelve tries on average, each of 128 random bits; past the limit any id stands.
 */
export function draftIdInRoom(now: Date, index: number | null = takeNewRoom()): string {
  let id = newDraftDeckId(now);
  if (index === null) return id;
  for (let tries = 0; tries < 400 && roomIndexOf(id) !== index; tries += 1)
    id = newDraftDeckId(now);
  return id;
}

/**
 * The draft of /new (gslides-parity SPEC 6.1) from the part every visitor shares
 * (server/write.ts `readDraftBaseFn`): named by a fresh draft id and stamped in the browser, the
 * way the server named and stamped it when the document carried the draft. The server creates the
 * deck under that id on the first write against revision 0 (write.ts `writeDeckFn`), as before.
 * The identity is not here: the page reads it apart and the editor takes it when it lands. Pure
 * given its arguments.
 */
export function draftPayload(
  base: DraftBase,
  now: Date = new Date(),
  deckId: string = draftIdInRoom(now),
): EditorDeck {
  const stamp = now.toISOString();
  return {
    deckId,
    document: {
      deck: { ...base.document.deck, id: deckId, createdAt: stamp, updatedAt: stamp },
      slides: base.document.slides,
    },
    issues: [],
    ok: true,
    sprite: base.sprite,
    versions: [],
    leases: [],
    hosting: base.hosting,
    defaultKit: base.defaultKit,
    draft: true,
    room: base.room,
    auth: base.auth,
  };
}
