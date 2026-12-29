import type { ActionContext, Dispatcher } from '@turboslide/agent/dispatch';
import { createDispatcher } from '@turboslide/agent/dispatch';
import type { StudioAdapter } from '@turboslide/agent/window/adapter';
import { createEditHistory } from '@turboslide/agent/window/history';
import type { HistoryEntry, HistoryStep } from '@turboslide/agent/window/history';
import { planAcceptedCard, withAssistClear } from './assist-accept';
import { autoTitleMutations } from './auto-title';
import type { AutoTitleMemory } from './auto-title';
import { readAccessWithRetries } from './access-refresh';
import type { MissingAccessPolicy } from './access-refresh';
import { awaitAcknowledged } from './ack-wait';
import { foldListedThreads, withAnsweredThread } from './comments-fold';
import { fieldRunsFirst, retargetFieldRuns, slideToConvertFor } from './convert-first';
import { createExportModeGate } from './export-mode';
import {
  agentEntriesOf,
  agentWroteOutside,
  endsFollowOnAction,
  endsFollowOnPanel,
  endsFollowOnSlide,
  endsFollowOnView,
} from './follow-rules';
import { refusalSentence } from './refusal';
import { refusedText, refusedWriteSentence, structuralRefusalSentence } from './refused-write';
import { serialChain } from './serial-chain';
import { createAnswerScope } from './commit-answer';
import type { CommitAnswer } from './commit-answer';
import { stepTravelsServerFirst } from './undo-route';
import { refusalText } from '@turboslide/chrome/error-text';
import {
  OWN_WRITE_LANDED_MAX_MS,
  OWN_WRITE_STREAM_WAIT_MS,
  acknowledgeAnswered,
  resyncBroughtUnseen,
  resyncsForOwnWrite,
} from './resync-history';
import { placeInsert, wantsPlacement } from './place-insert';
import { SELECT_OBJECTS_EVENT, keepsPlace, originOf } from './select-after-write';
import type { SelectObjectsDetail, StudioActionContext } from './select-after-write';
import { typingKeyOf } from './typing-key';
import { stepBursts, typingGroupAfter, typingGroupFor } from './undo-bursts';
import type { Burst, KeyClock, TypingGroup } from './undo-bursts';
import { windowActionIds } from '@turboslide/agent/window/registry';
import {
  blockAdjust,
  blockAlign,
  blockAutofit,
  blockCrop,
  blockDistribute,
  blockDuplicate,
  blockFlip,
  blockGroup,
  blockInsert,
  blockMask,
  blockMove,
  blockOrder,
  blockRegroup,
  blockRemove,
  blockResetImage,
  blockRotate,
  blockSet,
  blockSetAlt,
  blockShadow,
  blockUngroup,
  canvasCounts,
  chartSetData,
  chartSetKind,
  deckGuides,
  deckSetBackground,
  deckSetHtml,
  deckTailor,
  deckText,
  diagramInsert,
  lineSet,
  pictureDither,
  shapeSet,
  slideApplyLayout,
  slideDuplicate,
  slideNew,
  slideSetBackground,
  slideSetHtml,
  slideSetLayout,
  slideSkip,
  motionAdd,
  motionList,
  motionMove,
  motionRemove,
  motionSet,
  slideSetTransition,
  slideToCanvas,
  slideUpdate,
  tableCellStyle,
  tableDeleteColumns,
  tableDeleteRows,
  tableDistribute,
  tableInsertColumns,
  tableInsertRows,
  tableMerge,
  tableUnmerge,
  textCase,
  textColumns,
  textIndent,
  textInsert,
  textList,
  textReplaceAll,
  textSpacing,
  textStyle,
  withCanvas,
} from '@turboslide/cli/store-actions';
import type {
  BlockAdjustInput,
  BlockAlignInput,
  BlockAutofitInput,
  BlockCropInput,
  BlockDistributeInput,
  BlockDuplicateInput,
  BlockFlipInput,
  BlockGroupInput,
  BlockInsertInput,
  BlockMaskInput,
  BlockMoveInput,
  BlockOrderInput,
  BlockRegroupInput,
  BlockRemoveInput,
  BlockResetImageInput,
  BlockRotateInput,
  BlockSetAltInput,
  BlockSetInput,
  BlockShadowInput,
  BlockUngroupInput,
  ChartSetDataInput,
  ChartSetKindInput,
  DeckGuidesInput,
  DeckSetBackgroundInput,
  DeckSetHtmlInput,
  DeckTailorInput,
  DiagramInsertInput,
  ExportTextInput,
  LineSetInput,
  PictureDitherInput,
  ShapeSetInput,
  SlideApplyLayoutInput,
  SlideDuplicateInput,
  SlideNewInput,
  SlideSetBackgroundInput,
  SlideSetHtmlInput,
  SlideSetLayoutInput,
  SlideSkipInput,
  MotionAddInput,
  MotionListInput,
  MotionMoveInput,
  MotionRemoveInput,
  MotionSetInput,
  SlideTransitionInput,
  SlideToCanvasInput,
  SlideUpdateInput,
  StoreActionDeps,
  TableCellStyleInput,
  TableDeleteInput,
  TableDistributeInput,
  TableInsertColumnsInput,
  TableInsertRowsInput,
  TableMergeInput,
  TableUnmergeInput,
  TextCaseInput,
  TextColumnsInput,
  TextIndentInput,
  TextInsertInput,
  TextListInput,
  TextReplaceAllInput,
  TextSpacingInput,
  TextStyleInput,
} from '@turboslide/cli/store-actions';
import { brandGet, brandResetPlan, brandSetPlan, fontList } from '@turboslide/cli/brand-actions';
import type { BrandResetInput, BrandSetInput } from '@turboslide/cli/brand-actions';
import type { ExportOptions, ExportProgress } from '@turboslide/chrome/export-run';
import { downloadFromPage } from '@turboslide/chrome/download';
import type { PageDownload } from '@turboslide/chrome/download';
import type {
  CommentAnchorView,
  CommentThreadView,
  CommentView,
  IdentityView,
  InboxItemView,
  NotificationLevel,
  PresenceParticipant,
} from '@turboslide/chrome/editor-shell';
import type { CommentsDisplay } from '@turboslide/chrome/menus/model';
import { HOME, REFUSALS } from '@turboslide/chrome/menus/strings';
import type { ArtifactRun, ExportDownload } from '@turboslide/chrome/ExportReportCard';
import type { ShellState } from '@turboslide/chrome/shell-context';
import type { ShellMode } from '@turboslide/chrome/shell-data';
import { planPlayList } from '@turboslide/export/batch/plan';
import {
  brandOfRow,
  identityIndex,
  identityOfPrincipal,
  identityView,
  participantOf,
  replaceRosterRow,
} from './identity-index';
import type { MeAnswerFacts } from './own-identity';
import { rowReflects } from './own-identity';
import type { Entry, RoomEvent, RosterEntry } from '@turboslide/realtime/channel';
import { REALTIME_TIERS } from '@turboslide/realtime/channel';
import { clearPendingMirror } from '@turboslide/realtime/client/pending-store';
import { createRoomClient } from '@turboslide/realtime/client/room-client';
import type {
  PersistedOffer,
  Rejected,
  ResyncAnswer,
  ResyncOrigin,
  RoomClient,
  SyncStatus,
} from '@turboslide/realtime/client/room-client';
import type { PresencePost } from '@turboslide/realtime/protocol';
import { lintStatic } from '@turboslide/lint/lint-static';
import { inPage, loadPurifier, purifierNow } from '@turboslide/render/blocks/html-escape';
import { slideCounter } from '@turboslide/render/deck';
import { renderSlide } from '@turboslide/render/slide';
import { bandAssetResolver, frameBandOf } from '@turboslide/render/stage';
import type { AccessRecord, Capability, Role, Via } from '@turboslide/schema/access';
import { ACTIONS, isActionId } from '@turboslide/schema/actions';
import type { ActionId, AssistProposeInput, DeckTemplateId } from '@turboslide/schema/actions';
import { anchorSlideId, resolveAnchor, threadIsFor } from '@turboslide/schema/comments';
import type { Comment as ThreadComment, Thread } from '@turboslide/schema/comments';
import type { Notification } from '@turboslide/store/inbox';
import type { CanvasBoxes } from '@turboslide/schema/canvas';
import { makeDiagram } from '@turboslide/schema/diagrams';
import { DEFAULT_EXPORT_FONT_SET } from '@turboslide/schema/export';
import {
  canvasObjects,
  isCanvasSlide,
  isTrashed,
  slideBlocks,
  slidePlay,
  slideTitle,
} from '@turboslide/schema/deck';
import { shaderPaletteOfDeck } from '@turboslide/materials/presets';
import type { Asset } from '@turboslide/schema/assets';
import { blockAssetRefs } from '@turboslide/schema/catalog';
import type { Block } from '@turboslide/schema/blocks';
import type { DeckDocument, Section, Slide } from '@turboslide/schema/deck';
import { ConflictError } from '@turboslide/schema/errors';
import type { Finding } from '@turboslide/schema/findings';
import { ICON_NAMES } from '@turboslide/schema/icon-names';
import { canonicalJson } from '@turboslide/schema/json';
import type { Author, Lease, Mutation, Version, Write } from '@turboslide/schema/mutations';
import { slideFieldOf, slideFieldPath } from '@turboslide/schema/mutations';
import { applyMutations, applyWrite } from '@turboslide/schema/reduce';
import { validateSlide } from '@turboslide/schema/validate';
import type { Issue } from '@turboslide/schema/validate';
import { authorDisplay, authorLabel, sameAuthor, touchedSlides } from '@turboslide/store/store';
import type { DeckStore, VersionRecord } from '@turboslide/store/store';
import { PRODUCT_TOKENS, PROPER_NOUNS } from '@turboslide/theme/copy';
import { measureForCanvas, measureForFit } from '@turboslide/viewer/canvas-measure';
import type { GestureReport } from '@turboslide/viewer/gesture-frame';
import {
  TEXT_UNDO_GROUP_MS,
  announceTextChanged,
  readRunText,
} from '@turboslide/viewer/InlineText';
import { isPictureKind, motionField } from '@turboslide/viewer/model';
import type { ViewerDeck, ViewerSlide } from '@turboslide/viewer/model';
import { DEFAULT_THEME, applyTheme, readTheme } from '@turboslide/viewer/theme';
import {
  createShaderFrameCapturer,
  FRAME_UPLOAD_ABOVE_BYTES,
  SHADER_FRAME_FAILED_SENTENCE,
} from '@turboslide/viewer/shader-frame';
import type { Theme } from '@turboslide/viewer/theme';

import type { RunDeckActionAnswer, ServerSideWindowAction } from '../server/agent-actions';
import type { ExportReportRowEntry, ExportRunInput, SyncExportAnswer } from '../server/download';
import type { DeckCreatedDetail, EditorDeck } from '../server/write';
import { editorBackend } from './backend';
import type { EditorBackend } from './backend';
import {
  DECK_CREATED_EVENT,
  EXPORT_POLL_MS,
  SERVER_SIDE_WINDOW_ACTIONS_F1,
  SERVER_SIDE_WINDOW_ACTIONS_F2,
  SERVER_SIDE_WINDOW_ACTIONS_GS3,
  SERVER_SIDE_WINDOW_ACTIONS_P1,
  batchedProgressLabel,
} from './backend-server';
import { partitionRoster, readClientIds, rememberClientId, tabToken } from './client-ids';
import { sendThroughFreeze } from './draft-retry';

/**
 * The editor, /edit/:deckId with ssr: false (SPEC 3.4, 6; MILESTONES M3). The chrome's
 * ViewerShell around the viewer's stage, as /deck/:deckId, plus the editing surfaces: the
 * Edit | View, Twin, Lint and Source controls in the toolbar slot (EditTools), the status chip,
 * the Cmd K palette, the inspector column, the source drawer, the twin view, the conflict card and
 * the external revision banner. In edit mode the stage is the viewer's Editor (selection, the
 * direct manipulation table of SPEC 6.4, inline text) with the chrome's Overlay drawing the ring,
 * the chip, the handles and the lint boxes.
 *
 * One write path (SPEC 7.1): every gesture, inspector change, palette entry, sidebar drag, source
 * Apply and window API call is one action of the ACTIONS table, dispatched through the same
 * dispatcher, applied through applyWrite in the browser for optimism and then sent to the writeDeck
 * server function, which is the authority. Undo and redo are forward writes carrying the inverse
 * mutations (SPEC 6.7). window.turboslide.studio has three owners here: the editor while editing,
 * the viewer while View is up, and the source drawer as a delegating owner (SPEC 7.4).
 */

// Moved verbatim from routes/edit.$deckId.tsx in the round four split (gslides-parity SPEC-4
// 0.44; PP 7 row 1): the controller, its types and the helpers it reads. EditorRoot.tsx renders
// it and shell-bridge.tsx wires the shell to it; the route file holds the route options alone.

/* the identity views the editor root reads (docs/archive/rounds/PEOPLE.md 3.11, 3.15): identity-index.ts holds
   them beside the index, so the unit test reads them without this module's graph */
export { identityView, participantOf };

/**
 * A write whose `baseRevision` is not the revision the tab reports (SPEC-3 3.10; `checkBase`).
 * A ConflictError to the agent surface, which reads the revision and retries itself; a class of
 * its own so the chrome's dispatch can tell it from a conflict the room returned and rebase the
 * gesture once (hotfix 2 cause A5, `invokeRebasing`).
 */
class StaleBaseError extends ConflictError {
  constructor(baseRevision: number, current: number, document: DeckDocument) {
    super(`baseRevision ${baseRevision} is stale; the document is at revision ${current}`, {
      currentRevision: current,
      current: document,
    });
  }
}

/** The Text a typing burst names, for the 400 ms undo grouping (SPEC 7.2.15). */

/** How long the external revision banner stays once the revision has been brought in (M4 item 2). */
const EXTERNAL_BANNER_MS = 8000;
/** The floor between two snackbars of one refusal sentence (C3-F3; `sayRefusal`). */
const REFUSAL_SNACKBAR_SPACING_MS = 60_000;

/** The address of a deck's assets, from the document's backend (backend.ts). */
export const ASSET_BASE = (deckId: string): string => editorBackend().assetBase(deckId);

// ---------------------------------------------------------------------------------------------
// Comments, the inbox and the sign in exchanges as the chrome reads them (SPEC-3 5.3, 5.5, 7.3)

function resolveIdentity(
  names: ReadonlyMap<string, IdentityView>,
  principalId: string,
): IdentityView {
  return names.get(principalId) ?? identityOfPrincipal(principalId);
}

function commentViewOf(
  comment: ThreadComment,
  names: ReadonlyMap<string, IdentityView>,
): CommentView {
  return {
    id: comment.id,
    author: resolveIdentity(names, comment.author.principalId),
    createdAt: comment.createdAt,
    ...(comment.editedAt !== undefined ? { editedAt: comment.editedAt } : {}),
    text: comment.body.text,
    mentions: comment.body.mentions.map((mention) =>
      mention.kind === 'principal'
        ? resolveIdentity(names, mention.principalId)
        : {
            principalId: mention.inviteId,
            label: mention.inviteId,
            trust: 'label' as const,
            kind: 'anonymous' as const,
          },
    ),
    ...(comment.reactions !== undefined && comment.reactions.length > 0
      ? {
          reactions: Object.fromEntries(
            comment.reactions.map((reaction) => [reaction.emoji, reaction.principalIds]),
          ),
        }
      : {}),
    ...(comment.deleted !== undefined ? { deleted: true } : {}),
  };
}

/** A stored thread as the card, the markers and the panel read it, its anchor resolved now (SPEC-3 5.1). */
function threadViewOf(
  thread: Thread,
  document: DeckDocument,
  me: string,
  names: ReadonlyMap<string, IdentityView>,
): CommentThreadView {
  const placement = resolveAnchor(document, thread.anchor);
  const slideId = placement.slideId ?? anchorSlideId(thread.anchor);
  const stored = thread.anchor;
  const anchor: CommentAnchorView = {
    kind: stored.kind,
    ...(slideId !== undefined ? { slideId } : {}),
    ...('blockId' in stored ? { blockId: stored.blockId } : {}),
    ...(stored.kind === 'text'
      ? { path: stored.path, range: stored.range, quote: stored.quoted }
      : {}),
    ...(stored.kind === 'cell' ? { cell: { row: stored.cell[0], column: stored.cell[1] } } : {}),
    ...(placement.orphaned ? { orphaned: true } : {}),
  };
  const assignee =
    thread.assignee === undefined
      ? null
      : thread.assignee.to.kind === 'principal'
        ? resolveIdentity(names, thread.assignee.to.principalId)
        : {
            principalId: thread.assignee.to.inviteId,
            label: thread.assignee.to.inviteId,
            trust: 'label' as const,
            kind: 'anonymous' as const,
          };
  return {
    id: thread.id,
    anchor,
    comment: commentViewOf(thread.comment, names),
    replies: thread.replies.map((reply) => commentViewOf(reply, names)),
    ...(thread.resolved !== undefined ? { resolved: true } : {}),
    assignee,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    forMe: threadIsFor(thread, me) || thread.comment.author.principalId === me,
  };
}

/** One inbox row as the Notifications panel reads it (SPEC-3 5.5). */
function inboxItemViewOf(
  item: Notification,
  names: ReadonlyMap<string, IdentityView>,
): InboxItemView {
  return {
    id: item.id,
    kind: item.kind,
    deckId: item.deckId,
    ...(item.threadId !== undefined ? { threadId: item.threadId } : {}),
    ...(item.slideId !== undefined ? { slideId: item.slideId } : {}),
    actors: item.actors.map((principalId) => resolveIdentity(names, principalId)),
    count: item.count,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    ...(item.readAt !== undefined ? { readAt: item.readAt } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// The controller: the document, the room client (gslides-parity SPEC-3 3.6), undo per author,
// versions, the dispatcher. Framework free inside; React reads it through useSyncExternalStore.

/**
 * What a commit resolves with once the room admitted the op: the revision the tab knows (the last
 * checkpoint), the stream seq, and a record shaped answer for the callers that print one.
 */
type Committed = { revision: number; entry: VersionRecord; seq?: number };

/** What the history does with a server first write (`commitServerFirst`). */
type ServerFirstStep = { kind: 'edit' } | { kind: 'redo'; entry: HistoryEntry } | { kind: 'undo' };

/**
 * An operation the room returned to its author with its content (SPEC-3 3.5, 3.6): the reject
 * card lists it with Copy text; the conflict card of round one stays for this and for a
 * `version.restore` admitted while pending ops sat on the restored slides.
 */
export type RejectNotice = {
  opId: string;
  reason: string;
  message?: string;
  mutations: Mutation[];
  /** the plain text the mutations carried, for Copy text */
  text: string;
};

export type External = { revision: number; author?: Author; note?: string };

/** The selection the inspector and the palette read: a block, or a run inside it while it is edited. */
export type Selection = { slideId: string; blockId: string; pointer?: string };

/** What the shell shows, mirrored into the snapshot by ShellBridge for the palette and the keys. */
export type EditorView = { mode: ShellMode; present: boolean };

/**
 * The comments sidecar as this tab holds it (SPEC-3 5.3, 3.10): the threads as the server
 * stores them (anchors resolved against the live document at render time, so an orphan and its
 * revival show at once), the sidecar's counter, the View > Comments display and the open card.
 */
export type CommentsState = {
  threads: readonly Thread[];
  revision: number;
  display: CommentsDisplay;
  openThreadId: string | null;
  /** `comment.list` answered once since the room opened */
  loaded: boolean;
};

/** The caller's inbox (SPEC-3 5.5): the rows, the unread count the stream keeps current, the per deck level. */
export type InboxState = {
  items: readonly Notification[];
  unread: number;
  level?: NotificationLevel;
  email?: boolean;
  activityForCommenters?: boolean;
  loaded: boolean;
};

/** The caller's standing on the deck (SPEC-3 6.1, 6.3), from the loader and again on every `access` event. */
export type AccessFacts = {
  role: Role | null;
  via: Via | null;
  capabilities: readonly Capability[];
  /** the effective record, tokens hashed; null on a draft */
  record: AccessRecord | null;
};

/** The export surface's state: a run in flight (export.run or build.run) and the last finished one. */
export type ArtifactState = { progress: ExportProgress | null; run: ArtifactRun | null };

export type EditorSnapshot = {
  deckId: string;
  author: Author;
  document: DeckDocument;
  /** rendered HTML per slide id, from renderSlide over the current document */
  html: ReadonlyMap<string, string>;
  /** the last revision the server confirmed (the last checkpoint, SPEC-3 3.6) */
  serverRevision: number;
  /** operations pending or retained (SPEC-3 3.6: "Saving…" while pending + retained > 0) */
  pending: number;
  /**
   * The deck writes of this tab that run on the server (asset.add, asset.dither,
   * material.capture) from the call to the answer: the room counts such a write only once it
   * comes back over the stream, and a picture upload runs for seconds before that.
   */
  serverWrites: number;
  /** the room client's status, null before the stream opened */
  sync: SyncStatus | null;
  /** the room's roster as the stream told it */
  roster: readonly RosterEntry[];
  /**
   * Every client id this tab was issued on this deck, the current one last (hotfix 2 cause B3;
   * editor/client-ids.ts): a roster row with any of them is this tab, never a collaborator. A
   * reload or a remount gives the tab a new id while the earlier one may still stand in a roster.
   */
  ownClientIds: readonly string[];
  /** the collaborator this tab follows (SPEC-3 4.4) */
  following: string | null;
  /** the operations the room returned with their content */
  rejects: readonly RejectNotice[];
  /** a closed tab's queue offered on this open (SPEC-3 0.7) */
  persisted: PersistedOffer | null;
  /** the name prompt of 0.18 is open */
  namePrompt: boolean;
  /** View > Live pointers > Show collaborator pointers (SPEC-3 4.6), on by default */
  pointersVisible: boolean;
  /** Show my pointer (SPEC-3 4.6): the toolbar toggle's pressed state, mirrored from the room's presence */
  pointerOn: boolean;
  comments: CommentsState;
  inbox: InboxState;
  access: AccessFacts;
  external: External | null;
  versions: readonly Version[];
  leases: readonly Lease[];
  history: {
    entries: readonly HistoryEntry[];
    log: readonly HistoryStep[];
    /** the undo stack as Version rows (n = the entry id), what the History section lists */
    versions: readonly Version[];
    canUndo: boolean;
    canRedo: boolean;
  };
  activeSlide: string;
  view: EditorView;
  /** the stage scale view.zoom set, or 'fit' (gslides-parity SPEC 7.2.16); the Sheet draws it (B4) */
  zoom: number | 'fit';
  /** the sheet point view.zoom keeps under the stage centre, the sheet centre when null (gslides-parity SPEC-2 0.81) */
  zoomCenter: { x: number; y: number } | null;
  selection: Selection | null;
  /** the last write or action error, for the toast and the status chip */
  error: string | null;
  /** Cmd S asked for a version note */
  versionPrompt: boolean;
  /** the Export menu's run in flight and the last report card */
  artifact: ArtifactState;
};

/**
 * The shell's snackbar with one action, as EditorShellState.say offers it, and the right panel
 * the shell shows (`EditorShellState.panel`): ShellBridge attaches the shell state on every
 * render, so the controller reads the panel there and ends a follow when Version history opens
 * (follow-rules.ts endsFollowOnPanel; docs/REALTIME.md 2 row realtime.follow.for-everyone).
 */
export type EditorShellSnack = {
  say: (text: string, action?: { label: string; run: () => void }) => void;
  panel?: string | null;
};

export type EditorController = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => EditorSnapshot;
  start: () => void;
  stop: () => void;
  attachShell: (shell: ShellState) => void;
  /**
   * The editor shell's snackbar with one action (docs/archive/rounds/PRODUCT.md 6.1): the outside write's Undo
   * and the accept's; ShellBridge hands it over (build/b6.md R10); without it the sentences
   * reach the plain snackbar with no action
   */
  attachEditorShell: (api: EditorShellSnack | null) => void;
  /**
   * Accept a card of the assist (6.1, 6.2): the card re based on the document as it stands,
   * written as one commit labelled "Assist: <sentence>" with the `ext.assist` marks, so Cmd+Z is
   * the step back and Change history lists it once
   */
  acceptAssist: (
    card: unknown,
  ) => Promise<{ revision: number; slideIds: string[]; sentence: string }>;
  /** re-posts this tab's presence now, so a typed display name reaches the other browsers' chips ahead of the heartbeat (b1.md R18) */
  refreshPresence: () => void;
  /** the answer of Change name or Change avatar the editor wrote back (docs/archive/rounds/PEOPLE.md 3.11), so describe().state.account reads what the own chip draws until the room's own row carries it */
  noteOwnAnswer: (facts: MeAnswerFacts) => void;
  /**
   * the caller's own identity when it lands after the mount (the draft of /new reads it apart from
   * the draft, page-parts/new-page.tsx): every own surface, the comment and inbox names and the
   * name prompt of the next edit read it from then on
   */
  adoptIdentity: (identity: NonNullable<EditorDeck['identity']>) => void;
  setActiveSlide: (slideId: string) => void;
  select: (selection: Selection | null) => void;
  /** one Write: applied locally now, sent through the room; resolves when the room admitted it */
  commit: (mutations: Mutation[], label: string) => Promise<Committed>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  undoTo: (id: number) => Promise<void>;
  /** dismisses a reject notice */
  dismissReject: (opId: string) => void;
  reload: () => Promise<void>;
  /* round three (SPEC-3 3.6, 4.4, 4.11) */
  followClient: (clientId: string) => void;
  unfollow: () => void;
  goToClient: (clientId: string) => void;
  setPointerOn: (on: boolean) => void;
  /** View > Live pointers > Show collaborator pointers (SPEC-3 4.6) */
  setPointersVisible: (on: boolean) => void;
  /** the tab's own presence state, from the shell and the stage */
  reportPresence: (state: Partial<Omit<PresencePost, 'clientId' | 'clock'>>) => void;
  /* round three comments and the inbox (SPEC-3 5.3, 5.5) */
  /** the threads as the chrome reads them, anchors resolved against the current document */
  threadViews: () => readonly CommentThreadView[];
  /**
   * who is who on this deck (docs/archive/rounds/PEOPLE.md 3.8, 3.17): the payload's resolved people under the
   * roster and the caller, labels disambiguated, keyed by principal id; the shell input's
   * `identities` for the version rows, the comment cards and the Share dialog
   */
  identities: () => Readonly<Record<string, IdentityView>>;
  inboxViews: () => readonly InboxItemView[];
  /** `comment.list` again; the stream's comment entries schedule it too */
  refreshComments: () => Promise<void>;
  refreshInbox: () => Promise<void>;
  /** a comment or notification action through the dispatcher, then the sidecar and the inbox re-read */
  roomAction: (action: ActionId, input: unknown) => Promise<unknown>;
  setCommentsDisplay: (display: CommentsDisplay) => void;
  openComment: (threadId: string | null) => void;
  /** an inbox row's click: the slide, the card, the row read */
  openInboxItem: (item: InboxItemView) => void;
  promptName: (open: boolean) => void;
  /** the stage reports an inline text session opening or closing; a due name prompt opens at the close */
  noteInlineSession: (active: boolean) => void;
  saveVersion: (note: string) => Promise<Version>;
  restoreVersion: (n: number) => Promise<{ revision: number }>;
  refreshVersions: () => Promise<Version[]>;
  promptVersion: (open: boolean) => void;
  readSource: () => string;
  /** the validator behind the source drawer's Apply and the window API's applySource */
  validateSource: (source: string) => { slide: Slide | null; issues: Issue[]; error?: string };
  applySource: (source: string) => Promise<void>;
  invoke: (action: string, input?: unknown) => Promise<unknown>;
  editorAdapter: () => StudioAdapter;
  viewerAdapter: () => StudioAdapter;
  clearError: () => void;
  findingsFor: (slideId: string) => Finding[];
  allFindings: () => Finding[];
  /** the Edit | View seg's state, for view.* results */
  setEditing: (enabled: boolean) => void;
  /** export.run posts the sync route instead of queueing a job (a hosted studio); the play list longer than `batchSize` runs in batches (SPEC-2 8.1) */
  setExportSync: (enabled: boolean, batchSize?: number) => void;
  /** what the shell shows, from ShellBridge */
  setView: (view: EditorView) => void;
  /** the editor shell's stored settings (Tools > Advanced tools among them), for describe().state.settings (docs/FOCUS.md 3.1) */
  setShellSettings: (settings: Readonly<Record<string, boolean | string>>) => void;
  /** the last gesture's frame record from the stage, for describe().state.gesture (docs/archive/rounds/OBJECTS.md 2.4; objects/build/b1.md request 1) */
  setGestureRecord: (report: GestureReport | null) => void;
  /** the shell's toast */
  say: (message: string) => void;
  /** the validator behind every applySource: the slide, or a RangeError (unknown slide) or TypeError */
  assertSource: (source: string) => Slide;
  /** History's "Undo to here": undoes every entry after the one with this id */
  undoAfter: (id: number) => Promise<void>;
  /** renders the missing thumbnails of a theme once per session (M3 item 5) */
  warmThumbs: (theme: Theme) => void;
  /** a fresh one-time URL for a file of the last run, then the browser's download */
  downloadArtifact: (run: ArtifactRun, file: ExportDownload) => Promise<void>;
  /** closes the report card */
  clearArtifact: () => void;
};

export function lintLists() {
  return { properNouns: PROPER_NOUNS, tokens: PRODUCT_TOKENS, iconNames: ICON_NAMES };
}

/** Sections with their slides numbered and titled (the `outline` of the slide actions). */
function outlineOf(document: DeckDocument) {
  let n = 0;
  return document.deck.sections.map((section) => ({
    id: section.id,
    name: section.name,
    slides: section.slideIds.map((id) => {
      n += 1;
      const slide = document.slides[id];
      return {
        id,
        n,
        title: slide === undefined ? id : slideTitle(slide, n),
        kind: slide?.kind ?? ('content' as const),
      };
    }),
  }));
}

/**
 * The words that changed between two texts (docs/archive/rounds/POLISH.md item 117): the common head and tail
 * of the word lists leave, and what is left reads "renewal became contract"; an insertion reads
 * "added <words>", a deletion "removed <words>". Each side is cut at 40 characters.
 */
export function changedWords(from: string, to: string): string {
  const a = from.split(/\s+/).filter((word) => word !== '');
  const b = to.split(/\s+/).filter((word) => word !== '');
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail += 1;
  const cut = (text: string): string =>
    text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text;
  const removed = cut(a.slice(head, a.length - tail).join(' '));
  const added = cut(b.slice(head, b.length - tail).join(' '));
  if (removed === '' && added === '') return cut(to);
  if (removed === '') return `added ${added}`;
  if (added === '') return `removed ${removed}`;
  return `${removed} became ${added}`;
}

/**
 * The validator's refusal of a write, or null when every slide it touches validates after it
 * (B1's R10). The reducer runs on a clone; a reducer refusal (a missing slide or block) is left
 * to the room's own apply, whose sentence the card carries.
 */
export function validateBeforeApply(
  document: DeckDocument,
  mutations: ReadonlyArray<Mutation>,
): TypeError | null {
  let next: DeckDocument;
  try {
    next = applyMutations(document, mutations).document;
  } catch {
    return null;
  }
  const touched = new Set<string>();
  for (const mutation of mutations) {
    const slideId = (mutation as { slideId?: unknown }).slideId;
    if (typeof slideId === 'string') touched.add(slideId);
  }
  for (const slideId of touched) {
    const slide = next.slides[slideId];
    if (slide === undefined) continue;
    const result = validateSlide(slide, `slides/${slideId}.json`);
    const blocking = result.issues.find((issue) => issue.severity === 3);
    if (!result.ok && blocking !== undefined)
      return new TypeError(
        `${blocking.file ?? `slides/${slideId}.json`}${blocking.pointer ?? ''}: ${blocking.message}`,
      );
  }
  return null;
}

export function slideOrder(document: DeckDocument): string[] {
  return document.deck.sections.flatMap((section) => section.slideIds);
}

/**
 * The slide that takes the current one's place when a write, an undo or an external change
 * removes it (gslides-parity SPEC 4.1; Google selects the slide that moves into the deleted
 * slide's position, and the previous slide when the last one was deleted): the slide now at the
 * removed slide's index, clamped to the end; the first slide when the current id was never in
 * the order (an empty deck that gained its first slide). Null while the current slide still
 * exists, so nothing moves; the empty string when the deck has no slides left.
 */
function replacementSlide(
  before: readonly string[],
  after: readonly string[],
  active: string,
): string | null {
  if (active !== '' && after.includes(active)) return null;
  const at = before.indexOf(active);
  if (at < 0) return after[0] ?? '';
  return after[Math.min(at, after.length - 1)] ?? '';
}

/** True for a mutation that changes no slide file on its own (order, assets, manifest, restore). */
function isDeckLevel(mutation: Mutation): boolean {
  return (
    mutation.op === 'section.set' ||
    mutation.op === 'asset.set' ||
    mutation.op === 'asset.remove' ||
    mutation.op === 'deck.set' ||
    mutation.op === 'version.restore'
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * A browser download of a URL the server signed (tokens.ts). An address of ours is fetched by
 * the page and saved from its bytes, so the download carries the page's headers and cookies, a
 * refusal (a spent token, a quota, a missing bearer) rejects with the server's sentence instead
 * of a cancelled download the page never hears of, and a redirect never navigates the tab; an
 * address on another origin (the public Blob host's stored copies) is the anchor click
 * (@turboslide/chrome/download; the return round fix round, VERIFICATION.md R1-F5).
 */
export async function triggerDownload(url: string): Promise<PageDownload | null> {
  return downloadFromPage(url);
}

/**
 * The cadence of the progress poll beside a sync export: twice the queued path's, because a six
 * slide PowerPoint file on a checkout is done inside a few seconds and the words should still
 * move slide by slide (the row export.download.progress-per-slide); a poll is one small read.
 */
const SYNC_PROGRESS_POLL_MS = 500;

/** A fresh sync progress id, `sync-<base36 time>-<8 hex>` (server/export-jobs.ts `SYNC_PROGRESS_JOB_PATTERN`), minted on the page. */
function newSyncProgressJobId(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `sync-${Date.now().toString(36)}-${hex}`;
}

/** A stored copy is asked for as an attachment (Vercel Blob honours `download=1`); a route of ours already is one. */
function downloadUrlOf(url: string): string {
  if (url.startsWith('/')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}download=1`;
}

/**
 * A hosted studio's export (docs/hosting.md): one call to the syncExport server function runs the
 * export inside that request and answers the report with the files' URLs (the same runSyncExport
 * and the same JSON as POST /api/export/:deckId?sync=1&format=json), because a job queued by one
 * function invocation is not visible to the next; the download then fetches the URL (a stored copy
 * on the blob backend, this instance's job file on the tmp backend). It is a server function, not
 * a fetch of the route, so the route can require TURBOSLIDE_TOKEN (SPEC 11; docs/hosting.md
 * section 6, option 2) while the page never holds the token.
 */
async function runSyncExport(
  backend: EditorBackend,
  deckId: string,
  input: ExportRunInput,
  onLine?: (line: string | undefined, rows?: ReadonlyArray<ExportReportRowEntry>) => void,
): Promise<Extract<ArtifactRun, { kind: 'export' }>> {
  /* the per slide progress beside the call (b7.md FR4; the row export.download.progress-per-slide):
     the page mints the progress record's id, the server writes "slide k of n" under it while the
     export runs, and a poll every EXPORT_POLL_MS reads it until the call settles; a poll that
     fails is skipped, never the export */
  const progressJobId = onLine === undefined ? undefined : newSyncProgressJobId();
  const call = backend.syncExport({
    deckId,
    input,
    ...(progressJobId === undefined ? {} : { progressJobId }),
  });
  let settled = false;
  const poll = async (): Promise<void> => {
    if (progressJobId === undefined || onLine === undefined) return;
    await sleep(SYNC_PROGRESS_POLL_MS);
    while (!settled) {
      try {
        const answer = await backend.pollExport({ jobId: progressJobId });
        if (settled) break;
        /* the report rows of the export's wait for a pending shader frame ride the same poll
           (the features round, ship two, docs/archive/rounds/FEATURES.md 5.5; build/b7.md R1) */
        const rows = answer.rows !== undefined && answer.rows.length > 0 ? answer.rows : undefined;
        if (answer.line || rows !== undefined) onLine(answer.line || undefined, rows);
      } catch {
        // a poll that fails is skipped; the export goes on
      }
      await sleep(SYNC_PROGRESS_POLL_MS);
    }
  };
  const polling = poll();
  let body: SyncExportAnswer;
  try {
    body = await call;
  } finally {
    settled = true;
  }
  await polling.catch(() => undefined);
  return {
    kind: 'export',
    input: menuInputOf(input),
    report: body.report,
    downloads: body.files.map(({ name, bytes, url }) => ({
      name,
      bytes,
      ...(url !== null ? { url } : {}),
    })),
    jobId: body.summary.job,
    ms: body.summary.ms,
  };
}

/** The menu's shape of an export.run input, for the report card's title (defaults as the action's). */
function menuInputOf(input: ExportRunInput): ExportOptions {
  return {
    format: 'pptx',
    mode: input.mode ?? 'flatten',
    theme: input.theme ?? ['light', 'dark'],
    fonts: input.fonts ?? DEFAULT_EXPORT_FONT_SET,
    ...(input.embedFonts === true ? { embedFonts: true as const } : {}),
    ...(input.headings === 'raster' ? { headings: 'raster' as const } : {}),
    verify: input.verify ?? false,
  };
}

/** True for the three text run ops the admission transforms and the reducer follows the title from (docs/archive/rounds/SYNC.md 3.4). */
function isTextRunMutation(
  mutation: Mutation,
): mutation is Extract<Mutation, { op: 'text.splice' | 'text.mark' | 'text.replace' }> {
  return (
    mutation.op === 'text.splice' || mutation.op === 'text.mark' || mutation.op === 'text.replace'
  );
}

/**
 * True for a text run on a title or statement slide's field: `blockId` names the field on a
 * slide of that kind and `path` is the field's pointer (schema mutations.ts `slideFieldOf`,
 * `slideFieldPath`; docs/archive/rounds/SYNC.md 3.4). Such a write addresses no block, so it never asks for the
 * canvas conversion a format write on the field object does (convert-first.ts).
 */
function isSlideFieldTextRun(document: DeckDocument, mutation: Mutation): boolean {
  if (!isTextRunMutation(mutation)) return false;
  const slide = document.slides[mutation.slideId];
  if (slide === undefined) return false;
  const field = slideFieldOf(slide, mutation.blockId);
  return field !== null && mutation.path === slideFieldPath(field);
}

/**
 * What the resync read answers the room client beside the document. The origins
 * (docs/archive/rounds/SYNC.md 3.2; write.ts `readEditorDeck` with `since` answers
 * `EditorDeck.origins`, B3's half): the records above the tab's old position that name their
 * origin, each with the seq its commit made and the op ids it folded, the newest
 * RESYNC_ORIGINS_MAX of them. The position (hardening HR-RC#7, RELIABILITY-17): the stream
 * position of the document on the tier the read ran on, the payload's `room.seq` and
 * `room.tier`; on the do tier the tab's position becomes it, and a document at another position
 * than the tab's returns the pending typed text as cards. The bound: the read's `bounded`, set
 * when the records did not reach the old position (the server half, HR-RT#15); on the blob tier
 * the room client also reads it off a head more than REPLAY_MAX_ENTRIES above the old position.
 * The payload is parsed JSON, so each field is checked before the room client reads it; a
 * payload without a field answers without it, and the room client keeps its reading as before.
 */
export function resyncAnswerOf(
  payload: Pick<EditorDeck, 'origins' | 'room'> & { bounded?: unknown },
): Omit<ResyncAnswer, 'document'> {
  const origins: ResyncOrigin[] = [];
  for (const row of payload.origins ?? []) {
    if (typeof row !== 'object' || row === null) continue;
    const { seq, opIds } = row as { seq?: unknown; opIds?: unknown };
    if (typeof seq !== 'number' || !Number.isInteger(seq) || !Array.isArray(opIds)) continue;
    const ids = opIds.filter((id): id is string => typeof id === 'string' && id !== '');
    if (ids.length > 0) origins.push({ seq, opIds: ids });
  }
  const seq: unknown = payload.room?.seq;
  const tier: unknown = payload.room?.tier;
  const known = REALTIME_TIERS.find((word) => word === tier);
  return {
    ...(origins.length === 0 ? {} : { origins }),
    ...(payload.bounded === true ? { bounded: true } : {}),
    ...(typeof seq === 'number' && Number.isInteger(seq) && seq >= 0 && known !== undefined
      ? { position: { seq, tier: known } }
      : {}),
  };
}

/**
 * The sentence the viewer owner's window API answers for a write it does not take (SPEC-3 6.8;
 * VERIFICATION-3 finding 44): a person without the write capability is told what they can do and
 * what to ask for, never a role they lack or an internal noun; an editor in Viewing or Commenting
 * mode is told where the mode switch is; and an editor whose presentation is in the trash is told
 * that, with the way back (the banner's Restore, or `deck.restore` through the same API), since
 * no mode switch exists for it. The objects round's verifier read the mode sentence on a deck
 * another lane's store sweep had trashed under the walk (pass 1 finding 6: the fresh deck's
 * writes refused with "needs Editing mode" while the banner read "This presentation is in the
 * trash"), and 183 rows were read as not driven behind a sentence that named the wrong cause.
 */
export function viewerRefusal(action: string, facts: { write: boolean; trashed: boolean }): string {
  if (!facts.write) return `${REFUSALS.viewOnly}. ${REFUSALS.requestEditAccess} to change it.`;
  if (facts.trashed) {
    const state = HOME.inTrash.split(' · ')[0] ?? HOME.inTrash;
    return `${state}, so "${action}" is refused; ${HOME.restore} it from the banner or with deck.restore first.`;
  }
  return `"${action}" needs Editing mode; switch View > Mode to Editing for it.`;
}

export function createEditorController(init: {
  deckId: string;
  author: Author;
  payload: EditorDeck;
  /** deck.create from this editor: open the new deck */
  onDeckCreated?: (deckId: string) => void;
  /** the thread whose card opens on load (`?comment=`) */
  initialThread?: string;
  /** the backend this controller runs on (backend.ts); the document's bound one by default */
  backend?: EditorBackend;
}): EditorController {
  const { deckId, author } = init;
  const backend = init.backend ?? editorBackend();
  const history = createEditHistory();
  /* the local revision each history entry produced, for the History rows */
  const revisionOf = new Map<number, number>();
  /* the room client's clock at each history entry, so an undo transforms past what landed since */
  const clockOf = new Map<number, number>();
  /* the bursts of a typing group with their own clocks, so each segment of an undo or redo is
     transformed past what landed since its own burst (undo-bursts.ts; s2.md S2-R3) */
  const burstsOf = new Map<number, Burst[]>();
  const warmed = new Set<Theme>();
  /**
   * The home card of this deck (the first slide at the deck's revision, `/decks`) is warmed once
   * per session after the first saved write (gslides-parity SPEC-4 3.2, PP 3.2 item 4): one
   * render request, answered after the page's own work, so the card is current when the person
   * goes back to the list instead of a Chromium render on that visit (R04: 5.1 s).
   */
  let homeCardWarmed = false;
  /* true once this tab committed a write through the room, so a checkpoint means a save of ours */
  let wroteInSession = false;
  const warmHomeCard = (): void => {
    if (homeCardWarmed) return;
    const first = slideOrder(latest().document)[0];
    if (first === undefined) return;
    homeCardWarmed = true;
    backend
      .warmThumbnails({ data: { deckId, theme: readTheme(), slideIds: [first] } })
      .catch(() => undefined);
  };
  const listeners = new Set<() => void>();
  let alive = false;
  let shell: ShellState | null = null;
  /* the editor shell's snackbar with an action (docs/archive/rounds/PRODUCT.md 6.1), from ShellBridge */
  let editorShell: EditorShellSnack | null = null;
  /* the editor shell's open panel at the last attach, for the Version history follow trigger */
  let shellPanel: string | null = null;
  /* the document before the last remote op applied, for the inverse of an outside write (6.1) */
  let beforeRemote: DeckDocument | null = null;
  /** told once with the mutations of the next write the store shim applies locally (select-after-write.ts) */
  let onLocalApply: ((mutations: readonly Mutation[]) => void) | null = null;
  /* the editor shell's stored settings, for describe().state.settings (docs/FOCUS.md 3.1) */
  let shellSettings: Readonly<Record<string, boolean | string>> = {};
  /* the last ended gesture's frame record (frames, maxMs, meanMs, skipped, degraded), for describe().state.gesture (docs/archive/rounds/OBJECTS.md 2.4) */
  let gestureRecord: GestureReport | null = null;
  let findingsCache: { document: DeckDocument; findings: Finding[] } | null = null;
  let room: RoomClient | null = null;
  let draftChain: Promise<unknown> = Promise.resolve();
  /**
   * The highest revision a server side write of this tab answered (asset.add and the rest, the
   * assist's Accept, slide.import): a resync that lands at or below it brought the tab's own write
   * and nothing unseen, so `onResync` keeps the undo history and shows no banner (the features
   * round, ship one; `settleOwnWrite` sets it before it resyncs). It only ever advances, so a
   * later external write at a higher revision still shows the banner. Folded into the resync's
   * `resyncBroughtUnseen` check instead of published as `serverRevision`, so the reported revision
   * moves with the document, not ahead of it (assist.rewrite.card-accept-undo read the body
   * unchanged after the revision moved on the preview).
   */
  let ownAnsweredRevision = 0;
  /** True for a document that holds the tab's own server side write while it settles (B4's R16). */
  let ownWriteMatch: ((document: DeckDocument) => boolean) | null = null;
  /* the typing group (SPEC 7.2.15): keystrokes on one Text inside 400 ms are one Cmd Z. The group
     is measured between keystrokes (undo-bursts.ts typingGroupFor): the last group's last key and
     this burst's first key, read from the document's keydown into `keyClock`. Before the polish
     round's fix round 2 the clocks compared were the bursts' commits, and a burst is written 100 ms
     after the keys pause, so a title typed without a pause split into two Cmd+Z steps whenever one
     key gap over 100 ms fell mid word: the first burst (the draft's first write) and the rest
     (VERIFICATION.md "Polish round, pass 2" finding 3; docs/gslides-parity/polish/build/b5.md
     "Polish round fix round 2"). Every write path records through `recordEdit` (the draft's first
     write, a burst queued during its flight, a write through the room), so the group holds across
     the draft's first landing. */
  let lastTyping: TypingGroup | null = null;
  const keyClock: KeyClock = { first: null, last: 0 };
  /* a burst is written about 100 ms after its last key; a key clock older than this at the commit
     belongs to no burst (a key in a dialog's field, a shortcut letter) and the commit's own clock
     stands in, as before the fix round */
  const KEY_CLOCK_STALE_MS = 1000;
  /**
   * The history's entry for an edit this tab made: a typing burst joins the open typing group
   * when it names the same Text and its first keystroke fell inside TEXT_UNDO_GROUP_MS of the
   * group's last one (typingGroupFor), else it starts an entry of its own; the group stays open
   * only while it is the newest entry, so any other write between two bursts closes it. Returns
   * the entry (joined or new) and whether it was joined; the caller records the clocks
   * (`revisionOf`, `clockOf`, `burstsOf`) its transport knows.
   */
  const recordEdit = (
    mutations: Mutation[],
    inverse: Mutation[],
    label: string,
  ): { entry: HistoryEntry; joined: boolean } => {
    const key = typingKeyOf(mutations);
    const nowMs = Date.now();
    const keys: KeyClock =
      keyClock.first !== null && nowMs - keyClock.last <= KEY_CLOCK_STALE_MS
        ? { ...keyClock }
        : { first: null, last: 0 };
    if (key !== null) keyClock.first = null;
    const groupId = typingGroupFor(lastTyping, key, keys, nowMs, TEXT_UNDO_GROUP_MS);
    const entries = history.entries();
    const newest = entries[entries.length - 1];
    if (groupId !== null && newest !== undefined && newest.id === groupId) {
      newest.mutations.push(...mutations);
      newest.inverse.unshift(...inverse);
      lastTyping = typingGroupAfter(newest.id, key, keys, nowMs);
      return { entry: newest, joined: true };
    }
    const entry = history.push({ mutations, inverse, label });
    lastTyping = typingGroupAfter(entry.id, key, keys, nowMs);
    return { entry, joined: false };
  };
  /** One burst's clocks for `burstsOf`: appended to the entry's list, or the list's first when none is kept yet. */
  const recordBurst = (entryId: number, burst: Burst): void => {
    const list = burstsOf.get(entryId);
    if (list === undefined) {
      burstsOf.set(entryId, [burst]);
      if (!clockOf.has(entryId)) clockOf.set(entryId, burst.at);
    } else list.push(burst);
  };
  let versionsTimer: ReturnType<typeof setTimeout> | undefined;
  /* the payload's, or the one /new reads after the mount (`adoptIdentity`) */
  let identity = init.payload.identity;
  const pendingStore = backend.pendingStore();
  /* the tab's memory of its client ids (hotfix 2 cause B1): sessionStorage on the server backend */
  const idStorage = () => backend.idStorage(author);

  const initialOrder = slideOrder(init.payload.document);
  let snapshot: EditorSnapshot = {
    deckId,
    author,
    document: init.payload.document,
    html: new Map(),
    serverRevision: init.payload.document.deck.revision,
    pending: 0,
    serverWrites: 0,
    sync: null,
    roster: [],
    ownClientIds: readClientIds(idStorage(), deckId),
    following: null,
    rejects: [],
    persisted: null,
    namePrompt: false,
    pointersVisible: true,
    pointerOn: false,
    comments: {
      threads: [],
      revision: 0,
      display: 'all',
      openThreadId: init.initialThread ?? null,
      loaded: false,
    },
    inbox: { items: [], unread: 0, loaded: false },
    access: {
      role: init.payload.role ?? null,
      via: init.payload.via ?? null,
      capabilities: init.payload.capabilities ?? [],
      record: init.payload.access ?? null,
    },
    external: null,
    versions: init.payload.versions,
    leases: init.payload.leases,
    history: { entries: [], log: [], versions: [], canUndo: false, canRedo: false },
    activeSlide: initialOrder[0] ?? '',
    view: { mode: 'slide', present: false },
    zoom: 'fit',
    zoomCenter: null,
    selection: null,
    error: null,
    versionPrompt: false,
    artifact: { progress: null, run: null },
  };

  /* the current snapshot through a call, so a check after an await reads the fresh one */
  const latest = (): EditorSnapshot => snapshot;

  const historyVersions = (): Version[] =>
    history.entries().map((entry) => ({
      n: entry.id,
      revision: revisionOf.get(entry.id) ?? 0,
      author,
      note: entry.label,
      createdAt: entry.at,
      mutations: entry.mutations,
    }));

  const publish = (patch: Partial<EditorSnapshot>): void => {
    snapshot = {
      ...snapshot,
      ...patch,
      history: {
        entries: history.entries(),
        log: history.log(),
        versions: historyVersions(),
        canUndo: history.canUndo(),
        canRedo: history.canRedo(),
      },
    };
    for (const listener of listeners) listener();
  };

  /**
   * renderSlide over the document for the slides not yet cached (SPEC 5.2: one renderer), through
   * the module level memo (gslides-parity SPEC-4 3.2, PP 5 "Memoized renderSlide"): a deck level
   * write that drops every slide's HTML (`changedBy` says 'all' for `deck.set`, a guide, a rename,
   * `section.set`) re-renders none of the slides whose stamp and deck inputs are unchanged.
   */
  const renderMissing = (
    document: DeckDocument,
    html: Map<string, string>,
    theme: Theme = readTheme(),
  ): Map<string, string> => {
    const deckKey = renderDeckStamp(document.deck, theme, backend.assetBase(deckId));
    for (const id of slideOrder(document)) {
      if (html.has(id)) continue;
      const slide = document.slides[id];
      if (!slide) continue;
      // an html block renders its plate until the page's parser has loaded (HR-W#6), so the
      // parser's state is part of the key
      const key = `${slideStamp(slide)}|${deckKey}|${purifierNow() === null ? 'plate' : 'parser'}`;
      const cached = RENDER_MEMO.get(key);
      if (cached !== undefined) {
        // a hit moves to the newest end, so the map's insertion order is the eviction order
        RENDER_MEMO.delete(key);
        RENDER_MEMO.set(key, cached);
        html.set(id, cached);
        continue;
      }
      const rendered = renderSlide(document.deck, slide, {
        theme,
        chrome: true,
        assetBase: backend.assetBase(deckId),
        blockAttrs: true,
        gtWord: true,
        // the filmstrip's clones offer a picture's 400 px copy (HR-PC#6, viewer small-copies.ts)
        thumbs: true,
      }).html;
      RENDER_MEMO.set(key, rendered);
      if (RENDER_MEMO.size > RENDER_MEMO_LIMIT) {
        const oldest = RENDER_MEMO.keys().next().value;
        if (oldest !== undefined) RENDER_MEMO.delete(oldest);
      }
      html.set(id, rendered);
    }
    return html;
  };

  /* The first snapshot carries every slide's markup, so the server render of /edit draws the
     stage and the filmstrip cards before the editor hydrates (docs/REBUILD.md 2.4 E1 and E5). It
     renders with DEFAULT_THEME on both sides: the server has no page theme, and the client's first
     render must match the server's markup to hydrate. start() renders again with the page's theme
     (setDocument 'all', through the memo), which changes nothing when the two agree. */
  snapshot = { ...snapshot, html: renderMissing(snapshot.document, new Map(), DEFAULT_THEME) };

  /* the shell knows a new item after its next render: a select that found nothing runs once more
     when the filmstrip has rendered the id's card, checked on every animation frame for up to 2 s
     (gslides-parity SPEC-2 8.5, 0.35; measured in round one: the new slide stayed unselected one
     run in five on a loaded machine, and one extra frame was not always enough). The select runs
     at most twice: a select is a hash navigation, and repeating it every frame cleared the
     snackbar the removal had just shown */
  /**
   * Selects the slide a write made (the copy, the new slide) once the write is acknowledged. With
   * `from` (the slide that was active when the write was asked for) the selection lands only while
   * the person has not moved on since: the acknowledgement is the memory tier's two second
   * checkpoint idle, and a late `select` overrode the two cards the person had picked in between
   * (C2-F21 `slides.duplicate.two-selected-menu`; select-after-write.ts).
   */
  /**
   * Arms the selection of the last slide a write inserts, at the local apply (the store shim's
   * write tells `onLocalApply`), so the copy of Duplicate slide and the slide of New slide are
   * selected the moment they exist, as Google does, and never two seconds later over a card the
   * person picked since (C2-F21 `slides.duplicate.two-selected-menu`). `settle` runs after the
   * acknowledgement with the id the action answered: the fallback when the apply told nothing
   * (a draft's first writes go through `draftCommit`, which has no local apply hook).
   */
  const selectInsertedAtApply = (): { settle: (slideId: string | undefined) => void } => {
    const from = shell?.active ?? snapshot.activeSlide;
    let selected = false;
    onLocalApply = (mutations) => {
      const inserted = mutations.flatMap((mutation) =>
        mutation.op === 'slide.insert' ? [mutation.slide.id] : [],
      );
      const last = inserted[inserted.length - 1];
      if (last === undefined || snapshot.document.slides[last] === undefined) return;
      selected = true;
      selectSoon(last, from);
    };
    return {
      settle: (slideId) => {
        if (onLocalApply !== null) onLocalApply = null;
        if (!selected && slideId !== undefined) selectSoon(slideId, from);
      },
    };
  };

  const selectSoon = (slideId: string, from?: string | null): void => {
    if (!keepsPlace(shell?.active, from, slideId)) return;
    shell?.select(slideId);
    if (typeof requestAnimationFrame !== 'function' || typeof document === 'undefined') return;
    const until = Date.now() + 2_000;
    const tick = (): void => {
      if (shell?.active === slideId) return;
      if (!keepsPlace(shell?.active, from, slideId)) return;
      const card = document.querySelector(`.ts-filmstrip .ts-card[data-id="${slideId}"]`);
      if (card !== null) {
        shell?.select(slideId);
        return;
      }
      if (Date.now() < until) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  /**
   * Replaces the document and drops the cached HTML of the slides that changed ('all' after a
   * reload). When the change removed the current slide (Delete, an undone New slide or Duplicate,
   * an external write), the slide that took its place becomes current on the snapshot and on the
   * shell, so describe().state, the filmstrip's ring and the next insert never name a slide the
   * deck no longer has (gslides-parity SPEC 4.1; `replacementSlide`).
   */
  const setDocument = (document: DeckDocument, changed: readonly string[] | 'all'): void => {
    const html = changed === 'all' ? new Map<string, string>() : new Map(snapshot.html);
    if (changed !== 'all') for (const id of changed) html.delete(id);
    for (const id of html.keys()) if (document.slides[id] === undefined) html.delete(id);
    findingsCache = null;
    const replacement = replacementSlide(
      slideOrder(snapshot.document),
      slideOrder(document),
      snapshot.activeSlide,
    );
    const moved = replacement !== null && replacement !== snapshot.activeSlide;
    publish({
      document,
      html: renderMissing(document, html),
      ...(moved ? { activeSlide: replacement, selection: null } : {}),
      // the document's revision is the room's confirmed one (pending ops never move it), so the
      // revision describe().state and sync.status report follows it on every path: a remote op
      // folded after a checkpoint, this tab's own apply, a resync (measured before this: 0
      // reported against a document at 3, and a chrome write based on it met a stale base)
      ...(document.deck.revision > snapshot.serverRevision
        ? { serverRevision: document.deck.revision }
        : {}),
    });
    if (moved && replacement !== '') selectSoon(replacement);
  };

  const changedBy = (mutations: ReadonlyArray<Mutation>): readonly string[] | 'all' =>
    mutations.some(isDeckLevel) ? 'all' : touchedSlides(mutations);

  const allFindings = (): Finding[] => {
    if (findingsCache && findingsCache.document === snapshot.document)
      return findingsCache.findings;
    const findings = lintStatic(snapshot.document, lintLists());
    findingsCache = { document: snapshot.document, findings };
    return findings;
  };

  const findingsFor = (slideId: string): Finding[] =>
    allFindings().filter((finding) => finding.slideId === slideId);

  const say = (message: string): void => {
    shell?.say(message);
  };
  /* the product's sentence for an error a server function threw (editor/refusal.ts), at most once
     a minute per sentence so a store that refuses every reload does not fill the snackbar */
  const refusalsSaid = new Map<string, number>();
  const sayRefusal = (error: unknown): void => {
    const sentence = refusalSentence(error);
    const now = Date.now();
    const last = refusalsSaid.get(sentence) ?? 0;
    if (now - last < REFUSAL_SNACKBAR_SPACING_MS) return;
    refusalsSaid.set(sentence, now);
    say(sentence);
  };

  /** Waits until nothing is pending in the room (a named version, a restore). */
  const idle = async (): Promise<void> => {
    await draftChain.catch(() => undefined);
    if (room !== null) {
      await room.flush();
      const until = Date.now() + 10_000;
      while (room.status().pending > 0 && Date.now() < until) await sleep(40);
    }
  };

  // The external revision banner (SPEC 6.7; SPEC-3 R4: it retires for edits that arrive live and
  // stays for a resync, a restore or a CLI write the stream could not replay).
  let externalTimer: ReturnType<typeof setTimeout> | undefined;
  const showExternal = (external: External): void => {
    if (externalTimer !== undefined) clearTimeout(externalTimer);
    publish({ external });
    externalTimer = setTimeout(() => {
      if (latest().external?.revision === external.revision) publish({ external: null });
    }, EXTERNAL_BANNER_MS);
  };

  /**
   * The History panel's version rows re-read from the log, once per burst of the calls that need it.
   * A reader without `history` holds no rows, so every checkpoint frame looks like a gap to them;
   * the server refuses them the log, so the page does not ask.
   */
  const refreshVersionsSoon = (): void => {
    if (versionsTimer !== undefined) clearTimeout(versionsTimer);
    versionsTimer = setTimeout(() => {
      versionsTimer = undefined;
      if (!hasCapability('history')) return;
      backend
        .listVersions({ deckId })
        .then((versions) => publish({ versions }))
        .catch(() => undefined);
    }, 500);
  };

  /**
   * The History panel's rows follow the checkpoint frames (docs/archive/rounds/SYNC.md 3.10; audit-costs item
   * 7): a frame at the revision after the last row appends one row from what it carries (the
   * revision, the author, the note; the record number is the next one, since a named version
   * and a restore append their own rows when they land), and the log is read only when a frame
   * does not continue the rows (a gap after a stream that was down, a named version another tab
   * saved at the same revision, an empty list), when the panel asks (`refreshVersions`,
   * `version.list`) or when a restore lands. An external checkpoint reloads the tab and the
   * reload's payload carries the rows. Before this every edit was followed by a `listVersions`
   * server function 500 ms after its checkpoint, 12 a minute while editing (audit-costs 4.1).
   */
  const noteCheckpointVersion = (event: Extract<RoomEvent, { type: 'checkpoint' }>): void => {
    if (event.external === true) return;
    const rows = latest().versions;
    const last = rows[rows.length - 1];
    if (last !== undefined && event.revision === last.revision + 1) {
      publish({
        versions: [
          ...rows,
          {
            n: last.n + 1,
            revision: event.revision,
            author: event.author,
            note: event.note,
            createdAt: new Date().toISOString(),
            mutations: [],
          },
        ],
      });
      return;
    }
    // a frame at or under the last row's revision with no note repeats a row the tab holds (the
    // blob tier delivers a late frame of an earlier revision after the answer moved the rows)
    if (last !== undefined && event.revision <= last.revision && event.note === '') return;
    refreshVersionsSoon();
  };

  const rejectNoticeOf = (rejected: Rejected & { mutations?: Mutation[] }): RejectNotice => {
    const mutations = rejected.mutations ?? [];
    const text = refusedText(mutations);
    return {
      opId: rejected.opId,
      reason: rejected.reason,
      ...(rejected.message === undefined ? {} : { message: rejected.message }),
      mutations,
      text,
    };
  };

  /**
   * The six ends of a follow (docs/REALTIME.md 2 row realtime.follow.for-everyone; Google's list
   * in audit-people.md section 2; the rules in follow-rules.ts): the own commit (`commit`), the
   * own click or key on another slide (`setActiveSlide`), the own comment (the room's comment
   * writes), Slideshow (`setView`), Version history (the shell's panel at `attachEditorShell`) and
   * the followed client's `leave`. Each calls this, which also tells the room the tab follows
   * nobody, as `unfollow` does, so the roster's own row stops naming the person.
   */
  const stopFollowing = (): void => {
    if (latest().following === null) return;
    publish({ following: null });
    room?.setPresence({ follow: undefined });
  };
  /** The slide the followed person has open, from the roster, or null without one. */
  const followedSlideOf = (): string | null => {
    const id = latest().following;
    if (id === null) return null;
    return latest().roster.find((row) => row.clientId === id)?.slideId ?? null;
  };

  /* the one sentence of a refused change that carried no typed text (item 102) is
     refused-write.ts's `structuralRefusalSentence`, the same sentence the write's caller is
     thrown (`refusedWriteSentence`), so the snackbar shows one sentence however many paths say it */

  /**
   * A collaborator's entry changed a Text (SPEC-3 3.5): every open inline session on that run
   * absorbs the document's new markup (InlineText's TEXT_CHANGED_EVENT), so two people typing in
   * one paragraph converge without a lost keystroke. Own entries are skipped: the editable already
   * holds them.
   */
  /** The shell's snackbar with an action when ShellBridge handed it over, the plain one otherwise. */
  const sayWithAction = (text: string, action?: { label: string; run: () => void }): void => {
    if (editorShell !== null) editorShell.say(text, action);
    else say(text);
  };

  /**
   * An outside write by an agent author that arrived live (docs/archive/rounds/PRODUCT.md 6.1 "Outside writes";
   * audit-assist 1, 7): the snackbar names the slide and the change with Undo for the snackbar's
   * hold, the Undo writes the inverse as this seller (one commit, on this seller's stack, so the
   * seller's own last edit stays), and the auto title rule follows a write to the first title
   * whoever wrote it, so the deck's name and the tab no longer diverge from the slide. Before this
   * the slide changed with no banner and Cmd+Z took the seller's own last edit back instead.
   */
  /**
   * The stills an agent's write left stale (shader.insert, shader.set /anchor over HTTP or MCP;
   * the post-deploy review: eight agent inserts exported as grey boxes and a moved anchor kept the
   * 5.5 s frame while an editor sat open for 60 s). No tab of the room made that write, so no
   * tab's own commit schedules the still (`afterCommit`): an editor that can write the deck
   * captures what the write left stale once the document has taken it, as it does on open. A
   * person's write in another tab stays that tab's to capture.
   */
  const captureAgentStills = (entries: ReadonlyArray<Entry>): void => {
    if (room === null || !hasCapability('write')) return;
    const outside = agentWroteOutside(entries, {
      clientId: room.clientId(),
      earlierIds: latest().ownClientIds,
      assistNotes: ownAssistNotes,
    });
    if (!outside) return;
    setTimeout(() => {
      if (alive) shaderFrames.scheduleStale();
    }, 0);
  };

  const announceAgentWrite = (entries: ReadonlyArray<Entry>): void => {
    if (room === null) return;
    const client = room;
    /* the gate (follow-rules.ts agentEntriesOf; docs/REALTIME.md 3.3, row
       realtime.agent.write-announced): since the realtime round every bearer whose caller is an
       agent writes with `author.kind: 'agent'`, the token's label and the run id, under the room's
       `agent:<principalId>` client id (the blob tier's record keeps `store`), so a write through
       POST /api/actions reaches this banner the way the assist's and the checkout agent's did */
    /* an agent whose roster row names a brand works beside the person with its own pointer,
       caret and chip (docs/SITE.md D5): its writes are a collaborator's, never an outside write */
    const branded = new Set(
      latest()
        .roster.filter((row) => brandOfRow(row) !== null)
        .map((row) => row.clientId),
    );
    const mine = agentEntriesOf(entries, {
      clientId: client.clientId(),
      earlierIds: latest().ownClientIds,
      assistNotes: ownAssistNotes,
    }).filter((entry) => !branded.has(entry.clientId));
    if (mine.length === 0) return;
    const mutations: Mutation[] = mine.flatMap((entry) => entry.mutations ?? []);
    const before = beforeRemote;
    const after = client.document();
    const first = mine[0];
    const who = first === undefined ? 'Assistant' : authorDisplay(first.author);
    const order = slideOrder(after);
    const slideId = mutations
      .map((mutation) => ('slideId' in mutation ? mutation.slideId : undefined))
      .find((id): id is string => id !== undefined && order.includes(id));
    const n = slideId === undefined ? 0 : order.indexOf(slideId) + 1;
    let change = '';
    if (before !== null && slideId !== undefined) {
      for (const mutation of mutations) {
        if (
          (mutation.op === 'text.replace' ||
            mutation.op === 'block.set' ||
            mutation.op === 'text.splice') &&
          mutation.slideId === slideId
        ) {
          const pointer = mutation.path.replace(/^\//, '');
          const was = before.slides[slideId];
          const now = after.slides[slideId];
          const from = was === undefined ? undefined : readRunText(was, mutation.blockId, pointer);
          const to = now === undefined ? undefined : readRunText(now, mutation.blockId, pointer);
          if (from !== undefined && to !== undefined && from !== to) {
            /* the changed words alone (docs/archive/rounds/POLISH.md item 117): "renewal became contract", not
               two cut sentences */
            change = `: ${changedWords(from, to)}`;
            break;
          }
        }
      }
    }
    const tailored = mine
      .map((entry) => entry.note)
      .find((note): note is string => typeof note === 'string' && /^Tailor for /.test(note));
    const sentence =
      tailored !== undefined
        ? `${who} tailored this presentation for ${tailored.slice('Tailor for '.length)}`
        : slideId === undefined
          ? `${who} changed this presentation`
          : `${who} changed slide ${n}${change}`;
    let inverse: Mutation[] | null = null;
    if (before !== null) {
      try {
        inverse = applyMutations(before, mutations).inverse;
      } catch {
        inverse = null;
      }
    }
    const steps = inverse;
    sayWithAction(
      sentence,
      steps === null || steps.length === 0
        ? undefined
        : {
            label: 'Undo',
            run: () => {
              commit(steps, `undo ${who}`).catch((error: unknown) =>
                say(`Undo failed: ${errorMessage(error)}`),
              );
            },
          },
    );
    // a text run on the cover's heading carries the title with it in the reducer (docs/archive/rounds/SYNC.md
    // 3.4), so only a whole value write the reducer does not derive from is followed here
    if (before !== null && !mutations.some(isTextRunMutation)) {
      const rename = autoTitleMutations(before, mutations, autoTitle);
      if (rename.length > 0) commit(rename, 'rename').catch(() => undefined);
    }
  };

  /* another author's entry in this tab's frame (room-client.ts onRemoteApplied), read by the
     announce of the same entry: the session takes the point of each remote splice from it */
  let remoteLocal: { opId: string; mutations: readonly Mutation[] } | null = null;

  const announceRemoteText = (entry: Entry): void => {
    const local =
      remoteLocal !== null && remoteLocal.opId === entry.opId ? remoteLocal.mutations : null;
    remoteLocal = null;
    if (
      room === null ||
      entry.clientId === room.clientId() ||
      latest().ownClientIds.includes(entry.clientId) ||
      entry.mutations === undefined
    )
      return;
    const document = room.document();
    const seen = new Set<string>();
    for (const mutation of entry.mutations) {
      if (
        mutation.op !== 'text.splice' &&
        mutation.op !== 'text.mark' &&
        mutation.op !== 'text.replace' &&
        !(mutation.op === 'block.set' && typeof mutation.value === 'string')
      ) {
        continue;
      }
      const slide = document.slides[mutation.slideId];
      if (slide === undefined) continue;
      // a slide field's run is addressed at the field's pointer on the wire (`/heading`; docs/
      // SYNC.md 3.4) and drawn as `<field>/text` on the sheet (render/slide.ts data-run), so the
      // session is told under the pointer it keys its run by
      const pointer =
        slideFieldOf(slide, mutation.blockId) !== null ? 'text' : mutation.path.replace(/^\//, '');
      const key = `${mutation.slideId}:${mutation.blockId}/${pointer}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const text = readRunText(slide, mutation.blockId, pointer);
      if (text === undefined) continue;
      /* the splices of this run as this tab placed them, so the session reads where the other
         person's text landed rather than diffing two strings (realtime.title.two-typers; the
         realtime round's fix round 3) */
      const splices =
        local === null
          ? undefined
          : local.flatMap((row) =>
              row.op === 'text.splice' &&
              row.slideId === mutation.slideId &&
              row.blockId === mutation.blockId &&
              row.path === mutation.path
                ? [{ at: row.at, remove: row.remove, insert: row.insert }]
                : [],
            );
      announceTextChanged({
        slideId: mutation.slideId,
        blockId: mutation.blockId,
        pointer,
        text,
        ...(splices === undefined ? {} : { splices }),
      });
    }
  };

  // -------------------------------------------------------------------------------------------
  // Comments and the inbox (SPEC-3 5.3, 5.5, 3.10; VERIFICATION-3 finding 1): the sidecar is
  // read through `comment.list` when the room opens and again after every comment entry on the
  // stream, every checkpoint that wrote comments, every access change and every comment write of
  // this tab; anchors are resolved against the live document at render time (threadViews), so a
  // block's removal orphans its thread and an undo revives it without a round trip. The reads
  // are refused on a draft before its first write and for a role without `readComments`, and
  // both are silent: there is nothing to show.

  /** A draft's creator holds every capability until the loader names a role (SPEC-3 6.1). */
  const hasCapability = (capability: Capability): boolean =>
    init.payload.draft === true || latest().access.capabilities.includes(capability);
  let commentsTimer: ReturnType<typeof setTimeout> | undefined;
  let inboxTimer: ReturnType<typeof setTimeout> | undefined;
  /* how many times in a row a list answer behind this tab is read again, and the pause before each */
  let commentsBehindReads = 0;
  const COMMENTS_BEHIND_READS = 4;
  const COMMENTS_BEHIND_WAIT_MS = 700;
  const refreshComments = async (): Promise<void> => {
    if (!hasCapability('readComments')) {
      if (latest().comments.threads.length > 0 || latest().comments.loaded) {
        publish({ comments: { ...latest().comments, threads: [], loaded: false } });
      }
      return;
    }
    try {
      const answer = (await invoke('comment.list', {
        state: 'all',
        includeDeleted: true,
        limit: 200,
      })) as { threads: Thread[]; commentsRevision: number };
      /* the answer folded over what this tab holds (comments-fold.ts): on the blob tier the
         instance that served the list may not have pulled the sidecar this tab's last write
         moved, and its copy must not move a thread this tab resolved back to open (the
         production gate of the people round, comments.resolve); an answer behind the tab is
         read again a moment later, a few times, until the store catches up */
      const fold = foldListedThreads(latest().comments.threads, answer);
      publish({
        comments: {
          ...latest().comments,
          threads: fold.threads,
          revision: fold.revision,
          loaded: true,
        },
      });
      if (fold.behind && commentsBehindReads < COMMENTS_BEHIND_READS) {
        commentsBehindReads += 1;
        scheduleCommentsRefresh(COMMENTS_BEHIND_WAIT_MS);
      } else if (!fold.behind) {
        commentsBehindReads = 0;
      }
    } catch {
      // a draft before its first write, or a role the record does not let read comments
    }
  };
  const scheduleCommentsRefresh = (waitMs = 60): void => {
    if (commentsTimer !== undefined) return;
    commentsTimer = setTimeout(() => {
      commentsTimer = undefined;
      void refreshComments();
    }, waitMs);
  };
  /** A comment write's answered thread into this tab's list at once, before the sidecar's refresh. */
  const applyAnsweredThread = (out: unknown): void => {
    if (typeof out !== 'object' || out === null || !('thread' in out)) return;
    const { thread } = out as { thread: unknown; commentsRevision?: unknown };
    if (typeof thread !== 'object' || thread === null || !('revision' in thread)) return;
    const answered = thread as Thread;
    const current = latest().comments;
    publish({
      comments: {
        ...current,
        threads: withAnsweredThread(current.threads, answered),
        revision: Math.max(current.revision, answered.revision),
      },
    });
  };
  const refreshInbox = async (): Promise<void> => {
    if (init.payload.draft === true && room === null) return;
    try {
      const [list, settings] = await Promise.all([
        invoke('notification.list', { limit: 100 }) as Promise<{
          notifications: Notification[];
          unread: number;
        }>,
        invoke('notification.settings', {}) as Promise<{
          level: NotificationLevel;
          email: boolean;
          activityForCommenters: boolean;
        }>,
      ]);
      publish({
        inbox: {
          items: list.notifications,
          unread: list.unread,
          level: settings.level,
          email: settings.email,
          activityForCommenters: settings.activityForCommenters,
          loaded: true,
        },
      });
    } catch {
      // the inbox needs the deck in the store and the server's notification handlers
    }
  };
  const scheduleInboxRefresh = (): void => {
    if (inboxTimer !== undefined) return;
    inboxTimer = setTimeout(() => {
      inboxTimer = undefined;
      void refreshInbox();
    }, 60);
  };
  /** A comment or notification action of this tab, then the sidecar and the inbox re-read. */
  const roomAction = async (action: ActionId, input: unknown): Promise<unknown> => {
    // the own comment ends a follow (Google: "You add or edit a comment"; follow-rules.ts)
    if (endsFollowOnAction(action)) stopFollowing();
    const out = await invoke(action, input);
    applyAnsweredThread(out);
    scheduleCommentsRefresh();
    scheduleInboxRefresh();
    return out;
  };
  /* the thread views, computed once per (threads, document, roster) for the shell and describe() */
  let viewsCache: {
    threads: readonly Thread[];
    document: DeckDocument;
    roster: readonly RosterEntry[];
    views: CommentThreadView[];
  } | null = null;
  const threadViews = (): readonly CommentThreadView[] => {
    const current = snapshot;
    if (
      viewsCache !== null &&
      viewsCache.threads === current.comments.threads &&
      viewsCache.document === current.document &&
      viewsCache.roster === current.roster
    ) {
      return viewsCache.views;
    }
    const names = identityIndex({
      roster: current.roster,
      identity,
      author,
      threads: current.comments.threads,
      resolved: init.payload.identities,
      versions: current.versions,
    });
    const me = identity?.principalId ?? author.name;
    const views = current.comments.threads.map((thread) =>
      threadViewOf(thread, current.document, me, names),
    );
    viewsCache = {
      threads: current.comments.threads,
      document: current.document,
      roster: current.roster,
      views,
    };
    return views;
  };
  let inboxCache: { items: readonly Notification[]; views: InboxItemView[] } | null = null;
  const inboxViews = (): readonly InboxItemView[] => {
    const current = snapshot;
    if (inboxCache !== null && inboxCache.items === current.inbox.items) return inboxCache.views;
    const names = identityIndex({
      roster: current.roster,
      identity,
      author,
      threads: current.comments.threads,
      resolved: init.payload.identities,
      versions: current.versions,
    });
    const views = current.inbox.items.map((item) => inboxItemViewOf(item, names));
    inboxCache = { items: current.inbox.items, views };
    return views;
  };
  /* the merged people map, computed once per (roster, threads, versions) for the shell input */
  let identitiesCache: {
    roster: readonly RosterEntry[];
    threads: readonly Thread[];
    versions: readonly Version[];
    views: Readonly<Record<string, IdentityView>>;
  } | null = null;
  const identities = (): Readonly<Record<string, IdentityView>> => {
    const current = snapshot;
    if (
      identitiesCache !== null &&
      identitiesCache.roster === current.roster &&
      identitiesCache.threads === current.comments.threads &&
      identitiesCache.versions === current.versions
    ) {
      return identitiesCache.views;
    }
    const names = identityIndex({
      roster: current.roster,
      identity,
      author,
      threads: current.comments.threads,
      resolved: init.payload.identities,
      versions: current.versions,
    });
    const views = Object.fromEntries(names);
    identitiesCache = {
      roster: current.roster,
      threads: current.comments.threads,
      versions: current.versions,
      views,
    };
    return views;
  };
  /**
   * The caller's standing again after an `access` event (SPEC-3 6.3): the role may have moved.
   * A null answer is read again before it is believed (access-refresh.ts: on the blob tier the
   * read lands on an instance that has not seen a deck one write old or its record, and the
   * reload it used to trigger at once sent the owner to the You need access page); once the
   * retries are spent a reader may have lost the deck and the page reloads (`reload`), while a
   * read right after the deck's own creation keeps the standing it has (`keep`).
   */
  let rereadingRefusal = false;
  const refreshAccess = async (onMissing: MissingAccessPolicy = 'reload'): Promise<void> => {
    const payload = await readAccessWithRetries(() => backend.readEditorDeck({ deckId }));
    if (payload === null) {
      if (onMissing === 'reload') window.location.reload();
      return;
    }
    publish({
      access: {
        role: payload.role ?? null,
        via: payload.via ?? null,
        capabilities: payload.capabilities ?? [],
        record: payload.access ?? null,
      },
    });
    scheduleCommentsRefresh();
  };

  /**
   * The room client over the stream or the socket (SPEC-3 3.6; docs/CLOUDFLARE.md 3.6.3); started
   * once the deck exists in the store. `roomFacts` is the editor payload's `room` (the tier, the
   * seq, and on the do tier the socket url and the ticket): the transport picks the wire by its
   * tier word and fetches a ticket itself when the payload carries none (build/r2.md R2-C1, R2-C3).
   */
  const attachRoom = (
    document: DeckDocument,
    seq: number,
    tier: SyncStatus['tier'],
    roomFacts: unknown = init.payload.room,
  ): void => {
    if (room !== null) return;
    const now = (): string => new Date().toISOString();
    const client = createRoomClient({
      deckId,
      transport: backend.roomTransport(deckId, tabToken(idStorage()), roomFacts, author),
      document,
      seq,
      tier,
      // the tab's earlier ids leave the roster before hello lists it (hotfix 2 cause B1)
      retire: latest().ownClientIds,
      pendingStore,
      onChange: ({ document: next, changed, reason }) => {
        if (reason === 'local') return;
        if (reason === 'checkpoint') {
          // the revision moved and nothing else: the manifest fields on the snapshot follow
          publish({
            document: {
              deck: {
                ...latest().document.deck,
                revision: next.deck.revision,
                updatedAt: next.deck.updatedAt,
              },
              slides: latest().document.slides,
            },
            serverRevision: next.deck.revision,
          });
          // the first checkpoint that saved this tab's own write warms the home card (SPEC-4 3.2)
          if (wroteInSession) warmHomeCard();
          return;
        }
        if (reason === 'remote') beforeRemote = latest().document;
        setDocument(next, changed);
        // the document's revision moves with a checkpoint the fold already carries (a remote op
        // after it): describe().state.revision and sync.status follow it, so a chrome or agent
        // write that bases on them never meets a stale base (measured: 0 against a document at 2)
        if (next.deck.revision !== latest().serverRevision) {
          publish({ serverRevision: next.deck.revision });
        }
      },
      onRemoteApplied: (entry, local) => {
        remoteLocal = { opId: entry.opId, mutations: local };
      },
      onStatus: (status) => {
        publish({
          sync: status,
          pending: status.pending + status.retained,
          serverRevision: Math.max(status.revision, latest().serverRevision),
        });
      },
      onEvent: (event: RoomEvent) => {
        switch (event.type) {
          case 'op':
            announceRemoteText(event.entry);
            announceAgentWrite([event.entry]);
            captureAgentStills([event.entry]);
            if (event.entry.kind === 'comment') scheduleCommentsRefresh();
            return;
          case 'ops':
            for (const entry of event.entries) announceRemoteText(entry);
            announceAgentWrite(event.entries);
            captureAgentStills(event.entries);
            if (event.entries.some((entry) => entry.kind === 'comment')) scheduleCommentsRefresh();
            return;
          case 'hello':
            publish({
              roster: event.clients,
              // this tab's ids, the new one last, remembered across a reload (hotfix 2 cause B3)
              ownClientIds: rememberClientId(idStorage(), deckId, event.clientId),
              error: null,
            });
            if (event.role === 'viewer' && event.editing >= 100) say(REFUSALS.tooManyEditors);
            return;
          case 'presence': {
            // the row replaced where it stands (docs/archive/rounds/PEOPLE.md 3.16): join order holds, so the
            // slots and the filmstrip never swap chips on a caret move
            publish({ roster: replaceRosterRow(latest().roster, event.state) });
            // Follow (SPEC-3 4.4): the stage moves with the followed client's slide; the shell's
            // report of that slide reads the roster row just replaced and keeps the follow
            // (follow-rules.ts endsFollowOnSlide)
            const following = latest().following;
            if (
              following === event.clientId &&
              event.state.slideId !== undefined &&
              shell?.active !== event.state.slideId
            ) {
              shell?.select(event.state.slideId);
            }
            return;
          }
          case 'leave':
            publish({ roster: latest().roster.filter((row) => row.clientId !== event.clientId) });
            // the sixth end of a follow: the followed person left (Google: "refreshes or leaves")
            if (latest().following === event.clientId) stopFollowing();
            return;
          case 'checkpoint':
            noteCheckpointVersion(event);
            if (event.comments !== undefined) scheduleCommentsRefresh();
            if (event.external === true) {
              showExternal({
                revision: event.revision,
                author: event.author,
                ...(event.note !== '' ? { note: event.note } : {}),
              });
            }
            return;
          case 'inbox':
            // the unread count travels on the stream (SPEC-3 5.5); the rows are re-read behind it
            publish({ inbox: { ...latest().inbox, unread: event.unread } });
            scheduleInboxRefresh();
            return;
          case 'access':
            // the deck's record changed: the role may have moved; the loader answers the new one
            void refreshAccess().catch(() => undefined);
            return;
          default:
            return;
        }
      },
      // the tab was not connected when its access ended: the same read as the `access` event's
      onRefused: () => {
        if (rereadingRefusal) return;
        rereadingRefusal = true;
        void refreshAccess()
          .catch(() => undefined)
          .finally(() => {
            rereadingRefusal = false;
          });
      },
      onReject: (rejected) => {
        const notice = rejectNoticeOf(rejected);
        /* a structural refusal (a slide add, a move, a resize: nothing typed to keep) is one
           snackbar sentence (docs/archive/rounds/POLISH.md item 102); the card stays for typed text, whose
           words a seller would otherwise lose */
        if (notice.text === '') {
          say(structuralRefusalSentence(notice.mutations));
          return;
        }
        publish({ rejects: [...latest().rejects, notice], error: notice.message ?? null });
      },
      onUnplaceable: (op) => {
        const notice = rejectNoticeOf({
          opId: op.opId,
          reason: 'stale',
          ...(op.mutations === undefined ? {} : { mutations: op.mutations }),
        });
        /* an op the document no longer takes after a remote change (a move of a block whose
           slide a collaborator deleted first, the loser of docs/archive/rounds/SYNC.md 6.1
           `sync.structural.concurrent`) is refused the way the room refuses it: one snackbar
           sentence when nothing was typed (docs/archive/rounds/POLISH.md item 102), the card for typed text */
        if (notice.text === '') {
          say(structuralRefusalSentence(notice.mutations));
          return;
        }
        publish({ rejects: [...latest().rejects, notice] });
      },
      onResync: async (revision, since) => {
        // the reload lands at or above the revision the room named (the focus round, cycle 2):
        // on the blob tier the instance that answers may hold a mirror behind the write this
        // tab just learned of (its own restore, another tab's write announced as an external
        // checkpoint), and a document from before it left the tab on the old slides while its
        // revision moved (VERIFICATION F-versions); write.ts syncs the store by force when behind.
        // The read carries the tab's position before the resync (`since`; docs/archive/rounds/SYNC.md 3.2), so
        // the answer names the op ids of the records above it and the room client drops the
        // pending ops those records name instead of re-sending them (invariant 10)
        let payload: EditorDeck | null;
        try {
          payload = await backend.readEditorDeck({
            deckId,
            ...(revision > 0 ? { atLeast: revision } : {}),
            since,
          });
        } catch (error) {
          // a store error the server function threw (the 429 of VERIFICATION C3-F2) stays out
          // of the room client's promise chain (C3-F3): the tab keeps its document and its
          // pending queue, the next stream event or POST answer asks for the reload again, and
          // the person reads the product's sentence once a minute at most, not the store's
          sayRefusal(error);
          return null;
        }
        if (payload === null) return null;
        const fresh = payload.document.deck.revision;
        /* a reload that lands below the revision this tab acknowledged is an older document from
           a lagging instance (docs/archive/rounds/POLISH.md item 108: seven 503s in one run drew the old words
           over the stage): the tab keeps its own document and the next event asks again */
        if (fresh < latest().serverRevision) return null;
        /* the tab's own server side write reached the store without answering its revision
           (asset.add answers the asset record; B4's R16): the reload that brought the document
           this tab waited for is its own, so the acknowledgement moves with it and no banner
           names the write as external */
        if (ownWriteMatch !== null && ownWriteMatch(payload.document))
          ownAnsweredRevision = acknowledgeAnswered(ownAnsweredRevision, fresh);
        // a reload that lands at or below the revision this tab acknowledged brought nothing the
        // tab has not applied (its own write, refused one revision low by another instance's
        // mirror, is re-sent after it): the history and its clocks stay and no banner names the
        // tab's own write as external. One that lands above it brought entries the tab never
        // applied, past which no history entry can be transformed (build-4/hotfix-4.md 3.7)
        // a reload at or below a revision a server side write of this tab answered brought the
        // tab's own write, not another writer's, so the history stays and no banner shows
        // (ownAnsweredRevision; the features round, ship one)
        if (resyncBroughtUnseen(fresh, Math.max(latest().serverRevision, ownAnsweredRevision))) {
          history.clear();
          clockOf.clear();
          burstsOf.clear();
          lastTyping = null;
          showExternal({ revision: fresh });
        }
        publish({
          versions: payload.versions,
          leases: payload.leases,
          // never behind what this tab acknowledged: the answer of its own write (a restore)
          // stands when a reload lands below it
          serverRevision: Math.max(fresh, latest().serverRevision),
        });
        return { document: payload.document, ...resyncAnswerOf(payload) };
      },
      /* the plate offers only what the server does not hold (docs/archive/rounds/POLISH.md item 109) */
      heldOps: async (opIds) => {
        if (opIds.length === 0) return new Set<string>();
        const answer = await backend.heldOpIds({ deckId, opIds: [...opIds] });
        return new Set(answer.held);
      },
      /* asked once ops POSTs have answered 404 for a minute (hardening HR-RC#8, RELIABILITY-18).
         The loader reads past this instance's copy: a room it holds syncs the store by force,
         and an instance without one heads the store (root.ts `hasStoredDeck`). A deck the store
         does not hold, or one the caller may no longer read, answers null or the loader's
         "No deck <id>"; only then do the ops return to their author. Any other failure keeps
         them, as a 5xx does */
      hasStoredDeck: async () => {
        try {
          return (await backend.readEditorDeck({ deckId })) !== null;
        } catch (error) {
          if (error instanceof Error && /\bno deck\b/i.test(error.message)) return false;
          throw error;
        }
      },
      onPersisted: (offer) => {
        const apply = offer.apply;
        publish({
          persisted: {
            count: offer.count,
            ...(apply === undefined
              ? {}
              : {
                  apply: async () => {
                    publish({ persisted: null });
                    await apply();
                  },
                }),
            discard: async () => {
              publish({ persisted: null });
              await offer.discard();
            },
            // a queue older than 24 hours: its date and its text, for Copy Text (HR-RC#5c)
            ...(offer.savedAt === undefined ? {} : { savedAt: offer.savedAt }),
            ...(offer.mutations === undefined ? {} : { mutations: offer.mutations }),
          },
        });
      },
    });
    room = client;
    client.start();
    void now;
    // the sidecar and the inbox once the deck is in the store (a draft reaches here on its first write)
    scheduleCommentsRefresh();
    scheduleInboxRefresh();
  };

  /** A record shaped answer for the callers of commit that print one (the window API's outputs). */
  const recordOf = (
    mutations: Mutation[],
    inverse: Mutation[],
    seq: number | undefined,
  ): VersionRecord => ({
    n: seq ?? 0,
    revision: latest().serverRevision,
    baseRevision: latest().serverRevision,
    author,
    note: '',
    createdAt: new Date().toISOString(),
    mutations,
    inverse,
  });

  /**
   * A write made while the draft's first write is in flight (hotfix 2 cause A1). Before the fix
   * every such burst was a strict `writeDeck` of its own on the draft chain, and on the blob tier
   * those interleaved with the room's ops POSTs once the room attached, so a chain write met a
   * store one revision ahead ("baseRevision N is stale; the document is at revision M") and the
   * room's POST met the chain's revision (409 resync). Now exactly one strict write creates the
   * deck; the bursts typed during its flight are applied locally at once (the reducer, no revision
   * bump) and replayed through the room in order when it attaches, so every write after the
   * first is one op of the room, the way every write of a stored deck is.
   */
  type DraftQueued = {
    mutations: Mutation[];
    label: string;
    kind: 'edit' | 'undo' | 'redo';
    /** the history entry the write made or joined, for the room clock an undo transforms from */
    entryId: number | null;
    /** how many mutations the write's inverse holds, for the entry's burst record */
    inverseCount: number;
    resolve: (committed: Committed) => void;
    reject: (error: Error) => void;
  };
  let draftInFlight = false;
  const draftQueue: DraftQueued[] = [];

  /**
   * A write the local document refuses (`applyMutations` throws before the room sees it).
   * When the refusal is that the write's slide or block is gone, another browser's Delete slide
   * landed under this gesture and the write is the loser of a structural race: the refusal is
   * shown the way the room's own reject of the same write is shown (docs/archive/rounds/SYNC.md 6.1
   * `sync.structural.concurrent`: the drag released after B's delete posted nothing and nothing
   * showed; the integrator, ship one), which since docs/archive/rounds/POLISH.md item 102 is one snackbar
   * sentence for a write that carried no typed text and the card with Copy text for typed text.
   * Any other local refusal (a malformed write through the window API) stays a sentence in
   * `error`.
   */
  let localRefusals = 0;
  const publishLocalRefusal = (error: unknown, mutations: Mutation[]): void => {
    const message = errorMessage(error);
    if (!/^No (slide|block) "/.test(message)) {
      publish({ error: message });
      return;
    }
    localRefusals += 1;
    const notice = rejectNoticeOf({
      opId: `local-${localRefusals}`,
      reason: 'invalid',
      message,
      mutations,
    });
    if (notice.text === '') {
      say(structuralRefusalSentence(notice.mutations));
      return;
    }
    publish({ rejects: [...latest().rejects, notice], error: message });
  };

  const draftEnqueue = (
    mutations: Mutation[],
    label: string,
    kind: 'edit' | 'undo' | 'redo',
  ): Promise<Committed> => {
    let result: ReturnType<typeof applyMutations>;
    try {
      result = applyMutations(snapshot.document, mutations);
    } catch (error) {
      publishLocalRefusal(error, mutations);
      return Promise.reject(error instanceof Error ? error : new TypeError(String(error)));
    }
    let entryId: number | null = null;
    if (kind === 'edit') {
      /* a burst typed during the flight joins the typing group the first write opened (SPEC
         7.2.15; recordEdit), so one Cmd+Z takes the whole title back */
      const { entry, joined } = recordEdit(mutations, result.inverse, label);
      if (!joined) revisionOf.set(entry.id, latest().serverRevision);
      entryId = entry.id;
    }
    setDocument(result.document, changedBy(mutations));
    publish({ pending: snapshot.pending + 1 });
    return new Promise<Committed>((resolve, reject) => {
      draftQueue.push({
        mutations,
        label,
        kind,
        entryId,
        inverseCount: result.inverse.length,
        resolve,
        reject,
      });
    });
  };

  /** The queued writes go through the room in order; the local document holds them already. */
  const replayDraftQueue = (): void => {
    const queued = draftQueue.splice(0);
    for (const item of queued) {
      const client = room;
      if (client === null) {
        item.reject(new TypeError('The room did not attach after the first write'));
        continue;
      }
      let applied: ReturnType<RoomClient['apply']>;
      try {
        /* the kit's and the assist's labels ride as the entry's note here too (FR3) */
        const note = item.kind === 'edit' ? historyNoteOf(item.label) : undefined;
        applied = client.apply(
          item.mutations,
          item.label,
          undefined,
          note === undefined ? undefined : { note },
        );
      } catch (error) {
        publish({ error: errorMessage(error) });
        item.reject(error instanceof Error ? error : new TypeError(String(error)));
        continue;
      }
      /* the replayed burst's own clock joins its entry's list (undo-bursts.ts), after the first
         write's clock the landing recorded; an entry of its own takes this clock as its first */
      if (item.entryId !== null)
        recordBurst(item.entryId, {
          at: applied.at,
          forward: item.mutations.length,
          inverse: item.inverseCount,
        });
      setDocument(applied.document, changedBy(item.mutations));
      const base = latest().serverRevision;
      void applied.settled.then(async (outcome) => {
        if ('rejected' in outcome) {
          /* the caller is thrown the sentence the seller reads (docs/archive/rounds/POLISH.md item 102;
             refused-write.ts): the chrome's dispatch says it in the snackbar, the same sentence
             `onReject` said, so a structural refusal reads one sentence and never the room's
             words ("The room answered 409", a reducer sentence with an id) */
          item.reject(
            new ConflictError(refusedWriteSentence(outcome.rejected, item.mutations), {
              currentRevision: latest().serverRevision,
              current: latest().document,
            }),
          );
          return;
        }
        item.resolve({
          revision: await acknowledgedAbove(base),
          entry: recordOf(item.mutations, applied.inverse, outcome.seq),
          seq: outcome.seq,
        });
      });
    }
  };

  /**
   * The revision an admitted write's answer carries (SPEC-3 3.10: the answer is the base of the
   * next write). The room client settles an op when its own entry arrives, and on the memory
   * tier the stream delivers that entry before the ops POST answers, which is what moves the
   * acknowledged revision (`serverRevision` through `onStatus`), so an answer read at the settle
   * carried the revision before its own write and the next write based on it was refused as
   * stale (VERIFICATION-4 finding 1, the three step 21 rows; the round four fixer round). The
   * answer waits for the acknowledgement above the base the write was made on, capped at
   * ACK_WAIT_MS (ack-wait.ts: past the memory tier's checkpoint hard limit), and at the cap it
   * is the revision the page reports, never the floor `base + 1` the round four fixer answered:
   * `checkBase` compares the next write's base against `reportedRevision()`, so a floor the page
   * had not reached refused the very base this answer handed out ("baseRevision 9 is stale; the
   * document is at revision 8", VERIFICATION F22, the two chains of gslides-actions.spec.ts on
   * a loaded dev server whose checkpoint took longer than the old 5 s cap). The wait listens on
   * the snapshot's listeners, which every move of the reported revision publishes to (the room
   * client's `onStatus`, a checkpoint's document), and sets one timer, the cap's.
   */
  const acknowledgedAbove = (base: number): Promise<number> =>
    awaitAcknowledged(reportedRevision, base, (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    });

  const rejectDraftQueue = (error: Error): void => {
    const queued = draftQueue.splice(0);
    for (const item of queued) item.reject(error);
    if (queued.length > 0) publish({ pending: Math.max(0, latest().pending - queued.length) });
  };

  /**
   * The draft's first write (SPEC 6.1): the deck does not exist until it lands, so the write goes
   * through the strict server function, which creates the deck and admits the write through the
   * room; the room client starts on the answer, and the writes queued during the flight follow
   * through it (`replayDraftQueue`).
   */
  const draftCommit = (
    mutations: Mutation[],
    label: string,
    kind: 'edit' | 'undo' | 'redo',
  ): Promise<Committed> => {
    const base = snapshot.document.deck.revision;
    const note = kind === 'edit' ? historyNoteOf(label) : undefined;
    const write: Write = {
      baseRevision: base,
      author,
      mutations,
      ...(note === undefined ? {} : { note }),
    };
    const result = applyWrite(snapshot.document, write);
    if (!result.ok) {
      const error =
        result.code === 'invalid'
          ? new TypeError(result.message)
          : new ConflictError(result.message, {
              currentRevision: result.currentRevision,
              current: result.current,
            });
      publish({ error: error.message });
      return Promise.reject(error);
    }
    /* the first write opens the typing group when it is a burst (SPEC 7.2.15; recordEdit): the
       bursts typed during its flight and after the room attaches join it */
    let draftEntry: HistoryEntry | null = null;
    if (kind === 'edit') {
      const { entry, joined } = recordEdit(mutations, result.inverse, label);
      if (!joined) revisionOf.set(entry.id, result.document.deck.revision);
      draftEntry = entry;
    }
    const draftBurst: Omit<Burst, 'at'> = {
      forward: mutations.length,
      inverse: result.inverse.length,
    };
    setDocument(result.document, changedBy(mutations));
    /* a draft's own commit schedules its shader stills too; the frame write waits for the draft
       chain, so the deck exists by the time it goes up (docs/archive/rounds/FEATURES.md 5.5) */
    shaderFrames.afterCommit(mutations);
    publish({ pending: snapshot.pending + 1 });
    draftInFlight = true;
    const run = draftChain.then(async () => {
      let answer: Awaited<ReturnType<EditorBackend['writeDeck']>>;
      // a write freeze refuses the first save with 503 and a wait (HR-K1#4b): the write and the
      // edits queued behind it stay, the sentence shows on the snackbar (each at most once a
      // minute; the save words read Saving… through the wait), and the save goes again after it
      const refusals = { count: 0 };
      try {
        answer = await sendThroughFreeze(
          () => backend.writeDeck({ deckId, write, returnDocument: true }),
          {
            waiting: (refusal) => {
              refusals.count += 1;
              publish({ error: refusal.message });
              sayRefusal(refusal);
            },
          },
        );
      } catch (error) {
        draftInFlight = false;
        const failure = error instanceof Error ? error : new TypeError(String(error));
        publish({ pending: Math.max(0, latest().pending - 1), error: failure.message });
        rejectDraftQueue(failure);
        throw failure;
      }
      if (!answer.ok) {
        draftInFlight = false;
        publish({ pending: Math.max(0, latest().pending - 1), error: answer.message });
        const failure =
          answer.code === 'conflict'
            ? new ConflictError(answer.message, {
                currentRevision: answer.currentRevision,
                current: answer.current,
              })
            : new TypeError(answer.message);
        rejectDraftQueue(failure);
        throw failure;
      }
      publish({
        pending: Math.max(0, latest().pending - 1),
        serverRevision: answer.revision,
        error: null,
      });
      warmHomeCard();
      // a refused try that created the deck before the freeze refused its write: the answer that
      // landed did not create it, so the page learns here that the deck exists (as adoptCreatedDeck)
      if (refusals.count > 0 && answer.created !== true && typeof window !== 'undefined') {
        const detail: DeckCreatedDetail = { deckId, revision: answer.revision };
        window.dispatchEvent(new CustomEvent(DECK_CREATED_EVENT, { detail }));
      }
      /* the first write is in the room's base (the server's document at this clock), so its
         inverse is transformed past what lands after the attach and nothing before it (undo-bursts.ts);
         the bursts queued during the flight append their own clocks at the replay below */
      const attachAt = answer.seq ?? answer.revision;
      if (draftEntry !== null) recordBurst(draftEntry.id, { at: attachAt, ...draftBurst });
      if (room === null && answer.document !== undefined) {
        // the server's document is the room's base; the writes queued during the flight are
        // folded back on top of it through the room in the same tick, so nothing is drawn twice
        setDocument(answer.document, 'all');
        attachRoom(answer.document, attachAt, init.payload.room?.tier ?? 'memory');
        // the first write created the deck and its access record (restricted, the creator as the
        // owner; docs/FOCUS.md rank 1, ruling 2): the /new page keeps its draft payload, so the
        // record and the role are read once here and every reader of `snap.access` sees them
        // without a reload (b6.md R1); a null answer here is the blob tier's lag, never a lost
        // deck, so the page keeps its standing (access-refresh.ts)
        void refreshAccess('keep').catch(() => undefined);
      }
      draftInFlight = false;
      replayDraftQueue();
      refreshVersionsSoon();
      return {
        revision: answer.revision,
        entry: answer.entry,
        ...(answer.seq === undefined ? {} : { seq: answer.seq }),
      };
    });
    draftChain = run.catch(() => undefined);
    return run;
  };

  /**
   * The local half of a write (SPEC-3 3.6): the room client applies the mutations through the
   * reducer now and flushes them at their cadence; the history takes the entry (typing bursts on
   * one Text inside 400 ms fold into one, SPEC 7.2.15); the promise resolves when the room
   * admitted the op, or rejects with the room's reason and the op's content returned.
   *
   * `answer` says what the promise waits for once the room admitted the op (commit-answer.ts).
   * `acknowledged` (the window API's writes): the revision the write made, which the next write
   * bases on (SPEC-3 3.10), so on the memory tier and the do tier the answer waits for the room's
   * checkpoint (2 s idle, 10 s under activity; ack-wait.ts caps it at 15 s). `admitted` (undo, redo
   * and undoTo, and the writes of the chrome's own dispatch, none of which hands its revision to a
   * next write): the admission alone, with the revision the page reports at that moment. The undo
   * chain (serial-chain.ts) waits for each step's promise, and a step that waited for the
   * checkpoint held every later Cmd+Z and Cmd+Shift+Z 2 to 15 s (VERIFICATION.md "Realtime round,
   * pass 1" finding 4; build/r2.md R2-F1); the shell says a write's sentence with its Undo when the
   * dispatch answers, and an answer at the checkpoint said it over a later write's (pass 3 P3-1).
   */
  const chromeAnswer = createAnswerScope();
  const commitAs = (
    mutations: Mutation[],
    label: string,
    kind: 'edit' | 'undo' | 'redo',
    answer: CommitAnswer = chromeAnswer.answer(),
  ): Promise<Committed> => {
    if (room === null) {
      // a burst typed while the first write is in flight waits for the room (hotfix 2 cause A1)
      if (draftInFlight) return draftEnqueue(mutations, label, kind);
      return draftCommit(mutations, label, kind);
    }
    wroteInSession = true;
    /* a client write is validated before it is applied (docs/archive/rounds/POLISH.md item 54; B1's R10): a
       write the schema refuses (a spacing field the table has no schema for, a size outside the
       ladder) never reaches the stage, the room or the undo stack, so Redo never prints a path;
       the pointer stays in the console and the snackbar reads the shell's sentence */
    const invalid = validateBeforeApply(latest().document, mutations);
    if (invalid !== null) {
      console.warn('turboslide: a write was refused before it was applied', invalid.message);
      say(refusalText(invalid));
      return Promise.reject(invalid);
    }
    const base = latest().serverRevision;
    let applied;
    try {
      const note = kind === 'edit' ? historyNoteOf(label) : undefined;
      applied = room.apply(mutations, label, undefined, note === undefined ? undefined : { note });
    } catch (error) {
      publishLocalRefusal(error, mutations);
      return Promise.reject(error instanceof Error ? error : new TypeError(String(error)));
    }
    if (kind === 'edit') {
      const { entry, joined } = recordEdit(mutations, applied.inverse, label);
      if (!joined) revisionOf.set(entry.id, latest().serverRevision);
      recordBurst(entry.id, {
        at: applied.at,
        forward: mutations.length,
        inverse: applied.inverse.length,
      });
      edited = true;
      askNameIfDue();
    }
    setDocument(applied.document, changedBy(mutations));
    stopFollowing();
    /* this tab's own commit, an undo or a redo included: the shader blocks it touched capture
       their still after the rest (docs/archive/rounds/FEATURES.md 5.5); an entry the room brings never does */
    shaderFrames.afterCommit(mutations);
    return applied.settled.then(async (outcome) => {
      if ('rejected' in outcome) {
        throw new ConflictError(refusedWriteSentence(outcome.rejected, mutations), {
          currentRevision: latest().serverRevision,
          current: latest().document,
        });
      }
      return {
        revision: answer === 'admitted' ? reportedRevision() : await acknowledgedAbove(base),
        entry: recordOf(mutations, applied.inverse, outcome.seq),
        seq: outcome.seq,
      };
    });
  };
  let promptedName = false;
  /* an inline text session is open (the Editor reports the caret); the name prompt waits for its end */
  let inlineActive = false;
  let namePromptDue = false;
  /* an edit was written: /new reads the identity after the mount, so a visitor can edit first */
  let edited = false;
  /*
   * The name prompt fires on the first edit, never on open (SPEC-3 0.18), or when the identity
   * lands after that edit (`adoptIdentity`). A presentation that lives in the tab alone stores no
   * name (docs/SITE.md D10): no prompt. A burst of typing is an edit, so the dialog waits for the
   * inline session to end rather than taking the caret mid word (measured: the first 100
   * keystroke run lost every character after the first burst to the prompt's field).
   */
  const askNameIfDue = (): void => {
    if (
      identity === undefined ||
      identity.trust !== 'label' ||
      backend.tabOnly !== undefined ||
      latest().namePrompt ||
      promptedName
    )
      return;
    if (inlineActive || pointerHeld) namePromptDue = true;
    else openNamePrompt();
  };
  /* a pointer button is down (a drag of a card or a block may be live): the prompt waits for
     the release (docs/archive/rounds/POLISH.md item 103: it opened over the stage mid drag) */
  let pointerHeld = false;
  const onPointerHeld = (): void => {
    pointerHeld = true;
  };
  const onPointerFree = (): void => {
    pointerHeld = false;
    if (namePromptDue && !inlineActive && !promptedName) openNamePrompt();
  };
  /* the keystroke clock of the typing group (SPEC 7.2.15; undo-bursts.ts KeyClock): the printable
     keys, Backspace, Delete and Enter with no shortcut modifier, read at the document so the first
     key of a session (the letter that opens it, AMENDMENTS.md A1 rule 4) is read too */
  const onKeyStroke = (event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (
      event.key.length !== 1 &&
      event.key !== 'Backspace' &&
      event.key !== 'Delete' &&
      event.key !== 'Enter'
    )
      return;
    const now = Date.now();
    if (keyClock.first === null) keyClock.first = now;
    keyClock.last = now;
  };
  /* the four listeners live from start() to stop(): added at creation they were never removed,
     so every controller a page ever made (one per editor mount, one per guest visit of the
     landing's frame, try/session.ts) stayed reachable from the document and read every key */
  const listen = (): void => {
    if (typeof document === 'undefined') return;
    document.addEventListener('pointerdown', onPointerHeld, true);
    document.addEventListener('pointerup', onPointerFree, true);
    document.addEventListener('pointercancel', onPointerFree, true);
    document.addEventListener('keydown', onKeyStroke, true);
  };
  const unlisten = (): void => {
    if (typeof document === 'undefined') return;
    document.removeEventListener('pointerdown', onPointerHeld, true);
    document.removeEventListener('pointerup', onPointerFree, true);
    document.removeEventListener('pointercancel', onPointerFree, true);
    document.removeEventListener('keydown', onKeyStroke, true);
    /* a press that was down at the stop has no release to wait for */
    pointerHeld = false;
  };
  const openNamePrompt = (): void => {
    promptedName = true;
    namePromptDue = false;
    publish({ namePrompt: true });
  };

  /*
   * The history label a write carries into Version history (b7.md FR3; docs/archive/rounds/PRODUCT.md 4.1, 6.1):
   * the brand kit's writes ("Brand kit: Primary", from the panel, the dialogs and `brand.set`),
   * a theme pick ("Theme: Swiss", docs/DESIGN.md 7.6 item 3) and the assist's accept ("Assist:
   * <sentence>") are their own named rows in the panel, so Restore of the row before takes the
   * colour or the theme back and the assistant's change reads by its sentence. An ordinary edit
   * carries none, because a noted record is a named version in the panel's filter.
   */
  const historyNoteOf = (label: string): string | undefined =>
    /^(Brand kit|Theme|Assist):/.test(label) ? label : undefined;

  /* the auto-title (gslides-parity SPEC 6.3; docs/archive/rounds/RETURN.md 2.18): a write that changes the title
     slide's heading renames the deck in the same write while the name still follows the heading
     (Untitled, or the name this rule gave it), so one undo removes both and a slow typist's deck
     reads its whole title (decks.name.follows-heading) */
  const autoTitle: AutoTitleMemory = { lastAuto: null };
  const withAutoTitle = (mutations: Mutation[]): Mutation[] => {
    /* the sync round (docs/archive/rounds/SYNC.md 3.4, audit-ordering item 1): a text run on the cover's heading
       carries no rename of its own, since the reducer derives the deck's title from the heading
       while the title was following it (schema reduce.ts `followTitle`) and the inverse it answers
       restores the title too. A `deck.set /title` riding every burst was never transformed, so two
       people typing into one cover wrote each other's titles over and the title stopped
       following. The rename still rides the whole value writes the reducer does not derive from
       (a slide.replace that makes a title slide, a canvas conversion) */
    if (mutations.some(isTextRunMutation)) return mutations;
    const rename = autoTitleMutations(snapshot.document, mutations, autoTitle);
    const first = rename[0];
    if (first?.op === 'deck.set' && typeof first.value === 'string')
      autoTitle.lastAuto = first.value;
    return rename.length === 0 ? mutations : [...mutations, ...rename];
  };
  /* the first format write on a fixed kind's field (the cover title's heading: Bold, Center, the
     size, a mark, a colour, Clear formatting) converts the slide to a canvas in the same write,
     the way the Align rows do through the store's withCanvas (docs/archive/rounds/RETURN.md 2.14 item 1; SPEC-2
     1.6): the measured slide.replace travels in front of the write's mutations, so one revision
     and one undo step hold both. Every other write keeps its synchronous local apply. The answer
     is the one the write took when it was made (commit-answer.ts), before the measure's await. */
  const convertThenCommit = async (
    slideId: string,
    mutations: Mutation[],
    label: string,
    answer: CommitAnswer,
  ): Promise<Committed> => {
    const current = snapshot.document;
    const slide = current.slides[slideId];
    if (slide === undefined) return commitAs(withAutoTitle(mutations), label, 'edit', answer);
    const canvas = await withCanvas(storeDeps('slide.toCanvas'), current, slide);
    /* the document moved while the sheet was measured (a collaborator's write, a burst): the
       conversion is measured again on the document as it stands now */
    if (snapshot.document !== current) {
      const again = slideToConvertFor(snapshot.document, mutations);
      if (again !== null) return convertThenCommit(again, mutations, label, answer);
      return commitAs(withAutoTitle(mutations), label, 'edit', answer);
    }
    /* the write's text runs on the slide's fields follow the conversion to the canvas's blocks
       (convert-first.ts `retargetFieldRuns`): the reducer resolves a run by the slide's kind, and
       the kind is a content slide once the prefix applied (VERIFICATION.md "Polish round, pass 1"
       finding 1: the title's last burst, riding with the placeholder shrink's size write, was
       refused as `/heading is not a string on block "heading"` and its words left on reload) */
    return commitAs(
      withAutoTitle([...canvas.prefix, ...retargetFieldRuns(slide, canvas.slide, mutations)]),
      label,
      'edit',
      answer,
    );
  };
  const commit = (rawMutations: Mutation[], label: string): Promise<Committed> => {
    const answer = chromeAnswer.answer();
    /* the seller's edit of an assisted block clears its mark (docs/archive/rounds/PRODUCT.md 6.1) */
    const mutations = withAssistClear(snapshot.document, rawMutations);
    /* a text run on a title or statement slide's field names the field as its blockId (docs/
       SYNC.md 3.4) and is not a write against the field object that converts the slide to a
       canvas first (convert-first.ts): the reducer writes the field in place, so the cover keeps
       its kind under typing and converts on the first format write alone, as before */
    /* a write that carries its own conversion (the store's withCanvas: a measured slide.replace in
       front of the rest, the way text.list on the cover's heading travels since the polish round's
       fix round 2) converts nothing twice: the slides the list itself replaces are read past */
    const replaced = new Set(
      mutations.flatMap((mutation) => (mutation.op === 'slide.replace' ? [mutation.slideId] : [])),
    );
    const convert = slideToConvertFor(
      snapshot.document,
      mutations.filter(
        (mutation) =>
          !('slideId' in mutation && replaced.has(mutation.slideId)) &&
          !isSlideFieldTextRun(snapshot.document, mutation),
      ),
    );
    if (convert === null) return commitAs(withAutoTitle(mutations), label, 'edit', answer);
    /* the write's text runs on the fields land now, on the cover as it stands, and the conversion
       carries the rest after its measure (convert-first.ts `fieldRunsFirst`): the title's last
       letters riding the converting Escape were lost when another person's write landed during
       the measure (realtime.title.two-typers) */
    const { runs, rest } = fieldRunsFirst(snapshot.document, mutations);
    if (runs.length === 0) return convertThenCommit(convert, mutations, label, answer);
    const typed = commitAs(runs, label, 'edit', answer);
    const converted = convertThenCommit(convert, rest, label, answer);
    return Promise.all([typed, converted]).then(([, done]) => done);
  };

  /**
   * Accept a card of the assist (docs/archive/rounds/PRODUCT.md 6.1, 6.2): the shared plan re bases the card on
   * the document as it stands (the stale sentence otherwise) and adds the `ext.assist` marks; the
   * write is one commit labelled "Assist: <sentence>" under this tab's session, so Cmd+Z is the
   * step back and Change history lists it once. The marks are the card's own, so the commit's
   * clearing pass is skipped here.
   */
  /* the notes of the accepts this page posted to the route, so the follower's outside write
     banner skips the assistant's own entry when the stream brings it back (6.1) */
  const ownAssistNotes = new Set<string>();
  const acceptAssist = async (
    rawCard: unknown,
  ): Promise<{ revision: number; slideIds: string[]; sentence: string }> => {
    const plan = planAcceptedCard(snapshot.document, rawCard, { now: new Date() });
    const label = `Assist: ${plan.sentence}`;
    if (room === null) {
      /* a draft has no room yet: the write is this tab's, labelled and noted as the assist's */
      const committed = await commitAs(withAutoTitle(plan.mutations), label, 'edit');
      return { revision: committed.revision, slideIds: plan.slideIds, sentence: plan.sentence };
    }
    /* the route writes as the assistant (b7.md FR3; docs/archive/rounds/PRODUCT.md 6.1): Version history lists
       the revision as the assistant's own row with the agent mark and the note, the audit trail
       names who wrote; the page keeps Undo by holding the plan's inverse, measured on the
       document the write applied to, on its own stack, and the room brings the entry back */
    await idle();
    const client = room;
    const base = latest().serverRevision;
    const before = client.document();
    let inverse: Mutation[] = [];
    try {
      inverse = applyMutations(before, plan.mutations).inverse;
    } catch {
      inverse = [];
    }
    ownAssistNotes.add(label);
    let answer: { revision?: unknown };
    try {
      answer = (await assistPost('assist.accept', { card: rawCard, baseRevision: base })) as {
        revision?: unknown;
      };
    } catch (error) {
      ownAssistNotes.delete(label);
      throw error;
    }
    const revision = typeof answer.revision === 'number' ? answer.revision : base + 1;
    /* the stream brings the entry back within a moment when the route's write committed on this
       tab's stream instance; when it committed elsewhere the tab reloads at once past the short
       wait, with the answered revision acknowledged so the reload keeps the history and shows no
       banner (settleOwnWrite; the features round, ship one: the record reached the stream 7 s
       after the route answered, past a 5 s wait here, and assist.rewrite.card-accept-undo read
       the body unchanged). The history takes the entry once the local document carries the write
       (so Cmd+Z right after applies against the written document), and before the answer, so the
       panel's snackbar and the seller's Cmd+Z find the entry (the acknowledgement alone trails
       the reported revision on the memory tier) */
    await settleOwnWrite(revision, () => client.document() !== before);
    lastTyping = null;
    const entry = history.push({ mutations: plan.mutations, inverse, label });
    revisionOf.set(entry.id, revision);
    publish({ serverRevision: Math.max(latest().serverRevision, revision) });
    return { revision, slideIds: plan.slideIds, sentence: plan.sentence };
  };

  /**
   * `assist.propose` on the window transport (6.2, 6.3): the page posts to the assist's own route
   * with its session, never to a server function, so the WAF rule and the duration of 6.3 name
   * it; the answer is the action's output (the signed cards) or the route's error body, whose
   * status the panel reads (503 the switch, 429 the quota, 403 a viewer).
   */
  const assistPropose = (input: AssistProposeInput): Promise<unknown> =>
    assistPost('assist.propose', input);

  /** One post to the assist's route (`assist.propose`, `assist.accept`) with the page's session. */
  const assistPost = async (
    action: 'assist.propose' | 'assist.accept',
    input: unknown,
  ): Promise<unknown> => {
    const response = await backend.assistPost(deckId, JSON.stringify({ action, input }));
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text === '' ? null : (JSON.parse(text) as unknown);
    } catch {
      payload = null;
    }
    if (!response.ok) {
      const body = payload as { error?: { message?: unknown } | string; message?: unknown } | null;
      const message =
        typeof body?.error === 'object' &&
        body.error !== null &&
        typeof body.error.message === 'string'
          ? body.error.message
          : typeof body?.message === 'string'
            ? body.message
            : `The assistant answered ${response.status}`;
      const error = new Error(message) as Error & { status: number };
      error.status = response.status;
      throw error;
    }
    return payload;
  };

  /**
   * An undo or redo step moved past what landed since it was recorded (SPEC-3 3.5, 3.6); a typing
   * group's segments each from their own burst's clock (undo-bursts.ts, s2.md S2-R3).
   */
  const stepMutations = (
    entry: HistoryEntry,
    mutations: Mutation[],
    side: 'forward' | 'inverse',
  ): Mutation[] => {
    const at = clockOf.get(entry.id);
    const client = room;
    if (client === null || at === undefined) return mutations;
    const bursts = burstsOf.get(entry.id);
    if (bursts === undefined || bursts.length <= 1) return client.transformSince(mutations, at);
    return stepBursts(bursts, mutations, side, (segment, since) =>
      client.transformSince(segment, since),
    );
  };

  /* undo and redo run one at a time (serial-chain.ts): the filmstrip's snackbar Undo after a
     delete of several slides calls undo once per slide in one synchronous loop, and a fast double
     Cmd+Z does the same; side by side, the second popped the next entry and stepped its inverse
     against the first's write still in flight, read nothing left and said "already changed", so
     one slide of two came back (slides.delete.two-selected-key-undo on the memory tier) */
  const undoRedoChain = serialChain();
  /**
   * Whether a refused undo or redo step left the document as it was, so its entry goes back to
   * the stack it came from (`history.revert`). A step through the room does: a write the schema
   * or the reducer refuses is never applied, and one the room refuses is taken back out of the
   * document by the room client (room-client.ts `rebasePast` and `fold`). A server first step
   * applies nothing before the server answers. The draft's first write is neither: its local
   * document keeps the step while the save is tried again, so its entry stays where the step
   * put it. Before this the entry of a refused undo sat on the redo stack with nothing undone:
   * the next Cmd+Z skipped that change for an older one and Cmd+Shift+Z applied it twice.
   */
  const stepLeftNothing = (entry: HistoryEntry, mutations: Mutation[]): boolean =>
    room !== null || stepTravelsServerFirst(entry.mutations, mutations);
  /** Puts refused steps back, oldest first, and publishes the stacks so Undo and Redo read them. */
  const putBack = (step: 'undo' | 'redo', entries: readonly HistoryEntry[]): void => {
    for (const entry of entries) history.revert(step, entry);
    publish({});
  };
  const undoOnce = async (): Promise<void> => {
    const entry = history.undo();
    if (!entry) return;
    lastTyping = null;
    const inverse = stepMutations(entry, entry.inverse, 'inverse');
    if (inverse.length === 0) {
      say(REFUSALS.alreadyChanged(participants().others[0]?.label ?? 'someone'));
      return;
    }
    try {
      await undoStep(entry, inverse);
    } catch (error) {
      if (stepLeftNothing(entry, inverse)) putBack('undo', [entry]);
      say(`Undo failed: ${errorMessage(error)}`);
    }
  };
  const undo = (): Promise<void> => undoRedoChain(undoOnce);
  /* an undo step goes the way its entry's write went: a restore's undo, and any step larger than
     one ops post, through the server function (undo-route.ts; pass 3 P3-3), the rest through the
     room */
  const undoStep = (entry: HistoryEntry, inverse: Mutation[]): Promise<Committed> =>
    stepTravelsServerFirst(entry.mutations, inverse)
      ? commitServerFirst(inverse, `undo ${entry.label}`, { kind: 'undo' })
      : commitAs(inverse, `undo ${entry.label}`, 'undo', 'admitted');

  const redoOnce = async (): Promise<void> => {
    const entry = history.redo();
    if (!entry) return;
    const forward = stepMutations(entry, entry.mutations, 'forward');
    if (forward.length === 0) return;
    try {
      // a restore is a server first write (the reducer needs the version log): its redo goes the
      // same way, and the entry keeps its place with the inverse the answer carries; through the
      // room the client's reducer threw "No version n to restore" and the entry sat on the undo
      // stack with nothing applied (the product round fix round, beside finding 4). A step larger
      // than one ops post goes the same way (undo-route.ts)
      if (stepTravelsServerFirst(entry.mutations, forward))
        await commitServerFirst(forward, `redo ${entry.label}`, { kind: 'redo', entry });
      else await commitAs(forward, `redo ${entry.label}`, 'redo', 'admitted');
    } catch (error) {
      if (stepLeftNothing(entry, forward)) putBack('redo', [entry]);
      say(`Redo failed: ${errorMessage(error)}`);
    }
  };
  const redo = (): Promise<void> => undoRedoChain(redoOnce);

  const undoTo = (id: number): Promise<void> => undoRedoChain(() => undoToOnce(id));
  const undoToOnce = async (id: number): Promise<void> => {
    const entries = history.undoTo(id);
    for (const [at, entry] of entries.entries()) {
      const inverse = stepMutations(entry, entry.inverse, 'inverse');
      try {
        await undoStep(entry, inverse);
      } catch (error) {
        // the refused step and the older ones not yet run go back to the undo stack, the oldest
        // first, which is the order they came off in reverse; the steps before it stay undone
        if (stepLeftNothing(entry, inverse)) putBack('undo', entries.slice(at).reverse());
        say(`Undo failed: ${errorMessage(error)}`);
        return;
      }
    }
  };

  const reload = async (): Promise<void> => {
    if (room !== null) {
      await room.resync();
      publish({ external: null, error: null });
      return;
    }
    const payload = await backend.readEditorDeck({ deckId });
    if (!payload) return;
    history.clear();
    publish({
      serverRevision: payload.document.deck.revision,
      versions: payload.versions,
      leases: payload.leases,
      external: null,
      error: null,
    });
    setDocument(payload.document, 'all');
  };

  const dismissReject = (opId: string): void => {
    room?.dismissReject(opId);
    publish({ rejects: latest().rejects.filter((row) => row.opId !== opId), error: null });
  };

  /**
   * A write the server applies first (version.restore needs the version log; an undo or redo step
   * of a restore, or one larger than an ops post, undo-route.ts); the room announces it. `step`
   * says what the history does with it: an edit pushes its entry; a redo brings `entry` back, which
   * keeps its place on the undo stack and takes the inverse this write's answer carries, since a
   * restore's inverse is the diff from the document it applied to and the deck may have moved
   * since the entry was recorded; an undo leaves the stacks as `history.undo()` left them.
   */
  const commitServerFirst = async (
    mutations: Mutation[],
    label: string,
    step: ServerFirstStep = { kind: 'edit' },
  ): Promise<Committed> => {
    await idle();
    const write: Write = { baseRevision: latest().serverRevision, author, mutations };
    const result = await backend.writeDeck({ deckId, write, returnDocument: true });
    if (!result.ok) {
      if (result.code === 'conflict') {
        publish({ error: result.message });
        throw new ConflictError(result.message, {
          currentRevision: result.currentRevision,
          current: result.current,
        });
      }
      publish({ error: result.message });
      throw new TypeError(result.message);
    }
    if (step.kind === 'edit') {
      const entry = history.push({ mutations, inverse: result.entry.inverse, label });
      revisionOf.set(entry.id, result.revision);
    } else if (step.kind === 'redo') {
      step.entry.inverse = result.entry.inverse;
      revisionOf.set(step.entry.id, result.revision);
    }
    const { baseRevision: _base, inverse: _inverse, ...version } = result.entry;
    publish({ serverRevision: result.revision, versions: [...snapshot.versions, version] });
    if (result.document) {
      // the room reloads at the revision the write made, so the document it hands every view
      // is the restored one whichever instance answers the reload (onResync, write.ts atLeast)
      if (room !== null) await room.resync(result.revision);
      else setDocument(result.document, 'all');
    }
    return { revision: result.revision, entry: result.entry };
  };

  const refreshVersions = async (): Promise<Version[]> => {
    const versions = await backend.listVersions({ deckId });
    publish({ versions });
    return versions;
  };

  const saveVersionNamed = async (note: string): Promise<Version> => {
    await idle();
    const version = await backend.saveVersion({ deckId, author, note });
    publish({ versions: [...snapshot.versions, version], versionPrompt: false });
    /* the one sentence is the caller's (the Name version dialog, the panel's notice; docs/archive/rounds/POLISH.md
       item 91): "Saved the version <name>", never a second "Version 7 saved" beside it */
    return version;
  };

  const restoreVersion = async (n: number): Promise<{ revision: number }> => {
    const committed = await commitServerFirst([{ op: 'version.restore', n }], `restore ${n}`);
    return { revision: committed.revision };
  };

  const validateSource = (source: string) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(source) as unknown;
    } catch (error) {
      return { slide: null, issues: [], error: `Not JSON: ${errorMessage(error)}` };
    }
    const validation = validateSlide(parsed);
    if (!validation.ok || validation.slide === null)
      return { slide: null, issues: validation.issues };
    if (snapshot.document.slides[validation.slide.id] === undefined) {
      return {
        slide: null,
        issues: validation.issues,
        error: `No slide "${validation.slide.id}" in this deck; the source drawer replaces an existing slide`,
      };
    }
    return { slide: validation.slide, issues: validation.issues };
  };

  const assertSource = (source: string): Slide => {
    const checked = validateSource(source);
    if (checked.slide === null) {
      const blocking = checked.issues.filter((issue) => issue.severity === 3);
      const reason =
        checked.error ??
        blocking.map((issue) => `${issue.pointer || '/'}: ${issue.message}`).join('; ');
      if (checked.error !== undefined && /^No slide/.test(checked.error))
        throw new RangeError(reason);
      throw new TypeError(reason || 'The source does not validate');
    }
    return checked.slide;
  };

  const applySource = async (source: string): Promise<void> => {
    const slide = assertSource(source);
    await commit([{ op: 'slide.replace', slideId: slide.id, slide }], 'source');
    if (slide.id !== snapshot.activeSlide) shell?.select(slide.id);
  };

  const readSource = (): string => {
    const slide = snapshot.document.slides[snapshot.activeSlide];
    return canonicalJson(slide ?? snapshot.document.deck);
  };

  /* the Edit | View seg's state, read by view.* results */
  const editingRef = { current: true };
  /* export.run goes through the sync route on a hosted studio (server/download.ts capabilities.sync);
     a play list longer than the capability's batch size runs the batched protocol (SPEC-2 8.1). The
     choice waits, bounded, for the capabilities' answer (export-mode.ts; VERIFICATION C3S-F7: a
     download started before it took the polled path on the hosted tier) */
  const exportMode = createExportModeGate();

  // The dispatcher: the same ACTIONS table and validation the CLI and MCP run (SPEC 7.1).
  const dispatcher: Dispatcher = createDispatcher();
  const context: ActionContext = { author };
  /*
   * The origin of a dispatch (docs/archive/rounds/PRODUCT.md section 2 rank 1; build/b3.md): the chrome's own
   * dispatch (`invoke`: the menus, the toolbar, the pickers, the sidebar) and the window API's
   * (`invokeAsAgent`: the two owners' adapters, which an agent or a driver runs) reach the same
   * handlers with the same author; a handler that places an object for a person or selects it
   * afterwards reads which one called (select-after-write.ts `originOf`). An agent's write keeps
   * the strict contract of SPEC-3 3.10: the box it names, no selection taken from the person.
   */
  const chromeContext: StudioActionContext = { author, origin: 'chrome' };
  const agentContext: StudioActionContext = { author, origin: 'agent' };
  const on = <T,>(id: ActionId, run: (input: T) => Promise<unknown> | unknown): void => {
    dispatcher.register(id, (input) => run(input as T));
  };
  /** Tells the stage to select the objects a chrome insert made, once they are on the sheet. */
  const announceSelection = (slideId: string, blockIds: string[]): void => {
    if (typeof window === 'undefined' || blockIds.length === 0) return;
    const detail: SelectObjectsDetail = { deckId, slideId, blockIds };
    window.dispatchEvent(new CustomEvent(SELECT_OBJECTS_EVENT, { detail }));
  };
  /**
   * Arms the selection of what a chrome insert is about to write: the store's `write` tells
   * `onLocalApply` the mutations the moment the local document carries them (before the room's
   * acknowledgement, which the memory tier gives at its checkpoint idle), and the inserted block
   * ids are announced then; `settle` announces the ids the action answered when the hook did not
   * fire (a write that inserted through another path), `disarm` clears a hook a refused write
   * left behind so it never fires on the next unrelated write.
   */
  const armInsertSelection = (
    slideId: string,
  ): { settle: (blockIds: string[]) => void; disarm: () => void } => {
    let announced = false;
    const hook = (mutations: readonly Mutation[]): void => {
      const inserted = mutations.flatMap((mutation) =>
        mutation.op === 'block.insert' && mutation.slideId === slideId ? [mutation.block.id] : [],
      );
      if (inserted.length === 0) return;
      announced = true;
      announceSelection(slideId, inserted);
    };
    onLocalApply = hook;
    return {
      settle: (blockIds) => {
        if (!announced) announceSelection(slideId, blockIds);
      },
      disarm: () => {
        if (onLocalApply === hook) onLocalApply = null;
      },
    };
  };
  /**
   * The revision every surface reports and every base check uses (SPEC-3 3.10): the largest of
   * the room client's confirmed revision, the snapshot's and the document's, so a write based on
   * what describe().state or sync.status answered never meets a stale base (measured before:
   * describe answered 0 while the document stood at 3 and the chrome's block.set met a 409).
   */
  const reportedRevision = (): number =>
    Math.max(
      room?.status().revision ?? 0,
      snapshot.serverRevision,
      snapshot.document.deck.revision,
    );

  const checkBase = (baseRevision: number): void => {
    const current = reportedRevision();
    if (baseRevision !== current) {
      throw new StaleBaseError(baseRevision, current, snapshot.document);
    }
  };
  const requireSlide = (slideId: string): Slide => {
    const slide = snapshot.document.slides[slideId];
    if (slide === undefined) throw new RangeError(`No slide "${slideId}"`);
    return slide;
  };
  const slideResult = (committed: Committed, slideId: string) => ({
    slide: requireSlide(slideId),
    revision: committed.revision,
    findings: findingsFor(slideId),
  });
  const viewState = () => {
    const document = snapshot.document;
    const order = slideOrder(document);
    /* the shell's active id first, the snapshot's next, either only while the deck still has
       the slide (the shell re-renders one frame after a removal moved the selection) */
    const present = (id: string | undefined): string =>
      id !== undefined && id !== '' && document.slides[id] !== undefined ? id : '';
    const slideId = present(shell?.active) || present(snapshot.activeSlide) || order[0] || '';
    return {
      slideId,
      n: Math.max(1, order.indexOf(slideId) + 1),
      mode: shell?.mode ?? 'slide',
      theme: readTheme(),
      present: shell?.present ?? false,
      edit: editingRef.current,
      zoom: snapshot.zoom,
    };
  };

  /*
   * The document actions of the Google Slides parity round (gslides-parity SPEC 7.5: slide.new,
   * slide.duplicate, slide.skip, slide.applyLayout, block.duplicate, text.replaceAll, export.text)
   * run the store actions of @turboslide/cli/store-actions, the one implementation the CLI and the
   * hosted dispatcher run (SPEC 7.1), over a DeckStore whose read is the local document and whose
   * write is this editor's commit: the reducer applies the write now, the history takes the entry
   * for undo, and the server confirms it in order. Only read, revision and write are reachable
   * from those actions; the version, lease and watch methods belong to the server (server/write.ts)
   * and throw if a later action reaches for them here.
   */
  const editorStore = (label: string): DeckStore => {
    const unavailable = (method: string) => (): never => {
      throw new TypeError(
        `${method} is not available on the editor's store; commit is its write path`,
      );
    };
    return {
      id: deckId,
      read: async () => ({ document: snapshot.document, issues: [], ok: true }),
      revision: async () => snapshot.document.deck.revision,
      write: async (write) => {
        checkBase(write.baseRevision);
        const settling = commit(write.mutations, label);
        /* the local document carries the write from here (commitAs applies before it returns the
           acknowledgement's promise); a handler that selects what the write made is told now,
           not two seconds later on the memory tier's checkpoint idle (C2-F21, select-after-write.ts) */
        const told = onLocalApply;
        onLocalApply = null;
        told?.(write.mutations);
        const committed = await settling;
        return {
          ok: true,
          document: snapshot.document,
          revision: committed.revision,
          entry: committed.entry,
          changed: [...touchedSlides(write.mutations)],
          issues: [],
          warnings: [],
        };
      },
      saveVersion: unavailable('saveVersion'),
      listVersions: unavailable('listVersions'),
      records: unavailable('records'),
      documentAt: unavailable('documentAt'),
      documentAtRevision: unavailable('documentAtRevision'),
      lease: unavailable('lease'),
      release: unavailable('release'),
      leases: unavailable('leases'),
      watch: unavailable('watch'),
      // asset bytes go through the server side window actions (SPEC-3 0.39), never this shim
      putAsset: unavailable('putAsset'),
      removeAsset: unavailable('removeAsset'),
    };
  };
  /*
   * The dependencies of the store actions on the window transport. `measureCanvas` and
   * `measureFit` (gslides-parity SPEC-2 1.3, 0.64, 0.104) are the editor's own measurers over a
   * hidden 1600 by 900 sheet in the current theme, `measureForCanvas` and `measureForFit` of
   * @turboslide/viewer/canvas-measure over B2's `measureCanvasBoxes` (the one function the CLI,
   * the MCP server and the hosted studio evaluate headless), so an agent's `block.set /pos` or
   * `slide.toCanvas` from the window API converts a slide through the same render as a drag and
   * writes the same `pos` the CLI writes in Chromium. `diagrams` is B5's `makeDiagram` of
   * @turboslide/schema/diagrams (SPEC-2 2.8.3). The measurers read the slides of the current
   * snapshot (the store's read is the local document).
   */
  const measureOptions = () => ({ assetBase: backend.assetBase(deckId) });
  /** The tail of this tab's client id, so a minted slide id never meets another tab's (item 99). */
  const idSuffix = (): string | undefined => {
    const id = room?.clientId();
    if (id === null || id === undefined) return undefined;
    const clean = id.toLowerCase().replace(/[^a-z0-9]/g, '');
    return clean === '' ? undefined : clean.slice(-4);
  };
  const storeDeps = (label: string): StoreActionDeps => ({
    store: editorStore(label),
    lint: lintLists(),
    ...(idSuffix() === undefined ? {} : { idSuffix: idSuffix() }),
    measureCanvas: async (_deck, slides) => {
      const out: Record<string, CanvasBoxes> = {};
      for (const slide of slides)
        out[slide.id] = await measureForCanvas(
          snapshot.document,
          slide,
          readTheme(),
          measureOptions(),
        );
      return out;
    },
    measureFit: (_deck, slide) =>
      measureForFit(snapshot.document, slide, readTheme(), measureOptions()),
    diagrams: makeDiagram,
  });
  on<{ name: string; baseRevision: number }>('deck.rename', async (input) => {
    checkBase(input.baseRevision);
    const name = input.name.trim();
    if (name === '') throw new TypeError('deck.rename: name must not be empty');
    const committed = await commit(
      [{ op: 'deck.set', path: '/title', value: name }],
      'deck.rename',
    );
    return { title: snapshot.document.deck.title, revision: committed.revision };
  });
  /* deck.set (gslides-parity SPEC 7.2.3 to 7.2.5): the Themes panel's and Slide numbers' write as
     an action, so an agent writes /defaults the way the panel does; the reducer keeps the roots */
  on<{ path: string; value?: unknown; baseRevision: number }>('deck.set', async (input) => {
    checkBase(input.baseRevision);
    const committed = await commit(
      [
        {
          op: 'deck.set',
          path: input.path,
          ...(input.value === undefined ? {} : { value: input.value }),
        },
      ],
      'deck.set',
    );
    let value: unknown = snapshot.document.deck;
    for (const key of input.path.split('/').slice(1)) {
      value =
        value !== null && typeof value === 'object'
          ? (value as Record<string, unknown>)[key]
          : undefined;
    }
    return {
      path: input.path,
      ...(value === undefined ? {} : { value }),
      revision: committed.revision,
    };
  });
  on<{ name: string; from: DeckTemplateId; id?: string }>('deck.create', async (input) => {
    const created = await backend.createNewDeck(input);
    // the seller's words, never an id (docs/archive/rounds/PRODUCT.md section 2 rank 14)
    const count = created.counts.slides;
    say(`Created ${created.title}, ${count} slide${count === 1 ? '' : 's'}`);
    init.onDeckCreated?.(created.deckId);
    return created;
  });
  /**
   * A server side action created the deck (docs/FOCUS.md rank 6: a picture as the first action
   * on a /new draft): the server's document is the room's base, exactly as after the draft's
   * first `writeDeck` (draftCommit), the page learns the deck exists (DECK_CREATED_EVENT moves
   * the address to /edit/<id> and changes the save words) and the edits typed during the upload
   * follow through the room.
   */
  const adoptCreatedDeck = async (known?: EditorDeck): Promise<void> => {
    let payload: EditorDeck | null;
    try {
      payload = known ?? (await backend.readEditorDeck({ deckId }));
    } catch (error) {
      draftInFlight = false;
      rejectDraftQueue(error instanceof Error ? error : new TypeError(String(error)));
      throw error;
    }
    draftInFlight = false;
    if (payload === null) {
      const failure = new TypeError('Turboslide made the presentation but couldn’t read it back');
      rejectDraftQueue(failure);
      throw failure;
    }
    publish({
      serverRevision: Math.max(latest().serverRevision, payload.document.deck.revision),
      versions: payload.versions,
      leases: payload.leases,
      error: null,
    });
    warmHomeCard();
    if (room === null) {
      setDocument(payload.document, 'all');
      attachRoom(
        payload.document,
        payload.room?.seq ?? payload.document.deck.revision,
        payload.room?.tier ?? init.payload.room?.tier ?? 'memory',
        payload.room ?? init.payload.room,
      );
      // the record the server side create wrote, read once (b6.md R1, as after draftCommit); a
      // null answer is the lag, the deck was just made (access-refresh.ts)
      void refreshAccess('keep').catch(() => undefined);
    }
    if (typeof window !== 'undefined') {
      const detail: DeckCreatedDetail = { deckId, revision: payload.document.deck.revision };
      window.dispatchEvent(new CustomEvent(DECK_CREATED_EVENT, { detail }));
    }
    replayDraftQueue();
    refreshVersionsSoon();
  };

  /**
   * The tail of a write of this tab that ran on the server and answered (asset.add, asset.dither,
   * material.capture, logo.insert, slide.import; the assist's Accept through its route): the entry
   * comes back over the channel, and on the blob tier the record may have committed on another
   * instance, whose tick this tab's stream instance reads at the two paced cadence (2 s, 10 s
   * when the tab is alone; store/pulse.ts). So the tab waits OWN_WRITE_STREAM_WAIT_MS for the
   * stream (a commit on its own instance arrives within it), then resyncs at once past the wait
   * (resync-history.ts resyncsForOwnWrite; b3.md R21 for the pictures; the features round, ship
   * one for the assist's Accept, which sat on a 5 s wait while the record reached the stream 7 s
   * after the route answered) instead of sitting on the tick. The resync carries the answered
   * revision (`atLeast`, write.ts liveAtLeast), so the read force syncs the store to at least it
   * and the reload brings the write itself, not a mirror behind it. The revision is folded into
   * ownAnsweredRevision before the resync, so onResync keeps the undo history and shows no banner
   * naming the tab's own write as external, but it is never published as serverRevision ahead of
   * the reload: the reported revision moves with the document, so a driver that reads the revision
   * then the body reads them consistent (the assist accept read the body unchanged after the
   * revision moved when the revision was published early; the features round, ship one). An answer
   * without a revision (asset.add) resyncs with no bound and its banner stays Kevin's list (4.6).
   * The memory tier's follower streams the write within milliseconds and a reload there would
   * clear nothing but cost a read, so it keeps the wait alone. Then waits for the entry up to
   * OWN_WRITE_LANDED_MAX_MS.
   */
  const settleOwnWrite = async (revision: unknown, landed: () => boolean): Promise<void> => {
    const started = Date.now();
    while (!landed() && Date.now() - started < OWN_WRITE_STREAM_WAIT_MS) await sleep(20);
    const client = room;
    const tier = latest().sync?.tier ?? init.payload.room?.tier;
    if (
      client !== null &&
      resyncsForOwnWrite({ landed: landed(), tier, waitedMs: Date.now() - started })
    ) {
      ownAnsweredRevision = acknowledgeAnswered(ownAnsweredRevision, revision);
      const at = typeof revision === 'number' && Number.isFinite(revision) ? revision : undefined;
      await client.resync(at).catch(() => undefined);
    }
    const until = started + OWN_WRITE_LANDED_MAX_MS;
    while (!landed() && Date.now() < until) await sleep(40);
  };
  /* asset.add, asset.dither, material.capture and material.list run on the server (sharp, the
     capture browser, the catalog); the write they end in comes back over the watch channel, and
     the handler waits for that revision before it answers */
  const serverSide = (id: ServerSideWindowAction, options: { announce?: boolean } = {}): void => {
    const writesDeck = options.announce === true;
    const run = async (input: unknown, ctx: ActionContext): Promise<unknown> => {
      const before = latest().document.deck.revision;
      let request = input;
      if (writesDeck) {
        // the write behind an asset action bases on the revision the room acknowledged, once
        // the pending writes have landed (docs/FOCUS.md rank 5): the page's own count runs one
        // ahead of the store while a write is in flight and one behind while another tab's
        // write is, and the store refused either as stale (audit-images rows 6 to 8, 57, 61).
        // asset.add commits its record against the store's head whatever base the tab sends
        // (packages/materials/src/actions.ts commitAssetsAtHead), so it waits for the draft
        // chain alone and not for the room's pending writes: a second picture no longer waits
        // for the first insert's acknowledgement (b3.md R21; images.insert.upload-while-pending
        // sat on its 5 s budget on the blob tier). asset.dither and material.capture change a
        // record and keep the wait.
        if (id === 'asset.add') await draftChain.catch(() => undefined);
        else await idle();
        if (typeof input === 'object' && input !== null && 'baseRevision' in input) {
          request = { ...(input as Record<string, unknown>), baseRevision: reportedRevision() };
        }
      }
      // a draft's first action: the bursts typed during the upload queue for the room (hotfix 2
      // cause A1), which attaches on the answer
      const draft = writesDeck && room === null && init.payload.draft === true;
      if (draft) draftInFlight = true;
      let answer: RunDeckActionAnswer;
      try {
        answer = await backend.runDeckActionDetailed({
          deckId,
          action: id,
          input: request,
          author,
        });
      } catch (error) {
        if (draft) {
          // the action may have created the deck before it failed (a picture sharp refused):
          // the deck is adopted the same way, so the address moves and the room attaches, and
          // the bursts typed meanwhile follow; otherwise they return to their author
          const stored = await backend.readEditorDeck({ deckId }).catch(() => null);
          if (stored !== null) await adoptCreatedDeck(stored).catch(() => undefined);
          else {
            draftInFlight = false;
            rejectDraftQueue(error instanceof Error ? error : new TypeError(String(error)));
          }
        }
        // a refusal is shown, never swallowed (rank 5: "the seller sees nothing"), as a sentence
        // with its reason and never an action id (docs/archive/rounds/PRODUCT.md section 2 rank 14). The chrome's
        // own route says its own sentence from the rejection (EditorRoot.tsx uploadPicture), so
        // the snackbar here is the agent's (the window API), and the error word is everyone's.
        if (writesDeck) {
          const message = failureSentence(id, errorMessage(error));
          publish({ error: message });
          if (originOf(ctx) === 'agent') say(message);
        }
        throw error;
      }
      if (answer.created) await adoptCreatedDeck();
      else if (draft) {
        draftInFlight = false;
        replayDraftQueue();
      }
      const output = answer.output;
      const outputs = Array.isArray(output) ? output : [output];
      const ids = outputs
        .map((entry) => (entry as { id?: string } | null)?.id)
        .filter((entry): entry is string => typeof entry === 'string');
      if (options.announce === true) {
        /* the asset actions write this deck: the answer waits until that write has come back
           over the watch channel (the revision moved, or the asset is in the manifest), so a
           block.insert that names the asset next validates against a document that holds it
           (round one's ten-tasks task 4; the store action validates locally, SPEC 7.1) */
        const revision = (output as { revision?: unknown } | null)?.revision;
        const landed = (): boolean =>
          latest().document.deck.revision > before ||
          (typeof revision === 'number' && latest().document.deck.revision >= revision) ||
          (ids.length > 0 &&
            ids.every((asset) => latest().document.deck.assets[asset] !== undefined));
        // on the blob tier the write comes back through the channel's pulse tick when it
        // committed on another instance; the answer says the write committed, so the tab reloads
        // at once past the short wait for the stream instead of waiting for the tick (b3.md R21;
        // settleOwnWrite), the answered revision acknowledged first so the reload names no
        // banner and keeps the undo history (the features round, ship one: the banner "Revision
        // rN arrived from outside this editor" after asset.add and logo.insert; asset.add's
        // answer carries no revision, so its reload still lands one above what the tab
        // acknowledged, Kevin's list). The memory tier's follower streams the write within
        // milliseconds, so it keeps the wait alone
        /* the answer of asset.add is the Asset record and carries no revision (B4's R16, item
           35): the document that holds the ids is the tab's own write, acknowledged when the
           reload brings it, so no banner names it as external */
        ownWriteMatch =
          ids.length > 0
            ? (document) => ids.every((asset) => document.deck.assets[asset] !== undefined)
            : null;
        try {
          await settleOwnWrite(revision, landed);
          if (typeof revision !== 'number' && landed())
            ownAnsweredRevision = acknowledgeAnswered(
              ownAnsweredRevision,
              latest().document.deck.revision,
            );
        } finally {
          ownWriteMatch = null;
        }
        // no snackbar on success (rank 14): the picture is on the sheet and selected; the ids
        // are in the answer for the agent transports
        /* a server side write of this tab (shader.insert, shader.set, a kit colour through the
           agent) is this tab's own commit to the resting rule (docs/archive/rounds/FEATURES.md 5.5): the shader
           blocks it left stale capture their still, one block at a time */
        shaderFrames.scheduleStale();
      }
      return output;
    };
    if (!writesDeck) {
      dispatcher.register(id, run);
      return;
    }
    /* a deck write counts in `serverWrites` until it answers, so the save words and the leave
       warning (leave-warning.ts) see an upload the room does not hold yet */
    dispatcher.register(id, async (input, ctx) => {
      publish({ serverWrites: latest().serverWrites + 1 });
      try {
        return await run(input, ctx);
      } finally {
        publish({ serverWrites: Math.max(0, latest().serverWrites - 1) });
      }
    });
  };
  /** The sentence a failed server side write shows, by what the person was doing. */
  const failureSentence = (id: ServerSideWindowAction, reason: string): string => {
    switch (id) {
      case 'asset.add':
        return `The picture didn’t upload: ${reason}`;
      case 'asset.dither':
        return `Turboslide couldn’t make the dither: ${reason}`;
      case 'material.capture':
        return `The capture did not finish: ${reason}`;
      case 'logo.insert':
        return `Turboslide couldn’t add the logo: ${reason}`;
      default:
        return `The change did not go through: ${reason}`;
    }
  };
  serverSide('asset.add', { announce: true });
  serverSide('asset.dither', { announce: true });
  serverSide('material.capture', { announce: true });
  serverSide('material.list');
  /* the deck collection actions of the parity round (gslides-parity SPEC 7.5) run on the server
     over the hosted collection; the menu handlers word their own snackbars (SPEC 12) */
  serverSide('deck.list');
  serverSide('deck.copy');
  serverSide('deck.trash');
  serverSide('deck.restore');
  serverSide('deck.remove');
  on<ExportRunInput>('export.run', async (input) => {
    const label = `${input.format.toUpperCase()} ${input.mode ?? 'flatten'}`;
    publish({ artifact: { progress: { label: `Exporting ${label}` }, run: null } });
    try {
      const { sync: exportSync, batchSize: exportBatchSize } = await exportMode.read();
      if (exportSync) {
        // a play list longer than the function's batch size runs the batched protocol of SPEC-2
        // 8.1 (plan, batches, merge; server/download.ts runBatchedExport), PPTX only: the PDF
        // stays one call
        const { ids } = planPlayList(snapshot.document, {
          ...(input.includeSkipped === true ? { includeSkipped: true } : {}),
          ...(input.slideIds !== undefined ? { slideIds: input.slideIds } : {}),
        });
        if (input.format !== 'pdf' && exportBatchSize > 0 && ids.length > exportBatchSize) {
          const merged = await backend.runBatchedExport(deckId, input, (progress) =>
            publish({
              artifact: {
                progress: {
                  label: batchedProgressLabel(progress),
                  ...(progress.rows !== undefined && progress.rows.length > 0
                    ? { rows: progress.rows }
                    : {}),
                },
                run: null,
              },
            }),
          );
          const run: ArtifactRun = {
            kind: 'export',
            input: menuInputOf(input),
            report: merged.report,
            downloads: merged.files.map(({ name, bytes, url }) => ({
              name,
              bytes,
              ...(url !== null ? { url } : {}),
            })),
            jobId: merged.summary.job,
            ms: merged.summary.ms,
          };
          publish({ artifact: { progress: null, run } });
          const first = run.downloads[0];
          if (first?.url !== undefined) await triggerDownload(downloadUrlOf(first.url));
          return run.report;
        }
        const run = await runSyncExport(backend, deckId, input, (line, rows) =>
          publish({
            artifact: {
              progress: {
                label: `Exporting ${label}`,
                ...(line !== undefined ? { line } : {}),
                ...(rows !== undefined ? { rows } : {}),
              },
              run: null,
            },
          }),
        );
        publish({ artifact: { progress: null, run } });
        const first = run.downloads[0];
        if (first?.url !== undefined) await triggerDownload(downloadUrlOf(first.url));
        return run.report;
      }
      const started = await backend.startExport({ deckId, input });
      for (;;) {
        const poll = await backend.pollExport({ jobId: started.jobId });
        if (poll.status === 'done' && poll.report) {
          const run: ArtifactRun = {
            kind: 'export',
            input: menuInputOf(input),
            report: poll.report,
            downloads: (poll.downloads ?? []).map(({ name, bytes }) => ({ name, bytes })),
            jobId: started.jobId,
            ms: poll.ms ?? 0,
          };
          publish({ artifact: { progress: null, run } });
          // the first file downloads at once; the card offers every file again
          const first = poll.downloads?.[0];
          if (first) await triggerDownload(first.url);
          return poll.report;
        }
        if (poll.status === 'failed') throw new Error(poll.error ?? 'the export failed');
        publish({
          artifact: {
            progress: {
              label: `${poll.status === 'queued' ? 'Queued' : 'Exporting'} ${label}`,
              ...(poll.line !== undefined ? { line: poll.line } : {}),
              ...(poll.rows !== undefined && poll.rows.length > 0 ? { rows: poll.rows } : {}),
            },
            run: null,
          },
        });
        await sleep(EXPORT_POLL_MS);
      }
    } catch (error) {
      publish({
        artifact: { progress: null, run: snapshot.artifact.run },
        error: errorMessage(error),
      });
      throw error;
    }
  });
  on<{ out: string; budgetMB?: number; quality?: number }>('build.run', async (input) => {
    publish({ artifact: { progress: { label: 'Building the standalone file' }, run: null } });
    try {
      const built = await backend.runBuild({
        deckId,
        ...(input.budgetMB !== undefined ? { budgetMB: input.budgetMB } : {}),
      });
      const run: ArtifactRun = {
        kind: 'build',
        path: built.path,
        bytes: built.bytes,
        assertions: built.assertions,
        /* the card offers the file again from the same link: the stored copy on the blob
           backend, this instance's token elsewhere (server/download.ts builtFileLink) */
        downloads: built.download
          ? [{ name: built.download.name, bytes: built.download.bytes, url: built.download.url }]
          : [],
        ms: built.ms,
      };
      publish({ artifact: { progress: null, run } });
      if (built.download) await triggerDownload(downloadUrlOf(built.download.url));
      return { path: built.path, bytes: built.bytes, assertions: built.assertions };
    } catch (error) {
      publish({
        artifact: { progress: null, run: snapshot.artifact.run },
        error: errorMessage(error),
      });
      throw error;
    }
  });
  on<Record<string, never>>('deck.info', () => {
    const document = snapshot.document;
    const sections = outlineOf(document);
    return {
      id: document.deck.id,
      title: document.deck.title,
      theme: document.deck.theme,
      revision: document.deck.revision,
      sections,
      counts: {
        slides: sections.reduce((sum, section) => sum + section.slides.length, 0),
        sections: sections.length,
        assets: Object.keys(document.deck.assets).length,
        htmlBlocks: Object.values(document.slides).reduce(
          (sum, slide) =>
            sum + slideBlocks(slide).filter((row) => row.block.type === 'html').length,
          0,
        ),
        skipped: slideOrder(document).filter((id) => document.slides[id]?.skip === true).length,
        // the canvas counts (gslides-parity SPEC-2 0.93): slides arranged by hand, charts, guides
        ...canvasCounts(document),
      },
      // the parity round's manifest facts (gslides-parity SPEC 7.2.3 to 7.2.5), only when written
      ...(document.deck.defaults !== undefined ? { defaults: document.deck.defaults } : {}),
      /* the brand kit record (docs/archive/rounds/PRODUCT.md 4.1), only when the deck carries one */
      ...(document.deck.brand !== undefined ? { brand: document.deck.brand } : {}),
      ...(document.deck.guides !== undefined ? { guides: document.deck.guides } : {}),
      ...(document.deck.trashedAt !== undefined ? { trashedAt: document.deck.trashedAt } : {}),
    };
  });
  on<{ sectionId?: string }>('slide.list', (input) => {
    const rows: {
      id: string;
      n: number;
      section: string;
      title: string;
      kind: Slide['kind'];
      lint: { s3: number; s2: number };
      skip?: boolean;
      template?: Slide['template'];
      canvas?: boolean;
      objects?: number;
    }[] = [];
    const findings = allFindings();
    for (const section of outlineOf(snapshot.document)) {
      if (input.sectionId !== undefined && section.id !== input.sectionId) continue;
      for (const row of section.slides) {
        const mine = findings.filter((finding) => finding.slideId === row.id);
        const record = snapshot.document.slides[row.id];
        rows.push({
          id: row.id,
          n: row.n,
          section: section.id,
          title: row.title,
          kind: row.kind,
          lint: {
            s3: mine.filter((finding) => finding.severity === 3).length,
            s2: mine.filter((finding) => finding.severity === 2).length,
          },
          // the parity round's facts (gslides-parity SPEC 7.2.1, 7.2.2), only when set
          ...(record?.skip === true ? { skip: true } : {}),
          ...(record?.template !== undefined ? { template: record.template } : {}),
          // a canvas slide and its object count (gslides-parity SPEC-2 0.93)
          ...(record !== undefined && isCanvasSlide(record)
            ? { canvas: true, objects: canvasObjects(record).length }
            : {}),
        });
      }
    }
    return rows;
  });
  on<{ slideId: string }>('slide.get', (input) => {
    const slide = requireSlide(input.slideId);
    const document = snapshot.document;
    const order = slideOrder(document);
    const section = document.deck.sections.find((row) => row.slideIds.includes(input.slideId));
    const assets: Record<string, Asset> = {};
    for (const { block } of slideBlocks(slide)) {
      for (const ref of blockAssetRefs(block)) {
        const asset = document.deck.assets[ref.assetId];
        if (asset) assets[ref.assetId] = asset;
      }
    }
    if ('picture' in slide) {
      const asset = document.deck.assets[slide.picture.asset];
      if (asset) assets[slide.picture.asset] = asset;
    }
    return {
      slide,
      n: order.indexOf(input.slideId) + 1,
      section: section?.id ?? document.deck.sections[0]?.id ?? '',
      assets,
      render: null,
    };
  });
  on<{ sectionId: string; after?: string; slide: Slide; baseRevision: number }>(
    'slide.insert',
    async (input) => {
      checkBase(input.baseRevision);
      const committed = await commit(
        [
          {
            op: 'slide.insert',
            sectionId: input.sectionId,
            ...(input.after !== undefined ? { after: input.after } : {}),
            slide: input.slide,
          },
        ],
        'slide.insert',
      );
      return {
        slide: requireSlide(input.slide.id),
        revision: committed.revision,
        outline: outlineOf(snapshot.document),
      };
    },
  );
  on<{ slideId: string; baseRevision: number }>('slide.remove', async (input) => {
    checkBase(input.baseRevision);
    requireSlide(input.slideId);
    const committed = await commit(
      [{ op: 'slide.remove', slideId: input.slideId }],
      'slide.remove',
    );
    return { revision: committed.revision, outline: outlineOf(snapshot.document) };
  });
  on<{ slideId: string; sectionId: string; after?: string; baseRevision: number }>(
    'slide.move',
    async (input) => {
      checkBase(input.baseRevision);
      const committed = await commit(
        [
          {
            op: 'slide.move',
            slideId: input.slideId,
            sectionId: input.sectionId,
            ...(input.after !== undefined ? { after: input.after } : {}),
          },
        ],
        'slide.move',
      );
      return { sections: snapshot.document.deck.sections, revision: committed.revision };
    },
  );
  /* slide.update, block.set, block.insert, block.remove and block.move run the store actions of
     @turboslide/cli/store-actions (the one implementation of every transport, SPEC 7.1): a
     `/pos` write, a positioned insert and a `z` move convert a slide that is not a canvas yet in
     the same write (gslides-parity SPEC-2 1.6), a move carries its connectors (2.4.7) and a
     removal detaches them; on a freeform slide they write what the round one handlers wrote */
  on<SlideUpdateInput>('slide.update', (input) =>
    slideUpdate(storeDeps('slide.update'), context, input),
  );
  on<{ slideId: string; baseRevision: number; slide: Slide }>('slide.replace', async (input) => {
    checkBase(input.baseRevision);
    requireSlide(input.slideId);
    const committed = await commit(
      [{ op: 'slide.replace', slideId: input.slideId, slide: input.slide }],
      'slide.replace',
    );
    return slideResult(committed, input.slideId);
  });
  on<BlockSetInput>('block.set', (input) => blockSet(storeDeps('block.set'), context, input));
  /*
   * block.insert (docs/archive/rounds/PRODUCT.md section 2 rank 1; audit-seller 1; build/b3.md): a table or a
   * chart the chrome inserts from a menu, the toolbar or the table grid arrives with the centred
   * default box of editor-shell.ts insertBlockPlan, which landed a chart over the table a seller
   * had typed. Here it lands in the largest free rectangle of the body slot, 40 sheet px from
   * what is there, shrunk to the room when the room is smaller, and cascades 40 by 40 from the
   * last object when the slot is taken (place-insert.ts); the slide is measured and converted
   * first when it is not a canvas yet, the same conversion the store action makes. Once the
   * write is in, the stage selects the new object (SELECT_OBJECTS_EVENT), so a drag or Delete
   * works at once, as Google does. A window API insert (an agent, a driver's setup write) keeps
   * the box it named and selects nothing: its contract is exact.
   */
  dispatcher.register('block.insert', async (raw, ctx) => {
    const input = raw as BlockInsertInput;
    const origin = originOf(ctx);
    let request = input;
    if (origin === 'chrome' && wantsPlacement(input)) {
      const current = snapshot.document;
      const slide = current.slides[input.slideId];
      if (slide !== undefined) {
        const canvas = (await withCanvas(storeDeps('block.insert'), current, slide)).slide;
        const placed = placeInsert(canvas, input.block.type, [
          input.block.pos.w,
          input.block.pos.h,
        ]);
        request = {
          ...input,
          block: { ...input.block, pos: { ...input.block.pos, ...placed.pos } } as Block,
        };
      }
    }
    /* the selection is told at the local apply, not at the acknowledgement: the editor's commit
       resolves when the room has confirmed the write, on the memory tier the checkpoint's idle of
       about two seconds after the last write (select-after-write.ts keepsPlace, C2-F21), and a
       table selected two seconds after the click reads as not selected (B3's walk run 1: the
       walk read no handles right after the insert and the table's ring a step later) */
    const announced = origin === 'chrome' ? armInsertSelection(input.slideId) : null;
    try {
      const result = await blockInsert(storeDeps('block.insert'), context, request);
      announced?.settle([request.block.id]);
      return result;
    } finally {
      announced?.disarm();
    }
  });
  on<BlockRemoveInput>('block.remove', (input) =>
    blockRemove(storeDeps('block.remove'), context, input),
  );
  on<BlockMoveInput>('block.move', (input) => blockMove(storeDeps('block.move'), context, input));
  /* The arrange actions (docs/freeform.md; gslides-parity SPEC-2 1.6, 0.80): the store actions'
     arithmetic is the schema's, so an arrange from the stage, a menu row or an agent writes the
     same block.set /pos mutations, one commit each; a slide that is not a canvas yet converts in
     the same write once the editor's measurer is bound (storeDeps above), and block.align with one
     block reads the sheet as its reference */
  on<BlockAlignInput>('block.align', (input) =>
    blockAlign(storeDeps('block.align'), context, input),
  );
  on<BlockDistributeInput>('block.distribute', (input) =>
    blockDistribute(storeDeps('block.distribute'), context, input),
  );
  on<BlockOrderInput>('block.order', (input) =>
    blockOrder(storeDeps('block.order'), context, input),
  );
  /* slide.setLayout: the store action, so a switch to freeform is the measured conversion on
     this transport too (gslides-parity SPEC-2 1.6, 0.73) and back to the recorded grammar layout
     type is lossless through fromCanvas (docs/freeform.md section 4) */
  on<SlideSetLayoutInput>('slide.setLayout', (input) =>
    slideSetLayout(storeDeps('slide.setLayout'), context, input),
  );
  on<{ sections: Section[]; baseRevision: number }>('section.set', async (input) => {
    checkBase(input.baseRevision);
    const committed = await commit(
      [{ op: 'section.set', sections: input.sections }],
      'section.set',
    );
    return { sections: snapshot.document.deck.sections, revision: committed.revision };
  });
  on<{ slideId: string; minutes?: number; force?: boolean; release?: boolean }>(
    'slide.lease',
    async (input) => {
      requireSlide(input.slideId);
      const lease = await backend.leaseSlide({
        deckId,
        slideId: input.slideId,
        author,
        ...(input.minutes !== undefined ? { minutes: input.minutes } : {}),
        ...(input.force !== undefined ? { force: input.force } : {}),
        ...(input.release !== undefined ? { release: input.release } : {}),
      });
      const leases = snapshot.leases.filter(
        (row) => !(row.slideId === lease.slideId && sameAuthor(row.holder, lease.holder)),
      );
      publish({ leases: input.release === true ? leases : [...leases, lease] });
      return lease;
    },
  );
  /*
   * Round three (gslides-parity SPEC-3 3.10, 4.11, 12): the presence and sync reads answer from
   * the room client in the page; follow, unfollow and the pointer act on this tab; `comment.link`
   * builds its URLs here; every other new action needs the store or the identity records and runs
   * on the server through runDeckAction (SERVER_SIDE_WINDOW_ACTIONS_GS3).
   */
  const participants = (): { self: PresenceParticipant | null; others: PresenceParticipant[] } => {
    const now = new Date().toISOString();
    const rows = latest().roster.map((entry) => participantOf(entry, now));
    // every id this tab held is this tab (hotfix 2 cause B3), not only the current one
    return partitionRoster(rows, new Set(latest().ownClientIds), room?.clientId() ?? null);
  };
  const participantOut = (row: PresenceParticipant) => ({
    clientId: row.clientId,
    principalId: row.principalId,
    kind: row.kind === 'agent' ? 'agent' : 'human',
    label: row.label,
    trust: row.trust,
    mark: row.mark ?? {},
    ...(row.role !== undefined && row.role !== 'link' ? { role: row.role } : {}),
    ...(row.slideId !== undefined ? { slideId: row.slideId } : {}),
    ...(row.selection !== undefined
      ? {
          selection: {
            blockIds: [...row.selection.blockIds],
            ...(row.selection.caret !== undefined
              ? {
                  caret: {
                    blockId: row.selection.caret.blockId,
                    path: row.selection.caret.path,
                    range: [row.selection.caret.offset, row.selection.caret.offset] as [
                      number,
                      number,
                    ],
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(row.pointer !== undefined && row.pointer !== null ? { pointer: row.pointer } : {}),
    ...(row.following !== undefined && row.following !== null ? { following: row.following } : {}),
    presenting: row.presenting ?? false,
    idle: row.idle ?? false,
    lastSeenAt: row.lastSeenAt,
  });
  on<Record<string, never>>('presence.list', () => {
    const { self, others } = participants();
    const own = self ?? {
      // the tab's client id once the stream's hello bound it; `unbound` before (the room client's own word)
      clientId: room?.clientId() ?? 'unbound',
      principalId: identity?.principalId ?? author.name,
      label: identity?.label ?? author.name,
      trust: identity?.trust ?? 'guest',
      kind: identity?.kind ?? 'anonymous',
      presenting: false,
      idle: false,
      lastSeenAt: new Date().toISOString(),
      role: latest().access.role ?? 'editor',
    };
    return {
      deckId,
      cap: 20,
      pointersVisible: latest().pointersVisible,
      self: participantOut(own),
      others: others.map(participantOut),
    };
  });
  const canFollow = (): boolean => latest().access.capabilities.includes('follow');
  on<{ clientId: string }>('presence.follow', (input) => {
    if (!canFollow()) {
      throw new TypeError(
        'Follow is for editors and owners; use Go to slide to jump to where they are',
      );
    }
    const target = latest().roster.find((row) => row.clientId === input.clientId);
    if (target === undefined)
      throw new RangeError(`No collaborator with client id ${input.clientId}`);
    controller.followClient(input.clientId);
    return {
      following: input.clientId,
      ...(target.slideId !== undefined ? { slideId: target.slideId } : {}),
    };
  });
  on<Record<string, never>>('presence.unfollow', () => {
    controller.unfollow();
    return { following: null };
  });
  on<{ on: boolean }>('presence.pointer', (input) => {
    controller.setPointerOn(input.on);
    return { on: input.on };
  });
  on<Record<string, never>>('sync.status', () => {
    const status = room?.status();
    return {
      seq: status?.seq ?? init.payload.room?.seq ?? 0,
      revision: reportedRevision(),
      pending: status?.pending ?? latest().pending,
      retained: status?.retained ?? 0,
      tier: status?.tier ?? init.payload.room?.tier ?? 'memory',
      // the wire's kind as the transport names it (`ws` on the do tier's socket) and the object
      // the socket reached, from its room frame (docs/CLOUDFLARE.md 3.6.3; build/r2.md R2-C10)
      transport: status?.transport ?? 'poll',
      connected: status?.connected ?? false,
      ...(status?.room === undefined ? {} : { room: status.room }),
    };
  });
  on<{ threadId: string }>('comment.link', (input) => {
    const origin = typeof window === 'undefined' ? '' : window.location.origin;
    return {
      url: `${origin}/edit/${encodeURIComponent(deckId)}?comment=${encodeURIComponent(input.threadId)}`,
      viewUrl: `${origin}/deck/${encodeURIComponent(deckId)}?comment=${encodeURIComponent(input.threadId)}`,
    };
  });
  for (const id of SERVER_SIDE_WINDOW_ACTIONS_GS3) {
    if (id === 'presence.list' || id === 'sync.status' || !isActionId(id)) continue;
    if (id.startsWith('comment.') || id.startsWith('notification.')) {
      // a comment or inbox write of this tab re-reads the sidecar and the inbox once the server
      // answered, so the window transport shows its own comment without waiting for the stream
      // (the blob tier has no stream event for it on another instance). The reads never do:
      // refreshComments and refreshInbox run through these same handlers (comment.list,
      // notification.list, notification.settings with an empty input), and a refresh that
      // scheduled the next refresh ran the pair thirty times a second on every open editor and
      // spent the deck's writes per minute quota on the settings read, so every write of the tab
      // then answered "Too many changes at once" (the fix round, measured on the two browser walk
      // and the round two suites)
      const readsOnly = (input: unknown): boolean =>
        !ACTIONS[id].mutates ||
        (id === 'notification.settings' &&
          (input === undefined ||
            input === null ||
            (typeof input === 'object' && Object.keys(input as object).length === 0)));
      on<unknown>(id, async (input) => {
        // a comment write through the window API is this tab's own and ends its follow too
        if (!readsOnly(input) && endsFollowOnAction(id)) stopFollowing();
        const output = await backend.runDeckAction({ deckId, action: id, input, author });
        if (!readsOnly(input)) {
          applyAnsweredThread(output);
          scheduleCommentsRefresh();
          scheduleInboxRefresh();
        }
        return output;
      });
      continue;
    }
    serverSide(id as ServerSideWindowAction);
  }
  /* the template ids of the product round (docs/archive/rounds/PRODUCT.md 4.3): each is a read or a write of the
     collection's templates folder, so every one runs on the server through runDeckAction */
  for (const id of SERVER_SIDE_WINDOW_ACTIONS_P1) serverSide(id);
  /* the logo picker's ids of the features round (docs/archive/rounds/FEATURES.md 4.11; build/b6.md R3): the
     index and the store live on the server, so the search, the insert and the refresh run there.
     `logo.insert` writes this deck (the asset record, the kit's slots), so it announces as
     `asset.add` does: the answer waits until the write has come back over the channel (a resync
     at once on the blob tier), and Tailor's Apply, which plans in the page over the tab's
     document, finds the asset it names (the fix round; VERIFICATION.md pass 1 F2, b6.md R13) */
  for (const id of SERVER_SIDE_WINDOW_ACTIONS_F1)
    serverSide(id, id === 'logo.insert' ? { announce: true } : {});
  /* the shader library's ids of the features round, ship two (docs/archive/rounds/FEATURES.md 5.8; build/b7.md,
     build/b5.md R8): the catalog, the insert, the set, the frame write, the hosted capture and the
     render run on the server; the ones that write this deck announce as logo.insert does, so the
     answer waits until the write has come back and the tab holds the frame it names */
  for (const id of SERVER_SIDE_WINDOW_ACTIONS_F2)
    serverSide(id, ACTIONS[id].mutates ? { announce: true } : {});
  /* Forget this browser (SPEC-3 7.4; VERIFICATION-3 finding 12): the server mints the new
     anonymous principal and its cookie (the response's Set-Cookie replaces the old one), then
     this page clears the localStorage and IndexedDB mirrors together and reloads as the new
     visitor, so the own chip, the page's principal and the cookie mirror change as one; the old
     edits keep the old label and nothing links the two. The menu row asks first (the
     forgetBrowser dialog); the window API acts at once, the agent having asked. */
  on<Record<string, never>>('account.forget', async () => {
    const output = (await backend.runDeckAction({
      deckId,
      action: 'account.forget',
      input: {},
      author,
    })) as {
      principalId: string;
    };
    await clearPendingMirror().catch(() => undefined);
    setTimeout(() => window.location.reload(), 50);
    return output;
  });
  on<{ note: string }>('version.save', (input) => saveVersionNamed(input.note));
  on<Record<string, never>>('version.list', () => refreshVersions());
  on<{ n: number; baseRevision: number }>('version.restore', async (input) => {
    checkBase(input.baseRevision);
    return restoreVersion(input.n);
  });
  on<{
    slideIds: 'all' | string[];
    layers?: 'static' | 'rendered' | 'both';
    rule?: Finding['rule'];
  }>('lint.run', (input) =>
    backend.lintSlides({
      deckId,
      slideIds: input.slideIds,
      ...(input.layers !== undefined ? { layers: input.layers } : {}),
      ...(input.rule !== undefined ? { rule: input.rule } : {}),
    }),
  );
  on<{
    slideIds: 'all' | string[];
    rule?: Finding['rule'];
    dryRun?: boolean;
    baseRevision: number;
  }>('fix.run', async (input) => {
    checkBase(input.baseRevision);
    const ids = input.slideIds === 'all' ? slideOrder(snapshot.document) : input.slideIds;
    for (const id of ids) requireSlide(id);
    const candidates = allFindings().filter(
      (finding) =>
        ids.includes(finding.slideId) &&
        (input.rule === undefined || finding.rule === input.rule) &&
        finding.fix !== undefined &&
        finding.fix.length > 0,
    );
    let document = snapshot.document;
    const applied: Finding[] = [];
    const mutations: Mutation[] = [];
    for (const finding of candidates) {
      try {
        document = applyMutations(document, finding.fix ?? []).document;
        applied.push(finding);
        mutations.push(...(finding.fix ?? []));
      } catch {
        // a fix that no longer applies on top of the earlier ones is skipped, as the CLI does
      }
    }
    if (input.dryRun === true || mutations.length === 0) {
      const remaining = lintStatic(document, { ...lintLists(), slideIds: ids });
      return { applied, remaining, revision: snapshot.document.deck.revision };
    }
    const committed = await commit(mutations, 'fix');
    const remaining = allFindings().filter((finding) => ids.includes(finding.slideId));
    return { applied, remaining, revision: committed.revision };
  });
  on<{ slideIds: 'all' | string[]; themes?: Theme[]; scale?: 1 | 2; format?: 'png' | 'jpg' }>(
    'render.slide',
    (input) =>
      backend.renderSlideImages({
        deckId,
        slideIds: input.slideIds,
        ...(input.themes !== undefined ? { themes: input.themes } : {}),
        ...(input.scale !== undefined ? { scale: input.scale } : {}),
        /* File > Download > JPEG image asks for `jpg` (editor-shell.ts file.download.jpg); the
           handler dropped it and the row delivered a PNG (return/build/b7.md B7-R1) */
        ...(input.format !== undefined ? { format: input.format } : {}),
      }),
  );
  on<{ slideId: string }>('view.goto', (input) => {
    requireSlide(input.slideId);
    if (shell?.mode === 'grid') shell.setMode('slide');
    shell?.select(input.slideId);
    return viewState();
  });
  on<{ mode: ShellMode }>('view.mode', (input) => {
    shell?.setMode(input.mode);
    return viewState();
  });
  on<{ theme: Theme }>('view.theme', (input) => {
    applyTheme(input.theme);
    return viewState();
  });
  on<{ on: boolean }>('view.present', (input) => {
    shell?.setPresent(input.on);
    return viewState();
  });
  on<{ zoom: number | 'fit'; center?: { x: number; y: number } }>('view.zoom', (input) => {
    // the schema clamps the factor to 0.25 to 16, Google's 25 to 1600 percent (gslides-parity
    // SPEC-2 0.101); `center` is the sheet point the stage keeps under its centre (0.81), kept on
    // the snapshot for the stage's zoom (B4), which reports the scroll in the view state
    if (input.zoom !== 'fit' && (input.zoom < 0.25 || input.zoom > 16))
      throw new TypeError(
        `view.zoom: zoom must be between 0.25 and 16 or 'fit'; got ${input.zoom}`,
      );
    publish({
      zoom: input.zoom,
      zoomCenter: input.center ?? null,
    });
    return viewState();
  });

  on<SlideNewInput>('slide.new', async (input) => {
    // Google selects the new slide (R01 Slide > New slide); a grid stays a grid
    const select = selectInsertedAtApply();
    const result = await slideNew(storeDeps('slide.new'), context, input);
    select.settle(result.slide.id);
    return result;
  });
  on<SlideDuplicateInput>('slide.duplicate', async (input) => {
    const select = selectInsertedAtApply();
    const result = await slideDuplicate(storeDeps('slide.duplicate'), context, input);
    const last = result.slides[result.slides.length - 1];
    select.settle(last?.id);
    return result;
  });
  on<SlideSkipInput>('slide.skip', (input) => slideSkip(storeDeps('slide.skip'), context, input));
  on<SlideApplyLayoutInput>('slide.applyLayout', (input) =>
    slideApplyLayout(storeDeps('slide.applyLayout'), context, input),
  );
  on<BlockDuplicateInput>('block.duplicate', (input) =>
    blockDuplicate(storeDeps('block.duplicate'), context, input),
  );
  on<TextReplaceAllInput>('text.replaceAll', (input) =>
    textReplaceAll(storeDeps('text.replaceAll'), context, input),
  );
  /* the tailoring pass (docs/archive/rounds/PRODUCT.md section 5): one commit labelled "Tailor for <name>", the
     snackbar with Undo */
  on<DeckTailorInput>('deck.tailor', async (input) => {
    const to = input.replacements?.find((pair) => pair.to.trim() !== '')?.to.trim();
    const label = to === undefined ? 'Tailor for a customer' : `Tailor for ${to}`;
    const result = await deckTailor(storeDeps(label), context, input);
    if (result.replacements > 0 || result.pictures > 0 || result.skipped.length > 0) {
      sayWithAction(to === undefined ? 'Tailored' : `Tailored for ${to}`, {
        label: 'Undo',
        run: () => {
          undo().catch(() => undefined);
        },
      });
    }
    return result;
  });
  on<AssistProposeInput>('assist.propose', (input) => assistPropose(input));
  on<{ card: unknown; baseRevision?: number }>('assist.accept', (input) =>
    acceptAssist(input.card),
  );
  on<ExportTextInput>('export.text', (input) => deckText(snapshot.document, input));
  /*
   * The thirty six actions of the Google Slides parity round two (gslides-parity SPEC-2 section 3)
   * on the window transport, each the store action the CLI, MCP and HTTP transports run, over the
   * editor's store so the reducer applies the write now, the history takes one entry and the
   * server confirms it in order. slide.toCanvas and the canvas writes measure through
   * storeDeps.measureCanvas (bound at merge 2, see above); block.autofit with `apply` through
   * storeDeps.measureFit; diagram.insert through storeDeps.diagrams. None of them runs on the
   * server (server/agent-actions.ts SERVER_SIDE_WINDOW_ACTIONS): the editor measures itself (1.3).
   */
  on<SlideToCanvasInput>('slide.toCanvas', (input) =>
    slideToCanvas(storeDeps('slide.toCanvas'), context, input),
  );
  on<DeckGuidesInput>('deck.guides', (input) =>
    deckGuides(storeDeps('deck.guides'), context, input),
  );
  /* the slide clock (HTML-SLIDES-DESIGN 2.4): the effect writes and the transition, each one
     commit and one history entry, as every other store action on this transport */
  on<MotionListInput>('motion.list', (input) => motionList(storeDeps('motion.list'), input));
  on<MotionAddInput>('motion.add', (input) => motionAdd(storeDeps('motion.add'), context, input));
  on<MotionSetInput>('motion.set', (input) => motionSet(storeDeps('motion.set'), context, input));
  on<MotionRemoveInput>('motion.remove', (input) =>
    motionRemove(storeDeps('motion.remove'), context, input),
  );
  on<MotionMoveInput>('motion.move', (input) =>
    motionMove(storeDeps('motion.move'), context, input),
  );
  on<SlideTransitionInput>('slide.transition', (input) =>
    slideSetTransition(storeDeps('slide.transition'), context, input),
  );
  on<SlideSetBackgroundInput>('slide.setBackground', (input) =>
    slideSetBackground(storeDeps('slide.setBackground'), context, input),
  );
  on<DeckSetBackgroundInput>('deck.setBackground', (input) =>
    deckSetBackground(storeDeps('deck.setBackground'), context, input),
  );
  /* the HtmlLayer writes (docs/html-layers.md): the same store actions, sanitized before the commit */
  on<DeckSetHtmlInput>('deck.setHtml', (input) =>
    deckSetHtml(storeDeps('deck.setHtml'), context, input),
  );
  on<SlideSetHtmlInput>('slide.setHtml', (input) =>
    slideSetHtml(storeDeps('slide.setHtml'), context, input),
  );
  /* the brand kit on the window transport (docs/archive/rounds/PRODUCT.md 4.1; build/b5.md R2): the reads over
     the page's document, the writes as one commit with the kit's history label, so Cmd+Z takes
     one field back as the panel's own writes do */
  on<Record<string, never>>('brand.get', () => brandGet(snapshot.document.deck));
  on<BrandSetInput>('brand.set', async (input) => {
    checkBase(input.baseRevision);
    const plan = brandSetPlan(snapshot.document.deck, input);
    const committed = await commit(plan.mutations as Mutation[], plan.label);
    return {
      path: input.path,
      ...(input.value !== undefined ? { value: input.value } : {}),
      brand: snapshot.document.deck.brand ?? {},
      revision: committed.revision,
    };
  });
  on<BrandResetInput>('brand.reset', async (input) => {
    checkBase(input.baseRevision);
    const plan = brandResetPlan(snapshot.document.deck, input);
    if (plan.mutations.length === 0)
      return {
        brand: snapshot.document.deck.brand ?? {},
        revision: reportedRevision(),
        changed: false,
      };
    const committed = await commit(plan.mutations as Mutation[], plan.label);
    return {
      brand: snapshot.document.deck.brand ?? {},
      revision: committed.revision,
      changed: true,
    };
  });
  on<Record<string, never>>('font.list', () => fontList());
  on<BlockGroupInput>('block.group', (input) =>
    blockGroup(storeDeps('block.group'), context, input),
  );
  on<BlockUngroupInput>('block.ungroup', (input) =>
    blockUngroup(storeDeps('block.ungroup'), context, input),
  );
  on<BlockRegroupInput>('block.regroup', (input) =>
    blockRegroup(storeDeps('block.regroup'), context, input),
  );
  on<BlockRotateInput>('block.rotate', (input) =>
    blockRotate(storeDeps('block.rotate'), context, input),
  );
  on<BlockFlipInput>('block.flip', (input) => blockFlip(storeDeps('block.flip'), context, input));
  on<BlockCropInput>('block.crop', (input) => blockCrop(storeDeps('block.crop'), context, input));
  /* picture.dither writes the picture's `dither` field in the page as block.set does, converting
     the slide to a canvas by block.crop's rule (gslides-parity SPEC-3 10.5; the integrator at
     merge 2 for b5.md request 6); the menu row format.image.dither toggles through it */
  on<PictureDitherInput>('picture.dither', (input) =>
    pictureDither(storeDeps('picture.dither'), context, input),
  );
  on<BlockMaskInput>('block.mask', (input) => blockMask(storeDeps('block.mask'), context, input));
  on<BlockResetImageInput>('block.resetImage', (input) =>
    blockResetImage(storeDeps('block.resetImage'), context, input),
  );
  on<BlockAdjustInput>('block.adjust', (input) =>
    blockAdjust(storeDeps('block.adjust'), context, input),
  );
  on<BlockSetAltInput>('block.setAlt', (input) =>
    blockSetAlt(storeDeps('block.setAlt'), context, input),
  );
  on<BlockShadowInput>('block.shadow', (input) =>
    blockShadow(storeDeps('block.shadow'), context, input),
  );
  on<BlockAutofitInput>('block.autofit', (input) =>
    blockAutofit(storeDeps('block.autofit'), context, input),
  );
  on<TextStyleInput>('text.style', (input) => textStyle(storeDeps('text.style'), context, input));
  on<TextListInput>('text.list', (input) => textList(storeDeps('text.list'), context, input));
  on<TextSpacingInput>('text.spacing', (input) =>
    textSpacing(storeDeps('text.spacing'), context, input),
  );
  on<TextColumnsInput>('text.columns', (input) =>
    textColumns(storeDeps('text.columns'), context, input),
  );
  on<TextIndentInput>('text.indent', (input) =>
    textIndent(storeDeps('text.indent'), context, input),
  );
  on<TextCaseInput>('text.case', (input) => textCase(storeDeps('text.case'), context, input));
  on<TextInsertInput>('text.insert', (input) =>
    textInsert(storeDeps('text.insert'), context, input),
  );
  on<ChartSetDataInput>('chart.setData', (input) =>
    chartSetData(storeDeps('chart.setData'), context, input),
  );
  on<ChartSetKindInput>('chart.setKind', (input) =>
    chartSetKind(storeDeps('chart.setKind'), context, input),
  );
  on<TableMergeInput>('table.merge', (input) =>
    tableMerge(storeDeps('table.merge'), context, input),
  );
  on<TableUnmergeInput>('table.unmerge', (input) =>
    tableUnmerge(storeDeps('table.unmerge'), context, input),
  );
  on<TableInsertRowsInput>('table.insertRows', (input) =>
    tableInsertRows(storeDeps('table.insertRows'), context, input),
  );
  on<TableInsertColumnsInput>('table.insertColumns', (input) =>
    tableInsertColumns(storeDeps('table.insertColumns'), context, input),
  );
  on<TableDeleteInput>('table.deleteRows', (input) =>
    tableDeleteRows(storeDeps('table.deleteRows'), context, input),
  );
  on<TableDeleteInput>('table.deleteColumns', (input) =>
    tableDeleteColumns(storeDeps('table.deleteColumns'), context, input),
  );
  on<TableDistributeInput>('table.distribute', (input) =>
    tableDistribute(storeDeps('table.distribute'), context, input),
  );
  on<TableCellStyleInput>('table.cellStyle', (input) =>
    tableCellStyle(storeDeps('table.cellStyle'), context, input),
  );
  on<ShapeSetInput>('shape.set', (input) => shapeSet(storeDeps('shape.set'), context, input));
  on<LineSetInput>('line.set', (input) => lineSet(storeDeps('line.set'), context, input));
  /* the diagram a chrome insert makes is selected as a table or a chart is (rank 1: after an
     insert from a menu the new object is selected); an agent's stays unselected */
  dispatcher.register('diagram.insert', async (raw, ctx) => {
    const input = raw as DiagramInsertInput;
    const announced = originOf(ctx) === 'chrome' ? armInsertSelection(input.slideId) : null;
    try {
      const result = await diagramInsert(storeDeps('diagram.insert'), context, input);
      announced?.settle(result.blockIds);
      return result;
    } finally {
      announced?.disarm();
    }
  });
  /* slide.import reads another deck, so it runs on the server (server/actions.ts) and its write
     comes back over the watch channel; the handler waits for that revision so a caller can address
     the imported slides at once, then selects the first of them. On the blob tier the tab reloads
     at once past the short wait for the stream, the answered revision acknowledged
     (settleOwnWrite), instead of the 5 s wait and the reload it had; the reload stays as the
     last resort for a stream that never brought the entry */
  on<{
    sourceDeckId: string;
    slideIds: string[];
    after?: string;
    sectionId?: string;
    baseRevision: number;
  }>('slide.import', async (input) => {
    const output = (await backend.runDeckAction({
      deckId,
      action: 'slide.import',
      input,
      author,
    })) as { slides: Slide[]; revision: number };
    const landed = (): boolean => latest().document.deck.revision >= output.revision;
    await settleOwnWrite(output.revision, landed);
    if (!landed()) await reload();
    const first = output.slides[0];
    if (first !== undefined && latest().document.slides[first.id] !== undefined)
      shell?.select(first.id);
    return output;
  });

  /** The chrome's own dispatch: its writes answer at their admission (commit-answer.ts). */
  const invoke = (action: string, input?: unknown): Promise<unknown> =>
    chromeAnswer.during(() => dispatcher.dispatch(action, input ?? {}, chromeContext));
  /** The window API's dispatch: an agent's or a driver's run, with the strict contract (build/b3.md). */
  const invokeAsAgent = (action: string, input?: unknown): Promise<unknown> =>
    dispatcher.dispatch(action, input ?? {}, agentContext);

  /**
   * The chrome's own dispatch (EditorRoot's shellDispatch, the sidebar, the notes pane, the
   * guides): a write `checkBase` refused because the revision moved between the render that read
   * it and the gesture (a POST answer or a checkpoint frame in between) is retried once on the
   * revision the refusal named instead of dropping the gesture (hotfix 2 cause A5). Nothing was
   * committed by the refused attempt, since every handler checks the base before it commits. The
   * window API's owners call `invoke` directly and keep the strict contract of SPEC-3 3.10.
   */
  const invokeRebasing = async (action: string, input?: unknown): Promise<unknown> => {
    try {
      return await invoke(action, input);
    } catch (error) {
      const carriesBase =
        typeof input === 'object' &&
        input !== null &&
        typeof (input as { baseRevision?: unknown }).baseRevision === 'number';
      if (!(error instanceof StaleBaseError) || !carriesBase) throw error;
      const rebased = {
        ...(input as Record<string, unknown>),
        baseRevision: error.currentRevision,
      };
      return invoke(action, rebased);
    }
  };

  /**
   * describe().state for both owners (SPEC-3 3.10): the document's facts and the room's. The
   * access record and the caller's standing come from the snapshot, which every `access` event
   * of the stream refreshes, so a share write based on `state.access.revision` never meets a
   * stale record (comments.spec.ts, share.spec.ts).
   */
  /* the answer of Change name or Change avatar the editor wrote back (docs/archive/rounds/PEOPLE.md 3.11), held
     until the room's own row carries it (own-identity.ts rowReflects): on the blob tier the row
     lags the answer for the room's 5 s identity cache and the own chip follows the answer, so the
     state reads the answer too or the two disagree in that window (the integrator's preview
     readings of people.mark-renderers-agree) */
  let ownAnswer: MeAnswerFacts | null = null;
  const stateOf = (): Record<string, unknown> => {
    const record = snapshot.access.record;
    /* the caller's mark as the own chip draws it (build/b5.md R1; the row
       people.mark-renderers-agree): the last answer while the room's own row lags it, else the
       roster's own row when the room holds one (self set, the picture URL on it), else the
       payload's own identity */
    const ownRow = participants().self;
    if (ownAnswer !== null && rowReflects(ownAnswer, ownRow)) ownAnswer = null;
    const ownMark = ownAnswer?.mark ?? ownRow?.mark ?? identity?.mark;
    const ownName = ownAnswer?.name ?? identity?.name;
    return {
      deckId,
      // the revision a caller reads is the one a base check enforces (SPEC-3 3.10; VERIFICATION-3
      // finding 33): `reportedRevision()` folds the room client's acknowledged revision in, so a
      // driver that reads `describe().state.revision` and writes with it as `baseRevision` meets
      // the same number `checkBase` compares against, and its second write in the window before a
      // checkpoint moves the document is not refused as stale. It matches `sync.revision` below;
      // the document's own revision (which a checkpoint moves) stays on `serverRevision`.
      revision: reportedRevision(),
      serverRevision: snapshot.serverRevision,
      pending: snapshot.pending,
      slideId: snapshot.activeSlide,
      blockId: snapshot.selection?.blockId ?? null,
      mode: shell?.mode ?? 'slide',
      theme: readTheme(),
      zoom: snapshot.zoom,
      // the focus round (docs/FOCUS.md 3.1): the shell's stored settings as the rows read them,
      // Tools > Advanced tools among them (`advancedTools`), so a driver reads the switch here
      settings: { ...shellSettings },
      // the objects round (docs/archive/rounds/OBJECTS.md 2.4, 6.1 gestures.frame.*): the last ended gesture's
      // frame record as the stage told it, so a driver reads the cadence and the budget without
      // instrumentation; null before the first gesture
      gesture: gestureRecord === null ? null : { ...gestureRecord },
      // the features round (docs/archive/rounds/FEATURES.md 4.4; the integrator, ship one): the deck's asset
      // records as the document holds them, so a driver or an agent reads a placed logo's role,
      // source, twins and scale without an export (source.read is the active slide's source)
      assets: snapshot.document.deck.assets,
      author: authorLabel(author),
      // round three (SPEC-3 3.10): the room's facts beside the document's
      sync: {
        seq: snapshot.sync?.seq ?? init.payload.room?.seq ?? 0,
        revision: reportedRevision(),
        pending: snapshot.sync?.pending ?? snapshot.pending,
        retained: snapshot.sync?.retained ?? 0,
        tier: snapshot.sync?.tier ?? init.payload.room?.tier ?? 'memory',
        // the wire's kind as the transport names it and the object the socket reached (R2-C10)
        transport: snapshot.sync?.transport ?? 'poll',
        room: snapshot.sync?.room ?? null,
        // the committed seq the hello and the checkpoints named (CF-R2a; setup.do.two-instances)
        covered: snapshot.sync?.covered ?? null,
        connected: snapshot.sync?.connected ?? false,
        // the stream's state beside the connection (the cycle 3 stream fix round, s1.md S1-R2):
        // a driver reads whether the client is offline, reopening its stream or waiting on the
        // store; the `sync.status` action keeps the eight fields of its contract
        // (packages/schema/src/actions.ts syncStatusSchema)
        offline: snapshot.sync?.offline ?? false,
        storeDegraded: snapshot.sync?.storeDegraded ?? false,
        streamDown: snapshot.sync?.streamDown ?? false,
      },
      // the room as presence.list answers it (SPEC-3 3.10; presence.spec.ts reads self.clientId
      // and others[]) beside the count the round two readers had
      presence: (() => {
        const { self, others } = participants();
        /* the address the room wrote for this reader (docs/archive/rounds/PEOPLE.md 3.7: the owner and a grant
           holder, on a verified entry) rides describe() beside the contract's fields; the
           `presence.list` answer keeps its strict shape without it */
        const withEmail = (row: PresenceParticipant) => ({
          ...participantOut(row),
          ...(row.email !== undefined ? { email: row.email } : {}),
        });
        return {
          clientId: room?.clientId() ?? null,
          ...(self === null ? {} : { self: withEmail(self) }),
          others: others.map(withEmail),
          count: others.length,
          following: snapshot.following,
          pointersVisible: snapshot.pointersVisible,
        };
      })(),
      // the record as the Share dialog reads it (SPEC-3 3.10; share.spec.ts reads generalAccess,
      // revision, requests and claimable) with the caller's standing on it; the link and publish
      // hashes stay out
      access: {
        ...(record === null
          ? {}
          : {
              deckId: record.deckId,
              revision: record.revision,
              owner: record.owner,
              pendingOwner: record.pendingOwner,
              generalAccess: record.generalAccess,
              links: record.links.map(({ hash: _hash, ...link }) => link),
              publish:
                record.publish === null
                  ? null
                  : (({ hash: _hash, ...rest }) => rest)(record.publish),
              grants: record.grants,
              requests: record.requests,
              settings: record.settings,
              // the admin's alone (H3, DATA-V3)
              claimable:
                record.owner === null &&
                identity?.kind === 'account' &&
                snapshot.access.via === 'admin',
            }),
        role: snapshot.access.role,
        via: snapshot.access.via,
        capabilities: [...snapshot.access.capabilities],
        mode: record?.generalAccess.mode ?? 'open',
      },
      account: {
        principalId: identity?.principalId ?? null,
        label: identity?.label ?? author.name,
        ...(ownName !== undefined ? { name: ownName } : {}),
        trust: ownAnswer?.trust ?? identity?.trust ?? 'guest',
        signedIn: identity?.kind === 'account',
        signInAvailable: init.payload.auth?.signIn ?? false,
        ...(ownMark === undefined ? {} : { mark: ownMark }),
      },
      /* who is who on this deck (docs/archive/rounds/PEOPLE.md 3.8, 3.17), as the shell input's `identities`
         reads it: the payload's resolved people under the roster and the caller, keyed by
         principal id, labels disambiguated; the people rows read an author's trust and mark here */
      identities: identities(),
      // the sidecar as the chrome reads it (SPEC-3 3.10; comments.spec.ts reads threads[], revision)
      comments: {
        threads: threadViews(),
        revision: snapshot.comments.revision,
        display: snapshot.comments.display,
        openThreadId: snapshot.comments.openThreadId,
        /* `comment.list` answered once since the room opened (b6 cycle 3 R3): the drivers read
           the thread count only after this is true, so a row never counts threads that are still
           loading beside the document (VERIFICATION C2-F25, `comments.toolbar-and-menu-routes`) */
        loaded: snapshot.comments.loaded,
      },
      inbox: {
        unread: snapshot.inbox.unread,
        items: inboxViews(),
      },
    };
  };

  const editorAdapter = (): StudioAdapter => ({
    owner: 'editor',
    actions: windowActionIds(),
    getSource: readSource,
    applySource,
    invoke: invokeAsAgent,
    state: stateOf,
  });

  /**
   * The actions the viewer owner answers (SPEC-3 3.10, 6.6; VERIFICATION-3 finding 3): every read
   * of the window transport for every role, the comment writes for a role with `comment`, the
   * inbox, account and presence writes for everyone, and Request access. A document write stays
   * the editor owner's: an editor in Viewing or Commenting mode is told to switch to Editing, a
   * visitor's write is refused by the server anyway. The round one list (view.*, render.*) is a
   * subset of this one.
   */
  const visitorActionIds = (): string[] => {
    const draft = init.payload.draft === true;
    return windowActionIds().filter((id) => {
      if (!isActionId(id)) return false;
      const spec = ACTIONS[id];
      if (!spec.mutates) return true;
      if (id === 'share.requestAccess') return true;
      if (id.startsWith('comment.')) return draft || hasCapability('comment');
      return (
        id.startsWith('notification.') || id.startsWith('account.') || id.startsWith('presence.')
      );
    });
  };
  const viewerAdapter = (): StudioAdapter => ({
    owner: 'viewer',
    actions: visitorActionIds(),
    invoke: async (action, input) => {
      const trashed = isTrashed(latest().document.deck);
      // the way back the trash sentence names (SPEC 6.4: the editor is read only under the
      // banner, whose Restore writes the store and reads the document again): an editor's
      // deck.restore through the window API does the same, so an agent that meets the trash
      // sentence can act on it without the pointer; deck.remove is the trash page's Delete
      // forever, which a trashed deck takes too
      if (trashed && hasCapability('write') && action === 'deck.restore') {
        const output = await invokeAsAgent(action, input);
        await reload();
        return output;
      }
      if (trashed && hasCapability('write') && action === 'deck.remove')
        return invokeAsAgent(action, input);
      if (!visitorActionIds().includes(action)) {
        // in words (viewerRefusal): what the person can do and what to ask for, the mode switch,
        // or the trash and its Restore
        throw new RangeError(viewerRefusal(action, { write: hasCapability('write'), trashed }));
      }
      return invokeAsAgent(action, input);
    },
    state: stateOf,
  });

  /**
   * The one capturer of the editor's shader frames (docs/archive/rounds/FEATURES.md 5.5; build/b5.md R8): a commit
   * of this tab that touches a shader block (a recipe field, the box, a kit colour) schedules its
   * still 800 ms after the last change through `afterCommit` below, never from the document
   * observer, so a follower draws the frame the room brings. The write is a system write: behind
   * the seller's pending commits (`idle`), the acknowledged revision as its base, no history entry,
   * and the tab reloads past the short wait for the stream once the answer names its revision
   * (`settleOwnWrite`, the asset writes' rule). A 409 is the capturer's to re read; a browser
   * without WebGL asks the hosted `shader.capture`.
   */
  const isConflictAnswer = (error: unknown): boolean => {
    if (error instanceof ConflictError) return true;
    if (typeof error !== 'object' || error === null) return false;
    const { name, status } = error as { name?: unknown; status?: unknown };
    return name === 'ConflictError' || status === 409;
  };
  const shaderFrames = createShaderFrameCapturer({
    document: () => latest().document,
    write: async (input) => {
      await idle();
      const before = latest().document.deck.revision;
      try {
        const answer = await backend.runDeckActionDetailed({
          deckId,
          action: 'shader.frame',
          input: { ...input, baseRevision: reportedRevision() },
          author,
        });
        if (answer.created) await adoptCreatedDeck();
        const revision = (answer.output as { revision?: unknown } | null)?.revision;
        await settleOwnWrite(
          revision,
          () =>
            latest().document.deck.revision > before ||
            (typeof revision === 'number' && latest().document.deck.revision >= revision),
        );
        return {
          ok: true,
          revision: typeof revision === 'number' ? revision : latest().serverRevision,
        };
      } catch (error) {
        if (isConflictAnswer(error)) return { ok: false, conflict: true };
        return { ok: false, conflict: false, error };
      }
    },
    captureHosted: async (slideId, blockId) => {
      await idle();
      const answer = await backend.runDeckActionDetailed({
        deckId,
        action: 'shader.capture',
        input: { slideId, blockId, baseRevision: reportedRevision() },
        author,
      });
      if (answer.created) await adoptCreatedDeck();
      const revision = (answer.output as { revision?: unknown } | null)?.revision;
      await settleOwnWrite(
        revision,
        () => typeof revision === 'number' && latest().document.deck.revision >= revision,
      );
    },
    /* the presigned path for a frame over the function's body cap (B4's R17, docs/archive/rounds/POLISH.md
       item 36): the picture intake's grant, then the PUT, then the key `shader.frame` reads */
    upload: (bytes) => backend.presignUpload(deckId, 'image/png', bytes),
    uploadAbove: FRAME_UPLOAD_ABOVE_BYTES,
    onError: (error) => {
      console.warn('shader frame', error);
      /* a backend without the server keeps no still (docs/SITE.md D10): the shader draws live,
         and the landing's story lays one behind a slide (try/story.ts), so nothing is said */
      if (backend.tabOnly !== undefined) return;
      say(SHADER_FRAME_FAILED_SENTENCE);
    },
  });

  const controller: EditorController = {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    start() {
      if (alive) return;
      alive = true;
      listen();
      setDocument(snapshot.document, 'all');
      // the room (SPEC-3 3.6): a stored deck opens its stream now; a draft opens it on its first write
      if (init.payload.draft !== true) {
        attachRoom(
          snapshot.document,
          init.payload.room?.seq ?? 0,
          init.payload.room?.tier ?? 'memory',
        );
        /* a deck opened with stale frames catches up one block at a time (docs/archive/rounds/FEATURES.md 5.5;
           build/b5.md R8), by an editor who can write it */
        if (hasCapability('write')) shaderFrames.scheduleStale();
      }
    },
    stop() {
      alive = false;
      unlisten();
      shaderFrames.dispose();
      /* the reads and the banner still waiting on a timer: a stopped editor reads nothing more */
      for (const timer of [commentsTimer, inboxTimer, versionsTimer, externalTimer])
        if (timer !== undefined) clearTimeout(timer);
      commentsTimer = undefined;
      inboxTimer = undefined;
      versionsTimer = undefined;
      externalTimer = undefined;
      const client = room;
      room = null;
      if (client !== null) void client.stop();
    },
    attachShell(next) {
      shell = next;
    },
    attachEditorShell(api) {
      editorShell = api;
      // Version history opening ends a follow (Google: "You open Version history"); the shell
      // state is attached on every render of ShellBridge, so the panel's change is read here
      const panel = api?.panel ?? null;
      if (endsFollowOnPanel(shellPanel, panel)) stopFollowing();
      shellPanel = panel;
    },
    acceptAssist,
    refreshPresence() {
      room?.refreshPresence();
    },
    noteOwnAnswer(facts) {
      ownAnswer = facts;
    },
    adoptIdentity(next) {
      if (identity !== undefined && JSON.stringify(identity) === JSON.stringify(next)) return;
      identity = next;
      /* the three name maps read the identity; their keys do not, so they are dropped */
      viewsCache = null;
      inboxCache = null;
      identitiesCache = null;
      publish({});
      if (edited) askNameIfDue();
    },
    setActiveSlide(slideId) {
      if (slideId === snapshot.activeSlide) return;
      // the own click or key on another slide ends a follow; the follow's own move lands on the
      // followed person's slide and keeps it (follow-rules.ts endsFollowOnSlide)
      if (
        endsFollowOnSlide({
          following: snapshot.following,
          followedSlide: followedSlideOf(),
          slideId,
        })
      )
        stopFollowing();
      const selection =
        snapshot.selection && snapshot.selection.slideId !== slideId ? null : snapshot.selection;
      publish({ activeSlide: slideId, selection });
    },
    select(selection) {
      publish({ selection });
    },
    commit,
    undo,
    redo,
    undoTo,
    dismissReject,
    reload,
    followClient(clientId) {
      const target = latest().roster.find((row) => row.clientId === clientId);
      publish({ following: clientId });
      room?.setPresence({ follow: clientId });
      if (target?.slideId !== undefined && shell?.active !== target.slideId)
        shell?.select(target.slideId);
    },
    unfollow() {
      publish({ following: null });
      room?.setPresence({ follow: undefined });
    },
    goToClient(clientId) {
      const target = latest().roster.find((row) => row.clientId === clientId);
      if (target?.slideId !== undefined) shell?.select(target.slideId);
    },
    setPointerOn(on) {
      room?.setPresence({ pointerOn: on });
      // the toolbar's Show my pointer reads `presence.pointerMine`; without the mirror the toggle
      // never pressed (presence.spec.ts row 2, the fix round)
      publish({ pointerOn: on });
    },
    setPointersVisible(on) {
      if (on === snapshot.pointersVisible) return;
      publish({ pointersVisible: on });
    },
    reportPresence(state) {
      room?.setPresence(state);
    },
    threadViews,
    identities,
    inboxViews,
    refreshComments,
    refreshInbox,
    roomAction,
    setCommentsDisplay(display) {
      if (display === snapshot.comments.display) return;
      publish({ comments: { ...snapshot.comments, display } });
    },
    openComment(threadId) {
      if (threadId === snapshot.comments.openThreadId) return;
      publish({ comments: { ...snapshot.comments, openThreadId: threadId } });
    },
    openInboxItem(item) {
      if (item.slideId !== undefined && snapshot.document.slides[item.slideId] !== undefined) {
        if (shell?.mode === 'grid') shell.setMode('slide');
        shell?.select(item.slideId);
      }
      if (item.threadId !== undefined) {
        publish({ comments: { ...snapshot.comments, openThreadId: item.threadId } });
      }
      if (item.readAt === undefined) void roomAction('notification.markRead', { ids: [item.id] });
    },
    promptName(open) {
      publish({ namePrompt: open });
    },
    noteInlineSession(active) {
      inlineActive = active;
      if (!active && namePromptDue && !promptedName) openNamePrompt();
    },
    saveVersion: saveVersionNamed,
    restoreVersion,
    refreshVersions,
    promptVersion(open) {
      publish({ versionPrompt: open });
    },
    readSource,
    validateSource,
    applySource,
    invoke: invokeRebasing,
    editorAdapter,
    viewerAdapter,
    clearError() {
      publish({ error: null });
    },
    findingsFor,
    allFindings,
    setEditing(enabled) {
      editingRef.current = enabled;
    },
    setExportSync(enabled, batchSize) {
      exportMode.set(enabled, batchSize);
    },
    setView(view) {
      if (view.mode === snapshot.view.mode && view.present === snapshot.view.present) return;
      // the show starting ends a follow (Google: "You enter Slideshow mode")
      if (endsFollowOnView(snapshot.view, view)) stopFollowing();
      publish({ view });
    },
    setShellSettings(settings) {
      shellSettings = settings;
    },
    setGestureRecord(report) {
      gestureRecord = report;
    },
    say,
    assertSource,
    async undoAfter(id) {
      const entries = history.entries();
      const at = entries.findIndex((entry) => entry.id === id);
      const next = entries[at + 1];
      if (at < 0 || !next) return;
      await undoTo(next.id);
    },
    warmThumbs(theme) {
      // round four (gslides-parity SPEC-4 0.30, 3.2): the filmstrip is clone first and asks for
      // no capture, so the warm of every slide on open is gone; the grid's first tiles are warmed
      // once per theme on the first entry into grid mode, which fills the shared cache the home
      // card and the viewer's grid read (one render job, Chromium launched once)
      if (latest().view.mode !== 'grid') return;
      if (init.payload.draft === true && latest().serverRevision === 0) return;
      if (warmed.has(theme)) return;
      warmed.add(theme);
      const slideIds = slideOrder(latest().document).slice(0, GRID_WARM_TILES);
      backend.warmThumbnails({ data: { deckId, theme, slideIds } }).catch((error: unknown) => {
        warmed.delete(theme);
        say(`Turboslide couldn’t draw the thumbnails: ${errorMessage(error)}`);
      });
    },
    async downloadArtifact(run, file) {
      try {
        if (file.url !== undefined) {
          // a sync export's file: the stored copy, or this instance's job file, which another
          // instance answers with 404 and the advice to run the export again
          const probe = await fetch(file.url, { method: 'HEAD' });
          if (probe.status === 404) {
            const body = (await fetch(file.url).then((r) => r.json())) as {
              error?: { message?: string };
            };
            throw new Error(body.error?.message ?? 'the file is not on this instance');
          }
          await triggerDownload(downloadUrlOf(file.url));
          return;
        }
        const { url } = await backend.signDownload(
          run.kind === 'export'
            ? { kind: 'job', jobId: run.jobId, name: file.name }
            : { kind: 'build', deckId, name: file.name },
        );
        await triggerDownload(url);
      } catch (error) {
        say(`The download did not start: ${errorMessage(error)}`);
      }
    },
    clearArtifact() {
      publish({ artifact: { progress: snapshot.artifact.progress, run: null } });
    },
  };
  /* the html block's parser (docs/hardening/HARDENING.md HR-W#6, CRIT-M9): in the page an html
     block draws its plate until DOMPurify has loaded, so the load starts when the editor opens,
     and the slides that hold an html block render again once it resolves */
  if (inPage() && purifierNow() === null)
    void loadPurifier()
      .then(() => {
        const current = latest().document;
        // an HtmlLayer's markup draws nothing until the parser loads either (html-layers.ts)
        const sharedMarkup = current.deck.html?.markup !== undefined;
        const holding = slideOrder(current).filter((id) => {
          const slide = current.slides[id];
          return (
            sharedMarkup ||
            slide?.html?.markup !== undefined ||
            JSON.stringify(slide ?? null).includes('"type":"html"')
          );
        });
        if (holding.length > 0) setDocument(current, holding);
      })
      .catch(() => undefined);
  return controller;
}

/** How many of the grid's tiles the first entry into grid mode warms (the first screen at 300 px). */
const GRID_WARM_TILES = 16;

/** FNV-1a over a string, as eight hex digits. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * A stamp of the slide's content (FNV-1a over its canonical JSON): the render memo's key half,
 * and the same stamp the thumbnail route computes for a slide (server/thumbs.ts slideStamp), so
 * the cache name a viewer asks for and the one the server stores agree (M3 item 5; SPEC-4 0.31).
 */
export function slideStamp(slide: Slide): string {
  return fnv1a(canonicalJson(slide));
}

/**
 * The deck level inputs renderSlide reads for every slide (packages/render/src/slide.ts: the
 * assets and their sizes, `defaults.background`), the theme and the asset base, as one stamp.
 * The sections and the title are not inputs: the editor renders without a counter, and the
 * frame's word is the GT mark, not the title.
 */
function renderDeckStamp(deck: DeckDocument['deck'], theme: Theme, assetBase: string): string {
  /* the brand kit is a render input too (docs/archive/rounds/PRODUCT.md 4.1; build/b5.md R12): the kit's
     stylesheet rides inside every slide, so a kit change re renders the memoized slides the show
     and the filmstrip read; and so is the deck's theme (docs/DESIGN.md 7.5), whose rules ride the
     same stylesheet */
  return fnv1a(
    `${theme}|${assetBase}|${canonicalJson({
      assets: deck.assets,
      defaults: deck.defaults ?? null,
      brand: deck.brand ?? null,
      theme: deck.theme,
    })}`,
  );
}

/**
 * The rendered HTML per slide stamp and deck stamp across every controller of the page (PP 5
 * "Memoized renderSlide per block hash"): 256 entries, oldest evicted; an unchanged slide costs
 * a map read where a deck level write re-rendered 85 slides before (R04 measured 4 to 21 ms of
 * editor work per action; a full re-render of the GT deck is tens of milliseconds more).
 */
const RENDER_MEMO = new Map<string, string>();
const RENDER_MEMO_LIMIT = 256;

/**
 * The shell's deck from the editor's snapshot. `draft` no longer changes the output (the editor's
 * cards carry no capture URL since round four, SPEC-4 0.30); the parameter stays for the call site
 * in EditorRoot.tsx until its owner drops it.
 */
export function toViewerDeck(snap: EditorSnapshot, _draft: boolean): ViewerDeck {
  const { deck, slides } = snap.document;
  const assetBase = ASSET_BASE(snap.deckId);
  const out: ViewerSlide[] = [];
  let n = 0;
  for (const section of deck.sections) {
    for (const slideId of section.slideIds) {
      const slide = slides[slideId];
      if (!slide) continue;
      n += 1;
      const asset = 'picture' in slide ? deck.assets[slide.picture.asset] : undefined;
      const picture =
        isPictureKind(slide.kind) && asset
          ? 'neutral' in asset.twins
            ? { light: assetBase + asset.twins.neutral, dark: assetBase + asset.twins.neutral }
            : { light: assetBase + asset.twins.light, dark: assetBase + asset.twins.dark }
          : undefined;
      out.push({
        id: slideId,
        n,
        title: slideTitle(slide, n),
        kind: slide.kind,
        sectionId: section.id,
        html: snap.html.get(slideId) ?? '',
        // no `shot` since round four (gslides-parity SPEC-4 0.30, 3.2): the editor's filmstrip
        // and grid are clone first and capture never, so no card asks the render route for a
        // picture; the viewer's grid, the home cards and the presenter keep their captures
        ...(picture ? { picture } : {}),
        ...(slide.notes !== undefined ? { notes: slide.notes } : {}),
        // the parity facts (gslides-parity SPEC 7.2.1, 7.2.2): the show and the grid read skip, the grid the layout
        ...(slide.skip === true ? { skip: true } : {}),
        ...(slide.template !== undefined ? { template: slide.template } : {}),
        // the show's frame follows Insert > Slide numbers as the editor stage does (render/deck.ts
        // slideCounter; docs/archive/rounds/RETURN.md section 5 slides.numbers.apply, "in the show too")
        counter: slideCounter(deck, slide, 1, 1) !== '',
        // the slide clock's input for the show (HTML-SLIDES-DESIGN 2.6); none on a slide without motion
        ...motionField(deck.defaults, slide),
        // the slide's Playback for the read only show's ShaderLayer (the shader design 3.1)
        ...(slidePlay(deck, slide) === 'hold' ? { play: 'hold' as const } : {}),
      });
    }
  }
  return {
    id: deck.id,
    title: deck.title,
    revision: deck.revision,
    sections: deck.sections.map((section) => ({
      id: section.id,
      name: section.name,
      slideIds: section.slideIds.filter((id) => slides[id]),
    })),
    slides: out,
    /* the brand kit's frame band for the show's Frame (docs/archive/rounds/PRODUCT.md 4.1; build/b5.md R5) */
    band: frameBandOf(
      deck,
      readTheme(),
      bandAssetResolver(deck, (_id, _theme, path) => assetBase + path),
    ),
    /* the deck's shader palette, so a shader the show plays draws the colours of its still */
    palette: shaderPaletteOfDeck(deck),
  };
}
