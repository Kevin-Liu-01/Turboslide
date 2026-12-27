import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { placeOf } from './hero-covers';
import { HeroCovers } from './HeroCovers';
import { HERO_COVERS, SECTION_ROOMS } from './theme-shots';
import { THEME_PICTURES } from './theme-pictures';
import { isTryTheme, isTryThemed } from './try-frame';

// The hero's covers (docs/redesign/WASH.md 6): seven themes in a ring round the live editor, each
// in the room the editor gives its theme.
describe("the hero's covers", () => {
  it('stand in a ring, one at each side of the middle', () => {
    const places = HERO_COVERS.map((_, i) => placeOf(i, 0));
    expect(places).toEqual([0, 1, 2, 3, -3, -2, -1]);
    expect(HERO_COVERS.map((_, i) => placeOf(i, 6))).toEqual([1, 2, 3, -3, -2, -1, 0]);
  });

  it('start on the theme of the deck in the editor', () => {
    expect(HERO_COVERS).toHaveLength(7);
    expect(HERO_COVERS[0]?.id).toBe('swiss');
    expect(HERO_COVERS[0]?.room).toEqual(SECTION_ROOMS.northwind);
  });

  it('are themes with a colour of their own, so the editor keeps the room a cover gives', () => {
    for (const shot of HERO_COVERS) {
      expect(THEME_PICTURES[shot.id], shot.id).toBeDefined();
      expect(isTryTheme({ type: 'ts-try:theme', theme: shot.id }), shot.id).toBe(true);
      expect(isTryThemed({ type: 'ts-try:themed', theme: shot.id }), shot.id).toBe(true);
    }
    expect(HERO_COVERS.map((shot) => shot.id)).not.toContain('simple');
    expect(HERO_COVERS.map((shot) => shot.id)).not.toContain('general-translation');
    expect(isTryTheme({ type: 'ts-try:theme', theme: '../x' })).toBe(false);
    expect(isTryTheme({ type: 'ts-try:themed', theme: 'swiss' })).toBe(false);
  });

  it('leave one tab stop at each side and name every cover for a screen reader', () => {
    const html = renderToStaticMarkup(createElement(HeroCovers));
    const covers = [...html.matchAll(/<button[^>]*class="site-cover"[\s\S]*?<\/button>/g)].map(
      (m) => m[0],
    );
    expect(covers).toHaveLength(7);
    expect(covers.filter((cover) => cover.includes('tabindex="0"'))).toHaveLength(2);
    expect(covers.filter((cover) => cover.includes('data-landed'))).toHaveLength(1);
    for (const cover of covers)
      expect(cover).toMatch(/aria-label="Show this presentation in the \w+ theme"/);
  });
});
