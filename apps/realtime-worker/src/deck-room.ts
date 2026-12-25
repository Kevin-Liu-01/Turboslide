// The deck's Durable Object (docs/CLOUDFLARE.md 3.1 to 3.5, 3.6.2 `src/deck-room.ts`): one object
// per deck by `idFromName(deckId)`, the order of the deck. It admits every ops frame in arrival
// order through the pure admission of @turboslide/realtime/room-core (the base window, the
// transform past what landed since the base, the reducer and the validator, the undo of a refused
// sibling, the dedupe by `(client_id, op_id)` through the month tables' unique index), writes the
// entry to SQLite before it acknowledges (one writer, one INSERT, no compare and no retry loop),
// fans it out to every socket the reader's role may see, keeps the live document in memory and in
// `doc` rows, holds the roster in memory and in each socket's attachment, and on its one alarm
// posts the uncommitted entries to the app's checkpoint route under the bearer (2 s idle, 10 s at
// most, the Worker's two variables). No standing `setTimeout` or `setInterval`: a timer keeps the
// object awake and is the most expensive line one can write (W1 finding 4); the one timer is an
// app call's deadline, cleared the moment the call settles (`withDeadline`), the heartbeat is the
// runtime's auto response pair, the deadlines (the join window, the ticket grace, the reauth
// grace, the liveness sweep) ride the same alarm, and the constructor does the minimum
// on a wake (two `CREATE TABLE IF NOT EXISTS`, the one `meta` row, the roster from
// `getWebSockets()`). The router (index.ts) verifies every ticket and bearer before anything
// reaches here and hands the claims in a header; the object trusts them.
import { DurableObject } from 'cloudflare:workers';

import { CAPS, checkBaseWindow, replayPlan } from '@turboslide/realtime/admission';
import type { Entry, NewEntry, RoomEvent, RosterEntry } from '@turboslide/realtime/channel';
import { originKey, originKeysOf } from '@turboslide/realtime/coalesce';
import {
  CHECKPOINT_BOUNDED_HEADER,
  CHECKPOINT_PROTOCOL_HEADER,
  CHECKPOINT_SCHEMA_HEADER,
  CLOSE_CODES,
  HEARTBEAT_REQUEST,
  HEARTBEAT_RESPONSE,
  JOIN_WINDOW_MS,
  REAUTH_GRACE_MS,
  ROOM_PROTOCOL,
  ROOM_WRITE_OP_ID_HEADER,
  ROOM_WRITE_OP_ID_PATTERN,
  TICKET_GRACE_MS,
  ackOf,
  parseUpFrame,
  roomAccessChangedSchema,
  roomCommentBodySchema,
  roomExternalBodySchema,
  roomPublishBodySchema,
  roomWriteBodySchema,
  viewerFactsOfClaims,
} from '@turboslide/realtime/frames';
import type { AckFrame, AckRejected, RoomFrame, TicketClaims } from '@turboslide/realtime/frames';
import {
  LIVE_POINTERS_MAX,
  OPS_POST_MAX_BYTES,
  PRESENCE_EXPIRY_MS,
  PRESENCE_PER_SECOND,
  REPLAY_MAX_BYTES,
  REPLAY_MAX_ENTRIES,
  opsPostSchema,
  presencePostSchema,
} from '@turboslide/realtime/protocol';
import type { OpsPost, PresencePost } from '@turboslide/realtime/protocol';
import {
  admissionModeOf,
  betweenEntries,
  editingCount,
  entryForReader,
  entryRun,
  filterEventForReader,
  grantHueSlot,
  landCandidate,
  landedOf,
  landedOwn,
  landedPast,
  landedPastAnswered,
  overEditingCeiling,
  readerStandIns,
  replayFloorFor,
  rosterEntryForReader,
  touchedSlides,
  transformEntry,
  undoOfSplices,
} from '@turboslide/realtime/room-core';
import type {
  AdmissionDisagreement,
  LandOptions,
  ReaderDeps,
  Rejected,
  ViewerFacts,
} from '@turboslide/realtime/room-core';
import { hueFor } from '@turboslide/identity/hues';
import { standInKey, standInOf } from '@turboslide/identity/stand-in';
import type { DeckDocument } from '@turboslide/schema/deck';
import { CURRENT_SCHEMA_VERSION } from '@turboslide/schema/migrations';
import type { Author, Mutation } from '@turboslide/schema/mutations';
import { applyMutations } from '@turboslide/schema/reduce';

import {
  CALLBACKS_FAILING_TTL_MS,
  noteAdmissionDisagreements,
  noteCallbacks,
  noteClosed,
  noteOpen,
} from './control.ts';
import {
  DOC_DDL,
  ENTRY_COLUMNS,
  META_DDL,
  Sql,
  StorageError,
  addCounters,
  chunkBody,
  countersOf,
  docRowsOf,
  documentOfRows,
  entriesDdl,
  entriesTable,
  entryOfRow,
  metaOfRow,
  monthOf,
  rowOfEntry,
  zeroCounters,
} from './sql.ts';
import type { Counters, EntryRow, Meta, MetaRow } from './sql.ts';
import { verifyTicketRotating } from './ticket.ts';

/** The headers the router stamps on what it forwards (index.ts). */
export const CLAIMS_HEADER = 'x-turboslide-claims';
export const ORIGIN_HEADER = 'x-turboslide-origin';
export const ADDRESS_HEADER = 'x-turboslide-address';
export const COLO_HEADER = 'x-turboslide-colo';
export const REALTIME_HEADER = 'x-turboslide-realtime';
export const JOIN_HEADER = 'x-turboslide-join';

/** The checkpoint route's deadline (3.6.2: every outbound fetch carries one), above the route's 15 s budget and its last run (CHECKPOINT_BUDGET_MS). */
export const CHECKPOINT_TIMEOUT_MS = 25_000;
/** How many bounded calls a flush or the last close makes for one tail (HR-RT#4): 2,000 entries at 15 s a call. */
export const CHECKPOINT_CALLS_PER_FLUSH = 8;
/** The sentence a refused run's author reads on the card (HR-RT#9). */
export const REFUSED_BY_STORE = 'This change was not saved: the store refused it. Make it again.';
/** How long the checkpoint and seed routes must both say a deck is gone before its tail goes to dead letters (HR-RT#7). */
export const DECK_GONE_CONFIRM_MS = 60_000;
/** How long the object keeps a dead letter: 30 days. */
export const DEAD_LETTER_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** The dead letters' table, made on its first write (HR-RT#7). */
const DEAD_LETTERS_DDL =
  'CREATE TABLE IF NOT EXISTS dead_letters (seq INTEGER NOT NULL, client_id TEXT NOT NULL, op_id TEXT NOT NULL, entry TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL)';
/** A tail older than this is checkpointed by the Worker's sweep (HR-RT#6c), whatever its alarm did. */
export const SWEEP_STALE_MS = 120_000;
/** The first wait after a failed checkpoint (HR-RT#6b); it doubles per failure in a row. */
export const CHECKPOINT_BACKOFF_BASE_MS = 2000;
/** The longest wait between two tries of a failed checkpoint: ten minutes. */
export const CHECKPOINT_BACKOFF_MAX_MS = 600_000;

/** The wait before the next try after `failures` failed checkpoints in a row. */
export function checkpointBackoffMs(failures: number): number {
  const steps = Math.max(0, Math.min(failures - 1, 20));
  return Math.min(CHECKPOINT_BACKOFF_MAX_MS, CHECKPOINT_BACKOFF_BASE_MS * 2 ** steps);
}
/** The seed route's deadline. */
export const SEED_TIMEOUT_MS = 25_000;
/** The entries one checkpoint run posts at most (checkpoint.ts's triggers, read as a page). */
export const CHECKPOINT_MAX_ENTRIES = 2000;
export const CHECKPOINT_MAX_BYTES = 1024 * 1024;
/**
 * The entries kept behind `covered` before a past month's table is dropped: the replay window
 * (REPLAY_MAX_ENTRIES, 2,000; RELIABILITY-20, hardening HR-RT#13), 10,000 before. A tab further
 * behind than the window reloads from the store, and an op it sends again that a record holds is
 * answered from the log by the checkpoint route (HR-RT#1), so nothing older is read. Tables go
 * whole (`compact`), never a row at a time, since a deleted row is billed as a row written.
 */
export const RETAIN_ENTRIES = REPLAY_MAX_ENTRIES;
/** The wait a capped socket's close reason names. */
export const CAP_RETRY_AFTER_S = 5;
/** The address cap, as `CAPS.streams.ip`. */
const ADDRESS_CAP = CAPS.streams.ip;
/** The `doc` rows are rewritten once this many entries sit above the seq they reflect (the rows written line of 2.2). */
export const DOC_REFRESH_ENTRIES = 200;
/** A deadline further away than this does not arm the alarm on its own: the next message or alarm sweeps it (one row written saved per checkpoint). */
export const SWEEP_ALARM_WINDOW_MS = 60_000;
/**
 * The key of the deck id in the object's synchronous KV (the SQLite storage API's `ctx.storage.kv`,
 * read 2026-10-02). A woken object's constructor reads `ctx.id.name` first (the id page of
 * 2026-05-27: set for an id made by `idFromName`, undefined for an alarm scheduled before
 * 2026-03-15 and for an id read back with `idFromString`), then this key, then the sockets'
 * ticket claims, so a checkpoint and a ticket refresh after a hibernation wake name the deck
 * (VERIFICATION.md realtime pass 1 finding 1).
 */
export const DECK_KEY = 'deck';
/**
 * The key of the time access to the deck last changed for everyone. A ticket lives 10 minutes, so
 * one signed before that time proves nothing: its tab asks the app for a new one, or is refused.
 */
const ACCESS_KEY = 'accessAt';
/** App calls that failed for a reason no single deck explains (`AppCallError.reach`) in a row before the object tells the router (3.8). */
export const CALLBACK_FAILURES_BEFORE_FLAG = 2;
/** The object writes the `callbacks` row at most this often while its calls keep failing. */
export const CALLBACK_FLAG_EVERY_MS = 60_000;
/**
 * The rows a `meta` upsert writes (one row, no secondary index): written into the stored counters
 * before the statement runs, so the total read after a wake equals the last total read before it
 * (finding 6: the upsert's own row was counted in memory and not in the row it wrote).
 */
export const META_UPSERT_ROWS = 1;
/** The iterations of one block of `GET /rooms/:id/counters?spin=<blocks>` (the CPU probe). */
export const SPIN_BLOCK_ITERATIONS = 100_000;
/** Incoming WebSocket messages per billed request (the Durable Objects pricing page's 20:1). */
export const MESSAGES_PER_REQUEST_UNIT = 20;

type Member = {
  cid: string;
  ws: WebSocket | null;
  claims: TicketClaims | null;
  /** the roster entry once the tab posted its presence */
  entry: RosterEntry | null;
  tab: string | undefined;
  address: string | null;
  /** the upgrade's `Origin` as the router stamped it, for the join frame's check (3.3) */
  origin: string | null;
  joinedAt: number;
  lastMessageAt: number;
  /** a reauth was sent at this time and no fresh ticket has arrived */
  reauthAt: number | null;
  /** a socket without a ticket must send `join` by this time */
  joinBy: number | null;
  /**
   * The `since` the upgrade of a socket without a ticket named: its join's hello replays the
   * entries above it (3.2 "A join"). Absent once the join verified, and for an upgrade without one.
   */
  joinSince?: number;
  /** the presence budget's fixed window */
  presenceWindow: { second: number; count: number };
  /**
   * rebuilt from its attachment by a woken constructor: the other tabs may hold its roster entry
   * while this object holds none until the `resend` brings its presence back, so its leave is
   * announced either way (the fix round's do run: B's tab closed while the object slept, the
   * woken object held no entry for B, sent no leave, and B's chip stayed in A)
   */
  restored?: true;
  /** the hue slot (0 based) the attachment kept, so a woken object gives the tab back its colour */
  keptHueSlot?: number;
};

/** What a socket's attachment holds through hibernation (3.3; at most 16,384 bytes). */
type Attachment = {
  cid: string;
  claims: TicketClaims | null;
  tab?: string;
  address: string | null;
  origin?: string | null;
  joinedAt: number;
  slideId?: string;
  hueSlot?: number;
  joinBy?: number | null;
  /** the upgrade's `since` until the join verifies, so a wake before the join keeps the replay */
  joinSince?: number;
  /**
   * when the object asked for a fresh ticket (3.3's reauth), so the 10 s grace survives a
   * hibernation wake: before this the deadline lived in memory alone, a revoked viewer's object
   * hibernated inside the grace, and the woken roster held no deadline to close it by (the fix
   * round's revoke drive on wrangler dev: no close within 45 s without a fetch to keep it awake)
   */
  reauthAt?: number | null;
};

type Live = { document: DeckDocument; seq: number };

type CheckpointAnswer =
  | {
      committed: VersionRecordLike[];
      revision: number;
      tier: string;
      /** the last seq the call handled when its 15 s ended it before the rest (HR-RT#4) */
      toSeq?: number;
      /** the comment entries the sidecar's reducer refused (HR-RT#8) */
      refusedComments?: string[];
      /** the op ids of the runs the store refused for their content (HR-RT#9) */
      skipped?: string[];
    }
  | { conflict: true; revision: number };

type VersionRecordLike = {
  n?: number;
  revision: number;
  author: Author;
  note: string;
  snapshot?: string;
  ops?: { fromSeq: number; toSeq: number };
  mutations?: Mutation[];
  origin?: { clientId: string; opIds: string[] };
};

type SeedAnswer = {
  document?: DeckDocument;
  snapshotUrl?: string;
  revision: number;
  covered: number;
  records?: VersionRecordLike[];
};

const ROLE_RANK = { viewer: 0, commenter: 1, editor: 2, owner: 3 } as const;

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function applyEntries(document: DeckDocument, entries: readonly Entry[]): DeckDocument {
  let next = document;
  for (const entry of entries) {
    if (entry.kind !== 'edit' || entry.mutations === undefined) continue;
    next = applyMutations(next, entry.mutations, { now: entry.at }).document;
  }
  return next;
}

function parseClaims(header: string | null): TicketClaims | null {
  if (header === null) return null;
  try {
    return JSON.parse(header) as TicketClaims;
  } catch {
    return null;
  }
}

/** The author an entry carries from the ticket's facts (room.ts `authorOf`'s shape). */
function authorOfClaims(claims: TicketClaims): Author {
  const principalId = claims.pid ?? claims.id;
  if (claims.kind === 'agent') return { kind: 'agent', name: claims.label, principalId };
  return { kind: 'human', name: claims.label, principalId };
}

function parseIntVar(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/**
 * An app call the object made (the seed route, the checkpoint route) that failed. `reach` names
 * the failures of the deployment and not of one deck (no answer, a redirect such as a protected
 * preview's sign in page, 401, 403, and a seed route's 5xx); a 404 (a deck removed), a 409 (a
 * conflict) and a checkpoint that passed its deadline are the deck's. Thrown by `fetchSeed` and
 * `postCheckpoint` so the failure count of 3.8 reads one class.
 */
export class AppCallError extends Error {
  readonly status: number;
  readonly route: 'seed' | 'checkpoint';
  /** the route's own word that the deck is gone (`{ gone: true }` on a 404; HR-RT#7) */
  readonly gone: boolean;
  /** the call had no answer within its deadline (`withDeadline`; RELIABILITY-12, HR-RT#11) */
  readonly deadline: boolean;
  constructor(
    route: 'seed' | 'checkpoint',
    status: number,
    message?: string,
    gone = false,
    deadline = false,
  ) {
    super(message ?? `the ${route} route answered ${status}`);
    this.name = 'AppCallError';
    this.route = route;
    this.status = status;
    this.gone = gone;
    this.deadline = deadline;
  }
  /**
   * Whether the deployment, not the deck, explains the failure (status 0 is no answer): no answer,
   * a redirect, 401 or 403 on either route, and a 5xx on the seed route alone. A checkpoint route
   * that answers 5xx leaves the tabs editing (the entries wait in the object's rows and the alarm
   * retries), and one deck whose commit throws must not hand every tab of the deployment to the
   * blob tier; a seed route that answers 5xx leaves the tab with no socket at all, and the page
   * that asked for it was served, so the route and not the deck is what fails. A checkpoint that
   * passed its deadline is the deck's too (RELIABILITY-12, hardening HR-RT#11): its runs were
   * slow, a large deck or a slow store, and two of them on one object wrote the row as failing
   * and moved every tab of every deck to the blob tier for 120 s. A checkpoint with no answer for
   * any other reason (no connection) still counts.
   */
  get reach(): boolean {
    if (this.deadline && this.route === 'checkpoint') return false;
    return (
      this.status === 0 ||
      (this.status >= 300 && this.status < 400) ||
      this.status === 401 ||
      this.status === 403 ||
      // a seed 503 is the store's "not now" (a busy store, a layout record that did not read, a
      // freeze; HR-K1#4b), which the route answers with retry-after: the deployment answered
      (this.route === 'seed' && this.status >= 500 && this.status !== 503)
    );
  }
}

/** A call `withDeadline` gave up on: no answer within its time. */
class DeadlineError extends Error {
  constructor(ms: number) {
    super(`no answer within ${ms} ms`);
    this.name = 'DeadlineError';
  }
}

/**
 * Runs `run` under an abort deadline of `ms` and clears the deadline the moment it settles, so no
 * timer outlives the call (the object hibernates only with nothing pending; `appCall`). A call
 * the deadline ended throws `DeadlineError`, whatever the aborted fetch threw, so the caller
 * tells a slow answer from a lost connection (HR-RT#11).
 */
async function withDeadline<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const deadline = new DeadlineError(ms);
  const timer = setTimeout(() => controller.abort(deadline), ms);
  try {
    return await run(controller.signal);
  } catch (error) {
    if (controller.signal.aborted) throw deadline;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** The request units of a counters bucket: the fetches and the alarms, and the messages at 20:1 (cost.do.requests). */
function requestUnitsOf(counters: Counters): number {
  return counters.requests + counters.alarms + counters.messages / MESSAGES_PER_REQUEST_UNIT;
}

export class DeckRoom extends DurableObject<Env> {
  private readonly db: Sql;
  private readonly counters: Counters;
  private persisted: Counters = zeroCounters();
  private meta: Meta | null;
  private live: Live | null = null;
  /** the roster and the sockets, by client id */
  private readonly members = new Map<string, Member>();
  private readonly byWs = new Map<WebSocket, string>();
  /** the sockets this instance closed itself, whose leave and last close already ran (`closedWhileAsleep` skips them) */
  private readonly closedHere = new WeakSet<WebSocket>();
  /** fixed window budgets as keys.ts shapes them (`admitOps`) */
  private readonly budgets = new Map<string, { count: number; resetAt: number }>();
  private alarmAt: number | null = null;
  private readonly alarmRead: Promise<void>;
  private checkpointing: Promise<void> | null = null;
  private seeding: Promise<void> | null = null;
  private lastEntryAt = 0;
  private editedSinceOpen = false;
  /** the last socket closed with the tail uncommitted; the checkpoint that covers it lets the deck go (HR-RT#6a) */
  private closePending = false;
  /** checkpoints the alarm or the close tried that failed in a row, for the backoff (HR-RT#6b) */
  private checkpointFailures = 0;
  /** when the checkpoint and seed routes first both said the deck is gone (HR-RT#7) */
  private goneSince: number | null = null;
  private readonly awakeSince = Date.now();
  private colo = '';
  /** the deck this object orders; restored on a wake before any handler runs (finding 1) */
  private deckId: string | null = null;
  /** the deck id is in the object's KV (written once per object, read on a wake without a name) */
  private deckStored = false;
  /**
   * Each principal's stand-in on this deck, for the readers who may not share (hardening HR-SD#1;
   * @turboslide/identity/stand-in), under the key of `TURBOSLIDE_ROOM_SECRET`, the value the app
   * derives its own stand-ins from, so a person reads the same on the socket as in the app's
   * answers; made once per principal and secret
   */
  private readonly standIns = new Map<string, string>();
  private standInSecret: { secret: string; key: Uint8Array } | null = null;
  /** app calls of the deployment class (`AppCallError.reach`) that failed in a row */
  private callbackFailures = 0;
  /** when this object last wrote the `callbacks` row as failing; null once a call succeeded after it */
  private callbackFlaggedAt: number | null = null;
  /** the checkpoint call's deadline (CHECKPOINT_TIMEOUT_MS); a field so a Worker test can shorten it */
  private checkpointDeadlineMs = CHECKPOINT_TIMEOUT_MS;
  /** writes the object's storage refused in a row (`StorageError`; RELIABILITY-22, HR-RT#12) */
  private storageFailures = 0;
  /** when the storage last refused a write; null once a write landed after it */
  private storageFailedAt: number | null = null;
  /**
   * The deck was removed and its storage deleted (`httpPurge`; RELIABILITY-20, HR-RT#13): every
   * later request to this instance answers 404 `gone` until the runtime evicts it
   */
  private purged = false;

  /** When access last changed for everyone (`ACCESS_KEY`); 0 when it never did. */
  private accessAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.counters = zeroCounters();
    this.db = new Sql(ctx.storage.sql, this.counters);
    // the minimum on a wake (3.4 item 7): the two tables, the one meta row, the roster
    this.db.run(META_DDL);
    this.db.run(DOC_DDL);
    const rows = this.db.exec<MetaRow>('SELECT * FROM meta WHERE id = 1');
    const row = rows[0];
    this.meta = row === undefined ? null : metaOfRow(row);
    if (row !== undefined) this.persisted = countersOf(row.counters);
    this.counters.wakes = 1;
    // the deck id survives the wake (finding 1): the id's name, else the object's KV; the
    // sockets' claims below are the last source
    this.deckId = ctx.id.name ?? null;
    this.accessAt = ctx.storage.kv.get<number>(ACCESS_KEY) ?? 0;
    if (this.deckId === null) {
      try {
        const stored = ctx.storage.kv.get<string>(DECK_KEY);
        if (typeof stored === 'string' && stored !== '') {
          this.deckId = stored;
          this.deckStored = true;
        }
      } catch {
        // no KV on this runtime: the claims below
      }
    }
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(HEARTBEAT_REQUEST, HEARTBEAT_RESPONSE),
    );
    for (const ws of ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as Attachment | null;
      if (attachment === null || typeof attachment.cid !== 'string') {
        try {
          ws.close(CLOSE_CODES.ticket, 'no attachment');
        } catch {
          // closed already
        }
        continue;
      }
      const member: Member = {
        cid: attachment.cid,
        ws,
        claims: attachment.claims,
        entry: null,
        tab: attachment.tab,
        address: attachment.address,
        origin: attachment.origin ?? null,
        joinedAt: attachment.joinedAt,
        lastMessageAt: ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? attachment.joinedAt,
        reauthAt: attachment.reauthAt ?? null,
        joinBy: attachment.joinBy ?? null,
        ...(typeof attachment.joinSince === 'number' ? { joinSince: attachment.joinSince } : {}),
        presenceWindow: { second: 0, count: 0 },
        ...(attachment.claims === null ? {} : { restored: true as const }),
        ...(typeof attachment.hueSlot === 'number' ? { keptHueSlot: attachment.hueSlot } : {}),
      };
      // two sockets of one client id: a reconnect whose older socket the runtime still holds
      // (its edge connection dropped without a close this object read, and the retire's close
      // got no answer). The newer one keeps the place and the older one closes as superseded.
      // Before this the map kept whichever came last and the older socket's late close dropped
      // the member both shared, so the tab heard nothing while its socket stayed open
      const held = this.members.get(member.cid);
      if (held !== undefined && held.ws !== null) {
        const keepHeld = held.joinedAt > member.joinedAt;
        const older = keepHeld ? ws : held.ws;
        this.byWs.delete(older);
        this.closedHere.add(older);
        this.closeWs(older, CLOSE_CODES.superseded, 'newer socket');
        if (keepHeld) continue;
      }
      this.members.set(member.cid, member);
      this.byWs.set(ws, member.cid);
      if (this.deckId === null && typeof attachment.claims?.deck === 'string')
        this.deckId = attachment.claims.deck;
    }
    this.alarmRead = ctx.storage.getAlarm().then(
      (at) => {
        this.alarmAt = at;
      },
      () => undefined,
    );
    // a woken object asks every socket for its presence again, so the roster is whole within one
    // frame (3.3); the sockets rebuilt above have a claim and no entry yet
    if (this.members.size > 0) this.broadcastRaw(JSON.stringify({ type: 'resend' }));
  }

  // -------------------------------------------------------------------------------------------
  // The handlers

  override async fetch(request: Request): Promise<Response> {
    this.counters.requests += 1;
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    // /rooms/<id>/<tail>
    const deckId = parts[1] === undefined ? null : decodeURIComponent(parts[1]);
    const tail = parts[2] ?? '';
    if (deckId === null) return json({ error: 'not_found' }, 404);
    this.rememberDeck(deckId);
    this.colo = request.headers.get(COLO_HEADER) ?? this.colo;
    try {
      if (this.purged && tail !== 'purge') {
        if (request.headers.get('upgrade')?.toLowerCase() === 'websocket')
          return this.refuseUpgrade(CLOSE_CODES.forbidden, 'gone');
        return json({ error: 'not_found', gone: true }, 404);
      }
      if (request.headers.get(REALTIME_HEADER) === 'off') {
        await this.handOff();
        if (request.headers.get('upgrade')?.toLowerCase() === 'websocket')
          return this.refuseUpgrade(CLOSE_CODES.tier, 'realtime off');
        return json({ error: 'tier', tier: 'off' }, 503, { 'retry-after': '30' });
      }
      if (request.headers.get('upgrade')?.toLowerCase() === 'websocket')
        return this.upgrade(request, url);
      switch (tail) {
        case 'ops':
          return this.httpOps(request);
        case 'presence':
          return this.httpPresence(request, url);
        case 'write':
          return this.httpWrite(request);
        case 'comment':
          return this.httpComment(request);
        case 'flush':
          return this.httpFlush();
        case 'external':
          return this.httpExternal(request);
        case 'publish':
          return this.httpPublish(request);
        case 'roster':
          return json({ clients: this.rosterEntries() });
        case 'document':
          return this.httpDocument();
        case 'counters':
          return this.httpCounters(url);
        case 'open-state':
          return json(this.openState(Date.now()));
        case 'dead-letters':
          return json({ rows: this.deadLetters() });
        case 'held':
          return this.httpHeld(request);
        case 'purge':
          return this.httpPurge();
        case 'sweep':
          return this.httpSweep();
        case 'access-changed':
          return this.httpAccessChanged(request);
        default:
          return json({ error: 'not_found' }, 404);
      }
    } catch (error) {
      this.log('error', 'request failed', {
        tail,
        error: error instanceof Error ? error.message : String(error),
      });
      await this.noteStorage(error);
      return json(
        { error: 'object', message: error instanceof Error ? error.message : String(error) },
        500,
      );
    }
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    this.counters.messages += 1;
    const now = Date.now();
    const member = this.memberOf(ws);
    if (member === undefined) {
      this.closeWs(ws, CLOSE_CODES.ticket, 'unknown socket');
      return;
    }
    member.lastMessageAt = now;
    if (typeof message !== 'string') return;
    this.sweep(now);
    const frame = parseUpFrame(message);
    if (frame === null) return;
    try {
      switch (frame.t) {
        case 'join':
          await this.handleJoin(member, frame.ticket, now);
          return;
        case 'ticket':
          await this.handleTicket(member, frame.ticket, now);
          return;
        default:
          break;
      }
      if (member.claims === null) {
        this.closeMember(member, CLOSE_CODES.ticket, 'no ticket');
        return;
      }
      switch (frame.t) {
        case 'ops': {
          this.counters.opsFrames += 1;
          const { t: _t, req, ...post } = frame;
          const answer = await this.admit(member.claims, post, message.length, now);
          this.send(member, ackOf(req, answer));
          return;
        }
        case 'presence': {
          this.counters.presenceFrames += 1;
          const { t: _t, ...state } = frame;
          const refused = this.presence(member, state, now);
          if (refused !== null) this.send(member, presenceRefusal(refused));
          return;
        }
        case 'leave':
          this.leave(member, true);
          return;
      }
    } catch (error) {
      this.log('error', 'message failed', {
        t: frame.t,
        error: error instanceof Error ? error.message : String(error),
      });
      await this.noteStorage(error);
      if (frame.t === 'ops') {
        this.send(
          member,
          ackOf(frame.req, {
            ok: false,
            status: 500,
            code: 'object',
            message: 'The room could not admit the change; retry',
          }),
        );
      }
    }
  }

  override async webSocketClose(
    ws: WebSocket,
    code: number,
    _reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    // the server's half of the close handshake (the hibernation example calls `ws.close()` here):
    // without it the browser's close event waits on the runtime
    this.closeWs(ws, code === 1005 || code === 1006 ? 1000 : code, 'closed');
    const member = this.memberOf(ws);
    this.byWs.delete(ws);
    if (member === undefined) {
      await this.closedWhileAsleep(ws);
      return;
    }
    await this.dropMember(member, 'close');
  }

  override async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    const member = this.memberOf(ws);
    this.byWs.delete(ws);
    if (member === undefined) {
      await this.closedWhileAsleep(ws);
      return;
    }
    await this.dropMember(member, 'error');
  }

  /**
   * A socket closed while the object slept: the close wakes it, and the closing socket is not
   * among `getWebSockets()`, so the constructor built no member for it (read on the plugin's
   * eviction: B's close woke the object, the roster held A alone, and no leave reached A). Its
   * attachment still names it: the others hear its leave, unless a newer socket of the same
   * client holds its place, and the last close's work runs when nobody is left.
   */
  private async closedWhileAsleep(ws: WebSocket): Promise<void> {
    // the close handshake of a socket this instance closed itself: its leave and last close ran
    if (this.closedHere.has(ws)) return;
    let attachment: Attachment | null = null;
    try {
      attachment = ws.deserializeAttachment() as Attachment | null;
    } catch {
      attachment = null;
    }
    if (attachment === null || typeof attachment.cid !== 'string' || attachment.claims === null)
      return;
    const current = this.members.get(attachment.cid);
    if (current !== undefined) return;
    this.broadcast({ type: 'leave', clientId: attachment.cid });
    if (this.members.size === 0) await this.lastClosed();
  }

  override async alarm(): Promise<void> {
    if (this.purged) return;
    this.counters.alarms += 1;
    this.alarmAt = null;
    const now = Date.now();
    this.sweep(now);
    await this.alarmRead;
    const meta = this.meta;
    if (meta !== null && meta.head > meta.covered) {
      const idle = this.idleMs();
      const max = this.maxMs();
      const first = meta.firstUncommittedAt ?? this.lastEntryAt;
      const dueByIdle = this.lastEntryAt + idle;
      const dueByMax = first + max;
      if (now + 50 < dueByIdle && now + 50 < dueByMax) {
        await this.armAlarm(Math.min(dueByIdle, dueByMax));
      } else {
        try {
          await this.checkpoint(false);
          this.checkpointFailures = 0;
        } catch (error) {
          // the alarm never throws for a failed checkpoint (RELIABILITY-8, hardening HR-RT#6b): the
          // runtime retries a thrown alarm six times from 2 s and then never again, which left the
          // tail with no committer; the object re-arms on its own backoff, capped at ten minutes
          await this.retryCheckpointLater('the alarm checkpoint failed', error);
        }
      }
    }
    await this.armSweeps(now);
  }

  /** Logs a failed checkpoint at error with the deck and arms the alarm at the backoff (HR-RT#6b). */
  private async retryCheckpointLater(message: string, error: unknown): Promise<void> {
    await this.noteStorage(error);
    this.checkpointFailures += 1;
    const wait = checkpointBackoffMs(this.checkpointFailures);
    this.log('error', message, {
      error: error instanceof Error ? error.message : String(error),
      failures: this.checkpointFailures,
      retryInMs: wait,
      head: this.meta?.head ?? 0,
      covered: this.meta?.covered ?? 0,
    });
    await this.armAlarm(Date.now() + wait);
  }

  /**
   * The deck of a request (the router names it in the path): kept in memory and, once per object,
   * in the object's KV, so a wake whose id carries no name still knows it (finding 1). The router
   * reaches this object by `idFromName(deckId)` alone, so the path and the id's name agree.
   */
  private rememberDeck(deckId: string): void {
    this.deckId = deckId;
    if (this.deckStored) return;
    try {
      if (this.ctx.storage.kv.get<string>(DECK_KEY) !== deckId)
        this.ctx.storage.kv.put(DECK_KEY, deckId);
      this.deckStored = true;
    } catch (error) {
      this.log('warn', 'the deck id was not kept', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** The deck id an app call names; an object that cannot name its deck refuses the call instead of posting to `/api/decks//...` (finding 1). */
  private requireDeckId(): string {
    if (this.deckId === null || this.deckId === '')
      throw new Error('the object does not know its deck');
    return this.deckId;
  }

  // -------------------------------------------------------------------------------------------
  // The upgrade (3.2 "A join", 3.3)

  private async upgrade(request: Request, url: URL): Promise<Response> {
    const claims = parseClaims(request.headers.get(CLAIMS_HEADER));
    const joining = request.headers.get(JOIN_HEADER) === '1';
    if (claims === null && !joining) return this.refuseUpgrade(CLOSE_CODES.ticket, 'no claims');
    if (claims !== null && this.outdated(claims))
      return this.refuseUpgrade(CLOSE_CODES.ticket, 'access changed');
    const now = Date.now();
    const address = request.headers.get(ADDRESS_HEADER);
    const origin = request.headers.get(ORIGIN_HEADER);
    const tab = tabOf(url.searchParams.get('tab'));
    const since = Number(url.searchParams.get('since') ?? NaN);
    const retire = (url.searchParams.get('retire') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => /^[0-9a-f]{32}$/.test(id))
      .slice(0, 8);
    // the hello needs head, revision and covered: an object with no meta row reads the seed
    // route before its first hello (3.4 item 7); one with a meta row answers from it. A socket
    // that carried no ticket (the join frame's carrier, 3.3) reads nothing before its join is
    // verified (handleJoin), so a stranger's upgrade makes no app call and no row (finding 12)
    if (claims !== null && this.meta === null) {
      try {
        await this.seed();
      } catch (error) {
        this.log('error', 'seed before hello failed', {
          error: error instanceof Error ? error.message : String(error),
        });
        return this.refuseUpgrade(CLOSE_CODES.error, 'seed failed');
      }
    }
    const meta = this.meta;
    if (claims !== null && meta === null) return this.refuseUpgrade(CLOSE_CODES.error, 'no meta');
    const cid = claims?.cid ?? `join:${crypto.randomUUID().replace(/-/g, '')}`;
    // the tab's earlier sockets go first (4409), then the ids it names, then an older socket of
    // the same client id (3.3)
    if (tab !== undefined) {
      for (const member of [...this.members.values()]) {
        if (member.tab === tab && member.cid !== cid)
          this.closeMember(member, CLOSE_CODES.superseded, 'tab reopened');
      }
    }
    if (claims !== null) {
      for (const id of retire) {
        const member = this.members.get(id);
        if (member !== undefined && member.claims?.id === claims.id)
          this.closeMember(member, CLOSE_CODES.superseded, 'retired');
      }
    }
    const older = this.members.get(cid);
    if (older !== undefined) this.closeMember(older, CLOSE_CODES.superseded, 'newer socket');
    // the caps of CAPS.streams per identity and per address, over the open sockets (3.3)
    if (claims !== null) {
      let same = 0;
      for (const member of this.members.values())
        if (member.ws !== null && member.claims?.id === claims.id) same += 1;
      if (same >= CAPS.streams[claims.kind])
        return this.refuseUpgrade(CLOSE_CODES.capped, `retry-after: ${CAP_RETRY_AFTER_S}`);
    }
    if (address !== null) {
      let same = 0;
      for (const member of this.members.values())
        if (member.ws !== null && member.address === address) same += 1;
      if (same >= ADDRESS_CAP)
        return this.refuseUpgrade(CLOSE_CODES.capped, `retry-after: ${CAP_RETRY_AFTER_S}`);
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const tags = [`cid:${cid}`];
    if (tab !== undefined) tags.push(`tab:${tab}`);
    this.ctx.acceptWebSocket(server, tags);
    const member: Member = {
      cid,
      ws: server,
      claims,
      entry: null,
      tab,
      address,
      origin,
      joinedAt: now,
      lastMessageAt: now,
      reauthAt: null,
      joinBy: claims === null ? now + JOIN_WINDOW_MS : null,
      ...(claims === null && Number.isFinite(since) ? { joinSince: since } : {}),
      presenceWindow: { second: 0, count: 0 },
    };
    this.members.set(cid, member);
    this.byWs.set(server, cid);
    this.writeAttachment(member);
    if (claims !== null && meta !== null) {
      // the `rt_open` row at the first verified socket (a join socket is not one until its
      // ticket verifies, handleJoin)
      if (this.verifiedSockets() === 1) this.ctx.waitUntil(this.noteOpenRow(now));
      // one handler, no await between the cursor and the frames (3.4 item 5): hello, the
      // replay, the room frame; the joiner's own presence frame follows its first post
      this.sayHello(member, claims, Number.isFinite(since) ? since : meta.head);
    } else {
      await this.armSweeps(now);
    }
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: { 'sec-websocket-protocol': 'turboslide.v1' },
    });
  }

  /** The refusal of an upgrade with a close code the browser reads (3.6.3): accept, close, 101. */
  private refuseUpgrade(code: number, reason: string): Response {
    this.counters.upgradesRefused += 1;
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    server.close(code, reason);
    return new Response(null, { status: 101, webSocket: client });
  }

  private sayHello(member: Member, claims: TicketClaims, since: number): void {
    const meta = this.meta;
    if (meta === null) return;
    const roster = this.rosterEntries();
    const reader = viewerFactsOfClaims(claims) as ViewerFacts;
    const deps = this.readerDeps();
    const hello: RoomEvent = {
      type: 'hello',
      seq: meta.head,
      revision: meta.revision,
      clientId: member.cid,
      role: overEditingCeiling(roster, claims.role) ? 'viewer' : claims.role,
      clients: roster.map((entry) => rosterEntryForReader(entry, reader, deps)),
      editing: editingCount(roster),
      tier: 'do',
      covered: Math.max(0, Math.min(meta.head, meta.covered)),
    };
    this.send(member, hello);
    const room: RoomFrame = {
      t: 'room',
      colo: this.colo.slice(0, 16),
      object: this.ctx.id.toString().slice(0, 8),
      idleMs: this.idleMs(),
      maxMs: this.maxMs(),
    };
    this.send(member, room);
    this.send(member, this.replayFor(since, reader, deps));
  }

  /**
   * The replay a socket open sends first (3.4 item 5; room.ts `replayFor`): `(since, head]` paged,
   * or `resync`. Never below the reader's floor (hardening HR-SD#1e; room-core `replayFloorFor`):
   * a reader without `history` replays from the position its ticket's `fl` signs, the position of
   * the document the app handed it, and from the head when the ticket carries none (an app that
   * predates the claim), so a `since` below it is answered `resync` and never the entries under
   * the reader's document. The resync frame carries the revision alone, as every resync does.
   */
  private replayFor(since: number, reader: ViewerFacts, deps: ReaderDeps): RoomEvent {
    const meta = this.meta;
    if (meta === null) return { type: 'resync', revision: 0 };
    const plan = replayPlan(since, meta.head, replayFloorFor(reader, meta.head));
    if (plan.kind === 'resync') return { type: 'resync', revision: meta.revision };
    const entries: Entry[] = [];
    let bytes = 0;
    let from = plan.from;
    while (from < meta.head && entries.length < REPLAY_MAX_ENTRIES && bytes < REPLAY_MAX_BYTES) {
      const page = this.entriesAbove(from, Math.min(256, REPLAY_MAX_ENTRIES - entries.length));
      if (page.length === 0) break;
      const first = page[0];
      // a since the log does not hold (the partition dropped behind it, a position from another
      // tier): the tab reloads at the head once, never a replay with a gap
      if (first !== undefined && first.seq !== from + 1)
        return { type: 'resync', revision: meta.revision };
      for (const entry of page) {
        bytes += JSON.stringify(entry).length;
        entries.push(entry);
        from = entry.seq;
      }
    }
    return (
      filterEventForReader({ type: 'ops', entries }, reader, deps) ?? { type: 'ops', entries: [] }
    );
  }

  private async handleJoin(member: Member, ticket: string, now: number): Promise<void> {
    if (member.claims !== null) return;
    const deckId = this.deckId;
    if (deckId === null) {
      this.closeMember(member, CLOSE_CODES.error, 'join refused: the room does not know its deck');
      return;
    }
    // the join frame carries no Origin of its own: the router's stamp on the upgrade is the
    // request's and the claim must match it (3.3); a stamp of `null` is an upgrade with no
    // Origin header, which the cross site rule refuses
    if (member.origin === null) {
      this.closeMember(member, CLOSE_CODES.forbidden, 'join refused: no origin');
      return;
    }
    const verdict = await verifyTicketRotating(ticket, this.ticketSecrets(), {
      deck: deckId,
      origin: member.origin,
      now,
      protocol: this.protocol(),
    });
    if (!verdict.ok) {
      this.closeMember(member, CLOSE_CODES.ticket, `join refused: ${verdict.reason}`);
      return;
    }
    if (this.outdated(verdict.claims)) {
      this.closeMember(member, CLOSE_CODES.ticket, 'access changed');
      return;
    }
    const older = this.members.get(verdict.claims.cid);
    if (older !== undefined && older !== member)
      this.closeMember(older, CLOSE_CODES.superseded, 'newer socket');
    this.members.delete(member.cid);
    member.cid = verdict.claims.cid;
    member.claims = verdict.claims;
    member.joinBy = null;
    // the replay starts after the position the upgrade named, as for a ticket in the subprotocol
    // (3.2); before this the join's hello replayed from the head, so a tab that reopened behind
    // the head never received the entries under it
    const since = member.joinSince;
    delete member.joinSince;
    this.members.set(member.cid, member);
    if (member.ws !== null) this.byWs.set(member.ws, member.cid);
    this.writeAttachment(member);
    // the seed waits for a verified join (finding 12): only now may a meta-less object call the app
    if (this.meta === null) {
      try {
        await this.seed();
      } catch (error) {
        this.log('error', 'seed after join failed', {
          error: error instanceof Error ? error.message : String(error),
        });
        this.closeMember(member, CLOSE_CODES.error, 'seed failed');
        return;
      }
    }
    if (this.verifiedSockets() === 1) this.ctx.waitUntil(this.noteOpenRow(now));
    this.sayHello(member, verdict.claims, since ?? this.meta?.head ?? 0);
  }

  /** Whether a ticket was signed before access to the deck last changed for everyone. */
  private outdated(claims: TicketClaims): boolean {
    return claims.iat < this.accessAt;
  }

  /** The open sockets whose ticket verified (a join socket counts once its join did). */
  private verifiedSockets(): number {
    let n = 0;
    for (const member of this.members.values())
      if (member.ws !== null && member.claims !== null) n += 1;
    return n;
  }

  private async handleTicket(member: Member, ticket: string, now: number): Promise<void> {
    const deckId = this.deckId;
    if (deckId === null) {
      // never verified against an empty deck (finding 1): the tab reopens, and the upgrade's
      // fetch names the deck
      this.closeMember(member, CLOSE_CODES.error, 'the room does not know its deck');
      return;
    }
    const verdict = await verifyTicketRotating(ticket, this.ticketSecrets(), {
      deck: deckId,
      origin: member.claims?.org ?? null,
      now,
      protocol: this.protocol(),
    });
    if (!verdict.ok) {
      this.closeMember(member, CLOSE_CODES.ticket, `ticket refused: ${verdict.reason}`);
      return;
    }
    if (this.outdated(verdict.claims)) {
      this.closeMember(member, CLOSE_CODES.ticket, 'access changed');
      return;
    }
    if (member.claims !== null && verdict.claims.cid !== member.claims.cid) {
      this.closeMember(member, CLOSE_CODES.ticket, 'ticket names another client');
      return;
    }
    // a role that fell below what the socket received closes it; the tab reopens with the new
    // role's hello (3.3)
    if (member.claims !== null && ROLE_RANK[verdict.claims.role] < ROLE_RANK[member.claims.role]) {
      this.closeMember(member, CLOSE_CODES.forbidden, 'role changed');
      return;
    }
    member.claims = verdict.claims;
    member.reauthAt = null;
    if (member.entry !== null)
      member.entry = {
        ...member.entry,
        role: verdict.claims.role,
        label: verdict.claims.label,
        trust: verdict.claims.trust,
      };
    this.writeAttachment(member);
  }

  // -------------------------------------------------------------------------------------------
  // The admission (3.3, 3.4)

  private async admit(
    claims: TicketClaims,
    post: OpsPost,
    bytes: number,
    now: number,
  ): Promise<Parameters<typeof ackOf>[1]> {
    if (bytes > OPS_POST_MAX_BYTES)
      return {
        ok: false,
        status: 400,
        code: 'too-large',
        message: `An ops post is at most ${OPS_POST_MAX_BYTES} bytes`,
      };
    if (post.clientId !== claims.cid)
      return {
        ok: false,
        status: 403,
        code: 'client_unbound',
        message: 'The client id is not this ticket’s',
      };
    const hasEdits = post.entries.some((entry) => entry.kind === 'edit');
    const hasComments = post.entries.some((entry) => entry.kind === 'comment');
    const canEdit = claims.role === 'owner' || claims.role === 'editor';
    const canComment = canEdit || claims.role === 'commenter';
    if ((hasEdits && !canEdit) || (hasComments && !canComment))
      return { ok: false, status: 403, code: 'forbidden', message: 'This role may not write here' };
    const over = this.budget(claims, post, bytes, now);
    if (over !== null)
      return {
        ok: false,
        status: 429,
        code: 'rate_limited',
        message: 'Too many operations; slow down',
        retryAfterMs: over,
      };
    await this.ensureLive();
    const meta = this.meta;
    const live = this.live;
    if (meta === null || live === null)
      return {
        ok: false,
        status: 503,
        code: 'store_busy',
        message: 'The room has no document yet; retry',
        retryAfterMs: 1000,
      };
    const head = meta.head;
    const windowCheck = checkBaseWindow(post.base.seq, head);
    if (!windowCheck.ok)
      return {
        ok: false,
        status: 409,
        code: 'resync',
        message: `base.seq ${post.base.seq} is more than the window behind the head ${head}`,
        head,
      };
    const landed =
      post.base.seq < head ? this.entriesAbove(post.base.seq, head - post.base.seq) : [];
    // what landed, moved past each entry of this POST before the next is placed (landedPast)
    let landedMutations = landedOf(landed, post);
    const canReadSlide = (slideId: string): boolean => {
      const slide = live.document.slides[slideId];
      if (slide === undefined) return true;
      return canEdit || slide.skip !== true;
    };
    const stamp = new Date(now).toISOString();
    const replayed: Entry[] = [];
    const rejected: Rejected[] = [];
    const candidates: NewEntry[] = [];
    let running = live.document;
    const author = authorOfClaims(claims);
    // how a typed entry is placed and judged (HR-RT#5a); a disagreement of `shadow` is counted
    // once the entries are in
    const disagreements: AdmissionDisagreement[] = [];
    const admission: LandOptions = {
      mode: admissionModeOf(this.env.TURBOSLIDE_ADMISSION),
      onDisagree: (row) => disagreements.push(row),
    };
    for (const entry of post.entries) {
      // a retried POST carries the op ids of the first one: an id already in the log is answered
      // with its entry and never appended twice (3.4 item 4, the unique index)
      const already = this.findEntry(post.clientId, entry.opId);
      if (already !== undefined) {
        replayed.push(already);
        // its rows leave what landed, and the rows before it move past it (F1, HR-RT#2)
        landedMutations = landedPastAnswered(
          landedMutations,
          { seq: already.seq, base: post.base.seq },
          entry.mutations ?? [],
          entryRun(entry),
          running,
        );
        continue;
      }
      if (entry.kind === 'comment') {
        if (entry.comment === undefined) continue;
        candidates.push({
          rev: meta.revision,
          kind: 'comment',
          author,
          clientId: post.clientId,
          opId: entry.opId,
          comment: entry.comment,
          at: stamp,
        });
        continue;
      }
      // the run rule (channel.ts runTieSide): an entry that continues its author's own text keeps
      // the left of a landed insert at its offset, as the client that sent it moved it; the
      // running document lets a cover's conversion follow the slide as it stands (conversion.ts
      // in @turboslide/realtime; the realtime round's fix round 3)
      const transformed = transformEntry(
        entry.mutations ?? [],
        landedMutations,
        entryRun(entry),
        running,
      );
      landedMutations = landedPast(
        landedMutations,
        entry.mutations ?? [],
        entryRun(entry),
        running,
      );
      if (transformed === null) {
        rejected.push({ opId: entry.opId, reason: 'stale' });
        continue;
      }
      const placed = landCandidate(
        running,
        { opId: entry.opId, kind: 'edit', mutations: transformed },
        canReadSlide,
        admission,
      );
      if (!placed.ok) {
        rejected.push(placed.rejected);
        landedMutations.push(...landedOwn(undoOfSplices(transformed)));
        continue;
      }
      running = placed.document;
      candidates.push({
        rev: meta.revision,
        kind: 'edit',
        author,
        clientId: post.clientId,
        opId: entry.opId,
        mutations: placed.mutations,
        at: stamp,
        ...(entry.note === undefined ? {} : { note: entry.note }),
      });
    }
    if (disagreements.length > 0) await this.noteDisagreements(disagreements);
    if (candidates.length === 0) {
      return {
        ok: true,
        entries: replayed,
        rejected: rejected as AckRejected[],
        head,
        revision: meta.revision,
      };
    }
    // one INSERT per entry in one synchronous block, the head moved with them (3.4 item 2)
    const admitted = this.insertEntries(candidates, now);
    this.live = { document: running, seq: meta.head };
    this.editedSinceOpen = true;
    for (const entry of admitted) this.broadcast({ type: 'op', entry });
    await this.afterAppend(now);
    const entries = [...replayed, ...admitted].sort((a, b) => a.seq - b.seq);
    const landedBetween = betweenEntries(
      landed,
      post.base.seq,
      entries[0]?.seq ?? Number.POSITIVE_INFINITY,
    );
    // the other writers' entries as this writer reads them (HR-SD#1): a writer who may not share
    // reads their authors as stand-ins, as on the socket's fan out. Only a post that carries an
    // edit, from a writer who holds `history`, is answered them (hardening HR-SD#1e), as the
    // app's ops route answers: a commenter's comment post named a base up to the window below
    // the head and read the entries above it whole, the notes and the entries under the
    // document it was handed among them
    const people = readerStandIns(viewerFactsOfClaims(claims) as ViewerFacts, this.readerDeps());
    const between = hasEdits
      ? landedBetween?.map((entry) => entryForReader(entry, people))
      : undefined;
    return {
      ok: true,
      entries,
      rejected: rejected as AckRejected[],
      head: meta.head,
      revision: meta.revision,
      ...(between === undefined ? {} : { between }),
    };
  }

  /**
   * The disagreements `shadow` read in one POST (HR-RT#5a): a line at error each, with the deck,
   * the op kinds and the field, and one D1 count the preview's `/health` answers, which HR-RT#5b
   * reads as zero for seven days before production takes `incremental`.
   */
  private async noteDisagreements(rows: readonly AdmissionDisagreement[]): Promise<void> {
    for (const row of rows)
      this.log('error', 'admission.disagree', {
        opId: row.opId,
        ops: row.ops.join(','),
        field: row.field,
      });
    try {
      await noteAdmissionDisagreements(this.env.ACCOUNTS, rows.length);
    } catch (error) {
      this.log('warn', 'the admission count was not written', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** The budgets of `admitOps` as in memory fixed windows; the wait in ms when one is over, else null. */
  private budget(claims: TicketClaims, post: OpsPost, bytes: number, now: number): number | null {
    const second = Math.floor(now / 1000);
    const minute = Math.floor(now / 60_000);
    const checks: [string, number, number, number][] = [
      [`c:${post.clientId}:ops:${second}`, post.entries.length, CAPS.opsPerSecondPerClient, 1000],
      [`q:${claims.id}:ops:${minute}`, post.entries.length, CAPS.opsPerMinute[claims.kind], 60_000],
      [`q:${claims.id}:bytes:${minute}`, bytes, CAPS.bytesPerMinute[claims.kind], 60_000],
      [`d:bytes:${minute}`, bytes, CAPS.deckBytesPerMinute, 60_000],
    ];
    for (const [key, cost, limit, windowMs] of checks) {
      let row = this.budgets.get(key);
      if (row === undefined || row.resetAt <= now) {
        row = { count: 0, resetAt: now + windowMs };
        this.budgets.set(key, row);
      }
      row.count += cost;
      if (row.count > limit) return Math.max(1, row.resetAt - now);
    }
    if (this.budgets.size > 512)
      for (const [key, row] of this.budgets) if (row.resetAt <= now) this.budgets.delete(key);
    return null;
  }

  /** Inserts candidates at head + 1.. in one synchronous transaction and moves the meta row; answers the entries with their seqs. */
  private insertEntries(candidates: readonly NewEntry[], now: number): Entry[] {
    const meta = this.meta;
    if (meta === null) throw new Error('no meta');
    const month = monthOf(now);
    const table = entriesTable(month);
    const admitted: Entry[] = [];
    // a refused write rolls the transaction back, and the meta row in memory goes back with it:
    // a head left ahead of the stored one would number the next entry past a seq no row holds
    const before = { head: meta.head, months: meta.months, first: meta.firstUncommittedAt };
    try {
      this.ctx.storage.transactionSync(() => {
        if (!meta.months.includes(month)) {
          for (const ddl of entriesDdl(table)) this.db.run(ddl);
          meta.months = [...meta.months, month].sort();
        }
        for (const candidate of candidates) {
          meta.head += 1;
          const entry: Entry = { ...candidate, seq: meta.head };
          this.db.run(
            `INSERT INTO ${table} (${ENTRY_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            ...rowOfEntry(entry),
          );
          admitted.push(entry);
        }
        if (meta.firstUncommittedAt === null) meta.firstUncommittedAt = now;
        this.writeMeta();
      });
    } catch (error) {
      meta.head = before.head;
      meta.months = before.months;
      meta.firstUncommittedAt = before.first;
      throw error;
    }
    this.storageFailures = 0;
    this.storageFailedAt = null;
    this.lastEntryAt = now;
    return admitted;
  }

  /** After an append: the alarm at `now + idle`, never later than `first + max` (3.4 item 8). */
  private async afterAppend(now: number): Promise<void> {
    const meta = this.meta;
    if (meta === null) return;
    const first = meta.firstUncommittedAt ?? now;
    await this.armAlarm(Math.min(now + this.idleMs(), first + this.maxMs()));
  }

  // -------------------------------------------------------------------------------------------
  // Presence (3.2, 3.3)

  private presence(
    member: Member,
    state: PresencePost,
    now: number,
  ): 'budget' | 'invalid' | 'clock' | null {
    const claims = member.claims;
    if (claims === null) return 'invalid';
    if (state.clientId !== claims.cid) return 'invalid';
    const second = Math.floor(now / 1000);
    if (member.presenceWindow.second !== second) member.presenceWindow = { second, count: 0 };
    member.presenceWindow.count += 1;
    if (member.presenceWindow.count > PRESENCE_PER_SECOND) return 'budget';
    if (member.entry !== null && member.entry.clock > state.clock) return 'clock';
    const roster = this.rosterEntries();
    const entry = this.rosterEntryOf(claims, state, roster, member.entry, member.keptHueSlot);
    const slideChanged = member.entry?.slideId !== entry.slideId || member.entry === null;
    member.entry = entry;
    // the attachment is rewritten on a slide change alone, not per frame (3.3)
    if (slideChanged) this.writeAttachment(member);
    this.broadcast({
      type: 'presence',
      clientId: entry.clientId,
      clock: entry.clock,
      state: entry,
    });
    return null;
  }

  /** The roster entry of a tab from its ticket and its state (room.ts `rosterEntryFor` over the claims). */
  private rosterEntryOf(
    claims: TicketClaims,
    state: PresencePost,
    existing: readonly RosterEntry[],
    previous: RosterEntry | null,
    kept?: number,
  ): RosterEntry {
    const principalId = claims.pid ?? claims.id;
    const slot =
      previous !== null
        ? ((previous.hueSlot + 1) as 1 | 2 | 3 | 4 | 5 | 6)
        : kept !== undefined && kept >= 0 && kept <= 5
          ? ((kept + 1) as 1 | 2 | 3 | 4 | 5 | 6)
          : grantHueSlot(principalId, existing);
    const canEdit = claims.role === 'owner' || claims.role === 'editor';
    const joinOrder = existing.findIndex((row) => row.clientId === state.clientId);
    const amongFirst =
      joinOrder < 0 ? existing.length < LIVE_POINTERS_MAX : joinOrder < LIVE_POINTERS_MAX;
    const { pointer, drag, ...rest } = state;
    const mark = { ...claims.mark, hue: { slot, hex: hueFor(slot) } };
    return {
      ...rest,
      ...(pointer !== undefined && canEdit && amongFirst && state.pointerOn ? { pointer } : {}),
      ...(drag !== undefined && canEdit && amongFirst ? { drag } : {}),
      principalId,
      label: claims.label,
      trust: claims.trust,
      mark,
      hueSlot: slot - 1,
      kind: claims.kind === 'agent' ? 'agent' : 'human',
      role: claims.role,
    } as RosterEntry;
  }

  private rosterEntries(): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (const member of this.members.values()) if (member.entry !== null) out.push(member.entry);
    return out;
  }

  /** The stand-in of a principal on this deck under the room secret's key (HR-SD#1). */
  private deckStandIn(deckId: string, principalId: string): string {
    const secret = this.env.TURBOSLIDE_ROOM_SECRET;
    if (this.standInSecret === null || this.standInSecret.secret !== secret) {
      this.standInSecret = { secret, key: standInKey(secret) };
      this.standIns.clear();
    }
    const memo = `${deckId}\n${principalId}`;
    let value = this.standIns.get(memo);
    if (value === undefined) {
      value = standInOf(this.standInSecret.key, deckId, principalId);
      this.standIns.set(memo, value);
    }
    return value;
  }

  /**
   * The reader projection's host facts in the object: each member's own ticket `email` claim
   * (3.3), and the deck's stand-ins for the readers who may not share (HR-SD#1).
   */
  private readerDeps(): ReaderDeps {
    return {
      standIn: (deckId, principalId) => this.deckStandIn(deckId, principalId),
      rememberedEmail: (principalId) => {
        for (const member of this.members.values()) {
          const claims = member.claims;
          if (
            claims !== null &&
            (claims.pid ?? claims.id) === principalId &&
            claims.trust === 'verified'
          )
            return claims.email;
        }
        return undefined;
      },
    };
  }

  private leave(member: Member, announce: boolean): void {
    const had = member.entry !== null || member.restored === true;
    member.entry = null;
    delete member.restored;
    if (had && announce) this.broadcast({ type: 'leave', clientId: member.cid });
  }

  // -------------------------------------------------------------------------------------------
  // The fan out (3.4 item 6)

  private broadcast(event: RoomEvent): void {
    const deps = this.readerDeps();
    for (const member of this.members.values()) {
      if (member.ws === null || member.claims === null) continue;
      const filtered = filterEventForReader(
        event,
        viewerFactsOfClaims(member.claims) as ViewerFacts,
        deps,
      );
      if (filtered === null) continue;
      this.sendRaw(member.ws, JSON.stringify(filtered));
    }
  }

  private broadcastRaw(text: string): void {
    for (const member of this.members.values())
      if (member.ws !== null) this.sendRaw(member.ws, text);
  }

  private send(
    member: Member,
    frame: RoomEvent | AckFrame | RoomFrame | { t: string; [k: string]: unknown },
  ): void {
    if (member.ws === null) return;
    this.sendRaw(member.ws, JSON.stringify(frame));
  }

  private sendRaw(ws: WebSocket, text: string): void {
    try {
      ws.send(text);
    } catch {
      // a socket the runtime closed under us; its close event follows
    }
  }

  // -------------------------------------------------------------------------------------------
  // Members and sockets

  /** The member whose socket this is; a socket a newer one of the same client replaced has none. */
  private memberOf(ws: WebSocket): Member | undefined {
    const cid = this.byWs.get(ws);
    const member = cid === undefined ? undefined : this.members.get(cid);
    return member?.ws === ws ? member : undefined;
  }

  private writeAttachment(member: Member): void {
    if (member.ws === null) return;
    const attachment: Attachment = {
      cid: member.cid,
      claims: member.claims,
      ...(member.tab === undefined ? {} : { tab: member.tab }),
      address: member.address,
      origin: member.origin,
      joinedAt: member.joinedAt,
      ...(member.entry?.slideId === undefined ? {} : { slideId: member.entry.slideId }),
      ...(member.entry === null ? {} : { hueSlot: member.entry.hueSlot }),
      joinBy: member.joinBy,
      ...(member.joinSince === undefined ? {} : { joinSince: member.joinSince }),
      ...(member.reauthAt === null ? {} : { reauthAt: member.reauthAt }),
    };
    try {
      member.ws.serializeAttachment(attachment);
    } catch (error) {
      this.log('error', 'attachment not written', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private closeWs(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason.slice(0, 120));
    } catch {
      // closed already
    }
  }

  /** Closes a member's socket with a code; the roster row leaves at once and the close event finds nothing. */
  private closeMember(member: Member, code: number, reason: string): void {
    const ws = member.ws;
    member.ws = null;
    if (ws !== null) {
      this.byWs.delete(ws);
      this.closedHere.add(ws);
      this.closeWs(ws, code, reason);
    }
    this.members.delete(member.cid);
    this.leave(member, true);
    if (this.members.size === 0) this.ctx.waitUntil(this.lastClosed());
  }

  private async dropMember(member: Member, _why: string): Promise<void> {
    member.ws = null;
    this.members.delete(member.cid);
    this.leave(member, true);
    if (this.members.size === 0) await this.lastClosed();
  }

  /** The last socket closed (3.5, 3.6.2): the tail commits, `{ closed: true }` reaches the route, the doc rows go, the `rt_open` row goes. */
  private async lastClosed(): Promise<void> {
    const meta = this.meta;
    if (meta === null) return;
    try {
      if (meta.head > meta.covered) await this.checkpointTail(true);
      else if (this.editedSinceOpen)
        await this.postCheckpoint({
          fromSeq: meta.covered + 1,
          toSeq: meta.covered,
          entries: [],
          closed: true,
        });
    } catch (error) {
      // the tail waits in the rows; the alarm takes it on the backoff (HR-RT#6b)
      await this.retryCheckpointLater('the close checkpoint failed', error);
    }
    if (this.members.size > 0) return;
    this.editedSinceOpen = false;
    await this.releaseClosed();
    // the tail outlived the close: the next checkpoint that covers it lets the deck go
    this.closePending = (this.meta?.head ?? 0) > (this.meta?.covered ?? 0);
  }

  /**
   * A deck with no socket whose tail is committed lets go (3.4 item 7, 3.6.2): the doc rows, the
   * alarm and the `rt_open` row go. The row stays while an entry is uncommitted (RELIABILITY-8,
   * hardening HR-RT#6a): the drain lists `rt_open` to find the objects it must flush before a
   * rollback, and a failed close deleted the row with the tail still in the object, so the drain
   * never saw it. The alarm that commits such a tail later calls this once the tail is in.
   */
  private async releaseClosed(): Promise<void> {
    const meta = this.meta;
    if (meta === null || meta.head > meta.covered) return;
    this.closePending = false;
    // the doc rows live while the deck has a socket or an uncommitted entry (3.4 item 7)
    this.db.run('DROP TABLE IF EXISTS doc');
    this.db.run(DOC_DDL);
    this.live = null;
    meta.seeded = false;
    this.writeMeta();
    await this.ctx.storage.deleteAlarm().catch(() => undefined);
    this.alarmAt = null;
    try {
      if (this.deckId !== null) await noteClosed(this.env.ACCOUNTS, this.deckId);
    } catch {
      // the control table is not made yet (3.6.2): nothing to delete
    }
  }

  private async noteOpenRow(now: number): Promise<void> {
    try {
      await noteOpen(this.env.ACCOUNTS, this.requireDeckId(), now);
    } catch (error) {
      this.log('warn', 'rt_open not written', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** The deadlines read on every message and wake (3.3, 3.6.2): the join window, the ticket grace, the reauth grace, the liveness. */
  private sweep(now: number): void {
    for (const member of [...this.members.values()]) {
      if (member.ws === null) {
        if (member.entry !== null && now - member.lastMessageAt > PRESENCE_EXPIRY_MS) {
          this.members.delete(member.cid);
          this.leave(member, true);
        }
        continue;
      }
      if (member.joinBy !== null && now > member.joinBy) {
        this.closeMember(member, CLOSE_CODES.ticket, 'no join');
        continue;
      }
      if (member.reauthAt !== null && now - member.reauthAt > REAUTH_GRACE_MS) {
        this.closeMember(member, CLOSE_CODES.forbidden, 'reauth timed out');
        continue;
      }
      if (member.claims !== null && member.claims.exp + TICKET_GRACE_MS < now) {
        this.closeMember(member, CLOSE_CODES.ticket, 'ticket expired');
        continue;
      }
      const auto = this.ctx.getWebSocketAutoResponseTimestamp(member.ws)?.getTime() ?? 0;
      if (Math.max(auto, member.lastMessageAt) < now - PRESENCE_EXPIRY_MS) {
        this.closeMember(member, 1000, 'no heartbeat');
      }
    }
  }

  /** The next deadline of the sweep, as an alarm (never a timer). */
  private async armSweeps(now: number): Promise<void> {
    let next = Number.POSITIVE_INFINITY;
    for (const member of this.members.values()) {
      if (member.joinBy !== null) next = Math.min(next, member.joinBy);
      if (member.reauthAt !== null) next = Math.min(next, member.reauthAt + REAUTH_GRACE_MS);
      if (member.claims !== null) next = Math.min(next, member.claims.exp + TICKET_GRACE_MS);
    }
    // a far deadline (a ticket's expiry, minutes away) rides the next message or alarm instead
    // of its own setAlarm, which would be one row written per checkpoint
    if (Number.isFinite(next) && next - now <= SWEEP_ALARM_WINDOW_MS)
      await this.armAlarm(Math.max(next, now + 50));
  }

  private async armAlarm(at: number): Promise<void> {
    await this.alarmRead;
    if (this.alarmAt !== null && this.alarmAt <= at) return;
    this.alarmAt = at;
    try {
      await this.ctx.storage.setAlarm(at);
    } catch (error) {
      // no alarm stands: the next arm sets one (HR-RT#12)
      this.alarmAt = null;
      throw new StorageError(error);
    }
  }

  // -------------------------------------------------------------------------------------------
  // The live document (3.4 item 7) and the seed (3.2)

  private async ensureLive(): Promise<void> {
    if (this.live !== null) return;
    if (this.meta === null || !this.meta.seeded || this.meta.stale) {
      await this.seed();
      return;
    }
    const rows = this.db.exec<{ key: string; part: number; body: string }>(
      'SELECT key, part, body FROM doc ORDER BY key, part',
    );
    const document = documentOfRows(rows);
    if (document === null) {
      await this.seed();
      return;
    }
    const meta = this.meta;
    const above =
      meta.head > meta.docSeq ? this.entriesAbove(meta.docSeq, meta.head - meta.docSeq) : [];
    try {
      this.live = {
        document: this.atRevision(applyEntries(document, above), meta.revision),
        seq: meta.head,
      };
    } catch (error) {
      this.log('warn', 'the entries above the doc rows did not apply; seeding', {
        error: error instanceof Error ? error.message : String(error),
      });
      await this.seed();
    }
  }

  /** The document with the object's revision on its manifest (the doc rows may carry an older one). */
  private atRevision(document: DeckDocument, revision: number): DeckDocument {
    if (document.deck.revision === revision) return document;
    return { deck: { ...document.deck, revision }, slides: document.slides };
  }

  /** The store's document at the last checkpoint through the seed route (3.2): the doc rows, the meta row, the live document. */
  private async seed(): Promise<void> {
    if (this.seeding !== null) return this.seeding;
    this.seeding = (async () => {
      const deckId = this.requireDeckId();
      // the meta row as it stands now: one row read, so a row another handler of this object
      // wrote since the constructor (or a test seeded) is the order and not the store's covered
      const row = this.db.exec<MetaRow>('SELECT * FROM meta WHERE id = 1')[0];
      if (row !== undefined && this.meta === null) {
        this.meta = metaOfRow(row);
        this.persisted = countersOf(row.counters);
      }
      const answer = await this.fetchSeed(deckId, undefined);
      const document = await this.seedDocument(answer);
      const meta: Meta = this.meta ?? {
        head: answer.covered,
        covered: answer.covered,
        revision: answer.revision,
        lastCheckpointAt: null,
        firstUncommittedAt: null,
        months: [],
        seeded: false,
        stale: false,
        docSeq: answer.covered,
      };
      // an object that already orders the deck keeps its head; the store's revision and covered
      // are taken when they are ahead (an external write), the doc rows are the store's
      if (this.meta !== null) {
        meta.revision = Math.max(meta.revision, answer.revision);
        if (answer.covered > meta.covered) meta.covered = answer.covered;
        if (meta.head < meta.covered) meta.head = meta.covered;
      }
      meta.seeded = true;
      meta.stale = false;
      // the store's document is the state at its covered seq: the entries above it are the
      // object's own and are applied over the rows on every rebuild
      meta.docSeq = Math.min(answer.covered, meta.head);
      this.meta = meta;
      this.writeDocRows(document);
      this.writeMeta();
      const above =
        meta.head > meta.docSeq ? this.entriesAbove(meta.docSeq, meta.head - meta.docSeq) : [];
      let live = document;
      try {
        live = applyEntries(document, above);
      } catch (error) {
        this.log('warn', 'the entries above the seed did not apply', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
      this.live = { document: this.atRevision(live, meta.revision), seq: meta.head };
      this.counters.seeds += 1;
    })().finally(() => {
      this.seeding = null;
    });
    return this.seeding;
  }

  private async fetchSeed(deckId: string, since: number | undefined): Promise<SeedAnswer> {
    const url = `${this.appOrigin()}/api/decks/${encodeURIComponent(deckId)}/seed${since === undefined ? '' : `?since=${since}`}`;
    const answer = await this.appCall(
      'seed',
      url,
      { method: 'GET', headers: this.appHeaders(false) },
      SEED_TIMEOUT_MS,
    );
    return answer.body as SeedAnswer;
  }

  /**
   * One call of the app's seed or checkpoint route (3.2, 3.5) under its deadline: redirects are
   * not followed (a protected preview answers 302 to its sign in page, which is a failure and not
   * a document), an answer other than 2xx or 409 throws `AppCallError`, and the failures of the
   * deployment class are counted so a run of them reaches the router's `callbacks` row (3.8;
   * finding 7 of the realtime pass 1: a tab whose object cannot reach the app fell to no tier at
   * all). The answer's body is read inside the deadline. The deadline is a timer the call clears
   * as soon as it settles, never `AbortSignal.timeout`: that one stands for its whole 25 s after a
   * call of 50 ms, and a pending timer keeps the object from hibernating (W1 finding 4; read on
   * the plugin's eviction, which waited 25,002 ms after a seed under `AbortSignal.timeout` and
   * returns at once without one), which is 25 s of duration after every checkpoint.
   */
  private async appCall(
    route: 'seed' | 'checkpoint',
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<{ status: number; body: unknown }> {
    let outcome: { status: number; body: unknown };
    try {
      outcome = await withDeadline(timeoutMs, async (signal) => {
        const response = await fetch(url, { ...init, redirect: 'manual', signal });
        if (response.ok || response.status === 409)
          return { status: response.status, body: (await response.json()) as unknown };
        // a 404's body says whether the route knows the deck is gone (HR-RT#7); others are not read
        if (response.status === 404)
          return { status: 404, body: (await response.json().catch(() => null)) as unknown };
        await response.body?.cancel().catch(() => undefined);
        return { status: response.status, body: null };
      });
    } catch (error) {
      const failure = new AppCallError(
        route,
        0,
        `the ${route} route did not answer: ${error instanceof Error ? error.message : String(error)}`,
        false,
        error instanceof DeadlineError,
      );
      await this.noteCallback(failure);
      throw failure;
    }
    if (outcome.status >= 200 && outcome.status < 300) {
      await this.noteCallback(null);
      return outcome;
    }
    if (outcome.status === 409) return outcome;
    const gone =
      outcome.status === 404 && (outcome.body as { gone?: unknown } | null)?.gone === true;
    const failure = new AppCallError(route, outcome.status, undefined, gone);
    await this.noteCallback(failure);
    throw failure;
  }

  /**
   * Counts the app calls that failed for the deployment's reason in a row; at
   * CALLBACK_FAILURES_BEFORE_FLAG the object writes `rt_flags.callbacks` as failing (once a
   * minute at most while they go on), which `/health` answers and the function's flag reads as
   * off, so the instance hands its tabs to the blob tier as for an unreachable Worker (3.8 item
   * 4). A call that answers after this object flagged the row writes it back to `ok`. A 404 or a
   * 409 is the deck's and changes nothing.
   */
  private async noteCallback(failure: AppCallError | null): Promise<void> {
    const now = Date.now();
    if (failure === null) {
      this.callbackFailures = 0;
      if (this.callbackFlaggedAt === null) return;
      // an app call that answers says nothing of a storage that refused a write within the
      // stamp's life; the row stays failing until the stamp runs out (HR-RT#12)
      if (this.storageFailedAt !== null && now - this.storageFailedAt < CALLBACKS_FAILING_TTL_MS)
        return;
      this.callbackFlaggedAt = null;
      await noteCallbacks(this.env.ACCOUNTS, 'ok', now).catch((error: unknown) =>
        this.log('warn', 'the callbacks row was not written', {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return;
    }
    if (!failure.reach) return;
    this.callbackFailures += 1;
    if (this.callbackFailures < CALLBACK_FAILURES_BEFORE_FLAG) return;
    if (this.callbackFlaggedAt !== null && now - this.callbackFlaggedAt < CALLBACK_FLAG_EVERY_MS)
      return;
    this.callbackFlaggedAt = now;
    this.log('error', 'the app does not answer the object', {
      route: failure.route,
      status: failure.status,
      failures: this.callbackFailures,
    });
    await noteCallbacks(this.env.ACCOUNTS, 'failing', now, failure.status).catch((error: unknown) =>
      this.log('warn', 'the callbacks row was not written', {
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }

  /**
   * Counts the writes the object's storage refused in a row (`StorageError`; RELIABILITY-22,
   * hardening HR-RT#12); at CALLBACK_FAILURES_BEFORE_FLAG the object writes `rt_flags.callbacks`
   * as `failing:<ms>:storage:<kind>` (once a minute at most while they go on), the row an
   * unreachable app writes, so `/health` answers `failing` and the function's flag reads off: its
   * instances hand the tabs to the blob tier, which saves to the store, until the stamp runs out
   * and they try the object again. Before this a spent daily cap answered every ops frame 500
   * with `/health` at ok, and nothing saved until 00:00 UTC. Any other error changes nothing.
   */
  private async noteStorage(error: unknown): Promise<void> {
    if (!(error instanceof StorageError)) return;
    const now = Date.now();
    this.storageFailures += 1;
    this.storageFailedAt = now;
    if (this.storageFailures < CALLBACK_FAILURES_BEFORE_FLAG) return;
    if (this.callbackFlaggedAt !== null && now - this.callbackFlaggedAt < CALLBACK_FLAG_EVERY_MS)
      return;
    this.callbackFlaggedAt = now;
    this.log('error', "the object's storage refuses writes", {
      kind: error.kind,
      error: error.message,
      failures: this.storageFailures,
    });
    await noteCallbacks(this.env.ACCOUNTS, 'failing', now, `storage:${error.kind}`).catch(
      (written: unknown) =>
        this.log('warn', 'the callbacks row was not written', {
          error: written instanceof Error ? written.message : String(written),
        }),
    );
  }

  private async seedDocument(answer: SeedAnswer): Promise<DeckDocument> {
    if (answer.document !== undefined) return answer.document;
    if (answer.snapshotUrl !== undefined) {
      const url = answer.snapshotUrl;
      return withDeadline(SEED_TIMEOUT_MS, async (signal) => {
        const response = await fetch(url, { signal });
        if (!response.ok) throw new Error(`the snapshot answered ${response.status}`);
        return (await response.json()) as DeckDocument;
      });
    }
    throw new Error('the seed route answered no document');
  }

  private writeDocRows(document: DeckDocument, slideIds?: Iterable<string>): void {
    const rows = docRowsOf(document, slideIds);
    this.ctx.storage.transactionSync(() => {
      for (const [key, body] of rows) {
        const parts = chunkBody(body);
        parts.forEach((part, index) => {
          this.db.run(
            'INSERT OR REPLACE INTO doc (key, part, body) VALUES (?, ?, ?)',
            key,
            index,
            part,
          );
        });
        this.db.run('DELETE FROM doc WHERE key = ? AND part >= ?', key, parts.length);
      }
      if (slideIds !== undefined) {
        // a slide the run removed leaves its rows
        for (const id of slideIds)
          if (document.slides[id] === undefined)
            this.db.run('DELETE FROM doc WHERE key = ?', `slide:${id}`);
      }
    });
  }

  /**
   * Upserts the one `meta` row with the counters as they stand, its own row written included
   * (META_UPSERT_ROWS), and answers the counters it stored: a reader that is handed this value
   * never reads a lower one after a wake, since the next constructor starts from it (finding 6).
   * Null when the object has no meta row yet.
   */
  private writeMeta(): Counters | null {
    const meta = this.meta;
    if (meta === null) return null;
    const stored = addCounters(this.persisted, {
      ...this.counters,
      rowsWritten: this.counters.rowsWritten + META_UPSERT_ROWS,
    });
    this.db.run(
      `INSERT INTO meta (id, head, covered, revision, last_checkpoint_at, first_uncommitted_at, months, seeded, stale, counters, doc_seq)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET head = excluded.head, covered = excluded.covered, revision = excluded.revision,
         last_checkpoint_at = excluded.last_checkpoint_at, first_uncommitted_at = excluded.first_uncommitted_at,
         months = excluded.months, seeded = excluded.seeded, stale = excluded.stale, counters = excluded.counters,
         doc_seq = excluded.doc_seq`,
      meta.head,
      meta.covered,
      meta.revision,
      meta.lastCheckpointAt,
      meta.firstUncommittedAt,
      JSON.stringify(meta.months),
      meta.seeded ? 1 : 0,
      meta.stale ? 1 : 0,
      JSON.stringify(stored),
      meta.docSeq,
    );
    return stored;
  }

  // -------------------------------------------------------------------------------------------
  // The log

  /** The entries after `seq`, oldest first, at most `limit`, across the month tables. */
  private entriesAbove(seq: number, limit: number): Entry[] {
    const meta = this.meta;
    if (meta === null || limit <= 0) return [];
    const out: Entry[] = [];
    for (const month of meta.months) {
      const rows = this.db.exec<EntryRow>(
        `SELECT ${ENTRY_COLUMNS} FROM ${entriesTable(month)} WHERE seq > ? ORDER BY seq LIMIT ?`,
        seq,
        limit - out.length,
      );
      for (const row of rows) out.push(entryOfRow(row));
      if (out.length >= limit) break;
    }
    return out;
  }

  private findEntry(clientId: string, opId: string): Entry | undefined {
    const meta = this.meta;
    if (meta === null) return undefined;
    for (let i = meta.months.length - 1; i >= 0; i -= 1) {
      const month = meta.months[i];
      if (month === undefined) continue;
      const rows = this.db.exec<EntryRow>(
        `SELECT ${ENTRY_COLUMNS} FROM ${entriesTable(month)} WHERE client_id = ? AND op_id = ?`,
        clientId,
        opId,
      );
      const row = rows[0];
      if (row !== undefined) return entryOfRow(row);
    }
    return undefined;
  }

  /** Drops a month table once `covered` and the retention are past its last seq (3.4 item 4): no row deletes. */
  private compact(): void {
    const meta = this.meta;
    if (meta === null) return;
    const keep: string[] = [];
    for (const month of meta.months) {
      const rows = this.db.exec<{ last: number | null }>(
        `SELECT MAX(seq) AS last FROM ${entriesTable(month)}`,
      );
      const last = rows[0]?.last ?? null;
      if (last !== null && last <= meta.covered - RETAIN_ENTRIES && month !== monthOf(Date.now())) {
        this.db.run(`DROP TABLE IF EXISTS ${entriesTable(month)}`);
        continue;
      }
      keep.push(month);
    }
    if (keep.length !== meta.months.length) {
      meta.months = keep;
      this.writeMeta();
    }
  }

  // -------------------------------------------------------------------------------------------
  // The checkpoint (3.5) and the re-admission after a conflict

  private async checkpoint(closed: boolean): Promise<void> {
    if (this.checkpointing !== null) return this.checkpointing;
    this.checkpointing = this.checkpointOnce(closed).finally(() => {
      this.checkpointing = null;
    });
    return this.checkpointing;
  }

  /**
   * Checkpoints until the tail is covered or a call moves nothing (a flush, the last close): a
   * call the route's budget ended answers part of the tail (HR-RT#4), and the caller waits for
   * the whole of it, at most CHECKPOINT_CALLS_PER_FLUSH calls.
   */
  private async checkpointTail(closed: boolean): Promise<void> {
    for (let call = 0; call < CHECKPOINT_CALLS_PER_FLUSH; call += 1) {
      const meta = this.meta;
      if (meta === null) return;
      const before = meta.covered;
      await this.checkpoint(closed);
      const after = this.meta;
      if (after === null || after.head <= after.covered || after.covered === before) return;
    }
  }

  private async checkpointOnce(closed: boolean): Promise<void> {
    const meta = this.meta;
    if (meta === null) return;
    if (meta.head <= meta.covered) {
      if (closed && this.editedSinceOpen)
        await this.postCheckpoint({
          fromSeq: meta.covered + 1,
          toSeq: meta.covered,
          entries: [],
          closed: true,
        });
      return;
    }
    const entries: Entry[] = [];
    let bytes = 0;
    let at = meta.covered;
    while (
      at < meta.head &&
      entries.length < CHECKPOINT_MAX_ENTRIES &&
      bytes < CHECKPOINT_MAX_BYTES
    ) {
      const page = this.entriesAbove(at, Math.min(256, CHECKPOINT_MAX_ENTRIES - entries.length));
      if (page.length === 0) break;
      for (const entry of page) {
        bytes += JSON.stringify(entry).length;
        entries.push(entry);
        at = entry.seq;
      }
    }
    if (entries.length === 0) {
      meta.covered = meta.head;
      meta.firstUncommittedAt = null;
      this.writeMeta();
      return;
    }
    const fromSeq = entries[0]?.seq ?? meta.covered + 1;
    const toSeq = entries[entries.length - 1]?.seq ?? meta.head;
    // the live document is rebuilt on the first thing that needs it (3.4 item 7): the doc rows
    // the run touched are written from it below
    await this.ensureLive();
    let answer: Awaited<ReturnType<DeckRoom['postCheckpoint']>>;
    try {
      answer = await this.postCheckpoint({
        fromSeq,
        toSeq,
        entries,
        ...(closed && toSeq >= meta.head ? { closed: true } : {}),
      });
    } catch (error) {
      // a 404 lets the tail go only when the route says the deck is gone and the seed route
      // answers 404 for it too, a minute apart (HR-RT#7); any other answer keeps the tail and
      // the alarm retries on its backoff
      if (error instanceof AppCallError && error.status === 404 && error.gone) {
        if (await this.deckGoneFor(DECK_GONE_CONFIRM_MS)) {
          this.abandonTail(error);
          return;
        }
      } else this.goneSince = null;
      throw error;
    }
    this.goneSince = null;
    this.counters.checkpoints += 1;
    if ('conflict' in answer) {
      await this.readmit(answer.revision);
      return;
    }
    // a call the route's budget ended answers the last seq it handled; the rest goes on the next
    // call, armed below (RELIABILITY-1 fix 5, HR-RT#4)
    const reached =
      typeof answer.toSeq === 'number' && answer.toSeq >= meta.covered && answer.toSeq < toSeq
        ? answer.toSeq
        : toSeq;
    // a comment the sidecar refused is kept as a dead letter and logged, never dropped (HR-RT#8)
    if (Array.isArray(answer.refusedComments) && answer.refusedComments.length > 0) {
      const refused = new Set(answer.refusedComments);
      const rows = entries.filter((entry) => entry.kind === 'comment' && refused.has(entry.opId));
      this.deadLetter(rows, 'comment-refused');
      this.log('error', 'the sidecar refused comments; they moved to dead_letters', {
        opIds: rows.map((entry) => entry.opId).join(','),
      });
    }
    const skipped = Array.isArray(answer.skipped) ? answer.skipped : [];
    meta.revision = answer.revision;
    meta.covered = reached;
    meta.lastCheckpointAt = Date.now();
    meta.firstUncommittedAt =
      reached < meta.head ? (reached < toSeq ? meta.firstUncommittedAt : this.lastEntryAt) : null;
    if (this.live !== null) {
      this.live = {
        document: this.atRevision(this.live.document, answer.revision),
        seq: this.live.seq,
      };
      // the doc rows follow the head every DOC_REFRESH_ENTRIES entries or at the close, not at
      // every checkpoint: a wake applies the retained entries above the rows' seq (3.4 item 7)
      if (closed || meta.head - meta.docSeq >= DOC_REFRESH_ENTRIES) {
        this.writeDocRows(this.live.document);
        meta.docSeq = this.live.seq;
      }
    }
    this.writeMeta();
    const last = answer.committed[answer.committed.length - 1];
    this.lastRun = answer.committed;
    const lastEntry = entries[entries.length - 1];
    const event: RoomEvent = {
      type: 'checkpoint',
      revision: answer.revision,
      fromSeq,
      toSeq: reached,
      ...(last?.snapshot === undefined ? {} : { snapshot: last.snapshot }),
      author: last?.author ?? lastEntry?.author ?? { kind: 'agent', name: 'room' },
      note: last?.note ?? '',
      ...(answer.comments === undefined ? {} : { comments: answer.comments }),
    };
    this.broadcast(event);
    if (skipped.length > 0) {
      this.refuseSkipped(entries, skipped, answer.revision);
      // a bounded call that also refused runs leaves the rest of the tail for the next (HR-RT#4)
      if (meta.head > meta.covered) await this.armAlarm(Date.now() + 50);
      return;
    }
    this.compact();
    if (answer.tier !== 'do') {
      // the route's instance serves another tier now (3.8 item 2): the tabs reload onto it
      this.broadcast({ type: 'resync', revision: answer.revision });
      for (const member of [...this.members.values()])
        this.closeMember(member, CLOSE_CODES.tier, `tier ${answer.tier}`);
      return;
    }
    if (meta.head > meta.covered) await this.armAlarm(Date.now() + 50);
    // a tail a failed close left behind is in now (an alarm, a flush): the deck lets go (HR-RT#6a)
    else if (!closed && this.closePending && this.members.size === 0) await this.releaseClosed();
  }

  /**
   * Runs the store refused for their content (RELIABILITY-11, hardening HR-RT#9): each entry goes
   * back to its author as a `reject` (the tab shows its card with the text), leaves the log, and
   * is kept as a dead letter; the live document is read again from the store and every tab
   * reloads, so no tab keeps text the store never held. Before this the object covered them
   * silently and the text lived in the tabs and the object until the last close.
   */
  private refuseSkipped(
    entries: readonly Entry[],
    skipped: readonly string[],
    revision: number,
  ): void {
    const refused = new Set(skipped);
    const rows = entries.filter((entry) => entry.kind === 'edit' && refused.has(entry.opId));
    for (const entry of rows) {
      const member = this.members.get(entry.clientId);
      if (member !== undefined)
        this.send(member, {
          type: 'reject',
          opId: entry.opId,
          reason: 'invalid',
          ...(entry.mutations === undefined ? {} : { mutations: entry.mutations }),
          message: REFUSED_BY_STORE,
        });
      this.deleteEntry(entry);
    }
    this.deadLetter(rows, 'store-refused');
    this.log('error', 'the store refused runs; their authors were told', {
      opIds: rows.map((entry) => entry.opId).join(','),
    });
    const meta = this.meta;
    if (meta !== null) {
      meta.stale = true;
      this.writeMeta();
    }
    this.live = null;
    this.broadcast({ type: 'resync', revision });
  }

  /**
   * Whether the deck is gone for good (HR-RT#7): the checkpoint route said `gone` and the seed
   * route answers 404 for the deck too, and both have said so for at least `ms`. A deck made
   * seconds ago can read as missing on an instance whose store has not seen it yet
   * (RELIABILITY-18), so one reading is never enough. Any other seed answer is the deck's
   * existence: the tail stays.
   */
  private async deckGoneFor(ms: number): Promise<boolean> {
    try {
      await this.fetchSeed(this.requireDeckId(), undefined);
      this.goneSince = null;
      this.log(
        'error',
        'the checkpoint route says the deck is gone and the seed route serves it',
        {},
      );
      return false;
    } catch (error) {
      if (!(error instanceof AppCallError) || error.status !== 404) return false;
    }
    const now = Date.now();
    this.goneSince ??= now;
    return now - this.goneSince >= ms;
  }

  /**
   * The deck is gone (trashed and deleted while this object held entries; `deckGoneFor`). The
   * tail has no store to land in: it moves to the object's `dead_letters` table, kept for
   * DEAD_LETTER_KEEP_MS, is logged at error, and is covered, so the alarm stops (finding 10).
   * Before this any 404 from the route dropped the whole tail (RELIABILITY-10).
   */
  private abandonTail(error: AppCallError): void {
    const meta = this.meta;
    if (meta === null) return;
    const tail = this.entriesAbove(meta.covered, meta.head - meta.covered);
    this.deadLetter(tail, 'gone');
    this.log('error', 'the deck is gone; its uncommitted entries moved to dead_letters', {
      covered: meta.covered,
      head: meta.head,
      entries: tail.length,
      status: error.status,
    });
    meta.covered = meta.head;
    meta.firstUncommittedAt = null;
    this.goneSince = null;
    this.writeMeta();
  }

  /**
   * Keeps entries no store took in the object's `dead_letters` table (HR-RT#7, HR-RT#8): the
   * entry as JSON with the reason and the time, for DEAD_LETTER_KEEP_MS; older rows go on the
   * next write. Read by hand (`/rooms/:id/dead-letters`) when someone asks where a word went.
   */
  private deadLetter(entries: readonly Entry[], reason: string): void {
    if (entries.length === 0) return;
    const now = Date.now();
    this.db.run(DEAD_LETTERS_DDL);
    this.ctx.storage.transactionSync(() => {
      for (const entry of entries)
        this.db.run(
          'INSERT INTO dead_letters (seq, client_id, op_id, entry, reason, at) VALUES (?, ?, ?, ?, ?, ?)',
          entry.seq,
          entry.clientId,
          entry.opId,
          JSON.stringify(entry),
          reason,
          now,
        );
      this.db.run('DELETE FROM dead_letters WHERE at < ?', now - DEAD_LETTER_KEEP_MS);
    });
  }

  /** The dead letters as rows, newest first (`GET /rooms/:id/dead-letters`, under the bearer). */
  private deadLetters(): {
    seq: number;
    opId: string;
    reason: string;
    at: number;
    entry: unknown;
  }[] {
    this.db.run(DEAD_LETTERS_DDL);
    return this.db
      .exec<{ seq: number; op_id: string; reason: string; at: number; entry: string }>(
        'SELECT seq, op_id, reason, at, entry FROM dead_letters ORDER BY at DESC, seq DESC LIMIT 500',
      )
      .map((row) => ({
        seq: row.seq,
        opId: row.op_id,
        reason: row.reason,
        at: row.at,
        entry: JSON.parse(row.entry) as unknown,
      }));
  }

  private async postCheckpoint(body: {
    fromSeq: number;
    toSeq: number;
    entries: Entry[];
    closed?: boolean;
  }): Promise<CheckpointAnswer & { comments?: { revision: number; threadIds: string[] } }> {
    const deckId = this.requireDeckId();
    // the object's revision rides the body (3.5): a store at another revision answers 409 before
    // anything is written and the re-admission path runs
    const revision = this.meta?.revision;
    const answer = await this.appCall(
      'checkpoint',
      `${this.appOrigin()}/api/decks/${encodeURIComponent(deckId)}/checkpoint`,
      {
        method: 'POST',
        // the object continues from a partial answer, so the route may bound the call (HR-RT#4),
        // and names the protocol and schema it admitted under (HR-RT#9)
        headers: {
          ...this.appHeaders(true),
          [CHECKPOINT_BOUNDED_HEADER]: '1',
          [CHECKPOINT_PROTOCOL_HEADER]: String(ROOM_PROTOCOL),
          [CHECKPOINT_SCHEMA_HEADER]: String(CURRENT_SCHEMA_VERSION),
        },
        body: JSON.stringify({ ...body, ...(revision === undefined ? {} : { revision }) }),
      },
      this.checkpointDeadlineMs,
    );
    if (answer.status === 409) {
      const conflict = (answer.body ?? {}) as {
        conflict?: true;
        refused?: true;
        revision?: number;
      };
      // runs the store refused, the rest committed: an answer, never a conflict (HR-RT#9)
      if (conflict.refused === true)
        return answer.body as CheckpointAnswer & {
          comments?: { revision: number; threadIds: string[] };
        };
      return { conflict: true, revision: conflict.revision ?? 0 };
    }
    return answer.body as CheckpointAnswer & {
      comments?: { revision: number; threadIds: string[] };
    };
  }

  /**
   * The re-admission after a foreign record (3.5): the seed route at the new revision with the
   * records above the object's own, the entries above `covered` transformed from their original
   * mutations past the records' mutations and placed on the seed's document as new entries (the
   * rows are moved to the head by an UPDATE, so the unique index keeps the dedupe), committed at
   * once, and `{ type: 'checkpoint', external: true }` so every tab reloads at the revision.
   *
   * A record above the object's revision whose origin names entries of the tail is the object's
   * own earlier checkpoint, whose answer never came back (RELIABILITY-1 fix 2, hardening HR-RT#1;
   * a route older than `planCheckpoint`, or a foreign write that landed after it). Those entries
   * are in the seed's document already: they stay where they are, below the new `covered`, and
   * are never posted again, and their records are not among what the rest moves past. Before
   * this every record above the revision was foreign, the tail was moved past itself and posted
   * again, and every word of the lost checkpoint was in the store twice.
   */
  private async readmit(revision: number): Promise<void> {
    const meta = this.meta;
    if (meta === null) return;
    const deckId = this.requireDeckId();
    const answer = await this.fetchSeed(deckId, meta.revision);
    const document = await this.seedDocument(answer);
    const stale = this.entriesAbove(meta.covered, meta.head - meta.covered);
    const tail = new Set(stale.map((entry) => originKey(entry.clientId, entry.opId)));
    const above = (answer.records ?? [])
      .filter((record) => record.revision > meta.revision)
      .sort((a, b) => a.revision - b.revision);
    const committedOwn = new Set<string>();
    const foreign: Mutation[] = [];
    for (const record of above) {
      const keys = originKeysOf(record);
      if (keys.some((key) => tail.has(key))) {
        for (const key of keys) committedOwn.add(key);
        continue;
      }
      foreign.push(...(record.mutations ?? []));
    }
    let landed = landedOwn(foreign);
    let running = document;
    const moved: Entry[] = [];
    let kept = 0;
    this.ctx.storage.transactionSync(() => {
      for (const entry of stale) {
        if (entry.kind === 'edit' && committedOwn.has(originKey(entry.clientId, entry.opId))) {
          // committed by the checkpoint whose answer was lost: in the seed's document already
          kept += 1;
          continue;
        }
        if (entry.kind !== 'edit' || entry.mutations === undefined) {
          meta.head += 1;
          moved.push(this.moveEntry(entry, meta.head, entry.mutations ?? null, meta.revision));
          continue;
        }
        const transformed = transformEntry(entry.mutations, landed, false, running);
        landed = landedPast(landed, entry.mutations, false, running);
        if (transformed === null) {
          this.deleteEntry(entry);
          continue;
        }
        const placed = landCandidate(
          running,
          { opId: entry.opId, kind: 'edit', mutations: transformed },
          () => true,
        );
        if (!placed.ok) {
          this.deleteEntry(entry);
          landed.push(...landedOwn(undoOfSplices(transformed)));
          continue;
        }
        running = placed.document;
        meta.head += 1;
        moved.push(
          this.moveEntry(entry, meta.head, placed.mutations, Math.max(revision, answer.revision)),
        );
      }
      meta.covered = meta.head - moved.length;
      meta.revision = Math.max(revision, answer.revision);
      meta.stale = false;
      meta.seeded = true;
      this.writeMeta();
    });
    if (kept > 0)
      this.log('warn', 'a checkpoint whose answer was lost had committed; its entries stay once', {
        kept,
        moved: moved.length,
      });
    this.writeDocRows(document);
    meta.docSeq = meta.covered;
    this.live = { document: running, seq: meta.head };
    if (moved.length > 0) {
      const result = await this.postCheckpoint({
        fromSeq: moved[0]?.seq ?? meta.covered + 1,
        toSeq: meta.head,
        entries: moved,
      });
      if (!('conflict' in result)) {
        meta.revision = result.revision;
        meta.covered = meta.head;
        meta.firstUncommittedAt = null;
        this.live = { document: this.atRevision(running, result.revision), seq: meta.head };
        this.writeDocRows(this.live.document);
        meta.docSeq = meta.head;
        this.writeMeta();
      }
    }
    this.broadcast({
      type: 'checkpoint',
      revision: meta.revision,
      fromSeq: meta.head,
      toSeq: meta.head,
      author: { kind: 'agent', name: 'room' },
      note: '',
      external: true,
    });
  }

  private moveEntry(entry: Entry, seq: number, mutations: Mutation[] | null, rev: number): Entry {
    const month = this.monthOfSeq(entry.seq);
    if (month !== null) {
      this.db.run(
        `UPDATE ${entriesTable(month)} SET seq = ?, mutations = ?, rev = ? WHERE seq = ?`,
        seq,
        mutations === null ? null : JSON.stringify(mutations),
        rev,
        entry.seq,
      );
    }
    return { ...entry, seq, rev, ...(mutations === null ? {} : { mutations }) };
  }

  private deleteEntry(entry: Entry): void {
    const month = this.monthOfSeq(entry.seq);
    if (month !== null) this.db.run(`DELETE FROM ${entriesTable(month)} WHERE seq = ?`, entry.seq);
  }

  private monthOfSeq(seq: number): string | null {
    const meta = this.meta;
    if (meta === null) return null;
    for (const month of meta.months) {
      const rows = this.db.exec<{ n: number }>(
        `SELECT COUNT(*) AS n FROM ${entriesTable(month)} WHERE seq = ?`,
        seq,
      );
      if ((rows[0]?.n ?? 0) > 0) return month;
    }
    return null;
  }

  // -------------------------------------------------------------------------------------------
  // The HTTP routes inside the object

  private async httpOps(request: Request): Promise<Response> {
    const claims = parseClaims(request.headers.get(CLAIMS_HEADER));
    if (claims === null) return json({ error: 'ticket', message: 'no claims' }, 401);
    if (this.outdated(claims)) return json({ error: 'ticket', message: 'access changed' }, 401);
    const text = await request.text();
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return json({ error: 'invalid_json', message: 'The body is not JSON' }, 400);
    }
    const parsed = opsPostSchema.safeParse(raw);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return json(
        {
          error: 'invalid',
          pointer: `/${first?.path.map(String).join('/') ?? ''}`,
          message: first?.message ?? 'invalid',
        },
        400,
      );
    }
    this.counters.opsFrames += 1;
    const answer = await this.admit(claims, parsed.data, text.length, Date.now());
    if (!answer.ok) {
      return json(
        {
          error: answer.code,
          message: answer.message,
          ...(answer.head === undefined ? {} : { head: answer.head }),
        },
        answer.status,
        answer.retryAfterMs === undefined
          ? {}
          : { 'retry-after': String(Math.max(1, Math.ceil(answer.retryAfterMs / 1000))) },
      );
    }
    return json({
      ok: true,
      entries: answer.entries,
      rejected: answer.rejected,
      head: answer.head,
      revision: answer.revision,
      ...(answer.between === undefined ? {} : { between: answer.between }),
    });
  }

  private async httpPresence(request: Request, url: URL): Promise<Response> {
    const claims = parseClaims(request.headers.get(CLAIMS_HEADER));
    if (claims === null) return json({ error: 'ticket', message: 'no claims' }, 401);
    const leaving = url.searchParams.get('leave') === '1';
    if (!leaving && this.outdated(claims))
      return json({ error: 'ticket', message: 'access changed' }, 401);
    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      return json({ error: 'invalid_json', message: 'The body is not JSON' }, 400);
    }
    const parsed = presencePostSchema.safeParse(raw);
    if (!parsed.success)
      return json({ error: 'invalid', message: parsed.error.issues[0]?.message ?? 'invalid' }, 400);
    const now = Date.now();
    let member = this.members.get(claims.cid);
    if (leaving) {
      if (member !== undefined) {
        if (member.ws !== null) this.closeMember(member, 1000, 'left');
        else {
          this.members.delete(member.cid);
          this.leave(member, true);
        }
      }
      return json({ ok: true, left: true });
    }
    if (member === undefined) {
      // the HTTP belt while the socket is down (3.6.3): a roster row without a socket, swept by expiry
      member = {
        cid: claims.cid,
        ws: null,
        claims,
        entry: null,
        tab: claims.tab,
        address: null,
        origin: claims.org,
        joinedAt: now,
        lastMessageAt: now,
        reauthAt: null,
        joinBy: null,
        presenceWindow: { second: 0, count: 0 },
      };
      this.members.set(claims.cid, member);
    }
    member.lastMessageAt = now;
    this.counters.presenceFrames += 1;
    const refused = this.presence(member, parsed.data, now);
    if (refused === 'budget') return json({ ok: true, dropped: true });
    if (refused !== null) return json({ error: 'invalid', message: refused }, 400);
    return json({ ok: true, hueSlot: member.entry?.hueSlot ?? 0, role: claims.role });
  }

  /** An agent's write forwarded under the bearer (3.2 "An agent HTTP write"): the base check, the placement, one INSERT, the fan out, the checkpoint at once. */
  private async httpWrite(request: Request): Promise<Response> {
    const parsed = roomWriteBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return json(
        { ok: false, code: 'invalid', message: parsed.error.issues[0]?.message ?? 'invalid' },
        400,
      );
    const body = parsed.data;
    // a keyed agent write's op id (RELIABILITY-21, hardening HR-O#6): a malformed one is refused,
    // an absent one is a fresh server id as before
    const keyed = request.headers.get(ROOM_WRITE_OP_ID_HEADER);
    if (keyed !== null && !ROOM_WRITE_OP_ID_PATTERN.test(keyed))
      return json({ ok: false, code: 'invalid', message: 'the op id header is malformed' }, 400);
    await this.ensureLive();
    const meta = this.meta;
    const live = this.live;
    if (meta === null || live === null)
      return json({ ok: false, code: 'invalid', message: 'the room has no document' }, 503);
    const clientId = body.clientId.slice(0, 64);
    if (keyed !== null) {
      // the resend of a write the room admitted: answered with that entry, never admitted twice,
      // whatever its base reads now (the first attempt moved the revision past it)
      const already = this.findEntry(clientId, keyed);
      if (already !== undefined) return json(await this.writeAnswer(already.seq, true));
    }
    const now = Date.now();
    if (body.baseRevision !== meta.revision) {
      const mine = new Set(touchedSlides(body.mutations));
      const changed = new Set<string>();
      for (const entry of this.entriesAbove(meta.covered, meta.head - meta.covered))
        for (const id of touchedSlides(entry.mutations ?? [])) changed.add(id);
      const overlap = [...mine].some((id) => changed.has(id));
      const deckLevel = body.mutations.some((mutation) => !('slideId' in mutation));
      if (body.strict === true || overlap || deckLevel || body.baseRevision > meta.revision) {
        return json(
          {
            ok: false,
            code: 'conflict',
            message:
              body.strict === true
                ? `baseRevision ${body.baseRevision} is stale; the document is at revision ${meta.revision}`
                : `a slide this write touches changed since revision ${body.baseRevision}; the document is at revision ${meta.revision}`,
            currentRevision: meta.revision,
          },
          409,
        );
      }
    }
    const opId = keyed ?? `server:${crypto.randomUUID()}`;
    const placed = landCandidate(
      live.document,
      { opId, kind: 'edit', mutations: body.mutations },
      () => true,
    );
    if (!placed.ok)
      return json(
        {
          ok: false,
          code: 'invalid',
          message:
            placed.rejected.message ?? `the write does not apply (${placed.rejected.reason})`,
        },
        400,
      );
    const candidate: NewEntry = {
      rev: meta.revision,
      kind: 'edit',
      author: body.author,
      clientId,
      opId,
      mutations: placed.mutations,
      at: new Date(now).toISOString(),
      ...(body.note === undefined ? {} : { note: body.note }),
    };
    const [admitted] = this.insertEntries([candidate], now);
    this.live = { document: placed.document, seq: meta.head };
    this.editedSinceOpen = true;
    if (admitted !== undefined) this.broadcast({ type: 'op', entry: admitted });
    return json(await this.writeAnswer(admitted?.seq ?? meta.head, false));
  }

  /**
   * The answer to an agent's write once its entry is at `seq`: the checkpoint at once (3.2), so
   * the record exists before the agent's answer, and the record of the run that covered it when
   * this object's last run did. `replayed` marks the answer to a resend (HR-O#6).
   */
  private async writeAnswer(seq: number, replayed: boolean): Promise<Record<string, unknown>> {
    if ((this.meta?.covered ?? 0) < seq) await this.checkpoint(false);
    const record = this.lastRun.find(
      (row) => row.ops !== undefined && row.ops.fromSeq <= seq && seq <= row.ops.toSeq,
    );
    return {
      ok: true,
      revision: this.meta?.revision ?? 0,
      seq,
      ...(record === undefined ? {} : { record }),
      ...(replayed ? { replayed: true } : {}),
    };
  }

  /**
   * A comment op from the function (`comments.ts` `landOp` on the do tier): the function checked it
   * against the live thread and the caller's role, so the object appends it as a `comment` entry,
   * fans it out as an `op`, and checkpoints until `covered` passes it, so the route's comments
   * applier wrote the sidecar before the answer and the next comment action reads the thread.
   */
  private async httpComment(request: Request): Promise<Response> {
    const parsed = roomCommentBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return json(
        { ok: false, code: 'invalid', message: parsed.error.issues[0]?.message ?? 'invalid' },
        400,
      );
    const body = parsed.data;
    await this.ensureLive();
    const meta = this.meta;
    const live = this.live;
    if (meta === null || live === null)
      return json({ ok: false, code: 'invalid', message: 'the room has no document' }, 503);
    const now = Date.now();
    const candidate: NewEntry = {
      rev: meta.revision,
      kind: 'comment',
      author: body.author,
      clientId: body.clientId.slice(0, 64),
      opId: `server:${crypto.randomUUID()}`,
      comment: body.comment,
      at: new Date(now).toISOString(),
    };
    const [admitted] = this.insertEntries([candidate], now);
    this.live = { document: live.document, seq: meta.head };
    this.editedSinceOpen = true;
    if (admitted !== undefined) this.broadcast({ type: 'op', entry: admitted });
    const seq = admitted?.seq ?? meta.head;
    // a run already in flight may have read the log before this entry: run again until it is
    // covered. The entry is in the log from here on, so a checkpoint that fails answers ok with
    // `covered` below `seq` and the alarm retries it (an alarm the storage refused leaves the tail
    // to the sweep, HR-RT#6c); a 500 here made the function's serverComment read a failure, and a
    // comment sent again added a second thread (wave 2, RT.md request 8)
    try {
      for (let run = 0; run < 3 && (this.meta?.covered ?? 0) < seq; run += 1)
        await this.checkpoint(false);
    } catch (error) {
      await this.retryCheckpointLater('the comment checkpoint failed', error).catch(
        () => undefined,
      );
      const kept = this.meta ?? meta;
      return json({ ok: true, revision: kept.revision, seq, covered: kept.covered });
    }
    const after = this.meta ?? meta;
    if (after.covered < seq) await this.afterAppend(Date.now());
    return json({ ok: true, revision: after.revision, seq, covered: after.covered });
  }

  /** The records the last checkpoint run committed, for the write route's answer. */
  private lastRun: VersionRecordLike[] = [];

  /** The tail as the open list reads it (HR-RT#6c): the head, the covered seq, the age of the oldest uncommitted entry. */
  private openState(now: number): {
    head: number;
    covered: number;
    ageMs: number;
    sockets: number;
  } {
    const meta = this.meta;
    if (meta === null || meta.head <= meta.covered)
      return {
        head: meta?.head ?? 0,
        covered: meta?.covered ?? 0,
        ageMs: 0,
        sockets: this.verifiedSockets(),
      };
    const first = meta.firstUncommittedAt ?? (this.lastEntryAt === 0 ? now : this.lastEntryAt);
    return {
      head: meta.head,
      covered: meta.covered,
      ageMs: Math.max(0, now - first),
      sockets: this.verifiedSockets(),
    };
  }

  /**
   * The Worker's sweep pokes the object (RELIABILITY-8, hardening HR-RT#6c; index.ts `scheduled`,
   * every five minutes): a tail whose oldest entry waited more than SWEEP_STALE_MS is
   * checkpointed now, whatever happened to the alarm (an eviction, a runtime that gave up), and a
   * deck with no socket and nothing uncommitted lets its `rt_open` row go. Answers the state after.
   */
  private async httpSweep(): Promise<Response> {
    const now = Date.now();
    const before = this.openState(now);
    let poked = false;
    if (before.head > before.covered && before.ageMs > SWEEP_STALE_MS) {
      poked = true;
      try {
        await this.checkpointTail(false);
        this.checkpointFailures = 0;
      } catch (error) {
        await this.retryCheckpointLater('the sweep checkpoint failed', error);
      }
    }
    const meta = this.meta;
    if (this.members.size === 0 && (meta === null || meta.head <= meta.covered))
      await this.releaseClosed();
    if (meta === null && this.members.size === 0 && this.deckId !== null)
      await noteClosed(this.env.ACCOUNTS, this.deckId).catch(() => undefined);
    return json({ poked, ...this.openState(Date.now()) });
  }

  /**
   * Which of the given op ids the log holds (RELIABILITY-6, hardening HR-RT#14): the recovered
   * writes plate asks before it offers a saved queue, and an entry the room admitted and has not
   * checkpointed yet is in no record. Each id is looked up by its client and op id through the
   * month tables' unique index (`findEntry`); an op id is `<clientId>:<n>`. At most 500 ids.
   */
  private async httpHeld(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as { opIds?: unknown } | null;
    const opIds = Array.isArray(body?.opIds)
      ? body.opIds.filter((id): id is string => typeof id === 'string').slice(0, 500)
      : null;
    if (opIds === null) return json({ error: 'invalid', message: 'opIds is a list' }, 400);
    const held: string[] = [];
    for (const opId of opIds) {
      const colon = opId.lastIndexOf(':');
      if (colon <= 0) continue;
      if (this.findEntry(opId.slice(0, colon), opId) !== undefined) held.push(opId);
    }
    return json({ held });
  }

  /**
   * A removed deck's object lets everything go (RELIABILITY-20; hardening HR-RT#13): before this no
   * path called `deleteAll`, so a deleted deck's text stayed in the object's SQLite for good, every
   * entry of a deck under 10,000 entries among it, and the account's storage grew toward the
   * plan's 5 GB. The function posts this under the bearer once the store removed the deck
   * (decks.ts `deck.remove`, room.ts `purgeRoom`). Every socket closes with 4403 `gone` (the tab
   * asks the ticket route, which refuses a removed deck), a checkpoint or a seed in flight
   * settles first, then the alarm and the whole storage go, the SQL tables, the KV and the dead
   * letters with them, and the deck's `rt_open` row. The object answers 404 `gone` from then on;
   * a later wake starts empty. Idempotent.
   */
  private async httpPurge(): Promise<Response> {
    if (!this.purged) {
      this.purged = true;
      // no last close runs for the sockets closed here: the meta row is gone first
      const meta = this.meta;
      this.meta = null;
      for (const member of [...this.members.values()])
        this.closeMember(member, CLOSE_CODES.forbidden, 'gone');
      for (const ws of this.ctx.getWebSockets()) this.closeWs(ws, CLOSE_CODES.forbidden, 'gone');
      await Promise.allSettled([this.checkpointing, this.seeding]);
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      this.alarmAt = null;
      this.live = null;
      this.closePending = false;
      this.deckStored = false;
      this.log('info', 'purged', { head: meta?.head ?? 0, covered: meta?.covered ?? 0 });
      if (this.deckId !== null)
        await noteClosed(this.env.ACCOUNTS, this.deckId).catch(() => undefined);
    }
    return json({ ok: true, purged: true });
  }

  private async httpFlush(): Promise<Response> {
    // an object that never opened holds nothing to commit and seeds nothing for a flush
    if (this.meta === null) return json({ ok: true, revision: 0, covered: 0, head: 0, none: true });
    await this.checkpointTail(false);
    const meta = this.meta;
    return json({ ok: true, revision: meta.revision, covered: meta.covered, head: meta.head });
  }

  /** A manifest written outside the object (3.5): the revision follows, the doc rows are stale, the tabs reload. */
  private async httpExternal(request: Request): Promise<Response> {
    const parsed = roomExternalBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: 'invalid' }, 400);
    const meta = this.meta;
    if (meta !== null) {
      meta.revision = Math.max(meta.revision, parsed.data.revision);
      meta.stale = true;
      this.live = null;
      this.writeMeta();
    }
    this.broadcast({
      type: 'checkpoint',
      revision: parsed.data.revision,
      fromSeq: meta?.head ?? 0,
      toSeq: meta?.head ?? 0,
      author: parsed.data.author,
      note: parsed.data.note,
      external: true,
    });
    return json({ ok: true });
  }

  private async httpPublish(request: Request): Promise<Response> {
    const parsed = roomPublishBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return json({ error: 'invalid', message: parsed.error.issues[0]?.message ?? 'invalid' }, 400);
    this.broadcast(parsed.data.event);
    return json({ ok: true, sockets: this.members.size });
  }

  private async httpDocument(): Promise<Response> {
    // never the seed route for a GET (3.4 item 7): the loader reads the store itself on a 204
    if (this.live === null) {
      const meta = this.meta;
      if (meta === null || !meta.seeded || meta.stale) return new Response(null, { status: 204 });
      const rows = this.db.exec<{ key: string; part: number; body: string }>(
        'SELECT key, part, body FROM doc ORDER BY key, part',
      );
      const document = documentOfRows(rows);
      if (document === null) return new Response(null, { status: 204 });
      const above =
        meta.head > meta.docSeq ? this.entriesAbove(meta.docSeq, meta.head - meta.docSeq) : [];
      try {
        this.live = {
          document: this.atRevision(applyEntries(document, above), meta.revision),
          seq: meta.head,
        };
      } catch {
        return new Response(null, { status: 204 });
      }
    }
    const meta = this.meta;
    return json({
      document: this.live.document,
      seq: this.live.seq,
      revision: meta?.revision ?? 0,
      covered: meta?.covered ?? 0,
    });
  }

  private async httpCounters(url: URL): Promise<Response> {
    const spin = Math.min(200, Math.max(0, Number(url.searchParams.get('spin') ?? 0)));
    let spun = 0;
    if (spin > 0) {
      // day 0's CPU probe (docs/CLOUDFLARE.md 1.3): `spin` blocks of a fixed amount of work
      // (SPIN_BLOCK_ITERATIONS each), counted by iterations, since the Workers clock does not
      // advance during synchronous execution and a loop on `Date.now()` never ended on the
      // preview Worker (the integrator's finding 1: killed after about 30 s)
      let x = 0;
      for (let block = 0; block < spin; block += 1)
        for (let i = 0; i < SPIN_BLOCK_ITERATIONS; i += 1) x = (x * 31 + i) % 1_000_003;
      spun = spin * SPIN_BLOCK_ITERATIONS + (x === -1 ? 1 : 0);
    }
    let probe: Record<string, number> | undefined;
    if (url.searchParams.get('probe') === 'drop') {
      // day 0's DROP TABLE probe (W1 open 1): 1,000 rows written, then the drop's own cursor
      const table = `probe_${Date.now()}`;
      this.db.run(`CREATE TABLE ${table} (id INTEGER PRIMARY KEY, body TEXT)`);
      let insertWritten = 0;
      for (let i = 0; i < 1000; i += 1)
        insertWritten += this.db.run(
          `INSERT INTO ${table} (id, body) VALUES (?, ?)`,
          i,
          'x'.repeat(100),
        );
      const cursor = this.ctx.storage.sql.exec(`DROP TABLE ${table}`);
      cursor.toArray();
      probe = {
        insertRowsWritten: insertWritten,
        dropRowsWritten: cursor.rowsWritten,
        dropRowsRead: cursor.rowsRead,
      };
      this.counters.rowsWritten += cursor.rowsWritten;
      this.counters.rowsRead += cursor.rowsRead;
    }
    const meta = this.meta;
    let sockets = 0;
    for (const member of this.members.values()) if (member.ws !== null) sockets += 1;
    // the counts this read answers are written first (finding 6): `total` is the value the meta
    // row now holds, so a reading after a wake is never below this one; the write is the read's
    // own row (`selfRowsWritten`) as the fetch is its own request (`countsSelf`)
    const stored = this.writeMeta();
    const total = stored ?? addCounters(this.persisted, this.counters);
    return json({
      // a counters read is a bearer fetch into the object and counts as one request (R5's CF-R1a)
      countsSelf: true,
      selfRowsWritten: stored === null ? 0 : META_UPSERT_ROWS,
      // false while the object has no meta row: `total` is then this wake's alone
      durable: stored !== null,
      sinceWake: { ...this.counters, requestUnits: requestUnitsOf(this.counters) },
      total: { ...total, requestUnits: requestUnitsOf(total) },
      head: meta?.head ?? 0,
      covered: meta?.covered ?? 0,
      revision: meta?.revision ?? 0,
      months: meta?.months ?? [],
      sockets,
      members: this.members.size,
      awakeSince: this.awakeSince,
      alarmAt: this.alarmAt,
      databaseSize: this.db.databaseSize,
      colo: this.colo,
      object: this.ctx.id.toString().slice(0, 8),
      ...(probe === undefined ? {} : { probe }),
      ...(spin > 0 ? { spinBlocks: spin, spinIterations: spun } : {}),
    });
  }

  /** An access record or a link grant changed (3.3): `reauth` to the named sockets, 4403 after the grace without a fresh ticket. */
  private async httpAccessChanged(request: Request): Promise<Response> {
    const parsed = roomAccessChangedSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'invalid' }, 400);
    const named = parsed.data.principalIds === undefined ? null : new Set(parsed.data.principalIds);
    const now = Date.now();
    // a named person was given a grant, which takes nothing from anyone (access.ts `noteLinkGrant`)
    if (named === null) {
      this.accessAt = now;
      this.ctx.storage.kv.put(ACCESS_KEY, now);
    }
    let asked = 0;
    for (const member of this.members.values()) {
      if (member.ws === null || member.claims === null) continue;
      if (named !== null && !named.has(member.claims.pid ?? member.claims.id)) continue;
      member.reauthAt = now;
      // the deadline rides the attachment, so a wake inside the grace still closes the socket
      this.writeAttachment(member);
      this.send(member, { t: 'reauth' });
      asked += 1;
    }
    if (asked > 0) await this.armAlarm(now + REAUTH_GRACE_MS + 50);
    return json({ ok: true, asked });
  }

  /** The realtime flag read off: the tail commits and every socket closes with 4503 (3.8 item 1). */
  private async handOff(): Promise<void> {
    try {
      await this.checkpoint(false);
    } catch (error) {
      this.log('error', 'the hand off checkpoint failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    for (const member of [...this.members.values()])
      this.closeMember(member, CLOSE_CODES.tier, 'realtime off');
  }

  // -------------------------------------------------------------------------------------------
  // The environment

  /** The ticket secret and, while a rotation is in flight, the previous one (ticket.ts `verifyTicketRotating`). */
  private ticketSecrets(): { current: string; previous: string | undefined } {
    return {
      current: this.env.TURBOSLIDE_ROOM_SECRET,
      previous: this.env.TURBOSLIDE_ROOM_SECRET_PREVIOUS,
    };
  }

  private appOrigin(): string {
    return this.env.TURBOSLIDE_APP_ORIGIN.replace(/\/$/, '');
  }

  private appHeaders(withBody: boolean): Record<string, string> {
    const bypass = this.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    return {
      authorization: `Bearer ${this.env.TURBOSLIDE_ROOM_BEARER}`,
      ...(withBody ? { 'content-type': 'application/json' } : {}),
      ...(bypass !== undefined && bypass !== '' ? { 'x-vercel-protection-bypass': bypass } : {}),
    };
  }

  private idleMs(): number {
    return parseIntVar(this.env.TURBOSLIDE_CHECKPOINT_IDLE_MS, 2000);
  }

  private maxMs(): number {
    return parseIntVar(this.env.TURBOSLIDE_CHECKPOINT_MAX_MS, 10_000);
  }

  private protocol(): number {
    return parseIntVar(this.env.TURBOSLIDE_PROTOCOL, ROOM_PROTOCOL);
  }

  private log(
    level: 'info' | 'warn' | 'error',
    message: string,
    data: Record<string, unknown> = {},
  ): void {
    const line = JSON.stringify({ level, message, deck: this.deckId, ...data });
    if (level === 'error') console.error(line);
    else console.log(line);
  }
}

/** The presence refusal as a frame: the reason and the presence route's refusal body (R2-C4). */
function presenceRefusal(reason: 'budget' | 'invalid' | 'clock'): {
  t: 'presence-refused';
  reason: 'budget' | 'invalid' | 'clock';
  status: number;
  code: string;
  message: string;
} {
  switch (reason) {
    case 'budget':
      return {
        t: 'presence-refused',
        reason,
        status: 429,
        code: 'rate_limited',
        message: 'Too many presence states; slow down',
      };
    case 'clock':
      return {
        t: 'presence-refused',
        reason,
        status: 409,
        code: 'clock',
        message: 'An older clock than the roster holds',
      };
    default:
      return {
        t: 'presence-refused',
        reason,
        status: 400,
        code: 'invalid',
        message: 'The presence state was refused',
      };
  }
}

function tabOf(raw: string | null): string | undefined {
  if (raw === null) return undefined;
  const token = raw.trim().toLowerCase();
  return /^[0-9a-f]{32}$/.test(token) ? token : undefined;
}
