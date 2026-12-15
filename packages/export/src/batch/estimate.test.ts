// The Download dialog's estimate of the time left (gslides-parity SPEC-2 8.1 item 4).
import { describe, expect, it } from 'vitest';

import { leftWords, secondsLeft } from './estimate.ts';

describe('the dialog’s estimate', () => {
  it('recomputes the seconds left from the measured batches and rounds to the half minute', () => {
    expect(secondsLeft(0, 85, [])).toBeNull();
    // 60 slides in 156 s: 2.6 s per slide, 25 left is 65 s
    expect(secondsLeft(60, 85, [{ slides: 60, ms: 156_000 }])).toBeCloseTo(65, 5);
    expect(secondsLeft(85, 85, [{ slides: 85, ms: 200_000 }])).toBe(0);
    expect(leftWords(65)).toBe('1 minute');
    expect(leftWords(20)).toBe('half a minute');
    expect(leftWords(100)).toBe('1 and a half minutes');
    expect(leftWords(125)).toBe('2 minutes');
    expect(leftWords(0)).toBe('half a minute');
  });
});
