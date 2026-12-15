/**
 * The view transition names the studio shares between routes (docs/REBUILD.md 2.4 D3 and G4;
 * the CSS is apps/studio/src/view-transitions.css). A name is unique in the document while a
 * transition runs, so a name per deck lets the /decks card and the editor's stage pair up.
 */

/** The class React's `<ViewTransition share>` sets on the card to stage morph's pseudo elements. */
export const DECK_MORPH_CLASS = 'ts-deck-morph';

/**
 * The shared name of one deck's card thumbnail on /decks and its sheet on the editor's stage:
 * `ts-deck-` and the id with every character outside `[A-Za-z0-9_-]` replaced by `_`, since a
 * view-transition-name is a CSS identifier.
 */
export function deckStageTransitionName(deckId: string): string {
  return `ts-deck-${deckId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
}
