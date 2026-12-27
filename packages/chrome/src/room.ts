import type { CSSProperties } from 'react';

/**
 * The room (docs/redesign/WASH.md 1 and 2): the hue and the chroma every tone of the interface is
 * mixed from. A deck gives the window its room. A coloured slide wins, then a theme with a colour
 * of its own (deck-room.ts), and a deck in the plain colours takes one of twelve hues by its id, so
 * every deck is its own place and keeps it on every page and in every browser. tokens.css reads the
 * pair as `--ts-room-slide-h` and `--ts-room-slide-c`; Customize's own hue and strength win over it.
 *
 * The boot script stamps the room of the deck in the address before the first paint, from the
 * record of the rooms this browser last saw, else from the id, so no page changes colour as it
 * loads. This module is shared with that script and imports nothing.
 */

export type Room = {
  /** the hue, 0 to 359 */
  h: number;
  /** the chroma, 0 to 0.2 */
  c: number;
};

/** The room of a page that shows no deck. */
export const DEFAULT_ROOM: Room = { h: 264, c: 0.12 };

/** The hues a plain deck may take, far enough apart to tell two decks from each other. */
export const ROOM_HUES = [264, 232, 200, 172, 148, 122, 96, 72, 48, 28, 10, 348] as const;

/** Which of the hues an id takes: FNV-1a over its characters. */
export function roomIndexOf(deckId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < deckId.length; i += 1)
    hash = Math.imul(hash ^ deckId.charCodeAt(i), 16777619) >>> 0;
  return hash % ROOM_HUES.length;
}

/** The room of a deck known by its id alone. */
export function roomOfId(deckId: string): Room {
  return { h: ROOM_HUES[roomIndexOf(deckId)] ?? DEFAULT_ROOM.h, c: DEFAULT_ROOM.c };
}

export function sameRoom(a: Room, b: Room): boolean {
  return a.h === b.h && a.c === b.c;
}

/** The two custom properties of a room, for a card's `style` or the root. */
export function roomStyle(
  room: Room,
): CSSProperties & Record<'--ts-room-slide-h' | '--ts-room-slide-c', string> {
  return { '--ts-room-slide-h': String(room.h), '--ts-room-slide-c': String(room.c) };
}

/** Writes the room of the window; null goes back to the default. */
export function stampRoom(room: Room | null, root: HTMLElement = document.documentElement): void {
  const style = roomStyle(room ?? DEFAULT_ROOM);
  for (const [name, value] of Object.entries(style)) root.style.setProperty(name, value);
}

/** The rooms this browser saw last, by deck: `[hue, chroma]`, newest last. */
export const ROOMS_STORAGE = 'ts-rooms';
const ROOMS_MAX = 60;

type StoredRooms = Record<string, [number, number]>;

function readRooms(): StoredRooms {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(ROOMS_STORAGE) ?? '{}');
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as StoredRooms)
      : {};
  } catch {
    return {};
  }
}

/** Keeps the room a deck was last seen in, for the first paint of its next page. */
export function rememberRoom(deckId: string, room: Room): void {
  try {
    const rooms = readRooms();
    const last = Object.keys(rooms).at(-1) === deckId ? rooms[deckId] : undefined;
    if (last?.[0] === room.h && last[1] === room.c) return;
    delete rooms[deckId];
    rooms[deckId] = [room.h, room.c];
    const kept = Object.entries(rooms).slice(-ROOMS_MAX);
    window.localStorage.setItem(ROOMS_STORAGE, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    /* a storage that refuses to answer: the id gives the next page its room */
  }
}

/** The room a deck was last seen in, else the one its id gives. */
export function knownRoom(deckId: string): Room {
  const seen = readRooms()[deckId];
  return Array.isArray(seen) && Number.isFinite(seen[0]) && Number.isFinite(seen[1])
    ? { h: seen[0], c: seen[1] }
    : roomOfId(deckId);
}

declare global {
  // the window's own type merges through an interface alone
  interface Window {
    /** the hue the boot script gave the new presentation on this page, by its place in ROOM_HUES */
    __tsNewRoom?: number;
  }
}

/** Takes the hue the boot script drew for /new, once; null when the page was not loaded there. */
export function takeNewRoom(): number | null {
  if (typeof window === 'undefined') return null;
  const index = window.__tsNewRoom;
  delete window.__tsNewRoom;
  return typeof index === 'number' ? index : null;
}

/**
 * The room before the first paint, as a statement of the document's head; room.test.ts runs it
 * beside `knownRoom`. On /new it draws a hue, and the draft takes an id that has it
 * (apps/studio/src/page-parts/new-draft.ts); on the deck list it is the deck opened last, which
 * stands first there.
 */
export const ROOM_BOOT_STATEMENT = `try{var tsRoom=function(){var H=[${ROOM_HUES.join(',')}],d=/^\\/decks(?:\\/stack)?$/.test(location.pathname),m=/^\\/(?:deck|edit|present|print|embed)\\/([^/?#]+)/.exec(location.pathname),s=document.documentElement.style,h,c=${DEFAULT_ROOM.c};if(m){var id=decodeURIComponent(m[1]),k=null;try{k=(JSON.parse(localStorage.getItem('${ROOMS_STORAGE}')||'{}')||{})[id]}catch(e){}if(Array.isArray(k)&&isFinite(k[0])&&isFinite(k[1])){h=k[0];c=k[1]}else{for(var x=2166136261,i=0;i<id.length;i++)x=Math.imul(x^id.charCodeAt(i),16777619)>>>0;h=H[x%H.length]}}else if(location.pathname==='/new'){var n=Math.floor(Math.random()*H.length);window.__tsNewRoom=n;h=H[n]}else if(d){var a=Object.values(JSON.parse(localStorage.getItem('${ROOMS_STORAGE}')||'{}')||{}).pop();if(!Array.isArray(a)||!isFinite(a[0])||!isFinite(a[1]))return;h=a[0];c=a[1]}else return;s.setProperty('--ts-room-slide-h',String(h));s.setProperty('--ts-room-slide-c',String(c))};tsRoom()}catch(e){}`;
