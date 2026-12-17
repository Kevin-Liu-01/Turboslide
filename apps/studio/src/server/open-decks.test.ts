import { afterEach, describe, expect, it } from 'vitest';

import {
  bindOpenDeckCache,
  forgetOpen,
  isKnownOpen,
  noteOpen,
  OPEN_DECK_TTL_S,
} from './open-decks';

// The proxy's open deck entries (docs/rebuild/lane-1.md "The fresh presentation from the cache").

function mapCache() {
  const entries = new Map<string, unknown>();
  const ttls = new Map<string, number | undefined>();
  return {
    entries,
    ttls,
    get: (key: string) => Promise.resolve(entries.has(key) ? entries.get(key) : null),
    set: (key: string, value: unknown, options?: { ttl?: number }) => {
      entries.set(key, value);
      ttls.set(key, options?.ttl);
      return Promise.resolve();
    },
    delete: (key: string) => {
      entries.delete(key);
      return Promise.resolve();
    },
  };
}

afterEach(() => bindOpenDeckCache(null));

describe('the open deck entries', () => {
  it('keeps an open answer for a minute and forgets it on a share write', async () => {
    const cache = mapCache();
    bindOpenDeckCache(cache);
    expect(await isKnownOpen('gt-brand')).toBe(false);
    noteOpen('gt-brand');
    await Promise.resolve();
    expect(await isKnownOpen('gt-brand')).toBe(true);
    expect(cache.ttls.get('gt-brand')).toBe(OPEN_DECK_TTL_S);
    expect(await isKnownOpen('another-deck')).toBe(false);
    await forgetOpen('gt-brand');
    expect(await isKnownOpen('gt-brand')).toBe(false);
  });

  it('answers no when the cache fails, and a failed write throws nowhere', async () => {
    const failing = {
      get: () => Promise.reject(new Error('down')),
      set: () => Promise.reject(new Error('down')),
      delete: () => Promise.reject(new Error('down')),
    };
    bindOpenDeckCache(failing);
    expect(await isKnownOpen('gt-brand')).toBe(false);
    noteOpen('gt-brand');
    await expect(forgetOpen('gt-brand')).resolves.toBeUndefined();
  });

  it('counts only the value it writes as open', async () => {
    const cache = mapCache();
    cache.entries.set('gt-brand', 'true');
    bindOpenDeckCache(cache);
    expect(await isKnownOpen('gt-brand')).toBe(false);
  });
});
