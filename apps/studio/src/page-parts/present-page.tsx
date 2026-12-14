'use client';

import { PresenterPage } from '../components/PresenterPage';
import type { EditorDeck } from '../server/write';
import { useSearch } from './navigation';
import { validatePresentSearch } from './present-search';

/** The presenter window's client part: the console over the editor's read (PresenterPage.tsx). */
export function PresentPage({ payload }: { payload: EditorDeck }) {
  const search = validatePresentSearch(Object.fromEntries(useSearch()));
  return <PresenterPage payload={payload} agent={search.agent === 1} />;
}
