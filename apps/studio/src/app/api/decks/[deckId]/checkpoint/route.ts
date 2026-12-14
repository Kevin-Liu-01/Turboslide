import { jsonResponse } from '@turboslide/agent/http/errors';
import {
  CHECKPOINT_BOUNDED_HEADER,
  CHECKPOINT_BUDGET_MS,
  CHECKPOINT_PROTOCOL_HEADER,
  ROOM_PROTOCOL,
  checkpointBodySchema,
} from '@turboslide/realtime/frames';
import type { CheckpointBody } from '@turboslide/realtime/frames';
import { SLUG_PATTERN } from '@turboslide/schema/ids';
import { CURRENT_SCHEMA_VERSION } from '@turboslide/schema/migrations';
import type { DeckStore } from '@turboslide/store/store';

import { flushCardThumb, scheduleCardThumb } from '../../../../../server/card-thumb';
import {
  answerCheckpoint,
  checkpointErrorReply,
  upgradePending,
} from '../../../../../server/checkpoint';
import { commentsApplierFor, shiftEntriesFor } from '../../../../../server/comments';
import { route } from '../../../../../server/next/route';
import { realtimeTier, roomFor } from '../../../../../server/room';
import { hasStoredDeck } from '../../../../../server/root';
import { roomBearerMatches } from '../../../../../server/room-bearer';

/**
 * POST /api/decks/:id/checkpoint (the Cloudflare move, docs/CLOUDFLARE.md 3.5, 3.6.1): the deck's
 * Durable Object posts the entries above its `covered` under the room bearer, and this route runs
 * the existing commit path against the store: one Write per coalesced run (`commitRuns`, with
 * `origin: { clientId, opIds }` on every record), the comment entries to the comments applier,
 * the comment anchors shifted past the landed edits (`appendShifts`' sidecar half), the card
 * thumbnail scheduled after an edit and flushed when the object says `closed`, when the store
 * also stores the current snapshot (hardening PS#4). The body names the
 * object's `revision` when it knows one; a store at another revision is answered 409
 * `{ conflict: true, revision }` before anything is written, so the object re-admits its entries
 * past the foreign records (3.5) instead of the route committing them untransformed, unless the
 * records above that revision are the post's own first attempt, whose entries are answered from
 * the log (checkpoint.ts `planCheckpoint`, hardening HR-RT#1). The route stops between runs once
 * the object's call is gone (`request.signal`), and when the object asks for the bound
 * (CHECKPOINT_BOUNDED_HEADER) it starts runs for at most 15 s and answers the seq it reached
 * (`toSeq`; HR-RT#4). The work itself is `answerCheckpoint`. The route
 * is tier agnostic by construction: it commits whatever the instance's tier and names it in the
 * answer, which 3.8 relies on for the rollback. The body cap is Vercel's 4.5 MB; a run is at most
 * 2,000 entries or 1 MB.
 */

export const maxDuration = 300;

export const POST = route<{ deckId: string }>((request, { deckId }) => serve(request, deckId));

function log(line: string): void {
  console.error(`turboslide checkpoint route: ${line}`);
}

async function serve(request: Request, deckId: string): Promise<Response> {
  if (!SLUG_PATTERN.test(deckId)) return jsonResponse({ error: 'not_found' }, 404);
  if (!roomBearerMatches(request)) return jsonResponse({ error: 'bearer' }, 401);
  // an object of a newer build waits for this app to catch up (HR-RT#9)
  const pending = upgradePending(request.headers, {
    protocol: ROOM_PROTOCOL,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  });
  if (pending !== null) return jsonResponse(pending.body, pending.status, { 'retry-after': '60' });
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonResponse({ error: 'invalid_json', message: 'The body is not JSON' }, 400);
  }
  const parsed = checkpointBodySchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return jsonResponse(
      {
        error: 'invalid',
        pointer: `/${first?.path.map(String).join('/') ?? ''}`,
        message: first?.message ?? 'invalid',
      },
      400,
    );
  }
  const body = parsed.data;
  try {
    return await commit(
      deckId,
      body,
      request.signal,
      request.headers.get(CHECKPOINT_BOUNDED_HEADER) === '1',
      request.headers.has(CHECKPOINT_PROTOCOL_HEADER),
    );
  } catch (error) {
    // a deck removed while its object still held entries is 404 `gone`, the answer the object reads
    // as final once the seed route agrees; every other error is a 500 it retries (HR-RT#7)
    const reply = await checkpointErrorReply(error, deckId, () => hasStoredDeck(deckId));
    log(`${deckId}: answered ${reply.status}: ${String(reply.body['message'] ?? '')}`);
    return jsonResponse(reply.body, reply.status);
  }
}

async function commit(
  deckId: string,
  body: CheckpointBody,
  signal: AbortSignal,
  bounded: boolean,
  refusesSkipped: boolean,
): Promise<Response> {
  const room = await roomFor(deckId);
  const store = room.store;
  const synced = store as DeckStore & { sync?: (force?: boolean) => Promise<unknown> };
  if (typeof synced.sync === 'function') await synced.sync(true).catch(() => undefined);
  const tier = realtimeTier();
  const reply = await answerCheckpoint(
    {
      store,
      comments: commentsApplierFor(deckId),
      shifts: (edits, before, after) => shiftEntriesFor(room, edits, before, after),
      log: (line) => log(`${deckId}: ${line}`),
      signal,
      // an object that continues from a partial answer asks for the bound (HR-RT#4)
      ...(bounded ? { budgetMs: CHECKPOINT_BUDGET_MS } : {}),
      // an object that names its protocol returns refused runs to their authors (HR-RT#9)
      refusesSkipped,
    },
    body,
  );
  if (reply.status === 200 || reply.body['refused'] === true) {
    if (reply.landed > 0) scheduleCardThumb(deckId);
    if (body.closed === true) {
      flushCardThumb(deckId);
      // the deck's last close stores the current manifest's snapshot (hardening PS#4): a commit
      // stores one on every tenth record alone, so the next fresh reader of a deck at rest
      // proves it in one read. Best effort and awaited, since the object's last call is the one
      // with no person waiting on it; a failure leaves the replay path to the reader
      const closing = store as DeckStore & { snapshotCurrent?: () => Promise<boolean> };
      if (typeof closing.snapshotCurrent === 'function')
        await closing.snapshotCurrent().catch((error: unknown) => {
          log(
            `${deckId}: the snapshot at the last close: ${error instanceof Error ? error.message : String(error)}`,
          );
          return false;
        });
    }
  }
  return jsonResponse({ ...reply.body, tier }, reply.status);
}
