import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Via } from './authorize';

// The proxy's deck read check with the open deck entries (docs/rebuild/lane-1.md "The fresh
// presentation from the cache"; server/open-decks.ts).

type Head = { revision: number; via: Via } | null;

const heads = new Map<string, Head>();
const reads: { deckId: string; publishToken?: string }[] = [];

vi.mock('./decks', () => ({
  deckHead: (data: { deckId: string; publishToken?: string }) => {
    reads.push(data);
    return Promise.resolve(heads.get(data.deckId) ?? null);
  },
}));
vi.mock('./published', () => ({
  PUBLISH_TOKEN_PATTERN: /^[A-Za-z0-9_-]{16,64}$/,
  publishedPlayerGate: () => Promise.resolve(null),
}));

const { documentGate } = await import('./document-gate');
const { bindOpenDeckCache } = await import('./open-decks');

const entries = new Map<string, unknown>();
const facts = { nonce: 'n', requestId: 'r' };
const page = (path: string) => new Request(`https://turboslide.test${path}`);

beforeEach(() => {
  heads.clear();
  reads.length = 0;
  entries.clear();
  bindOpenDeckCache({
    get: (key) => Promise.resolve(entries.has(key) ? entries.get(key) : null),
    set: (key, value) => {
      entries.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      entries.delete(key);
      return Promise.resolve();
    },
  });
});

afterEach(() => bindOpenDeckCache(null));

describe('the document check', () => {
  it('reads an open deck once and lets its next documents through without a read', async () => {
    heads.set('gt-brand', { revision: 7, via: 'open' });
    expect(await documentGate(page('/deck/gt-brand'), facts)).toBeNull();
    await Promise.resolve();
    expect(await documentGate(page('/edit/gt-brand'), facts)).toBeNull();
    expect(await documentGate(page('/present/gt-brand'), facts)).toBeNull();
    expect(reads).toHaveLength(1);
  });

  it("never keeps an owner's, a grant's or a link's answer", async () => {
    for (const via of ['owner', 'grant', 'link'] as const) {
      heads.set(`deck-${via}`, { revision: 1, via });
      expect(await documentGate(page(`/deck/deck-${via}`), facts)).toBeNull();
      expect(await documentGate(page(`/deck/deck-${via}`), facts)).toBeNull();
    }
    expect(reads).toHaveLength(6);
    expect(entries.size).toBe(0);
  });

  it('answers missing for a deck it cannot read, every time', async () => {
    expect(await documentGate(page('/deck/no-such-deck'), facts)).toBe('missing');
    expect(await documentGate(page('/deck/no-such-deck'), facts)).toBe('missing');
    expect(reads).toHaveLength(2);
    expect(entries.size).toBe(0);
  });

  it('reads a request with a publish token past the entry and keeps nothing for it', async () => {
    heads.set('gt-brand', { revision: 7, via: 'open' });
    entries.set('gt-brand', true);
    const token = 'abcdefghijklmnop1234';
    expect(await documentGate(page(`/deck/gt-brand?p=${token}`), facts)).toBeNull();
    expect(reads).toEqual([{ deckId: 'gt-brand', publishToken: token }]);
  });

  it('answers missing for an id that is not a slug without a read', async () => {
    expect(await documentGate(page('/deck/bad%2Fid'), facts)).toBe('missing');
    expect(await documentGate(page('/deck/-leading'), facts)).toBe('missing');
    expect(reads).toHaveLength(0);
  });

  it('leaves the pages it does not cover alone', async () => {
    expect(await documentGate(page('/decks'), facts)).toBeNull();
    expect(await documentGate(page('/new'), facts)).toBeNull();
    expect(reads).toHaveLength(0);
  });
});
