import { DOWNLOAD_PROGRESS } from '@turboslide/chrome/menus/strings';
import { leftWords, secondsLeft } from '@turboslide/export/batch/estimate';

import type * as S from '../server/download';
import type {
  BatchedExportProgress,
  ExportBatchInput,
  ExportCapabilities,
  ExportJobInput,
  ExportPoll,
  ExportRunInput,
  RunBatchedExportOptions,
  RunBuildInput,
  RunBuildResult,
  SignDownloadInput,
  StartBatchedExportAnswer,
  StartExportInput,
  StartExportResult,
  SyncExportAnswer,
} from '../server/download';
import type { ExportBatchResult, MergeExportResult } from '../server/export-batch';
import { rpcFn } from './call';

/**
 * The browser side of server/download.ts (docs/REBUILD.md 4.3 item 1): the editor's and the
 * print page's export calls, the batched export's client loop and the Download dialog's progress
 * words, moved here with their bodies unchanged, over stubs that call the server functions at
 * `/api/s/download.<name>`.
 */

const exportCapabilitiesFn = rpcFn<typeof S.exportCapabilitiesFn>(
  'download.exportCapabilities',
  'GET',
);
const startExportFn = rpcFn<typeof S.startExportFn>('download.startExport', 'POST');
const syncExportFn = rpcFn<typeof S.syncExportFn>('download.syncExport', 'POST');
const startBatchedExportFn = rpcFn<typeof S.startBatchedExportFn>(
  'download.startBatchedExport',
  'POST',
);
const exportBatchFn = rpcFn<typeof S.exportBatchFn>('download.exportBatch', 'POST');
const mergeExportFn = rpcFn<typeof S.mergeExportFn>('download.mergeExport', 'POST');
const cancelBatchedExportFn = rpcFn<typeof S.cancelBatchedExportFn>(
  'download.cancelBatchedExport',
  'POST',
);
const pollExportFn = rpcFn<typeof S.pollExportFn>('download.pollExport', 'POST');
const signDownloadFn = rpcFn<typeof S.signDownloadFn>('download.signDownload', 'POST');
const runBuildFn = rpcFn<typeof S.runBuildFn>('download.runBuild', 'POST');

/**
 * The query parameter of the export cancel token (server/tokens.ts CANCEL_TOKEN_QUERY, pinned
 * equal by tokens.test.ts): spelled here as well because `cancelOnPagehide` runs in the browser and
 * tokens.ts is a node module no module of src/rpc/ may import.
 */
const CANCEL_TOKEN_QUERY = 'ct';

/** How often the editor polls a running job. */
export const EXPORT_POLL_MS = 1000;

/** What the Export menu can offer: downloads when the worker is local, the sync route when hosted. */
export async function exportCapabilities(): Promise<ExportCapabilities> {
  return exportCapabilitiesFn();
}

/** export.run, step one: the job on the worker's queue. */
export async function startExport(input: StartExportInput): Promise<StartExportResult> {
  return startExportFn({ data: input });
}

/**
 * export.run in one call (a hosted studio, docs/hosting.md section 6): the export runs to
 * completion inside this server function, which the deployment gives the same 800 s as the sync
 * route (`maxDuration` of `/api/s/[name]`, docs/REBUILD.md 4.3 item 1), and the answer lists each file's URL, a stored
 * copy on the blob backend or this instance's job file on tmp. The editor can call this in place
 * of its browser fetch of POST /api/export/:deckId?sync=1&format=json, whose body is identical.
 */
export async function syncExport(input: StartExportInput): Promise<SyncExportAnswer> {
  return syncExportFn({ data: input });
}

/** Step one: the plan (the revision, the batches, the pinned asset hashes) under a job id. */
export async function startBatchedExport(
  input: StartExportInput,
): Promise<StartBatchedExportAnswer> {
  return startBatchedExportFn({ data: input });
}

/** Step two: one batch of the plan into the part store; `stale` when the job must restart. */
export async function exportBatch(input: ExportBatchInput): Promise<ExportBatchResult> {
  return exportBatchFn({ data: input });
}

/** Step three: the file from the stored parts, with the merge's peak memory. */
export async function mergeExport(input: ExportJobInput): Promise<MergeExportResult> {
  return mergeExportFn({ data: input });
}

/** Cancel: the job's plan, parts and files go. */
export async function cancelBatchedExport(
  input: ExportJobInput,
): Promise<{ jobId: string; removed: number }> {
  return cancelBatchedExportFn({ data: input });
}

/** The sentence of a progress step, in the Download dialog's words. */
export function batchedProgressLabel(progress: BatchedExportProgress): string {
  switch (progress.phase) {
    case 'preparing':
      return DOWNLOAD_PROGRESS.preparing(
        progress.slide,
        progress.total,
        progress.secondsLeft === null ? 'a few minutes' : leftWords(progress.secondsLeft),
      );
    case 'merging':
      return DOWNLOAD_PROGRESS.merging;
    case 'ready':
      return DOWNLOAD_PROGRESS.ready;
  }
}

export class BatchedExportCancelled extends Error {
  constructor() {
    super('The export was cancelled');
    this.name = 'BatchedExportCancelled';
  }
}

/**
 * The best effort cancel a closing page can still send (SPEC-2 0.45): the http route with
 * keepalive, carrying the cancel token minted with the plan (gslides-parity SPEC-3 8.13; report
 * 04 F9: the job id alone is no longer the capability).
 */
function cancelOnPagehide(deckId: string, jobId: string, cancelToken: string): () => void {
  if (typeof window === 'undefined') return () => {};
  const onHide = () => {
    void fetch(
      `/api/export/${encodeURIComponent(deckId)}?cancel=${encodeURIComponent(jobId)}&${CANCEL_TOKEN_QUERY}=${encodeURIComponent(cancelToken)}`,
      {
        method: 'POST',
        keepalive: true,
      },
    ).catch(() => undefined);
  };
  window.addEventListener('pagehide', onHide);
  return () => window.removeEventListener('pagehide', onHide);
}

/**
 * The client side of the batched export (SPEC-2 8.1 item 4): the plan, then the batches one at a
 * time (the render worker's one browser rule), each retried once before the run fails, the job
 * started again when a batch answers `stale` (the deck moved or a picture was replaced during
 * the download), then the merge. `onProgress` gets the slide reached with the estimate recomputed
 * after every batch, then the merge and the ready steps. Cancel through `options.signal` deletes
 * the job; `pagehide` sends the same cancel through the route with `keepalive`, and the 24 h prune
 * covers what that misses.
 */
export async function runBatchedExport(
  deckId: string,
  input: ExportRunInput,
  onProgress: (progress: BatchedExportProgress) => void,
  options: RunBatchedExportOptions = {},
): Promise<MergeExportResult> {
  const retries = options.retries ?? 1;
  const restarts = options.restarts ?? 2;
  const throwIfCancelled = () => {
    if (options.signal?.aborted) throw new BatchedExportCancelled();
  };
  for (let restart = 0; ; restart += 1) {
    throwIfCancelled();
    const started = await startBatchedExport({ deckId, input });
    const stopPagehide = cancelOnPagehide(deckId, started.jobId, started.cancelToken);
    // the wait's row rides on every progress step (build/b1.md R6)
    const rows =
      started.rows !== undefined && started.rows.length > 0 ? { rows: started.rows } : {};
    let stale: 'revision' | 'asset' | null = null;
    try {
      const timings: { slides: number; ms: number }[] = [];
      let done = 0;
      onProgress({
        phase: 'preparing',
        slide: Math.min(1, started.total),
        total: started.total,
        secondsLeft: null,
        ...rows,
      });
      for (let index = 0; index < started.batches.length; index += 1) {
        throwIfCancelled();
        let result: ExportBatchResult | undefined;
        let failure: unknown;
        for (let attempt = 0; attempt <= retries; attempt += 1) {
          try {
            result = await exportBatch({ deckId, jobId: started.jobId, index });
            break;
          } catch (error) {
            failure = error;
            throwIfCancelled();
          }
        }
        if (result === undefined)
          throw failure instanceof Error ? failure : new Error(String(failure));
        if ('stale' in result) {
          stale = result.stale;
          break;
        }
        timings.push({ slides: result.slides, ms: result.ms });
        done += result.slides;
        onProgress({
          phase: 'preparing',
          slide: Math.min(done, started.total),
          total: started.total,
          secondsLeft: secondsLeft(done, started.total, timings),
          ...rows,
        });
      }
      if (stale === null) {
        throwIfCancelled();
        onProgress({ phase: 'merging', ...rows });
        const merged = await mergeExport({ deckId, jobId: started.jobId });
        onProgress({ phase: 'ready', ...rows });
        return merged;
      }
    } catch (error) {
      if (error instanceof BatchedExportCancelled || options.signal?.aborted) {
        await cancelBatchedExport({ deckId, jobId: started.jobId }).catch(() => undefined);
        throw new BatchedExportCancelled();
      }
      throw error;
    } finally {
      stopPagehide();
    }
    // a stale job: the deck moved under the download; start again from the current revision
    await cancelBatchedExport({ deckId, jobId: started.jobId }).catch(() => undefined);
    if (restart >= restarts) {
      throw new Error(
        stale === 'asset'
          ? 'A picture of the deck changed while it was exporting; try the download again'
          : 'The deck changed while it was exporting; try the download again',
      );
    }
  }
}

/** export.run, step two: the job's state, and the report with its download URLs once done. */
export async function pollExport(input: { jobId: string }): Promise<ExportPoll> {
  return pollExportFn({ data: input });
}

/** A fresh one-time URL for a file an earlier run produced (a token is spent by one download). */
export async function signDownload(input: SignDownloadInput): Promise<{ url: string }> {
  return signDownloadFn({ data: input });
}

/** build.run for the editor: the standalone file through the CLI, with its download URL. */
export async function runBuild(input: RunBuildInput): Promise<RunBuildResult> {
  return runBuildFn({ data: input });
}
