import { describe, expect, test } from 'vitest';

import { hexToSrgb } from './color.ts';

describe('hexToSrgb', () => {
  test('reads a shortened colour as its full form', () => {
    expect(hexToSrgb('#fff')).toEqual([1, 1, 1]);
    expect(hexToSrgb('#fff')).toEqual(hexToSrgb('#ffffff'));
    expect(hexToSrgb('#1a2f')).toEqual(hexToSrgb('#11aa22ff'));
  });

  test('ignores the alpha of an eight-digit colour', () => {
    expect(hexToSrgb('#2f5ce080')).toEqual(hexToSrgb('#2f5ce0'));
  });
});
