import { addCacheTag, dangerouslyDeleteByTag } from '@vercel/functions';
import type { HostedTemplates } from '@turboslide/store/hosted';

import { setResponseHeader } from './next/request-scope';

/**
 * How the fresh presentation's shared part is cached (docs/rebuild/lane-1.md "The fresh
 * presentation from the cache"; server/write.ts `readDraftBaseFn`). Every visitor of /new reads
 * the same answer, so Vercel's CDN keeps it for a minute and serves it stale for a day while it
 * reads it again, and /new's editor never waits on a function for it.
 *
 * - The browser keeps it ten seconds (`Cache-Control`). /new preloads the address at its first
 *   byte, and Chromium reuses a preloaded answer for a `fetch()` only while the answer is fresh in
 *   its own terms; with no browser lifetime the editor's request reloaded it (a second request at
 *   hydration, measured on `next start`).
 * - The CDN reads its own header (`Vercel-CDN-Cache-Control`, which Vercel's CDN does not pass
 *   on), so the day of staleness never reaches a browser's cache.
 * - Every template write (save, rename, delete, Use for new presentations, on every transport)
 *   ends in the store's `templates.push`, which root.ts wraps in `purgingTemplates`: the push
 *   deletes the tagged CDN entry, so the next /new reads the new default.
 *
 * The other parts of the answer (the hosting facts, the realtime tier, the sign in methods) move
 * only with a deployment, which starts with an empty CDN cache.
 */
export const DRAFT_BASE_CACHE_CONTROL = 'public, max-age=10';
export const DRAFT_BASE_CDN_CACHE_CONTROL = 'max-age=60, stale-while-revalidate=86400';
export const DRAFT_BASE_TAG = 'turboslide-draft-base';

/** Sets the answer's cache headers and its CDN tag. */
export async function cacheDraftBase(): Promise<void> {
  setResponseHeader('Cache-Control', DRAFT_BASE_CACHE_CONTROL);
  setResponseHeader('Vercel-CDN-Cache-Control', DRAFT_BASE_CDN_CACHE_CONTROL);
  try {
    await addCacheTag(DRAFT_BASE_TAG);
  } catch {
    // no request context (a checkout): no CDN to tag
  }
}

/** Deletes the CDN's copy (a template write changed what /new opens). */
export async function purgeDraftBase(): Promise<void> {
  try {
    await dangerouslyDeleteByTag(DRAFT_BASE_TAG);
  } catch (error) {
    console.error(
      `turboslide draft base: the CDN purge failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** The store's templates facet with the purge after every push. */
export function purgingTemplates(templates: HostedTemplates): HostedTemplates {
  return {
    pull: () => templates.pull(),
    async push(change) {
      await templates.push(change);
      await purgeDraftBase();
    },
  };
}
