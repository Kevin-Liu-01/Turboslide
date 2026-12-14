import { betterAuth } from 'better-auth';
import type { BetterAuthPlugin } from 'better-auth';
import { createAuthEndpoint } from 'better-auth/api';
import { describe, expect, it } from 'vitest';

import { newScope, runInScope } from '../next/request-scope.ts';
import { scopeCookies } from './scope-cookies.ts';

// A cookie a direct `auth.api.*` call sets lands in the handler's request scope, which `route()`
// writes on the answer; a call through the HTTP handler answers with its own cookie and leaves the
// scope alone, so no answer carries the cookie twice (scope-cookies.ts).

const SECRET = 'an-obviously-fake-secret-for-the-scope-cookie-test-0123';
const ORIGIN = 'http://localhost:4474';

/** One endpoint that sets a cookie, the shape of a session refresh or a sign out. */
const probe: BetterAuthPlugin = {
  id: 'scope-cookie-probe',
  endpoints: {
    setProbe: createAuthEndpoint('/probe/set', { method: 'POST' }, async (ctx) => {
      ctx.setCookie('probe', 'one', { path: '/', httpOnly: true, sameSite: 'lax' });
      return ctx.json({ ok: true });
    }),
  },
};

function authWith() {
  return betterAuth({
    secret: SECRET,
    baseURL: ORIGIN,
    plugins: [probe, scopeCookies()],
  });
}

const scopeFor = (path: string) =>
  newScope(new Request(`${ORIGIN}${path}`, { method: 'POST' }), {
    nonce: 'n',
    requestId: 'r',
    kind: 'handler',
  });

describe('scopeCookies', () => {
  it('writes the cookie of a direct call into the handler scope', async () => {
    const auth = authWith();
    const scope = scopeFor('/api/s/probe');
    const api = auth.api as unknown as { setProbe: () => Promise<{ ok: boolean }> };
    const result = await runInScope(scope, () => api.setProbe());
    expect(result).toEqual({ ok: true });
    expect(scope.cookies).toHaveLength(1);
    expect(scope.cookies[0]).toMatch(/^probe=one;/);
    expect(scope.cookies[0]).toContain('HttpOnly');
  });

  it('leaves the scope alone for a call through the HTTP handler', async () => {
    const auth = authWith();
    const scope = scopeFor('/api/auth/probe/set');
    const response = await runInScope(scope, () =>
      auth.handler(
        new Request(`${ORIGIN}/api/auth/probe/set`, {
          method: 'POST',
          headers: { origin: ORIGIN, 'content-type': 'application/json' },
          body: '{}',
        }),
      ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().some((c) => c.startsWith('probe=one;'))).toBe(true);
    expect(scope.cookies).toEqual([]);
  });

  it('writes nothing outside a handler scope', async () => {
    const auth = authWith();
    const page = newScope(new Request(`${ORIGIN}/decks`), {
      nonce: 'n',
      requestId: 'r',
      kind: 'page',
    });
    const api = auth.api as unknown as { setProbe: () => Promise<{ ok: boolean }> };
    await runInScope(page, () => api.setProbe());
    expect(page.cookies).toEqual([]);
  });
});
