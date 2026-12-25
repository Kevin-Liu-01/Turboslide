import { describe, expect, it } from 'vitest';

import { applyScope, newScope, runInScope, setCookie, setResponseHeader } from './request-scope';

const facts = { nonce: 'n', requestId: 'r', kind: 'handler' } as const;

function answer(headers: Record<string, string>): Response {
  const scope = newScope(new Request('https://turboslide.test/api/s/decks.getDeckSlides'), facts);
  runInScope(scope, () => {
    setCookie('id', 'one-person');
    for (const [name, value] of Object.entries(headers)) setResponseHeader(name, value);
  });
  return applyScope(Response.json({}), scope);
}

describe('the scope written on an answer', () => {
  it("carries the caller's cookie, except on an answer the CDN keeps for everybody", () => {
    expect(answer({ 'cache-control': 'private, no-store' }).headers.get('set-cookie')).toContain(
      'id=one-person',
    );
    const kept = answer({ 'vercel-cdn-cache-control': 'max-age=86400' });
    expect(kept.headers.get('set-cookie')).toBeNull();
    expect(kept.headers.get('vercel-cdn-cache-control')).toBe('max-age=86400');
  });
});
