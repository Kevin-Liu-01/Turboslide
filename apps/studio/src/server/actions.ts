import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { createDispatcher } from '@turboslide/agent/dispatch';
import type { ActionContext, Dispatcher } from '@turboslide/agent/dispatch';
import { registerReadActions } from '@turboslide/agent/http/readers';
import type { StudioSession } from '@turboslide/agent/http/sessions';
import { setIntakePolicy, setSsrfReporter } from '@turboslide/headless/capture/shared';
import { registerDeckActions } from '@turboslide/cli/commands/deck';
import type { DeckCopyInput, DeckIdInput, DeckListInput } from '@turboslide/cli/commands/deck';
import { registerRecordActions } from '@turboslide/cli/record-actions';
import type { RecordDeps } from '@turboslide/cli/record-actions';
import type { Caller } from '@turboslide/cli/records/access';
import { registerBrandActions } from '@turboslide/cli/brand-actions';
import { registerStoreActions, slideImport } from '@turboslide/cli/store-actions';
import type { SlideImportInput, StoreActionDeps } from '@turboslide/cli/store-actions';
import { labelFor } from '@turboslide/identity/labels';
import { normalizeName } from '@turboslide/identity/names';
import type { DeckSource } from '@turboslide/mcp/resources';
import { parseJsonResult, runTurboslide } from '@turboslide/render-worker/cli';
import { clientPaths, createWorkerClient, localQueue } from '@turboslide/render-worker/client';
import type { WorkerClient } from '@turboslide/render-worker/client';
import type { Queue } from '@turboslide/render-worker/queue';
import type { SheetJobResult } from '@turboslide/render-worker/jobs/sheet';
import { cacheDir, defaultPaths } from '@turboslide/render-worker/paths';
import type { Asset } from '@turboslide/schema/assets';
import type { CanvasBoxes } from '@turboslide/schema/canvas';
import type { DeckDocument, Slide } from '@turboslide/schema/deck';
import { isActionId } from '@turboslide/schema/actions';
import type { ActionId } from '@turboslide/schema/actions';
import { makeDiagram } from '@turboslide/schema/diagrams';
import { ConflictError, ForbiddenError, GoneError } from '@turboslide/schema/errors';
import type { ExportReport } from '@turboslide/schema/export';
import { SLUG_PATTERN } from '@turboslide/schema/ids';
import type { Author } from '@turboslide/schema/mutations';
import { THEME_NAMES } from '@turboslide/schema/render';
import type { RenderRecord, Theme } from '@turboslide/schema/render';
import { loadDeckDir, openFileStore } from '@turboslide/store/file-store';
import type { FileStore } from '@turboslide/store/file-store';
import { checkRevision } from '@turboslide/store/hosted';
import type { HostedDecks } from '@turboslide/store/hosted';
import { AssetExistsError } from '@turboslide/store/store';
import type { DeckStore } from '@turboslide/store/store';
import {
  StaleRevisionError,
  deckIdFor,
  deleteTemplate,
  readDefaultTemplateId,
  readTemplateIndex,
  renameTemplate,
  saveTemplate,
  setDefaultTemplate,
  templateIdForName,
  templateSlides,
  updateTemplate,
} from '@turboslide/store/templates';
import type { CreateDeckInput } from '@turboslide/store/templates';
import {
  COMPOSITE,
  CONTENT,
  INSET,
  PAD,
  PANEL,
  RAIL,
  SEMANTIC,
  SHEET,
  SWATCH_PLATES,
  TOKENS,
} from '@turboslide/theme/tokens';

import { placeInsert } from '../editor/place-insert';
import { hostedAccessHooks, readerOwnIds, readerPeople } from './access';
import { dispatcherWithStandIns } from './stand-ins';
import { templateNameTaken } from './template-manager';
import type { StandIns } from './stand-ins';
import { listingScope } from './deck-scope';
import { runsDeployment } from './deployment-admin';
import type { ListingScope } from './deck-scope';
import { registerStoreStatusActions } from './agent-actions';
import { registerAssistActions } from './assist';
import { requestRunId } from '@turboslide/agent/http/auth';

import { agentAuth, onOpenCheckout } from './auth';
import {
  DeniedError,
  authorize,
  bootstrapAgentContext,
  denialBody,
  identityLabel,
  namedDeckCheck,
} from './authorize';
import type { AuthContext, NamedDeckCheck } from './authorize';
import {
  ADMIN_ONLY,
  registerAccountActions,
  registerAdminActions as registerAccountAdminActions,
} from './auth/actions';
import type { ActionRequestFacts } from './auth/actions';
import { selectAvatarStore } from './auth/avatar-tier';
import { requestIdentity } from './auth/identity';
import type { RequestIdentity } from './auth/identity';
import { viewScopeOf } from './sessions.server';
import { isSecureRequest } from './auth/session';
import {
  COMMENT_ACTION_IDS,
  notificationList,
  notificationMarkRead,
  notificationSettings,
  runCommentAction,
} from './comments';
import type { NotificationCaller } from './comments';
import { FLAG_DEFAULTS, assertFlag, flagOn, setFlag } from './flags';
import type { FlagName } from './flags';
import { lintLists } from './lint';
import { logSecurityEvent } from './log';
import { measureSlidesThroughWorker } from './measure';
import { registerMigrateStorage } from './migrate';
import { getRequest, setResponseHeader } from './next/request-scope';
import {
  closeRoom,
  commentCallerFor,
  decideFor,
  inboxActorsFor,
  keyRoomIdentity,
  purgeRoom,
  realtimeChannel,
  realtimeTier,
  requestIdentity as roomIdentity,
  roomBackedStore,
} from './room';
import type { EarlierAttempt, Idempotency } from './idempotency';
import { keyedStore, replayStore } from './idempotency';
import { isDoChannel } from '@turboslide/realtime/do';
import {
  deckDir,
  ensureDeckAssets,
  ensureDecks,
  exportBlobClient,
  isHosted,
  openDeckStore,
  repoRoot,
  stateDir,
  storeSelection,
  workerClientOptions,
} from './root';
import { purgeEveryDeck } from './shared-copy';
import { studioSessions } from './sessions';
import { boundedCapture, frameFileLister, scheduleFramePrune } from './shader-frames';
import type { FramePruneDeps } from './shader-frames';
import { deleteUpload, readUpload, sanitizeUploadSvg } from './upload';

/**
 * The dispatcher behind the hosted agent surface (SPEC 7.1 "one action table"; MILESTONES M4
 * item 1): what POST /api/actions/:action and the /mcp tools run. It is the same composition the
 * CLI's `turboslide mcp` makes over a deck directory, with two differences the studio's rules
 * force: renders, sheets and exports go through the render worker (SPEC 3.3 item 7, never
 * Chromium in the web app), and the read handlers come from @turboslide/agent/http/readers over
 * the store's normalized document. The writes are the CLI's own store actions
 * (@turboslide/cli/store-actions registerStoreActions), so every transport runs one
 * implementation; leases are enforced for agent authors by the store itself (packages/store
 * lease.ts) and `force` arrives in the action context from the request (the store actions read
 * `ctx.force`, the CLI's --force).
 *
 * view.goto is registered only when a studio page is attached to the deck (server/sessions.ts):
 * the command runs in that page through window.turboslide.studio and the page's view state comes
 * back, so the tool list an MCP client reads is what it can call (SPEC 7.3).
 *
 * This module is server only (node:fs, the worker client); the routes import it, nothing under
 * the client bundle does.
 */

/**
 * The deck a read without ?deck= addresses. A write that lands on a deck and names none is refused
 * before this deck opens (agent-gate.ts writesBoundDeck), so no write falls back to the seed deck.
 */
export const DEFAULT_DECK = 'gt-brand';

/** What the latest sheet of a deck and theme is, for deck://sheet/<theme>; per process. */
type SheetPaths = { image: string; map: string };

const SHEETS = Symbol.for('turboslide.studio.sheets');
type SheetStore = Map<string, SheetPaths>;

function latestSheets(): SheetStore {
  const holder = globalThis as unknown as Record<symbol, SheetStore | undefined>;
  holder[SHEETS] ??= new Map();
  return holder[SHEETS];
}

let client: WorkerClient | undefined;

function worker(): WorkerClient {
  client ??= createWorkerClient(workerClientOptions());
  return client;
}

export function storeFor(deckId: string): FileStore {
  if (!SLUG_PATTERN.test(deckId)) throw new RangeError('deckId must be a slug');
  const dir = deckDir(deckId);
  if (!existsSync(join(dir, 'deck.json'))) throw new RangeError(`No deck ${deckId} under decks/`);
  return openFileStore({ dir });
}

/** The worker's cached records for a revision, both themes, 1x (server/lint.ts reads the same files). */
export function cachedRecords(
  deckId: string,
  revision: number,
  slideIds: readonly string[],
): RenderRecord[] {
  const paths = defaultPaths();
  const out: RenderRecord[] = [];
  for (const theme of THEME_NAMES) {
    const dir = cacheDir(paths, deckId, revision, theme, 1);
    if (!existsSync(dir)) continue;
    for (const slideId of slideIds) {
      const file = join(dir, `${slideId}.json`);
      if (!existsSync(file)) continue;
      try {
        out.push(JSON.parse(readFileSync(file, 'utf8')) as RenderRecord);
      } catch {
        // a half-written cache file: the rendered layer skips this slide
      }
    }
  }
  return out;
}

/** The facade URL of one render; the revision names the pixels (server/render.ts imageUrl). */
export function renderUrl(
  deckId: string,
  slideId: string,
  theme: Theme,
  scale: 1 | 2,
  revision: number,
): string {
  return `/api/render/${encodeURIComponent(slideId)}?deck=${encodeURIComponent(deckId)}&theme=${theme}&scale=${scale}&revision=${revision}`;
}

/**
 * Reads an image the MCP server names: a facade URL from render.slide (the worker answers from its
 * cache) or a file path from a deck:// resource (the cached render or a sheet), for image content.
 */
export async function readRenderUrl(url: string): Promise<Uint8Array> {
  if (!url.startsWith('/api/render/')) return new Uint8Array(await readFile(url));
  const parsed = new URL(url, 'http://localhost');
  const match = /^\/api\/render\/([^/?]+)$/.exec(parsed.pathname);
  if (match === null) throw new RangeError(`${url} is not a render URL`);
  const slideId = decodeURIComponent(match[1] ?? '');
  const deckId = parsed.searchParams.get('deck') ?? DEFAULT_DECK;
  const theme: Theme = parsed.searchParams.get('theme') === 'dark' ? 'dark' : 'light';
  const scale: 1 | 2 = parsed.searchParams.get('scale') === '2' ? 2 : 1;
  await ensureDeckAssets(deckId);
  const rendered = await worker().renderSlide({ deckId, slideId, theme, scale });
  return rendered.png;
}

type SlideIds = 'all' | string[];

function orderOf(document: DeckDocument): string[] {
  return document.deck.sections.flatMap((section) => section.slideIds);
}

/** Registers render.slide, render.sheet, export.run, judge.bundle and build.run over the render worker and the CLI. */
function registerWorkerActions(dispatcher: Dispatcher, deckId: string, store: FileStore): void {
  dispatcher.register('render.slide', async (input) => {
    const {
      slideIds,
      themes = ['light', 'dark'],
      scale = 1,
    } = input as {
      slideIds: SlideIds;
      themes?: Theme[];
      scale?: 1 | 2;
    };
    const { document } = await store.read();
    const ids = slideIds === 'all' ? orderOf(document) : slideIds;
    for (const id of ids)
      if (document.slides[id] === undefined) throw new RangeError(`No slide "${id}"`);
    const records: RenderRecord[] = [];
    const images: string[] = [];
    await ensureDeckAssets(deckId);
    // sequential: the local queue runs one Chromium at a time and the machine is shared
    for (const slideId of ids) {
      for (const theme of themes) {
        const rendered = await worker().renderSlide({ deckId, slideId, theme, scale });
        const url = renderUrl(deckId, slideId, theme, scale, rendered.record.revision);
        records.push({ ...rendered.record, image: url });
        images.push(url);
      }
    }
    return { records, images };
  });

  dispatcher.register('render.sheet', async (input) => {
    const { slideIds, themes, cols, thumb, numbered, overlay } = input as {
      slideIds: SlideIds;
      themes?: Theme[];
      cols?: number;
      thumb?: number;
      numbered?: boolean;
      overlay?: 'lint' | 'plate';
      out?: string;
    };
    const job = await worker().submit('sheet', {
      deckId,
      slideIds,
      ...(themes !== undefined ? { themes } : {}),
      ...(cols !== undefined ? { cols } : {}),
      ...(thumb !== undefined ? { thumb } : {}),
      ...(numbered !== undefined ? { numbered } : {}),
      ...(overlay !== undefined ? { overlay } : {}),
    });
    const done = await worker().wait(job.id, 600_000);
    if (done.status !== 'done') throw new Error(done.error?.message ?? 'the sheet job failed');
    const result = done.result as SheetJobResult;
    const sheets = result.sheets.map((sheet) => {
      latestSheets().set(`${deckId}:${sheet.theme}`, { image: sheet.png, map: sheet.map });
      return {
        theme: sheet.theme,
        image: sheet.png,
        cells: sheet.cellMap.cells.map((cell) => ({
          slideId: cell.slideId,
          n: cell.n,
          box: cell.box,
        })),
      };
    });
    return { sheets };
  });

  dispatcher.register('export.run', async (input) => {
    const {
      out: _out,
      slideIds: _slideIds,
      baseline: _baseline,
      ...rest
    } = input as Record<string, unknown>;
    // the output directory is the worker's job directory, never a caller-chosen path (SPEC 11)
    const job = await worker().submit('export', { deckId, ...rest });
    const done = await worker().wait(job.id, 900_000);
    if (done.status !== 'done') throw new Error(done.error?.message ?? 'the export job failed');
    const report = (done.result as { report?: ExportReport } | undefined)?.report;
    if (report === undefined) throw new Error('export.run: the export job produced no report');
    return report;
  });

  dispatcher.register('judge.bundle', async (input) => {
    const { slideIds, out } = input as { slideIds: SlideIds; out: string };
    // the bundle lands under the repository's derived directory, named by the caller's base name
    const dir = join(repoRoot(), '.turboslide', 'http', 'judge', deckId);
    mkdirSync(dir, { recursive: true });
    const name = basename(out).replace(/[^a-zA-Z0-9._-]/g, '_') || 'judge';
    const run = await runTurboslide([
      'judge',
      'bundle',
      ...(slideIds === 'all' ? ['all'] : slideIds),
      '--deck',
      store.dir,
      '--out',
      join(dir, name),
      '--json',
    ]);
    return parseJsonResult<{ dir: string; files: string[]; revision: number }>(run, 'judge bundle');
  });

  dispatcher.register('build.run', async (input) => {
    const { out, budgetMB = 16 } = input as { out: string; budgetMB?: number; quality?: number };
    // the file lands under the repository's derived directory, named by the caller's base name
    const dir = join(repoRoot(), '.turboslide', 'http', 'build', deckId);
    mkdirSync(dir, { recursive: true });
    const name = basename(out).replace(/[^a-zA-Z0-9._-]/g, '_') || 'deck.html';
    const path = join(dir, name.endsWith('.html') ? name : `${name}.html`);
    const run = await runTurboslide([
      'build',
      '--deck',
      store.dir,
      '--out',
      path,
      '--budget',
      String(budgetMB),
      '--json',
    ]);
    const built = parseJsonResult<{
      path: string;
      bytes: number;
      budgetBytes: number;
      overBudget: boolean;
      missing: string[];
      failed: { path: string; error: string }[];
    }>(run, 'build');
    return {
      path: built.path,
      bytes: built.bytes,
      assertions: [
        {
          name: 'budget',
          passed: !built.overBudget,
          detail: `${built.bytes} of ${built.budgetBytes} bytes`,
        },
        {
          name: 'assets',
          passed: built.missing.length === 0 && built.failed.length === 0,
          detail:
            built.missing.length + built.failed.length === 0
              ? 'every asset inlined'
              : `${built.missing.length} missing, ${built.failed.length} failed`,
        },
      ],
    };
  });
}

/**
 * The intake policy of the studio's dispatchers (gslides-parity SPEC-3 8.6, 11.5 R0; report 04
 * F3 fix steps 1 and 2): the HTTP, MCP and window transports all run through this composition,
 * so a caller never names a file on the server (`allowPaths: false`), and on a hosted store the
 * loopback names leave the allowlist (`hosted`). The CLI and `turboslide mcp` over stdio run in
 * their own process with the checkout policy. A fetch the pinned lookup refuses (a name resolving
 * to a private address) is one `ssrf.refused` line.
 *
 * The svg branch (docs/archive/rounds/FEATURES.md 4.7; docs/archive/rounds/VECTOR.md 4.2):
 * every studio process carries the logo route's own parser (logo-sanitize.ts, an allowlist over
 * elements and attributes) under the upload's 2 MB cap with the upload's two sentences (upload.ts
 * `sanitizeUploadSvg`), whatever its store: the intake sanitizes an svg before sharp reads it,
 * keeps the sanitized file as the asset's vector and rasterizes a PNG twin (packages/headless
 * intake.ts). A checkout's file store serves its uploads from the studio's origin as a hosted one
 * does, so it gets the same branch (until 2026-12-15 the intake ran it on hosted stores alone).
 * The features round's `TURBOSLIDE_SVG_RASTER` is unread since the vector round
 * (docs/archive/rounds/VECTOR.md 4.7).
 */
function setStudioIntakePolicy(): void {
  setIntakePolicy({
    allowPaths: false,
    hosted: isHosted(),
    svgRaster: { sanitize: sanitizeUploadSvg },
  });
  setSsrfReporter((event) =>
    logSecurityEvent({
      event: 'ssrf.refused',
      reason: `${event.reason}: ${event.host}`,
      status: 400,
    }),
  );
}

/**
 * The actions @turboslide/materials/actions implements that this dispatcher serves from it
 * (registerAssetActions; kept as a literal so the materials module stays out of this module's
 * static graph). `picture.materialize` is round three's (gslides-parity SPEC-3 10.4): it replaces
 * the store actions' registration of the same id because the materials package carries the
 * dither pipeline. The two background writes of 10.5 stay the record actions' (one write per
 * call, the file, url and upload forms through asset.add), as on the CLI.
 */
const ASSET_ACTION_IDS = [
  'asset.add',
  'asset.dither',
  'asset.capture',
  'material.capture',
  'material.list',
  'picture.materialize',
] as const;

/**
 * The shader library's ids the materials package registers (docs/archive/rounds/FEATURES.md 5.8; B5's
 * `registerAssetActions`): the catalog with thumbnails and the control ranges, the insert, the
 * block write, the client capture's frame write, the hosted capture, the PNG render for an agent,
 * and the kit's background slot (P1). Written as strings and filtered through `isActionId` (the
 * pattern of agent-actions.ts `SERVER_SIDE_WINDOW_ACTIONS_F1`), so this module typechecks and
 * answers on a tree where B5's entries in `packages/schema/src/actions.ts` are not merged yet;
 * once they are, each id answers through the lazily loaded materials dispatcher like
 * `material.capture` does. `shader.frame` is one implementation on every transport (SPEC 7.1; the
 * materials package's `shaderFrame`, with the presigned upload a frame over the body cap needs);
 * what the studio adds around it is the orphan prune behind the response (5.5; `FRAME_WRITE_IDS`).
 */
const SHADER_ASSET_ACTION_IDS: ReadonlyArray<ActionId> = (
  [
    'shader.list',
    'shader.insert',
    'shader.set',
    'shader.frame',
    'shader.capture',
    'shader.render',
    'slide.setBackgroundShader',
  ] as readonly string[]
).filter(isActionId);

/** The ids whose write leaves a frame behind, after which the orphan prune is due (5.5). */
const FRAME_WRITE_IDS: ReadonlyArray<ActionId> = (
  ['shader.frame', 'shader.capture'] as readonly string[]
).filter(isActionId);

/**
 * The ids whose handler launches the hosted capture browser (docs/archive/rounds/FEATURES.md 5.5; audit-shaders
 * 1): each runs under `boundedCapture`, through the render worker's local queue, and answers
 * `RenderError` with the one sentence after 30 s or on a browser failure.
 */
const CAPTURE_ACTION_IDS: ReadonlyArray<ActionId> = (
  [
    'material.capture',
    'shader.capture',
    'slide.setBackgroundMaterial',
    'slide.setBackgroundShader',
  ] as readonly string[]
).filter(isActionId);

/** The render worker's local queue of this process, the one the captures share with the renders (one browser at a time). */
function captureQueue(): Queue | undefined {
  try {
    return localQueue(clientPaths(process.env), (line) => {
      if (process.env.TURBOSLIDE_AGENT_LOG === '1') console.error(`worker: ${line}`);
    });
  } catch {
    return undefined;
  }
}

/** A hosted capture under the 30 s bound (5.5), through the worker's queue when this process has one. */
function boundedHostedCapture<T>(deckId: string, id: string, run: () => Promise<T>): Promise<T> {
  return boundedCapture(run, {
    queue: captureQueue(),
    label: `${deckId} ${id}`,
    log: (line) => console.error(`turboslide ${line}`),
  });
}

/**
 * Registers asset.add, asset.dither, asset.capture, material.capture and material.list with
 * handlers that load @turboslide/materials/actions on first call. The module is loaded lazily,
 * not imported at the top, because the route files that import this module (routes/mcp.ts,
 * routes/api/actions.$action.ts) are in the client's module graph and the materials package
 * reaches the headless package and playwright-core, whose vite import made the dev server's
 * dependency optimizer fail on fsevents (measured on the M5 integration; the production build
 * tree-shakes it either way). sharp and the capture browser run on this process's Node side only.
 */
function assetDispatcherLoader(
  dispatcher: Dispatcher,
  deckId: string,
  store: FileStore,
  deckStore: DeckStore,
): () => Promise<Dispatcher> {
  let inner: Promise<Dispatcher> | undefined;
  const load = (): Promise<Dispatcher> => {
    inner ??= import('@turboslide/materials/actions').then(({ registerAssetActions }) => {
      setStudioIntakePolicy();
      const d = createDispatcher();
      // the hosted store with the mirror folder as `dir` (gslides-parity SPEC-3 8.5, 0.39; report
      // 10 F49): the record commit goes through the Blob protocol and `putAsset` reaches the store,
      // so a twin added on one instance is served by every instance
      const hosted: DeckStore & { readonly dir: string } = { ...deckStore, dir: store.dir };
      registerAssetActions(d, {
        store: hosted,
        cwd: repoRoot(),
        // the intake policy of the studio's transports (SPEC-3 8.5, 8.6; b4.md request 2.4.4,
        // b5.md request 5): no file paths, the hosted rules on a hosted store, the presigned
        // uploads of server/upload.ts, and the deck dispatcher for the canvas conversion a
        // background picture needs (integrator, merge 2)
        allowPaths: false,
        hosted: isHosted(),
        readUpload,
        // the largest free rectangle for an agent's shader.insert (docs/archive/rounds/FEATURES.md section 1,
        // the placement decision; build/b5.md R5, the studio half): the same rule the gallery's
        // insert follows in the controller (place-insert.ts's `material` kind)
        placeInsert: (slide: Slide, size: readonly [number, number]) =>
          placeInsert(slide, 'material', size).pos,
        dispatch: (id, input, context) => dispatcher.dispatch(id, input, context),
        log: (line) => {
          if (process.env.TURBOSLIDE_AGENT_LOG === '1') console.error(`agent ${deckId}: ${line}`);
        },
      });
      return d;
    });
    return inner;
  };
  return load;
}

/**
 * The logo picker's ids (docs/archive/rounds/FEATURES.md 4.11; build/b6.md R3, R4): `logo.search` over the
 * server's index, `logo.insert` (the fetch, the sanitizer, the sharp raster and the asset write)
 * and `logo.refresh`. B6's `logos.ts` imports sharp and the store client at its top, so it loads
 * on the first call the way the materials package does above, and never enters the graph of the
 * route files that import this module.
 */
const LOGO_ACTION_IDS = ['logo.search', 'logo.insert', 'logo.refresh'] as const;

function registerLogoActionsLazily(
  dispatcher: Dispatcher,
  deckId: string,
  deckStore: DeckStore,
  /** whether the caller runs the deployment (deployment-admin.ts): the rebuild is theirs alone */
  operator: boolean,
): void {
  let inner: Promise<Dispatcher> | undefined;
  const load = (): Promise<Dispatcher> =>
    (inner ??= import('./logos').then(({ registerLogoActions }) => {
      const d = createDispatcher();
      registerLogoActions(d, {
        store: deckStore,
        deckId,
        dispatch: (id, input, context) => dispatcher.dispatch(id, input, context),
      });
      return d;
    }));
  for (const id of LOGO_ACTION_IDS)
    dispatcher.register(id, async (input, context) => {
      // the rebuild fetches the manifest, rasterizes marks for as long as the function's budget
      // lasts and rewrites the index every instance reads: the deployment's, like the route
      // (logos.ts refreshCredential), on /api/actions and MCP too; a dry run reads the counts
      if (
        id === 'logo.refresh' &&
        !operator &&
        (input as { dryRun?: boolean } | null)?.dryRun !== true
      )
        throw new ForbiddenError(ADMIN_ONLY);
      return (await load()).dispatch(id, input, context);
    });
}

/**
 * Registers the asset ids over the lazily loaded materials dispatcher, and the shader ids once
 * the action table names them. A capture id runs under the 30 s bound (docs/archive/rounds/FEATURES.md 5.5).
 */
function registerAssetActionsLazily(
  dispatcher: Dispatcher,
  deckId: string,
  load: () => Promise<Dispatcher>,
  frames: FramePruneDeps,
): void {
  for (const id of [...ASSET_ACTION_IDS, ...SHADER_ASSET_ACTION_IDS]) {
    dispatcher.register(id, async (input, context) => {
      const run = async (): Promise<unknown> => (await load()).dispatch(id, input, context);
      const output = CAPTURE_ACTION_IDS.includes(id)
        ? await boundedHostedCapture(deckId, id, run)
        : await run();
      // a presigned upload is consumed by the commit it fed (SPEC-3 8.5; b4.md request 2.4.4);
      // a frame's upload the same way once its write has read it
      const upload = (input as { upload?: unknown } | null)?.upload;
      if ((id === 'asset.add' || (id as string) === 'shader.frame') && typeof upload === 'string')
        deleteUpload(upload);
      // the orphan prune behind a frame write's response (docs/archive/rounds/FEATURES.md 5.5), once a minute
      if (FRAME_WRITE_IDS.includes(id)) scheduleFramePrune(frames);
      return output;
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Round three: the caller of a request and the record, comment, notification and account actions
// (gslides-parity SPEC-3 sections 5, 6, 7 and 12; the integrator at merge 2 for b1.md, b2.md R12
// and b3.md R13)

/** The anonymous principal of a request that carries none (a unit test, a bearer with no key). */
const NO_PRINCIPAL = 'anon_00000000-0000-4000-8000-000000000000';

/** The checkout holder's principal id: the agent id of `bootstrapAgentContext('localhost')`. */
const CHECKOUT_PRINCIPAL = 'agent:localhost';

/**
 * A cookieless request the localhost rule admits (SPEC-3 0.23; server/auth.ts): curl, the CLI's
 * `--to`, an MCP client on a checkout's dev server. It carries no bearer and no cookie, so the
 * identity middleware would mint a fresh anonymous principal for every call and the second call
 * would be a stranger to the record the first one wrote; the caller is the checkout holder, as
 * the route's `authorize()` already decides (actions.$action.ts, `bootstrapAgentContext`).
 */
function isCheckoutAgent(request: Request): boolean {
  if (request.headers.has('authorization') || request.headers.has('cookie')) return false;
  const auth = agentAuth(request);
  return auth.ok && auth.mode === 'localhost';
}

/** The request being served, when the dispatcher is built inside one; undefined in a unit test. */
function currentRequest(given: Request | undefined): Request | undefined {
  if (given !== undefined) return given;
  try {
    return getRequest();
  } catch {
    return undefined;
  }
}

type CallerFacts = {
  identity: RequestIdentity | null;
  caller: Caller;
  author: Author;
  origin: string;
};

/**
 * Who the record actions act for (SPEC-3 6.2, 7.1): the request's identity from B3's resolver
 * (the account session, the API key record, the checkout token, the sealed anonymous cookie),
 * mapped to the record functions' caller and to the author the server derives. Never the body.
 */
/**
 * The identity a created deck is owned by (SPEC-3 6.1): the request's identity context, the
 * checkout holder for a cookieless localhost call, nobody without a request (a unit test).
 */
function creatorContextOf(request: Request | undefined, facts: CallerFacts): AuthContext | null {
  if (facts.identity !== null) return facts.identity.ctx;
  if (request !== undefined && isCheckoutAgent(request)) return bootstrapAgentContext('localhost');
  return null;
}

/**
 * Who `deck.list` answers for (docs/NEXT.md 3.2 H2; server/deck-scope.ts): the whole store for a
 * dispatcher built outside a request (a unit test, the CLI's rule), a cookieless localhost caller
 * (the checkout holder) and the admin bearer, and on a checkout's file store for every caller; a
 * request with no identity lists nothing; anyone else lists their own and shared decks.
 */
function listingScopeOf(request: Request | undefined, facts: CallerFacts): ListingScope {
  const fileStore = storeSelection().kind === 'file';
  if (request === undefined || isCheckoutAgent(request)) return { kind: 'every' };
  if (facts.identity === null) return fileStore ? { kind: 'every' } : { kind: 'none' };
  return listingScope(
    { kind: facts.identity.kind, ctx: facts.identity.ctx },
    { fileStore, page: false },
  );
}

async function callerFactsFor(request: Request | undefined): Promise<CallerFacts> {
  const origin =
    request === undefined
      ? (process.env.TURBOSLIDE_ORIGIN ?? 'http://localhost:4321')
      : new URL(request.url).origin;
  const anonymous: CallerFacts = {
    identity: null,
    caller: { principalId: NO_PRINCIPAL, kind: 'anonymous' },
    author: { kind: 'human', name: labelFor(NO_PRINCIPAL) },
    origin,
  };
  if (request === undefined) return anonymous;
  if (isCheckoutAgent(request)) {
    const runId = request.headers
      .get('x-turboslide-author')
      ?.trim()
      .replace(/^agent:/, '');
    return {
      identity: null,
      caller: { principalId: CHECKOUT_PRINCIPAL, kind: 'agent', admin: true },
      author: {
        kind: 'agent',
        name: 'checkout',
        ...(runId ? { runId } : {}),
        principalId: CHECKOUT_PRINCIPAL,
      },
      origin,
    };
  }
  let identity: RequestIdentity;
  try {
    identity = await requestIdentity(request);
  } catch {
    return anonymous;
  }
  const agentish =
    identity.kind === 'agent' || identity.kind === 'bootstrap' || identity.kind === 'checkout';
  const principalId =
    identity.principalId ??
    (agentish ? `agent:${identity.ctx.agent?.tokenId ?? 'bootstrap'}` : NO_PRINCIPAL);
  const admin =
    identity.account?.admin === true ||
    identity.ctx.principal?.admin === true ||
    identity.kind === 'bootstrap' ||
    identity.kind === 'checkout';
  const caller: Caller = {
    principalId,
    kind: identity.kind === 'account' ? 'account' : agentish ? 'agent' : 'anonymous',
    ...(identity.account?.email !== undefined ? { email: identity.account.email } : {}),
    ...(admin ? { admin: true } : {}),
    /* the anonymous ids the alias table linked to the account (docs/archive/rounds/PEOPLE.md 3.6): a deck made
       before the sign in stays the account's own at the share records too (b1.md R1) */
    ...(identity.ctx.principal?.aliases !== undefined && identity.ctx.principal.aliases.length > 0
      ? { aliases: identity.ctx.principal.aliases }
      : {}),
  };
  /* an agent's write is an agent's author on every tier (docs/REALTIME.md 3.3; audit-sync.md
     defect 9): the identity's own author when it carries one (the key's registered name,
     `bootstrap` or `checkout`, with the run id of `x-turboslide-author`), else an agent author
     under the agent's name, never the human label fallback for a bearer; the author names its
     principal id so the version row and the banner of an open tab read one id
     (controller.tsx announceAgentWrite admits an agent author whose client id is not the tab's,
     room.ts admitServerWrite writes `agent:<principalId>`). A browser without an author keeps
     the label fallback as before */
  const runId = requestRunId(request);
  const fallback: Author = agentish
    ? {
        kind: 'agent',
        name: identity.ctx.agent?.name ?? labelFor(principalId),
        ...(runId !== undefined ? { runId } : {}),
        principalId,
      }
    : {
        kind: 'human',
        name: labelFor(principalId),
        ...(identity.principalId !== null ? { principalId } : {}),
      };
  const own = identity.author;
  const author: Author =
    own === null
      ? fallback
      : own.kind === 'agent'
        ? {
            ...own,
            ...(own.runId === undefined && runId !== undefined ? { runId } : {}),
            ...(own.principalId === undefined ? { principalId } : {}),
          }
        : own;
  return { identity, caller, author, origin };
}

/**
 * The context of the API key a request carries, as the auth runtime resolved it for the agent
 * gate (`auth/identity.ts` `requestIdentity`, kind `agent`): the key's owner with the key's
 * scopes. Null for every other caller: a browser, the deployment bearer, the checkout holder.
 */
function keyContextOf(facts: CallerFacts): AuthContext | null {
  return facts.identity?.kind === 'agent' && facts.identity.agent !== null
    ? facts.identity.ctx
    : null;
}

/** The request facts B3's account and admin actions read (auth/actions.ts). */
function accountFactsFor(request: Request, deckId: string): () => Promise<ActionRequestFacts> {
  return async () => ({
    identity: await requestIdentity(request),
    request,
    deckId,
    secure: isSecureRequest(request),
    setHeader: (name, value) => {
      try {
        setResponseHeader(name, value);
      } catch {
        // outside a request scope (a unit test): the header has nowhere to go
      }
    },
  });
}

/** A denial of `authorize()` as the error class every transport maps to its status (SPEC-3 6.2). */
function deniedError(status: number, body: unknown): Error {
  const words =
    typeof body === 'object' && body !== null && 'message' in body
      ? String((body as { message: unknown }).message)
      : 'not allowed';
  const capability =
    typeof body === 'object' && body !== null && 'capability' in body
      ? String((body as { capability: unknown }).capability)
      : undefined;
  if (status === 410) return new GoneError(words);
  if (status === 404) return new RangeError(words);
  return new ForbiddenError(words, capability);
}

/**
 * The twelve comment actions over the room's stream path (SPEC-3 5.9; b2.md R12): the window,
 * HTTP and MCP transports and the /api/comments route are one implementation, the checkpointer
 * writes the sidecar, and the anchors follow the text. They replace the file record handlers
 * registerRecordActions put on the same ids, which the CLI runs over a checkout with no server.
 * `key` is the context of the API key the request carries (`keyContextOf`): the caller is that
 * key, never the room's bearer rule (hardening HR-SD#1d).
 */
function registerRoomCommentHandlers(
  dispatcher: Dispatcher,
  request: Request,
  deckId: string,
  key: AuthContext | null,
) {
  for (const id of COMMENT_ACTION_IDS) {
    dispatcher.register(id, async (input) => {
      const known = key === null ? undefined : (keyRoomIdentity(key) ?? undefined);
      const result = await commentCallerFor(request, deckId, id, known);
      if (!result.ok) throw deniedError(result.status, result.body);
      return runCommentAction(result.caller, id, input);
    });
  }
}

/**
 * The caller's inbox over B2's inbox store (SPEC-3 5.5; b2.md R12), the same as /api/notify. An
 * API key's inbox is its own, `agent:<tokenId>`, the principal its comments name (HR-SD#1d).
 */
function registerNotificationHandlers(
  dispatcher: Dispatcher,
  request: Request,
  deckId: string,
  key: AuthContext | null,
) {
  const caller = async (action: string): Promise<NotificationCaller> => {
    const identity = (key === null ? null : keyRoomIdentity(key)) ?? (await roomIdentity(request));
    const owner = await decideFor(identity, deckId, 'settings', action);
    return {
      principalId: identity.principalId ?? identity.identity,
      deckId,
      settingsCapability: owner.ok,
      // the actors of a deck the caller may not share are its stand-ins (HR-SD#1)
      actorsOf: inboxActorsFor(identity),
    };
  };
  dispatcher.register('notification.list', async (input) =>
    notificationList(
      await caller('notification.list'),
      input as Parameters<typeof notificationList>[1],
    ),
  );
  dispatcher.register('notification.markRead', async (input) =>
    notificationMarkRead(
      await caller('notification.markRead'),
      input as Parameters<typeof notificationMarkRead>[1],
    ),
  );
  dispatcher.register('notification.settings', async (input) =>
    notificationSettings(
      await caller('notification.settings'),
      input as Parameters<typeof notificationSettings>[1],
    ),
  );
}

/**
 * B1's record actions (apps/cli/src/record-actions.ts) over the studio's store: the share and
 * publish writes run the record functions over the access store's `load` and `save` with the
 * etag (server/access.ts `hostedAccessHooks`), the file and url forms of a background picture
 * run the materials package through the lazily loaded asset dispatcher, and the display name
 * rules are the identity package's. The caller is the request's identity.
 */
function registerRecordActionsFor(
  dispatcher: Dispatcher,
  deckId: string,
  store: FileStore,
  deckStore: DeckStore,
  storeDeps: StoreActionDeps,
  facts: CallerFacts,
  assets: () => Promise<Dispatcher>,
): void {
  const deps: RecordDeps = {
    store: { ...deckStore, dir: store.dir },
    deckId,
    stateDir: stateDir(),
    decksDir: join(repoRoot(), 'decks'),
    origin: facts.origin,
    caller: facts.caller,
    author: facts.author,
    storeDeps,
    addAsset: async (request, ctx, baseRevision) =>
      (await (await assets()).dispatch('asset.add', { ...request, baseRevision }, ctx)) as Asset,
    captureMaterial: async (request, ctx, baseRevision) => {
      // the hosted capture under its 30 s bound and its one sentence (docs/archive/rounds/FEATURES.md 5.5)
      const captured = await boundedHostedCapture(deckId, 'material.capture', async () =>
        (await assets()).dispatch(
          'material.capture',
          {
            materialId: request.materialId,
            ...(request.preset !== undefined ? { preset: request.preset } : {}),
            ...(request.uniforms !== undefined ? { uniforms: request.uniforms } : {}),
            anchors: [request.anchor ?? 5500],
            role: 'frame',
            baseRevision,
          },
          ctx,
        ),
      );
      const frame = (Array.isArray(captured) ? captured[0] : captured) as Asset | undefined;
      if (frame === undefined) throw new Error('material.capture produced no frame');
      return frame;
    },
    normalizeName: (name, taken) => {
      const result = normalizeName(name, { taken });
      return result.ok ? { ok: true, name: result.name } : { ok: false, message: result.message };
    },
    access: hostedAccessHooks(deckId),
  };
  registerRecordActions(dispatcher, deps);
}

/** view.goto runs in the attached page; the latest attached session at call time answers. */
/**
 * `view.goto` drives a page attached to the deck (SPEC 7.3). Since security hotfix H3 the page is
 * the caller's own (`viewer`, the principal the page attached as: the key's owner for an API key)
 * unless the caller is the deployment's admin (`viewer` undefined): any key that read the deck
 * moved anyone's page before.
 */
function registerViewActions(
  dispatcher: Dispatcher,
  deckId: string,
  viewer: string | undefined,
): void {
  dispatcher.register('view.goto', async (input) => {
    const session = studioSessions().attached(deckId, 'view.goto', viewer);
    if (session === undefined) {
      throw new RangeError(
        `No studio page is attached to deck ${deckId}; open /deck/${deckId} or /edit/${deckId}`,
      );
    }
    const answer = studioSessions().request(session.id, 'view.goto', input);
    // on the do tier the page hears the command on the room's socket (build/r2.md R2-F2b): the
    // object sends the nudge on every socket of the deck and the page polls at once; a failed
    // publish leaves the command to the page's slow poll
    if (realtimeTier() === 'do')
      void realtimeChannel()
        .publish(deckId, { type: 'session', sessionId: session.id })
        .catch(() => undefined);
    return answer;
  });
}

/** A stale baseRevision against the collection is the ConflictError every transport maps to 409. */
async function mapStale<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StaleRevisionError)
      throw new ConflictError(error.message, { currentRevision: error.currentRevision });
    throw error;
  }
}

/**
 * The deck collection actions of the Google Slides parity round (gslides-parity SPEC 7.5:
 * deck.list, deck.copy, deck.trash, deck.restore, deck.remove) over the hosted collection
 * (@turboslide/store/hosted), registered after registerDeckActions so they replace the CLI's
 * folder handlers: on the Blob backend the collection pushes the copy, stamps the trash with
 * ifMatch and deletes the prefix, which a handler over the mirror folder alone would not do.
 */
function registerHostedDeckActions(
  dispatcher: Dispatcher,
  decks: HostedDecks,
  creator: AuthContext | null,
  listing: ListingScope,
  requestBound: boolean,
): void {
  const allowed = namedDeckCheck(creator, requestBound);
  // a deck this caller creates or copies gets its record first (SPEC-3 6.1; VERIFICATION-3
  // finding 4; H3, DATA-V3): restricted, the caller its owner, written before the deck so a
  // failed record write leaves no deck. A request with no identity creates nothing; a dispatcher
  // built outside a request (the CLI's rule, a unit test) makes the deck without a record. The
  // id (H3, DATA-V1): on a hosted store 128 random bits, unless the deployment's admin names one
  // (the bootstrap bearer's `deck.create --id`); on a checkout's file store the id named or the
  // slug of the name, the CLI's rule
  const made = async <T extends { deckId: string; dir: string }>(
    named: string | undefined,
    slug: () => string,
    make: (deckId: string) => Promise<T>,
  ): Promise<T> => {
    if (creator === null) {
      if (requestBound)
        throw new DeniedError(
          401,
          denialBody({ ok: false, status: 401, code: 'unauthorized' }, 'write'),
        );
      return (await import('./paths-out')).publicDeckAnswer(await make(named ?? slug()));
    }
    const [{ createWithFreshId, createWithRecord, plannedDeckId }, { publicDeckAnswer }] =
      await Promise.all([import('./access'), import('./paths-out')]);
    const fixed =
      plannedDeckId(named, {
        hosted: isHosted(),
        admin: creator.principal?.admin === true,
        slug,
      }) ?? undefined;
    // the answer carries no path of this instance, `dir` the store's `decks/<id>` (H3, DATA-V6)
    if (fixed !== undefined)
      return publicDeckAnswer((await createWithRecord(fixed, creator, () => make(fixed))).made);
    return publicDeckAnswer((await createWithFreshId(creator, make)).made);
  };
  // deck.create lands in the store (HostedDecks.create is what createStoredDeck calls), not in
  // the instance's overlay the folder handler wrote to (docs/archive/status/EDITOR-DEPTH-STATUS.md section 10)
  /* without `from` the deployment default /new starts from (docs/DESIGN.md 7.3, G10), read after
     the collection's templates are pulled */
  dispatcher.register('deck.create', async (input) => {
    const given = input as Omit<CreateDeckInput, 'from'> & { from?: string };
    let from = given.from;
    if (from === undefined) {
      await decks.templates.pull();
      from = readDefaultTemplateId(decks.decksDir);
    }
    return made(
      given.id,
      () => deckIdFor({ name: given.name.trim(), from }),
      (id) => decks.create({ ...given, from, id }),
    );
  });
  // the listing scoped to the caller (docs/NEXT.md 3.2 H2; server/deck-scope.ts): the admin
  // bearer and a checkout list the store, anyone else their own and shared decks; the collection
  // the store selection built is the one `listScoped` lists
  dispatcher.register('deck.list', async (input) => {
    const { includeTrashed } = input as DeckListInput;
    if (listing.kind === 'every')
      return decks.list(includeTrashed === true ? { includeTrashed: true } : {});
    const { listScoped } = await import('./deck-scope');
    return listScoped(listing, includeTrashed === true ? { includeTrashed: true } : {});
  });
  dispatcher.register('deck.copy', async (input) => {
    const { baseRevision, ...rest } = input as DeckCopyInput;
    await allowed(rest.id, 'copy', 'deck.copy');
    // A copy at a version needs `history` as well (agent-gate.ts INPUT_DECKS, which the editor's
    // runDeckAction and the agent gate decide first); a dispatcher bound to a request decides it
    // here too, as it does `copy`
    if (rest.atRevision !== undefined) await allowed(rest.id, 'history', 'deck.copy');
    // Copy comments is a share holder's (hardening HR-SD#1d; access.ts assertMayCopyComments); a
    // dispatcher built outside a request (the CLI's rule, a unit test) copies as the folder's holder
    if (rest.copyComments === true && creator !== null)
      await (await import('./access')).assertMayCopyComments(rest.id, creator);
    // the notes and the skipped slides the copier may not take stay out (access.ts copyShapeFor);
    // a dispatcher built outside a request copies as the folder's holder, everything
    const shape =
      creator === null ? {} : await (await import('./access')).copyShapeFor(rest.id, creator);
    return made(
      rest.newId,
      () => deckIdFor({ name: rest.name.trim(), from: 'blank' }),
      (newId) => mapStale(() => decks.copy({ ...rest, ...shape, newId }, baseRevision)),
    );
  });
  dispatcher.register('deck.trash', async (input) => {
    const { id, baseRevision } = input as DeckIdInput;
    await allowed(id, 'trash', 'deck.trash');
    return mapStale(() => decks.trash(id, baseRevision));
  });
  dispatcher.register('deck.restore', async (input) => {
    const { id, baseRevision } = input as DeckIdInput;
    await allowed(id, 'restore', 'deck.restore');
    return mapStale(() => decks.restore(id, baseRevision));
  });
  dispatcher.register('deck.remove', async (input) => {
    const { id, confirm, baseRevision } = input as DeckIdInput & { confirm?: boolean };
    if (confirm !== true) throw new TypeError('deck.remove needs confirm: true');
    await allowed(id, 'remove', 'deck.remove');
    // the order of the trash page's Delete forever (decks.ts removeDeckFn): this instance's room,
    // then the store, then the deck's Durable Object, which deletes its entries and rows once the
    // store let the deck go (RELIABILITY-20, hardening HR-RT#13); a refused removal keeps them
    await closeRoom(id);
    const removed = await mapStale(() => decks.remove(id, baseRevision));
    await purgeRoom(id);
    return removed;
  });
}

/**
 * The template actions of the product round (docs/archive/rounds/PRODUCT.md 4.3; build/b5b.md R3) over the
 * collection's decks folder: the two reads, Save as template under the deck's copy right with
 * its revision checked, and the writes that change what every account shares, which are the
 * manager's alone (`runsDeployment` of deployment-admin.ts: the deployment admin, or anyone on
 * a checkout's open localhost): Replace, the three deckless writes (Rename, Delete, Use for new
 * presentations) and a save under a name an organisation template already carries. `readOnly`
 * refuses every write.
 * A template saved on the blob tier travels through the collection's `templates` facet: every
 * read pulls the store's index first and every write pushes the folder and the index after
 * (b7.md FR2, blob-templates.ts), so a template saved on one instance lists on every other.
 */
function registerTemplateActions(
  dispatcher: Dispatcher,
  decks: HostedDecks,
  caller: AuthContext | null,
  requestBound: boolean,
  /** whether the caller manages the shared collection (template-manager.ts) */
  manager: boolean,
): void {
  const decksDir = decks.decksDir;
  const identity = caller === null ? 'anonymous' : (identityLabel(caller) ?? 'anonymous');
  const writer = async (action: string): Promise<void> => {
    await assertFlag('readOnly', { identity, action });
    if (!manager) throw new ForbiddenError(ADMIN_ONLY);
  };
  const copier = async (action: string, deckId: string, baseRevision: number): Promise<void> => {
    await assertFlag('readOnly', { identity, action, deckId });
    // a request with no identity saves nothing (H3, DATA-1); outside a request (the CLI) no
    // decision is made
    if (caller === null && requestBound)
      throw new ForbiddenError(
        'Sign in or send the bearer to save this presentation as a template',
      );
    if (caller !== null) {
      const decision = await authorize(caller, deckId, 'copy', { action, transport: 'http' });
      if (!decision.ok) {
        const body = denialBody(decision, 'copy');
        throw new ForbiddenError(
          body.error === 'unauthorized'
            ? 'Sign in or send the bearer to save this presentation as a template'
            : 'You cannot save this presentation as a template',
        );
      }
    }
    // the store syncs the deck's folder first, so the blob tier saves the deck at its head
    await decks.open(deckId);
    await decks.ensureAssets(deckId);
    checkRevision(decksDir, deckId, baseRevision);
  };
  // the saved templates of the other instances first, on every read and before every write
  // (b7.md FR2; blob-templates.ts: one head when nothing moved); the file and tmp backends do
  // nothing here
  dispatcher.register('template.list', async () => {
    await decks.templates.pull();
    return {
      templates: readTemplateIndex(decksDir),
      default: readDefaultTemplateId(decksDir),
      manage: manager,
    };
  });
  dispatcher.register('template.slides', async (input) => {
    const { id } = input as { id: string };
    await decks.templates.pull();
    return templateSlides(decksDir, id);
  });
  dispatcher.register('template.create', async (input) => {
    const { deckId, name, sentence, baseRevision } = input as {
      deckId: string;
      name: string;
      sentence?: string;
      baseRevision: number;
    };
    await copier('template.create', deckId, baseRevision);
    await decks.templates.pull();
    // a name an organisation template carries would replace it: the manager's alone
    const taken = templateIdForName(decksDir, name).existing;
    if (taken?.organisation === true && !manager)
      throw new ForbiddenError(templateNameTaken(taken.name));
    const result = await saveTemplate(decksDir, {
      deckId,
      name,
      ...(sentence !== undefined ? { sentence } : {}),
    });
    await decks.templates.push({ id: result.id });
    return result;
  });
  dispatcher.register('template.update', async (input) => {
    const { id, deckId, sentence, baseRevision } = input as {
      id: string;
      deckId: string;
      sentence?: string;
      baseRevision: number;
    };
    if (!manager) throw new ForbiddenError(ADMIN_ONLY);
    await copier('template.update', deckId, baseRevision);
    await decks.templates.pull();
    const result = await updateTemplate(decksDir, {
      id,
      deckId,
      ...(sentence !== undefined ? { sentence } : {}),
    });
    await decks.templates.push({ id: result.id });
    return result;
  });
  dispatcher.register('template.rename', async (input) => {
    const { id, name } = input as { id: string; name: string };
    await writer('template.rename');
    await decks.templates.pull();
    const result = await renameTemplate(decksDir, { id, name });
    await decks.templates.push({ id });
    return result;
  });
  dispatcher.register('template.delete', async (input) => {
    const { id, confirm } = input as { id: string; confirm?: boolean };
    if (confirm !== true) throw new TypeError('template.delete needs confirm: true');
    await writer('template.delete');
    await decks.templates.pull();
    const result = await deleteTemplate(decksDir, { id });
    await decks.templates.push({ id, removed: true });
    return result;
  });
  dispatcher.register('template.setDefault', async (input) => {
    const { id } = input as { id: string };
    await writer('template.setDefault');
    await decks.templates.pull();
    const result = await setDefaultTemplate(decksDir, id);
    await decks.templates.push();
    return result;
  });
}

/** An asset file path a deck record may name: under assets/, no traversal (SPEC 4.1, 4.3). */
function isAssetRelative(relative: string): boolean {
  return (
    relative.startsWith('assets/') &&
    !relative.includes('..') &&
    !relative.includes('\\') &&
    !relative.includes('//')
  );
}

/**
 * slide.import on the studio (gslides-parity SPEC 7.5): the source deck is read through the
 * collection, its twins are on disk before the copy, each asset file the imported slides need is
 * copied under this deck and, on the Blob backend, pushed under the deck's prefix (the store's
 * write pushes documents, not twins); the slide copies are then one write through the store
 * actions' slideImport, the implementation the CLI runs.
 */
function registerSlideImport(
  dispatcher: Dispatcher,
  deckId: string,
  deps: StoreActionDeps,
  targetDir: string,
  targetStore: DeckStore,
  decks: HostedDecks,
  allowed: NamedDeckCheck,
): void {
  dispatcher.register('slide.import', async (input, context: ActionContext) => {
    const request = input as SlideImportInput;
    const sourceDeckId = request.sourceDeckId;
    if (sourceDeckId === deckId)
      throw new RangeError(
        'slide.import copies from another deck; slide.duplicate copies within one',
      );
    // the source is read and copied from (H3, DATA-1): the copy cell on it, a refusal and a
    // missing source answer alike
    await allowed(sourceDeckId, 'copy', 'slide.import');
    const sourceStore = await decks.open(sourceDeckId);
    const document = (await sourceStore.read()).document;
    await decks.ensureAssets(sourceDeckId);
    const sourceDir = join(decks.decksDir, sourceDeckId);
    return slideImport(deps, context, request, {
      document,
      copyAsset: async (relative) => {
        if (!isAssetRelative(relative))
          throw new RangeError(`${sourceDeckId} names a file outside assets/: ${relative}`);
        const from = join(sourceDir, ...relative.split('/'));
        if (!existsSync(from)) throw new RangeError(`${sourceDeckId} has no file ${relative}`);
        // through the target store's asset write (gslides-parity SPEC-3 8.5, 0.39): the file
        // reaches the store before the record commits and nothing is ever overwritten; a name the
        // target holds with other bytes is refused, never replaced
        try {
          await targetStore.putAsset(relative, new Uint8Array(readFileSync(from)));
        } catch (error) {
          if (error instanceof AssetExistsError)
            throw new RangeError(
              `${deckId} already holds a different file at ${relative}; rename the asset in ${sourceDeckId} first`,
            );
          throw error;
        }
        const to = join(targetDir, ...relative.split('/'));
        if (!existsSync(to)) {
          mkdirSync(dirname(to), { recursive: true });
          cpSync(from, to);
        }
      },
    });
  });
}

/**
 * `admin.flag` (gslides-parity SPEC-3 0.33, 8.12): reads or flips a kill switch through
 * server/flags.ts; every instance reads the change within 5 s. The window and HTTP transports
 * reach it through the dispatcher like every action. The handler decides the caller itself: the
 * deployment admin alone (an admin account, the bootstrap bearer, the checkout holder;
 * `callerFactsFor`). The agent routes refuse `admin.*` at their gate (agent-gate.ts
 * `isDeploymentAdmin`), but the editor's server function decides only `read` on the page's deck
 * for an action with no deck of its own (agent-actions.ts), so without this check any visitor's
 * browser flipped a switch for the whole deployment.
 */
function registerAdminActions(dispatcher: Dispatcher, caller: Caller): void {
  dispatcher.register('admin.flag', async (input) => {
    if (caller.admin !== true) throw new ForbiddenError(ADMIN_ONLY);
    const { name, on } = input as { name: FlagName; on?: boolean };
    if (on !== undefined) await setFlag(name, on);
    // the CDN's copies hold the html blocks as they were drawn (server/shared-copy.ts)
    if (on !== undefined && name === 'htmlBlocks') await purgeEveryDeck();
    const value = await flagOn(name);
    return { name, on: value, default: FLAG_DEFAULTS[name], source: 'file' as const };
  });
}

export type DeckDispatcher = {
  deckId: string;
  store: FileStore;
  dispatcher: Dispatcher;
  source: DeckSource;
  /** The attached page the view actions run in, when one is attached at creation. */
  session: StudioSession | undefined;
  /** The store the document actions read and write: the room's on the do tier, keyed when asked. */
  live: DeckStore;
};

export type DeckDispatcherOptions = {
  /** Register view.goto when a studio page is attached (the MCP server binds its tool list at initialize). */
  withView?: boolean;
  /**
   * The request the dispatcher acts for (its identity is the caller of the record, comment,
   * notification and account actions, SPEC-3 6.2, 7.1); the request being served when omitted,
   * and no request in a unit test, where those actions act as an anonymous caller over the files.
   */
  request?: Request;
  /**
   * The caller and the `Idempotency-Key` of a keyed agent write (RELIABILITY-21, hardening
   * HR-O#6): every document write of the request carries an op id made from them
   * (server/idempotency.ts `keyedStore`).
   */
  idempotency?: Idempotency;
  /**
   * The earlier attempt of a keyed request this one resends: the document actions read the deck
   * as that attempt did and its writes are answered by its records (server/idempotency.ts
   * `replayStore`), so the action answers as it did then and writes nothing.
   */
  replay?: EarlierAttempt;
};

/**
 * One dispatcher over one deck: the store actions, the readers, the worker actions and, when
 * attached, the view. The document reads and writes go through the selected store (the Blob
 * mirror when hosted: `openDeckStore`), so an agent's write reaches every instance; the plain
 * FileStore over the same folder serves the dir-based helpers (renders, assets). Before this the
 * route wrote through the FileStore alone and a hosted agent write never left the instance
 * (measured 2026-09-11: eight HTTP writes answered r11 to r18 while the Blob store stayed at r10).
 */
/** The colo the deck's object answers in its counters on the do tier; null when the Worker did not answer or the channel is another tier's. */
async function objectColoOf(deckId: string): Promise<string | null> {
  const channel = realtimeChannel();
  if (!isDoChannel(channel)) return null;
  try {
    const counters = await channel.counters(deckId);
    return typeof counters.colo === 'string' && counters.colo !== '' ? counters.colo : null;
  } catch {
    return null;
  }
}

export async function deckDispatcher(
  deckId: string,
  options: DeckDispatcherOptions = {},
): Promise<DeckDispatcher> {
  // the hosted store first: opening it pulls the deck's mirror into this instance's overlay, which
  // the FileStore check below expects (a deck created after this instance started was a 404 here)
  const deckStore = await openDeckStore(deckId);
  // the do tier (docs/CLOUDFLARE.md 3.2 "An agent HTTP write"; build/r1.md R1-INTg): the document
  // readers and writers of this dispatcher go through the room, so an agent's write enters the
  // object's order (admitServerWrite's do branch, the op fan out, the checkpoint at once) and an
  // agent's read answers the object's live document instead of the store at the last checkpoint;
  // on the memory and blob tiers the plain store keeps today's path (the follower turns a
  // write into stream entries there). The asset handlers take the same store (the realtime round's
  // fix round 2, build/r1.md R1-INTh): `asset.add` records the asset with a document write at the
  // head, and on the plain store that write moved the store's revision outside the object, so the
  // `block.insert` naming the asset was refused at a revision the object does not hold ("Your new
  // object was not added. Try again"); through the room the record enters the object's order and
  // reaches every tab as an op. `putAsset`, `snapshots` and the other members ride the spread of
  // `roomBackedStore` unchanged, so a picture's bytes still go to the store.
  const roomed = realtimeTier() === 'do' ? await roomBackedStore(deckId, deckStore) : deckStore;
  const liveStore =
    options.idempotency === undefined
      ? roomed
      : options.replay === undefined
        ? keyedStore(roomed, options.idempotency)
        : replayStore(roomed, options.idempotency, options.replay);
  const store = storeFor(deckId);
  const dispatcher = createDispatcher();
  const load = async (): Promise<DeckDocument> => (await liveStore.read()).document;
  const renderRecords = (document: DeckDocument): RenderRecord[] =>
    cachedRecords(deckId, document.deck.revision, orderOf(document));
  registerReadActions(dispatcher, {
    load,
    lint: lintLists(),
    renderRecords,
    // deck.info's counts.snapshots on the Blob backend (SPEC-2 8.2; B6's BlobStore.snapshots)
    ...('snapshots' in deckStore && typeof deckStore.snapshots === 'function'
      ? { snapshots: () => (deckStore as { snapshots: () => Promise<number> }).snapshots() }
      : {}),
    deckDirFor: (path) => {
      const id = basename(path);
      if (
        !SLUG_PATTERN.test(id) ||
        (path !== id && path !== `decks/${id}` && path !== `decks/${id}/`)
      ) {
        throw new RangeError(
          `validate.run reads decks under decks/ by id; got ${JSON.stringify(path)}`,
        );
      }
      return storeFor(id).dir;
    },
  });
  // the store actions' dependencies: fix.run's rendered layer reads the worker's cache for the
  // current revision (sync, like the CLI's render.json read); the canvas and fit measurers of
  // round two (gslides-parity SPEC-2 1.3, 0.64, 0.104) run through the render worker facade of
  // server/render.ts, one measurement per action call, so slide.toCanvas and every canvas write
  // on a slide that is not a canvas yet convert on this transport as they do on the CLI, and
  // headless Chromium stays out of this process
  const storeDeps: StoreActionDeps = {
    store: liveStore,
    lint: lintLists(),
    renderRecords: () => renderRecords(loadDeckDir(store.dir).document),
    measureCanvas: async (_deck, slides) => {
      const measured = await measureSlidesThroughWorker(
        deckId,
        slides.map((slide) => slide.id),
      );
      const boxes: Record<string, CanvasBoxes> = {};
      for (const [id, entry] of Object.entries(measured)) boxes[id] = entry.canvas;
      return boxes;
    },
    measureFit: async (_deck, slide) =>
      (await measureSlidesThroughWorker(deckId, [slide.id]))[slide.id]?.fit ?? {},
    // the diagram templates (SPEC-2 2.8.3): B5's @turboslide/schema/diagrams, bound at merge 2
    diagrams: makeDiagram,
  };
  registerStoreActions(dispatcher, storeDeps);
  // the brand kit's four ids over the same store (docs/archive/rounds/PRODUCT.md 4.1; build/b5.md R3)
  registerBrandActions(dispatcher, storeDeps);
  // deck.create makes a sibling under decks/; deck.rename writes this deck's title
  registerDeckActions(dispatcher, { ...storeDeps, decksDir: join(repoRoot(), 'decks') });
  // the collection actions over the hosted backend (they replace the folder handlers
  // registerDeckActions put on the same ids) and slide.import, which no CLI registration offers
  // because it needs the source deck
  const decks = await ensureDecks();
  // round three, in this order (the later registration of an id wins): B1's record actions over
  // the store and the access store; B2's stream path for the twelve comment ids and the inbox
  // for the three notification ids; B2's storage migration; B3's account and admin ids with the
  // request's identity; B5's asset ids with the dither pipeline; then the worker actions and
  // admin.flag as before
  const request = currentRequest(options.request);
  const facts = await callerFactsFor(request);
  registerHostedDeckActions(
    dispatcher,
    decks,
    creatorContextOf(request, facts),
    listingScopeOf(request, facts),
    request !== undefined,
  );
  // the templates of the product round over the collection's folder (docs/archive/rounds/PRODUCT.md 4.3)
  const creator = creatorContextOf(request, facts);
  // whether the caller runs the deployment, for the two things no deck decision covers (the
  // shared templates, the logo index rebuild); outside a request (a unit test, the CLI's rule)
  // no decision is made
  const operator = request === undefined || runsDeployment(creator, onOpenCheckout(request));
  registerTemplateActions(dispatcher, decks, creator, request !== undefined, operator);
  // the assistant's two actions on this deck (docs/archive/rounds/PRODUCT.md 6.2; build/b6.md R3): the route
  // /api/assist registers the same handlers on demand; here they answer /api/actions and MCP
  registerAssistActions(dispatcher, { store: liveStore, deckId });
  // the logo picker's three actions over this deck (docs/archive/rounds/FEATURES.md 4.11; build/b6.md R4), so
  // /api/actions/logo.search, deck_logo_search and the window transport answer them
  registerLogoActionsLazily(dispatcher, deckId, liveStore, operator);
  registerSlideImport(
    dispatcher,
    deckId,
    storeDeps,
    store.dir,
    liveStore,
    decks,
    namedDeckCheck(creatorContextOf(request, facts), request !== undefined),
  );
  const assets = assetDispatcherLoader(dispatcher, deckId, store, liveStore);
  registerRecordActionsFor(dispatcher, deckId, store, liveStore, storeDeps, facts, assets);
  // the store's view of the deck for the HTTP and MCP transports (docs/archive/rounds/SYNC.md 6.3, 3.6; the sync
  // round, build/b3.md R2): `sync.status` with `storeCalls` replaces the CLI's placeholder the
  // record actions register above, and `deck.info` gains `counts.records` and `counts.holes`
  registerStoreStatusActions(dispatcher, {
    deckId,
    store: liveStore,
    tier: realtimeTier(),
    // the object's colo for `sync.status` on the do tier (docs/CLOUDFLARE.md 2.1; build/r5.md
    // CF-R1b): one counters read under the room bearer, cached a minute per deck by the handler
    objectColo: () => objectColoOf(deckId),
  });
  if (request !== undefined) {
    const key = keyContextOf(facts);
    registerRoomCommentHandlers(dispatcher, request, deckId, key);
    registerNotificationHandlers(dispatcher, request, deckId, key);
    // the picture files go to the public store on the blob tier and to the state folder
    // elsewhere (docs/archive/rounds/PEOPLE.md 4.3; AUDIT.md defect 12), one selection for the writer, the
    // route and the janitor
    registerAccountActions(dispatcher, {
      facts: accountFactsFor(request, deckId),
      avatarStore: selectAvatarStore,
    });
    registerAccountAdminActions(dispatcher, {
      facts: accountFactsFor(request, deckId),
      avatarStore: selectAvatarStore,
    });
  }
  registerMigrateStorage(dispatcher);
  // the asset ids last, so the materials package's picture.materialize replaces the store
  // actions' handler of the same id; the shader library's ids ride with them, the frame writes
  // scheduling the orphan prune behind their response over the deck's `assets/` listing (5.5)
  registerAssetActionsLazily(dispatcher, deckId, assets, {
    deckId,
    store: deckStore,
    listFrameFiles: frameFileLister(deckId, store.dir, exportBlobClient),
    log: (line) => {
      if (process.env.TURBOSLIDE_AGENT_LOG === '1') console.error(`agent ${deckId}: ${line}`);
    },
  });
  registerWorkerActions(dispatcher, deckId, store);
  registerAdminActions(dispatcher, facts.caller);
  const view = viewScopeOf(facts);
  const session =
    options.withView && view.allowed
      ? studioSessions().attached(deckId, 'view.goto', view.principalId)
      : undefined;
  if (session !== undefined) registerViewActions(dispatcher, deckId, view.principalId);
  const source: DeckSource = {
    deckId,
    manifest: async () => (await load()).deck,
    slides: async () => {
      const document = await load();
      let n = 0;
      return orderOf(document).flatMap((id) => {
        const slide = document.slides[id];
        if (slide === undefined) return [];
        n += 1;
        const title =
          slide.kind === 'title' ? slide.heading : slide.kind === 'statement' ? slide.big : id;
        return [{ id, n, title: typeof title === 'string' ? title : id }];
      });
    },
    slide: async (slideId) => (await load()).slides[slideId],
    latestRender: async (slideId, theme) => {
      // the newest cached revision that holds the slide: the current one when it was rendered
      // since the last write, else the last render of the slide (deck://render is "the latest")
      const paths = defaultPaths();
      const root = join(paths.workerDir, 'cache', deckId);
      if (!existsSync(root)) return undefined;
      const revisions = readdirSync(root)
        .map((name) => Number(name))
        .filter((revision) => Number.isInteger(revision))
        .sort((a, b) => b - a);
      for (const revision of revisions) {
        const dir = cacheDir(paths, deckId, revision, theme, 1);
        const image = join(dir, `${slideId}.png`);
        const json = join(dir, `${slideId}.json`);
        if (existsSync(image) && existsSync(json)) {
          return { image, record: JSON.parse(readFileSync(json, 'utf8')) as unknown };
        }
      }
      return undefined;
    },
    latestSheet: async (theme) => latestSheets().get(`${deckId}:${theme}`),
    theme: () => ({
      theme: 'general-translation',
      tokens: TOKENS,
      composite: COMPOSITE,
      semantic: SEMANTIC,
      panel: PANEL,
      swatchPlates: SWATCH_PLATES,
      sheet: SHEET,
      rail: RAIL,
      inset: INSET,
      pad: PAD,
      content: CONTENT,
    }),
  };
  // the answers that name people as the caller may read them (hardening HR-SD#1; verifier pass
  // 3, V3-1): one step over every transport this dispatcher serves
  const people = readerPeopleOf(deckId, request, facts);
  return {
    deckId,
    store,
    dispatcher: people === undefined ? dispatcher : dispatcherWithStandIns(dispatcher, people),
    source,
    session,
    live: liveStore,
  };
}

/**
 * Whose ids the dispatcher's answers keep (stand-ins.ts dispatcherWithStandIns): a caller who
 * may not share the deck reads every other person by a stand-in, resolved at each call from the
 * record (access.ts readerPeople), its own ids kept. A dispatcher outside a request (the CLI's
 * rule, a unit test) and a checkout's holder read the stored ids; a request with no identity
 * reads stand-ins alone.
 */
function readerPeopleOf(
  deckId: string,
  request: Request | undefined,
  facts: CallerFacts,
): (() => Promise<StandIns | null>) | undefined {
  if (request === undefined || isCheckoutAgent(request)) return undefined;
  const ctx: AuthContext = facts.identity?.ctx ?? { principal: null, linkGrants: [] };
  const own = readerOwnIds(ctx, facts.identity?.principalId, facts.author.principalId);
  return () => readerPeople(deckId, ctx, own);
}
