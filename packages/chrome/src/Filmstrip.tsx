import type { CSSProperties, DragEvent, KeyboardEvent, MouseEvent, RefObject } from 'react';
import { MOTION } from '@turboslide/theme/scale';
import { Fragment, memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { applyLayout, appliedLabel } from '@turboslide/schema/apply-layout';
import { slideKindOf } from '@turboslide/schema/canvas';
import type { Slide } from '@turboslide/schema/deck';
import { deckAppearance } from '@turboslide/schema/deck';
import type { LayoutId } from '@turboslide/schema/layouts';
import { derivedLayout, isLayoutId } from '@turboslide/schema/layouts';
import { clipboardStore, pastedSlideInserts } from '@turboslide/viewer/clipboard';
import type { ClipboardPayload } from '@turboslide/viewer/clipboard';
import { useNearWindow } from '@turboslide/viewer/GridView';
import { useTheme } from '@turboslide/viewer/theme';
import { ContextMenu } from './ContextMenu';
import type { EditorDispatch } from './dispatch';
import { FirstPictures } from './FirstPictures';
import { cn } from './lib/cn';
import { detectPlatform } from './menus/keys.ts';
import type { MenuContext, MenuItem } from './menus/model.ts';
import { DEFAULT_MENU_CONTEXT } from './menus/model.ts';
import { FILMSTRIP, SNACKBARS } from './menus/strings.ts';
import { CommentCountChip, FilmstripMarks } from './presence/FilmstripMarks';
import { usePtShell } from './shell-context';
import type { ShellItem, ShellSection } from './shell-data';
import { Thumb } from './Thumb';
import { ToolButton } from './ToolButton';
import { tipProps } from './Tooltip';
import type { FilmstripHandle, SidebarEdit, SidebarProps } from './Sidebar';

import './Filmstrip.css';

// The editor's filmstrip (gslides-parity SPEC 4.1, 4.2, 4.5), moved out of Sidebar.tsx in round
// four (gslides-parity SPEC-4 0.44 and 3.12, PP 7 row 7; MILESTONES-4 B4 item 2) with the follow
// helper the tree shares. The cards are clone first (SPEC-4 0.30): a card is the renderer's HTML
// for its slide at the local commit and never asks the render route for a capture, and one
// IntersectionObserver over the list decides which cards hold a clone (0.41). Sidebar.tsx picks
// this component for the editor and keeps the viewer's tree.

/** The phone editor's width: under 720 px (PhoneEditor.css's one breakpoint). */
export const PHONE_QUERY = '(max-width: 719px)';

function subscribePhone(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
}

function phoneNow(): boolean {
  try {
    return window.matchMedia(PHONE_QUERY).matches;
  } catch {
    return false;
  }
}

/** True while the viewport is a phone's (under 720 px); false on the server. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribePhone, phoneNow, () => false);
}

/** the distance a followed row keeps from the list's edges */
export const FOLLOW_MARGIN = 8;
/**
 * The follow's scroll: an instant jump, never a smooth scroll (docs/NEXT.md 4.1.3 item 14; the
 * deck's slide 38 line 46 and slide 39 line 11), whatever the reader's motion setting.
 */
export function scrollBehavior(): ScrollBehavior {
  return 'auto';
}
/**
 * After a follow's scroll, when the row is read again and placed once more if it sits outside
 * the box: an instant jump settles within a frame or two, a smooth move needs its animation to
 * end first.
 */
export const FOLLOW_SETTLE_MS: Readonly<Record<ScrollBehavior, ReadonlyArray<number>>> = {
  auto: [60, 250, 600],
  smooth: [450, 900],
  instant: [60, 250, 600],
};

/**
 * A stable ref callback for the current row: React calls it when the row
 * mounts or when a row becomes current, never on an unrelated render, so
 * the list scrolls only when the current row changes. Scrolls the list
 * alone, only when the row is out of view, and not before the shell has
 * applied the hash (ready). The sticky header above the row is kept clear
 * of it. The first follow after landing is the deep link's: a row out of
 * view is centered in the list; every later selection moves the minimum
 * distance.
 *
 * The polish round (docs/archive/rounds/POLISH.md item 107; the row slides.filmstrip.follows-every-move): a
 * move farther than the list's own height (End, Home, a deep click, a duplicate far away) is an
 * instant jump, not a smooth scroll: Chromium animated a 4,000 px smooth scroll for a second, a
 * Home pressed inside that second moved nothing, and a target read once before the jump landed
 * short when the list's layout moved under the animation (the verifier's Home left card 1 above
 * the fold at scrollTop 279; this round's trace read End landing at 391 of 4,935). After every
 * scroll the row is read again from the live layout at the settle times and placed once more
 * while it sits outside the box, so the follow converges on what the list holds now and never
 * on what it held when the key was pressed. A settle pass acts only for the row that is still
 * current.
 */
export function makeFollow(listRef: RefObject<HTMLElement | null>, ready: RefObject<boolean>) {
  let landed = false;
  let current: HTMLElement | null = null;
  let timers: number[] = [];
  const clearTimers = () => {
    for (const id of timers) window.clearTimeout(id);
    timers = [];
  };
  /** The row's box in the list's scroll coordinates and whether it sits inside the visible box. */
  const measure = (el: HTMLElement, list: HTMLElement) => {
    const head = el.closest('.pt-grp')?.querySelector<HTMLElement>('.pt-grp-head');
    const headH = head ? head.offsetHeight : 0;
    const top = el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    const bottom = top + el.offsetHeight;
    const above = top - headH < list.scrollTop;
    const below = bottom > list.scrollTop + list.clientHeight;
    return { headH, top, bottom, above, below };
  };
  /** Places the row inside the box by the minimum distance; false when it already is. */
  const place = (el: HTMLElement, list: HTMLElement, behavior: ScrollBehavior): boolean => {
    const { headH, top, bottom, above, below } = measure(el, list);
    if (!above && !below) return false;
    if (above) list.scrollTo({ top: Math.max(0, top - headH - FOLLOW_MARGIN), behavior });
    else list.scrollTo({ top: bottom - list.clientHeight + FOLLOW_MARGIN, behavior });
    return true;
  };
  /** The settle passes: the row read again at each time, placed instantly while it is outside. */
  const settle = (el: HTMLElement, behavior: ScrollBehavior) => {
    clearTimers();
    if (typeof window === 'undefined') return;
    for (const wait of FOLLOW_SETTLE_MS[behavior] ?? FOLLOW_SETTLE_MS.auto) {
      const id = window.setTimeout(() => {
        const list = listRef.current;
        if (el !== current || !el.isConnected || !list) return;
        place(el, list, 'auto');
      }, wait);
      timers.push(id);
    }
  };
  return (el: HTMLElement | null) => {
    const list = listRef.current;
    if (!el || !list || !ready.current) return;
    current = el;
    const first = !landed;
    landed = true;
    const { top, above, below } = measure(el, list);
    if (!above && !below) {
      clearTimers();
      return;
    }
    if (first) {
      list.scrollTo({
        top: Math.max(0, top - (list.clientHeight - el.offsetHeight) / 2),
        behavior: 'auto',
      });
      settle(el, 'auto');
      return;
    }
    /* a jump farther than the box is instant; a nudge inside it keeps the smooth motion */
    const distance = Math.abs(top - list.scrollTop);
    const behavior: ScrollBehavior = distance > list.clientHeight ? 'auto' : scrollBehavior();
    place(el, list, behavior);
    settle(el, behavior);
  };
}

// ---------------------------------------------------------------------------------------------
// The filmstrip (gslides-parity SPEC 4.1, 4.2, 4.5)

/** What a card knows beyond its ShellItem: the parity round's facts (SPEC 7.2.1, 7.2.2). */
type CardFacts = {
  skip: boolean;
  template: LayoutId | undefined;
  kind: string;
  pictureLayout: boolean;
};

/** Where dragged cards would land: before or after a card, or first in a section. */
type FilmDrop = { id: string; half: 'before' | 'after' } | { sectionId: string };

/**
 * The cards' places when a drag starts (docs/REBUILD.md 2.4 E5): their ids in strip order, and
 * the start and size of each along the strip's axis in the list's content coordinates. The drop
 * is read against these places, not against the card under the pointer, because the cards move
 * out of the way while the pointer stands still.
 */
export type FilmSlots = { axis: 'x' | 'y'; ids: string[]; start: number[]; size: number[] };

/** Measures the strip's cards; the axis is x when the first two cards share a row (the phone strip). */
function measureSlots(list: HTMLElement): FilmSlots | null {
  const cards = [...list.querySelectorAll<HTMLElement>(':scope > .ts-card[data-id]')];
  if (cards.length === 0) return null;
  const box = list.getBoundingClientRect();
  const rects = cards.map((card) => card.getBoundingClientRect());
  const [a, b] = rects;
  const axis = a !== undefined && b !== undefined && Math.abs(b.top - a.top) < 1 ? 'x' : 'y';
  return {
    axis,
    ids: cards.map((card) => card.dataset.id ?? ''),
    start: rects.map((r) =>
      axis === 'y' ? r.top - box.top + list.scrollTop : r.left - box.left + list.scrollLeft,
    ),
    size: rects.map((r) => (axis === 'y' ? r.height : r.width)),
  };
}

/**
 * The drop a pointer at `pos` (content coordinates along the axis) means: before the first card
 * left in place whose middle lies past the pointer, else after the last such card.
 */
export function slotDrop(
  slots: FilmSlots,
  dragged: ReadonlyArray<string>,
  pos: number,
): FilmDrop | null {
  let last: string | undefined;
  for (let i = 0; i < slots.ids.length; i += 1) {
    const id = slots.ids[i] ?? '';
    if (dragged.includes(id)) continue;
    if ((slots.start[i] ?? 0) + (slots.size[i] ?? 0) / 2 > pos) return { id, half: 'before' };
    last = id;
  }
  return last === undefined ? null : { id: last, half: 'after' };
}

/**
 * How far each card travels so the strip shows the drop before it lands (px along the axis): the
 * start of the place it takes in `next` less the start of the place it holds in `order`. Cards
 * that keep their place are left out.
 */
export function roomShifts(
  slots: FilmSlots,
  order: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
): Map<string, number> {
  const out = new Map<string, number>();
  next.forEach((id, j) => {
    const i = order.indexOf(id);
    const from = slots.start[i];
    const to = slots.start[j];
    if (i < 0 || from === undefined || to === undefined || from === to) return;
    out.set(id, to - from);
  });
  return out;
}

/** How long a dropped order holds while its write lands; a refused write lets the cards go back. */
const ROOM_HOLD_MS = 1_000;

/* how far past the list a carried card still drops on it: the gutter round the strip and its pad */
const DROP_REACH = 24;

/* what a drag handler reads, from React's event and from the document's alike */
type StripDrag = Pick<globalThis.DragEvent, 'clientX' | 'clientY' | 'target' | 'dataTransfer'> & {
  preventDefault: () => void;
};

type FilmMenu = {
  ids: string[];
  x: number;
  y: number;
  anchor: HTMLElement;
  layout?: LayoutId;
  /** opened from the keyboard (Shift F10, Cmd Shift \): the first row lights for the arrows */
  keyboard?: boolean;
};

/** Page Up and Page Down move this many cards. */
const PAGE_STEP = 5;
/** How long a refused drop line shakes (SPEC 4.1): the in duration its sheet reads (--pt-dur-in). */
export const DROP_SHAKE_MS = MOTION.inMs;

/**
 * The layout New slide inserts after a slide (SPEC 5.3, 0.27): the slide's own layout; Title and
 * body after a Title slide, and after a Section header too, since a second header would open a
 * second section (B1's rule for an opener). Title and body when the slide names no layout.
 */
export function newSlideLayout(current: {
  template: LayoutId | undefined;
  kind: string;
}): LayoutId {
  if (current.kind === 'title' || current.kind === 'opener') return 'split';
  return current.template ?? 'split';
}

/**
 * The order after a drop (pure; sidebar-filmstrip.test.tsx pins it): the dragged ids leave every
 * section and land at the target, in their deck order. Null when the drop breaks the opener rule
 * (SPEC 4.1, validator 4.4): a Section header stays first in its section, so nothing lands before
 * one and a header lands nowhere but first.
 */
export function droppedOrder(
  sections: ReadonlyArray<{ id: string; slideIds: ReadonlyArray<string> }>,
  kinds: ReadonlyMap<string, string>,
  dragged: ReadonlyArray<string>,
  at: FilmDrop,
): { id: string; slideIds: string[] }[] | null {
  const moving = sections.flatMap((section) =>
    section.slideIds.filter((id) => dragged.includes(id)),
  );
  if (moving.length === 0) return null;
  const next = sections.map((section) => ({
    id: section.id,
    slideIds: section.slideIds.filter((id) => !dragged.includes(id)),
  }));
  const target =
    'sectionId' in at
      ? next.find((section) => section.id === at.sectionId)
      : next.find((section) =>
          sections.find((row) => row.id === section.id)?.slideIds.includes(at.id),
        );
  if (!target) return null;
  let index: number;
  if ('sectionId' in at) index = 0;
  else {
    const rest = target.slideIds.indexOf(at.id);
    if (rest < 0) {
      /* the card under the pointer is one of the dragged: nothing moves */
      return null;
    }
    index = at.half === 'before' ? rest : rest + 1;
  }
  const movesOpener = moving.some((id) => kinds.get(id) === 'opener');
  if (movesOpener && index !== 0) return null;
  const first = target.slideIds[0];
  if (index === 0 && first !== undefined && kinds.get(first) === 'opener' && !movesOpener)
    return null;
  target.slideIds.splice(index, 0, ...moving);
  return next;
}

/** The one `slide.move` a single dragged card is, from the dropped order. */
function moveOf(
  order: ReadonlyArray<{ id: string; slideIds: ReadonlyArray<string> }>,
  slideId: string,
): { sectionId: string; after?: string } | null {
  for (const section of order) {
    const at = section.slideIds.indexOf(slideId);
    if (at < 0) continue;
    const after = section.slideIds[at - 1];
    return after === undefined ? { sectionId: section.id } : { sectionId: section.id, after };
  }
  return null;
}

/** The card's handlers, one stable object per filmstrip mount so a memoized card never holds a stale closure. */
type FilmCardHandlers = {
  onPick: (item: ShellItem, event: MouseEvent<HTMLElement>) => void;
  onOpenGrid: () => void;
  onMenu: (item: ShellItem, point: { x: number; y: number }, anchor: HTMLElement) => void;
  onDragStart: (item: ShellItem, event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
};

type FilmCardProps = {
  item: ShellItem;
  facts: CardFacts;
  current: boolean;
  selected: boolean;
  theme: 'light' | 'dark';
  dragging: boolean;
  drop: 'before' | 'after' | null;
  /** the offset (px along the strip's axis) that shows the card at its place after the drop (E5) */
  move?: number;
  /** the strip's axis for `move`: y in the column, x in the phone's sideways strip */
  axis?: 'x' | 'y';
  refused: boolean;
  /** the shared window's decision (SPEC-4 0.41): the clone mounts while true */
  near: boolean;
  /** one of the first frame's cards: its clone is in the server's HTML (Thumb `serverClone`) */
  eager?: boolean;
  handlers: FilmCardHandlers;
  /** the shared window's ref callback for this card */
  track: (el: HTMLElement | null) => void;
  follow?: (el: HTMLElement | null) => void;
  /** a reader's card: no drag, no menu (polish/build/b5.md R11) */
  readOnly?: boolean;
};

/** The current slide's card carries the name the route transition of SPEC-4 0.40 animates. */
const CURRENT_CARD_STYLE: CSSProperties = { viewTransitionName: 'ts-card-current' };

/**
 * Two cards render the same pixels when these agree; the handlers object is stable for the mount
 * and the item's fields are compared by value, because the shell rebuilds its item objects on
 * every write (a write re-renders the cards whose slide changed, not 85; SPEC-4 0.41).
 */
function sameCard(prev: FilmCardProps, next: FilmCardProps): boolean {
  return (
    prev.item.id === next.item.id &&
    prev.item.n === next.item.n &&
    prev.item.title === next.item.title &&
    prev.item.html === next.item.html &&
    prev.item.kind === next.item.kind &&
    prev.item.shot?.light === next.item.shot?.light &&
    prev.item.shot?.dark === next.item.shot?.dark &&
    prev.facts.skip === next.facts.skip &&
    prev.facts.template === next.facts.template &&
    prev.facts.kind === next.facts.kind &&
    prev.facts.pictureLayout === next.facts.pictureLayout &&
    prev.current === next.current &&
    prev.selected === next.selected &&
    prev.theme === next.theme &&
    prev.dragging === next.dragging &&
    prev.drop === next.drop &&
    prev.move === next.move &&
    prev.axis === next.axis &&
    prev.refused === next.refused &&
    prev.near === next.near &&
    prev.eager === next.eager &&
    prev.handlers === next.handlers &&
    prev.track === next.track &&
    prev.follow === next.follow
  );
}

/**
 * One card (SPEC 4.1): the 16:9 thumbnail, the current card on an accent plate, a skipped card
 * faded with the eye-slash glyph, the number over the slide's corner while the pointer or the
 * keyboard is on it; the title is the tooltip. The thumbnail is clone first and capture never (gslides-parity
 * SPEC-4 0.30, reversing SPEC 5.5 for the editor on R04's measurements): the renderer's HTML for
 * the slide at the local commit, so an edit shows on its card at the next frame and the card asks
 * the render route for nothing; the clone mounts while the shared window says the card is near
 * (0.41) and the plate stands otherwise.
 */
const FilmCard = memo(function FilmCardBase({
  item,
  facts,
  current,
  selected,
  theme,
  dragging,
  drop,
  move,
  axis = 'y',
  refused,
  near,
  eager = false,
  handlers,
  track,
  follow,
  readOnly = false,
}: FilmCardProps) {
  const n = item.n ? String(Number(item.n)) : '';
  const name = `Slide ${n}${facts.skip ? ', skipped' : ''}`;
  const tip = tipProps({
    name: item.title,
    doc: facts.skip ? FILMSTRIP.skipped : FILMSTRIP.card,
  });
  const { onPick, onOpenGrid, onMenu, onDragStart, onDragEnd } = handlers;
  const style = useMemo<CSSProperties | undefined>(
    () =>
      current || move !== undefined
        ? {
            ...(current ? CURRENT_CARD_STYLE : null),
            ...(move === undefined
              ? null
              : { transform: axis === 'x' ? `translateX(${move}px)` : `translateY(${move}px)` }),
          }
        : undefined,
    [current, move, axis],
  );
  /* one ref callback for the observer and the follow, stable while neither changes, so the follow
     still fires when the card mounts or becomes current and never on an unrelated render */
  const ref = useMemo(
    () => (el: HTMLElement | null) => {
      track(el);
      follow?.(el);
    },
    [track, follow],
  );
  return (
    <div
      className={cn(
        'ts-card',
        current && 'is-current',
        selected && 'is-selected',
        facts.skip && 'is-skipped',
        dragging && 'is-dragging',
        refused && 'is-refused',
      )}
      role="option"
      tabIndex={current ? 0 : -1}
      aria-selected={selected}
      aria-label={name}
      aria-current={current ? 'true' : undefined}
      data-id={item.id}
      data-control={`filmstrip.slide.${item.id}`}
      data-skip={facts.skip ? '' : undefined}
      data-drop={drop ?? undefined}
      data-near={near ? '' : undefined}
      style={style}
      draggable={!readOnly}
      onClick={(event) => onPick(item, event)}
      onDoubleClick={(event) => {
        event.preventDefault();
        onOpenGrid();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        if (readOnly) return;
        onMenu(item, { x: event.clientX, y: event.clientY }, event.currentTarget);
      }}
      onDragStart={(event) => (readOnly ? event.preventDefault() : onDragStart(item, event))}
      onDragEnd={onDragEnd}
      ref={ref}
      {...tip}
    >
      <span className="ts-card-n">
        <span className="ts-card-no">{n}</span>
        <CommentCountChip slideId={item.id} />
      </span>
      <span className="ts-card-frame">
        <Thumb
          html={item.html}
          theme={theme}
          frame={false}
          fallbackText={n}
          capture="never"
          near={near}
          serverClone={eager}
        />
        <FilmstripMarks
          slideId={item.id}
          picture={facts.kind === 'opener' || facts.kind === 'mood' || facts.kind === 'closing'}
        />
        {facts.skip ? (
          <span className="ts-card-skip" aria-hidden="true">
            <svg viewBox="0 0 20 20" fill="currentColor">
              <use href="#i-eye-slash" />
            </svg>
          </span>
        ) : null}
      </span>
    </div>
  );
}, sameCard);

/** The cards a first frame shows: up to two above the current card and ten from it (FIRST_NEAR). */
const FIRST_NEAR = { before: 2, after: 10 } as const;

function firstNear(
  sections: readonly { items: readonly { id: string }[] }[],
  active: string | null | undefined,
): string[] {
  const order = sections.flatMap((section) => section.items.map((item) => item.id));
  const at = Math.max(0, active ? order.indexOf(active) : 0);
  return order.slice(Math.max(0, at - FIRST_NEAR.before), at + FIRST_NEAR.after);
}

/**
 * The filmstrip (gslides-parity SPEC 4.1, 4.2, 4.5): one card per slide, passive section labels
 * when the deck has more than one section, Shift and Cmd multi-select with Shift plus the arrows
 * and Cmd A from the keyboard, drag with the drop line and the opener rule (a refused position
 * shakes for 200 ms), Google's card menu on right-click and Shift F10, the keys of SPEC 4.1 (Up,
 * Down, Page Up, Page Down, Home, End move; Cmd Up and Down move the slide; Cmd Shift Up and Down
 * to the ends; Delete with the snackbar; Enter focuses the canvas; Ctrl M inserts), and the empty
 * frame "Click + to add a slide" when the deck has no slide. The filter row, the count, the
 * density toggle, the kind glyph, the lint badge, the lease dot, the hover preview card and the
 * row menu of the tree leave the default view. Every write is one action through the dispatcher.
 */
export function Filmstrip({
  title,
  sections,
  edit,
}: Omit<SidebarProps, 'edit'> & { edit: SidebarEdit }) {
  const shell = usePtShell();
  /* the cards draw the deck's own appearance, as the stage does (docs/NEXT.md 4.1.3 item 15;
     audit-brand-surfaces rank 5: in dark chrome the stage drew a light deck white and the cards
     drew it black, since they read the chrome's theme); the chrome's theme only without a deck */
  const chromeTheme = useTheme();
  const theme = edit.deck !== undefined ? deckAppearance(edit.deck) : chromeTheme;
  const { active, select, narrow, sidebarOpen, sidebarShown, present, setSidebar, ready } = shell;
  /* the phone editor (docs/NEXT.md 4.1.3 item 18; PhoneEditor.css): under 720 px the cards run
     in one row under the sheet, drawn whatever the column's toggle says, never an overlay */
  const phone = usePhone();
  const hidden = phone ? present : !(sidebarShown ?? (sidebarOpen && !present));
  const overlay = narrow && !hidden && !phone;
  const listRef = useRef<HTMLDivElement>(null);
  const readyRef = useRef(ready ?? true);
  readyRef.current = ready ?? true;
  const [follow] = useState(() => makeFollow(listRef, readyRef));
  /* the belt under the ref callback (docs/archive/rounds/POLISH.md item 107): End, Home, a duplicate and a
     window API write left the current card out of view when the callback ran before the row's
     box settled, so the current row is followed once more a frame after it changes */
  useEffect(() => {
    /* a hidden strip (a show) follows nothing: the follow measures the card and scrolls, a forced
       layout inside every move of the show, and its scroll brought new cards near, which mounted
       their clones; the current card follows when the strip shows again (the slide motion round) */
    if (!active || hidden || typeof window === 'undefined') return undefined;
    const frame = window.requestAnimationFrame(() => {
      const el = listRef.current?.querySelector<HTMLElement>(
        `.ts-card[data-id="${CSS.escape(active)}"]`,
      );
      if (el) follow(el);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, follow, hidden]);
  /* one observer over the list decides which cards hold a clone (SPEC-4 0.41); before it runs,
     the cards from the current one to a tall window's worth below it are near, so the server's
     HTML draws them (docs/REBUILD.md 2.4 E5) */
  const [firstCards] = useState(() => new Set(firstNear(sections, active)));
  const [firstItems] = useState(() =>
    sections.flatMap((section) => section.items.filter((item) => firstCards.has(item.id))),
  );
  const window_ = useNearWindow(listRef, { initial: [...firstCards] });

  const order = sections.flatMap((section) => section.items.map((item) => item.id));
  const items = new Map(
    sections.flatMap((section) => section.items.map((item) => [item.id, item] as const)),
  );
  const sectionOf = (id: string) =>
    sections.find((section) => section.items.some((item) => item.id === id));

  /* the selection: the current card and whatever Shift, Cmd and the keys added; a current card
     the page moved from outside the selection resets it */
  const [selected, setSelected] = useState<string[]>(active ? [active] : []);
  const anchorRef = useRef<string>(active);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const onSelectionRef = useRef(edit.onSelectionChange);
  onSelectionRef.current = edit.onSelectionChange;
  const setSelection = (ids: string[]) => {
    const ordered = order.filter((id) => ids.includes(id));
    if (
      ordered.length === selectedRef.current.length &&
      ordered.every((id, i) => selectedRef.current[i] === id)
    )
      return;
    selectedRef.current = ordered;
    setSelected(ordered);
    onSelectionRef.current?.(ordered);
  };
  useEffect(() => {
    /* a strip hidden by a show resets nothing: the reset reaches the editor's state
       (onSelectionChange) and rendered the whole editor a second time on every move of the show
       (the slide motion round); the selection follows the current card when the strip shows */
    if (hidden) return;
    if (active && !selectedRef.current.includes(active)) {
      anchorRef.current = active;
      setSelection([active]);
    }
    // the selection follows the current card; setSelection reads refs
  }, [active, hidden]);

  /* the handle the shell reads for Edit > Select all and Select none (SPEC-2 8.6, 0.61) */
  const orderRef = useRef(order);
  orderRef.current = order;
  const registerRef = useRef(edit.registerHandle);
  registerRef.current = edit.registerHandle;
  useEffect(() => {
    const handle: FilmstripHandle = {
      selectAll: () => setSelection([...orderRef.current]),
      selectNone: () => setSelection(active ? [active] : []),
      selected: () => [...selectedRef.current],
    };
    registerRef.current?.(handle);
    return () => registerRef.current?.(null);
    // setSelection reads refs; the handle is stable for the mount
  }, [active]);

  /* the parity facts per card: from the document when the page passes it, else slide.list */
  const [rows, setRows] = useState<ReadonlyMap<string, { skip?: boolean; template?: string }>>(
    new Map(),
  );
  useEffect(() => {
    if (edit.document !== undefined) return;
    let cancelled = false;
    Promise.resolve(edit.dispatch('slide.list', {}))
      .then((result) => {
        if (cancelled || !Array.isArray(result)) return;
        setRows(
          new Map(
            (result as { id: string; skip?: boolean; template?: string }[]).map((row) => [
              row.id,
              row,
            ]),
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [edit.revision, edit.dispatch, edit.document]);

  const factsOf = (item: ShellItem): CardFacts => {
    const record = edit.document?.slides[item.id];
    if (record) {
      return {
        skip: record.skip === true,
        template: derivedLayout(record),
        kind: record.kind,
        pictureLayout:
          record.kind === 'opener' || record.kind === 'mood' || record.kind === 'closing',
      };
    }
    const row = rows.get(item.id);
    const kind = item.kind ?? 'content';
    return {
      skip: row?.skip === true,
      template: row?.template !== undefined && isLayoutId(row.template) ? row.template : undefined,
      kind,
      pictureLayout: kind === 'opener' || kind === 'mood' || kind === 'closing',
    };
  };
  const kinds = new Map(order.map((id) => [id, factsOf(items.get(id) ?? { id, title: id }).kind]));

  const say = (text: string) => edit.onNotice?.(text);
  const snack = (text: string, undo?: boolean) => {
    if (edit.snack) {
      edit.snack(text, undo && edit.undo ? { label: SNACKBARS.undo, run: edit.undo } : undefined);
    } else say(undo ? `${text} · ${SNACKBARS.undo}` : text);
  };
  const fail = (error: unknown) => say(error instanceof Error ? error.message : String(error));

  /* the writes: each one action, the revision counted up across the writes of one tick because the
     page's reducer applies a write before the prop re-renders */
  const revision = useRef(edit.revision);
  revision.current = edit.revision;
  const dispatch = (id: string, input: Record<string, unknown>): Promise<unknown> => {
    const base = revision.current;
    revision.current = base + 1;
    return Promise.resolve(
      edit.dispatch(id as Parameters<EditorDispatch>[0], { ...input, baseRevision: base }),
    ).catch((error: unknown) => {
      fail(error);
      throw error;
    });
  };
  const read = (id: string, input: Record<string, unknown>): Promise<unknown> =>
    Promise.resolve(edit.dispatch(id as Parameters<EditorDispatch>[0], input));

  const pickOne = (id: string) => {
    anchorRef.current = id;
    setSelection([id]);
    if (id !== active) select(id);
  };

  const onPick = (item: ShellItem, event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    if (event.shiftKey) {
      const from = order.indexOf(anchorRef.current);
      const to = order.indexOf(item.id);
      const [a, b] = from <= to ? [from, to] : [to, from];
      setSelection(order.slice(Math.max(0, a), b + 1));
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      const next = selectedRef.current.includes(item.id)
        ? selectedRef.current.filter((id) => id !== item.id)
        : [...selectedRef.current, item.id];
      if (next.length > 0) setSelection(next);
      return;
    }
    pickOne(item.id);
    if (narrow) setSidebar(false);
  };

  const focusCard = (id: string) => {
    listRef.current
      ?.querySelector<HTMLElement>(`.ts-card[data-id="${id}"]`)
      ?.focus({ preventScroll: true });
  };

  const moveActive = (to: number, extend: boolean) => {
    const id = order[Math.max(0, Math.min(order.length - 1, to))];
    if (id === undefined) return;
    if (extend) {
      const from = order.indexOf(anchorRef.current);
      const at = order.indexOf(id);
      const [a, b] = from <= at ? [from, at] : [at, from];
      setSelection(order.slice(a, b + 1));
      select(id);
    } else pickOne(id);
    window.setTimeout(() => focusCard(id), 0);
  };

  // ---- the writes of SPEC 4.2

  const slidesOf = async (ids: string[]): Promise<Slide[]> => {
    const document = edit.document;
    if (document) {
      return ids.flatMap((id) => {
        const slide = document.slides[id];
        return slide ? [slide] : [];
      });
    }
    const got = await Promise.all(ids.map((id) => read('slide.get', { slideId: id })));
    return got.flatMap((row) =>
      (row as { slide?: Slide }).slide ? [(row as { slide: Slide }).slide] : [],
    );
  };

  const copySlides = async (ids: string[]): Promise<void> => {
    const slides = await slidesOf(ids);
    if (slides.length === 0) return;
    const payload: ClipboardPayload = {
      kind: 'slides',
      deckId: edit.deckId ?? edit.deck?.id ?? edit.document?.deck.id ?? '',
      slides: JSON.parse(JSON.stringify(slides)) as Slide[],
    };
    await (edit.clipboard ?? clipboardStore).write(payload);
  };

  /**
   * Removes the cards; `quiet` for Cut (SPEC-2 0.30, R08 A24: Google's Cut shows no snackbar and
   * Undo stays on Cmd+Z), the snackbar with Undo for Delete.
   */
  const removeSlides = (ids: string[], quiet = false) => {
    const ordered = order.filter((id) => ids.includes(id));
    if (ordered.length === 0) return;
    for (const id of ordered) void dispatch('slide.remove', { slideId: id }).catch(() => undefined);
    const count = ordered.length;
    if (quiet) return;
    if (edit.snack && edit.undo) {
      const undoAll = edit.undo;
      edit.snack(count === 1 ? SNACKBARS.slideDeleted : SNACKBARS.slidesDeleted(count), {
        label: SNACKBARS.undo,
        run: () => {
          for (let i = 0; i < count; i += 1) undoAll();
        },
      });
    } else snack(count === 1 ? SNACKBARS.slideDeleted : SNACKBARS.slidesDeleted(count), true);
  };

  const pasteSlides = async (afterId: string | undefined): Promise<void> => {
    const payload = await (edit.clipboard ?? clipboardStore).read();
    if (payload === null || payload.kind !== 'slides') return;
    const deckId = edit.deckId ?? edit.deck?.id ?? edit.document?.deck.id ?? '';
    if (payload.deckId !== deckId && payload.deckId !== '') {
      await dispatch('slide.import', {
        sourceDeckId: payload.deckId,
        slideIds: payload.slides.map((slide) => slide.id),
        ...(afterId !== undefined ? { after: afterId } : {}),
      }).catch(() => undefined);
      return;
    }
    const view = {
      sections: sections.map((section) => ({
        id: section.id,
        slideIds: section.items.map((item) => item.id),
      })),
    };
    for (const input of pastedSlideInserts(view, payload, afterId)) {
      void dispatch('slide.insert', input).catch(() => undefined);
    }
  };

  const newSlide = (afterId: string) => {
    const item = items.get(afterId);
    const facts = item ? factsOf(item) : undefined;
    /* the New slide rule reads the kind the slide answers to (schema/canvas.ts `slideKindOf`): a
       cover whose title wrapped is a canvas on the title template with `grammar.kind` title, and
       its own template would make a second title slide (VERIFICATION.md "Polish round, pass 2"
       finding 1); the card's facts keep the record's kind for the picture frame and the drop rule */
    const record = edit.document?.slides[afterId];
    const layout = newSlideLayout(
      record !== undefined && facts !== undefined
        ? { template: facts.template, kind: slideKindOf(record) }
        : (facts ?? { template: undefined, kind: 'content' }),
    );
    void dispatch('slide.new', { layout, after: afterId }).catch(() => undefined);
  };

  const skipSlides = (ids: string[]) => {
    const facts = ids.map((id) => factsOf(items.get(id) ?? { id, title: id }));
    const skip = !facts.every((row) => row.skip);
    void dispatch('slide.skip', { slideIds: ids, skip }).catch(() => undefined);
    if (skip && ids.length > 1) snack(SNACKBARS.skipped(ids.length), true);
  };

  const applyLayoutTo = (ids: string[], layout: LayoutId) => {
    let dropped = 0;
    const document = edit.document;
    if (document) {
      for (const id of ids) {
        const slide = document.slides[id];
        const section = document.deck.sections.find((row) => row.slideIds.includes(id));
        if (!slide || !section) continue;
        dropped += applyLayout({ slide, layout, deck: document.deck, sectionId: section.id })
          .dropped.length;
      }
    }
    const run = dispatch('slide.applyLayout', { slideIds: ids, layout });
    const label = appliedLabel(layout);
    if (document) {
      if (dropped > 0)
        snack(SNACKBARS.appliedLayout(label, dropped, dropped === 1 ? 'item' : 'items'), true);
      return;
    }
    run
      .then((result) => {
        const droppedRows = (result as { dropped?: { blockIds: string[] }[] }).dropped ?? [];
        const count = droppedRows.reduce((sum, row) => sum + row.blockIds.length, 0);
        if (count > 0)
          snack(SNACKBARS.appliedLayout(label, count, count === 1 ? 'item' : 'items'), true);
      })
      .catch(() => undefined);
  };

  /** Cmd Up and Down move the selected slides one place; Shift to the beginning or the end (SPEC 4.1). */
  const moveSelected = (where: 'up' | 'down' | 'start' | 'end') => {
    if (edit.readOnly === true) return;
    const ids = order.filter((id) => selectedRef.current.includes(id));
    const first = ids[0];
    const last = ids[ids.length - 1];
    if (first === undefined || last === undefined) return;
    const view = sections.map((section) => ({
      id: section.id,
      slideIds: section.items.map((item) => item.id),
    }));
    let at: FilmDrop | null = null;
    if (where === 'start') {
      const section = view[0];
      if (section)
        at =
          section.slideIds.length > 0 && !ids.includes(section.slideIds[0] ?? '')
            ? { id: section.slideIds[0] as string, half: 'before' }
            : { sectionId: section.id };
    } else if (where === 'end') {
      const section = view[view.length - 1];
      const tail = section?.slideIds.filter((id) => !ids.includes(id)).at(-1);
      if (section)
        at = tail !== undefined ? { id: tail, half: 'after' } : { sectionId: section.id };
    } else if (where === 'up') {
      const before = order
        .slice(0, order.indexOf(first))
        .filter((id) => !ids.includes(id))
        .at(-1);
      if (before === undefined) return;
      at = { id: before, half: 'before' };
    } else {
      const after = order.slice(order.indexOf(last) + 1).find((id) => !ids.includes(id));
      if (after === undefined) return;
      at = { id: after, half: 'after' };
    }
    if (at === null) return;
    writeOrder(ids, at);
  };

  const [refused, setRefused] = useState<string | null>(null);
  const shake = (id: string) => {
    setRefused(id);
    window.setTimeout(
      () => setRefused((current) => (current === id ? null : current)),
      DROP_SHAKE_MS,
    );
  };

  /** The one write of a drop: `slide.move` for one card, `section.set` for several (one revision, one undo). */
  const writeOrder = (ids: string[], at: FilmDrop) => {
    const view = sections.map((section) => ({
      id: section.id,
      slideIds: section.items.map((item) => item.id),
    }));
    const next = droppedOrder(view, kinds, ids, at);
    if (next === null) {
      shake('id' in at ? at.id : at.sectionId);
      return;
    }
    if (
      view.every((section, i) => {
        const after = next[i];
        return after !== undefined && section.slideIds.join(',') === after.slideIds.join(',');
      })
    )
      return;
    const single = ids.length === 1 ? ids[0] : undefined;
    if (single !== undefined) {
      const target = moveOf(next, single);
      if (target)
        void dispatch('slide.move', { slideId: single, ...target }).catch(() => undefined);
      return;
    }
    const full = edit.document?.deck.sections ?? edit.deck?.sections;
    const named = next.map((section) => ({
      id: section.id,
      name:
        full?.find((row) => row.id === section.id)?.name ??
        sectionOf(section.slideIds[0] ?? '')?.label ??
        sections.find((row) => row.id === section.id)?.label ??
        section.id,
      slideIds: section.slideIds,
    }));
    void dispatch('section.set', { sections: named }).catch(() => undefined);
  };

  // ---- drag (SPEC 4.1)

  const [dragging, setDragging] = useState<string[] | null>(null);
  const [drop, setDrop] = useState<FilmDrop | null>(null);
  /* E5: the places measured at the drag's start, and the dropped order held until its write lands */
  const [slots, setSlots] = useState<FilmSlots | null>(null);
  const [pending, setPending] = useState<string[] | null>(null);
  const pendingRef = useRef<string[] | null>(null);
  pendingRef.current = pending;

  /* the order the strip shows while a drag is on (E5): the drop's order, so the others make room */
  const preview = (() => {
    if (!dragging || !drop) return null;
    const view = sections.map((section) => ({
      id: section.id,
      slideIds: section.items.map((item) => item.id),
    }));
    return (
      droppedOrder(view, kinds, dragging, drop)?.flatMap((section) => section.slideIds) ?? null
    );
  })();
  const shown = preview ?? pending;
  const shifts = slots && shown ? roomShifts(slots, order, shown) : null;
  /* the column and the phone's sideways strip make room; the drop line stays for a section's head */
  const roomy = slots !== null;
  const moveOfCard = (id: string): number | undefined => shifts?.get(id);

  const onDragStart = (item: ShellItem, event: DragEvent<HTMLElement>) => {
    const ids = selectedRef.current.includes(item.id)
      ? order.filter((id) => selectedRef.current.includes(id))
      : [item.id];
    event.dataTransfer.setData('text/plain', ids.join(','));
    event.dataTransfer.effectAllowed = 'move';
    setDragging(ids);
    setPending(null);
    setSlots(listRef.current ? measureSlots(listRef.current) : null);
    setMenu(null);
  };
  /* a card that moves under a still pointer becomes the drop target with a dragenter and no
     dragover (HTML's drag and drop processing model), so the list cancels dragenter too: without
     it Chromium refused the drop at release (docs/rebuild/lane-4.md, E5) */
  const onDragEnterList = (event: StripDrag) => {
    if (!dragging || !slots) return;
    if (event.target instanceof Element && event.target.closest('.ts-film-section')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  };
  /* the drop is read from the pointer against the places measured at the start (FilmSlots), on
     the list, so a card moving out from under a still pointer does not move the drop */
  const onDragOverList = (event: StripDrag) => {
    const list = listRef.current;
    if (!dragging || !slots || !list) return;
    if (event.target instanceof Element && event.target.closest('.ts-film-section')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const box = list.getBoundingClientRect();
    const pos =
      slots.axis === 'y'
        ? event.clientY - box.top + list.scrollTop
        : event.clientX - box.left + list.scrollLeft;
    const next = slotDrop(slots, dragging, pos);
    if (
      next !== null &&
      'id' in next &&
      (!drop || !('id' in drop) || drop.id !== next.id || drop.half !== next.half)
    )
      setDrop(next);
  };
  const onDragOverSection = (section: ShellSection, event: DragEvent<HTMLElement>) => {
    if (!dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (!drop || !('sectionId' in drop) || drop.sectionId !== section.id)
      setDrop({ sectionId: section.id });
  };
  const onDrop = (event: StripDrag) => {
    event.preventDefault();
    const ids =
      dragging ?? (event.dataTransfer?.getData('text/plain') ?? '').split(',').filter(Boolean);
    const at = drop;
    const held = preview;
    setDragging(null);
    setDrop(null);
    if (held) setPending(held);
    else setSlots(null);
    if (ids.length === 0 || !at) return;
    writeOrder(ids, at);
  };
  const onDragEnd = () => {
    setDragging(null);
    setDrop(null);
    if (!pendingRef.current) setSlots(null);
  };
  /* the strip floats with a gutter round it, and a card carried to the window's edge is over the
     gutter and not over the list: the ground within DROP_REACH of the list takes the drag the
     way the list does, so the order the strip shows is the order a release writes */
  const reach = useRef({ enter: onDragEnterList, over: onDragOverList, drop: onDrop });
  reach.current = { enter: onDragEnterList, over: onDragOverList, drop: onDrop };
  const carrying = dragging !== null && slots !== null;
  useEffect(() => {
    if (!carrying) return;
    const near = (event: globalThis.DragEvent): boolean => {
      const list = listRef.current;
      if (!list || (event.target instanceof Node && list.contains(event.target))) return false;
      const box = list.getBoundingClientRect();
      return (
        event.clientX >= box.left - DROP_REACH &&
        event.clientX <= box.right + DROP_REACH &&
        event.clientY >= box.top - DROP_REACH &&
        event.clientY <= box.bottom + DROP_REACH
      );
    };
    const enter = (event: globalThis.DragEvent) => {
      if (near(event)) reach.current.enter(event);
    };
    const over = (event: globalThis.DragEvent) => {
      if (near(event)) reach.current.over(event);
    };
    const release = (event: globalThis.DragEvent) => {
      if (near(event)) reach.current.drop(event);
    };
    document.addEventListener('dragenter', enter);
    document.addEventListener('dragover', over);
    document.addEventListener('drop', release);
    return () => {
      document.removeEventListener('dragenter', enter);
      document.removeEventListener('dragover', over);
      document.removeEventListener('drop', release);
    };
  }, [carrying]);

  /* the write landed (the strip's order is the held one) or was refused: the places go */
  const orderKey = order.join(',');
  useEffect(() => {
    if (!pending) return;
    if (pending.join(',') === orderKey) {
      setPending(null);
      setSlots(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setPending(null);
      setSlots(null);
    }, ROOM_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [pending, orderKey]);

  // ---- the right-click menu (SPEC 4.2)

  const [menu, setMenu] = useState<FilmMenu | null>(null);
  const platform = detectPlatform();
  const openMenu = (
    item: ShellItem,
    point: { x: number; y: number },
    anchor: HTMLElement,
    keyboard = false,
  ) => {
    if (!selectedRef.current.includes(item.id)) pickOne(item.id);
    const ids = order.filter((id) => selectedRef.current.includes(id) || id === item.id);
    const anchorId = ids.includes(active) ? active : (ids[0] ?? item.id);
    const facts = factsOf(items.get(anchorId) ?? item);
    setMenu({ ids, x: point.x, y: point.y, anchor, layout: facts.template, keyboard });
    /* without the document the layout of a slide with no template is derived from its record,
       read through slide.get, so the Apply layout submenu checks the right row (SPEC 5.6) */
    if (edit.document === undefined && facts.template === undefined) {
      void read('slide.get', { slideId: anchorId })
        .then((got) => {
          const slide = (got as { slide?: Slide }).slide;
          if (!slide) return;
          const layout = derivedLayout(slide);
          setMenu((current) =>
            current && current.anchor === anchor ? { ...current, layout } : current,
          );
        })
        .catch(() => undefined);
    }
  };
  const menuContext = (ids: string[]): MenuContext => {
    const anchorId = ids.includes(active) ? active : (ids[0] ?? active);
    const facts = factsOf(items.get(anchorId) ?? { id: anchorId, title: anchorId });
    const record = edit.document?.slides[anchorId];
    return {
      ...DEFAULT_MENU_CONTEXT,
      platform,
      focus: 'filmstrip',
      slide: {
        index: Math.max(0, order.indexOf(anchorId)),
        count: order.length,
        skipped: ids.every((id) => factsOf(items.get(id) ?? { id, title: id }).skip),
        freeform: record?.kind === 'content' && record.layout.type === 'freeform',
        pictureLayout: facts.pictureLayout,
      },
      selectedSlides: ids.length,
      clipboard: (edit.clipboard ?? clipboardStore).kind(),
      history: edit.history ?? DEFAULT_MENU_CONTEXT.history,
      sections: sections.length,
      settings: { ...DEFAULT_MENU_CONTEXT.settings, ...edit.settings },
    };
  };
  const runMenuItem = (item: MenuItem, ids: string[]) => {
    const anchorId = ids.includes(active) ? active : (ids[0] ?? active);
    const last = ids[ids.length - 1] ?? anchorId;
    switch (item.id) {
      case 'edit.cut':
        void copySlides(ids).then(() => removeSlides(ids, true));
        return;
      case 'edit.copy':
        void copySlides(ids);
        return;
      case 'edit.paste':
        void pasteSlides(last);
        return;
      case 'slide.newSlide':
        newSlide(last);
        return;
      case 'slide.duplicateSlide':
        void dispatch('slide.duplicate', { slideIds: ids }).catch(() => undefined);
        return;
      case 'edit.delete':
      case 'slide.deleteSlide':
        removeSlides(ids);
        return;
      case 'slide.skipSlide':
        skipSlides(ids);
        return;
      case 'slide.moveSlide.up':
        moveSelected('up');
        return;
      case 'slide.moveSlide.down':
        moveSelected('down');
        return;
      case 'slide.moveSlide.toBeginning':
        moveSelected('start');
        return;
      case 'slide.moveSlide.toEnd':
        moveSelected('end');
        return;
      default:
        edit.onMenuItem?.(item, ids);
    }
  };

  // ---- keys (SPEC 4.1)

  const onListKey = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains('ts-card')) return;
    const meta = event.metaKey || event.ctrlKey;
    const at = order.indexOf(active);
    const ids = order.filter((id) => selectedRef.current.includes(id));
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    /* Ctrl M on every platform, as Google prints it (SPEC 10.1) */
    if (event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'm') {
      stop();
      newSlide(ids[ids.length - 1] ?? active);
      return;
    }
    if ((event.key === 'F10' && event.shiftKey) || (meta && event.shiftKey && event.key === '\\')) {
      stop();
      const item = items.get(active);
      if (item) openMenu(item, centerOf(target), target, true);
      return;
    }
    if (meta && event.key.toLowerCase() === 'a' && !event.shiftKey) {
      stop();
      setSelection(order);
      return;
    }
    if (meta && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      stop();
      if (event.shiftKey) moveSelected(event.key === 'ArrowUp' ? 'start' : 'end');
      else moveSelected(event.key === 'ArrowUp' ? 'up' : 'down');
      return;
    }
    if (meta || event.altKey) return;
    switch (event.key) {
      case 'ArrowUp':
        stop();
        moveActive(at - 1, event.shiftKey);
        return;
      case 'ArrowDown':
        stop();
        moveActive(at + 1, event.shiftKey);
        return;
      case 'PageUp':
        stop();
        moveActive(at - PAGE_STEP, event.shiftKey);
        return;
      case 'PageDown':
        stop();
        moveActive(at + PAGE_STEP, event.shiftKey);
        return;
      case 'Home':
        stop();
        moveActive(0, event.shiftKey);
        return;
      case 'End':
        stop();
        moveActive(order.length - 1, event.shiftKey);
        return;
      case 'Delete':
      case 'Backspace':
        stop();
        removeSlides(ids.length > 0 ? ids : [active]);
        return;
      case 'Enter':
        stop();
        edit.onFocusCanvas?.();
        return;
      default:
        return;
    }
  };

  const showSections = sections.length > 1 && edit.settings?.sections !== false;
  const openGrid = () => {
    if (shell.modes.includes('grid')) shell.setMode('grid');
  };

  /* the cards' handlers read this render's closures through one stable object, so a memoized
     card (SPEC-4 0.41) calls the current onPick, never the one of the render it was drawn in */
  const latestHandlers = useRef<FilmCardHandlers>({
    onPick,
    onOpenGrid: openGrid,
    onMenu: openMenu,
    onDragStart,
    onDragEnd,
  });
  latestHandlers.current = {
    onPick,
    onOpenGrid: openGrid,
    onMenu: openMenu,
    onDragStart,
    onDragEnd,
  };
  const [handlers] = useState<FilmCardHandlers>(() => ({
    onPick: (item, event) => latestHandlers.current.onPick(item, event),
    onOpenGrid: () => latestHandlers.current.onOpenGrid(),
    onMenu: (item, point, anchor) => latestHandlers.current.onMenu(item, point, anchor),
    onDragStart: (item, event) => latestHandlers.current.onDragStart(item, event),
    onDragEnd: () => latestHandlers.current.onDragEnd(),
  }));

  return (
    <aside
      className={cn(
        'pt-sb pt-surface ts-filmstrip is-edit',
        hidden && 'is-hidden',
        overlay && 'is-overlay',
      )}
      aria-label={title}
      aria-hidden={hidden || undefined}
    >
      <FirstPictures cards={firstItems} />
      {overlay ? (
        <div className="pt-sb-head">
          <ToolButton
            icon="close"
            title="Close the list (Esc)"
            doc="Hides the overlay list."
            onClick={() => setSidebar(false)}
          />
        </div>
      ) : null}
      <div
        ref={listRef}
        className="ts-film pt-scroll"
        role="listbox"
        aria-label="Slides"
        aria-multiselectable="true"
        data-control="filmstrip"
        onKeyDown={onListKey}
        onDragEnter={onDragEnterList}
        onDragOver={onDragOverList}
        onDrop={onDrop}
        data-reorder={dragging && roomy ? '' : undefined}
      >
        {order.length === 0 ? (
          <div className="ts-card is-empty" role="presentation" data-control="filmstrip.empty">
            <span className="ts-card-n" />
            <span className="ts-card-frame">
              <span className="ts-card-empty">{FILMSTRIP.empty}</span>
            </span>
          </div>
        ) : null}
        {sections.map((section) => (
          <Fragment key={section.id}>
            {showSections ? (
              <div
                className={cn(
                  'ts-film-section',
                  drop !== null &&
                    'sectionId' in drop &&
                    drop.sectionId === section.id &&
                    'is-drop',
                  refused === section.id && 'is-refused',
                )}
                role="presentation"
                data-section={section.id}
                onDragOver={(event) => onDragOverSection(section, event)}
              >
                {section.label}
              </div>
            ) : null}
            {section.items.map((item) => (
              <FilmCard
                key={item.id}
                item={item}
                facts={factsOf(item)}
                current={item.id === active}
                selected={selected.includes(item.id)}
                theme={theme}
                dragging={dragging?.includes(item.id) ?? false}
                drop={
                  !roomy && drop !== null && 'id' in drop && drop.id === item.id ? drop.half : null
                }
                move={moveOfCard(item.id)}
                {...(slots ? { axis: slots.axis } : null)}
                refused={refused === item.id}
                near={window_.isNear(item.id)}
                eager={firstCards.has(item.id)}
                handlers={handlers}
                track={window_.track(item.id)}
                follow={item.id === active && !hidden ? follow : undefined}
                readOnly={edit.readOnly === true}
              />
            ))}
          </Fragment>
        ))}
      </div>
      {menu ? (
        <ContextMenu
          target="filmstripCard"
          context={menuContext(menu.ids)}
          anchor={{ x: menu.x, y: menu.y }}
          returnFocusTo={menu.anchor}
          layout={menu.layout}
          onLayout={(layout) => applyLayoutTo(menu.ids, layout)}
          onSelect={(item) => runMenuItem(item, menu.ids)}
          onClose={() => setMenu(null)}
          openedBy={menu.keyboard ? 'keyboard' : 'pointer'}
        />
      ) : null}
    </aside>
  );
}

/** The centre of an element in client pixels, where the keyboard opens its menu. */
function centerOf(el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}
