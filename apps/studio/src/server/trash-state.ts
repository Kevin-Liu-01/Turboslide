/**
 * Whether a deck is in the trash, for `authorize()`: a trashed deck is closed to everyone who
 * comes in through a link, its general access or its published address (docs/security.md 15). The
 * stamp is on the deck's manifest, so this is one head read, kept as long as an instance keeps an
 * access record (access.ts `BLOB_ACCESS_TTL_MS`). A trash or a restore on this instance forgets it
 * (shared-copy.ts `purgingDecks`), and so does every read of the record past the cache
 * (access.ts `readStoredAccessFresh`). A read that fails rejects, and the caller is refused.
 *
 * On a checkout a deck without a stored record belongs to the folder's holder, whose browser reads
 * it through the open record it has there (access.ts `missingRecordRule`), so it is not closed.
 */
export const TRASH_STATE_TTL_MS = 5_000;

type Held = { at: number; trashed: Promise<boolean> };

const shared = globalThis as typeof globalThis & { __turboslideTrash?: Map<string, Held> };

const states = (): Map<string, Held> => (shared.__turboslideTrash ??= new Map());

async function readState(deckId: string): Promise<boolean> {
  // loaded late: root.ts wraps the deck collection with shared-copy.ts, which imports this module
  const { ensureDecks, storeSelection } = await import('./root');
  if ((await (await ensureDecks()).head(deckId))?.trashedAt === undefined) return false;
  if (storeSelection().kind !== 'file') return true;
  return (await (await import('./access')).readAccess(deckId)) !== null;
}

export function inTrash(deckId: string): Promise<boolean> {
  const kept = states().get(deckId);
  if (kept !== undefined && Date.now() - kept.at < TRASH_STATE_TTL_MS) return kept.trashed;
  const trashed = readState(deckId);
  states().set(deckId, { at: Date.now(), trashed });
  trashed.catch(() => {
    if (states().get(deckId)?.trashed === trashed) states().delete(deckId);
  });
  return trashed;
}

/** Forgets the deck's state, so the next decision reads the store. */
export function forgetTrashState(deckId: string): void {
  states().delete(deckId);
}
