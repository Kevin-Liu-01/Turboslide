import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * The request scope of the Next app (docs/REBUILD.md 4.3 items 1, 9 and 19): the four calls the
 * studio's server code made through `@tanstack/react-start/server` (`getRequest`,
 * `setResponseHeader`, `setCookie`, `setResponseStatus`) read and write one record per request
 * that an AsyncLocalStorage carries. Two places open a scope:
 *
 * - `route()` (./route.ts) around every route handler and server function call. A handler scope
 *   collects the status, the headers and the cookies, and the wrapper writes them on the answer.
 * - `withPageScope()` (./page-scope.ts) around a server component's read. A page cannot write
 *   its answer (Next streams the shell first, and `cookies().set` throws while a page renders),
 *   so a page scope drops writes. The proxy already minted the identity cookie for a document
 *   and set the security headers (proxy.ts).
 *
 * Server only: the module imports node:async_hooks.
 */

export type CookieOptions = {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: 'lax' | 'strict' | 'none';
};

export type RequestScope = {
  request: Request;
  pathname: string;
  /** the request's CSP nonce (headers.ts `mintNonce`); a page scope reads the proxy's */
  nonce: string;
  requestId: string;
  /** `handler` collects writes for the answer; `page` drops them */
  kind: 'handler' | 'page';
  status?: number;
  headers: Headers;
  cookies: string[];
};

/* on globalThis, so a handler and a module reached through another chunk or a dev reload share
   one store (server-timing.ts keeps its collector the same way) */
const shared = globalThis as typeof globalThis & {
  __turboslideRequestScope?: AsyncLocalStorage<RequestScope>;
};
shared.__turboslideRequestScope ??= new AsyncLocalStorage<RequestScope>();
const storage = shared.__turboslideRequestScope;

export function newScope(
  request: Request,
  facts: { nonce: string; requestId: string; kind: RequestScope['kind'] },
): RequestScope {
  return {
    request,
    pathname: new URL(request.url).pathname,
    nonce: facts.nonce,
    requestId: facts.requestId,
    kind: facts.kind,
    headers: new Headers(),
    cookies: [],
  };
}

export function runInScope<T>(scope: RequestScope, work: () => T): T {
  return storage.run(scope, work);
}

export function currentScope(): RequestScope | undefined {
  return storage.getStore();
}

/** The request being answered; throws outside a request, as the framework's call did. */
export function getRequest(): Request {
  const scope = storage.getStore();
  if (scope === undefined) throw new Error('getRequest() was called outside a request');
  return scope.request;
}

/** The request's CSP nonce, or undefined outside a request. */
export function requestScopeNonce(): string | undefined {
  return storage.getStore()?.nonce;
}

export function setResponseHeader(name: string, value: string | readonly string[]): void {
  const scope = storage.getStore();
  if (scope === undefined || scope.kind !== 'handler') return;
  if (typeof value === 'string') {
    scope.headers.set(name, value);
    return;
  }
  scope.headers.delete(name);
  for (const item of value) scope.headers.append(name, item);
}

export function setResponseStatus(code: number): void {
  const scope = storage.getStore();
  if (scope === undefined || scope.kind !== 'handler') return;
  scope.status = code;
}

export function setCookie(name: string, value: string, options: CookieOptions = {}): void {
  const scope = storage.getStore();
  if (scope === undefined || scope.kind !== 'handler') return;
  scope.cookies.push(serializeCookie(name, value, options));
}

/** A `Set-Cookie` value as a library serialized it (better-auth, auth/scope-cookies.ts). */
export function appendSetCookie(value: string): void {
  const scope = storage.getStore();
  if (scope === undefined || scope.kind !== 'handler') return;
  scope.cookies.push(value);
}

/** One `Set-Cookie` value in the attribute order browsers and the framework wrote. */
export function serializeCookie(name: string, value: string, options: CookieOptions = {}): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options.maxAge !== undefined) parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  if (options.domain !== undefined) parts.push(`Domain=${options.domain}`);
  parts.push(`Path=${options.path ?? '/'}`);
  if (options.expires !== undefined) parts.push(`Expires=${options.expires.toUTCString()}`);
  if (options.httpOnly === true) parts.push('HttpOnly');
  if (options.secure === true) parts.push('Secure');
  if (options.sameSite !== undefined)
    parts.push(`SameSite=${options.sameSite[0]?.toUpperCase()}${options.sameSite.slice(1)}`);
  return parts.join('; ');
}

/**
 * The answer with the scope's writes on it: the status when a handler set one, then every header
 * the handler set that the answer does not carry, then the cookies.
 */
export function applyScope(response: Response, scope: RequestScope): Response {
  const extra = [...scope.headers.entries()];
  if (scope.status === undefined && extra.length === 0 && scope.cookies.length === 0)
    return response;
  const headers = new Headers(response.headers);
  for (const [name, value] of extra) if (!headers.has(name)) headers.set(name, value);
  for (const cookie of scope.cookies) headers.append('set-cookie', cookie);
  return new Response(response.body, {
    status: scope.status ?? response.status,
    statusText: scope.status === undefined ? response.statusText : '',
    headers,
  });
}
