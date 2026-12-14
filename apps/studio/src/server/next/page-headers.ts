/**
 * The request headers the proxy (proxy.ts) adds to a page request it passes on, which a server
 * component's scope reads (./page-scope.ts): the document's path and search, since a server
 * component has no `Request`, and the request's CSP nonce. A module of its own, without
 * `next/headers`, so the proxy imports the names alone.
 */
export const PAGE_URL_HEADER = 'x-turboslide-url';
export const PAGE_NONCE_HEADER = 'x-nonce';
