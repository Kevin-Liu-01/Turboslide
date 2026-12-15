import { mergeAskStep, principalStep } from '../auth/middleware';
import {
  contentTypeRefusal,
  csrfAllowed,
  csrfFailure,
  csrfFilter,
  isSecureRequest,
  mintNonce,
  requestIdOf,
  securityHeadersFor,
  withHeaders,
} from '../headers';
import {
  instanceFacts,
  newRequestTiming,
  serverTimingValue,
  withRequestTiming,
} from '../server-timing';
import { applyScope, newScope, runInScope } from './request-scope';
import { ensureServerSeams } from './seams';

/**
 * The request chain of every route handler (docs/REBUILD.md 4.3 item 19). Under TanStack Start
 * five request middlewares ran in order around every request (start.ts until lane 1). The proxy
 * cannot wrap a handler, so this wrapper runs the same chain inside each handler, in the same
 * order, and each handler sees exactly what it saw:
 *
 * 1. the principal (`principalStep`, auth/middleware.ts): a bearer is primed, the sealed identity
 *    is read or minted and bound to the `Request`, and the cookie is sent on a server function
 *    call and a document load (`mintsIdentityCookie`);
 * 2. the security headers with the nonce, the request id and `server-timing`, set on the answer
 *    without overriding one the handler set (`securityHeadersFor`);
 * 3. the JSON content type rule (`contentTypeRefusal`, 415);
 * 4. the CSRF check on the routes `csrfFilter` names and on every server function
 *    (`csrfAllowed`, the framework's Sec-Fetch-Site, Origin and Referer order);
 * 5. the merge question on a document load (`mergeAskStep`); no handler serves a page that lists
 *    or opens decks, so it answers nothing here and runs in the proxy for the pages.
 *
 * The handler runs inside the request scope (./request-scope.ts), so `getRequest()` and the
 * response writes work below it as they did.
 */

export type HandlerType = 'router' | 'serverFn';

type Params = Record<string, string | string[] | undefined>;

/** The context Next hands a route handler: the dynamic segments as a promise. */
export type RouteContext<TParams extends Params = Params> = { params: Promise<TParams> };

export type Handler<TParams extends Params> = (
  request: Request,
  params: TParams,
) => Response | Promise<Response>;

export function route<TParams extends Params = Params>(
  handler: Handler<TParams>,
  options: { handlerType?: HandlerType } = {},
): (request: Request, context: RouteContext<TParams>) => Promise<Response> {
  const handlerType = options.handlerType ?? 'router';
  return async (request, context) => {
    await ensureServerSeams();
    const params = await context.params;
    return runChain(request, handlerType, () => handler(request, params));
  };
}

async function runChain(
  request: Request,
  handlerType: HandlerType,
  answer: () => Response | Promise<Response>,
): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  const nonce = mintNonce();
  const requestId = requestIdOf(request);
  const scope = newScope(request, { nonce, requestId, kind: 'handler' });
  const identityCookie = await principalStep(request, pathname);
  if (identityCookie !== null) scope.cookies.push(identityCookie);
  const timing = newRequestTiming();
  const facts = instanceFacts();
  const response = await withRequestTiming(timing, () =>
    runInScope(scope, async () => {
      const refused = contentTypeRefusal(request, pathname);
      if (refused !== null) return refused;
      if (csrfFilter({ handlerType, pathname, request }) && !csrfAllowed(request))
        return csrfFailure({ pathname, request });
      const asked = await mergeAskStep(request, pathname);
      if (asked !== null) return asked;
      return answer();
    }),
  );
  const headers = {
    ...securityHeadersFor(pathname, { nonce, requestId, secure: isSecureRequest(request) }),
    'server-timing': serverTimingValue(timing, facts),
  };
  return withHeaders(applyScope(response, scope), headers);
}
