import { addressHash } from '@turboslide/viewer/hash';

import { usePath, useSearch } from './navigation';

/** A patch of search params: a value sets the key, `undefined` removes it. */
export type SearchPatch = Record<string, string | number | undefined>;

/**
 * Writes a patch of the page's search params into the address in place, keeping the hash. Through
 * the patched `history.replaceState`, which Next keeps in step with `useSearchParams`, and not
 * through `router.replace`: a router navigation with a new query renders the page's server part
 * again, and a view toggle must not read the deck again (VERIFICATION C3-F3: a second read the
 * store refused replaced the editor with an error page; the old router's `shouldReload: false`).
 */
export function useSearchWriter(): (patch: SearchPatch) => void {
  const params = useSearch();
  const pathname = usePath();
  return (patch) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) next.delete(key);
      else next.set(key, String(value));
    }
    const query = next.toString();
    const hash = addressHash();
    replaceAddress(`${pathname}${query === '' ? '' : `?${query}`}${hash === '' ? '' : `#${hash}`}`);
  };
}

/**
 * Moves the address in place so Next's `usePathname` and `useSearchParams` follow it. The state
 * passed is null: Next's patched `replaceState` copies its own fields (`__NA` and the router
 * tree) into the entry, and it takes a state that already carries `__NA`, such as
 * `window.history.state`, for its own write and skips the sync. Through that path View > Mode >
 * Viewing wrote `?edit=0` and the editor kept reading the old query (the core walk's
 * `view.mode.rows`).
 */
export function replaceAddress(url: string): void {
  window.history.replaceState(null, '', url);
}
