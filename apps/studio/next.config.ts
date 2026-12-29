import { fileURLToPath } from 'node:url';

import { createMDX } from 'fumadocs-mdx/next';
import type { NextConfig } from 'next';

import { buildCommit } from './src/server/build-commit.ts';
import { CONSTANT_SCRIPT_HASHES } from './src/server/csp-hashes.ts';
import { securityHeadersFor } from './src/server/headers.ts';
import { LINK_REDIRECTS, PAGE_REWRITES, SITE_PAGES } from './src/server/next/page-paths.ts';
import { EXCHANGE_HEADERS, STATIC_HEADERS } from './src/server/static-headers.ts';

/**
 * The studio's Next.js configuration (docs/REBUILD.md 4; Next 16.5.1). It carries what
 * vite.config.ts, vite.deploy.config.ts and Nitro's route rules carried until lane 1:
 *
 * - Cache Components with Partial Prefetching (4.1): every route prerenders its static shell and
 *   streams the rest; a `Link` prefetches the shell.
 * - The workspace packages are TypeScript source, so Next transpiles them; `sharp`,
 *   `playwright-core` and `@sparticuz/chromium` stay out of the server bundle (4.3 item 6).
 * - The files a function reads from disk ride in it at their repository paths (4.3 item 5): the
 *   seed decks without the GT deck's twins (they are public files), the renderer's and the
 *   exporter's runtime files, and the packages the server loads through a specifier the tracer
 *   cannot see (the sanitizer's DOMPurify and jsdom, the shader package Paper's capture reads,
 *   the serverless Chromium with its packed browser). server/next/hosting.ts finds them.
 * - The header rules, the root redirect and the docs' markdown twin rewrite (4.3 item 15).
 */

const REPO = fileURLToPath(new URL('../../', import.meta.url));

/** The workspace packages the app imports as source. */
const WORKSPACE_PACKAGES = [
  '@turboslide/agent',
  '@turboslide/chrome',
  '@turboslide/cli',
  '@turboslide/effects',
  '@turboslide/export',
  '@turboslide/fonts',
  '@turboslide/headless',
  '@turboslide/identity',
  '@turboslide/lint',
  '@turboslide/materials',
  '@turboslide/mcp',
  '@turboslide/realtime',
  '@turboslide/render',
  '@turboslide/render-worker',
  '@turboslide/report',
  '@turboslide/schema',
  '@turboslide/store',
  '@turboslide/theme',
  '@turboslide/viewer',
];

/**
 * Paths are relative to this app (apps/studio); the trace root is the repository. The GT deck
 * travels without its pictures, the 34 MB the CDN serves as public files and the tmp tier fetches
 * on first use (gslides-parity SPEC-4 0.35; the old DROP_SEED_TWINS): Turbopack adds an include
 * after it applies the excludes, so the include names the deck's documents. Its assets of the
 * other types (the material recipe's `.json`) travel with it: scripts/copy-seed-twins.mjs leaves
 * them to the assets route, which serves them as attachments, and without them in the function
 * production's route answered a 302 to the Blob copy (docs/rebuild/lane-1.md, "The recipe").
 */
const SEED_FILES = [
  '../../decks/templates/**/*',
  '../../decks/gt-brand/*.json',
  '../../decks/gt-brand/slides/**/*',
  '../../decks/gt-brand/versions/**/*',
  '../../decks/gt-brand/assets/*.json',
  '../../decks/gt-brand/assets/*.svg',
];
/**
 * Turbopack traces the whole app folder where a module reads a computed path (27 sites across the
 * packages; docs/rebuild/lane-1.md, "Open for the hosting lane"), so the folders no function reads
 * leave every trace: the specs and the Vite and Nitro outputs a checkout may still hold.
 */
const UNREAD_APP_FILES = [
  './e2e/**/*',
  './.output/**/*',
  './dist/**/*',
  './.tanstack/**/*',
  /* the GT deck's pictures the build copies into public/ for the CDN (scripts/copy-seed-twins.mjs),
     33 MB that put every route over Vercel's cap when the app folder's trace took them */
  './public/decks/**/*',
];
const PACKAGE_FILES = [
  '../../packages/theme/src/gt-ink-paper/*.css',
  '../../packages/theme/assets/sprite.svg',
  '../../packages/fonts/src/inter.css',
  '../../packages/fonts/assets/**/*',
  '../../packages/fonts/export/**/*',
  '../../packages/export/src/calibration/calibration.json',
  '../../packages/materials/previews/*',
  '../../packages/materials/carvings/*',
];
/*
 * playwright-core is a server external whose bundle requires its own `browsers.json` and
 * `package.json` by computed paths, so the tracer keeps `lib/coreBundle.js` and drops them; on the
 * held preview of bdcd4f3b5 every route that loads the package (/api/agent, /api/actions/*)
 * answered 500 with "Cannot find module .../playwright-core/browsers.json" (docs/rebuild/lane-1.md,
 * "The held preview"). The two files alone: the whole package is 13 MB, which the cap has no room
 * for.
 */
const PLAYWRIGHT_READS = ['browsers.json', 'package.json'].map(
  (file) => `../../node_modules/.pnpm/playwright-core@*/node_modules/playwright-core/${file}`,
);
const UNTRACED_PACKAGES = [
  ...PLAYWRIGHT_READS,
  '../../node_modules/.pnpm/dompurify@*/node_modules/dompurify/**/*',
  '../../node_modules/.pnpm/jsdom@*/node_modules/**/*',
  '../../node_modules/.pnpm/@paper-design+shaders@*/node_modules/@paper-design/shaders/**/*',
  '../../node_modules/.pnpm/@sparticuz+chromium@*/node_modules/@sparticuz/chromium/**/*',
];

const DAY = 'public, max-age=86400, stale-while-revalidate=604800';
const WEEK = 'public, max-age=604800, stale-while-revalidate=2592000';
const IMMUTABLE = 'public, max-age=31536000, immutable';

type HeaderRule = { source: string; headers: { key: string; value: string }[] };

function rule(source: string, values: Readonly<Record<string, string>>): HeaderRule {
  return { source, headers: Object.entries(values).map(([key, value]) => ({ key, value })) };
}

/**
 * The cache rules of the static files (gslides-parity SPEC-4 0.43, 1.6, 3.13): the icon set and
 * the card a day with a week stale, the manifest a day, the manifest icons a week, the content
 * hashed /home/** screenshots and the GT cover a year and immutable, the GT deck's twins an hour
 * with a day at the CDN. Every public file also carries `STATIC_HEADERS`.
 */
const HEADER_RULES: HeaderRule[] = [
  rule('/', { 'x-robots-tag': 'noindex', ...STATIC_HEADERS }),
  /* the exchange's own headers, on the redirect that answers a browser before it */
  rule('/s/:path*', { ...STATIC_HEADERS, ...EXCHANGE_HEADERS }),
  rule('/favicon.ico', { 'cache-control': DAY, ...STATIC_HEADERS }),
  rule('/robots.txt', STATIC_HEADERS),
  rule('/icon.svg', { 'cache-control': DAY }),
  rule('/apple-touch-icon.png', { 'cache-control': DAY }),
  rule('/og/turboslide.png', { 'cache-control': DAY }),
  rule('/manifest.webmanifest', { 'cache-control': 'public, max-age=86400' }),
  rule('/icons/:path*', { 'cache-control': WEEK }),
  rule('/brand/:path*', { 'cache-control': DAY }),
  rule('/brand/cover/:path*', { 'cache-control': IMMUTABLE }),
  rule('/home/:path+', { 'cache-control': IMMUTABLE }),
  /* the site pages' content hashed script (scripts/build-site-script.mjs) */
  rule('/_site/:path+', { 'cache-control': IMMUTABLE }),
  rule('/decks/gt-brand/assets/:path*', {
    'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
  }),
  /* the attachment rule of the assets route (server/headers.ts assetResponseHeaders; SPEC-3 0.28,
     report 04 F5) on the GT deck's twins the CDN serves as public files */
  rule('/decks/:deck/assets/:path(.*\\.(?:json|svg))', {
    'content-disposition': 'attachment',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "sandbox; default-src 'none'",
    'cross-origin-resource-policy': 'same-site',
  }),
];

/**
 * The site pages' headers (docs/SPEED.md step 1): each is one static file whose inline scripts are
 * the app's constants, so the CDN answers it with the same policy the proxy wrote, by hashes and
 * without a nonce (scripts/build-csp-manifest.mjs fails the build when a page holds a script this
 * policy refuses). A development page carries Next's own scripts, which no hash here names.
 */
const siteHeaderRules = (): HeaderRule[] =>
  process.env.NODE_ENV === 'production'
    ? SITE_PAGES.map((page) =>
        rule(page, securityHeadersFor(page, { secure: true, hashes: CONSTANT_SCRIPT_HASHES })),
      )
    : [];

const withMdx = createMDX({ index: false, macro: { include: ['*.ts'] } });

const config: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // the app ran without React's strict mode under TanStack Start; its mount effects attach
  // sessions and rooms once, which a doubled effect in development would repeat
  reactStrictMode: false,
  poweredByHeader: false,
  // the badge in the corner of a development page would sit in every pixel diff and audit
  devIndicators: false,
  // Next forwards a page's console warnings to the dev server's terminal unless told not to; a
  // console loop once wrote a 10.7 GB log in eleven minutes (AGENTS.md, "Dev server rules")
  logging: { browserToTerminal: false },
  /* the proxy answers a trailing slash with the 308 and the page headers (src/proxy.ts) */
  skipTrailingSlashRedirect: true,
  /* The type check is `tsc -b` (scripts/check.mjs step 4, CI), which builds the project
     references in order. Next's own pass reads the referenced packages' declarations under
     dist/types, which a fresh clone and the Vercel build do not have and which the CLI's tsdown
     bundle clears, so it failed with TS6305 there; the Vite build never type checked either. */
  typescript: { ignoreBuildErrors: true },
  transpilePackages: WORKSPACE_PACKAGES,
  serverExternalPackages: ['sharp', 'playwright-core', '@sparticuz/chromium'],
  outputFileTracingRoot: REPO,
  outputFileTracingIncludes: {
    '/**/*': [...SEED_FILES, ...PACKAGE_FILES, ...UNTRACED_PACKAGES],
  },
  /* Turbopack applies neither list to the proxy's entry under any key (the route glob,
     `middleware` and `proxy` measured): its trace is the whole app folder, which `.vercelignore`
     trims, and it reads the script policy's hash list by a literal path (src/server/csp-hashes.ts) */
  outputFileTracingExcludes: {
    '/**/*': ['../../.turboslide/**/*', ...UNREAD_APP_FILES],
  },
  turbopack: {
    root: REPO,
    rules: {
      /* `?raw` reads a file as its text, the Vite query the contracts, the logo index snapshot and
         the home field already import with (measured: Turbopack's `text` type, 2026-12-14; on a
         relative path only, the query does not pass through a package's exports) */
      '*': { condition: { query: /[?&]raw(?=&|$)/ }, type: 'text' },
    },
  },
  env: {
    /* the build's commit for the site footer (components/site/build.ts) */
    TURBOSLIDE_BUILD_STAMP: buildCommit()?.slice(0, 7) ?? '',
  },
  headers: () => Promise.resolve([...HEADER_RULES, ...siteHeaderRules()]),
  redirects: () =>
    Promise.resolve([{ source: '/', destination: '/new', permanent: false }, ...LINK_REDIRECTS]),
  rewrites: () =>
    Promise.resolve({
      /* the docs' markdown twins (/docs/<page>.md) answer from one route handler, because a Next
         folder cannot end a catch all segment with `.md` (app/docs-md/[[...slug]]/route.ts) */
      beforeFiles: [
        { source: '/docs/:path(.+)\\.md', destination: '/docs-md/:path' },
        ...PAGE_REWRITES,
      ],
      afterFiles: [],
      fallback: [],
    }),
};

export default withMdx(config);
