import { SLUG_PATTERN } from '@turboslide/schema/slug';

// The words of the product's error page (refused-page.tsx) and the test for an address that names
// no presentation, in a module without 'use client', so a server part reads them as values (an
// export of a client module is a reference on the server, not the object).

export const REFUSED_PAGE = {
  editorStopped: 'The editor stopped',
  notOpened: 'This presentation didn’t open',
  pageNotShown: 'This page didn’t load',
  notAnAddress: 'This address is not a presentation',
  addressSentence:
    'A presentation’s address ends in lower case letters, digits and hyphens. Open the presentation from Your Presentations.',
  reload: 'Reload',
  reloadDoc: 'Reads the page again and draws it in place.',
  decks: 'Your Presentations',
  decksDoc: 'Your presentations and the ones shared with you.',
} as const;

/**
 * True when the refusal is the address itself: the route's deck id is not a slug, or the server
 * answered the store's sentence for one ("deckId must be a slug"). Such an address names no
 * presentation, and reading it again refuses the same way.
 */
export function isAddressRefusal(error: unknown, deckId: unknown): boolean {
  if (typeof deckId === 'string' && !SLUG_PATTERN.test(deckId)) return true;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message)
        : '';
  return /\bmust be a slug\b/i.test(message);
}
