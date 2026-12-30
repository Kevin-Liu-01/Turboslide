// The BlobClient over @vercel/blob (the hosting round). Server only: the studio's Nitro plugin
// imports this module and hands the client to the store; nothing the browser bundles reaches it.
// Reads that must be current go through `get(..., { useCache: false })`, which the SDK serves from
// origin storage instead of the CDN cache (an overwritten blob is otherwise served stale for up to
// its cache-control max-age, one minute at least); public URLs stay for the asset twins the
// browser fetches. The token comes from BLOB_READ_WRITE_TOKEN, the variable Vercel sets when a
// store is connected to the project (docs/hosting.md).
import {
  BlobNotFoundError,
  BlobPreconditionFailedError,
  del,
  get,
  head,
  list,
  put,
} from '@vercel/blob';

import type { BlobClient, BlobEntry } from './blob-store.ts';
import {
  BlobExistsError,
  BlobPreconditionError,
  BlobStaleReadError,
  CDN_LAG_MS,
} from './blob-store.ts';

/** How often a body read asks the CDN again while its copy lags the version the caller named. */
const CDN_LAG_STEP_MS = 250;
import { blobAccessStore } from './access-store.ts';
import {
  keyedTwinsClient,
  sharedPublicClient,
  splitBlobClient,
  twinKeyResolver,
} from './migrate.ts';
import type { Env } from './select.ts';
import { BLOB_TOKEN_VARIABLE, PRIVATE_TOKEN_VARIABLES, sharesPublicStore } from './select.ts';

/** The store's access level; `public` is what the twins need. TURBOSLIDE_BLOB_ACCESS overrides. */
export const BLOB_ACCESS_VARIABLE = 'TURBOSLIDE_BLOB_ACCESS';

type Access = 'public' | 'private';

/**
 * The max age of a document put on a public store (hardening K1#1, DATA-2): a copy a browser or
 * the CDN took before the documents move to the private store expires within a minute, instead
 * of the store's default of a month.
 */
export const PUBLIC_DOCUMENT_MAX_AGE_S = 60;

/** The most paths Vercel Blob takes in one delete. */
const DELETE_MAX = 1000;

/** A year for a twin: its name carries its digest and is never overwritten (SPEC-3 0.26). */
export const TWIN_MAX_AGE_S = 31_536_000;

/** True for a twin of a deck (`decks/<id>/assets/`, `d/<id>/<assetKey>/`) or an avatar (`u/`). */
export function isTwinPath(pathname: string): boolean {
  return (
    pathname.startsWith('d/') ||
    pathname.startsWith('u/') ||
    /^decks\/[^/]+\/assets\//.test(pathname)
  );
}

/**
 * The max age a put on a public store carries when the caller names none: a year for a twin,
 * a minute for everything else (documents, records, produced files).
 */
export function publicMaxAge(pathname: string): number {
  return isTwinPath(pathname) ? TWIN_MAX_AGE_S : PUBLIC_DOCUMENT_MAX_AGE_S;
}

type WithMeta = {
  pathname: string;
  url: string;
  size?: number | null;
  uploadedAt?: Date | string;
  etag?: string;
};

/**
 * One version string for one stored body: `head`, `list` and `put` answer the strong etag
 * (`"fc8e..."`) while `get({ useCache: false })` answers the same value as a weak validator
 * (`W/"fc8e..."`), and `ifMatch` accepts only the strong form (measured against the live store on
 * 2026-09-11: every commit answered "Precondition failed" until the prefix was dropped).
 */
export function strongEtag(etag: string): string {
  return etag.startsWith('W/') ? etag.slice(2) : etag;
}

function entryOf(blob: WithMeta): BlobEntry {
  const uploaded =
    blob.uploadedAt instanceof Date ? blob.uploadedAt.toISOString() : (blob.uploadedAt ?? '');
  return {
    pathname: blob.pathname,
    url: blob.url,
    size: typeof blob.size === 'number' ? blob.size : 0,
    version: blob.etag !== undefined && blob.etag !== '' ? strongEtag(blob.etag) : uploaded,
    ...(uploaded === '' ? {} : { uploadedAt: uploaded }),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// The SDK's error classes are anonymous (`var BlobNotFoundError = class extends BlobError`), so
// their `name` is never the class name; a class check with the message as the fallback (measured
// on the first blob-backed preview: `head()` of a missing blob surfaced as "Vercel Blob: The
// requested blob does not exist" and every page answered 500).
function isNotFound(error: unknown): boolean {
  return (
    error instanceof BlobNotFoundError || /requested blob does not exist/i.test(errorMessage(error))
  );
}

function isPreconditionFailed(error: unknown): boolean {
  return (
    error instanceof BlobPreconditionFailedError || /precondition failed/i.test(errorMessage(error))
  );
}

async function bytesOf(stream: ReadableStream<Uint8Array> | null): Promise<Uint8Array> {
  if (stream === null) return new Uint8Array();
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * The private store of storage layout v2 (gslides-parity SPEC-3 2.2, 11.5): its read write token.
 * Set, `vercelDocumentsClient` opens it and `splitBlobClient` (migrate.ts) puts every document
 * there once `migrate-storage plan` has run; unset, the deployment runs layout v1 on the public
 * store alone.
 */
export const DOCUMENTS_TOKEN_VARIABLE = 'TURBOSLIDE_BLOB_PRIVATE_TOKEN';

/**
 * The names the token is read under, in order (hardening K1#4): the variable docs/hosting.md
 * names, then the one the Vercel dashboard makes when the store is connected to the project with
 * the prefix `TURBOSLIDE_BLOB_PRIVATE` (`<prefix>_READ_WRITE_TOKEN`). The list lives in select.ts,
 * which `sharesPublicStore` reads without the Vercel SDK.
 */
export const DOCUMENTS_TOKEN_VARIABLES = PRIVATE_TOKEN_VARIABLES;

/** The variable that holds the private store's token in this environment, or null. */
export function documentsTokenVariable(env: Env = process.env): string | null {
  for (const name of DOCUMENTS_TOKEN_VARIABLES) {
    const token = env[name];
    if (token !== undefined && token !== '') return name;
  }
  return null;
}

export function hasDocumentsToken(env: Env = process.env): boolean {
  return documentsTokenVariable(env) !== null;
}

export type VercelClientOptions = {
  /** the variable holding the token; `BLOB_READ_WRITE_TOKEN` by default */
  tokenVariable?: string;
  /** the access of every put; `TURBOSLIDE_BLOB_ACCESS` (public unless `private`) by default */
  access?: Access;
};

/** The private documents store's client (layout v2); a TypeError names the variable when it is unset. */
export function vercelDocumentsClient(env: Env = process.env): BlobClient {
  return vercelBlobClient(env, {
    tokenVariable: documentsTokenVariable(env) ?? DOCUMENTS_TOKEN_VARIABLE,
    access: 'private',
  });
}

/** The SDK's own switch for its retry loop; the store leaves it off unless the deployment sets it. */
export const SDK_RETRIES_VARIABLE = 'VERCEL_BLOB_RETRIES';

/**
 * The SDK's retry loop off, unless the deployment set the variable itself (the focus round,
 * cycle 3 fix round; the blob tier budget): `@vercel/blob` retries a network error or a 5xx up
 * to VERCEL_BLOB_RETRIES times (10 by default) with waits of 1, 2, 4 ... seconds inside every
 * call, which under the store's concurrency limit multiplied one refused head into a chain of
 * them and a 10 s deadline into a timeout. The store's own layers retry instead, on a budget:
 * the blob channel's poll backs off exponentially to 60 s (realtime/blob.ts, pulse.ts), the room
 * client sends a refused write again after the wait the answer names (room-client.ts), and the
 * seed upload is tried again by the next request that finds no manifest (blob-store.ts
 * `seedOnce`). The SDK reads the variable at call time from `process.env`, so it is set once
 * here; a 429 was never retried by the SDK (it bails with `retryAfter`).
 */
function disableSdkRetries(): void {
  if (process.env[SDK_RETRIES_VARIABLE] === undefined) process.env[SDK_RETRIES_VARIABLE] = '0';
}

export function vercelBlobClient(
  env: Env = process.env,
  options: VercelClientOptions = {},
): BlobClient {
  disableSdkRetries();
  const variable = options.tokenVariable ?? BLOB_TOKEN_VARIABLE;
  const token = env[variable];
  if (token === undefined || token === '') {
    throw new TypeError(
      variable === BLOB_TOKEN_VARIABLE
        ? `${BLOB_TOKEN_VARIABLE} is not set; connect a Blob store to the project`
        : `${variable} is not set; create the private store and set its token (docs/hosting.md, the private store)`,
    );
  }
  const access: Access =
    options.access ?? (env[BLOB_ACCESS_VARIABLE] === 'private' ? 'private' : 'public');
  return {
    // every call carries the caller's signal as the SDK's `abortSignal` (blob-store.ts
    // BlobCallOptions): the bounded client fires it at the deadline, which ends the SDK's own
    // retry chain (async-retry, VERCEL_BLOB_RETRIES attempts with growing waits) there instead
    // of letting it run on for minutes after the store gave up on the call (the focus round,
    // cycle 3; boundedBlobClient says what that did on the enforce preview)
    async head(pathname, options) {
      try {
        return entryOf(await head(pathname, { token, abortSignal: options?.signal }));
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
    async get(pathname, options) {
      // `useCache: false` reaches the SDK's uncached path for private stores alone; a public
      // store's body comes from the CDN, whose copy lags an overwrite at the same pathname, so a
      // caller that names the version it expects (BlobCallOptions.version) is answered only by a
      // copy carrying it, read again every CDN_LAG_STEP_MS until CDN_LAG_MS has passed
      const started = Date.now();
      for (;;) {
        let result;
        try {
          result = await get(pathname, {
            access,
            token,
            useCache: false,
            abortSignal: options?.signal,
          });
        } catch (error) {
          if (isNotFound(error)) return null;
          throw error;
        }
        if (result === null) return null;
        const entry = entryOf(result.blob);
        if (options?.version === undefined || entry.version === options.version)
          return { entry, bytes: await bytesOf(result.stream) };
        await result.stream?.cancel().catch(() => undefined);
        if (Date.now() - started >= CDN_LAG_MS)
          throw new BlobStaleReadError(pathname, options.version);
        await new Promise((resolve) => setTimeout(resolve, CDN_LAG_STEP_MS));
        if (options?.signal?.aborted) throw options.signal.reason ?? new Error('aborted');
      }
    },
    uncached: () => Promise.resolve(access === 'private'),
    async list(prefix, options) {
      const out: BlobEntry[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({
          token,
          prefix,
          limit: 1000,
          abortSignal: options?.signal,
          ...(cursor === undefined ? {} : { cursor }),
        });
        for (const blob of page.blobs) out.push(entryOf(blob));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor !== undefined);
      return out;
    },
    async folders(prefix, options) {
      const out = new Set<string>();
      let cursor: string | undefined;
      do {
        const page = await list({
          token,
          // the store's top level is the listing without a prefix
          ...(prefix === '' ? {} : { prefix }),
          limit: 1000,
          mode: 'folded',
          abortSignal: options?.signal,
          ...(cursor === undefined ? {} : { cursor }),
        });
        for (const folder of page.folders) out.add(folder);
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor !== undefined);
      return [...out].sort();
    },
    async files(prefix, options) {
      const out: BlobEntry[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({
          token,
          ...(prefix === '' ? {} : { prefix }),
          limit: 1000,
          mode: 'folded',
          abortSignal: options?.signal,
          ...(cursor === undefined ? {} : { cursor }),
        });
        for (const blob of page.blobs) out.push(entryOf(blob));
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor !== undefined);
      return out;
    },
    async put(pathname, bytes, options) {
      // the caller's max age, else on a public store the path's (publicMaxAge); a private
      // store's objects are read with the token alone, so its default stays
      const maxAge =
        options.cacheControlMaxAge ?? (access === 'public' ? publicMaxAge(pathname) : undefined);
      try {
        // the SDK's PutBody names Buffer, not Uint8Array; the copy is the bytes' own view
        const result = await put(
          pathname,
          Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
          {
            access,
            token,
            addRandomSuffix: false,
            allowOverwrite: options.overwrite,
            abortSignal: options.signal,
            ...(options.contentType === undefined ? {} : { contentType: options.contentType }),
            ...(options.ifMatch === undefined ? {} : { ifMatch: options.ifMatch }),
            // the object's own max age (gslides-parity SPEC-4 0.31; build-4/b4.md R1): the
            // thumbnail cache's stamped objects take a year; hardening K1#1 above
            ...(maxAge === undefined ? {} : { cacheControlMaxAge: maxAge }),
          },
        );
        return entryOf(result);
      } catch (error) {
        if (isPreconditionFailed(error)) throw new BlobPreconditionError(pathname);
        if (/already exists/i.test(errorMessage(error))) throw new BlobExistsError(pathname);
        throw error;
      }
    },
    async del(pathnames, options) {
      if (pathnames.length === 0) return;
      for (let i = 0; i < pathnames.length; i += DELETE_MAX)
        await del(pathnames.slice(i, i + DELETE_MAX), { token, abortSignal: options?.signal });
    },
  };
}

/**
 * The client a deployment opens (gslides-parity SPEC-3 2.2, 11.5): with the private store's token
 * set, one client over both stores that routes documents by the layout record (`splitBlobClient`);
 * without it, the public store alone (layout v1). On a deployment that shares the public store and
 * has no private store's token, that public store refuses every put and removal of a path that is
 * not public (`sharedPublicClient`, HR-K1#6), so no such client writes a document or a produced
 * file where production's are read, or puts back the documents production's `delete` removed. The
 * studio's hosting plugin registers the result as `HostingProviders.blob`.
 */
export function layoutBlobClient(env: Env = process.env): BlobClient {
  const legacy = vercelBlobClient(env);
  const shared = sharesPublicStore(env);
  if (!hasDocumentsToken(env)) return keyedClient(shared ? sharedPublicClient(legacy) : legacy);
  const documents = vercelDocumentsClient(env);
  const base = splitBlobClient({ legacy, documents }, { sharedPublicStore: shared });
  return keyedClient(base, shared ? legacy : null);
}

/**
 * The client with a keyed deck's twins under `d/<id>/<assetKey>/` (hardening K1#3; migrate.ts
 * `keyedTwinsClient`): the key is read from the deck's access record through the same client, and
 * again at each removal. With `sharedPublic`, the public store another environment reads, a twin
 * removal leaves only from under a key the deck's public record does not hold (HR-K1#4b).
 */
export function keyedClient(base: BlobClient, sharedPublic: BlobClient | null = null): BlobClient {
  const fresh = (
    read: (deckId: string) => Promise<{ deckId: string; assetKey: string } | null>,
  ) => {
    const keyOf = twinKeyResolver(read);
    return Object.assign(keyOf, {
      fresh: (deckId: string) => {
        keyOf.forget(deckId);
        return keyOf(deckId);
      },
    });
  };
  const records = blobAccessStore(base);
  const keyOf = fresh(async (deckId) => (await records.read(deckId))?.record ?? null);
  if (sharedPublic === null) return keyedTwinsClient(base, keyOf, { freshKeyOf: keyOf.fresh });
  const published = blobAccessStore(sharedPublic);
  const sharedKeyOf = fresh(async (deckId) => (await published.read(deckId))?.record ?? null);
  return keyedTwinsClient(base, keyOf, { freshKeyOf: keyOf.fresh, sharedKeyOf: sharedKeyOf.fresh });
}
