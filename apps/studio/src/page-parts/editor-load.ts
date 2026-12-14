import { cache } from 'react';

import { withPageScope } from '../server/next/page-scope';
import { readEditorDeckFn } from '../server/write';
import type { EditorDeck } from '../server/write';

/**
 * The editor's read (server/write.ts `readEditorDeck`): the raw document with the trimmed version
 * log and the leases, null for a missing deck and for one the caller may not read. The editor and
 * the presenter window read it, and a page and its title share one read per request (`cache`).
 */
export const loadEditorDeck = cache((deckId: string): Promise<EditorDeck | null> =>
  withPageScope(
    async () =>
      JSON.parse(await readEditorDeckFn({ data: JSON.stringify({ deckId }) })) as EditorDeck | null,
  ),
);
