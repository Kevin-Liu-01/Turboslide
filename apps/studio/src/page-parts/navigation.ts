import { ReadonlyURLSearchParams, useParams, usePathname, useSearchParams } from 'next/navigation';

/**
 * The App Router's navigation hooks read as never null. `src/pages/` holds the four static site
 * pages, so `next-env.d.ts` loads Next's compat navigation types, which type `usePathname`,
 * `useSearchParams` and `useParams` as nullable for a Pages Router caller whose router is not
 * ready. Every caller of these helpers renders under `src/app`, where the hooks always answer; the
 * fallbacks exist for the types alone.
 */

const NO_SEARCH = new ReadonlyURLSearchParams();

/** The address's path, `/` only where the compat types allow no answer. */
export function usePath(): string {
  return usePathname() ?? '/';
}

/** The address's search params, empty only where the compat types allow no answer. */
export function useSearch(): ReadonlyURLSearchParams {
  return useSearchParams() ?? NO_SEARCH;
}

/** The `[deckId]` segment of a deck, edit, present or print address. */
export function useDeckId(): string {
  return useParams<{ deckId: string }>()?.deckId ?? '';
}
