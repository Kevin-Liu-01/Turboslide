import { describe, expect, it } from 'vitest';

import { FRESH_ASKS_MS, lateCover } from './late-cover';

// The cover of a deck left right after typing: the list asks again until the current picture is
// there, and asks for nothing when the drawn one is current.

/** The route: what the browser's cache holds for the drawn picture, then one answer per ask. */
function route(cached: '0' | '1' | null, answers: ('0' | '1' | 'pending')[]) {
  const asked: string[] = [];
  const waits: number[] = [];
  const answer = (fresh: string) =>
    new Response('png', { headers: { 'x-turboslide-fresh': fresh } });
  return {
    asked,
    waits,
    wait: (ms: number) => Promise.resolve(void waits.push(ms)),
    ask: (url: string, init?: RequestInit): Promise<Response> => {
      if (init?.cache === 'only-if-cached')
        return cached === null
          ? Promise.reject(new TypeError('Failed to fetch'))
          : Promise.resolve(answer(cached));
      asked.push(url);
      const next = answers[asked.length - 1] ?? '0';
      return Promise.resolve(
        next === 'pending' ? new Response(null, { status: 204 }) : answer(next),
      );
    },
  };
}

describe('the cover that lands after the list has opened', () => {
  it('asks for nothing when the drawn picture is the current one', async () => {
    const r = route('1', []);
    expect(await lateCover('/r/a?r=1', '/r/a?r=1', r)).toBeNull();
    expect(r.asked).toEqual([]);
    expect(r.waits).toEqual([]);
  });

  it('asks again by the clock until the current picture is there, each time under its own name', async () => {
    const r = route(null, ['0', 'pending', '1']);
    const added = await lateCover('/r/b?r=2', '/r/b?r=2', r);
    expect(added).toMatch(/^&retry=[0-9a-f]{8}$/);
    expect(r.asked).toHaveLength(3);
    expect(new Set(r.asked).size).toBe(3);
    expect(r.asked[2]).toBe(`/r/b?r=2${added}`);
    expect(r.waits).toEqual(FRESH_ASKS_MS.slice(0, 3));
  });

  it('stops after the last wait and keeps the picture it has', async () => {
    const r = route('0', []);
    expect(await lateCover('/r/c?r=2', '/r/c?r=2', r)).toBeNull();
    expect(r.asked).toHaveLength(FRESH_ASKS_MS.length);
  });

  it('looks once for a picture several cards draw', async () => {
    const r = route(null, ['1']);
    const [cover, dock] = await Promise.all([
      lateCover('/r/d?r=2', '/r/d?r=2', r),
      lateCover('/r/d?r=2', '/r/d?r=2', r),
    ]);
    expect(cover).toBe(dock);
    expect(r.asked).toHaveLength(1);
  });
});
