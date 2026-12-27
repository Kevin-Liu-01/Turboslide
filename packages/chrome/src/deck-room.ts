import { DEFAULT_THEME_ID, GT_THEME_ID } from '@turboslide/schema/brand';
import type { Color } from '@turboslide/schema/color';
import { SEMANTIC_PALETTE, isColorToken, isHexColor } from '@turboslide/schema/color';
import { hexToOklch } from '@turboslide/theme/color-space';
import { themeRecord } from '@turboslide/theme/themes';

import { roomOfId } from './room.ts';
import type { Room } from './room.ts';

// The room of a deck and of a slide (docs/redesign/WASH.md 2; room.ts holds the room itself). It
// reads the theme records, so a page that has only rooms to draw imports room.ts and not this.

/** Under this chroma a ground is white, black or grey to the eye and gives the room nothing. */
const COLOURED = 0.045;

/** The room of a colour, or null when the colour is a grey. */
export function roomOfHex(hex: string): Room | null {
  const colour = hexToOklch(hex);
  if (colour === null || colour.c < COLOURED) return null;
  return {
    h: Math.round(colour.h) % 360,
    /* a pale colour still makes a room, and a loud one stops at the strongest */
    c: Math.round(Math.min(0.18, Math.max(0.1, colour.c)) * 100) / 100,
  };
}

export type RoomDeck = {
  id: string;
  /** the stored theme id */
  theme?: string | undefined;
  appearance: 'light' | 'dark';
  /** the background on screen: the slide's own, else the deck's */
  background?: Color | undefined;
};

/** The hex a background draws under a theme. */
function hexOf(colour: Color, deck: RoomDeck): string | null {
  if (isHexColor(colour)) return colour;
  if (!isColorToken(colour)) return null;
  if (colour === 'green' || colour === 'amber' || colour === 'red') return SEMANTIC_PALETTE[colour];
  const value = themeRecord(deck.theme).tokens[deck.appearance][colour];
  return isHexColor(value) ? value : null;
}

/** The themes that state no colour of their own: their decks take a room by id. */
const PLAIN: ReadonlySet<string> = new Set([DEFAULT_THEME_ID, GT_THEME_ID]);

export function roomOfDeck(deck: RoomDeck): Room {
  const ground = deck.background === undefined ? null : hexOf(deck.background, deck);
  const own = ground === null ? null : roomOfHex(ground);
  if (own !== null) return own;
  let theme;
  try {
    theme = themeRecord(deck.theme);
  } catch {
    return roomOfId(deck.id);
  }
  if (PLAIN.has(theme.id)) return roomOfId(deck.id);
  const colours = theme.colors[deck.appearance];
  return roomOfHex(colours.paper) ?? roomOfHex(colours.accent) ?? roomOfId(deck.id);
}
