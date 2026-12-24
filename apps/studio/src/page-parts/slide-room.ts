import { roomOfDeck } from '@turboslide/chrome/deck-room';
import type { Room } from '@turboslide/chrome/room';
import { deckAppearance, slideBackground } from '@turboslide/schema/deck';
import type { Deck, Slide } from '@turboslide/schema/deck';

/** The room of a slide of a deck (docs/redesign/WASH.md 2): its background's, else the deck's. */
export function roomOfSlide(deck: Deck, slide: Slide | undefined): Room {
  return roomOfDeck({
    id: deck.id,
    theme: deck.theme,
    appearance: deckAppearance(deck),
    background: (slide === undefined ? deck.defaults?.background : slideBackground(deck, slide))
      ?.color,
  });
}

/** The room of the deck's first slide, which is the deck's own wherever its cover stands for it. */
export function coverRoom(deck: Deck, slides: Readonly<Record<string, Slide>>): Room {
  const first = deck.sections.flatMap((section) => section.slideIds)[0];
  return roomOfSlide(deck, first === undefined ? undefined : slides[first]);
}
