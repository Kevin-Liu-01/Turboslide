import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware } from 'better-auth/api';

import { appendSetCookie } from '../next/request-scope.ts';

/**
 * The cookies a direct `auth.api.*` call sets (a session refreshed by `getSession`, a sign out),
 * written on the answer of the route handler or server function that made the call: the request
 * scope collects them and `route()` appends them (next/request-scope.ts). This replaces the
 * TanStack Start cookie plugin of the old app (docs/REBUILD.md 4.3). better-auth's `nextCookies()`
 * writes through `next/headers` instead, a second path beside the scope, so the studio keeps one.
 * A call through the HTTP handler at `/api/auth/*` answers with its own cookies and is skipped.
 * Last in the plugin list, after every plugin that sets a cookie.
 */
export function scopeCookies(): BetterAuthPlugin {
  return {
    id: 'turboslide-scope-cookies',
    hooks: {
      after: [
        {
          matcher: () => true,
          handler: createAuthMiddleware(async (ctx) => {
            if ('_flag' in ctx && ctx._flag === 'router') return;
            const returned = ctx.context.responseHeaders;
            if (!(returned instanceof Headers)) return;
            for (const value of returned.getSetCookie()) appendSetCookie(value);
          }),
        },
      ],
    },
  };
}
