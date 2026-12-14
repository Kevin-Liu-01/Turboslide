'use client';

import { useSyncExternalStore } from 'react';

import { validateEditSearch } from './edit-search';
import type { EditSearch } from './edit-search';
import { useSearch } from './navigation';
import { TryPage } from '../try/TryPage';
import { useSearchWriter } from './search-writer';

/** /try's search: the editor's, plus the frame flag and the poster's still pose. */
type TrySearch = EditSearch & { frame?: 1; still?: 1 };

function validateTrySearch(search: Record<string, unknown>): TrySearch {
  return {
    ...validateEditSearch(search),
    ...(search.frame === 1 || search.frame === '1' ? { frame: 1 as const } : {}),
    ...(search.still === 1 || search.still === '1' ? { still: 1 as const } : {}),
  };
}

const subscribeNever = () => () => undefined;

/**
 * Whether the page has hydrated: false on the server and in the hydrating render, true after.
 * The hero's session reads `window` when it is made (try/TryPage.tsx), so the editor mounts on the
 * client alone, as the old route's `ssr: false` did.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}

/** The landing's live editor on the tab backend (page: app/(slides)/try/page.tsx). */
export function TryClient() {
  const search = validateTrySearch(Object.fromEntries(useSearch()));
  const onSearch = useSearchWriter();
  if (!useHydrated()) return null;
  return <TryPage search={search} still={search.still === 1} onSearch={onSearch} />;
}
