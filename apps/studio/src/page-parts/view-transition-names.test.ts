// The shared view transition names (view-transition-names.ts; docs/REBUILD.md 2.4 D3).
import { describe, expect, it } from 'vitest';

import { DECK_MORPH_CLASS, deckStageTransitionName } from './view-transition-names';

describe('the deck card to stage name', () => {
  it('prefixes the id and keeps an identifier', () => {
    expect(deckStageTransitionName('gt-brand')).toBe('ts-deck-gt-brand');
    expect(deckStageTransitionName('untitled-20261215-abc_1')).toBe(
      'ts-deck-untitled-20261215-abc_1',
    );
    expect(deckStageTransitionName('a.b/c d')).toBe('ts-deck-a_b_c_d');
    expect(DECK_MORPH_CLASS).toBe('ts-deck-morph');
  });

  it('matches the class view-transitions.css styles', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(new URL('../view-transitions.css', import.meta.url), 'utf8');
    expect(css).toContain(`::view-transition-group(.${DECK_MORPH_CLASS})`);
  });
});
