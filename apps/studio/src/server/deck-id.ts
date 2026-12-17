// The ids of new decks, one module for the server and the browser: the server names a deck it
// makes (deck.create, deck.copy, a bundle upload) and /new names its draft in the browser
// (page-parts/new-page.tsx), so the document of /new is the same for every visit and the CDN
// serves it whole. `globalThis.crypto` is the Web Crypto of both runtimes (Node 24 and the
// browser), so the module imports nothing.

// The ids of new decks (security hotfix H3, DATA-V1). A deck the studio makes from a browser
// (the draft of /new, deck.create, deck.copy, a bundle upload) is named by 128 random bits, never
// by the slug of its title or four characters of `Math.random`: the slug ids were a dictionary
// away from every deck on the store, and a day's drafts were 1,679,616 ids. The title lives in the
// manifest; the templates and the seed deck keep their slugs.

/** The length of a new deck's id: 26 lower case base32 characters carrying 128 random bits. */
export const DECK_ID_RANDOM_LENGTH = 26;

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

/** A new deck's id: 16 random bytes in lower case base32, a slug that names nothing guessable. */
export function newDeckId(
  bytes: Uint8Array = globalThis.crypto.getRandomValues(new Uint8Array(16)),
): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    // at most 12 bits are pending after a byte, so 12 are kept
    value = ((value << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

// The fresh presentation (gslides-parity SPEC 6.1): /new edits a draft the store has not seen,
// under an id of this shape, and the first write creates the deck under that id.

/** `untitled-<yyyymmdd>-<26 base32 characters>`: a draft's id, the store's on its first write. */
export const DRAFT_ID_PATTERN = /^untitled-\d{8}-[a-z2-7]{26}$/;

/** A fresh draft id: the day, then 128 random bits (H3); two tabs on /new get two ids (SPEC 6.1). */
export function newDraftDeckId(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}`;
  return `untitled-${day}-${newDeckId()}`;
}

/** True for an id of the draft shape; with `hasStoredDeck` false it names a draft nothing has saved. */
export function isDraftDeckId(deckId: string): boolean {
  return DRAFT_ID_PATTERN.test(deckId);
}
