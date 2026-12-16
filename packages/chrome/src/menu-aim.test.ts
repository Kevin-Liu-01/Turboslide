import { describe, expect, it } from 'vitest';

import { aimsAt, inTriangle } from './menu-aim';

const sub = { left: 300, top: 100, right: 500, bottom: 400 };

describe('the submenu safe triangle (docs/REBUILD.md 2.4 E3)', () => {
  it('reads a point inside, on and outside a triangle', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    const c = { x: 0, y: 10 };
    expect(inTriangle({ x: 2, y: 2 }, a, b, c)).toBe(true);
    expect(inTriangle({ x: 5, y: 0 }, a, b, c)).toBe(true);
    expect(inTriangle({ x: 8, y: 8 }, a, b, c)).toBe(false);
  });

  it('keeps the submenu for a diagonal move toward its near edge', () => {
    expect(aimsAt({ x: 200, y: 120 }, { x: 220, y: 140 }, sub)).toBe(true);
    expect(aimsAt({ x: 200, y: 380 }, { x: 230, y: 360 }, sub)).toBe(true);
  });

  it('lets go for a move straight down the parent, away, or at rest', () => {
    expect(aimsAt({ x: 200, y: 120 }, { x: 200, y: 160 }, sub)).toBe(false);
    expect(aimsAt({ x: 200, y: 120 }, { x: 180, y: 130 }, sub)).toBe(false);
    expect(aimsAt({ x: 200, y: 120 }, { x: 200, y: 120 }, sub)).toBe(false);
  });

  it('reads a submenu that opened to the left', () => {
    const left = { left: 0, top: 100, right: 180, bottom: 400 };
    expect(aimsAt({ x: 260, y: 120 }, { x: 240, y: 140 }, left)).toBe(true);
    expect(aimsAt({ x: 260, y: 120 }, { x: 280, y: 140 }, left)).toBe(false);
  });
});
