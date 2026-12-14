'use client';

import { useRouter } from 'next/navigation';
import { useMemo } from 'react';

import { authorLabel } from '@turboslide/store/store';

import { EditorRoot, authorOfIdentity } from '../editor/EditorRoot';
import { validateEditSearch } from './edit-search';
import type { EditSearch } from './edit-search';
import { useSearch } from './navigation';
import type { EditorDeck } from '../server/write';
import { useSearchWriter } from './search-writer';

/** The editor's search params as the old route validated them (page-parts/edit-search.ts). */
export function useEditSearch(): EditSearch {
  const params = useSearch();
  return useMemo(() => validateEditSearch(Object.fromEntries(params)), [params]);
}

/** Writes a patch of the editor's search params into the address in place (search-writer.ts). */
export function useEditSearchWriter(): (patch: Partial<EditSearch>) => void {
  return useSearchWriter();
}

/**
 * The editor page's client part (formerly `EditPage` of routes/edit.$deckId.tsx): the payload the
 * server part read, the search params, and the two navigations the editor asks for.
 */
export function EditPage({ payload }: { payload: EditorDeck }) {
  const router = useRouter();
  const search = useEditSearch();
  const onSearch = useEditSearchWriter();
  const author = useMemo(() => authorOfIdentity(payload.identity), [payload.identity]);
  const onDeckCreated = (deckId: string) => {
    router.push(`/edit/${encodeURIComponent(deckId)}`);
  };
  return (
    <EditorRoot
      key={`${payload.deckId}:${authorLabel(author)}`}
      payload={payload}
      search={search}
      author={author}
      onSearch={onSearch}
      onDeckCreated={onDeckCreated}
    />
  );
}
