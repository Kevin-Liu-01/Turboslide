import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { useRouter } from 'next/navigation';

import {
  SCOPE_ATTRIBUTE,
  registerStudioAutomation,
  studioAutomationForOwner,
} from '@turboslide/agent/window/registry';
import type { ExportCapabilities } from '@turboslide/chrome/ExportMenu';
import { ContextMenu, contextMenuLabel } from '@turboslide/chrome/ContextMenu';
import { errorCallbackURL, holdSignInError } from '@turboslide/chrome/auth/auth-model';
import type { EditorDispatch } from '@turboslide/chrome/dispatch';
import type {
  AvatarChoiceView,
  CommentAnchorView,
  CommentBodyInput,
  DrawTool,
  EditorAccess,
  EditorAccount,
  EditorClipboard,
  DeckHeadRow,
  EditorComments,
  EditorInbox,
  EditorMode,
  EditorPresence,
  EditorSelection,
  EditorShellInput,
  EditorSync,
  IdentityView,
  PictureTarget,
  PresenceParticipant,
  ShellSettings,
} from '@turboslide/chrome/editor-shell';
import { useEditorShell } from '@turboslide/chrome/editor-shell-context';
import type { EditorShellState } from '@turboslide/chrome/editor-shell-context';
import { LayoutGrid } from '@turboslide/chrome/LayoutGrid';
import type { MenuContext } from '@turboslide/chrome/menus/model';
import { HOME, SNACKBARS } from '@turboslide/chrome/menus/strings';
import { NOTES_DEFAULT_HEIGHT, NotesPane } from '@turboslide/chrome/NotesPane';
import { Select } from '@turboslide/chrome/Select';
import type { SidebarEdit } from '@turboslide/chrome/Sidebar';
import type { NoticeAction } from '@turboslide/chrome/notice';
import { tipProps } from '@turboslide/chrome/Tooltip';
import { ExportReportCard } from '@turboslide/chrome/ExportReportCard';
import type { DitherWorkerLike } from '@turboslide/chrome/inspector/dither';
import { chartFormatSlot } from '@turboslide/chrome/inspector/chart';
import { tableFormatSlot } from '@turboslide/chrome/inspector/table';
import { Overlay } from '@turboslide/chrome/Overlay';
import { buildPaletteEntries } from '@turboslide/chrome/palette-data';
import type { PaletteEntry } from '@turboslide/chrome/palette-data';
import { isParked } from '@turboslide/chrome/parked-controls';
import { usePtShell, usePtStage } from '@turboslide/chrome/shell-context';
import type { ShellItem, ShellMode, ShellSection } from '@turboslide/chrome/shell-data';
import { SourceDrawer } from '@turboslide/chrome/SourceDrawer';
import type { SourceOwnerApi } from '@turboslide/chrome/SourceDrawer';
import type { SaveState } from '@turboslide/chrome/StatusChip';
import { TwinStage } from '@turboslide/chrome/TwinStage';
import { ViewerShell } from '@turboslide/chrome/ViewerShell';
import { labelFor } from '@turboslide/identity/labels';
import { lintStatic } from '@turboslide/lint/lint-static';
import { renderSlide } from '@turboslide/render/slide';
import { bandAssetResolver, frameBandOf } from '@turboslide/render/stage';
import { isRequestPending } from '@turboslide/schema/access';
import { PRINCIPAL_ID_PATTERN } from '@turboslide/schema/comments';
import type { CommentAnchor, CommentBody } from '@turboslide/schema/comments';
import { SHAPE_KINDS } from '@turboslide/schema/blocks';
import { deckAppearance, isTrashed, unskippedSlideOrder } from '@turboslide/schema/deck';
import type { LayoutId } from '@turboslide/schema/layouts';
import { derivedLayout } from '@turboslide/schema/layouts';
import type { DeckDocument, Slide } from '@turboslide/schema/deck';
import type { Finding } from '@turboslide/schema/findings';
import { parseAuthor } from '@turboslide/schema/mutations';
import type { Author, Lease } from '@turboslide/schema/mutations';
import { applyMutations } from '@turboslide/schema/reduce';
import { authorDisplay, sameAuthor } from '@turboslide/store/store';
import { SHEET } from '@turboslide/theme/tokens';
import { BookView } from '@turboslide/viewer/BookView';
import { clipboardStore, pastedSlideInserts } from '@turboslide/viewer/clipboard';
import { PRESENCE_BATCH_MS, SHEET_HEIGHT, SHEET_WIDTH } from '@turboslide/realtime/protocol';
import { Editor as StageEditor } from '@turboslide/viewer/Editor';
import { SelectSlot } from '@turboslide/viewer/select-slot';
import type { DragFrame } from '@turboslide/viewer/Editor';
import type {
  EditorContextMenu,
  EditorHandle,
  EditorMenuSelection,
  EditorNotice,
} from '@turboslide/viewer/Editor';
import type { EditorTool } from '@turboslide/viewer/Gestures';
import type { CaretInfo } from '@turboslide/viewer/InlineText';
import { GRID_DEFAULT_TILE, GridView } from '@turboslide/viewer/GridView';
import type { GridTileSize } from '@turboslide/viewer/GridView';
import { pad2, trimTitle } from '@turboslide/viewer/model';
import type { ViewerDeck } from '@turboslide/viewer/model';
import { currentPlayIndex, playList, stepPlayIndex } from '@turboslide/viewer/present/presentModel';
import type { Selection as StageSelection } from '@turboslide/viewer/Selection';
import { blockById, blockFamily, cellPointer, listItemPointer } from '@turboslide/viewer/Selection';
import { slidesAhead } from '@turboslide/viewer/slide-ahead';
import { Stage } from '@turboslide/viewer/Stage';
import { applyTheme, installThemeBridge, useTheme } from '@turboslide/viewer/theme';

import {
  presenterView,
  requestPresentFullscreen,
  startSlideshow,
} from '../components/presentActions';
import type { PresentHost } from '../components/presentActions';
import { Slideshow } from '../components/Slideshow';
import { showStageSize } from '../components/show-stage';
import { useMountEffect } from '../components/useMountEffect';
import { useRoom } from '../components/useRoom';
import { coverRoom, roomOfSlide } from '../page-parts/slide-room';
import { rememberLinkUrl } from '@turboslide/chrome/dialogs/share-links';
import type { DeckCreatedDetail, EditorDeck, EditorIdentity } from '../server/write';
import { reportRouteError } from '../report-errors';
import { RouterLinkSlot } from '../page-parts/link-slot';
import { replaceAddress } from '../page-parts/search-writer';
import { readRecent, recordDeckOpened, updateDeckFacts } from '../page-parts/recent';
import type { DeckOpenFacts } from '../page-parts/recent';
import { editorBackend } from './backend';
import type { EditorBackend } from './backend';
import { DECK_CREATED_EVENT } from './backend-server';
import {
  createEditorController,
  errorMessage,
  identityView,
  lintLists,
  participantOf,
  slideOrder,
  toViewerDeck,
  triggerDownload,
} from './controller';
import {
  meAnswerFacts,
  ownPictureUrlOf,
  ownPrincipalOf,
  rosterKeyOf,
  rowReflects,
  shellIdentitiesOf,
} from './own-identity';
import type { MeAnswerFacts } from './own-identity';
import type {
  EditorController,
  EditorSnapshot,
  External,
  RejectNotice,
  Selection,
} from './controller';
import type { EditSearch } from '../page-parts/edit-search';
import { partitionRoster } from './client-ids';
import { leaveListeners } from './leave-warning';
import { refusedText } from './refused-write';
import { SessionBridge, ShellBridge, isPrerendering, whenShown } from './shell-bridge';

/* the route's own CSS travels with the editor since round four day 2 (the banners, the owner
   markers, the twin overlay, the conflict card): a document that never mounts the editor never
   loads it (gslides-parity SPEC-4 0.44) */
import './edit-page.css';

/** How long one listing of the store stands in for the next one (EditorRoot listDecks). */
export const DECK_LIST_TTL_MS = 20_000;
type DeckListing = Awaited<ReturnType<EditorBackend['listDecks']>>;
let deckListCache: { at: number; rows: Promise<DeckListing> } | null = null;
/**
 * The store's listing, one in flight at a time and reused for DECK_LIST_TTL_MS: the File menu's
 * open warms it and the Open and Import slides dialogs read the same promise, so a dialog opened
 * seconds after the menu has its rows at once. A listing that fails is not kept.
 */
/**
 * This browser's Recent mirror as the dialogs' rows (docs/archive/rounds/POLISH.md item 75): the mirror's facts
 * stand in for the head's (one section when the slide count is known, the open's time as the
 * update's), so a deck made a moment ago is in File > Open and Import slides before the blob
 * tier's listing holds it.
 */
function recentDeckRows(): DeckHeadRow[] {
  return readRecent().map((entry) => ({
    id: entry.id,
    title: entry.title,
    slides: entry.slides ?? 0,
    sections: entry.slides === undefined ? 0 : 1,
    revision: entry.revision,
    updatedAt: entry.at,
    createdAt: entry.at,
  }));
}

function listDecksCached(): Promise<DeckListing> {
  const now = Date.now();
  if (deckListCache !== null && now - deckListCache.at < DECK_LIST_TTL_MS)
    return deckListCache.rows;
  const rows = editorBackend().listDecks();
  deckListCache = { at: now, rows };
  rows.catch(() => {
    if (deckListCache?.rows === rows) deckListCache = null;
  });
  return rows;
}

// The editor page, moved verbatim from routes/edit.$deckId.tsx in the round four split
// (gslides-parity SPEC-4 0.44; PP 7 row 1). The route imports EditorRoot inside its component so
// the editor's graph leaves the entry; the controller is ./controller.tsx (B4's from merge 1)
// and the shell glue ./shell-bridge.tsx.

const MODES: readonly ShellMode[] = ['slide', 'grid', 'book'];

/**
 * The author of a browser session before the server has named one (a draft with no identity in
 * its payload): the round one word. Since round three the author is derived from the session on
 * the server (gslides-parity SPEC-3 0.17) and the page shows the identity the payload carries;
 * `?author=` in the address is accepted and ignored.
 */
const DEFAULT_AUTHOR = 'studio';

/** The author a page writes as, from the identity the server derived (SPEC-3 0.17, 7.8). */
export function authorOfIdentity(identity: EditorIdentity | undefined): Author {
  if (identity === undefined) return parseAuthor(DEFAULT_AUTHOR);
  return {
    kind: identity.kind === 'agent' ? 'agent' : 'human',
    name: identity.name ?? identity.label,
    principalId: identity.principalId,
  };
}

/** The dither preview worker of the inspector's Dither section (SPEC 6.5; workers/dither.worker.ts). */
const createDitherWorker = (): DitherWorkerLike =>
  new Worker(new URL('../workers/dither.worker.ts', import.meta.url), {
    type: 'module',
  }) as DitherWorkerLike;

/** The card's anchor as the server stores it (SPEC-3 5.1): the quote of a text anchor is filled by the server when empty. */
function anchorOfView(view: CommentAnchorView): CommentAnchor {
  const slideId = view.slideId ?? '';
  const blockId = view.blockId ?? '';
  switch (view.kind) {
    case 'deck':
      return { kind: 'deck' };
    case 'slide':
      return { kind: 'slide', slideId };
    case 'notes':
      return { kind: 'notes', slideId };
    case 'block':
      return { kind: 'block', slideId, blockId };
    case 'cell':
      return {
        kind: 'cell',
        slideId,
        blockId,
        cell: [view.cell?.row ?? 0, view.cell?.column ?? 0],
      };
    case 'text':
      return {
        kind: 'text',
        slideId,
        blockId,
        path: view.path ?? '/text',
        range: view.range ?? [0, 0],
        quoted: view.quote ?? '',
      };
  }
}

/** The card's body as the server stores it (SPEC-3 5.4): mention ids become principal or invitation mentions in token order. */
function bodyOfInput(body: CommentBodyInput): CommentBody {
  return {
    text: body.text,
    mentions: (body.mentions ?? []).map((id) =>
      PRINCIPAL_ID_PATTERN.test(id)
        ? { kind: 'principal' as const, principalId: id }
        : { kind: 'invite' as const, inviteId: id },
    ),
  };
}

/** The address the sign in mail's link and the social callbacks return to: this deck, no token. */
function signInReturnAddress(): string {
  return `${window.location.origin}${window.location.pathname}${window.location.search}`;
}

/**
 * Where a provider or the mail's link lands when the sign in fails: the sign in page with this
 * deck as its return path (docs/POLISH-2.md C14), so Cancel at Google comes back to a sentence
 * and Try Again instead of the library's error route.
 */
function signInErrorAddress(): string {
  return `${window.location.origin}${errorCallbackURL(`${window.location.pathname}${window.location.search}`)}`;
}

function toSections(
  deck: ViewerDeck,
  findings: readonly Finding[],
  leases: readonly Lease[],
  author: Author,
): readonly ShellSection[] {
  const byId = new Map(deck.slides.map((slide) => [slide.id, slide]));
  return deck.sections.map((section) => ({
    id: section.id,
    label: section.name,
    items: section.slideIds.flatMap((id): ShellItem[] => {
      const slide = byId.get(id);
      if (!slide) return [];
      const mine = findings.filter((finding) => finding.slideId === id);
      const leased = leases.some(
        (lease) => lease.slideId === id && !sameAuthor(lease.holder, author),
      );
      return [
        {
          id: slide.id,
          n: pad2(slide.n),
          title: trimTitle(slide.title),
          kind: slide.kind,
          html: slide.html,
          ...(slide.shot ? { shot: slide.shot } : {}),
          lint: {
            s3: mine.filter((finding) => finding.severity === 3).length,
            s2: mine.filter((finding) => finding.severity === 2).length,
          },
          ...(leased ? { leased: true } : {}),
        },
      ];
    }),
  }));
}

/** The route's selection as the stage Editor's: a block, or the run being edited inside it. */
function toStageSelection(selection: Selection | null, slideId: string): StageSelection {
  if (!selection || selection.slideId !== slideId) return null;
  return selection.pointer !== undefined
    ? { kind: 'run', blockId: selection.blockId, pointer: selection.pointer }
    : { kind: 'block', blockId: selection.blockId };
}

function fromStageSelection(selection: StageSelection, slideId: string): Selection | null {
  if (selection === null) return null;
  return selection.kind === 'run'
    ? { slideId, blockId: selection.blockId, pointer: selection.pointer }
    : { slideId, blockId: selection.blockId };
}

/**
 * The route's selection in the shell's words (gslides-parity SPEC 3.2 to 3.8; SPEC-2 seams): the
 * block, whether the caret is in one of its runs, the table cell or the list item the run pointer
 * names, and the canvas facts the stage reads about the selection (`menuSelection()`, B4): the
 * selected ids, the shared group, the caret's marks and range, whether every block carries a pos,
 * whether the slide is a canvas, a covering picture, an edited picture, a nested block.
 */
function toShellSelection(
  selection: Selection | null,
  facts: EditorMenuSelection | null,
): EditorSelection | null {
  if (selection === null) return null;
  const pointer = selection.pointer;
  const cell = pointer === undefined ? null : cellPointer(pointer);
  const item = pointer === undefined ? null : listItemPointer(pointer);
  const base: EditorSelection = {
    blockId: selection.blockId,
    text: pointer !== undefined,
    ...(cell === null ? {} : { cell: { row: cell.row, column: cell.col } }),
    ...(item === null ? {} : { listItem: true }),
  };
  if (facts === null || facts.blocks === 0) return base;
  return {
    ...base,
    ...(facts.blockIds.length > 1 ? { blockIds: facts.blockIds } : {}),
    ...(facts.group !== undefined ? { group: facts.group } : {}),
    ...(facts.marks !== undefined ? { marks: facts.marks } : {}),
    ...(facts.range !== undefined ? { range: facts.range } : {}),
    /* the cell range of the selected table (viewer table-range.ts; docs/archive/rounds/RETURN.md 2.4): the
       Merge cells rows and the table plans read it as `cells` */
    ...(facts.cells !== undefined ? { cells: facts.cells } : {}),
    ...(facts.listLevel !== undefined ? { listLevel: facts.listLevel } : {}),
    imageEdited: facts.imageEdited,
    positioned: facts.positioned,
    coversSheet: facts.coversSheet,
    canvas: facts.canvas,
    nested: !facts.object,
  };
}

/** The plain word of a deleted block for the snackbar (gslides-parity SPEC 13.7: the type, never the id). */
function deletedWord(type: string): string {
  switch (blockFamily(type)) {
    case 'image':
      return 'Image';
    case 'table':
      return 'Table';
    case 'shape':
      return 'Shape';
    case 'line':
      return 'Line';
    case 'text':
      return 'Text box';
    default:
      return 'Object';
  }
}

/**
 * The toolbar's draw tool (the shell's words) as the stage's (Gestures.tsx EditorTool; SPEC-2
 * 6.2): the two types share every kind, so the tool passes through; a shape id the schema does
 * not know falls back to Select rather than arming a tool the stage cannot draw.
 */
function toEditorTool(tool: DrawTool): EditorTool {
  switch (tool.kind) {
    case 'text':
      return { kind: 'text' };
    case 'shape':
      return SHAPE_KINDS.includes(tool.shape) ? { kind: 'shape', shape: tool.shape } : 'select';
    case 'line':
      return { kind: 'line', line: tool.line };
    case 'table':
      return { kind: 'table', columns: tool.columns, rows: tool.rows };
    case 'chart':
      return { kind: 'chart', chart: tool.chart };
    case 'wordArt':
      return { kind: 'wordArt', text: tool.text };
  }
}

function isApple(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
}

/** The region that has focus, for the Edit menu's Cut, Copy, Delete and Duplicate (SPEC 2.2). */
type FocusRegion = 'filmstrip' | 'canvas' | 'notes';

function regionOf(target: EventTarget | null): FocusRegion | null {
  if (!(target instanceof HTMLElement)) return null;
  if (target.closest('.ts-filmstrip')) return 'filmstrip';
  if (target.closest('.ts-notes-slot')) return 'notes';
  if (target.closest('.pt-stagewrap')) return 'canvas';
  return null;
}

/**
 * The Upload tab of Open and Import slides (SPEC 6.5): the bundle route with a ticket from the
 * server function, the zip as the body; answers the new deck's id.
 */
async function uploadBundleFile(file: File): Promise<{ id: string }> {
  const ticket = await editorBackend().bundleUploadTicket();
  if (file.size > ticket.maxBytes) {
    throw new Error(
      `${file.name} is ${file.size} bytes; a bundle is at most ${ticket.maxBytes} bytes`,
    );
  }
  const response = await fetch(new URL(ticket.url, window.location.origin), {
    method: 'POST',
    headers: { 'content-type': 'application/zip', accept: 'application/json' },
    body: file,
  });
  const answer = (await response.json()) as { deckId?: string; error?: { message?: string } };
  if (!response.ok || answer.deckId === undefined) {
    throw new Error(answer.error?.message ?? `The upload answered ${response.status}`);
  }
  return { id: answer.deckId };
}

/** The OS file picker for one picture; `svg` adds the vector type to the chooser. */
function pickPicture(svg: boolean, onFile: (file: File) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  /* the four raster types the hosted intake accepts (docs/archive/rounds/FEATURES.md 4.7, 4.5; audit-logos 4)
     and, since the vector round, svg (docs/archive/rounds/VECTOR.md 4.2, 4.3 item 1): the intake sanitizes it and
     keeps the file as vector; the type is left out while intake.svg.upload is parked (4.8) */
  input.accept = svg
    ? 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg'
    : 'image/png,image/jpeg,image/webp,image/gif';
  input.style.display = 'none';
  input.onchange = () => {
    const file = input.files?.[0];
    input.remove();
    if (file) onFile(file);
  };
  document.body.appendChild(input);
  input.click();
}

type EditorRootProps = {
  payload: EditorDeck;
  search: EditSearch;
  author: Author;
  onSearch: (patch: Partial<EditSearch>) => void;
  onDeckCreated: (deckId: string) => void;
  /** the controller once made, for a route that drives the editor beside the person (/try's runner) */
  onController?: (controller: EditorController) => void;
};

/**
 * The editor page, on /edit/:deckId and on the draft of /new (gslides-parity SPEC 6.1). The
 * chrome's ViewerShell takes the `editor` input, from which it draws the title row, the menu bar,
 * the toolbar with its contextual tail, the filmstrip, the notes pane, the right panel, the bottom
 * bar, the dialogs and the snackbar (EditorShell.tsx); this component supplies the document, the
 * dispatcher and every handler a row needs, and mounts the stage, the slideshow and the canvas
 * menus inside the shell.
 */
/**
 * The facts the Recent record keeps of the open deck (page-parts/recent.ts; gslides-parity SPEC-4
 * 0.29): the title, the appearance, the first slide id, the revision and the slide count, read from
 * the document the editor holds so the /decks Recent row draws the card without the store (with
 * no count the mirror's card read "0 slides").
 */
function openFactsOf(document: EditorDeck['document']): DeckOpenFacts {
  const slideIds = document.deck.sections.flatMap((section) => section.slideIds);
  return {
    title: document.deck.title,
    appearance: deckAppearance(document.deck),
    firstSlide: slideIds[0] ?? null,
    revision: document.deck.revision,
    slides: slideIds.length,
    room: coverRoom(document.deck, document.slides),
  };
}

/** The Slideshow arrow of the title row (TitleRow.tsx): a pointer over it preloads the presenter route. */
const PRESENT_ARROW = '[data-control="present.arrow"]';

export function EditorRoot({
  payload,
  search,
  author,
  onSearch,
  onDeckCreated,
  onController,
}: EditorRootProps) {
  const router = useRouter();
  /* the document's backend (backend.ts): the server's on /new and /edit, the tab's on /try */
  const backend = editorBackend();
  const [controller] = useState(() =>
    createEditorController({
      deckId: payload.deckId,
      author,
      payload,
      onDeckCreated,
      ...(search.comment !== undefined ? { initialThread: search.comment } : {}),
    }),
  );
  /* the controller React kept (a development render makes the initializer's work twice) */
  useLayoutEffect(() => {
    onController?.(controller);
  }, [controller, onController]);
  /* the identity the draft of /new reads after the mount (page-parts/new-page.tsx): the
     controller's own reads take it here and the render below reads it from the payload; on /edit
     the payload carries it from the start and the controller already holds it */
  const ownIdentity = payload.identity;
  useEffect(() => {
    if (ownIdentity !== undefined) controller.adoptIdentity(ownIdentity);
  }, [controller, ownIdentity]);
  const [capabilities, setCapabilities] = useState<ExportCapabilities | null>(null);
  /* View > Mode for an editor (SPEC-3 5.3): Editing or Commenting; Viewing is the `?edit=0` flag */
  const [chosenMode, setChosenMode] = useState<'editing' | 'commenting'>('editing');
  /* Extensions > Agent access: whether the deployment asks for TURBOSLIDE_TOKEN */
  const [tokenRequired, setTokenRequired] = useState(true);
  /* the report card, from the Download dialog's Details link and nowhere else (SPEC 6.7) */
  const [reportOpen, setReportOpen] = useState(false);
  /* the shell's stored settings as it reports them (docs/FOCUS.md 3.1): Tools > Advanced tools
     reaches the palette's Insert group here and the window API through the controller */
  const [shellSettings, setShellSettings] = useState<ShellSettings>({});
  const snap = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );
  const theme = useTheme();
  /* a trashed presentation is read only under its banner (SPEC 6.4); a viewer role too (SPEC-3 6.3) */
  const trashed = isTrashed(snap.document.deck);
  const editing = search.edit !== 0 && !trashed && snap.access.role !== 'viewer';
  const twin = search.twin === 1;
  const lintLayer = search.lint === 1;
  const src = search.src === 1;
  controller.setEditing(editing);

  /* the draft of /new: Not saved yet until the first write has created the deck (SPEC 6.1) */
  const [draft, setDraft] = useState(payload.draft === true);
  /* the stage's imperative surface (null while the stage is not the editor) */
  const [editorHandle, setEditorHandle] = useState<EditorHandle | null>(null);
  /* the toolbar's draw tool; Select between inserts */
  const [tool, setTool] = useState<EditorTool>('select');
  /* the tab title follows the deck's title on both routes (docs/FOCUS.md rank 28: the /new route's
     head is static and a rename left "Untitled presentation" in the tab until a reload; the second
     browser's tab kept the old name after a rename); the route's head sets the same words at the
     first paint and this keeps them true afterwards */
  const deckTitle = snap.document.deck.title;
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const next = `${deckTitle}, editor, Turboslide`;
    if (document.title !== next) document.title = next;
    /* the mirror's card reads the new name too (docs/archive/rounds/POLISH.md item 76): a rename in the title
       field or through File > Rename reaches /decks before the listing catches up */
    if (!draft && backend.recordsRecent) updateDeckFacts(snap.deckId, { title: deckTitle });
  }, [deckTitle, draft, snap.deckId, backend]);
  /* the caret's marks and range inside a run (the toolbar's pressed state and Format options' Text
     colour), reported by the stage; a state so the shell re-reads the selection facts on change */
  const [caret, setCaret] = useState<CaretInfo | null>(null);
  useEffect(() => {
    controller.noteInlineSession(caret !== null);
  }, [controller, caret]);
  /* the stage's selection beyond the anchor (B4's onMultiSelectionChange): a Shift click, a
     marquee or Select all changes it while the route's selection keeps the anchor, so it is a
     change signal of its own for the facts the menus read */
  const [multiSelection, setMultiSelection] = useState<readonly string[]>([]);
  /* the filmstrip's and the grid's multi-selection */
  const [selectedSlideIds, setSelectedSlideIds] = useState<string[]>([]);
  /* the region that last took focus */
  const [region, setRegion] = useState<FocusRegion | null>(null);
  /* the notes pane's height; 0 hides it (SPEC 8) */
  const [notesHeight, setNotesHeight] = useState<number>(NOTES_DEFAULT_HEIGHT);
  const clipboardKind = useSyncExternalStore(
    clipboardStore.subscribe,
    clipboardStore.kind,
    () => 'empty' as const,
  );
  /* the shell's snackbar with an action and its runItem, captured by ShellBridge inside the shell */
  const shellApi = useRef<EditorShellState | null>(null);

  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  const handleRef = useRef(editorHandle);
  handleRef.current = editorHandle;

  useMountEffect(() => {
    if (search.theme) applyTheme(search.theme);
    const stopBridge = installThemeBridge();
    // a /new document Chrome prerenders from /home's speculation rules (gslides-parity SPEC-4
    // 0.42) renders but must not attach: the room stream starts when the page is shown
    // (prerenderingchange); a document that is not prerendering starts at once
    const stopWaiting = whenShown(() => controller.start());
    if (payload.draft !== true && backend.recordsRecent)
      recordDeckOpened(payload.deckId, openFactsOf(payload.document));
    // the presenter's chunks are in the browser's cache before window.open (SPEC-4 0.36; PP 3.7):
    // the arrow is the chrome's, so the pointer is read at the document and the route prefetched
    // once per page (the new window loads its document, and its scripts come from the cache)
    let presenterPreloaded = false;
    const onPointerOver = (event: PointerEvent) => {
      if (presenterPreloaded || isPrerendering()) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest(PRESENT_ARROW) === null) return;
      presenterPreloaded = true;
      router.prefetch(`/present/${encodeURIComponent(payload.deckId)}`);
    };
    document.addEventListener('pointerover', onPointerOver, { passive: true });
    backend
      .exportCapabilities()
      .then((caps) => {
        controller.setExportSync(caps.sync, caps.batchSize);
        setCapabilities(caps);
      })
      .catch((error: unknown) => controller.say(`Export: ${errorMessage(error)}`));
    backend
      .connectFacts()
      .then((facts) => setTokenRequired(facts.tokenRequired))
      .catch(() => undefined);
    /* the first write of a draft created the deck: the save words change and Recent counts it */
    const onCreated = (event: Event) => {
      const detail = (event as CustomEvent<DeckCreatedDetail>).detail;
      if (detail.deckId !== payload.deckId) return;
      setDraft(false);
      /* the general link minted with the record, remembered under its id (b7.md FR1), so the
         Share dialog's field holds the address at its first open and Copy link copies it */
      if (detail.link !== undefined)
        rememberLinkUrl(
          detail.deckId,
          detail.link.id,
          `${window.location.origin}/s/${detail.link.token}`,
        );
      if (backend.recordsRecent)
        recordDeckOpened(detail.deckId, {
          ...openFactsOf(controller.getSnapshot().document),
          revision: detail.revision,
        });
    };
    window.addEventListener(DECK_CREATED_EVENT, onCreated);
    /* which region has focus (the menus, the toolbar and the dialogs leave it as it was) */
    const onFocus = (event: FocusEvent) => {
      const next = regionOf(event.target);
      if (next !== null) setRegion(next);
    };
    document.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener(DECK_CREATED_EVENT, onCreated);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('pointerover', onPointerOver);
      stopWaiting();
      stopBridge();
      controller.stop();
    };
  });
  /* an error the address carries (`?error=account_not_linked`, `state_mismatch`; a magic link
     or a provider that named this deck as its error address before polish two): the sign in
     window opens in the matching error state with its sentence and Try Again (docs/POLISH-2.md
     4.3), and the parameter leaves the address, so the next sign in's return address does not
     carry it. The route's search validator never reads the key, so the location alone carries
     it; the shell's API is the bridge's, set once the shell has mounted */
  useMountEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reason = params.get('error');
    if (reason === null) return;
    if (holdSignInError(reason) !== null) {
      let tries = 0;
      const open = () => {
        if (shellApi.current !== null) shellApi.current.openDialog('signIn');
        else if ((tries += 1) < 300) window.setTimeout(open, 100);
      };
      open();
    }
    params.delete('error');
    const search = params.toString();
    replaceAddress(
      `${window.location.pathname}${search === '' ? '' : `?${search}`}${window.location.hash}`,
    );
  });

  const viewerDeck = useMemo(
    () => toViewerDeck(snap, draft),
    [snap.document, snap.html, snap.deckId, draft],
  );
  const findings = useMemo(() => controller.allFindings(), [controller, snap.document]);
  const sections = useMemo(
    () => toSections(viewerDeck, findings, snap.leases, author),
    [viewerDeck, findings, snap.leases, author],
  );
  const activeFindings = useMemo(
    () => findings.filter((finding) => finding.slideId === snap.activeSlide),
    [findings, snap.activeSlide],
  );
  const { deck } = snap.document;
  const deckId = snap.deckId;
  const assetBase = backend.assetBase(deckId);
  const slide = snap.document.slides[snap.activeSlide];
  /* the window stands in the room of the slide on the stage (docs/redesign/WASH.md 2) */
  const cover = coverRoom(deck, snap.document.slides);
  useRoom(deckId, roomOfSlide(deck, slide), cover);
  /* the deck list draws the deck in its cover's room, so a new background moves the record too */
  const { h: coverH, c: coverC } = cover;
  useEffect(() => {
    if (!draft && backend.recordsRecent)
      updateDeckFacts(deckId, { room: { h: coverH, c: coverC } });
  }, [backend, draft, deckId, coverH, coverC]);
  /* the revision every chrome write bases on: the one the controller reports and checks against
     (`reportedRevision`, SPEC-3 3.10), never the document's alone. On the blob tier an ops POST
     answer moves the confirmed revision at once while the document's moves with the checkpoint
     frame from the stream's instance, seconds later; a write based on the document's in that
     window was refused as stale by the tab itself (hotfix 2 cause A5). */
  const revision = Math.max(deck.revision, snap.serverRevision);
  const selection =
    snap.selection && snap.selection.slideId === snap.activeSlide ? snap.selection : null;

  /* the refusal card's gate (docs/archive/rounds/FEATURES.md 2.2 rank 8; audit-objects 7): a write the room
     refused as invalid with no typed text behind it came from a chrome control (Bold on a table
     wrote `/typography` and the schema refused it), and the seller reads one sentence in the
     snackbar instead of the card with the schema's pointer; the card stays for a conflict and for
     a refused write that carries text to keep, which is the agent transport's and a collaborator's
     case. Each notice is said once and dismissed. */
  const conflicts = snap.rejects.filter((notice) => !isControlRefusal(notice, snap.document));
  const refusedByControl = snap.rejects.filter((notice) => isControlRefusal(notice, snap.document));
  const refusalsSaid = useRef(new Set<string>());
  useEffect(() => {
    for (const notice of refusedByControl) {
      if (refusalsSaid.current.has(notice.opId)) continue;
      refusalsSaid.current.add(notice.opId);
      controller.say(CONTROL_REFUSED);
      controller.dismissReject(notice.opId);
    }
  }, [refusedByControl, controller]);

  /* the save words answer the save queue alone (docs/archive/rounds/POLISH.md item 100; SPEC-3 3.6): Saving…
     while anything is pending or retained or a server side write (an upload) runs, the retry
     word while the client is sending a write again after a failed POST or a 5xx, Offline from
     the browser's own word; a reject notice is the card's or the snackbar's and never touches the
     save state (audit-collab item 3: the row read "Couldn't save, retrying" for minutes while
     nothing retried) */
  const status: SaveState =
    snap.sync?.resending === true
      ? 'conflict'
      : snap.sync?.offline === true
        ? 'unsaved'
        : snap.pending + snap.serverWrites > 0
          ? 'unsaved'
          : 'saved';
  /* the caller's standing, from the loader and again on every access event of the stream */
  const roleOf = snap.access.role ?? undefined;
  const roleCapabilities = snap.access.capabilities;
  const overCeiling = snap.sync?.overCeiling === true;
  /* the role shaped editor (SPEC-3 6.3, 0.9): a viewer and a tab over the editing ceiling open in
     Viewing mode, a commenter in Commenting mode; an editor's mode is the chrome's own setting */
  const forcedMode: EditorMode | undefined =
    roleOf === 'viewer' || overCeiling
      ? 'viewing'
      : roleOf === 'commenter'
        ? 'commenting'
        : undefined;
  /* View > Mode as the shell shows it (SPEC-3 5.3): the role's mode, else Viewing under the
     round one flag, else the editor's own choice; the root's data-edit-mode gates the stage */
  const effectiveMode: EditorMode = forcedMode ?? (editing ? chosenMode : 'viewing');
  const canWrite = effectiveMode === 'editing';
  /* View > Mode's rows (EditorHandle.setMode): Viewing is the address's flag, so a reload keeps
     it; Commenting is this page's state; a change never remounts the editor (VERIFICATION-3
     finding 2) */
  const setChromeMode = (mode: EditorMode): void => {
    if (mode === 'viewing') {
      setChosenMode('editing');
      if (search.edit !== 0) onSearch({ edit: 0 });
      return;
    }
    setChosenMode(mode);
    if (search.edit === 0) onSearch({ edit: undefined });
  };
  /* the leave warning while operations are pending (SPEC-3 0.7, 3.6; none on the tab backend),
     the held bursts written and the presence leave on the way out (hotfix 2 cause B1), and the
     reload of a page restored from the browser's cache: leave-warning.ts leaveListeners */
  useEffect(() => {
    const listeners = leaveListeners(controller, backend);
    window.addEventListener('beforeunload', listeners.beforeunload);
    window.addEventListener('pagehide', listeners.pagehide);
    window.addEventListener('pageshow', listeners.pageshow);
    document.addEventListener('visibilitychange', listeners.visibilitychange);
    return () => {
      window.removeEventListener('beforeunload', listeners.beforeunload);
      window.removeEventListener('pagehide', listeners.pagehide);
      window.removeEventListener('pageshow', listeners.pageshow);
      document.removeEventListener('visibilitychange', listeners.visibilitychange);
    };
  }, [controller, backend]);
  /* the tab's presence (SPEC-3 3.8; docs/REALTIME.md 3.4, 3.5): the slide, the selection and the
     caret, coalesced by the room client. The caret carries `seq`, the room client's stream
     position when this state was taken, read through a ref so a position that moves under a
     standing caret posts nothing: the receiver moves the offset past the entries that landed
     after `seq` (the caret transform; audit-people.md defect 4) */
  const presenceSeqRef = useRef(0);
  presenceSeqRef.current = snap.sync?.seq ?? 0;
  useEffect(() => {
    const blockIds =
      selection === null
        ? []
        : [selection.blockId, ...multiSelection.filter((id) => id !== selection.blockId)];
    controller.reportPresence({
      slideId: snap.activeSlide,
      selection: {
        blockIds: blockIds.slice(0, 64),
        ...(selection !== null && selection.pointer !== undefined && caret !== null
          ? {
              caret: {
                blockId: selection.blockId,
                path: `/${selection.pointer}`,
                range: caret.range,
                seq: presenceSeqRef.current,
              },
            }
          : {}),
      },
      presenting: snap.view.present,
    });
  }, [controller, snap.activeSlide, selection, multiSelection, caret, snap.view.present]);
  /* the pointer (REALTIME.md 3.5; Google's rule, audit-people.md section 2): sampled from the
     stage's pointer moves in sheet units once per presence batch while View > Live pointers >
     Show my pointer is on and the tab may edit; outside the sheet, or when the switch goes off,
     the field leaves the state. The room client coalesces the samples by replacement and the
     server keeps the pointer for owners and editors among the first twenty clients */
  const publishPointer = snap.pointerOn && canWrite;
  useEffect(() => {
    if (!publishPointer) {
      controller.reportPresence({ pointer: undefined });
      return;
    }
    let timer: number | undefined;
    let latest: { x: number; y: number } | null | undefined;
    const sheetOf = (): HTMLElement | null =>
      document.querySelector<HTMLElement>('.ts-stagewrap.ts-editor .pt-slide:not(.is-leaving)');
    const flush = (): void => {
      timer = undefined;
      if (latest === undefined) return;
      controller.reportPresence({ pointer: latest ?? undefined });
      latest = undefined;
    };
    const schedule = (): void => {
      if (timer === undefined) timer = window.setTimeout(flush, PRESENCE_BATCH_MS);
    };
    const sample = (event: PointerEvent): void => {
      const sheet = sheetOf();
      if (sheet === null) return;
      const rect = sheet.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = ((event.clientX - rect.left) / rect.width) * SHEET_WIDTH;
      const y = ((event.clientY - rect.top) / rect.height) * SHEET_HEIGHT;
      const inside = x >= 0 && x <= SHEET_WIDTH && y >= 0 && y <= SHEET_HEIGHT;
      latest = inside ? { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 } : null;
      schedule();
    };
    const leave = (): void => {
      latest = null;
      schedule();
    };
    document.addEventListener('pointermove', sample, { passive: true });
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      document.removeEventListener('pointermove', sample);
      document.documentElement.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
      if (timer !== undefined) window.clearTimeout(timer);
      controller.reportPresence({ pointer: undefined });
    };
  }, [controller, publishPointer]);
  const now = new Date().toISOString();
  const ownClientId = snap.sync?.clientId ?? null;
  const rosterRows = useMemo(
    () => snap.roster.map((entry) => participantOf(entry, now)),
    [snap.roster],
  );
  /* this tab is every id it was issued (hotfix 2 cause B3), so a roster row of its earlier id after
     a reload or a remount is never a chip, a mark, an outline, a caret or a roster row */
  const { self: ownRow, others: otherRows } = useMemo(
    () => partitionRoster(rosterRows, new Set(snap.ownClientIds), ownClientId),
    [rosterRows, snap.ownClientIds, ownClientId],
  );
  /* the last answer of Change name or Change avatar, with the own row's key at the moment it
     arrived; read by the account block below (docs/archive/rounds/PEOPLE.md 3.11; own-identity.ts) */
  const [me, setMe] = useState<{ facts: MeAnswerFacts; rosterKey: string } | null>(null);
  /* the choice the last answer carried: the roster never carries it, so it outlives the overlay */
  const [chosenAvatar, setChosenAvatar] = useState<AvatarChoiceView | null | undefined>(undefined);
  const ownRowRef = useRef<PresenceParticipant | null>(null);
  ownRowRef.current = ownRow;
  /* the "(2)" suffix of a colliding label reaches the roster rows and the chip tooltips through
     the merged map (docs/archive/rounds/PEOPLE.md 3.17, default 4; the row people.labels-disambiguated): the
     map's text replaces the row's own, the row's live facts stay */
  const suffixed = controller.identities();
  const withText = (row: PresenceParticipant): PresenceParticipant => {
    const view = suffixed[row.principalId];
    if (view === undefined) return row;
    return { ...row, label: view.label, ...(view.name !== undefined ? { name: view.name } : {}) };
  };
  const presence: EditorPresence = {
    ...(ownRow !== null ? { self: withText(ownRow) } : {}),
    others: otherRows.map(withText),
    cap: 20,
    /* View > Live pointers > Show collaborator pointers (SPEC-3 4.6): the controller's setting */
    pointersVisible: snap.pointersVisible,
    pointerMine: snap.pointerOn,
    following: snap.following,
    showNames: snap.access.record?.settings.showNamesToLinkVisitors ?? false,
    ...(payload.room !== undefined ? { tier: payload.room.tier } : {}),
    onFollow: (clientId) => controller.followClient(clientId),
    onUnfollow: () => controller.unfollow(),
    onGoTo: (clientId) => controller.goToClient(clientId),
    onPointer: (on) => controller.setPointerOn(on),
    onPointerOthers: (on) => controller.setPointersVisible(on),
  };
  const sync: EditorSync = {
    seq: snap.sync?.seq ?? payload.room?.seq ?? 0,
    revision: snap.serverRevision,
    pending: snap.sync?.pending ?? snap.pending,
    retained: snap.sync?.retained ?? 0,
    tier: snap.sync?.tier ?? payload.room?.tier ?? 'memory',
    /* the wire's kind from the room client (`ws` on the do tier's socket, docs/CLOUDFLARE.md 3.6.3; build/r2.md R2-C7) */
    transport: snap.sync?.transport ?? 'none',
    connected: snap.sync?.connected ?? false,
    offline: snap.sync?.offline ?? false,
    storeDegraded: snap.sync?.storeDegraded ?? false,
    streamDown: snap.sync?.streamDown ?? false,
    ...(snap.persisted !== null
      ? {
          persisted: {
            count: snap.persisted.count,
            ...(snap.persisted.apply === undefined
              ? {}
              : { onApply: () => void snap.persisted?.apply?.() }),
            onDiscard: () => void snap.persisted?.discard(),
            /* a queue older than 24 hours is offered as text (HR-RC#5c): its date, and Copy Text
               copies what it holds the way the reject card's Copy text does */
            ...(snap.persisted.savedAt === undefined
              ? {}
              : {
                  savedAt: snap.persisted.savedAt,
                  onCopy: () => {
                    const text = refusedText(snap.persisted?.mutations ?? []);
                    void navigator.clipboard?.writeText(text).catch(() => undefined);
                  },
                }),
          },
        }
      : {}),
  };
  /* the caller as every own surface reads it (docs/archive/rounds/PEOPLE.md 3.11): the payload's identity with
     the server's mark and choice (write.ts EditorIdentity, build/b3.md R1), under the roster's
     own row while the room holds one, under the answer of Change name or Change avatar until the
     room's own row moves past the state it held when the answer arrived */
  const payloadIdentity: IdentityView = {
    ...identityView(payload.identity, author),
    ...(payload.identity?.mark !== undefined ? { mark: payload.identity.mark } : {}),
  };
  /* the answer's overlay stands until the room's own row carries what the answer said (the
     name, the mark), not until the row's key moves: on the blob tier the row's mark moves on
     presence ticks with no identity change (own-identity.ts rowReflects says how the chip fell
     back to the stale row) */
  const overlay = me !== null && !rowReflects(me.facts, ownRow) ? me.facts : null;
  const principal = ownPrincipalOf(payloadIdentity, ownRow, overlay);
  /* the builder starts from the choice (docs/archive/rounds/PEOPLE.md 3.11): the last answer's, else the room's
     own row's variant when it differs from the payload's (after a reload within the room's 5 s
     identity cache the payload carries the old choice on the blob tier while the row already draws
     the new mark; the integrator's preview readings of people.own-chip-follows-avatar), else the
     payload's; the row carries no salt, so a rerolled glyph or dither starts from its first */
  const payloadAvatar: AvatarChoiceView | undefined = payload.identity?.avatar ?? undefined;
  const rowMark = ownRow?.mark;
  const rowAvatar: AvatarChoiceView | undefined =
    rowMark !== undefined &&
    rowMark.variant !== 'agent' &&
    payloadAvatar !== undefined &&
    rowMark.variant !== payloadAvatar.variant
      ? {
          variant: rowMark.variant,
          ...(rowMark.variant === 'initials' && rowMark.initials
            ? { initials: rowMark.initials }
            : {}),
          ...(rowMark.variant === 'picture' && rowMark.pictureUrl
            ? { url: rowMark.pictureUrl }
            : {}),
        }
      : undefined;
  const avatarChoice: AvatarChoiceView | undefined =
    chosenAvatar !== undefined ? (chosenAvatar ?? undefined) : (rowAvatar ?? payloadAvatar);
  const pictureUrl = ownPictureUrlOf(avatarChoice, principal.mark);
  /* the answer of a write is the newest fact: written back into the account and the room asked
     to re-read the identity, so the own chip changes with no reload and the other browsers'
     chips inside the matrix's 5 s (b1.md R18; docs/archive/rounds/PEOPLE.md 3.11) */
  const takeAnswer = (answer: unknown): unknown => {
    const facts = meAnswerFacts(answer);
    setMe({ facts, rosterKey: rosterKeyOf(ownRowRef.current) });
    if (facts.avatar !== undefined) setChosenAvatar(facts.avatar);
    /* the window API's state reads the answer too until the room's own row carries it */
    controller.noteOwnAnswer(facts);
    controller.refreshPresence();
    return answer;
  };
  /* the deployment's sign in facts (SPEC-3 7.3): the row exists when a database is configured;
     the dialog's exchanges run over better-auth's own routes and the page reloads with the
     account's identity once one lands (B2 R19; VERIFICATION-3 finding 9) */
  const auth = payload.auth;
  /* one helper for the two social providers (docs/REALTIME.md 4.1; design-google-login.md 4.2):
     the library answers the provider's URL and the browser leaves for it; the person returns to
     this deck (signInReturnAddress) and the page reloads with the account's identity; a refusal
     before the hand off rejects, and the sign in window says it under the provider's row
     (docs/POLISH-2.md 4.3) */
  const socialSignIn = (provider: 'github' | 'google'): Promise<void> =>
    backend
      .authPost('sign-in/social', {
        provider,
        callbackURL: signInReturnAddress(),
        errorCallbackURL: signInErrorAddress(),
      })
      .then((answer) => {
        const url = (answer as { url?: string } | null)?.url;
        /* the window says a refusal under the provider's row (the plate's request-failed line) */
        if (typeof url !== 'string') throw new Error('Sign in did not complete.');
        window.location.assign(url);
      });
  const account: EditorAccount = {
    principal,
    signedIn: payload.identity?.kind === 'account',
    /* Sign In is drawn where a method can complete (docs/NEXT.md 3.2 H4; docs/POLISH-2.md 6.6,
       accounts.sign-in-fits): a database with no Google, GitHub or mail sender offers none */
    signInAvailable:
      (auth?.signIn ?? false) &&
      (auth?.google === true || auth?.github === true || auth?.email === true),
    githubAvailable: auth?.github ?? false,
    googleAvailable: auth?.google ?? false,
    ...(avatarChoice !== undefined ? { avatar: avatarChoice } : {}),
    ...(pictureUrl !== undefined ? { pictureUrl } : {}),
    namePrompt: {
      open: snap.namePrompt,
      /* a name the person chose alone, never the generated label or the fallback author
         "studio" (B1's R13, docs/archive/rounds/POLISH.md item 63): the prompt opens empty otherwise */
      prefilled: payload.identity?.name ?? '',
    },
    onNamePrompt: (open) => controller.promptName(open),
    setName: (name) => controller.invoke('account.setName', { name }).then(takeAnswer),
    /* the picture travels as the data URL the builder encoded (docs/archive/rounds/PEOPLE.md 4.1); the salt as
       the number the server stores */
    setAvatar: (choice) =>
      controller
        .invoke('account.setAvatar', {
          variant: choice.variant,
          ...(choice.initials !== undefined ? { initials: choice.initials } : {}),
          ...(choice.salt !== undefined ? { salt: choice.salt } : {}),
          ...(choice.picture !== undefined ? { picture: choice.picture } : {}),
        })
        .then(takeAnswer),
    forget: () => controller.invoke('account.forget', {}),
    ...(auth?.email === true
      ? {
          requestCode: (email) =>
            backend.authPost('sign-in/magic-link', {
              email,
              callbackURL: signInReturnAddress(),
              errorCallbackURL: signInErrorAddress(),
            }),
          verifyCode: async (email, code) => {
            await backend.authPost('sign-in/email-otp', { email, otp: code });
            window.location.reload();
          },
        }
      : {}),
    ...(auth?.github === true ? { github: () => socialSignIn('github') } : {}),
    ...(auth?.google === true ? { google: () => socialSignIn('google') } : {}),
    ...(payload.identity?.kind === 'account'
      ? {
          signOut: async (sessionId) => {
            if (sessionId === undefined) {
              /* this browser's own session through the action, which ends it and mints a
                 fresh anonymous cookie in the same answer (docs/NEXT.md 3.2 H3; audit-auth
                 findings 2 and 3), then the page loads again as the new visitor. The action
                 names its session (`sessionId` or `all`), so the current one is read first. An
                 unsaved draft has no stored deck for the window transport to run on, so there
                 the library's own route ends the session and the anonymous cookie stays (A1a,
                 NEXT.md 4.3.2) */
              try {
                const listed = (await controller.invoke('account.sessions', {})) as {
                  sessions?: { id: string; current: boolean }[];
                };
                const current = listed.sessions?.find((session) => session.current)?.id;
                if (current === undefined) throw new RangeError('no current session');
                await controller.invoke('account.signOut', { sessionId: current });
              } catch {
                await backend.authPost('sign-out', {});
              }
              window.location.reload();
              return null;
            }
            return controller.invoke(
              'account.signOut',
              sessionId === 'all' ? { all: true } : { sessionId },
            );
          },
        }
      : {}),
  };
  /* the room's own row moved past the state the answer overlaid: the room is the source again */
  useEffect(() => {
    if (me !== null && rowReflects(me.facts, ownRow)) setMe(null);
  }, [me, ownRow]);
  /* the resolved identities of the stored surfaces (docs/archive/rounds/PEOPLE.md 3.8, 3.10, 3.17; build/b3.md
     R2, R3): the payload's map for the Share dialog's people; for the version rows and the
     roster the controller's merged and disambiguated map (controller.identities(), cached per
     roster, threads and versions and read here on every snapshot), with the payload's map under
     the roster rows and the caller as the fallback should the controller answer none */
  const payloadIdentities = payload.identities;
  const merged = shellIdentitiesOf(
    controller.identities(),
    payloadIdentities,
    rosterRows,
    principal,
  );
  /* the caller's row of the merged map reads the answer's overlay too (ownPrincipalOf), so the
     version rows and the comment rows draw what the own chip draws while the room's own row lags
     the answer (own-identity.ts rowReflects); the row's own mark keeps its self flag */
  const ownView = merged[principal.principalId];
  const identities =
    ownView === undefined
      ? merged
      : {
          ...merged,
          [principal.principalId]: {
            ...ownView,
            ...(principal.name !== undefined ? { name: principal.name } : {}),
            trust: principal.trust,
            ...(principal.mark !== undefined
              ? { mark: { ...principal.mark, self: ownView.mark?.self ?? false } }
              : {}),
          },
        };
  /* a person of the access record as the payload resolved them (name, trust, mark, the email a
     sharer may see), else the view built from the id alone */
  const personOf = (principalId: string, fallback: IdentityView): IdentityView =>
    payloadIdentities?.[principalId] ?? fallback;
  /* the address of a bound grant's holder as the payload resolved it (the view carries it for a
     sharer alone): a bound grant names a principal and no address (the schema names one or the
     other, never both; server/access.ts bindEmailGrants), so the Share row's line under the name
     reads it here (docs/archive/rounds/PEOPLE.md 3.10) */
  const inviteeEmailOf = (principalId: string | null): { email?: string } => {
    const email = principalId === null ? undefined : payloadIdentities?.[principalId]?.email;
    return email === undefined ? {} : { email };
  };
  const record = snap.access.record ?? undefined;
  const access: EditorAccess | undefined =
    record === undefined
      ? undefined
      : {
          revision: record.revision,
          owner:
            record.owner === null
              ? null
              : personOf(record.owner, {
                  principalId: record.owner,
                  label: labelFor(record.owner),
                  trust: record.owner.startsWith('usr_') ? 'verified' : 'label',
                  kind: record.owner.startsWith('usr_') ? 'account' : 'anonymous',
                }),
          pendingOwner:
            record.pendingOwner === null || record.pendingOwner.principalId === null
              ? null
              : personOf(record.pendingOwner.principalId, {
                  principalId: record.pendingOwner.principalId,
                  label: labelFor(record.pendingOwner.principalId),
                  trust: 'verified',
                  kind: 'account',
                }),
          generalAccess: record.generalAccess,
          grants: record.grants.map((grant) => ({
            ...(grant.principalId !== null
              ? {
                  principal: personOf(grant.principalId, {
                    principalId: grant.principalId,
                    label: labelFor(grant.principalId),
                    trust: grant.principalId.startsWith('usr_')
                      ? ('verified' as const)
                      : ('label' as const),
                    kind: grant.principalId.startsWith('usr_')
                      ? ('account' as const)
                      : ('anonymous' as const),
                  }),
                }
              : {}),
            ...(grant.email !== null ? { email: grant.email } : inviteeEmailOf(grant.principalId)),
            role: grant.role,
            invitedAt: grant.invitedAt,
            ...(grant.acceptedAt !== null ? { acceptedAt: grant.acceptedAt } : {}),
            expiresAt: grant.expiresAt,
            status:
              grant.acceptedAt === null
                ? ('pending' as const)
                : grant.expiresAt !== null && Date.parse(grant.expiresAt) < Date.now()
                  ? ('expired' as const)
                  : ('active' as const),
          })),
          links: record.links
            .filter((link) => link.revokedAt === null)
            .map((link) => ({
              id: link.id,
              role: link.role,
              ...(link.label !== undefined ? { label: link.label } : {}),
              createdAt: link.createdAt,
              expiresAt: link.expiresAt,
              revokedAt: link.revokedAt,
              ...(link.useCount !== undefined ? { useCount: link.useCount } : {}),
            })),
          requests: record.requests
            .filter((request) => isRequestPending(request))
            .map((request) => ({
              id: request.id,
              ...(request.principalId !== null
                ? {
                    principal: personOf(request.principalId, {
                      principalId: request.principalId,
                      label: labelFor(request.principalId),
                      trust: 'label' as const,
                      kind: 'anonymous' as const,
                    }),
                  }
                : {}),
              ...(request.email !== null ? { email: request.email } : {}),
              role: request.role,
              ...(request.message !== undefined ? { message: request.message } : {}),
              askedAt: request.askedAt,
            })),
          settings: record.settings,
          published: null,
          // the admin's alone (H3, DATA-V3)
          claimable:
            record.owner === null &&
            payload.identity?.kind === 'account' &&
            payload.via === 'admin',
          ...(payload.via !== undefined ? { via: payload.via } : {}),
        };

  /* the source drawer as a delegating owner (SPEC 6.6, 7.4): Apply from the drawer and
     applySource from an agent run one validator; an action the drawer does not know reaches
     the editor around it */
  const registerOwner = useMemo(
    () =>
      (owner: HTMLElement, api: SourceOwnerApi): (() => void) =>
        registerStudioAutomation(
          {
            owner: 'source-drawer',
            actions: ['source.read', 'source.apply'],
            getSource: api.getSource,
            applySource: async (text) => {
              const checked = controller.assertSource(text);
              /* the drawer replaces the slide it shows, while the editor owner replaces any slide
                 by id: a source naming another slide is refused here, never resolved with nothing
                 written (SPEC 7.4: RangeError for an id the owner does not take) */
              if (checked.id !== api.slideId) {
                throw new RangeError(
                  `The source drawer replaces slide "${api.slideId}", not "${checked.id}"; close the drawer (Tools > Advanced > Show source) to replace another slide through the editor`,
                );
              }
              await api.applySource(text);
            },
            invoke: (action, input) => {
              const editor = studioAutomationForOwner(owner, { excludeOwner: owner });
              if (!editor) throw new Error('The source drawer has no editor to delegate to');
              return editor.invoke(action, input);
            },
            state: () => ({
              deckId: controller.getSnapshot().deckId,
              slideId: controller.getSnapshot().activeSlide,
            }),
          },
          owner,
        ),
    [controller],
  );

  /* the full palette (Tools > Advanced > Run an action): every action with the current facts */
  const paletteEntries = useMemo<readonly PaletteEntry[]>(() => {
    const patch = onSearchRef.current;
    return buildPaletteEntries({
      deck,
      slides: snap.document.slides,
      ...(slide ? { slideId: slide.id } : {}),
      ...(selection ? { blockId: selection.blockId } : {}),
      revision,
      versions: snap.versions,
      view: {
        mode: snap.view.mode,
        theme,
        present: snap.view.present,
        edit: editing,
        twin,
        lint: lintLayer,
        source: src,
      },
      toggles: {
        edit: () => patch({ edit: editing ? 0 : undefined }),
        twin: () => patch({ twin: twin ? undefined : 1 }),
        lint: () => patch({ lint: lintLayer ? undefined : 1 }),
        source: () => patch({ src: src ? undefined : 1 }),
      },
      apple: isApple(),
      advancedTools: shellSettings.advancedTools === true,
    });
  }, [
    deck,
    snap.document.slides,
    slide,
    selection,
    revision,
    snap.versions,
    snap.view,
    theme,
    editing,
    twin,
    lintLayer,
    src,
    shellSettings.advancedTools,
  ]);

  /* the live copy lint of a Text field (SPEC 6.5): the same rules over a draft of the slide */
  const lintText = (text: string, spec: { path: string }): readonly string[] => {
    if (!slide || !selection) return [];
    try {
      const draftDocument = applyMutations(snap.document, [
        {
          op: 'block.set',
          slideId: slide.id,
          blockId: selection.blockId,
          path: spec.path,
          value: text,
        },
      ]).document;
      return lintStatic(draftDocument, { ...lintLists(), slideIds: [slide.id] })
        .filter(
          (finding) => finding.blockId === selection.blockId && finding.rule.startsWith('copy/'),
        )
        .map((finding) => finding.proposal);
    } catch {
      return [];
    }
  };

  const scopeAttr = { [SCOPE_ATTRIBUTE]: `editor:${deckId}` };

  /* navigation for the menu's route effects and the dialogs: a new tab, or a full load of another
     route, in the window the backend names (the page around /try's frame) */
  const go = (path: string, newTab?: boolean): void => backend.openPage(path, newTab);

  /* the Slideshow button's host (SPEC 9.1): the play list's first slide, goto and present as actions */
  const presentHost: PresentHost = {
    deckId,
    firstSlideId: () => unskippedSlideOrder(controller.getSnapshot().document)[0],
    goto: (slideId) => {
      controller.invoke('view.goto', { slideId }).catch(() => undefined);
    },
    present: (on) => {
      controller.invoke('view.present', { on }).catch(() => undefined);
    },
  };

  /*
   * The shell's dispatcher: the controller's, plus two effects an action alone does not carry.
   * Slideshow from the title row or the View menu (view.present on) asks for full screen while the
   * click's gesture is live, as Google does (SPEC 9.1); the same action from the window API or an
   * agent asks for nothing (the browser refuses full screen without a gesture). deck.pack from
   * File > Download > Turboslide bundle downloads the zip through the bundle route's ticket: the
   * page cannot run the CLI's packer.
   */
  const shellDispatch: EditorDispatch = (action, input) => {
    if (action === 'view.present' && (input as { on?: boolean }).on === true) {
      requestPresentFullscreen();
    }
    /* the account menu's Sign out row (docs/NEXT.md 3.2 H3): this browser's sign out in one
       click, the page reloading as a new visitor; a row naming a session or every other session
       (the Profile dialog) runs the action as it is */
    if (action === 'account.signOut' && account.signOut !== undefined) {
      const named = input as { sessionId?: unknown; all?: unknown };
      if (named.sessionId === undefined && named.all === undefined)
        return account.signOut().then(() => ({ signedOut: 1 }));
    }
    if (action === 'account.forget' && shellApi.current) {
      // the own chip's row asks first with ACCOUNT.forgetConfirm (SPEC-3 7.4); Forget in the
      // dialog runs the action through EditorAccount.forget
      shellApi.current.openDialog('forgetBrowser');
      return Promise.resolve({ asked: true });
    }
    if (action === 'deck.pack') {
      /* the bundle is saved from the page's own fetch of the ticket url (controller.tsx
         triggerDownload): a refused ticket rejects with the server's sentence and the shell says
         it instead of "The bundle is at" */
      return backend.bundleDownloadTicket({ deckId }).then(async ({ url }) => {
        const saved = await triggerDownload(url);
        return { path: saved?.name ?? `${deckId}.zip`, url, name: saved?.name };
      });
    }
    return controller.invoke(action, input);
  };

  const shellSay = (text: string, action?: NoticeAction): void => {
    if (shellApi.current) shellApi.current.say(text, action);
    else controller.say(text);
  };

  /* the clipboard handlers of the Edit menu (gslides-parity SPEC 2.2). The canvas's while a block
     or a run is selected there; the slides' while the filmstrip last had focus or nothing is
     selected on the canvas, which is what Google cuts, copies and pastes from the menu with a
     slide card selected (the menu bar takes focus, so the region that last had it decides; the
     filmstrip answers its own keys). The notes textarea keeps the browser's own clipboard, and
     the menu's Delete with no canvas selection runs Delete slide through the plan. */
  const liveSlideIds = (selectedSlideIds.length > 0 ? selectedSlideIds : [snap.activeSlide]).filter(
    (id) => snap.document.slides[id] !== undefined,
  );
  const slideClipboard = region !== 'notes' && (region === 'filmstrip' || selection === null);
  const canvasClipboard = region !== 'filmstrip' && region !== 'notes' && editorHandle !== null;
  const copySlides = async (): Promise<void> => {
    const slides = liveSlideIds.flatMap((id) => {
      const record = snap.document.slides[id];
      return record ? [record] : [];
    });
    if (slides.length === 0) return;
    await clipboardStore.write({
      kind: 'slides',
      deckId,
      slides: JSON.parse(JSON.stringify(slides)) as Slide[],
    });
  };
  /* the selected cards leave in one write of one slide.remove per slide (one revision, one
     history entry, so Edit > Undo brings them all back; gslides-parity SPEC-2 8.6), through the
     editor's commit; Delete says so with Undo, Cut says nothing, as Google's Cut does not (SPEC-2
     0.30) */
  const removeSlides = (ids: readonly string[], options: { quiet?: boolean } = {}): void => {
    const ordered = slideOrder(snap.document).filter((id) => ids.includes(id));
    if (ordered.length === 0) return;
    void controller
      .commit(
        ordered.map((id) => ({ op: 'slide.remove' as const, slideId: id })),
        'slide.remove',
      )
      .catch((error: unknown) => shellSay(errorMessage(error)));
    if (options.quiet === true) return;
    const count = ordered.length;
    shellSay(count === 1 ? SNACKBARS.slideDeleted : SNACKBARS.slidesDeleted(count), {
      label: SNACKBARS.undo,
      run: () => void controller.undo(),
    });
  };
  /* slides after the last selected card (slide.import when they come from another deck, so the
     assets travel); anything else is the canvas's paste onto the current slide */
  const pasteSlidesOrCanvas = async (plain: boolean): Promise<void> => {
    const clip = await clipboardStore.read();
    if (clip === null) return;
    if (clip.kind !== 'slides') {
      await editorHandle?.paste({ plain });
      return;
    }
    const after = liveSlideIds[liveSlideIds.length - 1] ?? snap.activeSlide;
    if (clip.deckId !== deckId && clip.deckId !== '') {
      await shellDispatch('slide.import', {
        sourceDeckId: clip.deckId,
        slideIds: clip.slides.map((row) => row.id),
        ...(after !== '' ? { after } : {}),
        baseRevision: revision,
      });
      return;
    }
    let base = revision;
    for (const input of pastedSlideInserts(
      snap.document.deck,
      clip,
      after === '' ? undefined : after,
    )) {
      void shellDispatch('slide.insert', { ...input, baseRevision: base }).catch((error: unknown) =>
        shellSay(errorMessage(error)),
      );
      base += 1;
    }
  };
  const clipboard: EditorClipboard = {
    kind: clipboardKind,
    ...(slideClipboard
      ? {
          cut: () => void copySlides().then(() => removeSlides(liveSlideIds, { quiet: true })),
          copy: () => void copySlides(),
          paste: () =>
            void pasteSlidesOrCanvas(false).catch((e: unknown) => shellSay(errorMessage(e))),
          pasteWithoutFormatting: () =>
            void pasteSlidesOrCanvas(true).catch((e: unknown) => shellSay(errorMessage(e))),
          /* Select all on the canvas selects every block of the slide; the filmstrip's is its own key */
          ...(canvasClipboard ? { selectAll: () => editorHandle.selectAll() } : {}),
        }
      : canvasClipboard
        ? {
            cut: () => void editorHandle.cut(),
            copy: () => void editorHandle.copy(),
            paste: () => void editorHandle.paste(),
            pasteWithoutFormatting: () => void editorHandle.paste({ plain: true }),
            delete: () => editorHandle.remove(),
            selectAll: () => editorHandle.selectAll(),
          }
        : {}),
  };

  const focus: MenuContext['focus'] =
    region === 'filmstrip'
      ? 'filmstrip'
      : region === 'notes'
        ? 'notes'
        : selection?.pointer !== undefined
          ? 'text'
          : selection
            ? 'canvas'
            : 'none';

  const uploadPicture = (target: PictureTarget): void => {
    pickPicture(!isParked('intake.svg.upload', shellSettings), (file) => {
      const handle = handleRef.current;
      if (!handle) {
        controller.say('Open a slide in Editing mode to add a picture');
        return;
      }
      if (target.kind === 'background') {
        /* Change background > Choose image (SPEC-2 2.6.4): the picture object at the bottom of
           the stack, the slide converted first; the handle's asset.add then insertObject */
        handle
          .insertPicture(file, { background: true })
          .catch((error: unknown) => controller.say(errorMessage(error)));
        return;
      }
      const where =
        target.kind === 'block'
          ? { blockId: target.blockId, replace: true }
          : target.kind === 'slide'
            ? { replace: true }
            : {};
      handle
        .insertPicture(file, where)
        .catch((error: unknown) => controller.say(errorMessage(error)));
    });
  };

  /* the stage's facts about the selection (B4's menuSelection): the route's selection, the
     stage's multi selection, the caret the stage reports and the document are the states that
     change them; the stage reads them through its refs, so they are listed as change signals */
  const selectionFacts = useMemo<EditorMenuSelection | null>(
    () => (editorHandle !== null && selection !== null ? editorHandle.menuSelection() : null),
    [editorHandle, selection, multiSelection, caret, snap.document],
  );
  /* the selected objects' boxes in sheet px, for Size & rotation and Position on a slide nothing
     converted yet (SPEC-2 section 5 row 1; the stage measures them, the first edit converts) */
  const measuredBoxes =
    editorHandle !== null && selection !== null
      ? Object.fromEntries(
          editorHandle
            .positions()
            .map(({ id, pos }) => [id, { x: pos.x, y: pos.y, w: pos.w, h: pos.h }]),
        )
      : undefined;
  /* the stage's handle in the shell's words (SPEC-2 seams): the same object, plus the Background
     dialog's Choose landing the picture object at the bottom of the stack */
  const shellEditor: EditorShellInput['editor'] = {
    ...(editorHandle === null
      ? {}
      : {
          ...editorHandle,
          insertBackgroundPicture: (asset) =>
            editorHandle.insertObject({ id: 'picture', type: 'picture', asset }, { bottom: true }),
        }),
    /* View > Mode and comment.link's target are the route's, whatever the stage shows (SPEC-3 5.3, 5.9) */
    setMode: setChromeMode,
    openComment: (threadId) => controller.openComment(threadId),
  };
  /* the comments and the inbox as the chrome reads them (SPEC-3 5.3, 5.5; VERIFICATION-3
     finding 1): the sidecar for a role with readComments, the writes for one with comment; a
     draft's creator holds both until the loader names a role */
  const canReadComments = payload.draft === true || roleCapabilities.includes('readComments');
  const canComment = payload.draft === true || roleCapabilities.includes('comment');
  const threadViews = snap.comments.loaded ? controller.threadViews() : [];
  const mentionables = useMemo<IdentityView[]>(() => {
    const seen = new Map<string, IdentityView>();
    for (const row of rosterRows) seen.set(row.principalId, row);
    seen.set(principal.principalId, principal);
    for (const thread of threadViews) {
      for (const comment of [thread.comment, ...thread.replies]) {
        if (!seen.has(comment.author.principalId))
          seen.set(comment.author.principalId, comment.author);
      }
    }
    return [...seen.values()];
  }, [rosterRows, principal, threadViews]);
  /* a viewer or a commenter whose role holds readComments takes the editing stage too, in the
     role's forced mode (Viewing or Commenting, SPEC-3 5.3): the comment markers mount inside the
     stage's overlay, and the plain Stage has none (docs/FOCUS.md `comments.reaches-second-browser`
     for a second browser on a view link; b6.md R10) */
  const readsComments =
    !trashed &&
    search.edit !== 0 &&
    payload.draft !== true &&
    roleCapabilities.includes('readComments');
  const comments: EditorComments | undefined = canReadComments
    ? {
        threads: threadViews,
        revision: snap.comments.revision,
        display: snap.comments.display,
        onDisplay: (display) => controller.setCommentsDisplay(display),
        openThreadId: snap.comments.openThreadId,
        onOpen: (threadId) => controller.openComment(threadId),
        mentionables,
        link: (threadId) =>
          controller.invoke('comment.link', { threadId }) as Promise<{
            url: string;
            viewUrl?: string;
          }>,
        ...(canComment
          ? {
              add: (input) =>
                controller.roomAction('comment.add', {
                  anchor: anchorOfView(input.anchor),
                  body: bodyOfInput(input.body),
                  ...(input.assignee !== undefined && input.assignee !== null
                    ? { assignee: { kind: 'principal', principalId: input.assignee } }
                    : {}),
                }),
              reply: (threadId, body) =>
                controller.roomAction('comment.reply', { threadId, body: bodyOfInput(body) }),
              edit: (threadId, commentId, body) =>
                controller.roomAction('comment.edit', {
                  threadId,
                  commentId,
                  body: bodyOfInput(body),
                  expectedUpdatedAt:
                    snap.comments.threads.find((thread) => thread.id === threadId)?.updatedAt ??
                    new Date(0).toISOString(),
                }),
              remove: (threadId, commentId, restore) =>
                controller.roomAction('comment.delete', {
                  threadId,
                  commentId,
                  ...(restore === true ? { restore: true } : {}),
                }),
              resolve: (threadId) => controller.roomAction('comment.resolve', { threadId }),
              reopen: (threadId) => controller.roomAction('comment.reopen', { threadId }),
              assign: (threadId, assignee) =>
                controller.roomAction('comment.assign', {
                  threadId,
                  assignee: assignee === null ? null : { kind: 'principal', principalId: assignee },
                }),
              done: (threadId) => controller.roomAction('comment.done', { threadId }),
              react: (threadId, commentId, emoji, on) =>
                controller.roomAction('comment.react', { threadId, commentId, emoji, on }),
            }
          : {}),
      }
    : undefined;
  const inbox: EditorInbox = {
    items: controller.inboxViews(),
    unread: snap.inbox.unread,
    ...(snap.inbox.level !== undefined ? { level: snap.inbox.level } : {}),
    ...(snap.inbox.email !== undefined ? { email: snap.inbox.email } : {}),
    ...(snap.inbox.activityForCommenters !== undefined
      ? { activityForCommenters: snap.inbox.activityForCommenters }
      : {}),
    onOpen: (item) => controller.openInboxItem(item),
    onMarkRead: (ids) => void controller.roomAction('notification.markRead', { ids: [...ids] }),
    onMarkAllRead: () => void controller.roomAction('notification.markRead', { all: true }),
    onSettings: (settings) => controller.roomAction('notification.settings', settings),
  };
  /* B5's Chart data and Table sections inside Format options (SPEC-2 section 5) */
  const formatSlots: NonNullable<EditorShellInput['formatSlots']> = {
    chart: (props) =>
      chartFormatSlot({
        block: props.block,
        slide: { id: props.slideId },
        revision: props.revision,
        dispatch: props.dispatch,
        busy: props.busy,
        onNotice: shellSay,
      }),
    table: (props) =>
      tableFormatSlot({
        block: props.block,
        slide: { id: props.slideId },
        revision: props.revision,
        dispatch: props.dispatch,
        selection: props.selection,
        /* the objects round (docs/archive/rounds/OBJECTS.md 3.3 item 6; objects/build/b5.md R8): the table's measured
           height, so Distribute rows shares the drawn box rather than clearing the heights */
        ...(props.boxHeight === undefined ? {} : { boxHeight: props.boxHeight }),
        busy: props.busy,
        onNotice: shellSay,
      }),
  };

  const editorInput: EditorShellInput = {
    deckId,
    /* a filmstrip, side panel or dialog that fails to render reports here (hardening HR-O#7) */
    onPanelError: reportRouteError,
    /* the title row's mark is the router's Link to /decks (SPEC-4 0.16, 1.10): a same document
       transition with the list's loader preloaded on intent, in place of a document load */
    linkComponent: RouterLinkSlot,
    document: snap.document,
    slideId: snap.activeSlide,
    selectedSlideIds: selectedSlideIds.length > 0 ? selectedSlideIds : [snap.activeSlide],
    selection: toShellSelection(selection, selectionFacts),
    focus,
    revision,
    dispatch: shellDispatch,
    commit: controller.commit,
    history: {
      canUndo: snap.history.canUndo,
      canRedo: snap.history.canRedo,
      undo: () => void controller.undo(),
      redo: () => void controller.redo(),
    },
    save: {
      state: status,
      draft,
      lastEditAt: deck.updatedAt,
      /* an agent's write reads Assistant on the title row (docs/archive/rounds/PRODUCT.md 6.1; build/b6.md R8) */
      ...(snap.versions.length > 0
        ? { lastEditBy: authorDisplay(snap.versions[snap.versions.length - 1]?.author ?? author) }
        : {}),
    },
    /* the deployment's default kit for the Brand kit panel (docs/archive/rounds/PRODUCT.md 4.1; build/b5.md R4) */
    ...(payload.defaultKit === undefined ? {} : { defaultKit: payload.defaultKit }),
    clipboard,
    toggles: {
      viewing: !editing,
      onViewing: (viewing) => onSearch({ edit: viewing ? 0 : undefined }),
      sideBySide: twin,
      onSideBySide: (on) => onSearch({ twin: on ? 1 : undefined }),
      source: src,
      onSource: (on) => onSearch({ src: on ? 1 : undefined }),
      suggestionMarks: lintLayer,
      onSuggestionMarks: (on) => onSearch({ lint: on ? 1 : undefined }),
    },
    findings,
    versions: snap.versions,
    historyEntries: snap.history.versions,
    leases: snap.leases.filter((lease) => !sameAuthor(lease.holder, author)),
    /* round three (SPEC-3 sections 3 to 7; B6's surfaces read these) */
    presence,
    sync,
    account,
    /* the version rows and the comment authors the route resolved (docs/archive/rounds/PEOPLE.md 3.8) */
    identities,
    ...(comments !== undefined ? { comments } : {}),
    inbox,
    ...(access !== undefined ? { access } : {}),
    ...(roleOf !== undefined ? { role: roleOf } : {}),
    ...(payload.draft === true ? {} : { capabilities: roleCapabilities }),
    /* View > Mode's radio and the root's data-edit-mode follow this (SPEC-3 5.3) */
    mode: effectiveMode,
    onUndoTo: (entry) => {
      void controller.undoAfter(entry.n);
    },
    onSelectBlock: (blockId) =>
      controller.select(
        blockId === undefined || slide === undefined ? null : { slideId: slide.id, blockId },
      ),
    lintText,
    assetUrl: (path) => assetBase + path,
    createDitherWorker,
    busy: false,
    renderSlide: (record, renderTheme) =>
      renderSlide(deck, record, {
        theme: renderTheme,
        chrome: false,
        assetBase,
        blockAttrs: false,
        gtWord: true,
        live: true,
        active: true,
      }).html,
    paletteEntries,
    onNotice: controller.say,
    onSettingsChange: (settings) => {
      controller.setShellSettings(settings);
      setShellSettings(settings);
    },
    ...(slide !== undefined
      ? {
          notes: (
            <NotesPane
              slideId={slide.id}
              notes={slide.notes ?? ''}
              onCommit={(notes) => {
                const current = controller.getSnapshot();
                const target = current.document.slides[slide.id];
                if (!target || (target.notes ?? '') === notes) return;
                controller
                  .invoke('slide.update', {
                    slideId: slide.id,
                    baseRevision: Math.max(current.document.deck.revision, current.serverRevision),
                    mutations: [
                      {
                        op: 'slide.set',
                        slideId: slide.id,
                        path: '/notes',
                        ...(notes === '' ? {} : { value: notes }),
                      },
                    ],
                  })
                  .catch((error: unknown) => controller.say(errorMessage(error)));
              }}
              height={notesHeight}
              onHeightChange={setNotesHeight}
              readOnly={!editing}
            />
          ),
        }
      : {}),
    ...(src && slide
      ? {
          drawer: (
            <SourceDrawer
              open
              slide={slide}
              revision={revision}
              dispatch={controller.invoke}
              onClose={() => onSearch({ src: undefined })}
              deckId={deckId}
              external={
                snap.external
                  ? {
                      revision: snap.external.revision,
                      author: snap.external.author
                        ? authorDisplay(snap.external.author)
                        : 'outside',
                    }
                  : null
              }
              registerOwner={registerOwner}
              onNotice={controller.say}
            />
          ),
        }
      : {}),
    export: {
      capabilities,
      progress: snap.artifact.progress,
      run: snap.artifact.run,
      onDownload: (run, file) => {
        void controller.downloadArtifact(run, file);
      },
      onClearRun: controller.clearArtifact,
      onShowReport: () => setReportOpen(true),
    },
    /* the store's listing with this browser's own decks folded in above it (docs/archive/rounds/POLISH.md item
       75): a deck made a moment ago is in File > Open and Import slides before the blob tier's
       listing holds it; the mirror's facts stand in for the head's. The listing is one call per
       DECK_LIST_TTL_MS, shared by the File menu's warm up (EditorShell.tsx) and the dialog that
       opens after it, so the rows land with the dialog instead of the listing's seconds later
       (the blob tier lists the whole store: 7.8 s on the polish round's fix round 3 preview,
       past the 8 s the row decks.recent.keeps-new-deck gives the dialog) */
    listDecks: async () => {
      const listed = await listDecksCached();
      const ids = new Set(listed.map((row) => row.id));
      const mine = recentDeckRows().filter((row) => !ids.has(row.id));
      return [...mine, ...listed];
    },
    /* the mirror's rows at the dialog's open, before the listing lands (item 75; B5's R29): the
       dialogs draw them at once and fold them in above the listing after */
    recentDecks: recentDeckRows,
    readDeck: async (id) => {
      const read = await backend.readSourceDeckSlides({ deckId: id });
      if (read === null) throw new RangeError(`No presentation named ${id}`);
      return read;
    },
    uploadBundle: uploadBundleFile,
    uploadPicture,
    origin: typeof window === 'undefined' ? '' : window.location.origin,
    tokenRequired,
    onLink: () => {
      if (handleRef.current) handleRef.current.link();
      else controller.say('Select a block first');
    },
    onPaintFormat: () => {
      const handle = handleRef.current;
      if (!handle) return;
      if (!handle.armPaint()) controller.say('Select a block with a look to copy first');
    },
    onDrawTool: (drawTool) => setTool(toEditorTool(drawTool)),
    /* the toolbar Select button returns the stage to the Select tool as well as clearing the
       selection (docs/FOCUS.md `arrange.toolbar.select`: the tool stayed `text`) */
    onSelectTool: () => setTool('select'),
    /* the canvas (SPEC-2 sections 1 and 6): the stage's handle, the deck's guides, the zoom the
       stage reports and the measured boxes of a grammar slide's objects */
    editor: shellEditor,
    ...(snap.document.deck.guides !== undefined ? { guides: snap.document.deck.guides } : {}),
    ...(typeof snap.zoom === 'number' ? { view: { zoom: snap.zoom } } : {}),
    ...(measuredBoxes !== undefined ? { measuredBoxes } : {}),
    formatSlots,
    present: {
      start: (fromBeginning) =>
        startSlideshow(presentHost, { from: fromBeginning ? 'beginning' : 'current' }),
      /* Presenter view reads the presentation from the server in a second window (D10) */
      presenterView: () =>
        backend.tabOnly === undefined
          ? presenterView(presentHost)
          : controller.say(backend.tabOnly.sentence),
    },
    navigate: go,
    ...(backend.tabOnly === undefined ? {} : { tabOnly: backend.tabOnly }),
    onTrashed: () => {
      void controller.reload();
    },
  };

  /* a reader keeps the editor's filmstrip without its writes (docs/archive/rounds/POLISH.md 2.6 item 58;
     polish/build/b5.md R11): the cards follow the stage, the drag, the drop and the menu are off */
  const sidebarEdit: SidebarEdit | undefined = editing
    ? {
        revision,
        dispatch: controller.invoke,
        onNotice: controller.say,
        deck,
        document: snap.document,
        deckId,
        snack: shellSay,
        undo: () => void controller.undo(),
        history: { undo: snap.history.canUndo, redo: snap.history.canRedo },
        onSelectionChange: setSelectedSlideIds,
        onMenuItem: (item) => shellApi.current?.runItem(item),
        onFocusCanvas: () => handleRef.current?.focus(),
        clipboard: clipboardStore,
      }
    : trashed
      ? undefined
      : {
          revision,
          dispatch: controller.invoke,
          deck,
          document: snap.document,
          deckId,
          onSelectionChange: setSelectedSlideIds,
          onFocusCanvas: () => handleRef.current?.focus(),
          readOnly: true,
        };

  return (
    <div
      className="ts-editor"
      data-editing={editing ? '1' : '0'}
      data-status={status}
      {...(draft ? { 'data-draft': '' } : {})}
      {...scopeAttr}
    >
      <div
        className="ts-sprite"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: payload.sprite }}
      />
      <ViewerShell
        id={`edit:${deckId}`}
        title={deck.title}
        count={`${viewerDeck.slides.length} slides`}
        sections={sections}
        modes={MODES}
        /* the URL carries the view (SPEC 6.1): without ?mode the editor opens on the slide, at
           every width, so the stage and its Tab selection exist where the shell's phone rule
           would have opened the book (measured: lint --chrome at 390 found no stage) */
        initialMode={search.mode ?? 'slide'}
        thumb="shot"
        keys="paged"
        hash="id"
        onModeChange={(mode) => onSearch({ mode: mode === 'slide' ? undefined : mode })}
        /* the controller hears a move in the event that makes it, so the shell's state and the
           controller's land in one render; ShellBridge's layout effect told it after the shell's
           render, and every move of a show rendered the whole editor twice before its first
           frame (the slide motion round). The effect stays for the moves that skip `select`. */
        onSelect={(id) => controller.setActiveSlide(id)}
        homeHref="/decks"
        sidebarEdit={sidebarEdit}
        editor={editorInput}
      >
        <ShellBridge controller={controller} editing={canWrite} api={shellApi} />
        <SessionBridge deckId={deckId} author={author} />
        <EditorStage
          controller={controller}
          snap={snap}
          viewerDeck={viewerDeck}
          editing={editing}
          readsComments={readsComments}
          twin={twin}
          lintLayer={lintLayer}
          findings={activeFindings}
          tool={tool}
          onToolDone={() => setTool('select')}
          onHandle={setEditorHandle}
          onCaret={setCaret}
          onMultiSelection={setMultiSelection}
          selectedSlideIds={selectedSlideIds}
          onSelectedSlideIds={setSelectedSlideIds}
        />
      </ViewerShell>
      {reportOpen && snap.artifact.run ? (
        <ExportReportCard
          run={snap.artifact.run}
          downloads={capabilities?.downloads ?? true}
          onDownload={(run, file) => {
            void controller.downloadArtifact(run, file);
          }}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
      {conflicts.length > 0 ? <RejectCard controller={controller} notices={conflicts} /> : null}
      {trashed ? (
        <TrashedBanner deckId={deckId} controller={controller} />
      ) : snap.external ? (
        <ExternalRevisionBanner controller={controller} external={snap.external} />
      ) : payload.hosting.notice !== null ? (
        <HostingBanner notice={payload.hosting.notice} store={payload.hosting.store} />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The stage: the viewer's Editor in edit mode, the Stage otherwise, the slideshow, the twin view,
// the grid, the book, and the canvas and grid right-click menus

type EditorStageProps = {
  controller: EditorController;
  snap: EditorSnapshot;
  viewerDeck: ViewerDeck;
  editing: boolean;
  /** a viewer or commenter who may read comments: the editing stage in the role's mode, for the markers */
  readsComments: boolean;
  twin: boolean;
  lintLayer: boolean;
  findings: readonly Finding[];
  tool: EditorTool;
  onToolDone: () => void;
  onHandle: (handle: EditorHandle | null) => void;
  /** the caret's marks and range inside a run, for the toolbar's pressed state */
  onCaret: (info: CaretInfo | null) => void;
  /** the stage's selected objects beyond the anchor, for the facts the menus read */
  onMultiSelection: (ids: readonly string[]) => void;
  selectedSlideIds: readonly string[];
  onSelectedSlideIds: (ids: string[]) => void;
};

/** A right-click on a grid tile (SPEC 4.4): the card menu at the pointer. */
type GridMenu = { slideId: string; x: number; y: number; element: HTMLElement };

/**
 * The presence `drag` field of a viewer drag frame (docs/REALTIME.md 3.4; the realtime round,
 * R2): the dragged block's box in whole sheet units, so the 2,048 byte cap holds; undefined at
 * the session's end, which takes the field out of the state that follows the release.
 */
function dragFieldOf(
  frame: DragFrame | null,
): { blockId: string; x: number; y: number; w: number; h: number } | undefined {
  if (frame === null) return undefined;
  return {
    blockId: frame.blockId,
    x: Math.round(frame.box[0]),
    y: Math.round(frame.box[1]),
    w: Math.max(0, Math.round(frame.box[2])),
    h: Math.max(0, Math.round(frame.box[3])),
  };
}

function EditorStage({
  controller,
  snap,
  viewerDeck,
  editing,
  readsComments,
  twin,
  lintLayer,
  findings,
  tool,
  onToolDone,
  onHandle,
  onCaret,
  onMultiSelection,
  selectedSlideIds,
  onSelectedSlideIds,
}: EditorStageProps) {
  const shell = usePtShell();
  const editorShell = useEditorShell();
  const { stageSize } = usePtStage();
  const [canvasMenu, setCanvasMenu] = useState<EditorContextMenu | null>(null);
  const [gridMenu, setGridMenu] = useState<GridMenu | null>(null);
  const [tile, setTile] = useState<GridTileSize>(GRID_DEFAULT_TILE);
  const slide =
    viewerDeck.slides.find((entry) => entry.id === shell.active) ?? viewerDeck.slides[0];
  const record = snap.document.slides[shell.active];
  const showTwin = twin && shell.mode === 'slide' && !shell.present && slide !== undefined;
  const editStage =
    (editing || readsComments) &&
    shell.mode === 'slide' &&
    !shell.present &&
    !showTwin &&
    slide !== undefined;
  const selectedBlock =
    snap.selection && slide && snap.selection.slideId === slide.id
      ? snap.selection.blockId
      : undefined;
  /* the show runs over the unskipped slides (SPEC 9.2); a click on the sheet steps through them */
  const play = useMemo(() => playList(viewerDeck.slides), [viewerDeck.slides]);
  /* the show's step (Slideshow fills it): a click plays the slide's next step before it moves on */
  const showStep = useRef<((delta: number) => void) | null>(null);
  const onStep = (delta: number) => {
    if (!shell.present) {
      shell.step(delta);
      return;
    }
    if (showStep.current !== null) {
      showStep.current(delta);
      return;
    }
    const at = currentPlayIndex(viewerDeck.slides, play, shell.active);
    const target = play[stepPlayIndex(at, delta, play.length)];
    if (target && target.id !== shell.active) shell.select(target.id);
  };
  const say = (text: string, hold?: number) => shell.say(text, hold);
  const undoAction: NoticeAction = {
    label: SNACKBARS.undo,
    run: () => void controller.undo(),
  };
  const notice = (n: EditorNotice) => editorShell.say(n.text, n.undo ? undoAction : undefined);
  /* the layout grid inside the right-click menus' Apply layout submenu */
  const renderLayouts = (pick: (layout: LayoutId) => void) => (
    <div className="ts-layout-plate is-submenu">
      <LayoutGrid
        document={snap.document}
        slide={record}
        theme={deckAppearance(snap.document.deck)}
        render={editorShell.input.renderSlide}
        onPick={pick}
        onAddPicture={() =>
          editorShell.input.uploadPicture?.({
            kind: 'slide',
            slideId: shell.active,
            path: '/picture/asset',
          })
        }
        control="layout.apply"
      />
    </div>
  );
  const moveSlides = (ids: string[], target: { sectionId: string; after?: string }) => {
    void (async () => {
      let after = target.after;
      for (const id of ids) {
        try {
          const current = controller.getSnapshot();
          await controller.invoke('slide.move', {
            slideId: id,
            sectionId: target.sectionId,
            ...(after === undefined ? {} : { after }),
            baseRevision: Math.max(current.document.deck.revision, current.serverRevision),
          });
        } catch (error) {
          controller.say(errorMessage(error));
          return;
        }
        after = id;
      }
    })();
  };
  return (
    <>
      {editStage ? (
        /* the stage's link popover draws its slide field with the chrome's dropdown, through the
           slot the viewer declares (docs/DROPDOWNS.md 3.13): the viewer cannot import chrome */
        <SelectSlot.Provider value={Select}>
          <StageEditor
            document={snap.document}
            slideId={slide.id}
            /* the sheet draws the presentation's own appearance whatever the chrome's (docs/archive/rounds/POLISH.md
             2.5 item 49; polish/build/b4.md R18: the Brand kit's Dark tile changes the slides and
             leaves the chrome light, as Google's theme does); the chrome's theme is the chrome's */
            theme={deckAppearance(snap.document.deck)}
            /* Tools > Preferences > Link detection reaches the stage (docs/archive/rounds/POLISH.md item 114) */
            linkDetection={editorShell.settings.linkDetection !== false}
            assetBase={editorBackend().assetBase(snap.deckId)}
            stageSize={stageSize}
            index={Math.max(0, shell.index)}
            total={shell.total}
            present={shell.present}
            narrow={shell.narrow}
            dispatch={controller.invoke}
            /* the parked ways in of the vector round (docs/archive/rounds/VECTOR.md 4.8): a parked way is off */
            parked={(id) => isParked(id, editorShell.settings)}
            /* the objects round (docs/archive/rounds/OBJECTS.md 2.4; objects/build/b1.md request 1): the last gesture's
             frame record reaches describe().state.gesture through the controller */
            onGesture={(report) => controller.setGestureRecord(report)}
            /* the realtime round (docs/REALTIME.md 3.4 `drag`, 3.5; realtime/build/r2.md R2-R8):
             the viewer's move and resize sessions tell the dragged block's box at every preview
             frame and null at the release, reported as the presence `drag` field; the state
             that follows the release carries no drag, and the `pos` write lands as before */
            onDragFrame={(frame) => controller.reportPresence({ drag: dragFieldOf(frame) })}
            selection={toStageSelection(snap.selection, slide.id)}
            onSelectionChange={(next) => controller.select(fromStageSelection(next, slide.id))}
            onMultiSelectionChange={onMultiSelection}
            findings={findings}
            lintLayer={lintLayer}
            overlay={(view) => <Overlay view={view} />}
            onError={(error) => controller.say(errorMessage(error))}
            onRemoved={(block) => editorShell.say(`${deletedWord(block.type)} deleted`, undoAction)}
            zoom={snap.zoom}
            zoomCenter={snap.zoomCenter}
            onZoom={(zoom, center) => {
              void controller
                .invoke('view.zoom', { zoom, ...(center === undefined ? {} : { center }) })
                .catch((error: unknown) => controller.say(errorMessage(error)));
            }}
            /* the canvas (SPEC-2 6.1 rows 29 to 31): the deck's guides, the View toggles, the snaps */
            {...(snap.document.deck.guides !== undefined
              ? { guides: snap.document.deck.guides }
              : {})}
            onGuides={(input) => {
              const current = controller.getSnapshot();
              void controller
                .invoke('deck.guides', {
                  ...input,
                  baseRevision: Math.max(current.document.deck.revision, current.serverRevision),
                })
                .catch((error: unknown) => controller.say(errorMessage(error)));
            }}
            showRuler={editorShell.settings.showRuler === true}
            showGuides={editorShell.settings.showGuides === true}
            snapGuides={editorShell.settings.snapGuides !== false}
            snapGrid={editorShell.settings.snapGrid === true}
            onCaret={onCaret}
            tool={tool}
            onToolDone={onToolDone}
            showIds={editorShell.settings.showIds === true}
            onContextMenu={(menu) => {
              /* Delete guide reads the guide under the pointer from the shell (B3's plan fills `remove`) */
              editorShell.setGuideUnderPointer(
                menu.target === 'guide' ? (menu.guide ?? null) : null,
              );
              setCanvasMenu(menu);
            }}
            onNotice={notice}
            onUndo={() => void controller.undo()}
            onRedo={() => void controller.redo()}
            handle={onHandle}
            clipboard={clipboardStore}
            deckId={snap.deckId}
          />
        </SelectSlot.Provider>
      ) : showTwin ? (
        <TwinStage
          slide={slide}
          index={Math.max(0, shell.index)}
          total={shell.total}
          stageSize={stageSize}
          narrow={shell.narrow}
          dir={shell.dir ?? 'next'}
          onStep={editing ? undefined : shell.step}
          overlay={() => (
            <TwinOverlay
              slideId={slide.id}
              html={slide.html}
              blockId={selectedBlock}
              findings={lintLayer ? findings : []}
            />
          )}
        />
      ) : (
        <Stage
          slide={slide}
          index={Math.max(0, shell.index)}
          total={shell.total}
          /* a show's sheet sits above the bar's row on a short viewport (docs/archive/rounds/POLISH.md item 98) */
          stageSize={shell.present ? showStageSize(stageSize) : stageSize}
          mode={shell.mode}
          present={shell.present}
          narrow={shell.narrow}
          theme={deckAppearance(snap.document.deck)}
          dir={shell.dir ?? 'next'}
          onStep={onStep}
          palette={viewerDeck.palette}
          /* the show's next move: its slides' pictures decoded once this one has settled */
          {...(shell.present
            ? { ahead: slidesAhead(play, shell.active, shell.dir ?? 'next') }
            : {})}
          band={frameBandOf(
            snap.document.deck,
            /* the band's logo twin follows the slide's appearance, as the stage does (docs/NEXT.md
               4.1.3 item 15): the chrome's theme drew a dark logo on a light slide */
            deckAppearance(snap.document.deck),
            bandAssetResolver(
              snap.document.deck,
              (_id, _theme, path) => editorBackend().assetBase(snap.deckId) + path,
            ),
          )}
        />
      )}
      {shell.present ? (
        <Slideshow
          deckId={snap.deckId}
          slides={play}
          activeId={shell.active}
          theme={deckAppearance(snap.document.deck)}
          onGoto={shell.select}
          onExit={() => shell.setPresent(false)}
          say={say}
          stepRef={showStep}
        />
      ) : null}
      {shell.mode === 'grid' ? (
        <GridView
          deck={viewerDeck}
          active={shell.active}
          theme={deckAppearance(snap.document.deck)}
          onSelect={(id) => {
            shell.setMode('slide');
            shell.select(id);
          }}
          {...(editing
            ? {
                edit: {
                  selected: selectedSlideIds,
                  onSelectionChange: onSelectedSlideIds,
                  onMove: moveSlides,
                  onContextMenu: (slideId, point, element) => {
                    if (!selectedSlideIds.includes(slideId)) onSelectedSlideIds([slideId]);
                    if (slideId !== shell.active) shell.select(slideId);
                    setGridMenu({ slideId, x: point.x, y: point.y, element });
                  },
                  onOpen: (id) => {
                    shell.setMode('slide');
                    shell.select(id);
                  },
                  tile,
                  onTile: setTile,
                  sections: editorShell.settings.sections === true,
                },
              }
            : {})}
        />
      ) : null}
      {shell.mode === 'book' ? (
        <BookView
          deck={viewerDeck}
          active={shell.active}
          theme={deckAppearance(snap.document.deck)}
          isMode
          onSelect={shell.select}
          onOpen={(id) => {
            shell.setMode('slide');
            shell.select(id);
          }}
          lead={`${viewerDeck.slides.length} slides in ${viewerDeck.sections.length} sections.`}
          meta={[
            { key: 'Sections', value: String(viewerDeck.sections.length) },
            { key: 'Slides', value: String(viewerDeck.slides.length) },
          ]}
        />
      ) : null}
      {canvasMenu ? (
        <ContextMenu
          target={canvasMenu.target}
          context={editorShell.menuContext}
          anchor={{ x: canvasMenu.x, y: canvasMenu.y }}
          returnFocusTo={canvasMenu.element}
          onSelect={(item) => {
            setCanvasMenu(null);
            editorShell.runItem(item, canvasMenu.element);
          }}
          onClose={() => setCanvasMenu(null)}
          label={contextMenuLabel(canvasMenu.target)}
          {...(record === undefined ? {} : { layout: derivedLayout(record) })}
          onLayout={(layout) => editorShell.pickLayout(layout, 'apply')}
          renderLayouts={renderLayouts}
          renderDynamic={editorShell.renderDynamicSubmenu}
          id="ts-menu-canvas"
        />
      ) : null}
      {gridMenu ? (
        <ContextMenu
          target="filmstripCard"
          context={editorShell.menuContext}
          anchor={{ x: gridMenu.x, y: gridMenu.y }}
          returnFocusTo={gridMenu.element}
          onSelect={(item) => {
            setGridMenu(null);
            editorShell.runItem(item, gridMenu.element);
          }}
          onClose={() => setGridMenu(null)}
          label={contextMenuLabel('filmstripCard')}
          {...(record === undefined ? {} : { layout: derivedLayout(record) })}
          onLayout={(layout) => editorShell.pickLayout(layout, 'apply')}
          renderLayouts={renderLayouts}
          renderDynamic={editorShell.renderDynamicSubmenu}
          id="ts-menu-grid"
        />
      ) : null}
    </>
  );
}

/**
 * The banner over a trashed presentation (gslides-parity SPEC 6.4): the editor is read only under
 * it; Restore runs deck.restore through the store and reloads the document.
 */
function TrashedBanner({ deckId, controller }: { deckId: string; controller: EditorController }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="ts-banner ts-chrome" role="status" data-state="trashed">
      <span>{HOME.inTrash.split(' · ')[0]}</span>
      <button
        type="button"
        className="pt-ib is-text"
        data-control="deck.restore"
        disabled={busy}
        {...tipProps({ name: HOME.restore, doc: 'Takes the presentation out of the trash' })}
        onClick={() => {
          setBusy(true);
          editorBackend()
            .restoreStoredDeck({ deckId })
            .then(() => controller.reload())
            .catch((error: unknown) => controller.say(errorMessage(error)))
            .finally(() => setBusy(false));
        }}
      >
        <span className="pt-lb">{HOME.restore}</span>
      </button>
    </div>
  );
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * The twin panes' overlay (SPEC 6.8: selection and lint boxes on both sheets). It sits inside
 * the pane's scaled stage, so sheet pixels are its CSS pixels: a finding's evidence box places
 * itself and the selected block is measured against the stage and divided by its scale. The
 * classes are the chrome Overlay's (Overlay.css): the ring is ink as a state, the boxes
 * titanium and ink by severity.
 */
function TwinOverlay({
  slideId,
  html,
  blockId,
  findings,
}: {
  slideId: string;
  html: string;
  blockId: string | undefined;
  findings: readonly Finding[];
}) {
  const root = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  useLayoutEffect(() => {
    const stage = root.current?.closest<HTMLElement>('.ts-stage');
    const target = blockId ? stage?.querySelector<HTMLElement>(`[data-block="${blockId}"]`) : null;
    if (!stage || !target) {
      setBox(null);
      return;
    }
    const s = stage.getBoundingClientRect();
    const k = s.width / SHEET.width || 1;
    const r = target.getBoundingClientRect();
    setBox({
      left: (r.left - s.left) / k,
      top: (r.top - s.top) / k,
      width: r.width / k,
      height: r.height / k,
    });
  }, [slideId, html, blockId]);
  return (
    <div ref={root} className="ts-twin-overlay" aria-hidden="true">
      {findings.map((finding) => {
        const b = finding.evidence.box;
        if (!b) return null;
        return (
          <div
            key={finding.id}
            className="ts-lint-box"
            data-severity={finding.severity}
            data-rule={finding.rule}
            style={{ left: b[0], top: b[1], width: b[2], height: b[3] }}
          >
            <span className="ts-lint-box-chip">{finding.rule}</span>
          </div>
        );
      })}
      {box ? <div className="ts-select is-selected" style={box} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The conflict card and the external revision banner (SPEC 6.6, 6.7)

/** The change a refused operation made, in the seller's words: the operations' names, deduplicated. */
export function changeWords(mutations: ReadonlyArray<{ op: string }>): string {
  const words: Record<string, string> = {
    'slide.insert': 'Slide added',
    'slide.remove': 'Slide deleted',
    'slide.move': 'Slide moved',
    'slide.set': 'Slide changed',
    'slide.replace': 'Slide changed',
    'block.insert': 'Object added',
    'block.remove': 'Object deleted',
    'block.set': 'Object changed',
    'block.move': 'Object moved',
    'text.splice': 'Text typed',
    'text.replace': 'Text changed',
    'text.mark': 'Text styled',
    'deck.set': 'Presentation changed',
    'section.set': 'Sections changed',
  };
  const seen = new Set<string>();
  for (const m of mutations) seen.add(words[m.op] ?? 'Change');
  return [...seen].join(', ') || 'Change';
}

/** The one sentence a refused write from a chrome control says (docs/archive/rounds/FEATURES.md 2.2 rank 8). */
const CONTROL_REFUSED = 'This object can’t take that change';

/**
 * True for a reject notice the refusal card never shows (docs/archive/rounds/FEATURES.md 2.2 rank 8): the room
 * refused the write as invalid (the schema, not a conflict), no typed text rides on it, and every
 * object the write named is still on the document, so the write came from a chrome control on an
 * object the seller can see and the snackbar's sentence is enough. A stale write, a locked deck,
 * every notice carrying text, and a write whose slide or block is gone (the loser of a structural
 * race, docs/archive/rounds/SYNC.md: a collaborator deleted the slide under the move) keep the card and its Copy
 * text. Since docs/archive/rounds/POLISH.md item 102 the controller's `onReject` says a structural refusal as one
 * snackbar sentence (editor/refused-write.ts) before the notice reaches `rejects`, so this gate
 * meets typed notices alone and `sync.structural.concurrent` reads the sentence, not a card (the
 * sync owner's fix round 3, R2).
 */
export function isControlRefusal(
  notice: Pick<RejectNotice, 'reason' | 'text' | 'mutations' | 'message'>,
  document?: DeckDocument,
): boolean {
  if (notice.reason !== 'invalid' || notice.text !== '') return false;
  /* the schema's refusal names the pointer it refused ("slides/<id>.json /slots/…: …", room.ts
     refusalMessage); the reducer's refusal of a write whose slide or block is gone reads "No slide
     …" or "No block …", and a write the room could not read has no message: those keep the card */
  if (typeof notice.message !== 'string' || !/^(?:slides\/\S+ )?\/[^\s:]*: /.test(notice.message))
    return false;
  if (document === undefined) return true;
  return notice.mutations.every((mutation) => {
    const slideId = (mutation as { slideId?: string }).slideId;
    if (slideId === undefined) return true;
    const slide = document.slides[slideId];
    if (slide === undefined) return false;
    const blockId = (mutation as { blockId?: string }).blockId;
    if (blockId === undefined || mutation.op === 'block.insert') return true;
    return blockById(slide, blockId) !== undefined;
  });
}

/**
 * The reject card (gslides-parity SPEC-3 3.5, 3.6): an operation the room could not place comes
 * back to its author with its content and a fixed reason; the card lists it with Copy text so no
 * typed word is lost, and Dismiss. The rebase and discard of round one's conflict card retired
 * with the queue they resolved.
 */
function RejectCard({
  controller,
  notices,
}: {
  controller: EditorController;
  notices: readonly RejectNotice[];
}) {
  return (
    <div
      className="ts-conflict ts-chrome"
      role="dialog"
      aria-label="Changes not applied"
      data-state="conflict"
    >
      <div className="ts-conflict-head">
        <b>
          {notices.length === 1
            ? 'A change was not applied'
            : `${notices.length} changes were not applied`}
        </b>
        <span>{notices[0]?.message ?? 'Another change landed first; the text is kept here'}</span>
      </div>
      {notices.map((notice) => (
        <div key={notice.opId} className="ts-conflict-both" data-reason={notice.reason}>
          <div>
            <h4>{notice.text === '' ? changeWords(notice.mutations) : 'Your text'}</h4>
            {notice.text === '' ? (
              /* the mutation JSON stays behind Details: the seller reads the change's name and the
                 sentence, never the JSON (docs/FOCUS.md rank 3) */
              <details className="ts-conflict-details" data-control="conflict.details">
                <summary>Details</summary>
                <pre>{JSON.stringify(notice.mutations, null, 2)}</pre>
              </details>
            ) : (
              <pre>{notice.text}</pre>
            )}
          </div>
          <div className="ts-conflict-actions">
            {notice.text !== '' ? (
              <button
                type="button"
                className="pt-ib is-text is-solid"
                aria-label="Copy text of this change"
                {...tipProps({
                  name: 'Copy text',
                  doc: 'Puts the text of this change on the clipboard',
                })}
                data-control="conflict.copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(notice.text).catch(() => undefined);
                }}
              >
                <span className="pt-lb">Copy text</span>
              </button>
            ) : null}
            <button
              type="button"
              className="pt-ib is-text"
              aria-label="Dismiss this notice"
              {...tipProps({ name: 'Dismiss', doc: 'Closes this notice' })}
              data-control="conflict.discard"
              onClick={() => controller.dismissReject(notice.opId)}
            >
              <span className="pt-lb">Dismiss</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The store's notice (the hosting round, docs/hosting.md): a hosted studio without a Blob store
 * keeps edits on one server instance, so the editor says so for as long as the page is open. The
 * external revision banner takes the same slot while it is up. The slot is the status row's
 * empty middle (editor/edit-page.css `.ts-banner`; VERIFICATION-4 finding 4): the banner stands
 * over no toolbar button and no slide content, so a click on the sheet's top right reaches the
 * block there on the tmp tier as it does on the others.
 */
function HostingBanner({ notice, store }: { notice: string; store: string }) {
  return (
    <div className="ts-banner ts-chrome" role="status" data-state="hosting" data-store={store}>
      <span>{`${notice}.`}</span>
    </div>
  );
}

function ExternalRevisionBanner({
  controller,
  external,
}: {
  controller: EditorController;
  external: External;
}) {
  return (
    <div className="ts-banner ts-chrome" role="status" data-state="external">
      {/* one sentence, no revision number (docs/archive/rounds/POLISH.md item 35; B1's R20; audit-chrome 38) */}
      <span>
        {`This presentation changed elsewhere${external.author ? `, by ${authorDisplay(external.author)}` : ''}${external.note ? `: ${external.note}` : ''}`}
      </span>
      <button
        type="button"
        className="pt-ib is-text"
        {...tipProps({
          name: 'Reload',
          doc: 'Loads the presentation from the server again; edits not yet saved are dropped',
        })}
        data-control="external.reload"
        onClick={() => {
          void controller.reload();
        }}
      >
        <span className="pt-lb">Reload</span>
      </button>
    </div>
  );
}
