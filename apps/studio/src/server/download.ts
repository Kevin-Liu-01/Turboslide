import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { batchSize } from '@turboslide/export/batch/plan';
import type { WorkerClient } from '@turboslide/render-worker/client';
import { ACTIONS } from '@turboslide/schema/actions';
import { SLUG_PATTERN } from '@turboslide/schema/ids';

import type { Authorized } from './authorize';
import type {
  ExportBatchResult,
  MergeExportResult,
  StartBatchedExportResult,
} from './export-batch';
import type { ExportJobDownload, ExportJobPoll } from './export-jobs';
import { SYNC_PROGRESS_JOB_PATTERN, downloadsOf } from './export-jobs';
import type { jsonBody } from './export-sync';
import { createServerFn } from './next/server-fn';
import type { QuotaContext } from './ratelimit';
import {
  deckDir,
  ensureDeckAssets,
  exportBlobClient,
  isHosted,
  openDeckStore,
  workerClientOptions,
} from './root';
import type { ShaderFrameWait } from './shader-frames';
import { buildsDir, downloadUrl, signDownloadToken } from './tokens';

/**
 * The export surface of the editor (SPEC 8; Kevin's directive: PPTX from the editor's toolbar,
 * docs/pptx.md; the PDF of gslides-parity SPEC 7.6 takes the same path with `format: 'pdf'` and
 * comes back as one file with an ExportReport whose slides are its pages). export.run and
 * build.run in the browser reach these server functions:
 * startExport hands the action's validated input to the render worker facade (the same client
 * /api/export/:deckId uses: over HTTP when TURBOSLIDE_WORKER_URL is set, an in-process queue over
 * the turboslide CLI otherwise, so LibreOffice and Chromium never run in the web app, SPEC 3.3
 * item 7) and writes the job's record where every instance reads it (export-jobs.ts; the focus
 * round, cycle 3 stream fix round two, VERIFICATION C3S-F7: a poll routed to an instance that
 * never held the job threw "No export job" and the page stopped polling); pollExport reads the
 * job back, with the worker's last log line while it runs and the ExportReport plus the download
 * URLs when it is done (the stored copies on a deployment, signed one-time job file URLs on a
 * checkout, tokens.ts), from this process's job table or from the record, and answers a refusal
 * in the product's words for a job no record names; signDownload mints
 * a fresh URL for a file the editor wants again; runBuild runs `turboslide build` as a child
 * process into the worker's builds folder; exportCapabilities says whether produced files can be
 * streamed back (the local worker) and whether the editor must export synchronously instead
 * (`sync`: a hosted studio, docs/hosting.md, where a job queued by one function invocation is
 * not visible to the next); syncExport is that synchronous export as a server function, the same
 * runSyncExport and the same answer as POST /api/export/:deckId?sync=1&format=json, reached same
 * origin under the CSRF middleware, so the route can require TURBOSLIDE_TOKEN (SPEC 11) without
 * the page holding the token (docs/hosting.md section 6). The server functions are called at
 * `/api/s/download.<name>`; the browser's wrappers, the batched export's client loop among them,
 * live in rpc/download.ts (docs/REBUILD.md 4.3 item 1).
 *
 * The shader frames (docs/archive/rounds/FEATURES.md 5.5, the exporters; the features round's ship two): every
 * export and the web page build first bring the room's pending entries into the store and then
 * wait, up to ten seconds in two second reads, for a shader whose frame is missing or stale
 * (server/shader-frames.ts `waitForShaderFrames`), so a download started within 800 ms of a
 * recipe change carries the frame the capture is writing; the count waited for and the seconds
 * become the report's one `shaders:` row (@turboslide/export/report `shaderReportRow`), which
 * replaces the exporter's own row where this module has the report in hand: the synchronous
 * answer, the poll of a queued job and the merge of a batched one (the two step paths remember the
 * wait by job id in this process; a checkout runs in one process, and the hosted studio exports
 * synchronously). The web page build waits the same way and carries the frame as the block's
 * picture with no live shader (the standalone file mounts nothing; the label never renders once
 * the frame exists).
 */

let client: WorkerClient | undefined;

/**
 * The worker client, loaded on first use rather than imported at the top: under TanStack Start
 * the editor route imported this module for its client stubs, and the client's graph (the export
 * and verify jobs, the headless package, playwright-core) must not enter the browser's dependency
 * optimizer (measured: the dev server failed on vite's fsevents binary through playwright-core's
 * vite import when the import was static). The browser now reaches this module through
 * rpc/download.ts alone (docs/REBUILD.md 4.3 item 1); the late load stays, so a call that never
 * exports never loads the graph.
 */
async function worker(): Promise<WorkerClient> {
  if (client === undefined) {
    const { createWorkerClient } = await import('@turboslide/render-worker/client');
    client = createWorkerClient(workerClientOptions());
  }
  return client;
}

/**
 * The export rule of every export server function (gslides-parity SPEC-3 6.2, 8.2, 8.3, 8.12):
 * `authorize(export)` first, `exportNotes` when the input carries the notes and `readSkipped` when
 * it carries the skipped slides (a viewer's `includeNotes: true` is 403; report 04 F21), the
 * `exports` switch, then the exports per day quota. Returns the authorized context for the quota
 * that follows the run.
 */
async function authorizeExport(
  deckId: string,
  input: { includeNotes?: boolean; includeSkipped?: boolean },
  action: string,
  quota: 'exportsPerDay' | 'standaloneBuildsPerDay' | null = 'exportsPerDay',
): Promise<Authorized & { quota: QuotaContext }> {
  // loaded here, not at the top, as under TanStack Start's client transform, which kept every
  // module level import a plain function references; the browser calls rpc/download.ts now
  // (docs/REBUILD.md 4.3 item 1)
  const { authorizeRequest, identityLabel } = await import('./authorize');
  const { assertFlag } = await import('./flags');
  const { assertQuota, tierOf } = await import('./ratelimit');
  const authorized = await authorizeRequest(deckId, 'export', { action });
  if (input.includeNotes === true) await authorizeRequest(deckId, 'exportNotes', { action });
  if (input.includeSkipped === true) await authorizeRequest(deckId, 'readSkipped', { action });
  const identity = identityLabel(authorized.ctx) ?? 'anonymous';
  await assertFlag('exports', { identity, deckId, action });
  const context: QuotaContext = {
    identity,
    tier: tierOf(authorized.ctx),
    deckId,
    action,
    transport: 'window',
  };
  if (quota !== null) await assertQuota(quota, context);
  return { ...authorized, quota: context };
}

/** The deck's folder once the hosted seed is materialized; a RangeError when the deck is missing. */
async function requireDeck(deckId: string): Promise<string> {
  if (!SLUG_PATTERN.test(deckId)) throw new TypeError('deckId must be a slug');
  await ensureDeckAssets(deckId);
  const dir = deckDir(deckId);
  if (!existsSync(join(dir, 'deck.json'))) throw new RangeError(`No deck ${deckId} under decks/`);
  return dir;
}

/**
 * The export's wait for a shader frame on its way (docs/archive/rounds/FEATURES.md 5.5): the room's pending
 * entries into the store first (the recipe change the frame answers may still be in the stream),
 * then the head read again every two seconds while a shader of the exported slides has no fresh
 * frame, ten seconds at most. Null when nothing was pending; a failure to read never stops the
 * export (the file then carries what the renderer draws and the exporter's own row names it).
 */
async function awaitShaderFrames(
  deckId: string,
  slideIds?: 'all' | string[],
): Promise<ShaderFrameWait | null> {
  try {
    const { flushRoom } = await import('./room');
    await flushRoom(deckId).catch(() => undefined);
    const { waitForShaderFrames } = await import('./shader-frames');
    const store = await openDeckStore(deckId);
    return await waitForShaderFrames(async () => (await store.read()).document, {
      ...(Array.isArray(slideIds) ? { slideIds } : {}),
      log: (line) => {
        if (process.env.TURBOSLIDE_AGENT_LOG === '1') console.error(`export ${deckId}: ${line}`);
      },
    });
  } catch (error) {
    console.error(
      `turboslide export ${deckId}: the shader frame wait did not run: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

/** The waits of the two step paths by job id, read back when the report is in hand (one process). */
const shaderWaits = new Map<string, ShaderFrameWait>();

function rememberShaderWait(jobId: string, wait: ShaderFrameWait | null): void {
  if (wait !== null) shaderWaits.set(jobId, wait);
}

/** The report with the wait's row in place of the exporter's; the report itself when nothing was pending. */
async function reportWithShaderWait<T extends { residual: string[] }>(
  report: T,
  wait: ShaderFrameWait | null | undefined,
): Promise<T> {
  if (wait === null || wait === undefined) return report;
  const { shaderReportRow, withShaderRow } = await import('@turboslide/export/report');
  return withShaderRow(report, shaderReportRow(wait.pending, wait.waitedMs));
}

/**
 * One row of the Download dialog's report (build/b1.md R6; the row `shaders.export.missing-frame-row`):
 * an id in a control's shape (`dialog.download.report.<id>`) and one sentence in the seller's words.
 * The dialog reads them off `progress.rows` while the export runs and says each once on the direct
 * path; the controller copies them from the poll's answer and the batched progress (request R1 of
 * build/b7.md, ship two).
 */
export type ExportReportRowEntry = { id: string; text: string };

/** The wait's row for the dialog, or none when nothing was pending. */
async function shaderRowsOf(
  wait: ShaderFrameWait | null | undefined,
): Promise<ExportReportRowEntry[]> {
  if (wait === null || wait === undefined) return [];
  const { shaderFrameSentence } = await import('@turboslide/export/report');
  const text = shaderFrameSentence(wait.pending, wait.waitedMs);
  return text === null ? [] : [{ id: 'shaders', text }];
}

export type ExportCapabilities = {
  downloads: boolean;
  worker: 'local' | 'http';
  /** the editor exports through POST /api/export/:deckId?sync=1 (a hosted studio) */
  sync: boolean;
  /**
   * The slides one synchronous call renders at most (gslides-parity SPEC-2 8.1): a longer play
   * list exports in batches through `runBatchedExport`; 60, or TURBOSLIDE_EXPORT_BATCH.
   */
  batchSize: number;
};

export const exportCapabilitiesFn = createServerFn({
  name: 'download.exportCapabilities',
  method: 'GET',
}).handler(async (): Promise<ExportCapabilities> => {
  const mode = (await worker()).mode;
  return { downloads: mode === 'local', worker: mode, sync: isHosted(), batchSize: batchSize() };
});

export type ExportRunInput = {
  format: 'pptx' | 'pdf';
  mode?: 'native' | 'flatten';
  theme?: ('light' | 'dark')[];
  fonts?: 'exact' | 'standard';
  headings?: 'raster';
  rasterScale?: 'auto' | 2 | 3;
  pictureScale?: 2 | 3;
  excludeShareAlike?: boolean;
  baseline?: 'libreoffice' | 'none';
  verify?: boolean;
  /** Editable text mode: embed the export faces as fntdata parts (docs/pptx.md) */
  embedFonts?: boolean;
  slideIds?: 'all' | string[];
  /** Carry the skipped slides too (gslides-parity SPEC 7.2.1) */
  includeSkipped?: boolean;
  /** Carry the speaker notes (gslides-parity SPEC 7.2.13, decision 15.2) */
  includeNotes?: boolean;
};

export type StartExportInput = {
  deckId: string;
  input: ExportRunInput;
  /**
   * The id the page minted for the sync export's progress record (export-jobs.ts
   * `newSyncProgressJobId`; the row `export.download.progress-per-slide`): `syncExport` writes
   * the running record under it while the export runs and the page polls `pollExport` with it
   * beside the call, so the snackbar reads "slide k of n" on a hosted studio too. Read by
   * `syncExport` alone; the queued path has the worker's own id.
   */
  progressJobId?: string;
};
export type StartExportResult = { jobId: string; status: string };

/** The deck id as a slug and the input through export.run's schema, with `out` removed. */
export function validateExportRun(raw: StartExportInput): StartExportInput {
  if (typeof raw.deckId !== 'string' || !SLUG_PATTERN.test(raw.deckId))
    throw new TypeError('deckId must be a slug');
  const parsed = ACTIONS['export.run'].input.safeParse(raw.input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new TypeError(
      `export.run: invalid input at /${first?.path.map(String).join('/') ?? ''}: ${first?.message ?? 'invalid'}`,
    );
  }
  if (raw.progressJobId !== undefined && !SYNC_PROGRESS_JOB_PATTERN.test(raw.progressJobId))
    throw new TypeError('progressJobId must be a sync progress id (sync-<time>-<hex>)');
  // the output directory is the worker's job directory, never a caller-chosen path
  const { out: _out, ...input } = parsed.data as ExportRunInput & { out?: string };
  return {
    deckId: raw.deckId,
    input,
    ...(raw.progressJobId === undefined ? {} : { progressJobId: raw.progressJobId }),
  };
}

export const startExportFn = createServerFn({ name: 'download.startExport', method: 'POST' })
  .validator(validateExportRun)
  .handler(async ({ data }): Promise<StartExportResult> => {
    await authorizeExport(data.deckId, data.input, 'export.run');
    // the room's pending entries into the store and the wait for a pending shader frame
    // (docs/archive/rounds/FEATURES.md 5.5), before the folder the worker reads is brought current (R-F1)
    const wait = await awaitShaderFrames(data.deckId, data.input.slideIds);
    await requireDeck(data.deckId);
    const client = await worker();
    const { flushRoom } = await import('./room');
    await flushRoom(data.deckId).catch(() => undefined);
    const job = await client.submit('export', { deckId: data.deckId, ...data.input });
    rememberShaderWait(job.id, wait);
    // the job's record at queue time, with the deck's title for the file names (the product
    // round, rank 7), and the job followed to its end after the response, so a poll on any
    // instance reads the outcome (C3S-F7; loaded here for the reason worker() gives)
    const { followExportJob } = await import('./export-batch');
    const { deckTitleOf } = await import('./export-sync');
    await followExportJob(
      client,
      job,
      data.deckId,
      data.input.format,
      undefined,
      await deckTitleOf(data.deckId),
    );
    return { jobId: job.id, status: job.status };
  });

/** The answer of a synchronous export: the report and the files' URLs, never the bytes. */
export type SyncExportAnswer = ReturnType<typeof jsonBody>;

/** The answer with no path of this instance in it (H3, DATA-V6; paths-out.ts). */
async function pathless<T>(value: T): Promise<T> {
  const { withoutServerPaths } = await import('./paths-out');
  return withoutServerPaths(value);
}

export const syncExportFn = createServerFn({ name: 'download.syncExport', method: 'POST' })
  .validator(validateExportRun)
  .handler(async ({ data }): Promise<SyncExportAnswer> => {
    const { quota } = await authorizeExport(data.deckId, data.input, 'export.run');
    // the wait for a pending shader frame (docs/archive/rounds/FEATURES.md 5.5) before the folder is synced; the
    // polls beside the call read the row by the page's progress id while the export runs
    const wait = await awaitShaderFrames(data.deckId, data.input.slideIds);
    if (data.progressJobId !== undefined) rememberShaderWait(data.progressJobId, wait);
    await requireDeck(data.deckId);
    // one export at a time per identity (SPEC-3 8.3 concurrency 1 / 1 / 2)
    const { assertQuota, releaseQuota } = await import('./ratelimit');
    await assertQuota('exportConcurrency', quota);
    try {
      // loaded here for the same reason worker() is: export-sync imports the worker client statically
      const { jsonBody: body, runSyncExport } = await import('./export-sync');
      const client = await worker();
      const produced =
        data.progressJobId === undefined
          ? await runSyncExport(data.deckId, data.input, { client })
          : // the progress record beside the call (export-batch.ts): the page polls it by the id
            // it minted while this call runs, the row export.download.progress-per-slide
            await (
              await import('./export-batch')
            ).runSyncExportWithProgress(client, data.progressJobId, data.deckId, data.input);
      // the wait's row replaces the exporter's own in the report the dialog reads (5.5)
      return pathless(
        body({ ...produced, report: await reportWithShaderWait(produced.report, wait) }),
      );
    } finally {
      if (data.progressJobId !== undefined) shaderWaits.delete(data.progressJobId);
      await releaseQuota('exportConcurrency', quota);
    }
  });

// ---------------------------------------------------------------------------------------------
// The batched Perfect export (gslides-parity SPEC-2 8.1): four server functions over
// server/export-batch.ts, loaded inside the handlers for the reason worker() gives, and the
// client function the Download dialog calls.

/** The plan with the wait's row for the dialog when a frame was waited for (build/b1.md R6). */
export type StartBatchedExportAnswer = StartBatchedExportResult & {
  rows?: ReadonlyArray<ExportReportRowEntry>;
};

export const startBatchedExportFn = createServerFn({
  name: 'download.startBatchedExport',
  method: 'POST',
})
  .validator(validateExportRun)
  .handler(async ({ data }): Promise<StartBatchedExportAnswer> => {
    await authorizeExport(data.deckId, data.input, 'export.run');
    // the wait for a pending shader frame (docs/archive/rounds/FEATURES.md 5.5) before the plan reads the deck
    const wait = await awaitShaderFrames(data.deckId, data.input.slideIds);
    await requireDeck(data.deckId);
    const { startBatchedExport: start } = await import('./export-batch');
    const started = await start(data.deckId, data.input);
    rememberShaderWait(started.jobId, wait);
    const rows = await shaderRowsOf(wait);
    return rows.length > 0 ? { ...started, rows } : started;
  });

export type ExportBatchInput = { deckId: string; jobId: string; index: number };

function validateJobInput<T extends { deckId: string; jobId: string }>(raw: T): T {
  if (typeof raw.deckId !== 'string' || !SLUG_PATTERN.test(raw.deckId))
    throw new TypeError('deckId must be a slug');
  if (typeof raw.jobId !== 'string' || !/^[a-z0-9-]{1,80}$/.test(raw.jobId))
    throw new TypeError('jobId must be a job id');
  return raw;
}

export const exportBatchFn = createServerFn({ name: 'download.exportBatch', method: 'POST' })
  .validator((raw: ExportBatchInput): ExportBatchInput => {
    validateJobInput(raw);
    if (!Number.isInteger(raw.index) || raw.index < 0)
      throw new TypeError('index must be a non negative integer');
    return raw;
  })
  .handler(async ({ data }): Promise<ExportBatchResult> => {
    // the plan already paid the day's quota; a batch needs the right, not another count
    await authorizeExport(data.deckId, {}, 'export.run', null);
    await requireDeck(data.deckId);
    const { exportBatch: run } = await import('./export-batch');
    return pathless(await run(data.deckId, data.jobId, data.index));
  });

export type ExportJobInput = { deckId: string; jobId: string };

export const mergeExportFn = createServerFn({ name: 'download.mergeExport', method: 'POST' })
  .validator(validateJobInput<ExportJobInput>)
  .handler(async ({ data }): Promise<MergeExportResult> => {
    await authorizeExport(data.deckId, {}, 'export.run', null);
    await requireDeck(data.deckId);
    const { mergeExport: run } = await import('./export-batch');
    const merged = await run(data.deckId, data.jobId);
    // the plan's wait, when this process took it (docs/archive/rounds/FEATURES.md 5.5)
    const wait = shaderWaits.get(data.jobId);
    shaderWaits.delete(data.jobId);
    return pathless({ ...merged, report: await reportWithShaderWait(merged.report, wait) });
  });

export const cancelBatchedExportFn = createServerFn({
  name: 'download.cancelBatchedExport',
  method: 'POST',
})
  .validator(validateJobInput<ExportJobInput>)
  .handler(async ({ data }): Promise<{ jobId: string; removed: number }> => {
    const { authorizeRequest } = await import('./authorize');
    await authorizeRequest(data.deckId, 'export', { action: 'export.cancel' });
    const { cancelBatchedExport: run } = await import('./export-batch');
    return run(data.deckId, data.jobId);
  });

/**
 * What the Download dialog shows while a batched export runs (SPEC-2 8.1 item 4), with the report
 * rows the plan carried (build/b1.md R6: the wait's "2 shaders had no frame; ..." row).
 */
export type BatchedExportProgress = (
  | { phase: 'preparing'; slide: number; total: number; secondsLeft: number | null }
  | { phase: 'merging' }
  | { phase: 'ready' }
) & { rows?: ReadonlyArray<ExportReportRowEntry> };

export type RunBatchedExportOptions = {
  /** stops the run; the job is cancelled on the server */
  signal?: AbortSignal;
  /** how many times a failed batch is tried again; default 1 (SPEC-2 8.1 item 4) */
  retries?: number;
  /** how many times a stale job is started again before the run fails; default 2 */
  restarts?: number;
};

export type ExportDownloadLink = ExportJobDownload;

/**
 * The poll's answer (export-jobs.ts `ExportJobPoll`): the status, the worker's last line, the
 * report with its download URLs once done, and the report rows of the export's wait (build/b1.md
 * R6) while this process remembers it, for the controller to hand the dialog as `progress.rows`.
 */
export type ExportPoll = ExportJobPoll & { rows?: ReadonlyArray<ExportReportRowEntry> };

export const pollExportFn = createServerFn({ name: 'download.pollExport', method: 'POST' })
  .validator((raw: { jobId: string }) => {
    if (typeof raw.jobId !== 'string' || !/^[a-z0-9-]+$/.test(raw.jobId))
      throw new TypeError('jobId must be a job id');
    return raw;
  })
  .handler(async ({ data }): Promise<ExportPoll> => {
    // loaded here for the reason worker() gives; the job in this process, else the record any
    // instance wrote, else the refusal the page shows (C3S-F7: never a thrown "No export job")
    const { pollExportJob } = await import('./export-batch');
    const { authorizeRequest } = await import('./authorize');
    const { storedFileSigner } = await import('./stored-files');
    const poll = await pollExportJob(await worker(), data.jobId, {
      // a stored copy's link, for this caller alone (hardening K1#5a)
      link: await storedFileSigner(),
      // the job names its deck; the poll needs the export right on it
      authorize: async (deckId) => {
        await authorizeRequest(deckId, 'export', { action: 'export.poll' });
      },
      sign: (jobId, name, saveAs) =>
        downloadUrl(
          signDownloadToken({
            k: 'job',
            j: jobId,
            n: name,
            ...(saveAs !== undefined && saveAs !== name ? { f: saveAs } : {}),
          }),
        ),
    });
    // the wait this process took for the job (the queued path by the worker's id, the sync path
    // by the page's progress id; docs/archive/rounds/FEATURES.md 5.5): its row on every answer while the export
    // runs, and in the report once the job is done
    const wait = shaderWaits.get(data.jobId);
    if (wait === undefined) return pathless(poll);
    const rows = await shaderRowsOf(wait);
    const withRows: ExportPoll = rows.length > 0 ? { ...poll, rows } : poll;
    if (poll.report === undefined) return pathless(withRows);
    shaderWaits.delete(data.jobId);
    return pathless({ ...withRows, report: await reportWithShaderWait(poll.report, wait) });
  });

export type SignDownloadInput =
  { kind: 'job'; jobId: string; name: string } | { kind: 'build'; deckId: string; name: string };

export const signDownloadFn = createServerFn({ name: 'download.signDownload', method: 'POST' })
  .validator((raw: SignDownloadInput): SignDownloadInput => {
    if (typeof raw.name !== 'string' || raw.name === '') throw new TypeError('name is required');
    if (raw.kind === 'job') {
      if (typeof raw.jobId !== 'string' || !/^[a-z0-9-]+$/.test(raw.jobId))
        throw new TypeError('jobId must be a job id');
      return { kind: 'job', jobId: raw.jobId, name: raw.name };
    }
    // the type says build here; the value is JSON from the client, so the field is still checked
    const kind: string = raw.kind;
    if (kind !== 'build') throw new TypeError('kind must be job or build');
    if (typeof raw.deckId !== 'string' || !SLUG_PATTERN.test(raw.deckId))
      throw new TypeError('deckId must be a slug');
    return { kind: 'build', deckId: raw.deckId, name: raw.name };
  })
  .handler(async ({ data }): Promise<{ url: string }> => {
    const { authorizeRequest } = await import('./authorize');
    if (data.kind === 'build')
      await authorizeRequest(data.deckId, 'export', { action: 'export.sign' });
    else {
      // a deployment: the stored copy any instance serves (C3S-F7), under the export right on
      // the deck the job's record names
      const { storedExportDownload } = await import('./export-batch');
      const stored = await storedExportDownload(data.jobId, data.name);
      if (stored !== null) {
        await authorizeRequest(stored.deckId, 'export', { action: 'export.sign' });
        // the record's path, linked for this caller (hardening K1#5a); a record from before
        // K1#5a carries its URL
        const { storedFileSigner } = await import('./stored-files');
        const [download] = downloadsOf([stored.download], stored.deckId, await storedFileSigner());
        if (download !== undefined) return { url: download.url };
      }
      const job = await (await worker()).job(data.jobId);
      const deckOfJob = (job?.input as { deckId?: string } | undefined)?.deckId;
      // a job that names no deck has no decision to pass, so it signs nothing (H3, DATA-1)
      if (typeof deckOfJob !== 'string' || !SLUG_PATTERN.test(deckOfJob))
        throw new RangeError(`No export job ${data.jobId}`);
      await authorizeRequest(deckOfJob, 'export', { action: 'export.sign' });
    }
    if ((await worker()).mode !== 'local')
      throw new RangeError('The render worker runs elsewhere; its files are not served from here');
    if (data.kind === 'build') {
      return { url: downloadUrl(signDownloadToken({ k: 'build', d: data.deckId, n: data.name })) };
    }
    // the card asks by the name the file was saved as (the deck's title); the token opens the
    // file by the exporter's name the report lists and saves it as the name asked for
    const { jobFileSource } = await import('./export-batch');
    const source = await jobFileSource(await worker(), data.jobId, data.name);
    const token = signDownloadToken({
      k: 'job',
      j: data.jobId,
      n: source ?? data.name,
      ...(source !== null && source !== data.name ? { f: data.name } : {}),
    });
    return { url: downloadUrl(token) };
  });

export type RunBuildInput = { deckId: string; budgetMB?: number };

export type RunBuildResult = {
  path: string;
  bytes: number;
  budgetBytes: number;
  ok: boolean;
  revision: number;
  slides: number;
  sections: number;
  assertions: { name: string; passed: boolean; detail: string }[];
  ms: number;
  download: ExportDownloadLink | null;
};

type BuildCliResult = {
  path: string;
  bytes: number;
  budgetBytes: number;
  ok: boolean;
  overBudget: boolean;
  revision: number;
  slides: number;
  sections: number;
  missing: string[];
  failed: { path: string; error: string }[];
};

export const runBuildFn = createServerFn({ name: 'download.runBuild', method: 'POST' })
  .validator((raw: RunBuildInput): RunBuildInput => {
    if (typeof raw.deckId !== 'string' || !SLUG_PATTERN.test(raw.deckId))
      throw new TypeError('deckId must be a slug');
    if (raw.budgetMB !== undefined && (typeof raw.budgetMB !== 'number' || raw.budgetMB <= 0))
      throw new TypeError('budgetMB must be a positive number');
    return raw;
  })
  .handler(async ({ data }): Promise<RunBuildResult> => {
    // a standalone file carries no notes and no skipped slides; the export right and its own quota
    await authorizeExport(data.deckId, {}, 'build.run', 'standaloneBuildsPerDay');
    // the web page carries a shader's frame as the block's picture and mounts no live shader
    // (docs/archive/rounds/FEATURES.md 5.5): the frame on its way is waited for before the folder is synced
    await awaitShaderFrames(data.deckId);
    const dir = await requireDeck(data.deckId);
    const outDir = buildsDir(data.deckId);
    mkdirSync(outDir, { recursive: true });
    /* the file is named after the title (docs/archive/rounds/POLISH.md item 86); the id stands in for an
       untitled deck */
    const { deckTitleOf, titledFileName } = await import('./export-sync');
    const name = titledFileName((await deckTitleOf(data.deckId)) ?? '', data.deckId, 'html');
    const out = join(outDir, name);
    const { parseJsonResult, runTurboslide } = await import('@turboslide/render-worker/cli');
    const run = await runTurboslide(
      ['build', '--deck', dir, '--out', out, '--budget', String(data.budgetMB ?? 16), '--json'],
      { env: process.env, timeoutMs: 600_000 },
    );
    const built = parseJsonResult<BuildCliResult>(run, 'build.run');
    const bytes = existsSync(out) ? statSync(out).size : built.bytes;
    return pathless({
      // the file's name, never the builds folder's path on this instance (H3, DATA-V6)
      path: name,
      bytes,
      budgetBytes: built.budgetBytes,
      ok: built.ok,
      revision: built.revision,
      slides: built.slides,
      sections: built.sections,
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
      ms: run.ms,
      download: existsSync(out) ? await builtFileLink(data.deckId, name, out, bytes) : null,
    });
  });

/**
 * Where the browser downloads the built page from. On the blob backend the file is stored under
 * `builds/<deck id>/<random folder>/<name>` and the link is the download route's for the caller
 * (hardening K1#5a, CRIT-M4: before it the browser received the stored copy's address, public
 * before the private store's cutover and unreadable after it), which any instance serves (the
 * sync export stores its files the same way, export-sync.ts storeExportFiles). The one time token named this instance's file, and a fluid function's next request
 * lands on any instance, so the download route answered 404 for the file the build had just
 * written: the return drive's three cancelled web page downloads of six (return-drive.md rows 13
 * to 16, "canceled" before the first byte, then a GET of the same url answering 200), and the
 * fixer's probe on the enforce preview reading the 404 at 27 s (return/build/integrator.md, the
 * fix round). The file and tmp backends keep the token: one instance holds the file.
 */
async function builtFileLink(
  deckId: string,
  name: string,
  path: string,
  bytes: number,
): Promise<ExportDownloadLink> {
  const client = await exportBlobClient();
  if (client !== null) {
    const folder = `${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 12)}`;
    const at = `builds/${deckId}/${folder}/${name}`;
    await client.put(at, readFileSync(path), {
      overwrite: false,
      contentType: 'text/html; charset=utf-8',
    });
    const { storedFileLink } = await import('./stored-files');
    return { name, bytes, url: await storedFileLink({ path: at, deckId, name }) };
  }
  return { name, bytes, url: downloadUrl(signDownloadToken({ k: 'build', d: deckId, n: name })) };
}
