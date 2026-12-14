/**
 * The address prefix of the server functions (docs/REBUILD.md 4.2, 4.3 item 1): every call the
 * browser makes is `GET` or `POST /api/s/<name>` (app/api/s/[name]/route.ts). Framework free and
 * import free, so the proxy, the client stubs and the CSRF filter read one value.
 */
export const SERVER_FN_PREFIX = '/api/s/';
