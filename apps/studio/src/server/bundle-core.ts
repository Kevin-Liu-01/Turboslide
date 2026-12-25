import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { bearerToken } from '@turboslide/agent/http/auth';
import { refuse } from '@turboslide/agent/http/errors';
import { safeEqual } from '@turboslide/identity/safe-equal';
import { versionWithStandIns } from '@turboslide/identity/stand-in';
import type { StandIns } from '@turboslide/identity/stand-in';
import { defaultPaths } from '@turboslide/render-worker/paths';
import { SLUG_PATTERN } from '@turboslide/schema/ids';
import {
  ACCESS_FILE,
  deckPrefix,
  isBlobExistsError,
  pushDeckDir,
} from '@turboslide/store/blob-store';
import { BUNDLE_MAX_BYTES, listDeckFiles } from '@turboslide/store/bundle';
import { packDeckDir } from '@turboslide/store/pack';
import type { PackedBundle } from '@turboslide/store/pack';
import { unpackBundle } from '@turboslide/store/unpack';
import type { UnpackResult } from '@turboslide/store/unpack';

import {
  deckDir,
  ensureDeckAssets,
  ensureDecks,
  exportBlobClient,
  isHosted,
  openDeckStore,
  stateDir,
  workerPaths,
} from './root';
import type { AuthContext } from './authorize';
import { purgedWrite } from './shared-copy';
import { storedFileLink } from './stored-files';
import { sanitizeUploadSvg } from './upload';

/**
 * Deck transfer on the server (docs/deck-transfer.md; Kevin's directive of 2026-09-11: copy a
 * deck into the hosted app, or connect the local slides with it). exportDeckBundle packs a deck
 * the store holds (synced, its twins on disk) and importDeckBundle writes a bundle into the folder
 * the store owns, pushing it to the Blob store on that backend, so a deck pushed from a checkout
 * appears on every instance. The two routes (routes/api/decks.bundle.ts, decks.$deckId.bundle.ts)
 * are the adapters for the CLI's `deck push` and `deck pull`, behind the bearer token of the
 * deployment (SPEC 11); the studio's own page reaches them through the server functions below,
 * which mint a short-lived signed ticket the route accepts in place of the bearer, so the browser
 * never holds TURBOSLIDE_TOKEN (docs/hosting.md section 6, option 2). This module is Node only
 * (node:crypto for the tickets, the store and the worker paths) and is imported by the two routes
 * and by bundle.ts, whose server functions are what the pages import: a page module must not
 * reach node:crypto, which Vite's dev server externalizes for the browser with a throw at module
 * evaluation (measured 2026-09-11: /deck/gt-brand never hydrated while the tickets lived in the
 * module the pages imported). createServerFn appears only under apps/studio/src/server (SPEC 3.3
 * item 4).
 */

/** How long a ticket stays valid: long enough for a download to start, short enough to forget. */
export const TICKET_TTL_MS = 10 * 60 * 1000;
export const TICKET_QUERY = 't';
export const DOWNLOAD_PURPOSE = 'bundle-download';
export const UPLOAD_PURPOSE = 'bundle-upload';
/** The subject an upload ticket names: any deck. */
export const ANY_SUBJECT = '*';

/** `i` is the minting identity (gslides-parity SPEC-3 8.2: "bundle tickets carry the identity"). */
type Ticket = { p: string; s: string; i: string; exp: number; nonce: string };

type Shared = { secret?: Buffer };

const shared = globalThis as typeof globalThis & { __turboslideBundleTickets?: Shared };

/**
 * The signing key: the deployment's bearer token when set (every instance of the deployment
 * shares it, so a ticket minted on one instance verifies on another), else the download secret,
 * else a per-process random key (a checkout: one process serves every request).
 */
function secret(): Buffer {
  shared.__turboslideBundleTickets ??= {};
  const state = shared.__turboslideBundleTickets;
  if (state.secret === undefined) {
    const seed = process.env.TURBOSLIDE_TOKEN || process.env.TURBOSLIDE_DOWNLOAD_SECRET;
    state.secret = seed
      ? createHmac('sha256', 'turboslide-bundle').update(seed).digest()
      : randomBytes(32);
  }
  return state.secret;
}

function sign(body: string): string {
  return createHmac('sha256', secret()).update(body).digest('hex');
}

/** The identity a ticket names when the minting request had none (a checkout's tests). */
export const ANONYMOUS_TICKET_IDENTITY = 'anonymous';

/**
 * A ticket for one purpose and subject, valid for TICKET_TTL_MS, naming the identity that asked
 * for it (SPEC-3 8.2; report 04 F1: a ticket minted for one person can no longer replace any
 * deck as anyone). The route reads the identity back through `verifyTicket` and runs
 * `authorize()` for it against the target deck.
 */
export function signTicket(
  purpose: string,
  subject: string,
  identity: string = ANONYMOUS_TICKET_IDENTITY,
  now: number = Date.now(),
): string {
  const ticket: Ticket = {
    p: purpose,
    s: subject,
    i: identity,
    exp: now + TICKET_TTL_MS,
    nonce: randomBytes(8).toString('hex'),
  };
  const body = Buffer.from(JSON.stringify(ticket), 'utf8').toString('base64url');
  return `${body}.${sign(body)}`;
}

/**
 * The identity of a ticket that is well formed, signed here, unexpired and names the purpose and
 * subject; null otherwise. A round two ticket without an identity reads as anonymous.
 */
export function ticketIdentity(
  token: string,
  purpose: string,
  subject: string,
  now: number = Date.now(),
): string | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const given = token.slice(dot + 1);
  if (!safeEqual(given, sign(body))) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as unknown;
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const ticket = parsed as Partial<Ticket>;
  if (
    ticket.p !== purpose ||
    ticket.s !== subject ||
    typeof ticket.exp !== 'number' ||
    ticket.exp < now
  )
    return null;
  return typeof ticket.i === 'string' && ticket.i !== '' ? ticket.i : ANONYMOUS_TICKET_IDENTITY;
}

/** True when the ticket is well formed, signed here, unexpired and names the purpose and subject. */
export function verifyTicket(
  token: string,
  purpose: string,
  subject: string,
  now: number = Date.now(),
): boolean {
  return ticketIdentity(token, purpose, subject, now) !== null;
}

export type BundleRouteAdmission =
  /** the studio page's ticket: the identity it was minted for */
  | { kind: 'ticket'; identity: string }
  /** the deployment's bearer: the bootstrap admin */
  | { kind: 'bearer' }
  /** a live API key: its owner with its scopes (route-caller.ts; `deck push` and `deck pull` send it) */
  | { kind: 'key'; ctx: AuthContext }
  /** a checkout without a token: the localhost holder */
  | { kind: 'open' };

/**
 * The bundle routes' rule: a valid ticket for the purpose and subject (the studio's own page),
 * else the bearer token when TURBOSLIDE_TOKEN is set, else open (a checkout, the rule of the
 * export and render routes). Returns the 401 Response to send, or how the request was admitted,
 * so the route can run `authorize()` for the ticket's identity (SPEC-3 6.3, 8.2).
 */
function bundleRouteAdmission(
  request: Request,
  purpose: string,
  subject: string,
): Response | BundleRouteAdmission {
  const url = new URL(request.url);
  const ticket = url.searchParams.get(TICKET_QUERY);
  if (ticket !== null) {
    const identity = ticketIdentity(ticket, purpose, subject);
    if (identity !== null) return { kind: 'ticket', identity };
  }
  const token = process.env.TURBOSLIDE_TOKEN;
  if (token === undefined || token === '') return { kind: 'open' };
  const given = bearerToken(request);
  if (given !== undefined && safeEqual(given, token)) return { kind: 'bearer' };
  return refuse(
    401,
    'unauthorized',
    'bearer token required: send Authorization: Bearer <TURBOSLIDE_TOKEN> or an API key, or ask the studio page for a ticket',
  );
}

/**
 * `bundleRouteAdmission` with a live API key admitted in the bearer's place (the post-deploy
 * review: `turboslide deck push` and `deck pull` send the key `turboslide login` saved, and the
 * routes answered 401 to it). The key's context is what the route decides the deck for.
 */
export async function bundleRouteAdmissionWithKey(
  request: Request,
  purpose: string,
  subject: string,
  keyContext: (request: Request) => Promise<AuthContext | null>,
): Promise<Response | BundleRouteAdmission> {
  const admission = bundleRouteAdmission(request, purpose, subject);
  if (!(admission instanceof Response)) return admission;
  const ctx = await keyContext(request);
  return ctx === null ? admission : { kind: 'key', ctx };
}

/** The round two shape of the rule: the 401 Response, or null when the request may proceed. */
export function bundleRouteAuth(
  request: Request,
  purpose: string,
  subject: string,
): Response | null {
  const admission = bundleRouteAdmission(request, purpose, subject);
  return admission instanceof Response ? admission : null;
}

function requireSlug(deckId: string): void {
  if (!SLUG_PATTERN.test(deckId)) throw new TypeError('deckId must be a slug');
}

/**
 * The deck as a bundle: synced from the store, its twins on disk, packed with its versions. For
 * a caller who may not share the deck (`people`, access.ts readerPeople) each version's author is
 * its stand-in, as the window's version list names it (hardening HR-SD#1; verifier pass 3, V3-1).
 * The log stays in the bundle: a replace removes every stored file the bundle does not carry
 * (importDeckBundle), so a bundle without its log would end the deck's history on a pull and a
 * push back.
 */
export async function exportDeckBundle(
  deckId: string,
  people: StandIns | null = null,
): Promise<PackedBundle> {
  requireSlug(deckId);
  // a RangeError when the deck is missing (404 in the route); the sync brings the documents down,
  // and `records()` the whole version log: a Blob mirror that held no record reads the newest
  // records alone (hardening PS#1), and the pack reads the folder
  await (await openDeckStore(deckId)).records();
  await ensureDeckAssets(deckId);
  return packDeckDir(
    deckDir(deckId),
    people === null ? {} : { version: (record) => versionWithStandIns(record, people) },
  );
}

/**
 * Stores a bundle where any instance can serve it (the blob backend), for a download over a
 * function's response cap: `bundles/<deckId>/<stamp>-<random>/<fileName>`. Returns the download
 * route's link for the caller, `ctx` when the route has it (hardening K1#5a: never the store's
 * address, which is public before the private store's cutover and unreadable after it), or null
 * on the other backends.
 */
export async function storeBundleCopy(
  deckId: string,
  fileName: string,
  zip: Uint8Array,
  ctx?: AuthContext,
): Promise<string | null> {
  const client = await exportBlobClient();
  if (client === null) return null;
  const folder = `${Date.now().toString(36)}-${randomBytes(6).toString('hex')}`;
  const path = `bundles/${deckId}/${folder}/${fileName}`;
  await client.put(path, zip, {
    overwrite: false,
    contentType: 'application/zip',
  });
  return storedFileLink({ path, deckId, name: fileName }, ctx);
}

export type ImportBundleOptions = {
  as?: string;
  replace?: boolean;
  /**
   * Writes a new deck's access record after the unpack and before the deck reaches the store
   * (hardening K1#3, the fix of verifier pass 1 F3): the record carries the deck's random asset
   * key, so the store's keyed client writes the twins under `d/<id>/<assetKey>/` and no twin is
   * ever at the address made from the deck id. Not called for a replaced deck, which keeps its
   * record. A failure removes the unpacked deck and nothing reaches the store.
   */
  recordNewDeck?: (deckId: string) => Promise<void>;
};

export type ImportedBundle = UnpackResult & {
  /** the editor path of the deck on this studio */
  editUrl: string;
  /** the deck was uploaded to the Blob store (the blob backend) */
  pushed: boolean;
};

/** Derived files of a deck that no longer match it after a replace: thumbnails and the render cache. */
function purgeDerived(deckId: string): void {
  const paths = workerPaths();
  const workerDir = paths === undefined ? defaultPaths().workerDir : paths.workerDir;
  for (const dir of [join(stateDir(), 'thumbs', deckId), join(workerDir, 'cache', deckId)]) {
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Writes a bundle as a deck of this studio: validated and unpacked into the store's folder (a
 * taken id gets a free sibling unless `replace`), a new deck's record written (`recordNewDeck`),
 * then, on the blob backend, uploaded with deck.json last and the store's stale files of a
 * replaced deck removed, so the next instance lists and opens it. Every svg under assets/ is
 * written as the upload's sanitizer answers it, and the answer's `sanitized` names the files it
 * dropped something from. A TypeError names what a refused bundle got wrong (400 in the route).
 */
export async function importDeckBundle(
  zip: Uint8Array,
  options: ImportBundleOptions = {},
): Promise<ImportedBundle> {
  if (zip.byteLength > BUNDLE_MAX_BYTES) {
    throw new TypeError(
      `the bundle is ${zip.byteLength} bytes; a bundle is at most ${BUNDLE_MAX_BYTES}`,
    );
  }
  if (options.as !== undefined) requireSlug(options.as);
  const decks = await ensureDecks();
  const result = await unpackBundle(zip, {
    decksDir: decks.decksDir,
    ...(options.as !== undefined ? { as: options.as } : {}),
    replace: options.replace === true,
    exists: (deckId) => decks.has(deckId),
    // every svg the bundle carries goes through the upload's sanitizer before it is written, on
    // every store, as an uploaded one does (upload.ts `sanitizeUploadSvg`): the assets route and
    // the Blob store serve these files, so a bundle is no way around the intake
    sanitizeSvg: sanitizeUploadSvg,
  });
  if (result.replaced) purgeDerived(result.deckId);
  /* records precede decks (H3): the record, and with it the asset key, is in the store before
     the first twin is written there; a record that is not written leaves no deck behind */
  const recorded = !result.replaced && options.recordNewDeck !== undefined;
  if (recorded) {
    try {
      await options.recordNewDeck!(result.deckId);
    } catch (error) {
      rmSync(result.dir, { recursive: true, force: true });
      throw error;
    }
  }
  let pushed = false;
  const client = await exportBlobClient();
  if (client !== null && decks.kind === 'blob') {
    try {
      const push = () =>
        pushDeckDir(client, result.deckId, result.dir, { overwrite: result.replaced });
      // the upload replaces the deck without a commit, so the CDN's copies of it go here
      await (result.replaced ? purgedWrite(result.deckId, push) : push());
    } catch (error) {
      rmSync(result.dir, { recursive: true, force: true });
      // the record this call wrote leaves with the deck; what part of the deck reached the store
      // has no deck.json (pushed last), so it is no deck, as before the record went first
      if (recorded)
        await client.del([`${deckPrefix(result.deckId)}${ACCESS_FILE}`]).catch(() => undefined);
      if (isBlobExistsError(error)) {
        throw new TypeError(
          `decks/${result.deckId} appeared in the store meanwhile; run the upload again`,
        );
      }
      throw error;
    }
    if (result.replaced) {
      // files of the old deck the new one does not carry: removed slides, old versions, leases.
      // Never the access record, which a bundle never carries (BUNDLE_DROPS): a replaced deck
      // keeps its record (H3: a deck without one is closed to everyone), and with it its key
      const kept = new Set<string>([ACCESS_FILE]);
      const files = listDeckFiles(result.dir);
      for (const relative of [...files.documents, ...files.assets]) kept.add(relative);
      const prefix = deckPrefix(result.deckId);
      const stale = (await client.list(prefix))
        .map((entry) => entry.pathname)
        .filter((pathname) => !kept.has(pathname.slice(prefix.length)));
      if (stale.length > 0) await client.del(stale);
    }
    pushed = true;
  }
  return { ...result, editUrl: `/edit/${result.deckId}`, pushed };
}

/** A URL the upload route may fetch a bundle from: the deck store's Blob host, and localhost in a checkout. */
export function isAllowedBundleSource(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  if (
    url.protocol === 'https:' &&
    (host.endsWith('.blob.vercel-storage.com') || host === 'blob.vercel-storage.com')
  )
    return true;
  if (!isHosted() && (url.protocol === 'http:' || url.protocol === 'https:')) {
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '[::1]' ||
      host.endsWith('.localhost')
    );
  }
  return false;
}

/**
 * Fetches a bundle from a stored copy (the `{ url }` form of the upload route, for bundles over a
 * function's 4.5 MB request body cap): the host must be allowed, redirects are refused and the
 * bytes are capped at BUNDLE_MAX_BYTES.
 */
export async function fetchBundleFromUrl(raw: string): Promise<Uint8Array> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new TypeError(`"${raw}" is not a URL`);
  }
  if (!isAllowedBundleSource(url)) {
    throw new TypeError(
      `the studio fetches bundles only from the deck store's Blob host (*.blob.vercel-storage.com); ${url.host} is not allowed`,
    );
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new TypeError(`${url.host} answered ${response.status} for the bundle`);
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > BUNDLE_MAX_BYTES)
    throw new TypeError(
      `the stored bundle is ${length} bytes; a bundle is at most ${BUNDLE_MAX_BYTES}`,
    );
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > BUNDLE_MAX_BYTES)
    throw new TypeError(
      `the stored bundle is ${bytes.byteLength} bytes; a bundle is at most ${BUNDLE_MAX_BYTES}`,
    );
  return bytes;
}
