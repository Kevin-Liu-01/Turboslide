import type { Room } from '@turboslide/chrome/room';

/**
 * The nine themes as /home shows them (ThemeShow.tsx): each theme's id and name and the room its
 * title slide gives the page. A module of its own with the values written out, so the page's
 * graph carries no theme record; theme-shots.test.ts holds every row to the records
 * (packages/theme/src/themes.ts) and to the editor's own rule (packages/chrome/src/deck-room.ts).
 * Simple and General Translation state no colour, so here one takes the blue of its accent and the
 * other a grey room. The order puts far rooms beside each other.
 */
export type ThemeShot = { id: string; name: string; room: Room };

export const THEME_SHOTS: readonly ThemeShot[] = [
  { id: 'mint', name: 'Mint', room: { h: 161, c: 0.1 } },
  { id: 'coral', name: 'Coral', room: { h: 33, c: 0.18 } },
  { id: 'night', name: 'Night', room: { h: 261, c: 0.11 } },
  { id: 'signal', name: 'Signal', room: { h: 94, c: 0.18 } },
  { id: 'slate', name: 'Slate', room: { h: 244, c: 0.1 } },
  { id: 'swiss', name: 'Swiss', room: { h: 29, c: 0.18 } },
  { id: 'sand', name: 'Sand', room: { h: 62, c: 0.11 } },
  { id: 'simple', name: 'Simple', room: { h: 265, c: 0.18 } },
  { id: 'general-translation', name: 'General Translation', room: { h: 265, c: 0.02 } },
];

/**
 * The hero's covers (HeroCovers.tsx) in their order, the first the theme of the deck in the live
 * editor. The seven themes that state a colour, so a cover's room is the editor's own; the order
 * puts a light slide and a strong colour at each side of every one.
 */
export const HERO_COVERS: readonly ThemeShot[] = [
  'swiss',
  'signal',
  'night',
  'coral',
  'sand',
  'slate',
  'mint',
].flatMap((id) => THEME_SHOTS.filter((shot) => shot.id === id));

/** The rooms of the sections whose slide is not one of the nine. */
export const SECTION_ROOMS = {
  /** the Northwind deck in the Swiss theme, whose red is its square */
  northwind: { h: 29, c: 0.18 },
  /** the slide of violet light the agents build */
  light: { h: 287, c: 0.18 },
} as const satisfies Record<string, Room>;

/** The room of one of the nine, by its id. */
export function themeRoom(id: string): Room {
  return THEME_SHOTS.find((shot) => shot.id === id)?.room ?? SECTION_ROOMS.northwind;
}
