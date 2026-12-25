#!/usr/bin/env node
// Check step 30 (gslides-parity SPEC-4 0.45, 3.13, 6.1; docs/REBUILD.md 4.3 items 5 and 15): what
// `next build` wrote under apps/studio/.next, read the way Vercel and `next start` serve it. No
// `vercel build` runs: that needs the project's settings from a credentialed `vercel pull`, and
// everything Vercel derives for these rows comes from the files read here (docs/rebuild/lane-1.md,
// "Step 30").
//
//   pnpm --filter @turboslide/studio build && node scripts/check-vercel-output.mjs
//   node scripts/check-vercel-output.mjs --dir apps/studio/.next --report --json .turboslide/vercel-output.json
//
// Options: --dir <path> (the build folder; apps/studio/.next); --report (print every row and exit 0
// whatever the result); --json <file> (the rows and the sizes).
//
// The rows:
//
// - headers: Next's `headers()` rules from routes-manifest.json, applied the way Next and Vercel
//   apply them (every rule whose pattern matches, a later rule's value winning for one key): the
//   cache rules of SPEC-4 1.6, and the security headers of SPEC-3 8.8 on the answers no proxy sees
//   (hardening HR-W#3a: the root redirect, the icon and robots.txt).
// - redirects: the root redirect of SPEC-4 0.43, a 307 to /new, with `x-robots-tag: noindex`.
// - proxy: the proxy is built and its matcher covers the page addresses, whose security headers
//   and script policy it writes per request (src/proxy.ts), and leaves out the route handlers, the
//   public files, and the site, docs and deck pages that answer without it.
// - static: the icon set of SPEC-4 0.13 under apps/studio/public, the site pages' one script,
//   and the GT deck's pictures under public/decks/gt-brand/assets (REBUILD.md 4.3 item 14), the
//   raster types alone.
// - prerendered: /home, /features, /faq and /about as static documents that ship no framework
//   script (REBUILD.md 4.3 item 18), and the docs pages. The documents are read in either of the
//   layouts Next writes (apps/studio/scripts/prerendered-shells.mjs): a local build's
//   `server/app` and `server/pages`, or the `server/route-cache` of a build with an adapter, which
//   is how Vercel builds; the guard's pass of dc6d4204b failed on Vercel where this step passed on
//   the local layout (docs/rebuild/lane-1.md, "The adapter layout").
// - csp: generated/csp-shells.json admits every inline script of every prerendered shell under
//   the shell's own entry, the proxy's trace names it, and no shell carries a nonce fixed at
//   build (decision 7: a shell's inline scripts pass by their hashes, a rendered page's by the
//   request's nonce).
// - functions: each route's traced files (its `.nft.json` with Next's server runtime) against
//   Vercel's 250 MB cap. Vercel groups routes into functions no larger than the cap, so a route
//   over it is the failure; the union of every trace is reported beside it. A stale `.output` or
//   `dist` under the app is not counted, since no upload carries it. Every route that loads
//   playwright-core carries its browsers.json; the proxy, which never loads it, is not counted.
//
// The pictures, the proxy's trace and the playwright-core rows came from the held preview of
// bdcd4f3b5 (docs/rebuild/lane-1.md, "The held preview"): the local build's files showed each of
// the three faults, and no row read them.
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { prerenderedShells } from '../apps/studio/scripts/prerendered-shells.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * SPEC-4 1.6: the header rules, each with a sample path; `cache`, when set, is what the sample's
 * cache-control must read: the content named GT cover under /brand/cover/ is immutable, not the
 * /brand/** day (hardening HR-PS#10).
 */
const HEADER_RULES = [
  { rule: '/favicon.ico', sample: '/favicon.ico' },
  { rule: '/icon.svg', sample: '/icon.svg' },
  { rule: '/apple-touch-icon.png', sample: '/apple-touch-icon.png' },
  { rule: '/og/turboslide.png', sample: '/og/turboslide.png' },
  { rule: '/manifest.webmanifest', sample: '/manifest.webmanifest' },
  { rule: '/icons/**', sample: '/icons/icon-512.png' },
  { rule: '/brand/**', sample: '/brand/hero-dark.png' },
  {
    rule: '/brand/cover/**',
    sample: '/brand/cover/gt-brand-dark-0123abcd.png',
    cache: /^public, max-age=31536000, immutable$/,
  },
  { rule: '/home/**', sample: '/home/01-editor-0123abcd.jpg' },
  { rule: '/_site/**', sample: '/_site/site-0123abcd.js', cache: /immutable/ },
  { rule: '/decks/gt-brand/assets/**', sample: '/decks/gt-brand/assets/opener.png' },
];
/** SPEC-4 0.43: the root redirect. */
const ROOT_REDIRECT = { rule: '/', to: '/new', status: 307, header: 'x-robots-tag' };
/** SPEC-4 0.13: the icon set Next serves from public/. */
const STATIC_FILES = [
  'favicon.ico',
  'icon.svg',
  'apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-mask-192.png',
  'icons/icon-mask-512.png',
  'icons/icon-mono-512.png',
  'icons/icon-dark-192.png',
  'icons/icon-dark-512.png',
  'manifest.webmanifest',
  'robots.txt',
  'og/turboslide.png',
  'brand-manifest.json',
];
/** REBUILD.md 4.3 item 18: the static site pages under src/pages. */
const SITE_PAGES = ['home', 'features', 'faq', 'about'];
/** HR-W#3a: the security headers of an answer no proxy sees, the values of server/static-headers.ts. */
const STATIC_SECURITY = {
  'x-content-type-options': /^nosniff$/,
  'x-frame-options': /^DENY$/,
  'cross-origin-opener-policy': /^same-origin$/,
  'referrer-policy': /^strict-origin-when-cross-origin$/,
  'permissions-policy': /geolocation=\(\)/,
  'strict-transport-security': /^max-age=63072000; includeSubDomains; preload$/,
};
/** HR-W#3a: the static answers outside the proxy's matcher that must carry them. */
const STATIC_SECURITY_PATHS = ['/', '/favicon.ico', '/robots.txt'];
/** The page addresses the proxy answers (src/proxy.ts `config.matcher`). */
const PROXY_PATHS = [
  '/new',
  '/decks',
  '/Deck/gt-brand',
  '/deck/gt-brand/',
  '/edit/gt-brand',
  '/present/gt-brand',
  '/home/',
  '/docs/',
  '/signin',
  '/no-such-page',
];
/**
 * The addresses the proxy leaves to a route handler or the public files. A deck page and a docs
 * page go to a handler and a site page to its file (apps/studio/src/server/next/page-paths.ts); a
 * matcher with a condition (a client navigation, a published player) is not counted.
 */
const NOT_PROXY_PATHS = [
  '/deck/gt-brand',
  '/docs',
  '/docs/agents',
  '/home',
  '/features',
  '/faq',
  '/about',
  '/api/agent',
  '/api/s/decks.readDeckCard',
  '/mcp',
  '/s/abc',
  '/fonts/inter.css',
  '/docs/index.md',
  '/docs-md/index',
  '/decks/gt-brand/assets/opener.png',
  '/_next/static/chunks/app.js',
  '/_site/site-0123abcd.js',
  '/favicon.ico',
  '/robots.txt',
  '/llms.txt',
];
/** Script types a browser runs (scripts/build-csp-manifest.mjs `RUNNABLE`). */
const RUNNABLE = new Set([
  '',
  'text/javascript',
  'application/javascript',
  'module',
  'speculationrules',
]);
/** Vercel's per function size cap (docs/hosting.md section 6). */
const FUNCTION_CAP_BYTES = 250 * 1024 * 1024;

function parseArgs(argv) {
  const out = { dir: 'apps/studio/.next', report: false, json: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dir') out.dir = argv[++i];
    else if (arg === '--report') out.report = true;
    else if (arg === '--json') out.json = argv[++i];
    else throw new Error(`check-vercel-output: unknown argument ${arg}`);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const NEXT = resolve(ROOT, args.dir);
const APP = dirname(NEXT);
const PUBLIC = join(APP, 'public');
const rows = [];
let failures = 0;

function row(kind, name, ok, detail, asserted = true) {
  if (asserted && !ok) failures += 1;
  rows.push({ kind, name, ok, detail, asserted });
  console.log(
    `${asserted ? (ok ? 'ok  ' : 'FAIL') : 'info'} ${kind.padEnd(11)} ${name.padEnd(48)} ${detail}`,
  );
}

const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const readJson = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);
const hashSource = (text) =>
  `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

/** Every file under a folder whose name passes the test, as absolute paths. */
function filesUnder(dir, test) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Every inline script of a document that runs, by its text. */
function inlineScripts(html) {
  const out = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] ?? '';
    if (/\ssrc\s*=/i.test(attrs)) continue;
    const type = (/\stype\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '').trim().toLowerCase();
    if (RUNNABLE.has(type)) out.push(match[2] ?? '');
  }
  return out;
}

/**
 * The address every script element of a document loads: its `src`, or the `data-src` an inline
 * loader appends after the first paint (the site pages since lane 7's H1,
 * apps/studio/src/components/site/first-paint.ts).
 */
const scriptSources = (html) =>
  [...html.matchAll(/<script\b[^>]*\s(?:data-)?src="([^"]*)"/gi)].map((match) => match[1] ?? '');

// ---------------------------------------------------------------------------------------------

if (!existsSync(join(NEXT, 'BUILD_ID'))) {
  console.error(
    `check-vercel-output: ${NEXT} holds no build; run pnpm --filter @turboslide/studio build first`,
  );
  process.exit(1);
}

const routes = readJson(join(NEXT, 'routes-manifest.json'));
row(
  'config',
  'routes-manifest.json',
  routes !== null,
  routes === null
    ? 'missing'
    : `version ${routes.version}, ${routes.headers?.length ?? 0} header rules, ${routes.redirects?.length ?? 0} redirects`,
);

const headerRules = (routes?.headers ?? []).map((entry) => ({
  ...entry,
  test: new RegExp(entry.regex),
}));

/** The headers Next gives a path from its rules: every matching rule, the later value winning. */
function collectedHeaders(path) {
  const out = {};
  for (const entry of headerRules) {
    if (!entry.test.test(path)) continue;
    for (const { key, value } of entry.headers) out[key.toLowerCase()] = value;
  }
  return out;
}

// SPEC-4 1.6: the cache rules
for (const { rule, sample, cache } of HEADER_RULES) {
  const value = collectedHeaders(sample)['cache-control'];
  row(
    'headers',
    `cache rule ${rule}`,
    typeof value === 'string' && (cache === undefined || cache.test(value)),
    value === undefined ? `no rule gives ${sample} a cache-control` : `cache-control: ${value}`,
  );
}

// HR-W#3a: the answers no proxy sees carry the security headers
for (const path of STATIC_SECURITY_PATHS) {
  const headers = collectedHeaders(path);
  const missing = Object.entries(STATIC_SECURITY)
    .filter(([name, value]) => typeof headers[name] !== 'string' || !value.test(headers[name]))
    .map(([name]) => name);
  row(
    'headers',
    `static headers ${path}`,
    missing.length === 0,
    missing.length === 0 ? 'every security header' : `missing ${missing.join(', ')}`,
  );
}

// SPEC-4 0.43: the root redirect with its robots header
{
  const redirect = (routes?.redirects ?? []).find(
    (entry) => entry.internal !== true && new RegExp(entry.regex).test(ROOT_REDIRECT.rule),
  );
  const robots = collectedHeaders(ROOT_REDIRECT.rule)[ROOT_REDIRECT.header];
  row(
    'redirects',
    `redirect ${ROOT_REDIRECT.rule} -> ${ROOT_REDIRECT.to} (${ROOT_REDIRECT.status}, ${ROOT_REDIRECT.header})`,
    redirect !== undefined &&
      redirect.statusCode === ROOT_REDIRECT.status &&
      redirect.destination === ROOT_REDIRECT.to &&
      typeof robots === 'string' &&
      /noindex/i.test(robots),
    redirect === undefined
      ? 'no redirect matches /'
      : `status ${redirect.statusCode}, to ${redirect.destination}, ${ROOT_REDIRECT.header} ${robots ?? 'none'}`,
  );
}

// the proxy and its matcher
{
  const middleware = readJson(join(NEXT, 'server/middleware-manifest.json'));
  const functions = readJson(join(NEXT, 'server/functions-config-manifest.json'));
  const matchers =
    Object.values(middleware?.middleware ?? {})[0]?.matchers ??
    functions?.functions?.['/_middleware']?.matchers ??
    [];
  const tests = matchers
    .filter((matcher) => matcher.has === undefined)
    .map((matcher) => new RegExp(matcher.regexp));
  const proxied = (path) => tests.some((test) => test.test(path));
  row(
    'proxy',
    'the proxy is built',
    existsSync(join(NEXT, 'server/middleware.js')) && tests.length > 0,
    `${tests.length} matcher(s)`,
  );
  const missed = PROXY_PATHS.filter((path) => !proxied(path));
  row(
    'proxy',
    'the proxy answers the page addresses',
    missed.length === 0,
    missed.length === 0
      ? `${PROXY_PATHS.length} of ${PROXY_PATHS.length}`
      : `not ${missed.join(', ')}`,
  );
  const stray = NOT_PROXY_PATHS.filter(proxied);
  row(
    'proxy',
    'the proxy leaves the handlers and files alone',
    stray.length === 0,
    stray.length === 0
      ? `${NOT_PROXY_PATHS.length} of ${NOT_PROXY_PATHS.length}`
      : `answers ${stray.join(', ')}`,
  );
}

// SPEC-4 0.13: the icon set
for (const file of STATIC_FILES) {
  const path = join(PUBLIC, file);
  const present = existsSync(path);
  row('static', file, present, present ? `${statSync(path).size} B` : 'missing');
}

// REBUILD.md 4.3 item 18: the site pages' one script
const siteManifest = readJson(join(PUBLIC, '_site/manifest.json'));
const siteScript = typeof siteManifest?.script === 'string' ? siteManifest.script : null;
row(
  'static',
  'the site script',
  siteScript !== null && existsSync(join(PUBLIC, siteScript.replace(/^\//, ''))),
  siteScript === null ? 'no public/_site/manifest.json with a script' : siteScript,
);

// the prerendered documents
const appDir = join(NEXT, 'server/app');
const pagesDir = join(NEXT, 'server/pages');
const prerendered = prerenderedShells(NEXT);
for (const page of SITE_PAGES) {
  const file = prerendered.shells.find(
    (shell) => shell.router === 'pages' && shell.page === `/${page}`,
  )?.file;
  if (file === undefined) {
    row(
      'prerender',
      `/${page}`,
      false,
      `no prerendered /${page} in the ${prerendered.layout} layout`,
    );
    continue;
  }
  const sources = scriptSources(readFileSync(file, 'utf8'));
  const framework = sources.filter((src) => src.startsWith('/_next/'));
  row(
    'prerender',
    `/${page}, no framework script`,
    framework.length === 0 && siteScript !== null && sources.includes(siteScript),
    framework.length > 0
      ? `${framework.length} Next script(s): ${framework[0]}`
      : `scripts ${sources.join(', ') || 'none'}`,
  );
}
const appShells = prerendered.shells.filter((shell) => shell.router === 'app');
const docsShells = appShells.filter((shell) => shell.page.startsWith('/docs'));
row('prerender', 'the docs pages', docsShells.length > 1, `${docsShells.length} document(s)`);
row(
  'prerender',
  'app shells',
  appShells.length > 0,
  `${appShells.length} document(s), ${prerendered.layout} layout`,
  false,
);

// REBUILD.md 4.3 item 14: the GT deck's pictures as public files, which the functions do not carry
{
  const from = join(ROOT, 'decks/gt-brand/assets');
  const to = join(PUBLIC, 'decks/gt-brand/assets');
  const raster = /\.(?:png|jpe?g|webp|gif)$/i;
  const twins = existsSync(from) ? readdirSync(from).filter((name) => raster.test(name)) : [];
  const absent = twins.filter(
    (name) =>
      !existsSync(join(to, name)) ||
      statSync(join(to, name)).size !== statSync(join(from, name)).size,
  );
  const other = existsSync(to) ? readdirSync(to).filter((name) => !raster.test(name)) : [];
  row(
    'static',
    'the GT deck pictures in public/',
    twins.length > 0 && absent.length === 0 && other.length === 0,
    twins.length === 0
      ? 'no pictures under decks/gt-brand/assets'
      : absent.length > 0
        ? `${absent.length} of ${twins.length} missing or different: ${absent.slice(0, 3).join(', ')}`
        : other.length > 0
          ? `a type the assets route must serve as an attachment: ${other.slice(0, 3).join(', ')}`
          : `${twins.length} of ${twins.length}`,
  );
  /* the other types stay with the assets route (scripts/copy-seed-twins.mjs), so its function
     carries them; without them production's route answered a 302 to the Blob copy of the recipe
     (docs/rebuild/lane-1.md, "The recipe") */
  const routeTrace = join(appDir, 'decks/[deckId]/assets/[[...path]]/route.js.nft.json');
  const trace = readJson(routeTrace);
  const carried = new Set((trace?.files ?? []).map((file) => join(dirname(routeTrace), file)));
  const others = existsSync(from) ? readdirSync(from).filter((name) => !raster.test(name)) : [];
  const uncarried = others.filter((name) => !carried.has(join(from, name)));
  row(
    'static',
    "the GT deck's other assets in the assets route",
    trace !== null && uncarried.length === 0,
    trace === null
      ? 'no trace for the assets route'
      : uncarried.length > 0
        ? `${uncarried.length} of ${others.length} not carried: ${uncarried.slice(0, 3).join(', ')}`
        : `${others.length} of ${others.length}`,
  );
}

// decision 7: the shells' inline scripts pass by their hashes, under each shell's own entry
{
  const listPath = join(APP, 'generated/csp-shells.json');
  const manifest = readJson(listPath);
  /* the proxy's function on Vercel carries the list only when the proxy's trace names it */
  const proxyTrace = readJson(join(NEXT, 'server/middleware.js.nft.json'));
  const named = relative(join(NEXT, 'server'), listPath).split(sep).join('/');
  row(
    'csp',
    "the proxy's trace carries the list",
    (proxyTrace?.files ?? []).includes(named),
    proxyTrace === null
      ? 'no proxy trace'
      : proxyTrace.files.includes(named)
        ? named
        : `not ${named}`,
  );
  const entries = (manifest?.routes ?? []).map((entry) => ({
    ...entry,
    test: new RegExp(entry.regex),
  }));
  row(
    'csp',
    'csp-shells.json',
    entries.length > 0,
    manifest === null
      ? 'missing; the package build writes it after next build'
      : `${entries.length} route(s)`,
  );
  const ignored = new Set(['/_global-error', '/404', '/500']);
  const shells = prerendered.shells.filter(({ page }) => !ignored.has(page));
  const uncovered = [];
  const fixedNonce = [];
  for (const { file, page } of shells) {
    const html = readFileSync(file, 'utf8');
    if (/\snonce="[^"]+"/.test(html)) fixedNonce.push(page);
    /* the address a concrete shell answers is its page; a dynamic shell answers any match; the
       not-found shell answers an address no route matches */
    const address =
      page === '/_not-found'
        ? '/no-route-answers-this-address'
        : page.replace(/\[\[?\.{0,3}[^\]]+\]\]?/g, 'x');
    const entry = entries.find((candidate) => candidate.test.test(address));
    const hashes = new Set(entry?.page === page ? entry.hashes : []);
    const missing = inlineScripts(html).filter((text) => !hashes.has(hashSource(text)));
    if (missing.length > 0) uncovered.push(`${page} (${missing.length})`);
  }
  row(
    'csp',
    'every shell script admitted by its own entry',
    shells.length > 0 && uncovered.length === 0,
    uncovered.length === 0
      ? `${shells.length} shell(s)`
      : `${uncovered.length} of ${shells.length}: ${uncovered.slice(0, 3).join(', ')}`,
  );
  row(
    'csp',
    'no nonce fixed at build',
    fixedNonce.length === 0,
    fixedNonce.length === 0 ? `${shells.length} shell(s)` : fixedNonce.slice(0, 3).join(', '),
  );
}

// SPEC-4 0.35, 0.45: each route's traced files against the cap
const traceCache = new Map();
/* the Vite and Nitro build folders a checkout from before the Next port may still hold: the
   proxy's trace takes the app's whole folder, and `.vercelignore` leaves both out of every
   upload, so a stale copy is not part of any deployed function */
const NOT_UPLOADED = ['.output', 'dist'].map((name) => `${join(APP, name)}/`);
/** The real files a trace names that a deployment uploads, with their sizes. */
function traceFiles(nft) {
  if (traceCache.has(nft)) return traceCache.get(nft);
  const out = new Map();
  const trace = readJson(nft);
  const base = dirname(nft);
  for (const file of [
    nft.replace(/\.nft\.json$/, ''),
    ...(trace?.files ?? []).map((f) => join(base, f)),
  ]) {
    if (NOT_UPLOADED.some((folder) => file.startsWith(folder))) continue;
    try {
      const real = realpathSync(file);
      const stat = statSync(real);
      if (stat.isFile()) out.set(real, stat.size);
    } catch {
      /* a trace may name a file the build removed; Vercel skips it too */
    }
  }
  traceCache.set(nft, out);
  return out;
}

const serverRuntime = traceFiles(join(NEXT, 'next-server.js.nft.json'));
const routeTraces = [
  ...filesUnder(appDir, (name) => /^(?:page|route)\.js\.nft\.json$/.test(name)),
  ...filesUnder(pagesDir, (name) => name.endsWith('.js.nft.json')),
];
const middlewareTrace = join(NEXT, 'server/middleware.js.nft.json');
if (existsSync(middlewareTrace)) routeTraces.push(middlewareTrace);
row(
  'functions',
  'route traces',
  routeTraces.length > 0 && serverRuntime.size > 0,
  `${routeTraces.length} route(s), server runtime ${serverRuntime.size} file(s)`,
);
/* a server external's bundle may read its own files by a computed path, which the tracer never
   sees: playwright-core's coreBundle requires browsers.json, and the held preview of bdcd4f3b5
   answered 500 on every route that loads it. The proxy's trace names the package because its
   seams import a module that does, but it never loads it (a load hook on `next start` saw none
   across the pages and one on /api/agent), and Turbopack applies no include to the proxy's entry,
   so the proxy is not counted (docs/rebuild/lane-1.md, "The held preview") */
{
  const bundle = /playwright-core\/lib\/coreBundle\.js$/;
  const beside = /playwright-core\/browsers\.json$/;
  const loading = routeTraces
    .filter((nft) => nft !== middlewareTrace)
    .filter((nft) => [...traceFiles(nft).keys()].some((f) => bundle.test(f)));
  const without = loading.filter((nft) => ![...traceFiles(nft).keys()].some((f) => beside.test(f)));
  row(
    'functions',
    "playwright-core's browsers.json beside its bundle",
    without.length === 0,
    without.length === 0
      ? `${loading.length} route(s) load the package`
      : `${without.length} of ${loading.length} without it: ${without
          .slice(0, 3)
          .map((nft) => relative(NEXT, nft).replace(/\.nft\.json$/, ''))
          .join(', ')}`,
  );
}
const union = new Map(serverRuntime);
const sizes = routeTraces
  .map((nft) => {
    const files = new Map(serverRuntime);
    for (const [file, size] of traceFiles(nft)) {
      files.set(file, size);
      union.set(file, size);
    }
    let bytes = 0;
    for (const size of files.values()) bytes += size;
    return { route: relative(NEXT, nft).replace(/\.nft\.json$/, ''), bytes, files: files.size };
  })
  .sort((a, b) => b.bytes - a.bytes);
const over = sizes.filter((size) => size.bytes >= FUNCTION_CAP_BYTES);
row(
  'functions',
  `every route under ${mb(FUNCTION_CAP_BYTES)}`,
  sizes.length > 0 && over.length === 0,
  over.length === 0
    ? `largest ${sizes[0]?.route ?? 'none'}, ${mb(sizes[0]?.bytes ?? 0)} in ${sizes[0]?.files ?? 0} file(s)`
    : `${over.length} over: ${over
        .slice(0, 3)
        .map((size) => `${size.route} ${mb(size.bytes)}`)
        .join(', ')}`,
);
for (const size of sizes.slice(0, 5))
  row('functions', size.route, true, `${mb(size.bytes)} in ${size.files} file(s)`, false);
{
  let bytes = 0;
  for (const size of union.values()) bytes += size;
  row('functions', 'every trace together', true, `${mb(bytes)} in ${union.size} file(s)`, false);
}

if (args.json) {
  mkdirSync(dirname(resolve(args.json)), { recursive: true });
  writeFileSync(
    resolve(args.json),
    JSON.stringify({ at: new Date().toISOString(), dir: NEXT, rows, functions: sizes }, null, 2),
  );
  console.log(`check-vercel-output: wrote ${resolve(args.json)}`);
}
const asserted = rows.filter((r) => r.asserted).length;
console.log(
  `check-vercel-output: ${asserted - failures} of ${asserted} assertions met under ${NEXT}`,
);
process.exit(failures > 0 && !args.report ? 1 : 0);
