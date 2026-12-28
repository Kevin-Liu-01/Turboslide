'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  ChangeEvent,
  FocusEvent as ReactFocusEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
} from 'react';
import {
  Suspense,
  ViewTransition,
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

import { Dialog, DialogCheck } from '@turboslide/chrome/Dialog';
import { GtMark } from '@turboslide/chrome/GtMark';
/* the base glyphs alone, without the editor's set (hardening HR-PC#2) */
import { Icon } from '@turboslide/chrome/icons-base';
import { Menu } from '@turboslide/chrome/Menu';
import type { MenuCloseReason } from '@turboslide/chrome/Menu';
import { Select } from '@turboslide/chrome/Select';
import { DEFAULT_MENU_CONTEXT } from '@turboslide/chrome/menus/context';
import type { MenuItem } from '@turboslide/chrome/menus/model';
import { DIALOGS } from '@turboslide/chrome/menus/dialog-words';
/* the page title reads the home words without the rest of the strings file (hardening HR-PC#2) */
import { HOME } from '@turboslide/chrome/menus/page-words';
import { roomOfId, stampRoom } from '@turboslide/chrome/room';
import type { Room } from '@turboslide/chrome/room';
import { Snackbar, useSnackbar } from '@turboslide/chrome/Snackbar';
import { tipProps } from '@turboslide/chrome/Tooltip';
import { DOWNLOAD_WORDS, downloadFromPage, fileNameOf } from '@turboslide/chrome/download';
import { GT_COVER } from '@turboslide/theme/brand/site';

import { SignInButton } from '../components/home/sign-in';
import { SIGN_IN_WORDS, offersSignIn } from '../components/home/sign-in-facts';
import type { SignInFacts } from '../components/home/sign-in-facts';
import { useMountEffect } from '../components/useMountEffect';
import {
  RESTORING_STEP_MS,
  clearRestoringMarker,
  readRestoringMarker,
  restoringStep,
  sessionMarkerStorage,
} from './restoring';
import {
  copyStoredDeck,
  createNewDeck,
  readDeckCard,
  renameStoredDeck,
  restoreStoredDeck,
  trashStoredDeck,
} from '../rpc/decks';
import type { DeckCard } from '../server/decks';
import { DECKS_PAGE, Thumb, openFactsOf, shortDate, useStreamedList } from './deck-card-parts';
import type { ThumbSize } from './deck-card-parts';
import { DecksBand } from './decks-band';
import { Covers, Dock } from './decks-covers';
import type { CoversHandle } from './decks-covers';
import {
  TRASH_REFUSED_EVENT,
  forgetDeckOpened,
  forgetDeckTrashed,
  readOpened,
  readRecent,
  recordDeckOpened,
  recordDeckTrashed,
  takeTrashedMarker,
  updateDeckFacts,
} from './recent';
import type { RecentEntry, TrashRefusedDetail } from './recent';
import {
  DEFAULT_SETTINGS,
  HOME_SETTINGS_KEY,
  homeCookieValue,
  isHomeView,
  stampHomeView,
} from './decks-home-cookie';
import type { HomeSettings, HomeSort, HomeView } from './decks-home-cookie';
import { DECK_MORPH_CLASS, deckStageTransitionName } from './view-transition-names';

import './decks.css';

// ---------------------------------------------------------------------------------------------
// This browser's history and settings (SPEC 6.2 "Recent"), in localStorage; private to the browser.
// The Recent record lives in ./recent.ts.

function readSettings(): HomeSettings {
  try {
    const raw = window.localStorage.getItem(HOME_SETTINGS_KEY);
    const parsed = (raw === null ? {} : JSON.parse(raw)) as Partial<HomeSettings>;
    return {
      sort:
        parsed.sort === 'modified' || parsed.sort === 'title' || parsed.sort === 'opened'
          ? parsed.sort
          : DEFAULT_SETTINGS.sort,
      view: isHomeView(parsed.view) ? parsed.view : DEFAULT_SETTINGS.view,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeSettings(settings: HomeSettings): void {
  stampHomeView(settings.view);
  try {
    window.localStorage.setItem(HOME_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // private mode: the choice lasts the page
  }
  try {
    document.cookie = homeCookieValue(settings);
  } catch {
    // a cookie the browser refuses: localStorage still carries the choice for this browser
  }
}

// ---------------------------------------------------------------------------------------------
// Dates

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * `Edited today at 2:02 PM`, `Edited yesterday at 2:02 PM`, else `Edited Sep 12, 2026`, the time in
 * the browser's locale (docs/archive/rounds/PRODUCT.md 3.6; audit-interface 27: the card read a calendar date
 * alone). With `by` the author's name follows: `Edited yesterday at 2:02 PM by Kevin`.
 */
function editedLine(iso: string, now: Date = new Date(), by?: string): string {
  const date = new Date(iso);
  if (iso === '' || Number.isNaN(date.getTime())) return HOME.edited(iso);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(date);
  const when = sameDay(date, now)
    ? `today at ${time}`
    : sameDay(date, yesterday)
      ? `yesterday at ${time}`
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
  const line = HOME.edited(when);
  return by === undefined || by === '' ? line : `${line} by ${by}`;
}

/** `just now`, `5 minutes ago`, `2 hours ago`, `3 days ago`, else the short date. */
function timeAgo(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (iso === '' || Number.isNaN(date.getTime())) return iso;
  const delta = Math.max(0, now.getTime() - date.getTime());
  if (delta < MINUTE) return 'just now';
  if (delta < HOUR) {
    const minutes = Math.floor(delta / MINUTE);
    return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  }
  if (delta < DAY) {
    const hours = Math.floor(delta / HOUR);
    return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  }
  if (delta < 7 * DAY) {
    const days = Math.floor(delta / DAY);
    return `${days} day${days === 1 ? '' : 's'} ago`;
  }
  return shortDate(iso, now);
}

// ---------------------------------------------------------------------------------------------
// Helpers

/**
 * The GT brand deck card's cover (docs/NEXT.md 4.1.3 item 10; brand-a 105): the first slide of the
 * example deck the store seeds, as the static file scripts/build-brand.ts --cover writes under
 * /brand/cover (hardening HR-PS#10, PERF-15). The file is named by its content and kept a year, so
 * a visit asks for it once and the render function never runs for it. The GT template and the
 * seeded deck open on the same slide.
 */
const GT_BRAND_COVER = GT_COVER.path;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function editPath(deckId: string): string {
  return `/edit/${encodeURIComponent(deckId)}`;
}

function presentPath(deckId: string): string {
  return `/deck/${encodeURIComponent(deckId)}?present=1`;
}

/** Sorts the cards for the Recent list: this browser's opens first for "Last opened by me". */
function sortCards(
  cards: ReadonlyArray<DeckCard>,
  sort: HomeSort,
  opened: Record<string, string>,
): DeckCard[] {
  const byModified = (a: DeckCard, b: DeckCard) => b.updatedAt.localeCompare(a.updatedAt);
  const list = [...cards];
  if (sort === 'title')
    return list.sort((a, b) => a.title.localeCompare(b.title) || byModified(a, b));
  if (sort === 'modified') return list.sort(byModified);
  return list.sort((a, b) => {
    const openedA = opened[a.id];
    const openedB = opened[b.id];
    if (openedA !== undefined && openedB !== undefined) return openedB.localeCompare(openedA);
    if (openedA !== undefined) return -1;
    if (openedB !== undefined) return 1;
    return byModified(a, b);
  });
}

/** The Recent entries as an opened map, so the server's order and the first render agree. */
function openedOf(recent: ReadonlyArray<RecentEntry>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of recent) out[entry.id] = entry.at;
  return out;
}

/**
 * A card drawn from this browser's Recent record alone (docs/archive/rounds/POLISH.md items 75 and 76): the
 * facts the mirror kept when the deck was opened, standing in for the store's card until the
 * listing holds the deck. The slide count is the mirror's when the writer knew it, else 0, and
 * the list view's column reads it.
 */
function cardOfRecent(entry: RecentEntry): DeckCard {
  return {
    id: entry.id,
    title: entry.title,
    slides: entry.slides ?? 0,
    sections: entry.slides === undefined ? 0 : 1,
    revision: entry.revision,
    updatedAt: entry.at,
    createdAt: entry.at,
    appearance: entry.appearance,
    firstSlide: entry.firstSlide,
    room: entry.room ?? roomOfId(entry.id),
  };
}

/**
 * The listing with this browser's decks folded in (items 75 and 76): a deck the listing holds is
 * the store's card; one it does not hold yet (a deck made from `/new` a moment ago, a copy, a
 * restore, while the blob tier's listing catches up) is drawn from the mirror, and once from the
 * store's own head (`readDeckCard`) when the page has asked for it. One card per deck, never two.
 */
function foldRecent(
  list: ReadonlyArray<DeckCard>,
  recent: ReadonlyArray<RecentEntry>,
  heads: Readonly<Record<string, DeckCard>> = {},
): DeckCard[] {
  const listed = new Set(list.map((card) => card.id));
  const extra: DeckCard[] = [];
  /* the room this browser saw the deck in is its cover's; the listing knows the deck's alone */
  const rooms = new Map<string, Room>();
  for (const entry of recent) {
    if (entry.room !== undefined) rooms.set(entry.id, entry.room);
    if (listed.has(entry.id)) continue;
    listed.add(entry.id);
    extra.push(heads[entry.id] ?? cardOfRecent(entry));
  }
  return [...extra, ...list].map((card) => {
    const room = rooms.get(card.id);
    return room === undefined ? card : { ...card, room };
  });
}

// ---------------------------------------------------------------------------------------------
// The card menu (SPEC 6.2): Google's per item menu, in the words of the File menu

/**
 * The rows of a card's menu: Google's Open, Open in new tab, Rename and Remove, plus ours. Not
 * exported, so the router's code splitting moves the rows and the dialog words they read into the
 * page's own chunk (hardening HR-PC#2).
 */
const CARD_MENU_ITEMS: ReadonlyArray<MenuItem> = [
  { id: 'home.card.open', label: 'Open', icon: 'document', status: 'now' },
  { id: 'home.card.openNewTab', label: 'Open in new tab', icon: 'external', status: 'now' },
  { id: 'home.card.present', label: 'Present', icon: 'present', status: 'now', turboslide: true },
  { id: 'home.card.rename', label: 'Rename', icon: 'pencil', status: 'now', dividerBefore: true },
  {
    id: 'home.card.copy',
    label: DIALOGS.makeCopy.title,
    icon: 'document-duplicate',
    status: 'now',
  },
  {
    id: 'home.card.download',
    label: 'Download',
    icon: 'arrow-down-tray',
    status: 'now',
    turboslide: true,
  },
  {
    id: 'home.card.trash',
    label: 'Move to trash',
    icon: 'trash',
    status: 'now',
    dividerBefore: true,
  },
];

type CardMenuState = { deckId: string; anchor: HTMLElement };

// ---------------------------------------------------------------------------------------------
// The page

/**
 * The list's one empty state with words (SPEC-4 1.10): a search with no match offers Clear Search
 * instead of a sentence asking for it. An empty list has none: the start band above is the one
 * way to begin (docs/REBUILD.md D2, G9), so no line and no second New Presentation stand under it.
 */
const HOME_EMPTY = {
  noMatch: (query: string) => `No presentation matches "${query}"`,
  clear: 'Clear Search',
} as const;

/** What the page's server part reads for the page (app/(slides)/decks/page.tsx), as one promise. */
export type HomeFacts = {
  /** the store listing, streamed behind the facts */
  decks: Promise<DeckCard[]>;
  /** whether the viewer is the deployment's admin, streamed with the listing */
  admin: Promise<boolean>;
  node: string;
  prefs: HomeSettings | null;
  recent: RecentEntry[];
  /** the request's time, so the server and the first client render word dates from one clock */
  now: string;
  signIn: SignInFacts;
  /** the admin's filter (docs/NEXT.md 3.2 H2) */
  show?: 'all';
};

/** How the list is drawn: one of the person's views, or the piles of /decks/stack. */
type HomeShape = HomeView | 'stack';

/**
 * The deck list, /decks and /decks/stack (gslides-parity SPEC 6.2; docs/redesign/WASH.md 6). The
 * band carries the lockup, the places, the search, Sign In and New Presentation; under it the list
 * stands in one of four shapes: covers (./decks-covers.tsx, the default), a grid, a list and, at
 * its own address, piles that fan out their slides. The room is the deck in the middle's. The list
 * is the viewer's (docs/NEXT.md 3.2 H2; server/deck-scope.ts): an anonymous visitor's cards are
 * this browser's Recent record alone and the store is not asked, a signed in person's are the
 * decks they own and the ones shared with them, and the deployment's admin may show every deck
 * with the filter `?show=all` (server/decks.ts listHomeDecks), so decks in the trash, unsaved
 * drafts and other people's decks never appear. Recent is this browser's own history first, then
 * the store's updatedAt.
 *
 * What holds in every shape (docs/REBUILD.md 2.4 D1 to D5, docs/rebuild/lane-5.md):
 *
 * - D1. The band and the list's frame read no request, so they are the route's static shell,
 *   prerendered and prefetched by every link to /decks. The server part hands the request's facts
 *   over as one unawaited promise (`facts`); the Sign In slot and the list read it under their own
 *   boundaries, a frame of the saved view standing in at its size, and the store listing streams
 *   behind the facts (SPEC-4 0.29).
 * - D2. An empty list draws the two ways to start, large, and nothing else. A search with no match
 *   offers Clear Search.
 * - D3. A card makes sure the editor's shell is prefetched when the pointer reaches it, and its
 *   thumbnail carries the deck's view transition name, which the editor's stage shares, so the
 *   cover grows into the slide.
 * - D4. The arrow keys, Home and End walk the entries (one tab stop for the list, roving), Enter
 *   opens, Delete or Backspace moves the entry to the trash with Undo and the focus goes to its
 *   neighbour, and `/` focuses the search, whose filter runs in the keystroke's own render.
 * - D5. Next keeps the page mounted and hidden after a client navigation (Cache Components'
 *   `<Activity>`), so the way back from the editor shows this page as it was. Every streamed read
 *   suspends on the first promise alone and takes later ones through an effect
 *   (`useStreamedList`), so a return never falls back to the frame.
 *
 * The page announces hydration (`data-hydrated`) once the store's list (or its empty state) has
 * rendered with its handlers: a click on the server's HTML before the handlers attach is lost, and
 * a reader before the listing lands reads the frame, so the specs and the feel probe wait for it.
 */
export function HomePage({
  facts,
  stack = false,
}: {
  facts: Promise<HomeFacts>;
  /** the piles of /decks/stack in place of the saved view */
  stack?: boolean;
}) {
  const router = useRouter();
  /* the old Template gallery anchor on a full load (docs/archive/rounds/PRODUCT.md 4.3): the hash
     never reaches the server, so the page sends the reader on itself, on a full load and on a
     client navigation alike */
  useEffect(() => {
    if (window.location.hash === '#templates') router.replace('/decks/templates');
  }, [router]);
  const page = useRef<HTMLElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  /* the query lives outside React's tree state: a keystroke renders the field and the list that
     read it, not the page (D4, input to paint) */
  const [search] = useState(createQueryStore);

  /* D4: `/` focuses the search from anywhere on the page but a field, a menu, a list box or a
     dialog (docs/REBUILD.md R5: global keys stay out of those). The listener leaves with the
     page's effects when Next hides the page. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (scopedTarget(event.target)) return;
      const field = searchField.current;
      if (field === null) return;
      event.preventDefault();
      field.focus();
      field.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* the button leaves with the state it belongs to, so the focus goes back to the field */
  const clearSearch = useCallback(() => {
    search.set('');
    searchField.current?.focus();
  }, [search]);

  return (
    <main ref={page} className="ts-home ts-home-page ts-decks-page">
      <DecksBand
        place="decks"
        end={
          /* Sign In, drawn only where the deployment offers a method; a link to /signin with this
             page to return to (docs/POLISH-2.md 4.3). It reads the request, so the shell holds its
             place at its width and the facts fill it. */
          <Suspense fallback={<SignInSlot />}>
            <AppBarSignIn facts={facts} />
          </Suspense>
        }
      >
        <SearchField search={search} field={searchField} />
      </DecksBand>

      <section className="ts-recent" aria-labelledby="ts-recent-heading">
        <Suspense fallback={<RecentFrame stack={stack} />}>
          <Recent
            facts={facts}
            stack={stack}
            search={search}
            page={page}
            onClearSearch={clearSearch}
          />
        </Suspense>
      </section>

      <Snackbar />
    </main>
  );
}

/** The search's query, held outside the page's state so a keystroke renders its readers alone. */
type QueryStore = {
  get: () => string;
  set: (query: string) => void;
  subscribe: (listener: () => void) => () => void;
};

function createQueryStore(): QueryStore {
  let query = '';
  const listeners = new Set<() => void>();
  return {
    get: () => query,
    set: (next) => {
      if (next === query) return;
      query = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const NO_QUERY = () => '';

/** The query as a render reads it: synchronously, in the keystroke's own task. */
function useQuery(search: QueryStore): string {
  return useSyncExternalStore(search.subscribe, search.get, NO_QUERY);
}

/**
 * The search field (D4): `/` reaches it from the page, Escape empties it and a second Escape
 * leaves it. It renders alone on a keystroke, beside the list that filters.
 */
function SearchField({
  search,
  field,
}: {
  search: QueryStore;
  field: RefObject<HTMLInputElement | null>;
}) {
  const query = useQuery(search);
  const searchTip = tipProps({ name: HOME.search, key: '/', doc: 'Filters the list by title.' });
  return (
    <label className="pt-field ts-appbar-search">
      <Icon name="search" />
      <input
        ref={field}
        type="search"
        value={query}
        placeholder={HOME.search}
        aria-label={HOME.search}
        aria-keyshortcuts="/"
        data-control="home.search"
        autoComplete="off"
        spellCheck={false}
        onChange={(event: ChangeEvent<HTMLInputElement>) => search.set(event.target.value)}
        {...searchTip}
        onKeyDown={(event) => {
          searchTip.onKeyDown(event);
          /* Escape empties the field, then a second Escape leaves it */
          if (event.key !== 'Escape') return;
          event.preventDefault();
          if (event.currentTarget.value !== '') search.set('');
          else event.currentTarget.blur();
        }}
      />
    </label>
  );
}

/** Whether a key's target keeps its own keys: a field, a menu, a list box or a dialog (R5). */
function scopedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="menu"], [role="listbox"], [role="dialog"]',
    ) !== null
  );
}

/** The Sign In slot of the shell: the button's box, unseen, until the facts say what goes there. */
function SignInSlot() {
  return (
    <span className="ts-appbar-end" data-sign-in="pending" aria-hidden="true">
      <span className="pt-ib ts-appbar-signin ts-appbar-slot">
        <span className="pt-lb">{SIGN_IN_WORDS.button}</span>
      </span>
    </span>
  );
}

function AppBarSignIn({ facts }: { facts: Promise<HomeFacts> }) {
  const { signIn } = useStreamedList(facts);
  return (
    <span
      className="ts-appbar-end"
      data-sign-in={offersSignIn(signIn) && !signIn.signedIn ? 'offered' : 'none'}
    >
      <SignInButton
        facts={signIn}
        control="home.signIn"
        className="pt-ib ts-appbar-signin"
        next="/decks"
      />
    </span>
  );
}

/** Makes a copy of the GT brand template and opens it; `creating` until the editor takes over. */
function useGtBrandDeck(): { creating: boolean; create: () => Promise<void> } {
  const router = useRouter();
  const snackbar = useSnackbar();
  const [creating, setCreating] = useState(false);
  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      // the server names the copy with a random id (H3, DATA-V1), so the card works every click
      const created = await createNewDeck({ name: HOME.gtBrand, from: 'gt-brand' });
      recordDeckOpened(created.deckId);
      router.push(editPath(created.deckId));
    } catch (error) {
      snackbar.fail(`${HOME.gtBrand}: ${errorMessage(error)}`);
      setCreating(false);
    }
  };
  /* a page Next shows again after the editor starts from its tile once more */
  useLayoutEffect(() => () => setCreating(false), []);
  return { creating, create };
}

/** The GT brand deck as a thing to press: its cover, and its name where the shape draws names. */
function GtBrandTile({ className }: { className: string }) {
  const { creating, create } = useGtBrandDeck();
  return (
    <button
      type="button"
      className={className}
      data-control="home.template.gt-brand"
      aria-label={HOME.gtBrand}
      disabled={creating}
      onClick={() => void create()}
      {...tipProps({
        name: HOME.gtBrand,
        doc: 'Makes a copy of the GT brand template and opens it.',
      })}
    >
      <span className="ts-start-pic ts-template-gt">
        <GtBrandCover />
      </span>
      <span className="ts-start-name">{creating ? 'Opening' : HOME.gtBrand}</span>
    </button>
  );
}

function BlankTile({ className }: { className: string }) {
  return (
    <Link
      href="/new"
      className={className}
      data-control="home.new"
      aria-label={HOME.blank}
      {...tipProps({ name: HOME.blank, doc: 'Starts an untitled presentation.' })}
    >
      <span className="ts-start-pic">
        <Icon name="plus" size={28} />
      </span>
      <span className="ts-start-name">{HOME.blank}</span>
    </Link>
  );
}

/**
 * The two ways to start, as the first cells of the grid and the piles or a row over the list. An
 * empty list shows the template alone: New Presentation in the band is its one way to a blank one.
 */
function StartTiles({ as }: { as: 'cells' | 'row' | 'empty' }) {
  const tile = as === 'row' ? 'ts-start ts-start-row' : 'ts-start';
  const cells = (
    <>
      {as === 'empty' ? null : (
        <li className="ts-start-cell">
          <BlankTile className={tile} />
        </li>
      )}
      <li className="ts-start-cell">
        <GtBrandTile className={tile} />
      </li>
    </>
  );
  return as === 'cells' ? cells : <ul className={`ts-starts is-${as}`}>{cells}</ul>;
}

/**
 * The head of the list: its heading, and the tools once there is a list to show. The covers and
 * the piles show the decks themselves, so the heading is for a screen reader there.
 */
function RecentHead({ tools }: { tools: ReactNode }) {
  return (
    <div className="ts-recent-head">
      <h2 id="ts-recent-heading">{HOME.recent}</h2>
      {tools}
    </div>
  );
}

/** how many entry frames stand in for the list while it streams: one row of cards */
const FRAME_COLUMNS = 4;

/**
 * The list's frame in the static shell (D1), until the request's facts land. The shell is one
 * document for everyone, so it holds a frame per view and decks.css shows the one the boot script
 * named on the root (decks-home-cookie.ts); nothing in a frame can be pressed.
 */
function RecentFrame({ stack }: { stack: boolean }) {
  return (
    <>
      <RecentHead tools={null} />
      {stack ? (
        <div data-shape="stack">
          <FrameCards piles />
        </div>
      ) : (
        <>
          <div className="ts-frame" data-frame="covers">
            <FrameCovers />
          </div>
          <div className="ts-frame" data-frame="grid">
            <FrameCards />
          </div>
          <div className="ts-frame" data-frame="list">
            <FrameRows recent={[]} />
          </div>
        </>
      )}
    </>
  );
}

/** The middle cover and its neighbour as still tones, and the dock's bar. */
function FrameCovers() {
  return (
    <>
      <ul
        className="ts-cards ts-covers"
        data-control="home.pending"
        aria-busy="true"
        aria-label={`${HOME.recent}, loading`}
      >
        <li className="ts-covers-new" />
        {[0, 1].map((i) => (
          <li
            key={i}
            className={
              i === 0 ? 'ts-hm-card ts-hm-card-frame is-centre' : 'ts-hm-card ts-hm-card-frame'
            }
            aria-hidden="true"
          >
            <span className="ts-hm-card-open">
              <span className="ts-hm-card-thumb" />
            </span>
            <div className="ts-hm-card-body">
              <span className="ts-frame-line" />
              <span className="ts-frame-line is-short" />
            </div>
          </li>
        ))}
      </ul>
      <div className="ts-dock" aria-hidden="true">
        <div className="ts-dock-bar" />
      </div>
    </>
  );
}

/** One row of empty cards at the cards' size, after any entries this browser already knows. */
function FrameCards({ children, piles = false }: { children?: ReactNode; piles?: boolean }) {
  return (
    <ul
      className={piles ? 'ts-cards ts-piles ts-cards-pending' : 'ts-cards ts-cards-pending'}
      data-control="home.pending"
      aria-busy="true"
      aria-label={`${HOME.recent}, loading`}
    >
      {children}
      {Array.from({ length: FRAME_COLUMNS }, (_, i) => (
        <li key={`frame-${i}`} className="ts-hm-card ts-hm-card-frame" aria-hidden="true">
          <span className="ts-hm-card-thumb" />
          <div className="ts-hm-card-body">
            <span className="ts-frame-line" />
            <span className="ts-frame-line is-short" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Empty rows at the rows' size, after any entries this browser already knows. */
function FrameRows({ recent }: { recent: ReactNode[] }) {
  return (
    <table
      className="ts-rows ts-rows-pending"
      data-control="home.pending"
      aria-busy="true"
      aria-label={`${HOME.recent}, loading`}
    >
      <RowsHead />
      <tbody>
        {recent}
        {Array.from({ length: FRAME_COLUMNS }, (_, i) => (
          <tr key={`frame-${i}`} className="ts-row ts-row-frame" aria-hidden="true">
            <td className="ts-row-title">
              <span className="ts-row-name">
                <span className="ts-hm-card-thumb ts-row-thumb" />
                <span className="ts-frame-line" />
              </span>
            </td>
            <td className="ts-row-when" />
            <td className="ts-row-count" />
            <td className="ts-row-more" />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Recent presentations once the request's facts land: this browser's history and the saved view
 * and sort, the snackbar the editor's Move to trash leaves, the restore poll, and the store's
 * list streaming behind them. The facts are held across refetches and across the page being
 * hidden and shown again (`useStreamedList`), so a return from the editor paints the list it
 * left.
 */
function Recent({
  facts: factsPromise,
  stack,
  search,
  page,
  onClearSearch,
}: {
  facts: Promise<HomeFacts>;
  stack: boolean;
  search: QueryStore;
  page: RefObject<HTMLElement | null>;
  onClearSearch: () => void;
}) {
  const facts = useStreamedList(factsPromise);
  const { decks, admin, node, prefs: cookiePrefs, recent, now: serverNow, show } = facts;
  const router = useRouter();
  const snackbar = useSnackbar();
  /* the cookie's settings on the server and on the first client render (SPEC-3 9.2 L1); the
     localStorage mirror is read after hydration and wins when the cookie was refused */
  const [settings, setSettings] = useState<HomeSettings>(cookiePrefs ?? DEFAULT_SETTINGS);
  /* this browser's opens: the cookie's row first (the server rendered the same), then the whole
     localStorage record after hydration */
  const [opened, setOpened] = useState<Record<string, string>>(() => openedOf(recent));
  /* this browser's decks: the cookie's entries on the server and at hydration, localStorage's
     after; they are the first cards of the grid until the listing holds them (item 76) */
  const [recentRow, setRecentRow] = useState<ReadonlyArray<RecentEntry>>(recent);
  /* the store's own card for a deck the listing did not hold, read once per page (item 75) */
  const [heads, setHeads] = useState<Readonly<Record<string, DeckCard>>>({});
  const [mounted, setMounted] = useState(false);
  /* decks moved to the trash from this page and not yet reloaded: hidden at once, Undo shows them */
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  /* a rename the store answered and the listing has not caught up with: the card shows the new
     name at once and the overlay stands until the listing's card reaches the answered revision
     (docs/FOCUS.md rank 7: the /decks listing lags the store by up to a minute on the blob tier) */
  const [renamed, setRenamed] = useState<Readonly<Record<string, RenamedCard>>>({});
  /* the decks this page has asked the store about, so an unlisted deck costs one read per page */
  const asked = useRef<Set<string>>(new Set());
  const [busyDownload, setBusyDownload] = useState<string | null>(null);

  /* runs on the first mount and again each time Next shows the hidden page (D5): the history may
     have moved in the editor, and the editor's Move to trash leaves its marker for this page */
  useEffect(() => {
    /* this browser's history is read after hydration, so the server's HTML and the first client
       render agree (React 418 otherwise); the settings come from the cookie already, and the
       localStorage mirror stands in when no cookie reached the server */
    if (cookiePrefs === null) setSettings(readSettings());
    setOpened((current) => ({ ...current, ...readOpened() }));
    const stored = readRecent();
    if (stored.length > 0) setRecentRow(stored);
    setMounted(true);
    page.current?.setAttribute('data-node', node);
    /* the editor's File > Move to trash (rank 16): the card is hidden, the row drops it, and the
       snackbar offers Undo, which restores the deck and its Recent entry */
    const trashed = takeTrashedMarker();
    if (trashed !== null) {
      /* the trash page of an anonymous visitor reads this browser's trash record (the Round 1
         fix round, VERIFICATION.md "Round 1, pass 1" finding 4) */
      recordDeckTrashed(trashed.id);
      setHidden((current) => new Set([...current, trashed.id]));
      setRecentRow((current) => current.filter((entry) => entry.id !== trashed.id));
      snackbar.show(HOME.movedToTrash, {
        label: HOME.undo,
        run: () => {
          void (async () => {
            try {
              await restoreStoredDeck({ deckId: trashed.id });
              if (trashed.facts !== undefined) recordDeckOpened(trashed.id, trashed.facts);
              else recordDeckOpened(trashed.id);
              forgetDeckTrashed(trashed.id);
              setHidden((current) => {
                const next = new Set(current);
                next.delete(trashed.id);
                return next;
              });
              setRecentRow(readRecent());
              router.refresh();
            } catch (error) {
              snackbar.fail(`Restore: ${errorMessage(error)}`);
            }
          })();
        },
      });
    }
    // the facts of the first mount stand; a refetch never resets the reader's choices
  }, []);

  /* the editor's Move to trash write refused after it left for this page (docs/archive/rounds/POLISH.md item
     81): the card comes back and the list's snackbar says so */
  useEffect(() => {
    const onRefused = (event: Event) => {
      const detail = (event as CustomEvent<TrashRefusedDetail>).detail;
      if (detail === undefined) return;
      setHidden((current) => {
        const next = new Set(current);
        next.delete(detail.id);
        return next;
      });
      recordDeckOpened(detail.id);
      forgetDeckTrashed(detail.id);
      setRecentRow(readRecent());
      snackbar.fail(`Move to trash: ${detail.message}`);
    };
    window.addEventListener(TRASH_REFUSED_EVENT, onRefused);
    return () => window.removeEventListener(TRASH_REFUSED_EVENT, onRefused);
  }, [snackbar]);

  /* a restore the trash page requested moments ago (docs/FOCUS.md rank 7; build/b7.md R9,
     page-parts/restoring.ts): while its marker is young and the listing does not hold the deck, the
     listing is asked for again once a second, up to three times, then the marker leaves */
  const decksRef = useRef(decks);
  decksRef.current = decks;
  useEffect(() => {
    const storage = sessionMarkerStorage();
    const marker = readRestoringMarker(storage);
    if (marker === null) return undefined;
    let stopped = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const list = await Promise.resolve(decksRef.current).catch((): DeckCard[] => []);
      if (stopped) return;
      if (
        restoringStep(
          marker,
          list.map((card) => card.id),
          tries,
        ) === 'done'
      ) {
        clearRestoringMarker(storage);
        return;
      }
      tries += 1;
      router.refresh();
      if (stopped) return;
      timer = setTimeout(() => void tick(), RESTORING_STEP_MS);
    };
    timer = setTimeout(() => void tick(), RESTORING_STEP_MS);
    return () => {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
    };
  }, [router]);

  const shape: HomeShape = stack ? 'stack' : settings.view;
  /* the frame of the next load, and of a link to this page, is the view the person left */
  useEffect(() => stampHomeView(settings.view), [settings.view]);

  const choose = (patch: Partial<HomeSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      writeSettings(next);
      return next;
    });
  };

  const refresh = useCallback(async () => {
    router.refresh();
  }, [router]);

  const open = (card: DeckCard, newTab = false) => {
    recordDeckOpened(card.id, openFactsOf(card));
    setOpened((current) => ({ ...current, [card.id]: new Date().toISOString() }));
    setRecentRow(readRecent());
    if (newTab) {
      window.open(editPath(card.id), '_blank', 'noopener');
      return;
    }
    router.push(editPath(card.id));
  };

  const present = (card: DeckCard) => {
    recordDeckOpened(card.id, openFactsOf(card));
    window.open(presentPath(card.id), '_blank', 'noopener');
  };

  /* the card's Download is the PowerPoint file File > Download gives (docs/archive/rounds/POLISH.md item 85):
     the same export.run as the editor's row, the file named after the title, "Saved <name>" when
     it lands; the bundle stays under the editor's File > Download */
  const download = async (card: DeckCard) => {
    if (busyDownload !== null) return;
    setBusyDownload(card.id);
    snackbar.show(DOWNLOAD_WORDS.preparing('pptx'));
    try {
      /* the run is one appearance, the deck's own, so the file carries the title alone and no
         appearance tag (the polish round's verifier read "<title> (light).pptx" from a two
         appearance run beside a snackbar naming "<title>.pptx"); the snackbar names the file the
         browser saves: the stored copy's own name on a deployment, where the download is the
         browser's anchor and the page cannot rename it, the title's name on a checkout */
      const file = await exportPowerPoint(card.id, card.appearance);
      const name = file.name ?? fileNameOf(card.title, card.id, 'pptx');
      const saved = await downloadFromPage(file.url, { name });
      snackbar.show(DOWNLOAD_WORDS.saved(saved?.name ?? name));
    } catch (error) {
      snackbar.fail(exportRefusal('pptx', error));
    } finally {
      setBusyDownload(null);
    }
  };

  const moveToTrash = async (card: DeckCard) => {
    setHidden((current) => new Set([...current, card.id]));
    try {
      /* no revision from the listing (it lags the store, rank 7): the store takes its current one */
      await trashStoredDeck({ deckId: card.id });
    } catch (error) {
      setHidden((current) => {
        const next = new Set(current);
        next.delete(card.id);
        return next;
      });
      snackbar.fail(`Move to trash: ${errorMessage(error)}`);
      return;
    }
    recordDeckTrashed(card.id);
    snackbar.show(HOME.movedToTrash, {
      label: HOME.undo,
      run: () => {
        void (async () => {
          try {
            await restoreStoredDeck({ deckId: card.id });
            forgetDeckTrashed(card.id);
            setHidden((current) => {
              const next = new Set(current);
              next.delete(card.id);
              return next;
            });
            await refresh();
          } catch (error) {
            snackbar.fail(`Restore: ${errorMessage(error)}`);
          }
        })();
      },
    });
  };

  const rename = async (card: DeckCard, name: string) => {
    const title = name.trim();
    if (title === '' || title === card.title) return;
    try {
      /* no revision from the listing: the server function takes the store's current revision
         when none is sent (server/decks.ts renameDeckFn), so a card the list drew one revision
         behind is never refused as stale (rank 7, audit-decks rows 34 and 36) */
      const result = await renameStoredDeck({ deckId: card.id, name: title });
      if (!result.ok) {
        snackbar.fail(`Rename: ${result.message}`);
        return;
      }
      setRenamed((current) => ({
        ...current,
        [card.id]: { title: result.title, revision: result.revision },
      }));
      /* the mirror reads the new name too (item 76), so the card the mirror draws before the
         listing catches up, the Open dialog and Import slides all read it */
      updateDeckFacts(card.id, { title: result.title, revision: result.revision });
      setRecentRow(readRecent());
      await refresh();
    } catch (error) {
      snackbar.fail(`Rename: ${errorMessage(error)}`);
    }
  };

  /* one clock for the server's HTML and the first client render (item 112), the live one after */
  const now = useMemo(() => (mounted ? new Date() : new Date(serverNow)), [mounted, serverNow]);
  /* a deck this browser opened that the listing does not hold (item 75): the store's own head
     says whether it exists (its card replaces the mirror's), is in the trash or is gone (the
     mirror forgets it); asked once per deck and page */
  const onUnlisted = useCallback((ids: ReadonlyArray<string>) => {
    for (const id of ids) {
      if (asked.current.has(id)) continue;
      asked.current.add(id);
      void readDeckCard({ deckId: id })
        .then((card) => {
          if (card === null) {
            /* missing, in the trash or no longer the caller's: the trash page asks about it once
               more and drops it unless it is this visitor's deck in the trash */
            forgetDeckOpened(id);
            recordDeckTrashed(id);
            setRecentRow((current) => current.filter((entry) => entry.id !== id));
            return;
          }
          setHeads((current) => ({ ...current, [id]: card }));
          updateDeckFacts(id, {
            title: card.title,
            revision: card.revision,
            appearance: card.appearance,
            firstSlide: card.firstSlide,
            slides: card.slides,
          });
        })
        .catch(() => undefined);
    }
  }, []);
  const visibleRecent = recentRow.filter((entry) => !hidden.has(entry.id));
  /* the view switch and the sort (D2: drawn only beside a list) */
  const tools = (
    <div className="ts-recent-tools">
      {/* the deployment admin's filter (docs/NEXT.md 3.2 H2): drawn once the listing says the
        viewer may show every deck */}
      <Suspense fallback={null}>
        <AdminShowFilter
          admin={admin}
          show={show === 'all' ? 'all' : 'own'}
          onShow={(next) => router.push(listHref(stack, next === 'all'))}
        />
      </Suspense>
      <ViewSwitch
        shape={shape}
        stackHref={listHref(true, show === 'all')}
        onView={(view) => {
          choose({ view });
          if (stack) router.push(listHref(false, show === 'all'));
        }}
      />
      <span className="ts-sort">
        <Select<HomeSort>
          value={settings.sort}
          options={[
            { value: 'opened', label: HOME.sortOpened },
            { value: 'modified', label: HOME.sortModified },
            { value: 'title', label: HOME.sortTitle },
          ]}
          label="Sort by"
          control="home.sort"
          onChange={(sort) => choose({ sort })}
          tip={{ name: 'Sort by', doc: 'The order of the list.' }}
        />
      </span>
    </div>
  );
  /* the page is ready once the store's list or its empty state has rendered, not when the shell
     hydrated: a reader of the page (the specs, the feel probe's D2) would otherwise read the
     list's frame */
  const onShown = useCallback(() => page.current?.setAttribute('data-hydrated', ''), [page]);

  const listProps: ListProps = {
    search,
    shape,
    settings,
    opened,
    mounted,
    now,
    hidden,
    renamed,
    recent: visibleRecent,
    heads,
    busyDownload,
    tools,
    onOpen: open,
    onPresent: present,
    onDownload: (card) => void download(card),
    onTrash: (card) => void moveToTrash(card),
    onRename: (card, name) => void rename(card, name),
    onCopied: () => void refresh(),
    onError: (message) => snackbar.fail(message),
    onUnlisted,
    onClearSearch,
    onShown,
  };

  return (
    <div
      className="ts-recent-body"
      data-shape={shape}
      // the opened order is this browser's alone: without the Recent cookie the list is hidden
      // until mounted, then shown in its final order (L1); with the cookie the server rendered
      // that order already, and a sort the server knows paints once and stays
      data-pending={!mounted && settings.sort === 'opened' && recent.length === 0 ? '' : undefined}
    >
      {/* the store's cards stream behind the facts (SPEC-4 0.29): this browser's own decks are
        drawn as the first cards and the frames stand in for the rest until the listing arrives;
        a refetch keeps the cards on the page; Back from the editor paints the listing it left
        (item 89) */}
      <Suspense fallback={<GridFrame {...listProps} />}>
        <StoreList promise={decks} {...listProps} />
      </Suspense>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The view switcher

const VIEWS: ReadonlyArray<{ shape: HomeShape; label: string; name: string; doc: string }> = [
  { shape: 'covers', label: 'Covers', name: 'Covers', doc: 'One presentation at a time, large.' },
  {
    shape: 'grid',
    label: 'Grid',
    name: 'Grid view',
    doc: 'Cards with a thumbnail of the first slide.',
  },
  {
    shape: 'list',
    label: 'List',
    name: 'List view',
    doc: 'Rows with the title, the last edit and the slide count.',
  },
  { shape: 'stack', label: 'Stack', name: 'Stack', doc: 'Piles that fan out their slides.' },
];

/**
 * The four shapes in one track, the thumb behind the one on screen. Stack is a page of its own, so
 * it is a link that opens in a tab as any link does; the others are the list's setting.
 */
/** The deck list's address: its Stack page or not, every deck of the deployment or the person's own. */
const listHref = (stack: boolean, all: boolean): string =>
  `/decks${stack ? '/stack' : ''}${all ? '?show=all' : ''}`;

function ViewSwitch({
  shape,
  stackHref,
  onView,
}: {
  shape: HomeShape;
  stackHref: string;
  onView: (view: HomeView) => void;
}) {
  const at = VIEWS.findIndex((each) => each.shape === shape);
  return (
    <span className="ts-views" role="group" aria-label="View">
      <span
        className="ts-views-thumb"
        aria-hidden="true"
        style={{ transform: `translateX(${at * 100}%)` }}
      />
      {VIEWS.map((each) => {
        const on = each.shape === shape;
        const shared = {
          className: on ? 'pt-ib is-on' : 'pt-ib',
          'data-control': `home.view.${each.shape}`,
          ...tipProps({ name: each.name, doc: each.doc }),
        };
        if (each.shape === 'stack')
          return (
            <Link
              key={each.shape}
              href={stackHref}
              aria-current={on ? 'page' : undefined}
              {...shared}
            >
              {each.label}
            </Link>
          );
        const view = each.shape;
        return (
          <button
            key={each.shape}
            type="button"
            aria-pressed={on}
            onClick={() => onView(view)}
            {...shared}
          >
            {each.label}
          </button>
        );
      })}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// The admin's filter (docs/NEXT.md 3.2 H2, question 8)

/**
 * The deployment admin's choice between their own and shared decks and every deck the store
 * holds; nothing for anyone else. It waits on the listing's own answer, so the page asks the
 * server nothing more for it.
 */
function AdminShowFilter({
  admin,
  show,
  onShow,
}: {
  admin: Promise<boolean>;
  show: 'own' | 'all';
  onShow: (show: 'own' | 'all') => void;
}) {
  const allowed = use(admin);
  if (!allowed) return null;
  return (
    <span className="ts-sort">
      <Select<'own' | 'all'>
        value={show}
        options={[
          { value: 'own', label: HOME.showOwn },
          { value: 'all', label: HOME.showAll },
        ]}
        label="Show"
        control="home.show"
        onChange={onShow}
        tip={{
          name: 'Show',
          doc: 'Your presentations and the ones shared with you, or every presentation here.',
        }}
      />
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// The frame while the store list streams (SPEC-4 0.29; PP 3.1 item 3)

/**
 * The list's frame while the store listing streams (SPEC-4 0.29): this browser's own decks as
 * real entries first (the mirror's facts, clickable before the store answers;
 * docs/archive/rounds/POLISH.md item 76), then one row of empty entries at the entries' size, so
 * the list arrives into the same height. `aria-busy` names the wait. The recent entries keep
 * their ids and their order in the listed view, so the swap is in place. The head carries the
 * tools only beside entries (D2).
 */
function GridFrame(props: ListProps) {
  const query = useQuery(props.search);
  const recentCards = foldRecent([], props.recent, props.heads).filter(
    (card) => query.trim() === '' || card.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const head = <RecentHead tools={recentCards.length > 0 ? props.tools : null} />;
  const viewProps = (card: DeckCard, index: number): CardViewProps => ({
    card,
    shape: props.shape,
    centre: index === 0,
    mounted: props.mounted,
    now: props.now,
    openedAt: props.opened[card.id],
    renaming: false,
    menuOpen: false,
    tabbable: index === 0,
    plate: !(card.id in props.heads),
    onOpen: () => props.onOpen(card),
    onMenu: () => undefined,
    onRename: () => undefined,
    onCancelRename: () => undefined,
  });
  if (props.shape === 'list') {
    return (
      <>
        {head}
        <FrameRows
          recent={recentCards.map((card, i) => (
            <DeckRowView key={card.id} {...viewProps(card, i)} />
          ))}
        />
      </>
    );
  }
  if (props.shape === 'covers') {
    if (recentCards.length === 0)
      return (
        <>
          {head}
          <FrameCovers />
        </>
      );
    return (
      <>
        {head}
        <ul
          className="ts-cards ts-covers"
          data-control="home.pending"
          aria-busy="true"
          aria-label={`${HOME.recent}, loading`}
        >
          <li className="ts-covers-new" />
          {recentCards.map((card, i) => (
            <DeckCardView key={card.id} {...viewProps(card, i)} />
          ))}
        </ul>
        <div className="ts-dock" aria-hidden="true">
          <div className="ts-dock-bar" />
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      <FrameCards piles={props.shape === 'stack'}>
        {recentCards.map((card, i) => (
          <DeckCardView key={card.id} {...viewProps(card, i)} />
        ))}
      </FrameCards>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// The store's list: the grid or the rows, the card menu, the in place rename, Make a copy

/**
 * The last listing this browser drew, kept in the module (docs/archive/rounds/POLISH.md item 89): Back from the
 * editor mounts the page again with a new listing promise, and without this the grid would show
 * its frames until the store answered; with it the cards paint at once and the new listing
 * replaces them when it lands. Never read on the server, where the module is shared by every
 * request.
 */
let lastListing: DeckCard[] | null = null;

function rememberListing(list: ReadonlyArray<DeckCard>): void {
  if (typeof window !== 'undefined') lastListing = [...list];
}

function StoreList({ promise, ...props }: ListProps & { promise: Promise<DeckCard[]> }) {
  const kept = typeof window === 'undefined' ? null : lastListing;
  return kept === null ? (
    <StreamedStoreList promise={promise} {...props} />
  ) : (
    <KeptStoreList promise={promise} kept={kept} {...props} />
  );
}

function StreamedStoreList({ promise, ...props }: ListProps & { promise: Promise<DeckCard[]> }) {
  const list = useStreamedList(promise);
  useEffect(() => rememberListing(list), [list]);
  return <DeckList list={list} {...props} />;
}

function KeptStoreList({
  promise,
  kept,
  ...props
}: ListProps & { promise: Promise<DeckCard[]>; kept: DeckCard[] }) {
  const [list, setList] = useState<DeckCard[]>(kept);
  useEffect(() => {
    let alive = true;
    Promise.resolve(promise)
      .then((next) => {
        if (!alive) return;
        rememberListing(next);
        setList(next);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [promise]);
  return <DeckList list={list} {...props} />;
}

/** A rename the store answered: the title and the revision the card shows until the listing agrees. */
type RenamedCard = { title: string; revision: number };

/** The listing with the answered renames applied where the listing is still behind them. */
function applyRenames(
  list: ReadonlyArray<DeckCard>,
  renamed: Readonly<Record<string, RenamedCard>>,
): DeckCard[] {
  return list.map((card) => {
    const over = renamed[card.id];
    return over !== undefined && card.revision < over.revision
      ? { ...card, title: over.title, revision: over.revision }
      : card;
  });
}

type ListProps = {
  /** the search's query, read by the list alone (D4) */
  search: QueryStore;
  /** how the list is drawn */
  shape: HomeShape;
  settings: HomeSettings;
  opened: Record<string, string>;
  mounted: boolean;
  now: Date;
  hidden: ReadonlySet<string>;
  /** the renames the store answered, applied over the listing until it catches up (rank 7) */
  renamed: Readonly<Record<string, RenamedCard>>;
  /** this browser's decks, folded into the grid as its first cards (items 75 and 76) */
  recent: ReadonlyArray<RecentEntry>;
  /** the store's own card for an unlisted deck the page asked about (item 75) */
  heads: Readonly<Record<string, DeckCard>>;
  /** the card whose PowerPoint file is being made (item 85) */
  busyDownload: string | null;
  /** the view switch and the sort, drawn in the head beside a list (D2) */
  tools: ReactNode;
  onOpen: (card: DeckCard, newTab?: boolean) => void;
  onPresent: (card: DeckCard) => void;
  onDownload: (card: DeckCard) => void;
  onTrash: (card: DeckCard) => void;
  onRename: (card: DeckCard, name: string) => void;
  onCopied: (deckId: string) => void;
  onError: (message: string) => void;
  /** the decks of this browser the listing does not hold, each time it lands (item 75) */
  onUnlisted?: (ids: ReadonlyArray<string>) => void;
  /** empties the search field, from the no match state's Clear Search */
  onClearSearch: () => void;
  /** the list (or the empty state) is on the page with its handlers attached */
  onShown: () => void;
};

/** The control of an entry the walk keeps when it moves: the open link, the title or More. */
const WALK_KINDS = ['home.open.', 'home.title.', 'home.more.'] as const;

/** The control of the same kind in another entry, by the deck's id. */
function walkTarget(root: HTMLElement, kind: string, deckId: string): HTMLElement | null {
  return (
    root.querySelector<HTMLElement>(`[data-control="${kind}${CSS.escape(deckId)}"]`) ??
    root.querySelector<HTMLElement>(`[data-control="home.open.${CSS.escape(deckId)}"]`)
  );
}

/** How many decks one row of the list holds: the ones that stand level with the first. */
function gridColumns(root: HTMLElement): number {
  const decks = [...root.querySelectorAll<HTMLElement>(':scope > [data-deck]')];
  const second = decks.findIndex((deck) => deck.offsetTop !== decks[0]?.offsetTop);
  return Math.max(1, second === -1 ? decks.length : second);
}

function DeckList({
  list: listed,
  search,
  shape,
  settings,
  opened,
  mounted,
  now,
  hidden,
  renamed,
  recent,
  heads,
  busyDownload,
  tools,
  onOpen,
  onPresent,
  onDownload,
  onTrash,
  onRename,
  onCopied,
  onError,
  onUnlisted,
  onClearSearch,
  onShown,
}: ListProps & { list: ReadonlyArray<DeckCard> }) {
  const router = useRouter();
  useLayoutEffect(() => onShown(), [onShown]);
  const query = useQuery(search);
  /* the answered renames over every card, the folded ones included: an anonymous visitor's
     cards are this browser's Recent record and the store's own heads (docs/NEXT.md 3.2 H2 lists
     no store deck to them), so a rename applied to the listing alone left the card on the head's
     old title (decks.card.rename-enter, red since H2) */
  const list = useMemo(
    () => applyRenames(foldRecent(listed, recent, heads), renamed),
    [listed, renamed, recent, heads],
  );
  /* the decks of this browser the listing does not hold, once the listing has landed */
  const listedIds = useMemo(() => new Set(listed.map((card) => card.id)), [listed]);
  const listedKey = listed.map((card) => card.id).join('|');
  const unlistedKey = recent
    .filter((entry) => !listed.some((card) => card.id === entry.id))
    .map((entry) => entry.id)
    .join('|');
  const onUnlistedRef = useRef(onUnlisted);
  onUnlistedRef.current = onUnlisted;
  useEffect(() => {
    if (unlistedKey !== '') onUnlistedRef.current?.(unlistedKey.split('|'));
  }, [listedKey, unlistedKey]);
  const [menu, setMenu] = useState<CardMenuState | null>(null);
  /* a press on the open card's More closes its menu (docs/REBUILD.md G8) */
  const toggleMenu = (deckId: string, anchor: HTMLElement) =>
    setMenu((open) => (open?.anchor === anchor ? null : { deckId, anchor }));
  const [renaming, setRenaming] = useState<string | null>(null);
  const [copying, setCopying] = useState<DeckCard | null>(null);
  /* a menu or a dialog left open is closed when Next hides the page (docs: preserving UI state) */
  useLayoutEffect(
    () => () => {
      setMenu(null);
      setCopying(null);
    },
    [],
  );

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = list.filter(
      (card) =>
        !hidden.has(card.id) && (needle === '' || card.title.toLowerCase().includes(needle)),
    );
    return sortCards(filtered, settings.sort, opened);
  }, [list, hidden, query, settings.sort, opened]);

  /* the walk (D4): one entry of the list is the tab stop, the last one focused, else the first */
  const [active, setActive] = useState<string | null>(null);
  const walked = visible.some((card) => card.id === active) ? active : (visible[0]?.id ?? null);
  const listRoot = useRef<HTMLElement | null>(null);

  /* the deck in the middle of the covers. When it leaves the list its place takes the next one, so
     a deck moved to the trash never throws the reader back to the start */
  const covers = useRef<CoversHandle>(null);
  const [middle, setMiddle] = useState<string | null>(null);
  const middlePlace = useRef(0);
  const found = visible.findIndex((card) => card.id === middle);
  const place = Math.min(found === -1 ? middlePlace.current : found, visible.length - 1);
  const centre = visible[Math.max(0, place)];
  useEffect(() => {
    middlePlace.current = Math.max(0, place);
  }, [place]);

  /* the page's room is the middle deck's; the other shapes take the first deck's */
  const lead = shape === 'covers' ? centre : visible[0];
  const roomH = lead?.room.h;
  const roomC = lead?.room.c;
  useLayoutEffect(() => {
    stampRoom(roomH === undefined || roomC === undefined ? null : { h: roomH, c: roomC });
  }, [roomH, roomC]);

  /* with nothing focused the arrows turn the covers and Enter opens the one in the middle */
  const coverKeys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  coverKeys.current = (event) => {
    if (shape !== 'covers' || centre === undefined || event.defaultPrevented) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target !== document.body) return;
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step !== 0) {
      event.preventDefault();
      covers.current?.step(step);
    } else if (event.key === 'Enter') onOpen(centre);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => coverKeys.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* D3: the pointer on an entry makes sure the editor's shell is cached, once per entry and page
     (the link's viewport prefetch usually has it already). The shell only: a full prefetch
     started at the hover was still in flight at the click and the navigation waited for it
     (170 ms against 62 on the shell; docs/rebuild/lane-5.md) */
  const prefetched = useRef<Set<string>>(new Set());
  const prefetchEdit = (deckId: string) => {
    if (prefetched.current.has(deckId)) return;
    prefetched.current.add(deckId);
    router.prefetch(editPath(deckId), { kind: 'shell' });
  };

  const tabStop = shape === 'covers' ? (centre?.id ?? null) : walked;

  /* moves the walk to an entry: the focus lands at once and the covers follow it */
  const walkTo = (root: HTMLElement, kind: string, deckId: string) => {
    setActive(deckId);
    if (shape === 'covers') setMiddle(deckId);
    walkTarget(root, kind, deckId)?.focus({ preventScroll: shape === 'covers' });
    if (shape === 'covers') covers.current?.goTo(deckId);
  };

  const cardById = (deckId: string): DeckCard | undefined =>
    list.find((card) => card.id === deckId);

  const onWalkKey = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, form') !== null) return;
    const root = listRoot.current;
    const entry = target.closest<HTMLElement>('[data-deck]');
    if (root === null || entry === null) return;
    const deckId = entry.dataset['deck'] ?? '';
    const index = visible.findIndex((card) => card.id === deckId);
    if (index < 0) return;
    const control = target.getAttribute('data-control') ?? '';
    const kind = WALK_KINDS.find((each) => control.startsWith(each)) ?? 'home.open.';
    const step = shape === 'grid' || shape === 'stack' ? gridColumns(root) : 1;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
        next = index + 1;
        break;
      case 'ArrowLeft':
        next = index - 1;
        break;
      case 'ArrowDown':
        next = index + step;
        break;
      case 'ArrowUp':
        next = index - step;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = visible.length - 1;
        break;
      case 'Delete':
      case 'Backspace': {
        if (event.repeat) return;
        event.preventDefault();
        const card = visible[index]!;
        /* the focus goes to the neighbour before the entry leaves, in the same task */
        const neighbour = visible[index + 1] ?? visible[index - 1];
        if (neighbour !== undefined) walkTo(root, kind, neighbour.id);
        onTrash(card);
        return;
      }
      default:
        return;
    }
    event.preventDefault();
    const clamped = Math.max(0, Math.min(visible.length - 1, next));
    const card = visible[clamped];
    if (card === undefined || clamped === index) return;
    walkTo(root, kind, card.id);
  };

  const onWalkFocus = (event: ReactFocusEvent<HTMLElement>) => {
    const entry = event.target.closest<HTMLElement>('[data-deck]');
    const deckId = entry?.dataset['deck'];
    if (deckId === undefined) return;
    if (deckId !== active) setActive(deckId);
    /* the keyboard's focus brings its cover to the middle; a press does that itself, on release */
    if (shape === 'covers' && deckId !== centre?.id && event.target.matches(':focus-visible'))
      covers.current?.goTo(deckId);
  };

  const onMenuSelect = (item: MenuItem) => {
    const state = menu;
    setMenu(null);
    if (state === null) return;
    const card = cardById(state.deckId);
    if (card === undefined) return;
    switch (item.id) {
      case 'home.card.open':
        onOpen(card);
        return;
      case 'home.card.openNewTab':
        onOpen(card, true);
        return;
      case 'home.card.present':
        onPresent(card);
        return;
      case 'home.card.rename':
        setRenaming(card.id);
        return;
      case 'home.card.copy':
        setCopying(card);
        return;
      case 'home.card.download':
        onDownload(card);
        return;
      case 'home.card.trash':
        onTrash(card);
        return;
      default:
        return;
    }
  };

  const onMenuClose = (_reason: MenuCloseReason) => setMenu(null);

  const rename = (card: DeckCard, name: string) => {
    setRenaming(null);
    onRename(card, name);
  };

  const shown = list.filter((card) => !hidden.has(card.id));

  /* the entries' callbacks reach this render's handlers through a ref, so an entry whose facts did
     not change skips its render on a keystroke in search (D4, input to paint) */
  /* a press on a cover beside the middle one brings it there; the one in the middle opens. A key or
     an assistive press (`detail` 0) opens at once, and so does every card of the other shapes */
  const press = (card: DeckCard, detail: number) => {
    if (shape === 'covers' && detail !== 0 && card.id !== centre?.id) covers.current?.goTo(card.id);
    else onOpen(card);
  };
  const handlers = useRef({ press, prefetchEdit, toggleMenu, rename });
  handlers.current = { press, prefetchEdit, toggleMenu, rename };

  const viewProps = (card: DeckCard): CardViewProps => ({
    card,
    shape,
    centre: card.id === centre?.id,
    mounted,
    now,
    openedAt: opened[card.id],
    renaming: renaming === card.id,
    menuOpen: menu?.deckId === card.id,
    busy: busyDownload === card.id,
    tabbable: card.id === tabStop,
    plate: !listedIds.has(card.id) && !(card.id in heads),
    onOpen: (detail) => handlers.current.press(card, detail),
    onHover: () => handlers.current.prefetchEdit(card.id),
    onMenu: (anchor) => handlers.current.toggleMenu(card.id, anchor),
    onRename: (name) => handlers.current.rename(card, name),
    onCancelRename: () => setRenaming(null),
  });

  return (
    <>
      {shown.length === 0 ? (
        /* an empty list is the template, large (D2); the marker stays for readers */
        <div className="ts-home-empty-figure" data-control="home.empty" data-empty="">
          <h2 id="ts-recent-heading" className="ts-visually-hidden">
            {HOME.startNew}
          </h2>
          <StartTiles as="empty" />
        </div>
      ) : (
        <>
          <RecentHead tools={tools} />
          {visible.length === 0 ? (
            /* a search with no match (SPEC-4 1.10): one line and Clear Search, in the space the
               rows held, so the band and the bar above never move */
            <div className="ts-home-empty-figure" data-control="home.empty">
              <section className="ts-empty ts-decks-empty" data-control="empty">
                <p className="ts-empty-title">{HOME_EMPTY.noMatch(query.trim())}</p>
                <button
                  type="button"
                  className="pt-ib"
                  data-control="home.empty.clear"
                  onClick={onClearSearch}
                  {...tipProps({
                    name: HOME_EMPTY.clear,
                    doc: 'Empties the search field and shows every presentation.',
                  })}
                >
                  {HOME_EMPTY.clear}
                </button>
              </section>
            </div>
          ) : shape === 'covers' && centre !== undefined ? (
            <>
              <Covers
                cards={visible}
                centre={centre.id}
                onCentre={setMiddle}
                handle={covers}
                root={(el) => {
                  listRoot.current = el;
                }}
                onKeyDown={onWalkKey}
                onFocus={onWalkFocus}
              >
                {visible.map((card) => (
                  <HeldCardView key={card.id} {...viewProps(card)} />
                ))}
              </Covers>
              <Dock
                cards={visible}
                centre={centre.id}
                onPick={(deckId) => covers.current?.goTo(deckId)}
                start={<GtBrandTile className="ts-dock-item ts-dock-start" />}
              />
            </>
          ) : shape !== 'list' ? (
            <ul
              ref={(el) => {
                listRoot.current = el;
              }}
              className={shape === 'stack' ? 'ts-cards ts-piles' : 'ts-cards'}
              data-control="home.cards"
              aria-label={HOME.recent}
              onKeyDown={onWalkKey}
              onFocus={onWalkFocus}
            >
              <StartTiles as="cells" />
              {visible.map((card) => (
                <HeldCardView key={card.id} {...viewProps(card)} />
              ))}
            </ul>
          ) : (
            <>
              <StartTiles as="row" />
              <table
                ref={(el) => {
                  listRoot.current = el;
                }}
                className="ts-rows"
                data-control="home.rows"
                aria-label={HOME.recent}
                onKeyDown={onWalkKey}
                onFocus={onWalkFocus}
              >
                <RowsHead />
                <tbody>
                  {visible.map((card) => (
                    <HeldRowView key={card.id} {...viewProps(card)} />
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}

      {menu !== null ? (
        <Menu
          id="home-card-menu"
          items={CARD_MENU_ITEMS}
          context={DEFAULT_MENU_CONTEXT}
          label="Presentation actions"
          anchor={{ kind: 'element', element: menu.anchor }}
          placement="below"
          onSelect={onMenuSelect}
          onClose={onMenuClose}
          returnFocusTo={menu.anchor}
          autoFocus
        />
      ) : null}

      {copying !== null ? (
        <CopyDialog
          card={copying}
          onClose={() => setCopying(null)}
          onCopied={(deckId) => {
            setCopying(null);
            onCopied(deckId);
          }}
          onError={(message) => onError(`${DIALOGS.makeCopy.title}: ${message}`)}
        />
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Cards and rows

/**
 * Two entries' props are the same when every fact is: the callbacks are left out, since the list
 * hands each entry callbacks that call its latest handlers (DeckList `handlers`).
 */
function sameEntry(a: CardViewProps, b: CardViewProps): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof CardViewProps>;
  for (const key of keys) {
    const x = a[key];
    const y = b[key];
    if (typeof x === 'function' && typeof y === 'function') continue;
    if (!Object.is(x, y)) return false;
  }
  return true;
}

type CardViewProps = {
  card: DeckCard;
  shape: HomeShape;
  /** the deck in the middle of the covers */
  centre: boolean;
  /** this browser's values (opened, the local date form) are drawn only after hydration */
  mounted: boolean;
  now: Date;
  openedAt?: string;
  renaming: boolean;
  menuOpen: boolean;
  /** the card's PowerPoint file is being made (item 85) */
  busy?: boolean;
  /** the entry is the list's one tab stop (D4) */
  tabbable: boolean;
  /** the thumbnail is not asked for yet: the deck is this browser's memory alone until the listing or a head confirms it */
  plate?: boolean;
  /** `detail` is the click's: 0 for a key */
  onOpen: (detail: number) => void;
  /** the pointer reached the entry (D3) */
  onHover?: () => void;
  onMenu: (anchor: HTMLElement) => void;
  onRename: (name: string) => void;
  onCancelRename: () => void;
};

/** The entry's thumbnail under the deck's view transition name, which the editor's stage shares (D3). */
function NamedThumb({
  card,
  plate,
  size = 'card',
  sharp = false,
}: {
  card: DeckCard;
  plate: boolean;
  size?: ThumbSize;
  sharp?: boolean;
}) {
  return (
    <ViewTransition name={deckStageTransitionName(card.id)} share={DECK_MORPH_CLASS} default="none">
      <Thumb card={card} plate={plate} size={size} sharp={sharp} />
    </ViewTransition>
  );
}

/**
 * The sheets under a pile's first slide: the deck's next slides, else blank sheets for the slides
 * the listing did not name, so a pile is as thick as its deck up to five.
 */
function Sheets({ card, plate }: { card: DeckCard; plate: boolean }) {
  const under = Math.min(4, Math.max(0, card.slides - 1));
  return Array.from({ length: under }, (_, i) => {
    const slide = card.nextSlides?.[i];
    return (
      <span key={slide ?? i} className="ts-pile-sheet">
        {slide === undefined || plate ? null : <Thumb card={{ ...card, slide }} />}
      </span>
    );
  });
}

/** A card's author when the listing carries one (B7's `updatedBy`, the display name of rank 4). */
type CardWithAuthor = DeckCard & { updatedBy?: string };

/** "Opened 2 hours ago" from this browser, else "Edited yesterday at 2:02 PM" from the store (3.6). */
function whenLine(card: DeckCard, mounted: boolean, now: Date, openedAt?: string): string {
  if (openedAt !== undefined) return HOME.opened(timeAgo(openedAt, now));
  // the server renders the ISO date; the reader's zone and form take over after hydration
  if (!mounted) return HOME.edited(card.updatedAt.slice(0, 10));
  return editedLine(card.updatedAt, now, (card as CardWithAuthor).updatedBy);
}

function MoreButton({
  card,
  open,
  tabbable,
  onMenu,
}: {
  card: DeckCard;
  open: boolean;
  /** only the walk's entry keeps its More in the tab order (D4) */
  tabbable: boolean;
  onMenu: (anchor: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      tabIndex={tabbable ? 0 : -1}
      className={open ? 'pt-ib pt-icon ts-hm-card-more is-on' : 'pt-ib pt-icon ts-hm-card-more'}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? 'home-card-menu' : undefined}
      data-control={`home.more.${card.id}`}
      onClick={(event) => onMenu(event.currentTarget)}
      {...tipProps({
        name: 'More actions',
        doc: `Open, present, rename, copy, download or trash ${card.title}.`,
      })}
    >
      <Icon name="ellipsis-vertical" />
    </button>
  );
}

function RenameField({
  card,
  onRename,
  onCancel,
}: {
  card: DeckCard;
  onRename: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(card.title);
  const field = useRef<HTMLInputElement>(null);
  useMountEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus();
    el.select();
    /* the whole title selected scrolls the field to its end; the seller reads the start (item 97) */
    el.scrollLeft = 0;
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onRename(value);
  };
  return (
    <form className="ts-hm-card-rename" onSubmit={submit}>
      <input
        ref={field}
        type="text"
        value={value}
        aria-label="Rename"
        data-control={`home.rename.${card.id}`}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => onRename(value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
      />
    </form>
  );
}

/**
 * The GT brand deck card's cover (`GT_BRAND_COVER`): the example deck's first slide over the GT
 * mark on the template's ink plate, which shows until the picture paints. The GT mark is the
 * template's content here (docs/brand.md 134 to 139), never the product's. The `img` keeps no
 * load state: a cached file can finish loading before hydration, before any load handler exists.
 */
function GtBrandCover() {
  return (
    <span className="ts-template-cover">
      <GtMark size={36} />
      <img
        src={GT_BRAND_COVER}
        width={GT_COVER.width}
        height={GT_COVER.height}
        alt=""
        decoding="async"
      />
    </span>
  );
}

function DeckCardView({
  card,
  shape,
  centre,
  mounted,
  now,
  openedAt,
  renaming,
  menuOpen,
  busy = false,
  tabbable,
  plate = false,
  onOpen,
  onHover,
  onMenu,
  onRename,
  onCancelRename,
}: CardViewProps) {
  return (
    <li
      className={
        centre && shape === 'covers'
          ? 'ts-hm-card is-centre'
          : renaming
            ? 'ts-hm-card is-renaming'
            : 'ts-hm-card'
      }
      data-deck={card.id}
      data-control={`home.card.${card.id}`}
      data-busy={busy ? '' : undefined}
      onPointerEnter={onHover}
    >
      <Link
        href={editPath(card.id)}
        className="ts-hm-card-open"
        data-control={`home.open.${card.id}`}
        aria-label={card.title}
        tabIndex={tabbable ? 0 : -1}
        onClick={(event) => {
          event.preventDefault();
          onOpen(event.detail);
        }}
      >
        {shape === 'stack' ? <Sheets card={card} plate={plate} /> : null}
        <NamedThumb
          card={card}
          plate={plate}
          size={shape === 'covers' ? 'cover' : 'card'}
          sharp={shape === 'covers' && centre}
        />
      </Link>
      <div className="ts-hm-card-body">
        {renaming ? (
          <RenameField card={card} onRename={onRename} onCancel={onCancelRename} />
        ) : (
          /* the title is the pointer's second way in; the keyboard's is the open link */
          <Link
            href={editPath(card.id)}
            className="ts-hm-card-title"
            data-control={`home.title.${card.id}`}
            tabIndex={-1}
            onClick={(event) => {
              event.preventDefault();
              onOpen(event.detail);
            }}
          >
            <span className="ts-hm-card-title-text">{card.title}</span>
          </Link>
        )}
        {renaming ? null : (
          <span className="ts-hm-card-when" suppressHydrationWarning>
            {busy ? DOWNLOAD_WORDS.preparing('pptx') : whenLine(card, mounted, now, openedAt)}
            {shape === 'grid' || busy
              ? null
              : `, ${card.slides} ${card.slides === 1 ? 'slide' : 'slides'}`}
          </span>
        )}
        {renaming ? null : (
          <MoreButton card={card} open={menuOpen} tabbable={tabbable} onMenu={onMenu} />
        )}
      </div>
    </li>
  );
}

/**
 * The head of the rows (docs/NEXT.md 4.1.3 item 10): the name with its thumbnail, when this
 * browser last opened the deck or when it was last edited, the slide count and the actions.
 */
function RowsHead() {
  return (
    <thead>
      <tr>
        <th scope="col">{DECKS_PAGE.name}</th>
        <th scope="col">{DECKS_PAGE.lastOpened}</th>
        <th scope="col">{DECKS_PAGE.slides}</th>
        <th scope="col">
          <span className="ts-visually-hidden">{DECKS_PAGE.actions}</span>
        </th>
      </tr>
    </thead>
  );
}

/**
 * One row (docs/NEXT.md 4.1.3 item 10): the first slide's capture as the open link, the title, the
 * when line, the slide count and the More button. The inner classes are the card's
 * (`.ts-hm-card-thumb`, `-title`, `-when`, `-more`), so a reader of a deck's entry finds the same
 * parts in either view. Under 640 px the when line moves under the title. The open link is the
 * row's keyboard stop and carries the title as its name (D4).
 */
function DeckRowView({
  card,
  mounted,
  now,
  openedAt,
  renaming,
  menuOpen,
  busy = false,
  tabbable,
  plate = false,
  onOpen,
  onHover,
  onMenu,
  onRename,
  onCancelRename,
}: CardViewProps) {
  const when = busy
    ? DOWNLOAD_WORDS.preparing('pptx')
    : openedAt !== undefined
      ? HOME.opened(timeAgo(openedAt, now))
      : mounted
        ? shortDate(card.updatedAt, now)
        : card.updatedAt.slice(0, 10);
  return (
    <tr
      className="ts-row"
      data-deck={card.id}
      data-control={`home.card.${card.id}`}
      data-busy={busy ? '' : undefined}
      onPointerEnter={onHover}
    >
      <td className="ts-row-title">
        <span className="ts-row-name">
          <Link
            href={editPath(card.id)}
            className="ts-hm-card-open ts-row-open"
            data-control={`home.open.${card.id}`}
            aria-label={card.title}
            tabIndex={tabbable ? 0 : -1}
            onClick={(event) => {
              event.preventDefault();
              onOpen(event.detail);
            }}
          >
            <NamedThumb card={card} plate={plate} size="row" />
          </Link>
          {renaming ? (
            <span className="ts-row-label">
              <RenameField card={card} onRename={onRename} onCancel={onCancelRename} />
            </span>
          ) : (
            <span className="ts-row-label">
              <Link
                href={editPath(card.id)}
                className="ts-hm-card-title"
                data-control={`home.title.${card.id}`}
                tabIndex={-1}
                onClick={(event) => {
                  event.preventDefault();
                  onOpen(event.detail);
                }}
              >
                <span className="ts-hm-card-title-text">{card.title}</span>
              </Link>
              <span className="ts-row-when-under" suppressHydrationWarning aria-hidden="true">
                {when}
              </span>
            </span>
          )}
        </span>
      </td>
      <td className="ts-row-when ts-hm-card-when" suppressHydrationWarning>
        {when}
      </td>
      <td className="ts-row-count">{card.slides}</td>
      {/* the More button leaves while the field is open, as on the card: the menu that opened
          Rename gives the focus back to its button, which would close the field at once */}
      <td className="ts-row-more">
        {renaming ? null : (
          <MoreButton card={card} open={menuOpen} tabbable={tabbable} onMenu={onMenu} />
        )}
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------------------------
// The card's Download (docs/archive/rounds/POLISH.md item 85): the PowerPoint file of the whole deck

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The stored address of a PowerPoint file of the deck, and the name the store serves it under:
 * `export.run` with the Perfect mode in the deck's own appearance (one theme, so the name is the
 * title with no appearance tag, docs/archive/rounds/POLISH.md items 85 and 86), through the same server
 * functions the editor's row and the print route use (a sync export on a deployment, a job on a
 * checkout). The address answers the file as an attachment; `downloadFromPage` saves it under
 * the title.
 */
async function exportPowerPoint(
  deckId: string,
  appearance: 'light' | 'dark',
): Promise<{ url: string; name: string | null }> {
  const input = {
    format: 'pptx' as const,
    mode: 'flatten' as const,
    theme: [appearance],
    verify: false,
  };
  /* loaded at the click: the module carries the export planner and with it the deck schema, which
     the list never needs (docs/rebuild/lane-5.md, G10) */
  const { EXPORT_POLL_MS, exportCapabilities, pollExport, startExport, syncExport } =
    await import('../rpc/download');
  const caps = await exportCapabilities();
  if (caps.sync) {
    const answer = await syncExport({ deckId, input });
    const file = answer.files.find((each) => each.name.endsWith('.pptx'));
    if (file?.url === undefined || file.url === null) throw new Error('no PowerPoint file');
    return { url: downloadAddress(file.url), name: file.name };
  }
  const job = await startExport({ deckId, input });
  for (;;) {
    const poll = await pollExport({ jobId: job.jobId });
    if (poll.status === 'failed') throw new Error(poll.error ?? 'the export failed');
    if (poll.status === 'done') {
      const file = poll.downloads?.find((each) => each.name.endsWith('.pptx'));
      if (file === undefined) throw new Error('no PowerPoint file');
      return { url: downloadAddress(file.url), name: file.name };
    }
    await sleep(EXPORT_POLL_MS);
  }
}

/** A stored copy is asked for as an attachment (Vercel Blob honours `download=1`); a route of ours already is one. */
function downloadAddress(url: string): string {
  if (url.startsWith('/')) return url;
  return `${url}${url.includes('?') ? '&' : '?'}download=1`;
}

/**
 * The one sentence a refused export shows (docs/archive/rounds/POLISH.md item 82): the store's and the worker's
 * words never reach the seller; the format is named and the advice is to try again.
 */
function exportRefusal(format: 'pptx' | 'pdf', error: unknown): string {
  console.error(`turboslide download: the ${format} export was refused`, error);
  return DOWNLOAD_WORDS.notMade(format);
}

// ---------------------------------------------------------------------------------------------
// Make a copy (SPEC 6.5, 12 "Dialogs")

function CopyDialog({
  card,
  onClose,
  onCopied,
  onError,
}: {
  card: DeckCard;
  onClose: () => void;
  onCopied: (deckId: string) => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(`Copy of ${card.title}`);
  const [removeNotes, setRemoveNotes] = useState(false);
  const [copyComments, setCopyComments] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy || name.trim() === '') return;
    setBusy(true);
    // the tab opens inside the click, before the copy's round trip, so a popup rule lets it
    // through; it is pointed at the copy once the store answers
    const tab = window.open('', '_blank');
    try {
      /* no revision from the listing (rank 7, audit-decks row 37: the copy failed three times
         on a stale card and worked on a fresh one) */
      const copy = await copyStoredDeck({
        deckId: card.id,
        name: name.trim(),
        removeNotes,
        ...(copyComments ? { copyComments: true } : {}),
      });
      recordDeckOpened(copy.deckId, {
        title: name.trim(),
        appearance: card.appearance,
        firstSlide: card.firstSlide,
        revision: 0,
        slides: card.slides,
      });
      if (tab !== null) tab.location.href = editPath(copy.deckId);
      else window.location.assign(editPath(copy.deckId));
      onCopied(copy.deckId);
    } catch (error) {
      tab?.close();
      setBusy(false);
      onError(errorMessage(error));
    }
  };

  return (
    <Dialog
      title={DIALOGS.makeCopy.title}
      control="home.copy"
      onClose={onClose}
      width={480}
      cancel
      cancelLabel={DIALOGS.makeCopy.cancel}
      actions={[
        {
          label: busy ? 'Copying' : DIALOGS.makeCopy.ok,
          primary: true,
          disabled: busy || name.trim() === '',
          onClick: () => void submit(),
          control: 'home.copy.ok',
          doc: 'Copies the presentation and opens the copy in a new tab',
        },
      ]}
    >
      <label className="ts-dialog-field">
        <span className="ts-dialog-field-label">{DIALOGS.makeCopy.name}</span>
        <input
          type="text"
          value={name}
          data-select="all"
          data-control="home.copy.name"
          aria-label={DIALOGS.makeCopy.name}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
          {...tipProps({ name: DIALOGS.makeCopy.name, doc: 'The title of the copy' })}
        />
      </label>
      <DialogCheck
        label={DIALOGS.makeCopy.removeNotes}
        checked={removeNotes}
        onChange={setRemoveNotes}
        control="home.copy.remove-notes"
        doc="The copy carries no speaker notes; a copy you make as a viewer or commenter never does"
      />
      <DialogCheck
        label={DIALOGS.makeCopy.copyComments}
        checked={copyComments}
        onChange={setCopyComments}
        control="home.copy.copy-comments"
        doc="The comment threads travel with the copy"
      />
    </Dialog>
  );
}

/* the list's entries, rendered again only when their facts change (sameEntry) */
const HeldCardView = memo(DeckCardView, sameEntry);
const HeldRowView = memo(DeckRowView, sameEntry);
