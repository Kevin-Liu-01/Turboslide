// The `theme-color` meta follows the page's ground (docs/redesign/WASH.md 2): writeThemeColor writes
// the body's computed background, falls back to the default room's ground where the body draws none,
// and leaves a document without the meta alone. The viewer's tests run in Node, so the document is a
// stand in with what the function reads.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { THEME_COLORS } from '@turboslide/theme/brand/site';

import { writeThemeColor } from '../theme';

function stand(ground: string, withMeta = true) {
  const written: string[] = [];
  const meta = { setAttribute: (_name: string, value: string) => written.push(value) };
  vi.stubGlobal('document', {
    body: {},
    querySelector: (selector: string) =>
      withMeta && selector === 'meta[name="theme-color"]' ? meta : null,
  });
  vi.stubGlobal('getComputedStyle', () => ({ backgroundColor: ground }));
  return written;
}

afterEach(() => vi.unstubAllGlobals());

describe('writeThemeColor', () => {
  it('writes the ground the body draws, in the room of the deck', () => {
    const written = stand('oklch(0.9 0.0432 28)');
    writeThemeColor('light');
    expect(written).toEqual(['oklch(0.9 0.0432 28)']);
  });

  it('takes the default ground of the theme when the body draws none', () => {
    const written = stand('rgba(0, 0, 0, 0)');
    writeThemeColor('dark');
    writeThemeColor('light');
    expect(written).toEqual([THEME_COLORS.dark, THEME_COLORS.light]);
  });

  it('leaves a document without the meta alone', () => {
    const written = stand('oklch(0.9 0.0432 28)', false);
    writeThemeColor('light');
    expect(written).toEqual([]);
  });
});
