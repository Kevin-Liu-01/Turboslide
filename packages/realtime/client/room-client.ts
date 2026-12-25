// The room client (gslides-parity SPEC-3 3.6, 0.7; report 02 7.4): what the editor's controller
// holds instead of the write queue and the long poll. Three sets: pending (applied locally, not
// yet in the stream), retained (acked at a seq, not yet covered by a checkpoint) and the local
// document, which is the server document at `seq` with the pending operations folded on top. A
// local gesture applies through the reducer at once and flushes at once for structural ops, at
// 50 ms during a drag and at 100 ms while typing; an incoming operation transforms the pending
// text ops against it (the schema's transform), applies, and the local document is re-derived; the
// author's own admitted op drops its pending copy. Undo is per author: the controller asks
// `transformSince` to move an inverse past the operations that landed after it was recorded.
// Offline, the pending and retained ops persist to the pending store; a reconnect replays from the
// last seq; `resync` reloads at a revision and rebases. Framework free, browser safe (no `node:`);
// the transport is injected so the tests run it against fake-transport.ts.
//
// The sync and costs round (docs/archive/rounds/SYNC.md 3.2, 3.10, 3.11 invariants 4, 10 and 11): the client
// acknowledges by op id from the answer, from an echo's `covers` (the op ids a record folded,
// channel.ts `Entry.covers`), from the replay and from the resync read's origins above its old
// position; the byte match of `settleOwnEcho` stays as the fallback for a record without an
// origin. `transformSince` skips the author's own echo by client id and treats a second tab of
// the same person as remote. The presence heartbeat runs at PRESENCE_HEARTBEAT_MS while the
// pointer, the selection or the slide moved in the last PRESENCE_QUIET_AFTER_MS and at
// PRESENCE_HEARTBEAT_QUIET_MS otherwise.
import type { DeckDocument } from '@turboslide/schema/deck';
import { NotImplementedError } from '@turboslide/schema/errors';
import type { Mutation, TextOp } from '@turboslide/schema/mutations';
import { applyMutations } from '@turboslide/schema/reduce';
import {
  isTextOp,
  rewritesText,
  sameText,
  shiftRange,
  transformMutation,
} from '@turboslide/schema/transform';
import type { Side, Splice } from '@turboslide/schema/transform';

import type {
  CommentOp,
  Entry,
  RealtimeTier,
  RejectReason,
  Role,
  RoomEvent,
  RoomMutation,
  RosterEntry,
} from '../src/channel.ts';
import { runTieSide } from '../src/channel.ts';
import { foldMutation } from '../src/coalesce.ts';
import {
  canvasFieldBlocks,
  carryFieldText,
  fieldRunsOnCanvas,
  yieldConcurrentConversion,
} from '../src/conversion.ts';
import {
  CLIENT_ID_PATTERN,
  ENTRY_NOTE_MAX,
  OPS_POST_MAX_BYTES,
  OPS_POST_MAX_ENTRIES,
  PRESENCE_BATCH_MS,
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_HEARTBEAT_QUIET_MS,
  REPLAY_MAX_ENTRIES,
  BASE_SEQ_WINDOW,
  caretSeqOf,
} from '../src/protocol.ts';
import type { OpsPost, PresencePost } from '../src/protocol.ts';
import { CAPS } from '../src/admission.ts';
import { slideBytes } from '../src/room-core.ts';
import type { PendingStore, PersistedOp, PersistedQueue } from './pending-store.ts';
import { PENDING_MAX_BYTES, isStaleQueue, pendingKey, unsavedCount } from './pending-store.ts';

// ---------------------------------------------------------------------------------------------
// The transport

export type Rejected = { opId: string; reason: RejectReason; message?: string };

export type OpsResponse =
  | {
      ok: true;
      entries: Entry[];
      rejected: Rejected[];
      head: number;
      revision: number;
      /**
       * The entries between the POST's `base.seq` and its first admitted entry, oldest first
       * (the focus round, cycle 3 stream fix round two; VERIFICATION C3S-F8): the client takes
       * them before the admitted ones, so an answer whose entries sit above the position settles
       * from the answer alone instead of waiting for the stream to fill the gap (or the gap
       * watch's GAP_REOPEN_MS). Absent from an older server, when the stream and the gap watch
       * stay the way.
       */
      between?: Entry[];
    }
  | {
      ok: false;
      status: number;
      code: string;
      message: string;
      head?: number;
      retryAfterMs?: number;
    };

export type StreamHandle = { close: () => void };

export type OpenOptions = {
  since: number;
  /**
   * The client ids this tab held before (an earlier page of the same tab, hotfix 2 cause B1):
   * the stream route removes their roster rows before it writes `hello`, so a reload never
   * lists the tab's own earlier id as a collaborator. Sent on every open, so a reconnect that
   * lands on another instance retires them there too.
   */
  retire?: readonly string[];
  onEvent: (event: RoomEvent) => void;
  /**
   * The stream ended or its open was refused. The transport reports it once per `open` and
   * reconnects nothing itself: the client owns the reopen (the focus round, cycle 3 stream fix
   * round, VERIFICATION.md C3-F1; before this the browser's EventSource reconnected on its own
   * and nobody read the 503 or its `retry-after`). The argument is a `StreamFailure` when the
   * transport knows the status and the wait, any error otherwise (`streamFailureOf` reads both).
   */
  onError: (error: unknown) => void;
  /**
   * The room asked every tab for its presence again (docs/CLOUDFLARE.md 3.3, 3.6.3: a woken
   * Durable Object holds the roster's identity fields and slides in the socket attachments and
   * asks the selection and the caret back with one `resend` frame). The client answers as it does
   * after a hello: its state goes at once. A transport without the frame (the SSE one) never
   * calls it.
   */
  onResend?: () => void;
  /**
   * The object named itself (docs/CLOUDFLARE.md 3.6.1; frames.ts `roomFrame`, sent once after
   * the hello): the colo that answered the upgrade, the first characters of the object id and
   * the checkpoint cadence it runs. The client carries it on `SyncStatus.room`, so `sync.status`
   * names the one object two tabs on two instances share (2.3 `setup.do.two-instances`).
   */
  onRoom?: (room: RoomObjectFacts) => void;
};

/** What a `do` tier object says about itself after the hello (frames.ts `roomFrame`). */
export type RoomObjectFacts = { colo: string; object: string; idleMs: number; maxMs: number };

/**
 * How a stream ended, as the transport reports it: a refused open carries the HTTP status, the
 * body's `error` code and the `retry-after` the server sent; a stream that closed after a hello
 * carries the server's `retry:` field when it sent one and no status.
 */
export type StreamFailure = {
  status?: number;
  code?: string;
  /** the wait the server named before the next open, in milliseconds */
  retryAfterMs?: number;
  /**
   * The client id the refused open minted (the stream route's 503 body; the focus round, cycle
   * 3 stream fix round, VERIFICATION C3S-F2): a page whose every open is refused has no hello
   * to learn an id from, and without one it cannot post. The route's id names this deck and
   * this identity, so the ops and presence routes admit it on any instance.
   */
  clientId?: string;
  message: string;
};

/** Reads a transport's `onError` argument as a StreamFailure; a plain error carries the message alone. */
export function streamFailureOf(error: unknown): StreamFailure {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const row = error as {
      status?: unknown;
      code?: unknown;
      retryAfterMs?: unknown;
      clientId?: unknown;
      message?: unknown;
    };
    const out: StreamFailure = {
      message: typeof row.message === 'string' ? row.message : 'the stream closed',
    };
    if (typeof row.status === 'number' && Number.isFinite(row.status)) out.status = row.status;
    if (typeof row.code === 'string') out.code = row.code;
    if (
      typeof row.retryAfterMs === 'number' &&
      Number.isFinite(row.retryAfterMs) &&
      row.retryAfterMs >= 0
    )
      out.retryAfterMs = row.retryAfterMs;
    if (typeof row.clientId === 'string' && CLIENT_ID_PATTERN.test(row.clientId))
      out.clientId = row.clientId;
    return out;
  }
  return { message: typeof error === 'string' ? error : 'the stream closed' };
}

/**
 * Splits the text a stream has delivered so far into its complete Server-Sent Events blocks
 * (the lines up to a blank line; the server writes `\n\n`, a `\r\n\r\n` is read too) and the
 * rest, a block still arriving. Pure; the browser transport feeds each block to
 * `parseSseBlock` and `roomEventOf` (protocol.ts). Here rather than in the studio so a unit
 * test covers a frame split across two chunks.
 */
export function splitSseBlocks(buffer: string): { blocks: string[]; rest: string } {
  const text = buffer.replace(/\r\n/g, '\n');
  const blocks: string[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf('\n\n', from);
    if (at < 0) break;
    blocks.push(text.slice(from, at));
    from = at + 2;
  }
  return { blocks, rest: text.slice(from) };
}

/** The word `SyncStatus.transport` carries: the stream's kind, or none before the room is attached. */
export type TransportKind = 'sse' | 'ws' | 'poll' | 'none';

/** What the client needs of the wire: the stream, the ops POST and the presence POST. */
export type RoomTransport = {
  open: (options: OpenOptions) => StreamHandle;
  postOps: (body: OpsPost) => Promise<OpsResponse>;
  postPresence: (body: PresencePost, options?: { leave?: boolean }) => Promise<void>;
  /**
   * The kind of wire this transport runs on now (docs/CLOUDFLARE.md 3.6.3: `ws` on the `do`
   * tier's socket, `sse` on the stream route), for `SyncStatus.transport`; a transport that says
   * nothing is read as `sse`, the word every transport before the round was.
   */
  kind?: () => Exclude<TransportKind, 'none'>;
};

// ---------------------------------------------------------------------------------------------
// The client

export type FlushClass = 'now' | 'pos' | 'text';

/** The flush cadence (SPEC-3 3.9): structural ops at once, pos sets 50 ms, typing 100 ms. */
export const FLUSH_MS: Readonly<Record<FlushClass, number>> = { now: 0, pos: 50, text: 100 };
/**
 * The sentence of a pending change the document no longer takes after another change landed
 * (the product round fix round, pass 1 finding 9: a paste that vanished on the blob tier read
 * as nothing; the controller shows a reject notice's message).
 */
export const UNPLACEABLE_SENTENCE =
  'This change no longer fits the slide after another change landed; make it again';
/**
 * The sentence of a change the room could never take (hardening HR-RC#4, RELIABILITY-7): one
 * that makes a slide pass the 200 kB slide cap, or that alone passes an ops POST.
 */
export const OVERSIZE_SENTENCE = 'This slide would pass 200 kB. Split the text into another slide.';
/** The bytes an ops POST keeps for its envelope (the client id, the base, the entry fields). */
export const POST_ENVELOPE_BYTES = 1024;
/**
 * The sentence of a saved change Apply cannot place (hardening HR-RC#5b, RELIABILITY-5): the
 * queue an earlier tab of this browser saved is from before the edits the room still holds
 * (past the replay window), from another tier, or from a build that saved no position, so its
 * text comes back on a card to be added again.
 */
export const PERSISTED_SENTENCE =
  'This change was saved in this browser before newer edits. Copy its text to add it again.';
/**
 * The sentence of a change refused at the queue's cap (hardening HR-RC#5d, RELIABILITY-5): the
 * changes not yet saved fill the 1 MB this browser keeps for them, so a new one is refused and
 * every queued one is kept.
 */
export const QUEUE_FULL_SENTENCE = 'Unsaved changes are full. Reconnect to save them.';
/** The bytes a queued entry adds to the saved queue beside its mutations (its op id, kind, seq). */
const QUEUE_ENTRY_BYTES = 96;

/** The longest the first stream open waits for the saved queues to load (HR-RC#5a). */
export const PENDING_LOAD_WAIT_MS = 1000;
/** The first wait before the held check is asked again after it failed, doubling to the cap (HR-RC#6). */
export const HELD_RETRY_MS = 2000;
export const HELD_RETRY_MAX_MS = 30_000;
/** The reconnect and resend backoff cap (SPEC-3 3.6). */
export const BACKOFF_MAX_MS = 8000;
/**
 * The longest the resend waits for the reopened stream's hello after the browser's `online`
 * event (docs/archive/rounds/SYNC.md 3.7: the reopen's replay lands first, then the resend goes at the caught up
 * base). A hello normally answers within a second; past this the pending ops post on the base the
 * tab has and the server transforms them (3.3), so a stream that hangs never holds a write.
 */
export const RECONNECT_HOLD_MAX_MS = BACKOFF_MAX_MS;
/**
 * How long ops POSTs answered 404 in a row are sent again before the client asks whether the
 * deck is gone (hardening HR-RC#8, RELIABILITY-18). On the blob tier the store's head of a deck
 * made seconds ago answers null on another instance for a while (the class
 * `apps/studio/src/editor/access-refresh.ts` names for the read side; the polish round's sync
 * fix round 3 read a resend answered 404 on the enforce preview 23 s after the deck's first
 * write), so the route's 404 is a moment's, not the deck's. Every room client runs on a deck its
 * tab loaded or created (the controller attaches it once the deck is in the store), so a 404 is
 * sent again on the backoff ladder for this long. Past it the client asks `hasStoredDeck`: the
 * ops return to their author only when the store says the deck is gone. Before this the ops
 * returned after five retries, about 15 s, and the 23 s 404 took the words out of the slide.
 */
export const NOT_FOUND_RETRY_MS = 60_000;
/** The longest wait a server's `retry-after` or `retry:` is honoured for before the next open. */
export const REOPEN_WAIT_MAX_MS = 60_000;
/** At most this many earlier ids ride an open's `retire` (server/room.ts RETIRE_MAX reads no more). */
export const RETIRE_MAX = 8;
/**
 * How long an entry may wait above the position for the stream to fill the gap under it before
 * the client reopens the stream (the focus round, cycle 3 stream fix round; VERIFICATION
 * C3S-F1: a POST's answer arrived at a revision two above the tab's, the revision between them
 * never came down the stream, and the answered ops sat pending and in flight for 238 s while
 * the title row read Saving; the reopen's replay from the position filled the gap at once). A
 * stream that delivers fills a gap within a few seconds (the writer's pulse, the 2 s poll, the
 * announce), so eight is a stream that is not delivering.
 */
export const GAP_REOPEN_MS = 8000;
/** How many recent entries `transformSince` can reach back over. */
export const RECENT_ENTRIES = 2000;
/**
 * How long after the last pointer, selection or slide move a tab counts as active (docs/archive/rounds/SYNC.md
 * 3.10): the heartbeat runs at PRESENCE_HEARTBEAT_MS inside this window and at
 * PRESENCE_HEARTBEAT_QUIET_MS after it, and a move brings it back at once.
 */
export const PRESENCE_QUIET_AFTER_MS = 30_000;

/** How a pending op ended: in the stream at a seq, or returned to its author. */
export type Settled = { seq: number } | { rejected: Rejected };

export type PendingOp = {
  /** the client's own id, assigned at flush; empty until then */
  opId: string;
  kind: 'edit' | 'comment';
  mutations?: Mutation[];
  comment?: CommentOp;
  label: string;
  /**
   * The history label the edit carries into Version history (channel.ts `Entry.note`): set on
   * the brand kit's writes and the assist's accept alone, since a noted record is a named version
   * in the panel's filter; an ordinary edit carries none and its label stays Change history's.
   */
  note?: string;
  /** sent in the POST in flight */
  inflight: boolean;
  /**
   * The run rule (channel.ts `runTieSide`; build/r1.md R1-R2h): the op's first insert starts at
   * the end of this tab's last insert into that text, in the frame it was written in. Declared on
   * the POST, and the op keeps the left of a remote insert at its offset here as on the server.
   */
  run?: true;
  /** the local clock the op was recorded at, for `transformSince` */
  at: number;
  /** the mutations that undo this op on the document it was applied to, for the rebase of the ops after it when it is refused */
  inverse?: Mutation[];
  /**
   * The POST that last carried the op ended without an answer that settled it (hardening
   * HR-RC#9): the client id it went under and the count of stream opens then. Under that id the
   * room answers a resend from its log by op id; under a later id (a reconnect's hello) the op
   * would go under a new id the room cannot tell from a new write, so it waits for the hello of a
   * stream opened after the failure, whose replay shows whether it landed (`flush`).
   */
  unconfirmed?: { clientId: string; opens: number };
  /**
   * The seq the room's answer gave the op while the stream has not brought its entry (an answer
   * above a gap; HR-RC#9). The op is in the room: a reconnect's hello never makes it unsent, it
   * rides a later POST only under the client id it was admitted with (the room answers it from its
   * log), and the ops after it wait for the stream rather than go alone below it.
   */
  admitted?: number;
  /** resolves when the op is admitted or rejected */
  settle?: (outcome: Settled) => void;
};

export type RetainedOp = { opId: string; seq: number; mutations?: Mutation[] };

export type SyncStatus = {
  seq: number;
  revision: number;
  pending: number;
  retained: number;
  tier: RealtimeTier;
  /** the wire's kind as the transport names it (`ws` on the `do` tier's socket, `sse` on the stream route) */
  transport: TransportKind;
  /** the object this tab's socket reached, on the `do` tier after its `room` frame; absent elsewhere */
  room?: RoomObjectFacts;
  /**
   * The committed seq as this tab knows it: the last hello's `covered`, moved up by every
   * `checkpoint` frame's `toSeq` (docs/CLOUDFLARE.md 2.3 `setup.do.two-instances`, 3.4 item 5;
   * build/r5.md CF-R2a); null before a hello that names one.
   */
  covered: number | null;
  connected: boolean;
  /** the browser is offline (`navigator.onLine` false, the `offline` event), or the last POST failed while it could not say */
  offline: boolean;
  /**
   * A write the client is sending again after a failed POST or a 5xx while the browser is
   * online (docs/archive/rounds/POLISH.md item 100): the title row's retry word is for this state alone, never
   * for a refusal the card carries.
   */
  resending: boolean;
  /**
   * The room's store refuses its poll (a `store` event with `ok: false`; the blob tier alone
   * sends one): the title row reads Reconnecting until a poll succeeds (the focus round, cycle 3
   * fix round, VERIFICATION C3-F2). False on every other tier.
   */
  storeDegraded: boolean;
  /**
   * The stream ended or its open was refused and the client is reopening it (the focus round,
   * cycle 3 stream fix round, C3-F1). Writes still post over `POST /ops` meanwhile; the title
   * row reads Reconnecting while this is true and nothing is pending. False before the first
   * open answers and from the next hello on.
   */
  streamDown: boolean;
  clientId: string | null;
  role: Role | null;
  /** editing connections at the last hello; at 100 the tab opens in Viewing mode (SPEC-3 0.9) */
  editing: number;
  overCeiling: boolean;
};

export type ChangeReason =
  'local' | 'remote' | 'ack' | 'reject' | 'checkpoint' | 'resync' | 'rebase' | 'persisted';

export type DocumentChange = {
  document: DeckDocument;
  changed: readonly string[] | 'all';
  reason: ChangeReason;
};

export type PersistedOffer = {
  count: number;
  /** absent for queues older than PENDING_MAX_AGE_MS, which are offered as text alone (HR-RC#5c) */
  apply?: () => Promise<void>;
  discard: () => Promise<void>;
  /**
   * The save time of the oldest queue of an offer of queues older than 24 hours (HR-RC#5c): the
   * plate reads "Unsaved changes from Oct 7" with Copy Text and Discard.
   */
  savedAt?: string;
  /** the unsent changes of such an offer, for its Copy Text */
  mutations?: Mutation[];
};

/**
 * One record above the tab's old position, as the resync read answers it (docs/archive/rounds/SYNC.md 3.2,
 * invariant 10): the seq its commit made and the op ids it folded (`origin.opIds`), mutations
 * stripped. A pending op named here is acknowledged at `seq` and never re-sent.
 */
export type ResyncOrigin = { seq: number; opIds: readonly string[] };

/**
 * What `onResync` answers when it read the records above the old position: the document at the
 * head and the origins of the records between `since` and it, at most REPLAY_MAX_ENTRIES. With
 * `bounded` true the records did not reach the old position, so a pending op posted before the
 * resync cannot be told from a lost first attempt and is dropped with the queue (invariant 3's
 * bound). A bare document is accepted too, for an answer that carries no origins.
 */
export type ResyncAnswer = {
  document: DeckDocument;
  origins?: readonly ResyncOrigin[];
  bounded?: boolean;
  /**
   * The stream position of `document` on the tier the read ran on: the last entry it includes
   * (the editor loader's `room.seq` and `room.tier`; hardening HR-RC#7). On a tier whose seq is
   * not the revision (do, memory) the tab's position becomes it when the tab is on that tier.
   * Without it a reload left the position behind the document: every POST went at the old base
   * and was answered `resync` again, and the stream's replay from the old position applied the
   * entries the document held a second time. A position of another tier is another numbering
   * and is left alone; the hello of that tier resyncs the tab.
   */
  position?: { seq: number; tier: RealtimeTier };
};

export type RoomClientOptions = {
  deckId: string;
  transport: RoomTransport;
  /** the document the editor was handed and its stream position */
  document: DeckDocument;
  seq: number;
  tier?: RealtimeTier;
  /** the client ids this tab held before this page (hotfix 2 cause B1); sent as `retire` on every open */
  retire?: readonly string[];
  pendingStore?: PendingStore;
  now?: () => number;
  /**
   * the schema's transform unless a test injects one; `insertTie` is the side the moved insert
   * takes in a tie at one offset ('right' unless the op declares the run rule)
   */
  transform?: (mutation: Mutation, against: Mutation, insertTie?: Side) => Mutation[];
  /** the flush timers, for tests; the globals by default */
  timers?: {
    setTimeout: (run: () => void, ms: number) => unknown;
    clearTimeout: (handle: unknown) => void;
  };
  onChange: (change: DocumentChange) => void;
  onStatus?: (status: SyncStatus) => void;
  /** every event of the stream after the client applied it (presence, checkpoint, inbox, access) */
  onEvent?: (event: RoomEvent) => void;
  /**
   * Another author's entry in this tab's frame, just before its `op` event: its mutations moved
   * past the pending ops as the client placed them. A text session reads the point of a remote
   * insertion from it rather than from a diff of two strings, which cannot tell an insertion
   * before this person's own words from one after them when the two begin with the same
   * characters (realtime.title.two-typers; the realtime round's fix round 3)
   */
  onRemoteApplied?: (entry: Entry, local: readonly Mutation[]) => void;
  onReject?: (rejected: Rejected & { mutations?: Mutation[]; comment?: CommentOp }) => void;
  /**
   * The document at a revision the server named (a `resync`); null keeps the current one.
   * `since` is the tab's position before the resync, so the read can answer the origins of the
   * records above it (`ResyncAnswer`; docs/archive/rounds/SYNC.md 3.2) and the client drops the pending ops
   * those records name instead of re-sending them.
   */
  onResync?: (revision: number, since: number) => Promise<DeckDocument | ResyncAnswer | null>;
  /** a persisted queue from an earlier tab of this browser (SPEC-3 0.7) */
  onPersisted?: (offer: PersistedOffer) => void;
  /**
   * Which of the given op ids the server's records already hold (docs/archive/rounds/POLISH.md item 109): a
   * queue saved before its acknowledgement was persisted offers nothing the server has; absent,
   * every unsaved op is offered.
   */
  heldOps?: (opIds: ReadonlyArray<string>) => Promise<ReadonlySet<string>>;
  /**
   * Whether the store holds the deck, asked by a read that heads the store and no instance's
   * copy (hardening HR-RC#8): once ops POSTs have answered 404 for NOT_FOUND_RETRY_MS, the ops
   * return to their author when this answers false, and stay pending and go again when it
   * answers true or fails. Absent, the ops return once the window is spent.
   */
  hasStoredDeck?: () => Promise<boolean>;
  /** a pending op that no longer applies after a remote change was returned to its author */
  onUnplaceable?: (op: PendingOp) => void;
  /**
   * The server refused to open the stream with a 403 or a 404. An `access` event reaches open
   * streams alone, so a tab that was between two streams when it lost the deck learns it here.
   */
  onRefused?: () => void;
};

/** What a write may carry beside its mutations and its Change history label. */
export type ApplyOptions = {
  /**
   * The history label Version history lists the write under (the product round fix round; pass 1
   * finding 3): "Brand kit: Primary", "Assist: <sentence>". The server folds it into the record
   * the checkpointer commits (channel.ts `Entry.note`, at most ENTRY_NOTE_MAX characters).
   */
  note?: string;
};

export type RoomClient = {
  start: () => void;
  stop: () => Promise<void>;
  /**
   * The local half of a write: the mutations apply through the reducer now, the op is pending
   * and flushes at its cadence; the answer carries the inverse for the history and the local
   * clock for `transformSince`. Throws when the reducer refuses (nothing changes).
   */
  apply: (
    mutations: Mutation[],
    label: string,
    flush?: FlushClass,
    options?: ApplyOptions,
  ) => { document: DeckDocument; inverse: Mutation[]; at: number; settled: Promise<Settled> };
  /** reloads the server document at a revision (the controller's reload) and rebases the pending ops */
  resync: (revision?: number) => Promise<void>;
  /** a comment op on the stream (kind: 'comment') */
  sendComment: (op: CommentOp) => void;
  /** mutations recorded at local clock `at`, moved past every operation that landed since */
  transformSince: (mutations: readonly Mutation[], at: number) => Mutation[];
  /** flushes every unsent op now and waits for the POST */
  flush: () => Promise<void>;
  setPresence: (state: Partial<Omit<PresencePost, 'clientId' | 'clock'>>) => void;
  /** re-posts the presence now (a display name typed, b1.md R18), ahead of the heartbeat */
  refreshPresence: () => void;
  status: () => SyncStatus;
  document: () => DeckDocument;
  /** the roster as the stream told it: hello's clients, then presence and leave events */
  roster: () => readonly RosterEntry[];
  clientId: () => string | null;
  /** the reject notices not yet dismissed, with their content */
  rejects: () => readonly (Rejected & { mutations?: Mutation[] })[];
  dismissReject: (opId: string) => void;
};

function bytesOf(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

/**
 * Whether a change carries typed text: an op at plain text offsets of a Text (hardening HR-RC#7).
 * Its offsets name the document it was typed on, so past the bound of a reload it returns to its
 * author as a card rather than re-folding at the old offsets.
 */
function carriesText(mutations: readonly Mutation[] | undefined): boolean {
  return (
    mutations?.some((mutation) => isTextOp(mutation) || mutation.op === 'text.replace') ?? false
  );
}

/**
 * Whether a change can never be saved (hardening HR-RC#4, RELIABILITY-7): its mutations alone pass
 * an ops POST, or a slide it touches passes the slide cap in `document`, the document it makes,
 * by the admission's own measure (room-core.ts `slideBytes`). Before this the batcher stopped at
 * such an op for good: it was never sent and never refused, every later change of the tab
 * waited behind it, and the title row read Saving.
 */
export function oversizeChange(mutations: readonly Mutation[], document: DeckDocument): boolean {
  if (bytesOf(mutations) > OPS_POST_MAX_BYTES - POST_ENVELOPE_BYTES) return true;
  const slideIds = new Set<string>();
  for (const mutation of mutations) {
    if ('slideId' in mutation) slideIds.add(mutation.slideId);
    else if (mutation.op === 'slide.insert') slideIds.add(mutation.slide.id);
  }
  for (const slideId of slideIds) {
    const slide = document.slides[slideId];
    if (slide !== undefined && slideBytes(slide) > CAPS.slideMaxBytes) return true;
  }
  return false;
}

/**
 * The default transform: the schema's, identity while B1's functions throw NotImplementedError.
 * An insert tied with `against` at one offset lands after it unless `insertTie` says 'left' (an
 * op that declares the run rule, channel.ts `runTieSide`).
 */
export function defaultTransform(
  mutation: Mutation,
  against: Mutation,
  insertTie: Side = 'right',
): Mutation[] {
  if (!isTextOp(mutation) || !isTextOp(against) || !sameText(mutation, against)) return [mutation];
  try {
    return transformMutation(mutation, against, 'right', insertTie);
  } catch (error) {
    if (error instanceof NotImplementedError) return [mutation];
    throw error;
  }
}

/**
 * The op ids a record's entry folded (channel.ts `Entry.covers`; docs/archive/rounds/SYNC.md 3.2): the blob
 * channel emits them from the record's `origin` for every record written since the round, and
 * a record from before it carries none. Read structurally so an entry from an older server, or
 * a malformed field, covers nothing.
 */
export function coversOf(entry: Entry): readonly string[] {
  const raw = (entry as Entry & { covers?: unknown }).covers;
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === 'string' && id !== '');
}

/** The client id an op id was minted under (`<clientId>:<counter>`), or the whole id without a colon. */
function clientOfOpId(opId: string): string {
  const colon = opId.indexOf(':');
  return colon < 0 ? opId : opId.slice(0, colon);
}

// ---------------------------------------------------------------------------------------------
// The roster rows the client publishes (docs/REALTIME.md 3.5; the realtime round, R2)

/**
 * A roster row as this client hands it to the controller: the wire's entry plus `receivedAt`,
 * the moment the row's client owned state last changed against the row it replaced (the slide,
 * the selection without the caret's `seq`, the pointer, the drag, the follow and the two flags;
 * never the clock alone, which every heartbeat moves). `participantOf` sets `lastSeenAt` from it,
 * so the remote caret dims after CARET_DIM_MS without a change (`audit-people.md` defect 8: the
 * mapping time stood in and the dim never fired). Carried structurally: the channel's
 * `RosterEntry` type is R1's and the wire never carries the field (build/r2.md R2-R1).
 */
export type StampedRosterEntry = RosterEntry & { receivedAt?: string };

/** The stamp of a row this client published, or undefined for a row from elsewhere. */
export function receivedAtOf(entry: RosterEntry): string | undefined {
  const raw = (entry as { receivedAt?: unknown }).receivedAt;
  return typeof raw === 'string' && raw !== '' ? raw : undefined;
}

/** The fields of a row's client owned state the stamp compares; the clock is left out on purpose. */
const PRESENCE_STATE_FIELDS = [
  'slideId',
  'selection',
  'pointer',
  'drag',
  'follow',
  'pointerOn',
  'presenting',
] as const;

/**
 * True when a presence state differs from the row it replaces in what the person did (not in
 * the clock, and not in the caret's `seq`, which moves with the stream while the caret stands).
 */
export function presenceStateChanged(
  previous: RosterEntry | undefined,
  next: RosterEntry,
): boolean {
  if (previous === undefined) return true;
  const pick = (row: RosterEntry): string => {
    const record = row as unknown as Record<string, unknown>;
    return PRESENCE_STATE_FIELDS.map((field) => {
      const value = record[field];
      if (field !== 'selection' || typeof value !== 'object' || value === null)
        return JSON.stringify(value ?? null);
      const selection = value as { blockIds?: unknown; caret?: Record<string, unknown> };
      const caret =
        selection.caret === undefined ? undefined : { ...selection.caret, seq: undefined };
      return JSON.stringify({ blockIds: selection.blockIds, caret: caret ?? null });
    }).join('|');
  };
  return pick(previous) !== pick(next);
}

/**
 * A presence POST a server from before the round refused (docs/REALTIME.md 5.2; build/r2.md
 * R2-R4): the route answers 400 with `error: 'unknown_field'`, the pointer of the object that
 * carried the key and the keys it did not know, and the browser transport throws it in this
 * shape. The client drops the field for the rest of the session and posts again
 * (`legacyPresenceFields`), so the row stays alive on an older instance (an alias switch, an
 * Instant Rollback) instead of every state being refused until the row expires.
 */
export type PresenceRefusal = {
  status: number;
  code?: string;
  pointer?: string;
  keys?: readonly string[];
  message?: string;
};

/** Reads a transport's thrown value as a PresenceRefusal, or null for any other error. */
export function presenceRefusalOf(error: unknown): PresenceRefusal | null {
  if (typeof error !== 'object' || error === null || !('status' in error)) return null;
  const row = error as { status?: unknown; code?: unknown; pointer?: unknown; keys?: unknown };
  if (typeof row.status !== 'number') return null;
  const out: PresenceRefusal = { status: row.status };
  if (typeof row.code === 'string') out.code = row.code;
  if (typeof row.pointer === 'string') out.pointer = row.pointer;
  if (Array.isArray(row.keys))
    out.keys = row.keys.filter((key): key is string => typeof key === 'string');
  return out;
}

/** The two fields of the round an older server may refuse, by the pointer and keys of its answer. */
export type LegacyPresenceField = 'drag' | 'caretSeq';

export function legacyFieldOf(refusal: PresenceRefusal): LegacyPresenceField | null {
  if (refusal.status !== 400 || refusal.code !== 'unknown_field') return null;
  const pointer = refusal.pointer ?? '';
  const keys = refusal.keys ?? [];
  if (pointer === '/drag' || ((pointer === '/' || pointer === '') && keys.includes('drag')))
    return 'drag';
  if (
    pointer === '/selection/caret/seq' ||
    (pointer === '/selection/caret' && keys.includes('seq'))
  )
    return 'caretSeq';
  return null;
}

/**
 * The caret as the client reads and moves it (channel.ts `CaretState` plus the round's `seq`,
 * read structurally until R1's type lands).
 */
export type CaretView = {
  blockId: string;
  path: string;
  offset?: number;
  range?: [number, number];
  seq?: number;
};

/** The text splices of a mutation list that touch a caret's text, in order. */
export function splicesOn(
  mutations: readonly Mutation[],
  slideId: string | undefined,
  caret: Pick<CaretView, 'blockId' | 'path'>,
): Splice[] {
  return mutations.flatMap((mutation) =>
    mutation.op === 'text.splice' &&
    mutation.blockId === caret.blockId &&
    mutation.path === caret.path &&
    (slideId === undefined || mutation.slideId === slideId)
      ? [{ at: mutation.at, remove: mutation.remove, insert: mutation.insert }]
      : [],
  );
}

/**
 * A caret moved past splices that landed after it was taken (docs/REALTIME.md 3.5, row
 * `realtime.caret.offset-after-merge`): the offset and the range's two ends through the
 * schema's `shiftRange`, so a late frame never lands at offset 0 of a text that grew in front
 * of it (`audit-people.md` defect 4, `run2/04-r1-a-both-in-title.png`).
 */
export function shiftCaret(caret: CaretView, splices: readonly Splice[]): CaretView {
  if (splices.length === 0) return caret;
  let offset = caret.offset;
  let range = caret.range;
  for (const splice of splices) {
    if (offset !== undefined) offset = shiftPoint(offset, splice);
    if (range !== undefined)
      range =
        range[0] === range[1]
          ? [shiftPoint(range[0], splice), shiftPoint(range[1], splice)]
          : shiftRange(range, splice);
  }
  return {
    ...caret,
    ...(offset === undefined ? {} : { offset }),
    ...(range === undefined ? {} : { range }),
  };
}

/**
 * A collapsed caret moved by one splice: another author's insert at exactly the caret's offset
 * lands to the right of it and leaves the caret where it is (the caret sits at the end of its
 * owner's own text, and a later arrival at that point lands after it: room.ts admits the later
 * arrival on the right), so a word another person appends at the caret never pushes the caret
 * past itself (R2's memory tier run, caret round 2: B's caret after "delta" was pushed past A's
 * " charlie" to the text's end). Every other case is `shiftRange`'s.
 */
export function shiftPoint(offset: number, splice: Splice): number {
  if (splice.remove === 0 && splice.at === offset) return offset;
  return shiftRange([offset, offset], splice)[0];
}

/** A text the run rule tracks: the slide, the block and the Text path of a splice. */
type RunText = { slideId: string; blockId: string; path: string };

/**
 * The run ends of a tab (build/r1.md R1-R2h; channel.ts `runTieSide`): per text the tab typed
 * into, the offset right after its last insert there, in the local document's frame.
 */
export type RunEnds = Map<string, RunText & { end: number }>;

function runTextKey(text: RunText): string {
  return `${text.slideId}\u0000${text.blockId}\u0000${text.path}`;
}

/**
 * Moves the run ends past mutations applied in their frame and answers the run rule's
 * declaration for them. `own` mutations are this tab's: the first insert among them declares the
 * rule when it starts at its text's run end, and every insert sets its text's run end at the
 * insert's end. Every other splice moves a run end by `shiftPoint`, so another author's insert
 * exactly at the point leaves it (the point stays at the end of this tab's own text). A write
 * that rewrites a whole text drops that text's run end. A cover's conversion to a canvas, this
 * tab's or another person's, moves a field's run end to the block the canvas made of the field at
 * the same offset (conversion.ts `fieldRunsOnCanvas`): before this the tab's next letters on the
 * block declared nothing after another person's conversion landed, tied after a third person's
 * word at their point and left the word they continued (" ta2 ua tc2 uc22" for " ua2").
 */
export function advanceRunEnds(
  runEnds: RunEnds,
  mutations: readonly Mutation[],
  own: boolean,
): boolean {
  let run: boolean | undefined;
  for (const mutation of mutations) {
    if (mutation.op === 'text.splice') {
      const key = runTextKey(mutation);
      const row = runEnds.get(key);
      if (own && mutation.insert.length > 0) {
        if (run === undefined) run = row?.end === mutation.at;
        runEnds.set(key, {
          slideId: mutation.slideId,
          blockId: mutation.blockId,
          path: mutation.path,
          end: mutation.at + mutation.insert.length,
        });
        continue;
      }
      if (row !== undefined) row.end = shiftPoint(row.end, mutation);
      continue;
    }
    if (mutation.op === 'slide.replace')
      for (const [field, blockId] of canvasFieldBlocks(mutation.slide) ?? []) {
        const key = runTextKey({ slideId: mutation.slideId, blockId: field, path: `/${field}` });
        const row = runEnds.get(key);
        if (row === undefined) continue;
        runEnds.delete(key);
        const text = { slideId: mutation.slideId, blockId, path: '/text' };
        runEnds.set(runTextKey(text), { ...text, end: row.end });
      }
    for (const [key, row] of runEnds) {
      const probe: TextOp = {
        op: 'text.splice',
        slideId: row.slideId,
        blockId: row.blockId,
        path: row.path,
        at: 0,
        remove: 0,
        insert: '',
      };
      if (rewritesText(mutation, probe)) runEnds.delete(key);
    }
  }
  return run === true;
}

/** The slides a mutation list touches, for the change signal; deck level ops mark `all`. */
export function changedSlides(mutations: readonly Mutation[]): readonly string[] | 'all' {
  const ids = new Set<string>();
  for (const mutation of mutations) {
    if (!('slideId' in mutation)) {
      if (mutation.op === 'slide.insert') {
        ids.add(mutation.slide.id);
        continue;
      }
      return 'all';
    }
    ids.add(mutation.slideId);
  }
  return [...ids];
}

/** Moves mutations past a landed list (the transform of SPEC-3 3.5); null when nothing survives. */
export function transformPast(
  mutations: readonly Mutation[],
  landed: readonly Mutation[],
  transform: (mutation: Mutation, against: Mutation) => Mutation[],
): Mutation[] | null {
  let out: Mutation[] = [...mutations];
  for (const against of landed) {
    const next: Mutation[] = [];
    for (const mutation of out) {
      // the one rule of a whole Text rewrite, the admission's (hardening HR-RC#2, RUST-2)
      if (isTextOp(mutation) && rewritesText(against, mutation)) continue;
      next.push(...transform(mutation, against));
    }
    out = next;
    if (out.length === 0) return null;
  }
  return out;
}

/**
 * A pending op's mutations as the room will place them on the document they apply to (the
 * admission's cover rules, conversion.ts; build/r1.md R1-R2k): its conversion of a cover that is
 * a canvas of the same kind already yields (`yieldConcurrentConversion`), a conversion it keeps
 * carries the document's field text (`carryFieldText`), and its field runs on a cover that is a
 * canvas already address the block the field became (`fieldRunsOnCanvas` `retarget`). Every
 * other op passes unchanged. The op keeps its own mutations for the post; the admission applies
 * the same rules.
 */
export function placedOnDocument(
  mutations: readonly Mutation[],
  document: DeckDocument,
): Mutation[] {
  const kept = carryFieldText(yieldConcurrentConversion(mutations, [], document), document);
  const { retarget } = fieldRunsOnCanvas(kept, [], document);
  return kept.map(retarget);
}

/** The flush class of a mutation list: pos sets 50 ms, text ops 100 ms, anything else at once. */
export function flushClassOf(mutations: readonly Mutation[]): FlushClass {
  let cls: FlushClass = 'text';
  for (const mutation of mutations) {
    if (mutation.op === 'text.splice' || mutation.op === 'text.mark') continue;
    if (mutation.op === 'block.set' && mutation.path === '/pos') {
      cls = 'pos';
      continue;
    }
    return 'now';
  }
  return mutations.length === 0 ? 'now' : cls;
}

/** What `bridgePast` moves: a pending op, or an op of a queue an earlier tab saved. */
type Bridged = { kind: 'edit' | 'comment'; mutations?: Mutation[]; run?: true };

/**
 * Ops moved past an entry that landed in front of them (the remote path of `applyEntry`): each
 * op meets the entry in its own frame, the entry as it stands after the ops before it
 * (`bridged`, moved past each with the side that op leaves it, the inverse of the op's own side
 * in a tie). An op that declares the run rule keeps the left of an insert at its offset, as the
 * server places it (room-core.ts transformEntry); every other op lands after it. A cover's field
 * and the block a conversion made of it are one text on both sides (conversion.ts
 * fieldRunsOnCanvas; build/r1.md R1-R2k). `document` is the document the first op was written on
 * (the server's before the entry); each op is moved in place (HR-RC#9). Answers the ops kept, the
 * ops nothing of which survives, and the entry in the frame after the kept ops. Shared by the
 * live stream and the Apply of a saved queue (hardening HR-RC#5a), so both place ops by one rule.
 */
export function bridgePast<T extends Bridged>(
  ops: readonly T[],
  mutations: readonly Mutation[],
  document: DeckDocument,
  transform: (mutation: Mutation, against: Mutation, insertTie?: Side) => Mutation[],
): { kept: T[]; unplaceable: T[]; bridged: Mutation[] } {
  let bridged: Mutation[] = [...mutations];
  let running = document;
  const kept: T[] = [];
  const unplaceable: T[] = [];
  for (const op of ops) {
    if (op.kind !== 'edit' || op.mutations === undefined) {
      kept.push(op);
      continue;
    }
    const tie = runTieSide(op.run, 'right');
    const side: Side = tie === 'left' ? 'right' : 'left';
    const opMutations = op.mutations;
    const onCanvas = fieldRunsOnCanvas(
      opMutations,
      bridged.map((mutation) => ({ mutation })),
      running,
    ).read;
    const moved = transformPast(opMutations, bridged, (mutation, against) =>
      transform(onCanvas(mutation), onCanvas(against), tie),
    );
    if (moved === null) {
      unplaceable.push(op);
      continue;
    }
    bridged =
      transformPast(bridged, opMutations, (mutation, against) =>
        transform(onCanvas(mutation), onCanvas(against), side),
      ) ?? [];
    // the next op was written on this one, before the entry: its document carries this op
    try {
      running = applyMutations(running, placedOnDocument(opMutations, running)).document;
    } catch {
      // an op its caller returns to its author: the next ops read the document without it
    }
    op.mutations = moved;
    kept.push(op);
  }
  return { kept, unplaceable, bridged };
}

export function createRoomClient(options: RoomClientOptions): RoomClient {
  const { deckId, transport } = options;
  const now = options.now ?? (() => Date.now());
  const timers = options.timers ?? {
    setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
    clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  const transform = options.transform ?? defaultTransform;
  let server: DeckDocument = options.document;
  let local: DeckDocument = options.document;
  let seq = options.seq;
  let revision = options.document.deck.revision;
  let pending: PendingOp[] = [];
  let retained: RetainedOp[] = [];
  /* the run ends of this tab's own texts (advanceRunEnds; build/r1.md R1-R2h): dropped at a
     resync and at a refusal, whose re-fold moves the local frame in ways no splice names */
  const runEnds: RunEnds = new Map();
  const recent: Entry[] = [];
  /**
   * The entries between a saved queue's position and the position this page loaded at, by seq
   * (hardening HR-RC#5a): the first stream open asks from the oldest such position, and Apply
   * moves the queue's ops past these and the entries the page applied since (`recent`).
   */
  const backlog = new Map<number, Entry[]>();
  let backlogFrom: number | null = null;
  const loadedAt = options.seq;
  /**
   * The entries buffered ahead of the position, by seq. A list per seq, because the blob tier
   * commits one ops POST as one revision and gives every entry of the batch that revision as its
   * seq (blob.ts `append`; hotfix 2 cause A2), so two entries at one seq are siblings, not
   * duplicates.
   */
  const incoming = new Map<number, Entry[]>();
  /** the op ids applied at the current position, so a duplicate delivery of a sibling is dropped */
  const appliedAtSeq = new Set<string>();
  let clientId: string | null = null;
  const myClientIds = new Set<string>();
  let counter = 0;
  let clock = 0;
  let role: Role | null = null;
  let editing = 0;
  let overCeiling = false;
  let connected = false;
  let offline = false;
  let resending = false;
  let storeDegraded = false;
  let streamDown = false;
  /** The browser's own word on the network (item 100): offline at once, on the event, not on the next failed POST. */
  const browserOffline = (): boolean =>
    typeof navigator !== 'undefined' && navigator.onLine === false;
  /**
   * Whether the server's binding of `clientId` stands: true from a hello, false after the ops
   * route answered `client_unbound` (a long sleep, a lapsed TTL), when the ops wait for the
   * reopen's hello. `connected` no longer gates a flush (C3-F1: a tab whose stream was refused
   * posted nothing and read Saving for a minute), so this is the one gate left besides the id.
   */
  let bound = false;
  /** the reopen ladder of the stream: 500 ms doubling to BACKOFF_MAX_MS, reset by a hello */
  let streamBackoff = 0;
  /** the last stream ended before its hello with "reopen at once" */
  let reopenedAtOnce = false;
  /** a flush found ops it had to hold for the stream (HR-RC#9): the next drained entry flushes again */
  let flushHeld = false;
  /** the stream opens so far, the open of the stream in use, and the open whose hello came last (HR-RC#9) */
  let opens = 0;
  let streamOpen = 0;
  let helloOpen = 0;
  /** the position the stream whose hello is being read was opened at (HR-RC#9, the stale hello) */
  let helloSince = options.seq;
  let reopenTimer: unknown;
  /**
   * The resend's hold after the browser's `online` event (docs/archive/rounds/SYNC.md 3.7; the polish round's
   * sync fix round 3): the stream reopens at once and the pending ops wait for its hello, so the
   * replay of what landed while the browser was off transforms them before they go and the
   * resend carries the shifted offset at the caught up base. Released by the hello, by a reopen
   * that failed (the ops post while the stream waits for a slot, C3-F1) and by the cap.
   */
  let holdingForHello = false;
  let holdTimer: unknown;
  /** the wait for the stream to fill a gap under a buffered entry (GAP_REOPEN_MS) */
  let gapTimer: unknown;
  /** the ops of the POST in flight, which a hello leaves in flight (their answer settles them) */
  let inflightBatch: readonly PendingOp[] | null = null;
  /** the head the last hello named; a resync moves the position here */
  let helloSeq = options.seq;
  /**
   * Whether this client has caught the stream up to the head the last hello named (SPEC-3 3.6;
   * VERIFICATION-3 finding 33). A freshly opened page whose document is a revision behind the
   * stream (a write landed just before it opened) holds its first flush until the replay has
   * drained, so the first write is transformed against what landed and never sent on a base the
   * server would have to resync. The keystrokes are applied locally and stay pending meanwhile,
   * so nothing is lost; a reconnect that names a head ahead of this client's position gates the
   * flush again until the replay is drained.
   */
  let caughtUp = false;
  let tier: RealtimeTier = options.tier ?? 'memory';
  /** the object the last `room` frame named (the `do` tier), for `SyncStatus.room` */
  let roomObject: RoomObjectFacts | null = null;
  /** the committed seq (SyncStatus.covered): the hello's, then each checkpoint's toSeq */
  let covered: number | null = null;
  /**
   * The tier the last hello named (build/r1.md R1-R2a; docs/REALTIME.md 3.7, 3.8): a hello of
   * another tier means the stream position is a number of the other tier (a stream seq against a
   * store revision after the hand off from do to blob, or the reverse on the hand back or a
   * rollback), and a replay against it must not be applied; the tab reloads at the hello's
   * revision instead. Null before the first hello, so the first hello sets the tier and nothing
   * more.
   */
  let helloTier: RealtimeTier | null = null;
  let stream: StreamHandle | null = null;
  let flushTimer: unknown;
  let flushAt = Number.POSITIVE_INFINITY;
  let posting: Promise<void> | null = null;
  let backoff = 0;
  /**
   * When the first of the ops POSTs answered 404 in a row was answered (NOT_FOUND_RETRY_MS),
   * null after an answer that is not one; a `hasStoredDeck` that answers the deck is there
   * starts the window again
   */
  let notFoundSince: number | null = null;
  let stopped = false;
  /**
   * The POSTs of this client on the blob tier whose commit may reach this tab as a store echo
   * before, or instead of, their answer: the one in flight and every one whose answer was lost
   * (the transport threw at the 30 s deadline, a dropped connection, a 5xx). Each carries its
   * base and the fold of its mutations as the blob channel commits them (blob.ts `append` folds
   * a POST's entries with `foldMutation`). On the blob tier a record carries `clientId: 'store'`
   * and no client op id, so before this an echo of the tab's own write was taken for another
   * author's: the pending ops moved past their own content, the fold applied them a second time
   * and the resend committed them a second time (the focus round, cycle 3, VERIFICATION C2-F24: a
   * doubled word after a stalled save); and an echo arriving while the POST was still in flight
   * doubled the text until the answer landed (cycle 3 fix round, C3-F1). `settleOwnEcho` reads
   * an echo against these records and acknowledges the ops instead. An answered POST leaves the
   * list; a resync clears it.
   */
  type PostedBatch = { base: number; opIds: string[]; folded: string; answered: boolean };
  let posted: PostedBatch[] = [];
  let roster: StampedRosterEntry[] = [];
  /** the round's fields an older server refused; stripped from every later presence body (R2-R4) */
  const legacyPresenceFields = new Set<LegacyPresenceField>();
  let presence: Omit<PresencePost, 'clientId' | 'clock'> = { pointerOn: false, presenting: false };
  let presenceClock = 0;
  let presenceTimer: unknown;
  let presenceDirty = false;
  let heartbeatTimer: unknown;
  /** the last pointer, selection or slide move, for the heartbeat's cadence (docs/archive/rounds/SYNC.md 3.10) */
  let lastMovedAt = now();
  /** whether the armed heartbeat is the quiet one, so a move can bring the cadence back */
  let heartbeatQuiet = false;
  const rejects: (Rejected & { mutations?: Mutation[] })[] = [];
  const persistKey = (): string => pendingKey(deckId, clientId ?? 'unbound');

  const status = (): SyncStatus => ({
    seq,
    revision,
    pending: pending.length,
    retained: retained.length,
    tier,
    transport: transport.kind?.() ?? 'sse',
    ...(roomObject === null ? {} : { room: roomObject }),
    covered,
    connected,
    offline,
    resending,
    storeDegraded,
    streamDown,
    clientId,
    role,
    editing,
    overCeiling,
  });

  /** Apply's waits for the stream to reach the head the last hello named (HR-RC#5a). */
  const caughtUpWaiters: (() => void)[] = [];
  const wakeCaughtUp = (): void => {
    if (caughtUp) for (const wake of caughtUpWaiters.splice(0)) wake();
  };
  const whenCaughtUp = (): Promise<void> =>
    caughtUp && connected
      ? Promise.resolve()
      : new Promise<void>((resolve) => caughtUpWaiters.push(resolve));

  const emitStatus = (): void => {
    options.onStatus?.(status());
    wakeCaughtUp();
  };

  const emitChange = (
    document: DeckDocument,
    changed: readonly string[] | 'all',
    reason: ChangeReason,
  ): void => {
    local = document;
    options.onChange({ document, changed, reason });
  };

  /** Persists pending and retained ops (SPEC-3 0.7); a memory store when the page has none. */
  const persist = (): void => {
    const store = options.pendingStore;
    if (store === undefined) return;
    const entries: PersistedOp[] = [
      ...retained.map((op) => ({
        opId: op.opId,
        kind: 'edit' as const,
        ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        seq: op.seq,
      })),
      ...pending.map((op) => ({
        opId: op.opId,
        kind: op.kind,
        ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        ...(op.comment === undefined
          ? {}
          : { comment: op.comment as unknown as Record<string, unknown> }),
        ...(op.note === undefined ? {} : { note: op.note }),
        ...(op.run === true ? { run: true as const } : {}),
      })),
    ];
    const queue: PersistedQueue = {
      key: persistKey(),
      deckId,
      clientId: clientId ?? 'unbound',
      savedAt: new Date(now()).toISOString(),
      entries,
      // the position the pending entries were written on, so an Apply moves them past what
      // landed since (HR-RC#5a)
      position: seq,
      tier,
    };
    void store.save(queue).catch(() => undefined);
  };

  /**
   * The bytes the saved queue holds, by the mutations of every pending and retained op (cached
   * per mutation list) and a fixed share per entry (HR-RC#5d). The store keeps 1 MB and keeps every
   * pending op; a change past it is refused (QUEUE_FULL_SENTENCE).
   */
  const sizes = new WeakMap<object, number>();
  const sizeOf = (value: Mutation[] | CommentOp | undefined): number => {
    if (value === undefined) return QUEUE_ENTRY_BYTES;
    const known = sizes.get(value);
    if (known !== undefined) return known;
    const bytes = bytesOf(value) + QUEUE_ENTRY_BYTES;
    sizes.set(value, bytes);
    return bytes;
  };
  const queueBytes = (): number =>
    retained.reduce((sum, op) => sum + sizeOf(op.mutations), 0) +
    pending.reduce((sum, op) => sum + sizeOf(op.kind === 'edit' ? op.mutations : op.comment), 0);

  /**
   * The pending ops after one of them was refused (docs/FOCUS.md rank 13): every op recorded
   * after it moves past the refused op's inverse, as if a remote undo had landed, so a burst
   * typed on a text that carried the refused insertion is neither refused for an offset the
   * server never reached ("text.splice: 10 plus 0 is outside a text of 7 characters", audit-text
   * row 21) nor folded at the wrong place; an op that cannot move is returned to its author.
   * Pure over `pending`; the caller folds afterwards.
   */
  const rebasePast = (refused: PendingOp | undefined): void => {
    if (refused?.inverse === undefined || refused.inverse.length === 0) return;
    const next: PendingOp[] = [];
    for (const op of pending) {
      if (op.kind !== 'edit' || op.mutations === undefined || op.at <= refused.at) {
        next.push(op);
        continue;
      }
      const moved = transformPast(op.mutations, refused.inverse, transform);
      if (moved === null) {
        options.onUnplaceable?.(op);
        const rejected: Rejected = {
          opId: op.opId,
          reason: 'stale',
          message: UNPLACEABLE_SENTENCE,
        };
        rejects.push({ ...rejected, mutations: op.mutations });
        op.settle?.({ rejected });
        continue;
      }
      // moved in place: the op stays the one its POST's batch holds (HR-RC#9, `applyEntry`)
      op.mutations = moved;
      next.push(op);
    }
    pending = next;
  };

  /** The local document from the server document and the pending ops; an op that no longer applies is returned to its author, and the ops after it move past it. */
  const fold = (): { document: DeckDocument; changed: readonly string[] | 'all' } => {
    let document = server;
    const kept: PendingOp[] = [];
    let changed: readonly string[] | 'all' = [];
    const touched = new Set<string>();
    const queue = [...pending];
    while (queue.length > 0) {
      const op = queue.shift() as PendingOp;
      if (op.kind !== 'edit' || op.mutations === undefined) {
        kept.push(op);
        continue;
      }
      try {
        // the cover rules the admission applies (conversion.ts; build/r1.md R1-R2k): a tab's own
        // conversion of a cover another person converted first draws the room's slide, a kept
        // one draws the words that landed since the tab measured it, and its words land on the
        // block the field became
        document = applyMutations(document, placedOnDocument(op.mutations, document)).document;
        kept.push(op);
        const slides = changedSlides(op.mutations);
        if (slides === 'all') changed = 'all';
        else for (const id of slides) touched.add(id);
      } catch {
        options.onUnplaceable?.(op);
        const rejected: Rejected = {
          opId: op.opId,
          reason: 'stale',
          message: UNPLACEABLE_SENTENCE,
        };
        rejects.push({ ...rejected, mutations: op.mutations });
        op.settle?.({ rejected });
        changed = 'all';
        runEnds.clear();
        // the ops after it were recorded on a text that carried it: they move past its inverse
        pending = queue;
        rebasePast(op);
        queue.splice(0, queue.length, ...pending);
      }
    }
    pending = kept;
    return { document, changed: changed === 'all' ? 'all' : [...touched] };
  };

  const remember = (entry: Entry): void => {
    recent.push(entry);
    if (recent.length > RECENT_ENTRIES) recent.splice(0, recent.length - RECENT_ENTRIES);
  };
  /**
   * Another author's entry as this tab placed it (hardening HR-RC#1, RELIABILITY-3): the entry's
   * mutations moved past the pending ops it met, with each op's tie (`bridged` in `applyEntry`).
   * Undo moves an inverse past these, never past the entry as the room wrote it: the room placed
   * a run of this tab's to the left of another person's insert at the same offset, and the
   * room's copy of that insert, at the offset, moved the undo of the run onto the other person's
   * word (the two typers verifier, F3: A's undo removed B's " tb2" and kept A's " ta2"; 115 of
   * 300 undo orders). Keyed by the entry `recent` holds, so it leaves with it.
   */
  const placed = new WeakMap<Entry, readonly Mutation[]>();

  /**
   * The op ids of this tab that were acknowledged (from an answer, an echo's `covers`, the
   * replay or the resync read), the newest RECENT_ENTRIES of them: a record's echo whose every
   * op is here repeats content the document holds, whatever order the answer, the echo and the
   * checkpoint frame arrived in (docs/archive/rounds/SYNC.md 3.2, invariant 4).
   */
  const settledOps = new Set<string>();
  const noteSettled = (opId: string): void => {
    if (settledOps.has(opId)) settledOps.delete(opId);
    settledOps.add(opId);
    if (settledOps.size > RECENT_ENTRIES) {
      const oldest = settledOps.values().next().value;
      if (oldest !== undefined) settledOps.delete(oldest);
    }
  };

  /** True for an entry of this tab's own: its client id is one of the tab's, or its `covers` name an op the tab minted. */
  const ownEntry = (entry: Entry): boolean =>
    myClientIds.has(entry.clientId) ||
    coversOf(entry).some((id) => myClientIds.has(clientOfOpId(id)));

  /** The fold of a batch's edit mutations, as the blob channel commits one POST (blob.ts `append`). */
  const foldOf = (batch: readonly PendingOp[]): string => {
    const folded: RoomMutation[] = [];
    for (const op of batch) {
      if (op.kind !== 'edit') continue;
      for (const mutation of op.mutations ?? []) foldMutation(folded, mutation);
    }
    return JSON.stringify(folded);
  };

  /**
   * The pending ops an entry acknowledges, taken out of the pending set and settled at the
   * entry's seq (retained until a checkpoint covers them): the ops the entry's `covers` names,
   * and the op the entry's own id names when the entry is this tab's. The POST records those
   * ops rode leave the echo list. Answers the ops it settled, none when the entry names nothing
   * of this tab's.
   */
  const acknowledge = (entry: Entry): PendingOp[] => {
    const covers = coversOf(entry);
    const own = pending.filter(
      (op) =>
        covers.includes(op.opId) || (myClientIds.has(entry.clientId) && op.opId === entry.opId),
    );
    if (own.length === 0) return own;
    const ids = new Set(own.map((op) => op.opId));
    posted = posted.filter((row) => !row.opIds.some((id) => ids.has(id)));
    pending = pending.filter((op) => !ids.has(op.opId));
    for (const id of covers) noteSettled(id);
    for (const op of own) {
      op.settle?.({ seq: entry.seq });
      noteSettled(op.opId);
      if (op.kind === 'edit' && !retained.some((row) => row.opId === op.opId)) {
        retained.push({
          opId: op.opId,
          seq: entry.seq,
          ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        });
      }
    }
    return own;
  };

  /**
   * An echo that is the commit of one of this client's own POSTs, told by id (docs/archive/rounds/SYNC.md 3.2,
   * invariant 4): its `covers` names ops still pending here, so they are acknowledged at the
   * echo's seq, the server document takes the record's folded mutations once (unless it holds
   * that revision already, after a resync), and nothing is resent. The answer of the POST, when
   * it comes, finds its ops settled and repeats nothing (`take`). False when the echo names
   * nothing pending here, which leaves it to the byte match or to the remote path.
   */
  const settleByCovers = (entry: Entry): boolean => {
    if (coversOf(entry).length === 0) return false;
    const own = acknowledge(entry);
    if (own.length === 0) return false;
    if (!(tier === 'blob' && entry.seq <= server.deck.revision)) {
      try {
        server = applyMutations(server, entry.mutations ?? [], { now: entry.at }).document;
      } catch {
        scheduleResync(Math.max(entry.seq, revision));
      }
    }
    const refolded = fold();
    emitChange(refolded.document, 'all', 'ack');
    options.onEvent?.({ type: 'op', entry });
    persist();
    emitStatus();
    return true;
  };

  /**
   * A store echo that is the commit of one of this client's own POSTs (in flight or lost), told
   * by content: its base at or above the POST's and its mutations the POST's fold, byte for
   * byte. The fallback for a record written without an origin (a server from before the sync
   * round; docs/archive/rounds/SYNC.md 3.2): a record that names its origin settles by id in `settleByCovers`
   * and never here, so an equal fold from another tab is never taken for this tab's. The ops of
   * that POST still pending are acknowledged at the echo's seq, the server document takes the
   * echo once, and nothing is resent; the answer of the POST, when it comes, finds its ops
   * settled and repeats nothing (`held`). False for any other echo.
   */
  const settleOwnEcho = (entry: Entry): boolean => {
    if (tier !== 'blob' || posted.length === 0 || coversOf(entry).length > 0) return false;
    const folded = JSON.stringify(entry.mutations ?? []);
    const batch = posted.find(
      (row) => !row.answered && entry.rev >= row.base && row.folded === folded,
    );
    if (batch === undefined) return false;
    batch.answered = true;
    posted = posted.filter((row) => row !== batch);
    const own = pending.filter((op) => batch.opIds.includes(op.opId));
    pending = pending.filter((op) => !own.includes(op));
    for (const op of own) {
      op.settle?.({ seq: entry.seq });
      noteSettled(op.opId);
      if (!retained.some((row) => row.opId === op.opId)) {
        retained.push({
          opId: op.opId,
          seq: entry.seq,
          ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        });
      }
    }
    try {
      server = applyMutations(server, entry.mutations ?? [], { now: entry.at }).document;
    } catch {
      scheduleResync(Math.max(entry.seq, revision));
    }
    const refolded = fold();
    emitChange(refolded.document, 'all', 'ack');
    options.onEvent?.({ type: 'op', entry });
    persist();
    emitStatus();
    return true;
  };

  /**
   * An entry at or behind the position that names ops of this tab's (the answer of a resent
   * POST, which the server replays with the seq its first admission made, VERIFICATION C3-F1;
   * the record's echo through `covers` after the answer settled the ops; docs/archive/rounds/SYNC.md 3.2): the
   * ops it names are acknowledged and leave the pending set. The document holds their content
   * already, through the entry applied at that seq, the echo, or the resync that brought the
   * revision in, so nothing is applied again. Before this such an entry was dropped as a
   * duplicate of the position and its op stayed pending and in flight for good: the title row
   * read Saving with the tab and the server at one revision (the stall of C2-F24 and C3-F1 on
   * the blob tier).
   */
  const settleBehind = (entry: Entry): void => {
    const own = acknowledge(entry);
    if (own.length === 0) return;
    const folded = fold();
    emitChange(folded.document, 'all', 'ack');
    persist();
    emitStatus();
  };

  /** A record's echo (the store's copy of a commit): the follower's fixed client id, or an entry that names the ops it folded. */
  const isRecordEcho = (entry: Entry): boolean =>
    entry.clientId === 'store' || coversOf(entry).length > 0;

  // -------------------------------------------------------------------------------------------
  // The remote carets (docs/REALTIME.md 3.5; the realtime round, R2)

  /** The client an entry was written by: its own id, or the id its `covers` were minted under on the blob tier. */
  const authorOf = (entry: Entry): string => {
    const covers = coversOf(entry);
    return covers.length > 0 && covers[0] !== undefined ? clientOfOpId(covers[0]) : entry.clientId;
  };

  /** A row with its caret replaced; the caret is built as a variable so the extra `seq` rides past the channel's type. */
  const withCaret = (row: StampedRosterEntry, caret: CaretView): StampedRosterEntry => {
    if (row.selection === undefined) return row;
    const placed: RosterEntry['selection'] = {
      ...row.selection,
      caret: caret as NonNullable<RosterEntry['selection']>['caret'],
    };
    return { ...row, selection: placed };
  };

  /**
   * A row's stamp (`StampedRosterEntry`): the moment its client owned state last changed, kept
   * from the row it replaces when nothing but the clock or the caret's `seq` moved.
   */
  const stampRow = (
    state: RosterEntry,
    previous: StampedRosterEntry | undefined,
  ): StampedRosterEntry => {
    const kept = previous === undefined ? undefined : receivedAtOf(previous);
    const changed = presenceStateChanged(previous, state);
    return {
      ...state,
      receivedAt: changed || kept === undefined ? new Date(now()).toISOString() : kept,
    };
  };

  /**
   * A received caret placed in this tab's frame: moved from its `seq` past every later entry of
   * another author that touches its text (over the recent log), then past this tab's own pending
   * splices on that text (applied to the document the caret is measured in and not yet in the
   * stream), and stamped with the position it is now valid at. A caret without `seq` (an older
   * client) is drawn where it says.
   */
  const placeCaret = (row: StampedRosterEntry): StampedRosterEntry => {
    const caret = row.selection?.caret as CaretView | undefined;
    if (caret === undefined) return row;
    const from = caretSeqOf(caret);
    if (from === null) return row;
    const landed = recent
      .filter(
        (entry) => entry.seq > from && entry.kind === 'edit' && authorOf(entry) !== row.clientId,
      )
      .flatMap((entry) => splicesOn(entry.mutations ?? [], row.slideId, caret));
    const own = pending.flatMap((op) =>
      op.kind === 'edit' ? splicesOn(op.mutations ?? [], row.slideId, caret) : [],
    );
    const moved: CaretView = {
      ...shiftCaret(caret, [...landed, ...own]),
      seq: Math.max(from, seq),
    };
    return withCaret(row, moved);
  };

  /** Publishes a row the client moved on its own (a caret shifted), as a presence event with the row's clock. */
  const announceRows = (rows: readonly StampedRosterEntry[]): void => {
    for (const row of rows)
      options.onEvent?.({ type: 'presence', clientId: row.clientId, clock: row.clock, state: row });
  };

  /**
   * An entry of another author landed: every other row's caret on a text it spliced moves past
   * it and the row goes out again, so the drawn caret follows the text as it grows (3.5). The
   * author's own caret already reflects its own text; a caret taken at or above the entry's
   * position reflects it too.
   */
  const shiftRosterCarets = (entry: Entry): void => {
    if (entry.kind !== 'edit' || roster.length === 0) return;
    const mutations = entry.mutations ?? [];
    if (!mutations.some((mutation) => mutation.op === 'text.splice')) return;
    const author = authorOf(entry);
    const changed: StampedRosterEntry[] = [];
    roster = roster.map((row) => {
      if (row.clientId === author) return row;
      const caret = row.selection?.caret as CaretView | undefined;
      if (caret === undefined) return row;
      const from = caretSeqOf(caret);
      if (from === null || from >= entry.seq) return row;
      const splices = splicesOn(mutations, row.slideId, caret);
      const moved: CaretView = { ...shiftCaret(caret, splices), seq: entry.seq };
      const next = withCaret(row, moved);
      if (splices.length > 0) changed.push(next);
      return next;
    });
    announceRows(changed);
  };

  /**
   * This tab applied mutations of its own: the other rows' carets on the texts it spliced move
   * past them now, since the document they are measured in holds the change; the echo of these
   * mutations is this tab's own and skips the carets (`applyEntry`).
   */
  const shiftRosterCaretsPast = (mutations: readonly Mutation[]): void => {
    if (roster.length === 0 || !mutations.some((mutation) => mutation.op === 'text.splice')) return;
    const changed: StampedRosterEntry[] = [];
    roster = roster.map((row) => {
      if (myClientIds.has(row.clientId)) return row;
      const caret = row.selection?.caret as CaretView | undefined;
      if (caret === undefined || caretSeqOf(caret) === null) return row;
      const splices = splicesOn(mutations, row.slideId, caret);
      if (splices.length === 0) return row;
      const next = withCaret(row, shiftCaret(caret, splices));
      changed.push(next);
      return next;
    });
    announceRows(changed);
  };

  /** One admitted entry in stream order. */
  const applyEntry = (entry: Entry): void => {
    if (entry.seq !== seq) appliedAtSeq.clear();
    seq = entry.seq;
    appliedAtSeq.add(entry.opId);
    remember(entry);
    const mine = myClientIds.has(entry.clientId);
    if (entry.kind === 'comment') {
      if (mine) {
        pending.find((op) => op.opId === entry.opId)?.settle?.({ seq: entry.seq });
        pending = pending.filter((op) => op.opId !== entry.opId);
        noteSettled(entry.opId);
      }
      options.onEvent?.({ type: 'op', entry });
      persist();
      emitStatus();
      return;
    }
    const mutations = entry.mutations ?? [];
    const covers = coversOf(entry);
    // a record's echo whose every op this tab settled already (from the answer, an earlier echo
    // or the resync read): its content is in the document, so it repeats nothing (docs/archive/rounds/SYNC.md
    // 3.2; the position moved above)
    if (covers.length > 0 && covers.every((id) => settledOps.has(id))) return;
    // the echo of this tab's own POST, told by the op ids the record folded (docs/archive/rounds/SYNC.md 3.2)
    if (settleByCovers(entry)) return;
    // a store entry (the follower's copy of a record) that the document holds already is skipped
    if (isRecordEcho(entry) && entry.rev < server.deck.revision) return;
    if (entry.clientId === 'store' && settleOwnEcho(entry)) return;
    if (mine && covers.length === 0) {
      const own = pending.find((op) => op.opId === entry.opId);
      // acknowledged before this entry arrived (the store echo of its POST, settleOwnEcho, or a
      // record's covers): its content is in the server document already
      const acknowledged =
        own === undefined &&
        (settledOps.has(entry.opId) || retained.some((row) => row.opId === entry.opId));
      pending = pending.filter((op) => op.opId !== entry.opId);
      own?.settle?.({ seq: entry.seq });
      noteSettled(entry.opId);
      if (!retained.some((row) => row.opId === entry.opId))
        retained.push({ opId: entry.opId, seq: entry.seq, mutations });
      // on the blob tier the seq is the revision the record made: an entry at or under the
      // revision the server document already holds (a resent POST answered with its first
      // admission after a resync brought that revision in), or one acknowledged from its echo,
      // is in the document, and applying it again would double it
      const held = tier === 'blob' && (entry.seq <= server.deck.revision || acknowledged);
      let next: DeckDocument;
      try {
        next = held ? server : applyMutations(server, mutations, { now: entry.at }).document;
      } catch {
        next = server;
      }
      server = next;
      // the fast path: the admitted form equals the pending one and it was first in line
      if (
        own !== undefined &&
        pending.length === 0 &&
        JSON.stringify(own.mutations) === JSON.stringify(mutations)
      ) {
        local = { deck: { ...local.deck, updatedAt: server.deck.updatedAt }, slides: local.slides };
        persist();
        emitStatus();
        return;
      }
      const folded = fold();
      emitChange(folded.document, 'all', 'ack');
      persist();
      emitStatus();
      return;
    }
    // another author's op: the pending text ops move past it, then the local document re-derives.
    // Each pending op meets the entry in its own frame: the entry as it stands after the pending
    // ops before it (`bridged`, moved past each with the side that op leaves it, the inverse of
    // the op's own side in a tie). Before this every pending op was moved past the entry as the
    // server wrote it, and an op that continued an earlier pending op's insert was pushed past
    // another person's word that landed at the earlier op's point (" ua" then "1" read
    // " ua tb1 u1": realtime.title.two-typers; the realtime round's fix round 3). The run ends
    // follow the entry into the local frame.
    // the ops are moved in place, never copied (hardening HR-RC#9, RELIABILITY-2's residual R):
    // the POST in flight holds each in its batch, and a POST whose answer was lost marks its
    // batch's ops unsent for the resend. A copy kept `inflight` for good, so the resend left the
    // op out and the next op went alone on a base below the op's admission, where the room moved
    // it past the op's own letters (" ua2" refused as outside the text, seeds 10001 to 10004)
    const { kept, unplaceable, bridged } = bridgePast(pending, mutations, server, transform);
    for (const op of unplaceable) {
      runEnds.clear();
      options.onUnplaceable?.(op);
      const rejected: Rejected = { opId: op.opId, reason: 'stale' };
      rejects.push({
        ...rejected,
        ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
      });
      op.settle?.({ rejected });
    }
    const next = kept;
    advanceRunEnds(runEnds, bridged, false);
    placed.set(entry, bridged);
    pending = next;
    try {
      server = applyMutations(server, mutations, { now: entry.at }).document;
    } catch {
      // an entry this copy cannot apply (a store record whose mutations need the version log, a
      // restore; an entry on a document this copy never reached): the server document is ahead
      // of this copy, so the tab reloads at the entry's position, which on the blob tier is the
      // revision the record made. Before this the catch trusted a resync that never came: the
      // checkpoint frame after the entry moved the revision and the document stayed the one from
      // before the entry (VERIFICATION F-versions, "restore changed the deck false")
      scheduleResync(tier === 'blob' ? Math.max(entry.seq, revision) : revision);
    }
    // the other people's carets on the texts this entry spliced follow it (docs/REALTIME.md 3.5)
    shiftRosterCarets(entry);
    const folded = fold();
    const changed = changedSlides(mutations);
    emitChange(
      folded.document,
      changed === 'all' || folded.changed === 'all'
        ? 'all'
        : [...new Set([...changed, ...folded.changed])],
      'remote',
    );
    options.onRemoteApplied?.(entry, bridged);
    options.onEvent?.({ type: 'op', entry });
    persist();
    emitStatus();
  };

  /** The replay has reached the head the last hello named: the first flush may go (finding 33). */
  const noteCaughtUp = (): void => {
    if (caughtUp || seq < helloSeq) return;
    caughtUp = true;
    wakeCaughtUp();
    if (pending.some((op) => !op.inflight)) scheduleFlush('now');
  };

  /**
   * The resend waits for the reopened stream's hello (docs/archive/rounds/SYNC.md 3.7): armed by the browser's
   * `online` event while the stream is down, released by the hello (onEvent), by a reopen that
   * failed (reopenStream) or by RECONNECT_HOLD_MAX_MS, whichever comes first.
   */
  const holdForHello = (): void => {
    if (holdingForHello) return;
    holdingForHello = true;
    caughtUp = false;
    if (holdTimer !== undefined) timers.clearTimeout(holdTimer);
    holdTimer = timers.setTimeout(() => {
      holdTimer = undefined;
      releaseHold();
    }, RECONNECT_HOLD_MAX_MS);
  };
  const releaseHold = (): void => {
    if (!holdingForHello) return;
    holdingForHello = false;
    if (holdTimer !== undefined) timers.clearTimeout(holdTimer);
    holdTimer = undefined;
    caughtUp = true;
    if (pending.some((op) => !op.inflight)) scheduleFlush('now');
  };

  /**
   * An entry at the position. A record's echo (the batch was applied from its entries, or the
   * echo itself was), an applied sibling, or an op of this tab's acknowledged already repeats
   * nothing and settles what it still names (`settleBehind`); another sibling of the batch the
   * blob tier committed as one revision (hotfix 2 cause A2) applies.
   */
  const takeAtPosition = (entry: Entry): void => {
    if (
      isRecordEcho(entry) ||
      appliedAtSeq.has(entry.opId) ||
      settledOps.has(entry.opId) ||
      retained.some((row) => row.opId === entry.opId)
    ) {
      settleBehind(entry);
      return;
    }
    applyEntry(entry);
  };

  /**
   * Drains the contiguous entries buffered by seq, every sibling of a seq in arrival order: the
   * first moves the position and applies (a record's echo included, when it is what carries the
   * revision), the rest are taken at the position, so an echo buffered beside the answer's own
   * entries above a gap never applies the batch a second time (docs/archive/rounds/SYNC.md 3.2).
   */
  const drain = (): void => {
    for (;;) {
      const next = incoming.get(seq + 1);
      if (next === undefined) break;
      incoming.delete(seq + 1);
      const [first, ...rest] = next;
      if (first !== undefined) applyEntry(first);
      for (const entry of rest) takeAtPosition(entry);
    }
    // anything below the seq is a duplicate
    for (const key of [...incoming.keys()]) if (key <= seq) incoming.delete(key);
    // the stream brought what a held flush waited for (HR-RC#9)
    if (flushHeld) {
      flushHeld = false;
      scheduleFlush('now');
    }
    noteCaughtUp();
    watchGap();
  };

  /**
   * The gap watch (GAP_REOPEN_MS): an entry buffered above the position waits for the stream to
   * deliver what sits between; when nothing has for GAP_REOPEN_MS the stream is not delivering
   * (its instance stopped announcing, or it is refused and the reopen is on its way), and the
   * client reopens it so the replay from the position fills the gap. Armed when a gap appears,
   * moved on every advance of the position, cleared when the buffer empties; a stream already
   * down has its reopen scheduled and is left to it.
   */
  const watchGap = (): void => {
    if (incoming.size === 0) {
      if (gapTimer !== undefined) timers.clearTimeout(gapTimer);
      gapTimer = undefined;
      return;
    }
    if (gapTimer !== undefined) timers.clearTimeout(gapTimer);
    gapTimer = timers.setTimeout(() => {
      gapTimer = undefined;
      if (stopped || incoming.size === 0) return;
      if (connected && !streamDown) reopenStream({ message: 'the stream fell behind the room' });
    }, GAP_REOPEN_MS);
  };

  /**
   * One entry off the wire (the stream or an ops POST answer). Below the position it is a
   * duplicate that may still name ops of this tab's (a resent POST's answer, an echo's
   * `covers`), which `settleBehind` acknowledges. At the position it is a sibling of a batch the
   * blob tier committed as one revision (hotfix 2 cause A2) and is applied unless its op id was
   * applied already; a record's echo (`clientId: 'store'` or an entry with `covers`, the
   * record's folded mutations) at the position repeats what the batch's entries already carried
   * and settles what it still names. Above the position it is buffered by seq.
   */
  const take = (entry: Entry): void => {
    // an entry under the page's own position, read for a saved queue's Apply (HR-RC#5a)
    // the page's document holds it already, so it is kept and never applied
    if (backlogFrom !== null && entry.seq > backlogFrom && entry.seq <= loadedAt) {
      const rows = backlog.get(entry.seq) ?? [];
      if (!rows.some((row) => row.opId === entry.opId)) backlog.set(entry.seq, [...rows, entry]);
      settleBehind(entry);
      return;
    }
    if (entry.seq < seq) {
      settleBehind(entry);
      return;
    }
    if (entry.seq === seq) {
      takeAtPosition(entry);
      return;
    }
    const siblings = incoming.get(entry.seq);
    if (siblings === undefined) incoming.set(entry.seq, [entry]);
    else if (!siblings.some((row) => row.opId === entry.opId)) siblings.push(entry);
    drain();
  };

  const setRevision = (next: number, at: string): void => {
    revision = next;
    server = { deck: { ...server.deck, revision: next, updatedAt: at }, slides: server.slides };
    local = { deck: { ...local.deck, revision: next, updatedAt: at }, slides: local.slides };
  };

  /** One reload at a time for the entries this copy cannot apply; a burst of them is one resync. */
  let resyncing = false;
  const scheduleResync = (at: number): void => {
    if (resyncing || options.onResync === undefined) return;
    resyncing = true;
    void resync(at)
      .catch(() => undefined)
      .finally(() => {
        resyncing = false;
      });
  };

  /**
   * The pending ops the resync read acknowledged (docs/archive/rounds/SYNC.md 3.2, invariant 10): every op an
   * origin above the old position names is settled at that record's seq and leaves the queue,
   * never re-sent. Past the bound the pending ops cannot be placed on the document read: the
   * records did not reach the old position (`bounded`, or on the blob tier a head more than
   * REPLAY_MAX_ENTRIES above it, where the seq is the revision), or on a tier whose seq is not
   * the revision the document is at another position than the tab's (`elsewhere`, hardening
   * HR-RC#7), so it holds entries the ops were never moved past, or lacks ones they were. There
   * an op posted before the resync cannot be told from a lost first attempt, and an op with typed
   * text, posted or not, names offsets of the tab's document and not of this one (RELIABILITY-17:
   * on the do tier the text landed at the old offsets): each is dropped with the queue and
   * returned to its author with the reject card's sentence, the way an op the document no longer
   * takes is (invariant 3's bound). An op the room admitted is in its log and stays for the
   * document or the replay to settle (HR-RC#9); one never posted without text (a move, a slide
   * added) names blocks by id and stays and re-folds.
   */
  const settleFromResync = (answer: ResyncAnswer, since: number, elsewhere: boolean): void => {
    for (const origin of answer.origins ?? []) {
      const own = pending.filter((op) => origin.opIds.includes(op.opId));
      if (own.length === 0) continue;
      const ids = new Set(own.map((op) => op.opId));
      pending = pending.filter((op) => !ids.has(op.opId));
      for (const op of own) {
        op.settle?.({ seq: origin.seq });
        noteSettled(op.opId);
      }
    }
    const bounded =
      answer.bounded === true ||
      (tier === 'blob' && answer.document.deck.revision - since > REPLAY_MAX_ENTRIES) ||
      elsewhere;
    if (!bounded) return;
    const kept: PendingOp[] = [];
    for (const op of pending) {
      if (
        op.kind !== 'edit' ||
        op.admitted !== undefined ||
        (op.opId === '' && !carriesText(op.mutations))
      ) {
        kept.push(op);
        continue;
      }
      options.onUnplaceable?.(op);
      const rejected: Rejected = { opId: op.opId, reason: 'stale', message: UNPLACEABLE_SENTENCE };
      rejects.push({
        ...rejected,
        ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
      });
      op.settle?.({ rejected });
    }
    pending = kept;
  };

  const resync = async (at: number): Promise<void> => {
    if (options.onResync === undefined) return;
    // the position before the reload: the read answers the origins of the records above it
    const since = seq;
    const answered = await options.onResync(at, since);
    if (answered === null || stopped) return;
    const answer: ResyncAnswer = 'slides' in answered ? { document: answered } : answered;
    const fresh = answer.document;
    // the document's stream position on a tier whose seq is not the revision (hardening HR-RC#7):
    // the loader names it, and the tab's own document is at `seq` now, with every pending op
    // moved past the entries up to it (the stream may have moved it during the read)
    const readAt = tier !== 'blob' && answer.position?.tier === tier ? answer.position.seq : null;
    // entries the reload put aside: the tab had applied entries past the document, held some
    // above its position, or the last hello named a head above it
    const replay = readAt !== null && (readAt < seq || readAt < helloSeq || incoming.size > 0);
    server = fresh;
    revision = Math.max(revision, fresh.deck.revision);
    runEnds.clear();
    settleFromResync(answer, since, readAt !== null && readAt !== seq);
    // the reload brought the document to the head. On the blob tier the seq of an entry is the
    // revision its record made (blob.ts), so the fresh document's revision is the stream
    // position; a position left at the last hello buffered every later entry for good and the
    // document stopped moving while the revision climbed (hotfix 2 cause A3, "revision 2 vs 12").
    // On the do tier the position is the document's (HR-RC#7). Kept where it was, a 409 `resync`
    // while the stream was down came before any hello named the head: every resend went at the
    // old base and was answered `resync` again, a reload each time, and the stream's replay
    // from the old position applied the entries the document held a second time
    seq = readAt ?? Math.max(seq, helloSeq, tier === 'blob' ? fresh.deck.revision : 0);
    appliedAtSeq.clear();
    // the pending ops (re-folded on the fresh document) may flush
    caughtUp = true;
    incoming.clear();
    watchGap();
    // the entries above the document come again from its position (HR-RC#7); a stream that is
    // down opens from it on its own ladder
    if (replay && stream !== null) reopenStream({ message: 'the stream replays from the reload' });
    retained = [];
    posted = [];
    // an op the room admitted at or below the new position is in the fresh document (HR-RC#9)
    for (const op of pending.filter((row) => row.admitted !== undefined && row.admitted <= seq)) {
      pending = pending.filter((row) => row !== op);
      op.settle?.({ seq: op.admitted ?? seq });
      noteSettled(op.opId);
    }
    for (const op of pending) op.inflight = false;
    const folded = fold();
    emitChange(folded.document, 'all', 'resync');
    persist();
    emitStatus();
    scheduleFlush('now');
  };

  const onEvent = (event: RoomEvent): void => {
    switch (event.type) {
      case 'hello': {
        const previousId = clientId;
        clientId = event.clientId;
        myClientIds.add(event.clientId);
        if (previousId !== null && previousId !== event.clientId) {
          // a reconnect under a new id (the seam step of the cycle 3 stream fix round): the
          // pending ops travel and persist under the new id from here, so the record kept under
          // the old one goes, or the next page is offered as unsaved changes ops that landed
          // (realtime.spec.ts:515 read 6 unsaved changes where 3 were typed once an offline blip
          // ended the stream)
          persist();
          void options.pendingStore?.remove(pendingKey(deckId, previousId)).catch(() => undefined);
        }
        role = event.role;
        editing = event.editing;
        overCeiling = event.role === 'viewer' && event.editing >= 100;
        tier = event.tier;
        // every row stamped now (the hello says nothing older) and its caret placed in this
        // tab's frame; a reconnect's hello keeps the stamps of the rows it already held
        roster = event.clients.map((row) =>
          placeCaret(
            stampRow(
              row,
              roster.find((held) => held.clientId === row.clientId),
            ),
          ),
        );
        helloSeq = event.seq;
        // the hold of the online event ends here: the hello names the head, and the flush below
        // waits for the replay when the position is behind it
        if (holdingForHello) {
          holdingForHello = false;
          if (holdTimer !== undefined) timers.clearTimeout(holdTimer);
          holdTimer = undefined;
        }
        // caught up when this client's position already reaches the head; otherwise the flush
        // waits for the replay to drain (finding 33), which noteCaughtUp arms
        caughtUp = seq >= helloSeq;
        connected = true;
        bound = true;
        streamDown = false;
        streamBackoff = 0;
        reopenedAtOnce = false;
        offline = browserOffline();
        backoff = 0;
        if (event.revision > revision) revision = event.revision;
        // the ops retained at or below the seq the last checkpoint covered are saved: the
        // checkpoint event that covered them may have fired while this tab's stream was down,
        // and a reopen replays entries, not checkpoints (SEAM-F8: the title row read Saving on
        // a quiet deck after a reconnect, for good)
        if (event.covered !== undefined) {
          const helloCovered = event.covered;
          retained = retained.filter((op) => op.seq > helloCovered);
          covered = helloCovered;
        }
        const foreign = helloTier !== null && helloTier !== event.tier;
        helloTier = event.tier;
        // a hello below the position the stream was opened at is a reset; one below the position
        // alone is stale (HR-RC#9, the verifier's D): the head it names was read when the stream
        // opened, and a POST's answer (its `between` and entries, which ride another channel than
        // the stream on the HTTP tiers) moved the position past it since. Before this the tab read
        // it as a reset, went back to the hello's head and applied the stream's next entry, its own
        // already applied write, a second time (" ua33" for " ua3", seeds 10011, 10015, 10022 of
        // the lost answer property)
        if (foreign || event.seq < helloSince) {
          // the stream was reset behind this client, or this hello's tier is not the last one's
          // (R1-R2a: the position is the other tier's number); reload at the server's revision
          seq = event.seq;
          appliedAtSeq.clear();
          incoming.clear();
          void resync(event.revision);
        }
        // ops sent on a connection that died are re-sent under the new client id once the
        // replay has shown which of them landed; the ops of a POST still in flight stay in
        // flight, since the client posts while its stream is down and that POST's answer
        // settles them (or hands them back to the resend when it fails)
        for (const op of pending)
          if (!(inflightBatch?.includes(op) ?? false) && op.admitted === undefined)
            op.inflight = false;
        options.onEvent?.(event);
        emitStatus();
        presenceDirty = true;
        schedulePresence(0);
        scheduleFlush('now');
        return;
      }
      case 'ops':
        for (const entry of event.entries) take(entry);
        return;
      case 'op':
        take(event.entry);
        return;
      case 'checkpoint': {
        retained = retained.filter((op) => op.seq > event.toSeq);
        if (event.external !== true) covered = Math.max(covered ?? 0, event.toSeq);
        if (event.external === true) {
          void resync(event.revision).catch(() => undefined);
        } else {
          // never backwards: on the blob tier the ops POST answer names the revision first and
          // the stream's instance delivers the checkpoint frames of earlier revisions after it,
          // so a late frame must not pull the reported revision behind the server's (hotfix 2)
          setRevision(Math.max(revision, event.revision), new Date(now()).toISOString());
          emitChange(local, [], 'checkpoint');
        }
        options.onEvent?.(event);
        persist();
        emitStatus();
        return;
      }
      case 'presence': {
        // the row is replaced in place and a client the roster does not hold is appended, so the
        // roster keeps its join order across presence posts: the title row's four slots read it
        // in order, and a post from one person moves nobody's chip (before this the roster was
        // rebuilt as [...rest, state], so every post moved its participant to the end and a
        // second person's chip moved 28 px whenever a third was present; presence.spec.ts's
        // second person row, build/t2.md T2-R1)
        const at = roster.findIndex((row) => row.clientId === event.clientId);
        // the row stamped with when its state last changed (docs/REALTIME.md 3.5; audit-people.md
        // defect 8) and its caret placed in this tab's frame (3.5, the caret transform); the
        // controller receives the stamped and placed row, never the wire's
        const state = placeCaret(stampRow(event.state, at === -1 ? undefined : roster[at]));
        roster =
          at === -1 ? [...roster, state] : roster.map((row, index) => (index === at ? state : row));
        options.onEvent?.({ ...event, state });
        return;
      }
      case 'leave':
        roster = roster.filter((row) => row.clientId !== event.clientId);
        options.onEvent?.(event);
        return;
      case 'reject': {
        const own = pending.find((op) => op.opId === event.opId);
        pending = pending.filter((op) => op.opId !== event.opId);
        rebasePast(own);
        own?.settle?.({ rejected: { opId: event.opId, reason: event.reason } });
        const notice: Rejected & { mutations?: Mutation[]; comment?: CommentOp } = {
          opId: event.opId,
          reason: event.reason,
          ...(event.message === undefined ? {} : { message: event.message }),
          ...(event.mutations === undefined ? {} : { mutations: event.mutations }),
          ...(event.comment === undefined ? {} : { comment: event.comment }),
        };
        rejects.push(notice);
        options.onReject?.(notice);
        const folded = fold();
        emitChange(folded.document, 'all', 'reject');
        persist();
        emitStatus();
        return;
      }
      case 'resync':
        void resync(event.revision).catch(() => undefined);
        return;
      case 'store':
        // the room's store refuses its poll, or answers again: the title row's word
        storeDegraded = !event.ok;
        options.onEvent?.(event);
        emitStatus();
        return;
      case 'inbox':
      case 'access':
        options.onEvent?.(event);
        return;
    }
  };

  // -------------------------------------------------------------------------------------------
  // Sending

  const nextOpId = (): string => {
    counter += 1;
    return `${clientId ?? 'unbound'}:${counter}`;
  };

  const scheduleFlush = (cls: FlushClass): void => {
    if (stopped) return;
    const at = now() + FLUSH_MS[cls];
    if (at >= flushAt && flushTimer !== undefined) return;
    if (flushTimer !== undefined) timers.clearTimeout(flushTimer);
    flushAt = at;
    flushTimer = timers.setTimeout(
      () => {
        flushTimer = undefined;
        flushAt = Number.POSITIVE_INFINITY;
        void flush();
      },
      Math.max(0, at - now()),
    );
  };

  /**
   * A change refused before it is queued (HR-RC#4): its author reads the sentence on the card that
   * keeps the change's text (the controller's `onReject`), and the caller is thrown it, so the
   * local document and the history stay as they were.
   */
  let localRefused = 0;
  const refuseLocal = (
    mutations: readonly Mutation[],
    reason: RejectReason,
    message: string,
  ): never => {
    localRefused += 1;
    const notice = { opId: `local:${localRefused}`, reason, message, mutations: [...mutations] };
    rejects.push(notice);
    options.onReject?.(notice);
    throw new Error(message);
  };

  /** Ops no POST can carry, returned to their author with OVERSIZE_SENTENCE; the ops after each move past it (HR-RC#4). */
  const refuseOversize = (ops: readonly PendingOp[]): void => {
    for (const op of ops) {
      pending = pending.filter((row) => row !== op);
      rebasePast(op);
      const rejected: Rejected = { opId: op.opId, reason: 'too-large', message: OVERSIZE_SENTENCE };
      op.settle?.({ rejected });
      const notice = {
        ...rejected,
        ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        ...(op.comment === undefined ? {} : { comment: op.comment }),
      };
      rejects.push(notice);
      options.onReject?.(notice);
    }
    runEnds.clear();
    const folded = fold();
    emitChange(folded.document, 'all', 'reject');
    persist();
    emitStatus();
  };

  /**
   * Whether ops answered 404 go again (hardening HR-RC#8, RELIABILITY-18): yes within
   * NOT_FOUND_RETRY_MS of the first 404 in a row. Past it the store is asked: only its answer
   * that the deck is gone returns the ops; its answer that the deck is there, or a failed ask,
   * keeps them and starts the window again. With no way to ask, the ops return.
   */
  const sendAgainAfterNotFound = async (): Promise<boolean> => {
    const at = now();
    notFoundSince ??= at;
    if (at - notFoundSince < NOT_FOUND_RETRY_MS) return true;
    if (options.hasStoredDeck === undefined) return false;
    const stored = await options.hasStoredDeck().catch(() => true);
    if (!stored) return false;
    notFoundSince = now();
    return true;
  };

  const flush = async (): Promise<void> => {
    if (posting !== null) {
      await posting;
      if (pending.some((op) => !op.inflight)) await flush();
      return;
    }
    // the POST needs the server's client id and its binding, not the stream: while the stream
    // is down or refused the pending ops post as before and the answer settles them (the focus
    // round, cycle 3 stream fix round, C3-F1; before this `!connected` returned here and a tab
    // whose stream was refused 503 read Saving for the 60 s bound with nothing on the wire)
    if (clientId === null || !bound) return;
    // hold the first flush until the replay has caught the stream up (finding 33): the op stays
    // pending and applied locally, and goes once it has been transformed against what landed
    if (!caughtUp) return;
    // an unsent op goes with every pending op before it (hardening HR-RC#9, RELIABILITY-2's
    // residual R): with no POST in flight, a pending op still marked in flight was admitted and
    // its entry has not reached the position (an answer above a gap, the stream behind it). The
    // ops after it were written on it, so they never go alone on a base below its admission,
    // where the room would move them past their own author's letters ("b1 ub" refused as outside
    // the text, the verifier's lost answer property); the room answers the earlier ones from its
    // log by op id and places the new ones after them (room-core `landedPastAnswered`)
    if (!pending.some((op) => !op.inflight)) return;
    // an op whose last POST ended without an answer under an earlier client id waits, with the
    // ops written after it, for the hello of a stream opened after that POST (HR-RC#9): the
    // hello's replay settles it if it landed, and a resend under this id would otherwise land it
    // twice (the verifier's stream drop property read a doubled " ua2"). A stream opened before
    // the failure is reopened once, so the wait ends
    for (const op of pending) {
      const doubt = op.unconfirmed;
      if (doubt !== undefined && (doubt.clientId === clientId || helloOpen > doubt.opens))
        delete op.unconfirmed;
    }
    // an op admitted under an earlier client id cannot ride a POST (its id would be minted anew
    // and land it twice): it and the ops written after it wait for the stream to bring it
    const held = pending.findIndex(
      (op) =>
        op.unconfirmed !== undefined ||
        (op.admitted !== undefined && !op.opId.startsWith(`${clientId}:`)),
    );
    if (held >= 0 && pending[held]?.unconfirmed !== undefined) {
      const doubt = pending[held]?.unconfirmed;
      if (doubt !== undefined && stream !== null && streamOpen <= doubt.opens)
        reopenStream({ message: 'a write of an earlier connection has no answer' });
    }
    const unsent = held >= 0 ? pending.slice(0, held) : pending;
    if (held >= 0) flushHeld = true;
    if (!unsent.some((op) => !op.inflight)) return;
    const batch: PendingOp[] = [];
    const tooLarge: PendingOp[] = [];
    let bytes = 0;
    for (const op of unsent) {
      if (op.opId === '' || !op.opId.startsWith(`${clientId}:`)) op.opId = nextOpId();
      const size = bytesOf(op.kind === 'edit' ? op.mutations : op.comment);
      // an op no POST can carry is refused, never waited on: the ops after it still go (HR-RC#4)
      if (size > OPS_POST_MAX_BYTES - POST_ENVELOPE_BYTES) {
        tooLarge.push(op);
        continue;
      }
      if (
        batch.length >= OPS_POST_MAX_ENTRIES ||
        bytes + size > OPS_POST_MAX_BYTES - POST_ENVELOPE_BYTES
      )
        break;
      batch.push(op);
      bytes += size;
    }
    if (tooLarge.length > 0) refuseOversize(tooLarge);
    if (batch.length === 0) return;
    for (const op of batch) op.inflight = true;
    const body: OpsPost = {
      clientId,
      base: { seq },
      entries: batch.map((op) =>
        op.kind === 'edit'
          ? {
              opId: op.opId,
              kind: 'edit' as const,
              mutations: op.mutations ?? [],
              ...(op.note === undefined ? {} : { note: op.note }),
              ...(op.run === true ? { run: true as const } : {}),
            }
          : {
              opId: op.opId,
              kind: 'comment' as const,
              comment: op.comment as OpsPost['entries'][number]['comment'],
            },
      ),
    };
    // the POST's record (blob tier): its commit may reach this tab as a store echo before its
    // answer, and the echo is matched against this record (settleOwnEcho)
    const record: PostedBatch | null =
      tier === 'blob'
        ? {
            base: body.base.seq,
            opIds: batch.map((op) => op.opId),
            folded: foldOf(batch),
            answered: false,
          }
        : null;
    if (record !== null) posted.push(record);
    inflightBatch = batch;
    posting = (async () => {
      let response: OpsResponse;
      try {
        response = await transport.postOps(body);
      } catch (error) {
        void error;
        // the answer is lost, the write may not be: the record stays for the store echo of its
        // commit, which settles the ops before they are resent, and each op remembers the id it
        // went under (HR-RC#9)
        for (const op of batch) {
          op.inflight = false;
          op.unconfirmed = { clientId: body.clientId, opens };
        }
        // the browser says whether the network is gone; a POST that failed while it is up is a
        // write the client sends again (item 100)
        offline = browserOffline();
        resending = !offline;
        emitStatus();
        backoff = Math.min(BACKOFF_MAX_MS, backoff === 0 ? 500 : backoff * 2);
        timers.setTimeout(() => void flush(), backoff);
        return;
      }
      offline = false;
      resending = false;
      if (response.ok) {
        backoff = 0;
        notFoundSince = null;
        // the room answered for every op of the POST: admitted, refused or not reached
        for (const op of batch) delete op.unconfirmed;
        // what landed under the admitted entries first, so they drain at once (C3S-F8); an
        // entry the stream delivered meanwhile is a duplicate `take` drops. The POST's record
        // leaves the echo list after the entries were taken, so an echo of this commit that
        // drains beside them (buffered above a gap the `between` just filled) still matches it
        for (const entry of response.between ?? []) take(entry);
        for (const entry of response.entries) take(entry);
        if (record !== null) posted = posted.filter((row) => row !== record);
        // an op the answer admitted whose entry has not reached the position: the room holds it
        for (const entry of response.entries) {
          const op = batch.find((row) => row.opId === entry.opId);
          if (op !== undefined && pending.includes(op)) op.admitted = entry.seq;
        }
        let refused = 0;
        for (const rejected of response.rejected) {
          const op = pending.find((row) => row.opId === rejected.opId);
          // an op acknowledged already (its record's echo on the stream while the POST was in
          // flight, or an entry of this answer's `between` taken a moment ago) landed: the
          // refusal is the reducer's word on a second placement of it and makes no card (the
          // vector round fix round; VERIFICATION.md "Vector round, pass 1" finding 1)
          if (
            op === undefined &&
            (settledOps.has(rejected.opId) || retained.some((row) => row.opId === rejected.opId))
          )
            continue;
          refused += 1;
          pending = pending.filter((row) => row.opId !== rejected.opId);
          rebasePast(op);
          op?.settle?.({ rejected });
          const notice = {
            ...rejected,
            ...(op?.mutations === undefined ? {} : { mutations: op.mutations }),
            ...(op?.comment === undefined ? {} : { comment: op.comment }),
          };
          rejects.push(notice);
          options.onReject?.(notice);
        }
        if (refused > 0) {
          runEnds.clear();
          const folded = fold();
          emitChange(folded.document, 'all', 'reject');
        }
        if (response.revision > revision) revision = response.revision;
        // an entry admitted but not yet seen on the stream stays in flight until it arrives
        for (const op of batch) {
          if (pending.includes(op) && !response.entries.some((entry) => entry.opId === op.opId))
            op.inflight = false;
        }
        persist();
        emitStatus();
        if (pending.some((op) => !op.inflight)) scheduleFlush('now');
        return;
      }
      for (const op of batch) {
        op.inflight = false;
        // a 5xx or a 429 may follow the room's append: the outcome is unknown (HR-RC#9)
        if (response.status >= 500 || response.status === 429)
          op.unconfirmed = { clientId: body.clientId, opens };
      }
      if (response.code === 'resync') {
        // on a tier whose seq is not the revision (hardening HR-RC#7, RELIABILITY-17) the base is
        // more than BASE_SEQ_WINDOW behind and a replay from the position can bring what landed:
        // the replay moves the pending ops past it, where a reload re-folded the typed text at
        // its old offsets. A stream whose replay is still coming (its hello named a head above the
        // position) is waited for: the resend goes once the replay drains (noteCaughtUp).
        // Otherwise the resend waits for the hello of a stream opened from the position (or
        // RECONNECT_HOLD_MAX_MS), and only a stream that said hello is opened again: a stream
        // that is down opens on its own ladder, and an open in flight is left to answer. Closing
        // that open too, every resend's 409 (one each RECONNECT_HOLD_MAX_MS) closed the open
        // before its hello and the stream never came back (the lane's browser reading on the
        // memory tier: a 409 every 8 s for two minutes). A gap past the replay is a reload
        if (
          tier !== 'blob' &&
          response.head !== undefined &&
          response.head - seq <= REPLAY_MAX_ENTRIES
        ) {
          if (connected && seq < helloSeq) caughtUp = false;
          else {
            if (connected) reopenStream({ message: 'a write was answered resync' });
            holdForHello();
          }
          emitStatus();
          return;
        }
        await resync(response.head ?? revision);
        return;
      }
      if (response.status === 429) {
        // the room's budget or the store's window: the ops stay pending and go again after the
        // wait the answer named; the record stays, since a 429 may follow the store's commit
        timers.setTimeout(() => void flush(), response.retryAfterMs ?? 1000);
        return;
      }
      if (response.status >= 500) {
        // a server side failure is transient (the store did not answer within its deadline, an
        // instance that stalled): the ops stay pending and are resent after a backoff, the way a
        // POST that threw is, never returned to the author as a refusal. On the cycle 2 enforce
        // preview a stalled Blob head landed here as "A change was not applied HTTPError" and
        // every later row failed in the stuck save state (the integrator at the cycle 2 merge)
        offline = browserOffline();
        resending = true;
        emitStatus();
        backoff = Math.min(BACKOFF_MAX_MS, backoff === 0 ? 500 : backoff * 2);
        timers.setTimeout(() => void flush(), response.retryAfterMs ?? backoff);
        return;
      }
      if (response.status === 403 && response.code === 'client_unbound') {
        // the binding lapsed (a long sleep): the ops wait for the hello of a fresh stream, which
        // this client opens itself now (before this the wait was for the browser's EventSource
        // to reconnect at the lifetime's end)
        bound = false;
        connected = false;
        emitStatus();
        reopenStream({ message: 'the client binding lapsed' });
        return;
      }
      if (response.status === 404 && (await sendAgainAfterNotFound())) {
        // the deck is unknown to the instance that answered (the blob tier's head of a fresh
        // deck, NOT_FOUND_RETRY_MS): the ops stay pending and go again after a backoff, to
        // another instance or a later moment, the way a 5xx is resent; the record stays for the
        // echo. Before this the ops returned to the author at once and the word went to the card
        resending = true;
        emitStatus();
        backoff = Math.min(BACKOFF_MAX_MS, backoff === 0 ? 500 : backoff * 2);
        timers.setTimeout(() => void flush(), backoff);
        return;
      }
      // a refusal that will not change on a retry (a forbidden write, a deck gone for good): the
      // ops return to the author
      notFoundSince = null;
      runEnds.clear();
      if (record !== null) posted = posted.filter((row) => row !== record);
      for (const op of batch) {
        pending = pending.filter((row) => row !== op);
        const notice = {
          opId: op.opId,
          reason: 'forbidden' as const,
          message: response.message,
          ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        };
        op.settle?.({
          rejected: { opId: op.opId, reason: 'forbidden', message: response.message },
        });
        rejects.push(notice);
        options.onReject?.(notice);
      }
      const folded = fold();
      emitChange(folded.document, 'all', 'reject');
      persist();
      emitStatus();
    })().finally(() => {
      posting = null;
      inflightBatch = null;
    });
    await posting;
  };

  // -------------------------------------------------------------------------------------------
  // The stream and its reopen (the focus round, cycle 3 stream fix round, C3-F1)

  /**
   * The ids this open retires on the instance it lands on: the tab's earlier pages' ids
   * (`options.retire`) and this page's own earlier ids, so a reconnect releases the slot its
   * last stream still holds there and removes that stream's roster row, the newest last and at
   * most RETIRE_MAX of them (server/room.ts reads no more).
   */
  const retireList = (): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of [...(options.retire ?? []), ...myClientIds]) {
      if (id === '' || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out.slice(Math.max(0, out.length - RETIRE_MAX));
  };

  /** A 403 or a 404 of the open itself; a socket the room closed names its wait. */
  const refusedOpen = (failure: StreamFailure): boolean =>
    failure.retryAfterMs === undefined && (failure.status === 403 || failure.status === 404);

  /** The wait before the next open: the server's word when it gave one, else the ladder. */
  const reopenWaitMs = (failure: StreamFailure): number => {
    // "at once" holds for one open: a room that closes the next one before its hello too (the
    // object of a deck deleted a moment ago) was asked 60 times a second
    const again = failure.retryAfterMs === 0 && reopenedAtOnce;
    reopenedAtOnce = failure.retryAfterMs === 0;
    if (failure.retryAfterMs !== undefined && !again)
      return Math.min(failure.retryAfterMs, REOPEN_WAIT_MAX_MS);
    if (refusedOpen(failure)) return BACKOFF_MAX_MS;
    streamBackoff = Math.min(BACKOFF_MAX_MS, streamBackoff === 0 ? 500 : streamBackoff * 2);
    return streamBackoff;
  };

  const openStream = (from?: number): void => {
    if (stopped || stream !== null) return;
    const retire = retireList();
    let reported = false;
    let self: StreamHandle | null = null;
    opens += 1;
    const open = opens;
    const since = from ?? seq;
    const handle = transport.open({
      since,
      ...(retire.length === 0 ? {} : { retire }),
      onEvent: (event) => {
        // the hello of this open: its replay starts after everything a POST that failed before the
        // open could have landed (HR-RC#9, `unconfirmed`), and it is read against the position
        // the open asked from
        if (event.type === 'hello') {
          helloOpen = Math.max(helloOpen, open);
          helloSince = since;
        }
        onEvent(event);
      },
      onError: (error) => {
        // one report per open, and none from a handle the client has already replaced
        if (reported) return;
        reported = true;
        if (self !== null && stream !== self) return;
        reopenStream(streamFailureOf(error));
      },
      // a woken room asks for the presence again (docs/CLOUDFLARE.md 3.3): the hello's own path
      onResend: () => {
        if (stopped || self === null || stream !== self) return;
        presenceDirty = true;
        schedulePresence(0);
      },
      // the object named itself: sync.status carries it (docs/CLOUDFLARE.md 2.3)
      onRoom: (facts) => {
        if (stopped || self === null || stream !== self) return;
        roomObject = facts;
        emitStatus();
      },
    });
    self = handle;
    // a transport that refused inside `open` has scheduled the reopen already
    if (reported) return;
    stream = handle;
    streamOpen = open;
  };

  /**
   * The stream is gone (closed at its lifetime, dropped, or refused at the open): the client
   * marks it down, closes the handle and opens the next one after the wait the server named
   * (`retry-after` on a 503, the `retry:` field of a stream that closed) or its own ladder, with
   * `since` at its position so the replay fills the gap. Nothing here waits on a browser's
   * EventSource; the studio's transport reports and reconnects nothing itself.
   */
  const reopenStream = (failure: StreamFailure): void => {
    stream?.close();
    stream = null;
    connected = false;
    streamDown = true;
    // an open the online event started did not answer with a hello: the pending ops post on
    // the base the tab has while the ladder waits (C3-F1), and the server transforms them
    releaseHold();
    if (stopped) {
      emitStatus();
      return;
    }
    if (reopenTimer !== undefined) timers.clearTimeout(reopenTimer);
    reopenTimer = timers.setTimeout(() => {
      reopenTimer = undefined;
      openStream();
    }, reopenWaitMs(failure));
    if (refusedOpen(failure)) options.onRefused?.();
    // a refused open that minted an id for this page: the page posts under it while it waits
    // for a slot (C3S-F2: with no hello there was no id, so nothing left the tab and the title
    // row read Saving for the 60 s bound). The document is the one the page was handed, so the
    // first flush goes at once and the server transforms or resyncs as for any base; a hello
    // later replaces the id and the ops travel under the new one
    if (clientId === null && failure.clientId !== undefined) {
      clientId = failure.clientId;
      myClientIds.add(failure.clientId);
      bound = true;
      caughtUp = true;
      presenceDirty = true;
      schedulePresence(0);
      if (pending.some((op) => !op.inflight)) scheduleFlush('now');
    }
    emitStatus();
  };

  // -------------------------------------------------------------------------------------------
  // Presence (SPEC-3 3.8): one batch per 80 ms, a heartbeat every 5 s

  /**
   * The state this tab posts (docs/REALTIME.md 3.4): the whole presence object, coalesced by
   * replacement since every `setPresence` merged into it (the latest pointer or drag frame of
   * a batch wins), minus the round's fields an older server refused (`legacyPresenceFields`).
   */
  const presenceBody = (id: string, clock: number): PresencePost => {
    const state: Omit<PresencePost, 'clientId' | 'clock'> = { ...presence };
    if (legacyPresenceFields.has('drag')) delete state.drag;
    if (legacyPresenceFields.has('caretSeq') && state.selection?.caret !== undefined) {
      const { seq: _seq, ...caret } = state.selection.caret;
      state.selection = { ...state.selection, caret };
    }
    return { clientId: id, clock, ...state };
  };

  const postPresence = async (): Promise<void> => {
    // the binding gates a presence post, not the stream: a tab whose stream is down or refused
    // is alive, its row stays in every roster (the chip, the server's reader liveness) and its
    // leave lands when it closes (C3S-F3: a closed tab's chip stayed while its leave was lost)
    if (clientId === null || !bound) return;
    presenceClock += 1;
    presenceDirty = false;
    try {
      await transport.postPresence(presenceBody(clientId, presenceClock));
    } catch (error) {
      // a server from before the round refused a field of it (R2-R4): the field leaves every
      // later body and the state goes again at once; any other failure is a lost batch the next
      // one replaces
      const refused = presenceRefusalOf(error);
      const field = refused === null ? null : legacyFieldOf(refused);
      if (field !== null && !legacyPresenceFields.has(field)) {
        legacyPresenceFields.add(field);
        presenceDirty = true;
        schedulePresence(0);
      }
    }
  };

  const schedulePresence = (ms: number): void => {
    if (stopped || presenceTimer !== undefined) return;
    presenceTimer = timers.setTimeout(() => {
      presenceTimer = undefined;
      if (presenceDirty) void postPresence();
    }, ms);
  };

  /** The heartbeat's wait: PRESENCE_HEARTBEAT_MS while the tab moved inside PRESENCE_QUIET_AFTER_MS, PRESENCE_HEARTBEAT_QUIET_MS otherwise. */
  const heartbeatWaitMs = (): number =>
    now() - lastMovedAt < PRESENCE_QUIET_AFTER_MS
      ? PRESENCE_HEARTBEAT_MS
      : PRESENCE_HEARTBEAT_QUIET_MS;

  /**
   * The heartbeat (docs/archive/rounds/SYNC.md 3.10, audit-costs item 5): every 5 s while the pointer, the
   * selection or the slide moved in the last 30 s, every 10 s when the tab is quiet; the wait is
   * chosen when each beat is armed, and a move while the quiet wait runs re-arms it at the
   * active cadence (`noteMoved`). The roster row's 30 s life and the server's refresh under 15 s
   * of remaining life stay, so an idle tab pushes every 20 s.
   */
  const heartbeat = (): void => {
    if (heartbeatTimer !== undefined) timers.clearTimeout(heartbeatTimer);
    const wait = heartbeatWaitMs();
    heartbeatQuiet = wait === PRESENCE_HEARTBEAT_QUIET_MS;
    heartbeatTimer = timers.setTimeout(() => {
      heartbeatTimer = undefined;
      if (stopped) return;
      void postPresence();
      heartbeat();
    }, wait);
  };

  /** A pointer, selection or slide move: the tab is active again, and a quiet heartbeat re-arms at 5 s. */
  const noteMoved = (): void => {
    lastMovedAt = now();
    if (heartbeatQuiet && heartbeatTimer !== undefined) heartbeat();
  };

  // -------------------------------------------------------------------------------------------
  // The persisted queue of an earlier tab (SPEC-3 0.7)

  /**
   * The entries that landed after a saved queue's position, in seq order, or null when this page
   * does not hold every one of them (hardening HR-RC#5a, RC#5b): the backlog the first open read
   * up to the page's own position, then the entries applied since.
   */
  const landedSince = (from: number): Entry[] | null => {
    if (from > seq) return null;
    if (from < loadedAt && (backlogFrom === null || backlogFrom > from)) return null;
    const rows: Entry[] = [];
    for (let at = from + 1; at <= seq; at += 1) {
      const here = at <= loadedAt ? backlog.get(at) : recent.filter((row) => row.seq === at);
      if (here === undefined || here.length === 0) return null;
      rows.push(...here);
    }
    return rows;
  };

  /** Saved ops returned to their author as text on the reject card, with `sentence` (HR-RC#5b). */
  const handBack = (ops: readonly PersistedOp[], sentence: string): void => {
    for (const op of ops) {
      const notice = {
        opId: op.opId,
        reason: 'stale' as const,
        message: sentence,
        ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
      };
      rejects.push(notice);
      options.onReject?.(notice);
    }
  };

  /**
   * Apply of a queue an earlier tab of this browser saved (hardening HR-RC#5a, RELIABILITY-5): its
   * pending ops were written on the document at `position`, so they are moved past every entry
   * that landed since, by the rule the live stream moves this tab's own pending ops
   * (`bridgePast`), then past this tab's unsent ops, and only then applied. An op whose entry is
   * among those that landed (its POST reached the room before the tab closed) is the room's
   * already and is not applied again. Before this Apply wrote each op at its old offsets on the
   * current document: "Zulu Alpha Bravo Ch Xrayarlie" for " Xray" typed after "Charlie". A queue
   * from before newer edits than the page holds, from another tier, or saved by a build that kept
   * no position comes back as text on the reject card (RC#5b), as does an op nothing of which
   * survives.
   */
  const placePersisted = (queue: PersistedQueue, held: ReadonlySet<string>): void => {
    const ops: PersistedOp[] = queue.entries
      .filter((op) => op.seq === undefined && op.kind === 'edit' && op.mutations !== undefined)
      .map((op) => ({ ...op, mutations: [...(op.mutations ?? [])] }));
    if (ops.length === 0) return;
    const landed =
      queue.position === undefined || queue.tier !== tier ? null : landedSince(queue.position);
    if (landed === null) {
      // the room holds some of them: their text is not handed back to be added a second time
      handBack(
        ops.filter((op) => !held.has(op.opId)),
        PERSISTED_SENTENCE,
      );
      return;
    }
    const lost: PersistedOp[] = [];
    let queued = ops.map((op) => ({ ...op, kind: 'edit' as const }));
    for (const entry of landed) {
      if (entry.kind !== 'edit') continue;
      const names = new Set([entry.opId, ...coversOf(entry)]);
      if (queued.some((op) => names.has(op.opId))) {
        // the earlier tab's POST of these reached the room: the ops after them were written on them
        queued = queued.filter((op) => !names.has(op.opId));
        continue;
      }
      const step = bridgePast(queued, entry.mutations ?? [], server, transform);
      queued = step.kept;
      lost.push(...step.unplaceable);
    }
    // this tab's unsent ops are in the local document already: the saved ops land after them
    for (const op of pending) {
      if (op.kind !== 'edit' || op.mutations === undefined) continue;
      const step = bridgePast(queued, op.mutations, server, transform);
      queued = step.kept;
      lost.push(...step.unplaceable);
    }
    // an op the room holds whose entry was not among those read is never applied again
    queued = queued.filter((op) => !held.has(op.opId));
    for (const op of queued) {
      try {
        queueLocal(
          op.mutations ?? [],
          'persisted',
          'now',
          op.note,
          op.run === true ? { run: true } : {},
        );
      } catch (error) {
        // a change refused at a cap has its card from `refuseLocal` already
        const carded =
          error instanceof Error &&
          (error.message === QUEUE_FULL_SENTENCE || error.message === OVERSIZE_SENTENCE);
        if (!carded) lost.push(op);
      }
    }
    if (lost.length > 0) handBack(lost, UNPLACEABLE_SENTENCE);
  };

  /**
   * The op ids the room holds, asked until the check answers (hardening HR-RC#6, RELIABILITY-6):
   * before this a failed check counted as nothing held, and the plate offered words the room had,
   * which Apply wrote a second time. The waits double from HELD_RETRY_MS to HELD_RETRY_MAX_MS;
   * null once the tab stopped.
   */
  const askHeld = async (opIds: readonly string[]): Promise<ReadonlySet<string> | null> => {
    const ask = options.heldOps;
    if (ask === undefined || opIds.length === 0) return new Set();
    let wait = HELD_RETRY_MS;
    for (;;) {
      if (stopped) return null;
      try {
        return await ask(opIds);
      } catch {
        await new Promise<void>((resolve) => timers.setTimeout(resolve, wait));
        wait = Math.min(HELD_RETRY_MAX_MS, wait * 2);
      }
    }
  };

  const offerPersisted = async (queues: readonly PersistedQueue[]): Promise<void> => {
    const store = options.pendingStore;
    if (store === undefined || options.onPersisted === undefined) return;
    let others = queues.filter((queue) => queue.clientId !== clientId && unsavedCount(queue) > 0);
    if (others.length === 0) return;
    // the ops the room already holds (its records and, on the do tier, its log) leave the offer
    // (item 109; HR-RT#14); a queue with nothing left is removed as if discarded. Nothing is
    // offered until the check answers (HR-RC#6). The queues keep their held ops, so Apply settles
    // each one by its entry in order and the ops written after it stay on it (HR-RC#5a)
    const unsaved = others.flatMap((queue) =>
      queue.entries.filter((op) => op.seq === undefined).map((op) => op.opId),
    );
    const held = await askHeld(unsaved);
    if (held === null) return;
    const unheld = (queue: PersistedQueue): number =>
      queue.entries.filter((op) => op.seq === undefined && !held.has(op.opId)).length;
    const kept: PersistedQueue[] = [];
    for (const queue of others) {
      if (unheld(queue) > 0) kept.push(queue);
      else await store.remove(queue.key).catch(() => undefined);
    }
    others = kept;
    if (others.length === 0) return;
    // a queue older than 24 hours is offered as text alone, after the fresh ones (HR-RC#5c):
    // before this it was deleted on read without a word
    const at = now();
    const old = others.filter((queue) => isStaleQueue(queue, at));
    const fresh = others.filter((queue) => !isStaleQueue(queue, at));
    const onPersisted = options.onPersisted;
    const offerOld = (): void => {
      if (old.length === 0 || stopped) return;
      const ops = old.flatMap((queue) =>
        queue.entries.filter(
          (op) => op.seq === undefined && op.kind === 'edit' && !held.has(op.opId),
        ),
      );
      const savedAt = old.map((queue) => queue.savedAt).sort()[0] ?? new Date(at).toISOString();
      onPersisted({
        count: ops.length,
        savedAt,
        mutations: ops.flatMap((op) => op.mutations ?? []),
        discard: async () => {
          for (const queue of old) await store.remove(queue.key);
        },
      });
    };
    if (fresh.length === 0) {
      offerOld();
      return;
    }
    const count = fresh.reduce((sum, queue) => sum + unheld(queue), 0);
    onPersisted({
      count,
      apply: async () => {
        // the stream reaches the head first, so every entry since a queue's position is here
        await whenCaughtUp();
        if (stopped) return;
        for (const queue of fresh) {
          placePersisted(queue, held);
          await store.remove(queue.key);
        }
        emitChange(local, 'all', 'persisted');
        emitStatus();
        offerOld();
      },
      discard: async () => {
        for (const queue of fresh) await store.remove(queue.key);
        offerOld();
      },
    });
  };

  /**
   * The oldest position a saved queue was written on that the first stream open should replay
   * from (HR-RC#5a): a queue of another tab of this browser, of this tier, saved below this page's
   * position and within the window an ops POST's base may trail the head by (BASE_SEQ_WINDOW).
   * Null when no queue needs a replay.
   */
  const replayFrom = (queues: readonly PersistedQueue[]): number | null => {
    let from: number | null = null;
    for (const queue of queues) {
      if (unsavedCount(queue) === 0 || queue.position === undefined || queue.tier !== tier)
        continue;
      if (isStaleQueue(queue, now())) continue;
      if (queue.position >= seq || seq - queue.position > BASE_SEQ_WINDOW) continue;
      from = from === null ? queue.position : Math.min(from, queue.position);
    }
    return from;
  };

  /* the browser's offline and online events (item 100): Offline reads within a second of the
     cut, and the return flushes what waited */
  const onBrowserOffline = (): void => {
    offline = true;
    emitStatus();
  };
  const onBrowserOnline = (): void => {
    offline = false;
    emitStatus();
    if (stopped) return;
    // the reconnect's order is docs/archive/rounds/SYNC.md 3.7's: the stream reopens at once (not on the
    // ladder's wait) and its replay lands first, then the resend goes at the caught up base with
    // the pending ops transformed past what landed while the browser was off. A flush at once
    // here sent the resend on the old base with the original offset and left the transform to
    // the server (the row sync.block.offline-replay-converges read the same offset on the first
    // attempt and on the admitted POST, twice on the enforce preview of 2026-09-30)
    if (!connected) {
      if (reopenTimer !== undefined) timers.clearTimeout(reopenTimer);
      reopenTimer = undefined;
      stream?.close();
      stream = null;
      holdForHello();
      openStream();
      return;
    }
    scheduleFlush('now');
  };
  /**
   * The local half of a write (`apply`): the mutations apply to the local document now, the op is
   * pending and flushes at its cadence. A change the room could never take (HR-RC#4) and a change
   * past the saved queue's 1 MB (HR-RC#5d) are refused with their sentences before anything
   * changes. `run` keeps the declaration an op of a saved queue was posted with (HR-RC#5a).
   */
  const queueLocal = (
    mutations: Mutation[],
    label: string,
    flush: FlushClass | undefined,
    noteText: string | undefined,
    saved?: { run?: true },
  ): ReturnType<RoomClient['apply']> => {
    const result = applyMutations(local, mutations);
    // a change the room could never take is refused here with its sentence, so nothing
    // unsendable enters the queue (HR-RC#4)
    if (oversizeChange(mutations, result.document))
      refuseLocal(mutations, 'too-large', OVERSIZE_SENTENCE);
    // the saved queue keeps every pending op: past its cap a new change is refused, never an old
    // one dropped (HR-RC#5d; before this the store dropped the oldest entries without a word)
    if (queueBytes() + bytesOf(mutations) + QUEUE_ENTRY_BYTES > PENDING_MAX_BYTES)
      refuseLocal(mutations, 'too-large', QUEUE_FULL_SENTENCE);
    clock += 1;
    // the run rule's declaration, read in the frame the op was written in (R1-R2h)
    const run = advanceRunEnds(runEnds, mutations, true) || saved?.run === true;
    const note = noteText?.trim();
    let settle: ((outcome: Settled) => void) | undefined;
    const settled = new Promise<Settled>((resolve) => {
      settle = resolve;
    });
    // the op holds its own copy: the controller's typing group grows the array it handed in
    // with every later burst (controller.tsx commitAs, `group.mutations.push`), and a shared
    // reference made an offline resend, a lost POST's resend and the persisted queue carry a
    // later burst's splice twice (realtime.spec.ts:515 `late12323`; s2.md S2-R1)
    pending.push({
      opId: '',
      kind: 'edit',
      mutations: [...mutations],
      label,
      inflight: false,
      ...(run ? { run: true as const } : {}),
      at: clock,
      inverse: result.inverse,
      ...(note === undefined || note === '' ? {} : { note: note.slice(0, ENTRY_NOTE_MAX) }),
      ...(settle === undefined ? {} : { settle }),
    });
    // the other people's carets on the texts this write spliced move past it now (3.5)
    shiftRosterCaretsPast(mutations);
    emitChange(result.document, changedSlides(mutations), 'local');
    persist();
    emitStatus();
    scheduleFlush(flush ?? flushClassOf(mutations));
    return { document: result.document, inverse: result.inverse, at: clock, settled };
  };

  const client: RoomClient = {
    start() {
      if (stream !== null || stopped) return;
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('offline', onBrowserOffline);
        window.addEventListener('online', onBrowserOnline);
        offline = browserOffline();
      }
      heartbeat();
      const store = options.pendingStore;
      if (store === undefined || options.onPersisted === undefined) {
        openStream();
        return;
      }
      // the saved queues first, for at most PENDING_LOAD_WAIT_MS: a queue written below this
      // page's position opens the stream from there, so Apply can place it (HR-RC#5a)
      let opened = false;
      const openOnce = (from?: number): void => {
        if (opened || stopped) return;
        opened = true;
        openStream(from);
      };
      const wait = timers.setTimeout(() => openOnce(), PENDING_LOAD_WAIT_MS);
      void store
        .load(deckId, now())
        .catch(() => [] as PersistedQueue[])
        .then((queues) => {
          timers.clearTimeout(wait);
          if (!opened) {
            backlogFrom = replayFrom(queues);
            openOnce(backlogFrom ?? undefined);
          }
          void offerPersisted(queues);
        });
    },
    async stop() {
      stopped = true;
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('offline', onBrowserOffline);
        window.removeEventListener('online', onBrowserOnline);
      }
      if (flushTimer !== undefined) timers.clearTimeout(flushTimer);
      if (presenceTimer !== undefined) timers.clearTimeout(presenceTimer);
      if (heartbeatTimer !== undefined) timers.clearTimeout(heartbeatTimer);
      if (reopenTimer !== undefined) timers.clearTimeout(reopenTimer);
      if (gapTimer !== undefined) timers.clearTimeout(gapTimer);
      if (holdTimer !== undefined) timers.clearTimeout(holdTimer);
      holdTimer = undefined;
      holdingForHello = false;
      // the leave goes first (a `pagehide` gives it no time to wait on a POST in flight; the
      // browser transport sends it with keepalive), then the POST in flight is awaited. The
      // binding gates it, not the stream: a tab closed while its stream was down leaves too
      const leaving =
        clientId !== null && bound
          ? transport
              .postPresence(presenceBody(clientId, presenceClock + 1), { leave: true })
              .catch(() => undefined)
          : Promise.resolve();
      stream?.close();
      stream = null;
      connected = false;
      if (posting !== null) await posting.catch(() => undefined);
      await leaving;
      persist();
    },
    apply(mutations, label, flush, applyOptions) {
      return queueLocal(mutations, label, flush, applyOptions?.note);
    },
    resync(at) {
      return resync(at ?? revision);
    },
    sendComment(op) {
      clock += 1;
      pending.push({
        opId: '',
        kind: 'comment',
        comment: op,
        label: `comment.${op.op}`,
        inflight: false,
        at: clock,
      });
      persist();
      emitStatus();
      scheduleFlush('now');
    },
    transformSince(mutations, at) {
      // the entries that landed after the op was recorded: every remote entry with a higher
      // position in the recent log, and none of the author's own (which the inverse already
      // knows). Own means this tab's: an entry under one of its client ids, or a record's echo
      // whose `covers` name an op it minted (docs/archive/rounds/SYNC.md invariant 11). A second tab of the
      // same person carries its own client id, so its entries are remote here and the inverse
      // is moved past them, which is the right reading. Each remote entry is read as this tab
      // placed it (`placed`, HR-RC#1): in the frame of the document the inverse was recorded
      // on, where a run of this tab's kept the left of another person's insert at its offset.
      const marker = recentMarkers.get(at);
      const since = marker === undefined ? [] : recent.filter((entry) => entry.seq > marker);
      const landed = since
        .filter((entry) => !ownEntry(entry))
        .flatMap((entry) => placed.get(entry) ?? entry.mutations ?? []);
      return transformPast(mutations, landed, transform) ?? [];
    },
    flush,
    setPresence(state) {
      const before = presence;
      // coalesced by replacement (docs/REALTIME.md 3.4): the partial state merges into the one
      // pending body, the latest value of a field wins, and a pointer moved twenty times inside
      // a batch posts once; a field set to undefined leaves the body (JSON drops it)
      presence = { ...presence, ...state };
      // the pointer, the drag, the selection or the slide moved: the heartbeat's active window restarts
      if (
        JSON.stringify(before.pointer) !== JSON.stringify(presence.pointer) ||
        JSON.stringify(before.drag) !== JSON.stringify(presence.drag) ||
        JSON.stringify(before.selection) !== JSON.stringify(presence.selection) ||
        before.slideId !== presence.slideId
      )
        noteMoved();
      presenceDirty = true;
      schedulePresence(PRESENCE_BATCH_MS);
    },
    refreshPresence() {
      presenceDirty = true;
      schedulePresence(0);
    },
    status,
    document: () => local,
    roster: () => roster,
    clientId: () => clientId,
    rejects: () => rejects,
    dismissReject(opId) {
      const at = rejects.findIndex((row) => row.opId === opId);
      if (at >= 0) rejects.splice(at, 1);
    },
  };

  /** The stream seq at each local clock, so `transformSince` knows which entries came after. */
  const recentMarkers = new Map<number, number>();
  const originalApply = client.apply;
  client.apply = (mutations, label, flush, applyOptions) => {
    /* the fourth argument rides through: the history note of a kit write or an assist accept
       (ApplyOptions) died here before, so no noted record ever left the page (the product round's
       ship step; b7.md FR3) */
    const result = originalApply(mutations, label, flush, applyOptions);
    recentMarkers.set(result.at, seq);
    if (recentMarkers.size > RECENT_ENTRIES) {
      const oldest = recentMarkers.keys().next().value;
      if (oldest !== undefined) recentMarkers.delete(oldest);
    }
    return result;
  };

  return client;
}
