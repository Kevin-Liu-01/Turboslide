import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { waitUntil } from '@vercel/functions';

import { decodeImage, encodePngRgba } from '@turboslide/effects/io';
import { downsample } from '@turboslide/effects/resample';
import { createWorkerClient } from '@turboslide/render-worker/client';
import type { WorkerClient } from '@turboslide/render-worker/client';
import type { RenderJobResult } from '@turboslide/render-worker/jobs/render';
import type { Via } from '@turboslide/schema/access';
import type { Slide } from '@turboslide/schema/deck';
import { SLUG_PATTERN } from '@turboslide/schema/ids';
import { canonicalJson } from '@turboslide/schema/json';
import type { RenderRecord, Theme } from '@turboslide/schema/render';
import type { BlobClient } from '@turboslide/store/blob-store';
import {
  THUMB_KEEP,
  pruneThumbs,
  storedThumbs,
  thumbPathname,
  thumbsPrefix,
} from '@turboslide/store/blob-store';
import { isStorageFrozenError } from '@turboslide/store/migrate';

import { DECK_CARD_SIZE } from '../page-parts/deck-card';
import {
  ensureDeckAssets,
  exportBlobClient,
  isUnsavedDraft,
  openDeckStore,
  stateDir,
  workerClientOptions,
} from './root';

/**
 * Static thumbnails for the grid, the home cards and the viewer's sidebar (SPEC 5.5, 6.2;
 * MILESTONES M3 item 5). A thumbnail is the render worker's 1x screenshot of a slide
 * (`/api/render/:slideId`, the facade of M2), downsized by area averaging (`downsample` of
 * @turboslide/effects/resample) to one of four widths and named by a stamp: the slide's own
 * content stamp (`slideStamp`, FNV-1a over its canonical JSON, the stamp the editor computes for
 * the same slide) or the name the URL carries as `r` (the deck revision on the home cards). The
 * editor's filmstrip asks for none of this since round four: its cards are live clones
 * (gslides-parity SPEC-4 0.30).
 *
 * Two caches (SPEC-4 0.31, 3.2):
 *
 * 1. This instance's disk, `<state>/thumbs/<deckId>/<stamp>/<theme>@<width>/<slideId>.png` (the
 *    state folder is `.turboslide/` under the repository root in a checkout and under the overlay
 *    when hosted, the one writable place in a function), so a repeated request on one instance is
 *    a file read.
 * 2. The Blob store, `decks/<deckId>/.thumbs/<stamp>/<theme>@<width>/<slideId>.png` on the `blob`
 *    tier, put with a year of `cacheControlMaxAge` because a stamp names its pixels, shared by
 *    every instance: one render per stamp across the deployment instead of one per instance. A
 *    request that names a stamp (`r`) and finds the object answers a 302 to its URL on a public
 *    store and streams the body on a private one; a request without `r` answers the newest stored
 *    thumbnail of the slide at once and, when that stamp is not the slide's current one, renders
 *    the current one after the response (`afterResponse`, Vercel's `waitUntil`). Retention keeps
 *    the newest THUMB_KEEP stamps per slide and theme, pruned after each put in the same
 *    `waitUntil`. Who may keep an answer follows the reader's standing (`thumbCacheControl`).
 *
 * `warmThumbs` renders every missing slide of a theme in one job, so the first grid does not queue
 * 85 single slide Chromium runs; the editor reaches it through the server function in warm.ts for
 * the grid's first tiles and the home card after its first saved write. The deck's slides come
 * from its store, so a hosted instance syncs the deck before it decides a cache hit. Headless
 * Chromium never runs in this process (SPEC 3.3 item 7): the worker client drives the CLI as a
 * child process or reaches the worker over HTTP, with the hosted decks folder and work folder when
 * there is one (root.ts workerPaths). sharp is reached through `@turboslide/effects/io`, which the
 * Vite configs externalize (AGENTS.md, M2 decision 13).
 */

export const THUMB_WIDTHS = [160, 320, 640, 1280] as const;
export type ThumbWidth = (typeof THUMB_WIDTHS)[number];
/** 320 px is 0.2x: crisp for the 64 px sidebar mini at any pixel ratio and for a 272 px grid tile at 1x. */
export const DEFAULT_THUMB_WIDTH: ThumbWidth = 320;
/**
 * The deck card's width (GF-2.1): the first slide a link unfurls with, rendered, downsized and
 * stored as a thumbnail is, and asked for through the card rule alone (deck-card.ts), never through
 * the thumbnail grant or a session, so it is not one of `THUMB_WIDTHS`.
 */
export const CARD_THUMB_WIDTH = DECK_CARD_SIZE.width;
/**
 * The sharp width of a deck's cover: the picture /decks draws over the 320 px one for the cover in
 * the middle (page-parts/deck-card-parts.tsx).
 */
export const COVER_THUMB_WIDTH: ThumbWidth = 1280;
/** Every width this module renders and stores: the thumbnails' and the card's. */
type ThumbRenderWidth = ThumbWidth | typeof CARD_THUMB_WIDTH;

/** The sheet's aspect, so a thumbnail is width by width times 9/16 (SPEC 2.1). */
const SHEET = { width: 1600, height: 900 } as const;

/** A stamp the URL may carry: the editor's eight hex digits, a revision, or a short opaque name. */
const STAMP_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

/** The cache rule of an answer whose URL names its stamp (`r`): the pixels never change under that name. */
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/** The cache rule of an answer without a stamp: fresh for a minute at the CDN, served stale for a day while the current one renders (SPEC-4 0.31). */
export const REVALIDATE_CACHE_CONTROL = 'public, s-maxage=60, stale-while-revalidate=86400';
/** The cache rule of an answer that only its own reader may see: no shared cache and no browser copy keep it. */
export const PRIVATE_CACHE_CONTROL = 'private, no-store';
/**
 * The cache rule of a stamped answer of the current pixels to a reader who may see them alone (the
 * owner's own card on /decks): the reader's browser keeps it for a year, since the stamp names the
 * pixels, and no shared cache keeps it (`private`), so CRIT-M2 stays closed.
 */
export const PRIVATE_IMMUTABLE_CACHE_CONTROL = 'private, max-age=31536000, immutable';
/**
 * The cache rule of a 302 to the stored object of a stamped answer of the current pixels: an hour
 * in the reader's browser alone. Not a year: the storage migration's `delete` removes the public
 * copy of `.thumbs/`, and a redirect kept past it would point at nothing.
 */
export const PRIVATE_REDIRECT_CACHE_CONTROL = 'private, max-age=3600';

/**
 * How the reader reached the deck, which decides who may keep the answer (hardening HR-SD#5,
 * CRIT-M2): the decision's `via` when the route ran `authorize`, or the expiry of the thumbnail
 * grant (`s`) when the grant stood for the decision. The URL carries no identity, so a CDN that
 * keeps an answer serves it to the next requester of the same URL without asking anyone.
 */
export type ThumbStanding = { via: Via } | { grantExpiresAt: number };

export function isThumbWidth(value: number): value is ThumbWidth {
  return (THUMB_WIDTHS as readonly number[]).includes(value);
}

/** True for a value the URL's `r` may carry as a stamp. */
export function isThumbStamp(value: string | null | undefined): value is string {
  return typeof value === 'string' && STAMP_PATTERN.test(value);
}

/** The nearest allowed width for a requested one, so a `?w=300` still hits a cache bucket. */
export function nearestThumbWidth(value: number | null | undefined): ThumbWidth {
  if (value === null || value === undefined || !Number.isFinite(value)) return DEFAULT_THUMB_WIDTH;
  return THUMB_WIDTHS.reduce((best, w) =>
    Math.abs(w - value) < Math.abs(best - value) ? w : best,
  );
}

/**
 * A stamp of the slide's content: FNV-1a over its canonical JSON as eight hex digits, the same
 * arithmetic as the editor's `slideStamp` (apps/studio/src/editor/controller.tsx), so the name a
 * page asks for and the name the server stores agree (M3 item 5; SPEC-4 0.31).
 */
export function slideStamp(slide: Slide): string {
  const text = canonicalJson(slide);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export type ThumbRequest = {
  deckId: string;
  slideId: string;
  theme: Theme;
  width: ThumbRenderWidth;
  /** the stamp the URL carries as `r`; null when it carries none */
  r?: string | null;
};

export type ThumbResult = {
  /**
   * `bytes` carries the PNG; `stored` names the Blob URL the route redirects to; `pending` is a
   * capture nothing holds yet whose render runs behind the response (the route answers 204 and
   * the card keeps its plate, docs/archive/rounds/POLISH.md items 90 and 111)
   */
  kind: 'bytes' | 'stored' | 'pending';
  /** the PNG bytes, on their own ArrayBuffer so they can be a Response body */
  png?: Uint8Array<ArrayBuffer>;
  /** the Blob URL of a stored answer */
  url?: string;
  /** the stamp the answer is stored under */
  stamp: string;
  /** the slide's current stamp */
  current: string;
  revision: number;
  /** true when the answer was already in a cache (the disk or the store) */
  cached: boolean;
  source: 'disk' | 'blob' | 'render';
  /** false when an answer without `r` is an older stamp and the current one renders after the response */
  fresh: boolean;
  /** the render record the capture came from; absent on a cache hit */
  record?: RenderRecord;
};

let client: WorkerClient | undefined;

function worker(): WorkerClient {
  client ??= createWorkerClient(workerClientOptions());
  return client;
}

function assertSlug(name: string, value: string): void {
  if (!SLUG_PATTERN.test(value)) throw new RangeError(`${name} must be a slug`);
}

type DeckFacts = { revision: number; order: string[]; slides: Record<string, Slide> };

/** The deck's revision, slide order and slides from its store (SPEC 4.2); RangeError when the deck is missing. */
async function deckFacts(deckId: string): Promise<DeckFacts> {
  assertSlug('deckId', deckId);
  const { document } = await (await openDeckStore(deckId)).read();
  return {
    revision: document.deck.revision,
    order: document.deck.sections.flatMap((section) => section.slideIds),
    slides: document.slides,
  };
}

/** The deck's revision (SPEC 4.2); RangeError when the deck is missing. */
export async function deckRevision(deckId: string): Promise<number> {
  return (await deckFacts(deckId)).revision;
}

/** `<state>/thumbs/<deckId>/<stamp>/<theme>@<width>` under the state folder. */
export function thumbsDir(
  deckId: string,
  stamp: string,
  theme: Theme,
  width: ThumbRenderWidth,
): string {
  return join(stateDir(), 'thumbs', deckId, stamp, `${theme}@${width}`);
}

export function thumbPath(
  deckId: string,
  stamp: string,
  theme: Theme,
  width: ThumbRenderWidth,
  slideId: string,
): string {
  return join(thumbsDir(deckId, stamp, theme, width), `${slideId}.png`);
}

/**
 * The URL the client asks: the facade route with `w`, plus the revision as `r` so the browser
 * cache turns over with the document and a thumbnail of the last revision is never shown for
 * the current one, and the page's thumbnail grant as `s` (gslides-parity SPEC-3 8.13; report 04
 * F6: the route verifies it in enforce mode; server/render.ts `thumbGrant` hands the page one).
 */
export function thumbUrl(
  deckId: string,
  slideId: string,
  theme: Theme,
  width: ThumbWidth,
  revision: number,
  grant?: string,
): string {
  const signed = grant !== undefined && grant !== '' ? `&s=${encodeURIComponent(grant)}` : '';
  return `/api/render/${encodeURIComponent(slideId)}?deck=${encodeURIComponent(deckId)}&theme=${theme}&w=${width}&r=${revision}${signed}`;
}

/** Both twins' URLs, the `shot` a ShellItem or a Thumb takes. */
export function thumbShot(
  deckId: string,
  slideId: string,
  revision: number,
  width: ThumbWidth = DEFAULT_THUMB_WIDTH,
  grant?: string,
): { light: string; dark: string } {
  return {
    light: thumbUrl(deckId, slideId, 'light', width, revision, grant),
    dark: thumbUrl(deckId, slideId, 'dark', width, revision, grant),
  };
}

// ---------------------------------------------------------------------------------------------
// The two caches

/** Runs `work` after the response: inside Vercel's `waitUntil` when a request context exists, as a detached promise otherwise (a checkout). */
export function afterResponse(work: Promise<unknown>, label: string): void {
  const settled = work.catch((error: unknown) => {
    console.error(
      `turboslide thumbs: ${label}: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  try {
    waitUntil(settled);
  } catch {
    // no request context (the dev server, a test): the promise runs on its own
  }
}

/**
 * Whether a stored thumbnail is answered as a 302 to its URL (hardening K1#2; DATA-2): only an
 * object a browser can read by its URL, one on a public store. The split client of layout v2
 * (packages/store migrate.ts) routes `.thumbs/` with the documents to the private store, whose
 * URLs answer only with its token, so an object there is streamed: per object, because the URL
 * names the store that answered it, whichever the layout was when it was read. A deployment
 * whose one store is private (`TURBOSLIDE_BLOB_ACCESS=private`) streams every object, and so
 * does a URL that is no web address (a folder store's `file:`).
 */
export function storedThumbIsPublic(
  url: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.TURBOSLIDE_BLOB_ACCESS === 'private') return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  return !parsed.hostname.endsWith('.private.blob.vercel-storage.com');
}

/** A year: the stamp names the pixels, so the stored body never changes under its name (SPEC-4 0.31). */
export const THUMB_BLOB_MAX_AGE_S = 31_536_000;

/**
 * The widths one render of a slide stores. The first slide is the deck's cover, which /decks draws
 * at 320 px and then at 1280 px, so a render for either keeps both: the screenshot is 1600 px wide
 * whichever width asked for it, and a list opened after an edit has its sharp cover at once
 * instead of asking for a second render. The sharp one comes first, so a reader that finds the
 * small one finds the sharp one beside it.
 */
export function widthsToStore(
  order: readonly string[],
  slideId: string,
  width: ThumbRenderWidth,
): ThumbRenderWidth[] {
  const isCover = order[0] === slideId;
  return isCover && (width === DEFAULT_THUMB_WIDTH || width === COVER_THUMB_WIDTH)
    ? [COVER_THUMB_WIDTH, DEFAULT_THUMB_WIDTH]
    : [width];
}

/**
 * Downsizes one screenshot to every width of `widths`, on this instance's disk and in the store,
 * and answers the asked width's PNG. `stored` is false when the store kept none of them (no store,
 * or a frozen one). A width beside the asked one that fails is logged and costs the asked one
 * nothing.
 */
async function writeThumbs(
  screenshot: Uint8Array,
  request: Pick<ThumbRequest, 'deckId' | 'slideId' | 'theme' | 'width'>,
  widths: readonly ThumbRenderWidth[],
  stamp: string,
  blob: BlobClient | null,
): Promise<{ png: Uint8Array<ArrayBuffer>; stored: boolean }> {
  const { deckId, slideId, theme } = request;
  const image = await decodeImage(screenshot);
  let png: Uint8Array<ArrayBuffer> | undefined;
  let stored = false;
  for (const width of widths) {
    try {
      const bytes = new Uint8Array(await encodePngRgba(downsample(image, width)));
      const path = thumbPath(deckId, stamp, theme, width, slideId);
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, bytes);
      if (width === request.width) png = bytes;
      if (blob !== null && (await putThumb(blob, { ...request, width }, stamp, bytes)))
        stored = true;
    } catch (error) {
      if (width === request.width) throw error;
      console.error(
        `turboslide thumbs: ${deckId}/${slideId}@${width}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (png === undefined) throw new Error(`no ${request.width} px picture of ${deckId}/${slideId}`);
  return { png, stored };
}

/**
 * Puts a rendered thumbnail to the store under its stamp; false when the store refused it because
 * the layout record is frozen, or the deployment shares the public store before its cutover
 * (HR-K1#4b). The disk cache holds the PNG then, and a render after the freeze stores it.
 */
export async function putThumb(
  blob: BlobClient,
  request: Pick<ThumbRequest, 'deckId' | 'slideId' | 'theme' | 'width'>,
  stamp: string,
  bytes: Uint8Array,
): Promise<boolean> {
  const { deckId, theme, width, slideId } = request;
  try {
    await blob.put(thumbPathname(deckId, stamp, theme, width, slideId), bytes, {
      overwrite: true,
      contentType: 'image/png',
      cacheControlMaxAge: THUMB_BLOB_MAX_AGE_S,
    });
    return true;
  } catch (error) {
    if (isStorageFrozenError(error)) return false;
    throw error;
  }
}

/** Renders the slide at the deck's current state, writes the disk cache under `stamp` and, with a store, puts it there; `order` is the deck's slides, whose first keeps two widths (`widthsToStore`). */
async function renderThumb(
  request: ThumbRequest,
  order: readonly string[],
  stamp: string,
  blob: BlobClient | null,
): Promise<{ png: Uint8Array<ArrayBuffer>; record: RenderRecord }> {
  await ensureDeckAssets(request.deckId);
  const rendered = await worker().renderSlide({
    deckId: request.deckId,
    slideId: request.slideId,
    theme: request.theme,
    scale: 1,
  });
  // the put is what other instances read; it is awaited so a 302 issued next answers, the prune
  // is retention and runs behind the response
  const { png, stored } = await writeThumbs(
    rendered.png,
    request,
    widthsToStore(order, request.slideId, request.width),
    stamp,
    blob,
  );
  if (blob !== null && stored) {
    afterResponse(
      pruneThumbs(blob, request.deckId, request.slideId, request.theme, THUMB_KEEP),
      `prune ${request.deckId}/${request.slideId}`,
    );
  }
  return { png, record: rendered.record };
}

/** The renders this instance is making now, by picture: what `renderBehind` does not start twice. */
const rendering = new Map<string, number>();

function renderKey(request: Omit<ThumbRequest, 'r'>, order: readonly string[], stamp: string) {
  const { deckId, slideId, theme, width } = request;
  return [deckId, slideId, theme, stamp, ...widthsToStore(order, slideId, width)].join('/');
}

/** Runs `work` with `keys` marked as being rendered. */
async function whileRendering<T>(keys: readonly string[], work: () => Promise<T>): Promise<T> {
  for (const key of keys) rendering.set(key, (rendering.get(key) ?? 0) + 1);
  try {
    return await work();
  } finally {
    for (const key of keys) {
      const left = (rendering.get(key) ?? 1) - 1;
      if (left > 0) rendering.set(key, left);
      else rendering.delete(key);
    }
  }
}

/**
 * Renders behind the response, once: a list opened right after an edit asks for the cover several
 * times while the save's own render runs, and each ask would start Chromium again.
 */
function renderBehind(
  request: ThumbRequest,
  order: readonly string[],
  stamp: string,
  blob: BlobClient,
  what: string,
): void {
  const key = renderKey(request, order, stamp);
  if (rendering.has(key)) return;
  afterResponse(
    whileRendering([key], () => renderThumb(request, order, stamp, blob)),
    `${what} ${request.deckId}/${request.slideId}@${request.width}`,
  );
}

/**
 * One thumbnail: the disk, the store, else the worker's render downsized and stored (SPEC-4 0.31).
 * `blob` is the store's client when the studio runs on the `blob` tier (root.ts exportBlobClient),
 * null on the file and tmp tiers; `access` decides whether a stored answer is a URL or bytes.
 */
export async function getThumbnail(
  request: ThumbRequest,
  options: {
    blob?: BlobClient | null;
    /** forces the answer for every stored object; by default each object's URL decides (K1#2) */
    access?: 'public' | 'private';
    /**
     * On the blob tier, a request that names a stamp (`r`, the home cards) and finds nothing
     * stored for the slide answers `pending` and renders behind the response instead of running
     * Chromium inside the request (docs/archive/rounds/POLISH.md items 90 and 111): a listing of cards whose
     * decks never had a capture queued one render per card per load, and the cards stayed plates
     * while the renders ran. The next view of the card reads the stored copy. A request without a
     * stamp (the Import slides dialog's pictures) and a checkout with no store render now.
     */
    renderBehind?: boolean;
  } = {},
): Promise<ThumbResult> {
  assertSlug('deckId', request.deckId);
  assertSlug('slideId', request.slideId);
  // an unsaved draft (gslides-parity SPEC 6.1) has no folder yet: opening its store would create
  // one, and a visit to /new must write nothing; the page keeps its live clone on the 404
  if (await isUnsavedDraft(request.deckId))
    throw new RangeError(`no deck ${request.deckId} until its first write`);
  const facts = await deckFacts(request.deckId);
  const slide = facts.slides[request.slideId];
  if (slide === undefined) throw new RangeError(`no slide ${request.slideId} in ${request.deckId}`);
  const current = slideStamp(slide);
  const named = isThumbStamp(request.r) ? request.r : null;
  const stamp = named ?? current;
  const blob = options.blob === undefined ? await exportBlobClient() : options.blob;
  // a stored object is a 302 when a browser can read its URL, streamed otherwise (K1#2)
  const redirects = (url: string): boolean =>
    options.access === undefined ? storedThumbIsPublic(url) : options.access === 'public';
  const { revision } = facts;

  // 1. this instance's disk
  const path = thumbPath(request.deckId, stamp, request.theme, request.width, request.slideId);
  if (existsSync(path)) {
    return {
      kind: 'bytes',
      png: new Uint8Array(readFileSync(path)),
      stamp,
      current,
      revision,
      cached: true,
      source: 'disk',
      fresh: true,
    };
  }

  // 1b. a stamp named that is not the slide's content stamp (the home cards name the deck's
  // revision): the copy the capture on save wrote to this disk under the content stamp is the
  // same pixels for this revision (thumbs step 2b below says why; card-thumb.ts writes it)
  if (named !== null && named !== current) {
    const byContent = thumbPath(
      request.deckId,
      current,
      request.theme,
      request.width,
      request.slideId,
    );
    if (existsSync(byContent)) {
      return {
        kind: 'bytes',
        png: new Uint8Array(readFileSync(byContent)),
        stamp: current,
        current,
        revision,
        cached: true,
        source: 'disk',
        fresh: true,
      };
    }
  }

  // 2. the store, under the asked stamp
  if (blob !== null) {
    const pathname = thumbPathname(
      request.deckId,
      stamp,
      request.theme,
      request.width,
      request.slideId,
    );
    const stored = await blob.head(pathname);
    if (stored !== null) {
      if (redirects(stored.url)) {
        return {
          kind: 'stored',
          url: stored.url,
          stamp,
          current,
          revision,
          cached: true,
          source: 'blob',
          fresh: true,
        };
      }
      const fetched = await blob.get(pathname);
      if (fetched !== null) {
        const png = new Uint8Array(fetched.bytes);
        mkdirSync(join(path, '..'), { recursive: true });
        writeFileSync(path, png);
        return {
          kind: 'bytes',
          png,
          stamp,
          current,
          revision,
          cached: true,
          source: 'blob',
          fresh: true,
        };
      }
    }
    // 2b. a stamp named that is not the slide's content stamp (the home cards name the deck's
    // revision, `r=<revision>`, decks.index.tsx) and not stored under that name: the copy the
    // capture on save stored under the slide's current content stamp is the same pixels for this
    // revision, so it answers as fresh (the product round, docs/archive/rounds/PRODUCT.md 3.6; the row
    // decks.card.thumbnail-slide-1: before this every card whose revision named no stored copy
    // rendered in Chromium on the request, and the cards stayed plates while the renders queued)
    if (named !== null && named !== current) {
      const byContent = thumbPathname(
        request.deckId,
        current,
        request.theme,
        request.width,
        request.slideId,
      );
      const storedCurrent = await blob.head(byContent);
      if (storedCurrent !== null) {
        if (redirects(storedCurrent.url)) {
          return {
            kind: 'stored',
            url: storedCurrent.url,
            stamp: current,
            current,
            revision,
            cached: true,
            source: 'blob',
            fresh: true,
          };
        }
        const fetched = await blob.get(byContent);
        if (fetched !== null) {
          return {
            kind: 'bytes',
            png: new Uint8Array(fetched.bytes),
            stamp: current,
            current,
            revision,
            cached: true,
            source: 'blob',
            fresh: true,
          };
        }
      }
    }
    // 3. nothing under the named stamp or the current one: the newest stored thumbnail of the
    // slide answers now and the current one renders behind the response when it is not that
    // one (stale while revalidate; a request that named a stamp is answered as not fresh, so the
    // route's cache rule is the revalidating one and the older pixels never pin the new name)
    {
      const newest = storedThumbs(
        await blob.list(thumbsPrefix(request.deckId)),
        request.deckId,
        request.slideId,
        request.theme,
        request.width,
      )[0];
      if (newest !== undefined) {
        renderBehind(request, facts.order, current, blob, 'refresh');
        if (redirects(newest.url)) {
          return {
            kind: 'stored',
            url: newest.url,
            stamp: newest.key.stamp,
            current,
            revision,
            cached: true,
            source: 'blob',
            fresh: false,
          };
        }
        const fetched = await blob.get(newest.pathname);
        if (fetched !== null) {
          return {
            kind: 'bytes',
            png: new Uint8Array(fetched.bytes),
            stamp: newest.key.stamp,
            current,
            revision,
            cached: true,
            source: 'blob',
            fresh: false,
          };
        }
      }
    }
  }

  // 4. the render: behind the response for a card on the blob tier, now otherwise
  if (options.renderBehind === true && named !== null && blob !== null) {
    renderBehind(request, facts.order, current, blob, 'render');
    return {
      kind: 'pending',
      stamp,
      current,
      revision,
      cached: false,
      source: 'render',
      fresh: false,
    };
  }
  const rendered = await renderThumb(request, facts.order, stamp, blob);
  return {
    kind: 'bytes',
    png: rendered.png,
    stamp,
    current,
    revision,
    cached: false,
    source: 'render',
    fresh: true,
    record: rendered.record,
  };
}

/**
 * The cache rule for an answer (SPEC-4 0.31; hardening HR-SD#5, CRIT-M2), by the reader's
 * standing, as `setDeckCacheHeader` (decks.ts) decides for a deck read. A reader who reached the
 * deck as anyone would (its general access, `via: 'open'`, or the published player's token,
 * `via: 'publish'`) gets the public rules: immutable for a year when the URL names the stamp of
 * the current pixels, a minute at the CDN otherwise. A URL that carries the thumbnail grant is
 * kept at the CDN for no longer than the grant is good for, and never immutable. Every other
 * reader (the owner, a grant holder, a link holder, an agent, the admin) gets a `private` rule,
 * so no shared cache keeps a restricted deck's picture under a URL that anyone may request: their
 * own browser keeps a stamped answer of the current pixels for a year (the cards on /decks are
 * read from it on the next visit), and nothing keeps any other answer.
 */
export function thumbCacheControl(options: {
  revisionInUrl: boolean;
  standing: ThumbStanding;
  now?: number;
}): string {
  const { standing } = options;
  if ('grantExpiresAt' in standing) {
    const seconds = Math.floor((standing.grantExpiresAt - (options.now ?? Date.now())) / 1000);
    if (seconds <= 0) return PRIVATE_CACHE_CONTROL;
    // an answer that is not the URL's current pixels keeps the minute of the unstamped rule
    return `public, s-maxage=${options.revisionInUrl ? seconds : Math.min(seconds, 60)}`;
  }
  if (standing.via === 'open' || standing.via === 'publish')
    return options.revisionInUrl ? IMMUTABLE_CACHE_CONTROL : REVALIDATE_CACHE_CONTROL;
  return options.revisionInUrl ? PRIVATE_IMMUTABLE_CACHE_CONTROL : PRIVATE_CACHE_CONTROL;
}

/**
 * The cache rule of a 302 to the stored object: never a shared cache, since its location is the
 * stored object's URL; an hour in the reader's browser when the URL names the stamp of the
 * current pixels, so the owner's cards on /decks do not ask the function again on every visit.
 */
export function thumbRedirectCacheControl(revisionInUrl: boolean): string {
  return revisionInUrl ? PRIVATE_REDIRECT_CACHE_CONTROL : PRIVATE_CACHE_CONTROL;
}

/** The response headers every thumbnail answer carries, redirect or body. */
export function thumbHeaders(
  result: ThumbResult,
  request: ThumbRequest,
  options: { revisionInUrl: boolean; standing: ThumbStanding; now?: number },
): Record<string, string> {
  return {
    // an answer that is not the current pixels never takes the immutable year, whatever the URL
    // named: the next request under the same name reads the refreshed copy
    'cache-control': thumbCacheControl({
      revisionInUrl: options.revisionInUrl && result.fresh,
      standing: options.standing,
      ...(options.now !== undefined ? { now: options.now } : {}),
    }),
    etag: `"${request.deckId}-${result.stamp}-${request.slideId}-${request.theme}-${request.width}"`,
    'x-turboslide-revision': String(result.revision),
    'x-turboslide-stamp': result.stamp,
    'x-turboslide-fresh': result.fresh ? '1' : '0',
    'x-turboslide-thumb': `${request.width}x${Math.round((request.width * SHEET.height) / SHEET.width)}`,
    'x-turboslide-cached': result.cached ? '1' : '0',
    'x-turboslide-source': result.source,
    'x-turboslide-worker': worker().mode,
  };
}

/**
 * The HTTP response for a thumbnail: a 302 to the store's URL for a stored answer on a public
 * store, the PNG body otherwise. The body's cache rule is `thumbCacheControl`'s. The 302 is
 * `private` for every reader (HR-SD#5): its location is the stored object's URL, which no shared
 * cache may hand to another requester, and which the storage migration deletes, so a redirect is
 * kept an hour at most, by the reader's browser alone (`thumbRedirectCacheControl`).
 */
export function thumbResponse(
  result: ThumbResult,
  request: ThumbRequest,
  options: { revisionInUrl: boolean; standing: ThumbStanding; now?: number },
): Response {
  const headers = thumbHeaders(result, request, options);
  if (result.kind === 'pending') {
    /* the capture is rendering behind this response: nothing to draw yet, never a 502 (item
       111); the card keeps its plate and the next view asks again */
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'cache-control': 'private, no-store',
        'x-turboslide-thumb': 'pending',
      },
    });
  }
  if (result.kind === 'stored' && result.url !== undefined) {
    return new Response(null, {
      status: 302,
      headers: {
        ...headers,
        'cache-control': thumbRedirectCacheControl(options.revisionInUrl && result.fresh),
        location: result.url,
      },
    });
  }
  const png = result.png ?? new Uint8Array(new ArrayBuffer(0));
  return new Response(png, {
    headers: {
      ...headers,
      'content-type': 'image/png',
      'content-length': String(png.byteLength),
    },
  });
}

// ---------------------------------------------------------------------------------------------
// The warm

export type WarmInput = { deckId: string; theme: Theme; width?: ThumbWidth; slideIds?: string[] };

export type WarmResult = {
  revision: number;
  /** slide ids whose thumbnail is in a cache now */
  ready: string[];
  /** slide ids the worker could not render, with the reason */
  failed: { slideId: string; error: string }[];
  /** how many were rendered by this call, against those already cached */
  rendered: number;
  cached: number;
  ms: number;
  /** the editor's warm call answered before the job ran; the captures land through /api/render (warm.ts) */
  queued?: boolean;
};

/**
 * Every missing thumbnail of a theme in one render job (`slideIds` in one CLI run, so Chromium
 * launches once), then downsized from the job's records and stored under each slide's current
 * stamp, on this instance's disk and in the store when there is one. In local mode the records
 * point at files in the worker's cache; over HTTP the worker holds them, so each is fetched
 * through `renderSlide`, a cache hit after the job. Called by the editor for the grid's first
 * tiles on the first entry into grid mode and for the home card after the first saved write.
 */
export async function warmThumbs(
  input: WarmInput,
  options: { blob?: BlobClient | null } = {},
): Promise<WarmResult> {
  const t = performance.now();
  assertSlug('deckId', input.deckId);
  // an unsaved draft (gslides-parity SPEC 6.1) has nothing the worker can read: the page keeps
  // its live clones until the first write creates the deck and the editor warms again
  if (await isUnsavedDraft(input.deckId)) {
    return {
      revision: 0,
      ready: [],
      failed: [],
      rendered: 0,
      cached: 0,
      ms: Math.round(performance.now() - t),
    };
  }
  const width = input.width ?? DEFAULT_THUMB_WIDTH;
  const { revision, order, slides } = await deckFacts(input.deckId);
  const wanted = input.slideIds ? input.slideIds.filter((id) => order.includes(id)) : order;
  const blob = options.blob === undefined ? await exportBlobClient() : options.blob;
  const stampOf = (slideId: string): string | null => {
    const slide = slides[slideId];
    return slide === undefined ? null : slideStamp(slide);
  };
  const ready: string[] = [];
  const failed: WarmResult['failed'] = [];
  const missing: string[] = [];
  const has = async (slideId: string, stamp: string, w: ThumbRenderWidth): Promise<boolean> =>
    existsSync(thumbPath(input.deckId, stamp, input.theme, w, slideId)) ||
    (blob !== null &&
      (await blob.head(thumbPathname(input.deckId, stamp, input.theme, w, slideId))) !== null);
  for (const slideId of wanted) {
    const stamp = stampOf(slideId);
    if (stamp === null) continue;
    let all = true;
    for (const w of widthsToStore(order, slideId, width)) all &&= await has(slideId, stamp, w);
    (all ? ready : missing).push(slideId);
  }
  const cached = ready.length;
  // marked as being rendered, so the list's own asks for these pictures start no second render
  const keys = missing.map((slideId) =>
    renderKey({ ...input, width, slideId }, order, stampOf(slideId) ?? ''),
  );
  const render = async (): Promise<void> => {
    const w = worker();
    const byId = new Map<string, RenderRecord>();
    try {
      await ensureDeckAssets(input.deckId);
      const job = await w.submit('render', {
        deckId: input.deckId,
        slideIds: missing,
        themes: [input.theme],
        scale: 1,
      });
      const done = await w.wait(job.id, 300_000);
      if (done.status !== 'done')
        throw new Error(done.error?.message ?? `render job ${done.id} ${done.status}`);
      const result = done.result as RenderJobResult | undefined;
      for (const record of result?.records ?? []) byId.set(record.slideId, record);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const slideId of missing) failed.push({ slideId, error: message });
      return;
    }
    for (const slideId of missing) {
      const stamp = stampOf(slideId);
      if (stamp === null) continue;
      try {
        const record = byId.get(slideId);
        let png: Uint8Array | undefined;
        if (record && existsSync(record.image)) png = new Uint8Array(readFileSync(record.image));
        else {
          const rendered = await w.renderSlide({
            deckId: input.deckId,
            slideId,
            theme: input.theme,
            scale: 1,
          });
          png = rendered.png;
        }
        const { stored } = await writeThumbs(
          png,
          { deckId: input.deckId, slideId, theme: input.theme, width },
          widthsToStore(order, slideId, width),
          stamp,
          blob,
        );
        if (blob !== null && stored)
          await pruneThumbs(blob, input.deckId, slideId, input.theme, THUMB_KEEP);
        ready.push(slideId);
      } catch (error) {
        failed.push({ slideId, error: error instanceof Error ? error.message : String(error) });
      }
    }
  };
  if (missing.length > 0) await whileRendering(keys, render);
  return {
    revision,
    ready,
    failed,
    rendered: ready.length - cached,
    cached,
    ms: Math.round(performance.now() - t),
  };
}
