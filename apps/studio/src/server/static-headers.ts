/**
 * The security headers that do not depend on the request (SPEC-3 8.8; hardening HR-W#3a), in a
 * module with no imports, so next.config.ts reads the same values the request chain writes
 * (server/headers.ts re-exports them).
 */

export const HSTS = 'max-age=63072000; includeSubDomains; preload';

export const PERMISSIONS_POLICY =
  'geolocation=(), camera=(), microphone=(), payment=(), usb=(), interest-cohort=()';

/**
 * The headers of an answer the CDN serves before the function runs (hardening HR-W#3a, SPEC-1,
 * WEB-4): the root redirect, the icon set, robots.txt and the other public files. No route
 * handler sees those requests, so next.config.ts writes these through `headers()`, which Next
 * applies on Vercel and on `next start` alike. The values are the ones `securityHeadersFor` sets
 * on an https page that is not the embed (headers.test.ts holds the two equal).
 */
export const STATIC_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': PERMISSIONS_POLICY,
  'strict-transport-security': HSTS,
};

/** The response headers of the exchange route (SPEC-3 6.4). */
export const EXCHANGE_HEADERS: Readonly<Record<string, string>> = {
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex',
  'cache-control': 'no-store',
};
