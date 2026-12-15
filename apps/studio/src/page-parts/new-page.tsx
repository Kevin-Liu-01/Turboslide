'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';

import { parseAuthor } from '@turboslide/schema/mutations';

import { useMountEffect } from '../components/useMountEffect';
import { EditorRoot } from '../editor/EditorRoot';
import { DECK_CREATED_EVENT } from '../rpc/write';
import type { DeckCreatedDetail, EditorDeck } from '../server/write';
import { useEditSearch, useEditSearchWriter } from './edit-page';
import { replaceAddress } from './search-writer';

/** The author of a browser session when ?author= is absent (editor/EditorRoot.tsx DEFAULT_AUTHOR). */
const DEFAULT_AUTHOR = 'studio';

/** The address of the saved deck, keeping the search and hash the draft carried. */
function editAddress(deckId: string): string {
  return `/edit/${encodeURIComponent(deckId)}${window.location.search}${window.location.hash}`;
}

/**
 * The fresh presentation's client part (app/(slides)/new/page.tsx): the editor on the draft the
 * server part read. When the draft's first write creates the deck (`DECK_CREATED_EVENT`), the
 * address moves to /edit/<id> through `history.replaceState`, which Next keeps in step with
 * `usePathname` without rendering another route: the same `EditorRoot` and the same
 * `createEditHistory()` stay mounted, so the first commit's entry stays in the history and Cmd+Z
 * restores the empty heading (gslides-parity SPEC-2 8.6, 0.29; VERIFICATION finding 4). A later
 * search change writes onto the pinned address (edit-page.tsx `useEditSearchWriter` reads the
 * pathname), so the old router's hash guard and its re-pin are gone with it (hotfix 2 cause A4).
 */
export function NewPage({ payload }: { payload: EditorDeck }) {
  const router = useRouter();
  const search = useEditSearch();
  const onSearch = useEditSearchWriter();
  const author = useMemo(() => parseAuthor(search.author ?? DEFAULT_AUTHOR), [search.author]);

  useMountEffect(() => {
    const onCreated = (event: Event) => {
      const detail = (event as CustomEvent<DeckCreatedDetail>).detail;
      if (detail.deckId !== payload.deckId) return;
      // the same document, saved: the address follows without a reload (SPEC 6.1) and without a
      // route change, so the editor and its undo history stay (SPEC-2 8.6)
      replaceAddress(editAddress(detail.deckId));
    };
    window.addEventListener(DECK_CREATED_EVENT, onCreated);
    return () => window.removeEventListener(DECK_CREATED_EVENT, onCreated);
  });

  const onDeckCreated = (deckId: string) => {
    router.push(`/edit/${encodeURIComponent(deckId)}`);
  };

  return (
    <EditorRoot
      key={payload.deckId}
      payload={payload}
      search={search}
      author={author}
      onSearch={onSearch}
      onDeckCreated={onDeckCreated}
    />
  );
}
