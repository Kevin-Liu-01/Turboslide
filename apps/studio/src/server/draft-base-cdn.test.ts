import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];

vi.mock('@vercel/functions', () => ({
  addCacheTag: (tag: string) => {
    calls.push(`tag ${tag}`);
    return Promise.resolve();
  },
  dangerouslyDeleteByTag: (tag: string) => {
    calls.push(`delete ${tag}`);
    return Promise.resolve();
  },
}));

const { DRAFT_BASE_CACHE_CONTROL, DRAFT_BASE_CDN_CACHE_CONTROL, DRAFT_BASE_TAG, purgingTemplates } =
  await import('./draft-base-cdn');

// /new's cached draft base (docs/rebuild/lane-1.md "The fresh presentation from the cache").

beforeEach(() => {
  calls.length = 0;
});

describe("the draft base's cache", () => {
  it('gives the browser a short lifetime and keeps the stale day on the CDN', () => {
    expect(DRAFT_BASE_CACHE_CONTROL).toBe('public, max-age=10');
    expect(DRAFT_BASE_CACHE_CONTROL).not.toContain('stale-while-revalidate');
    expect(DRAFT_BASE_CDN_CACHE_CONTROL).toContain('stale-while-revalidate');
  });

  it('deletes the CDN copy after every template push and never before it', async () => {
    const templates = purgingTemplates({
      pull: () => {
        calls.push('pull');
        return Promise.resolve();
      },
      push: (change) => {
        calls.push(`push ${change?.id ?? 'default'}`);
        return Promise.resolve();
      },
    });
    await templates.pull();
    await templates.push({ id: 'quarterly' });
    await templates.push();
    expect(calls).toEqual([
      'pull',
      'push quarterly',
      `delete ${DRAFT_BASE_TAG}`,
      'push default',
      `delete ${DRAFT_BASE_TAG}`,
    ]);
  });

  it('keeps the CDN copy when the push fails', async () => {
    const templates = purgingTemplates({
      pull: () => Promise.resolve(),
      push: () => Promise.reject(new Error('store down')),
    });
    await expect(templates.push({ id: 'quarterly' })).rejects.toThrow('store down');
    expect(calls).toEqual([]);
  });
});
