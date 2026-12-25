#!/usr/bin/env node
// The hash sources of the prerendered shells (docs/REBUILD.md 4.3 item 13; Kevin, 2026-12-14:
// "Drop strict-dynamic"). A prerendered shell is served as the build wrote it, so the inline
// scripts Next put in it (the flight data) carry no nonce, and the policy admits them by their
// hashes. This step runs after `next build` (the package's `build`), reads every prerendered HTML
// file the build wrote, in either of Next's two layouts (scripts/prerendered-shells.mjs: a local
// build's `.next/server/app` and `pages`, or Vercel's adapter build's `.next/server/route-cache`),
// and writes generated/csp-shells.json: one
// entry per shell with the route's pattern and the `'sha256-…'` source of each inline script that
// runs (a data block, `application/json` or `application/ld+json`, is not script and needs none).
// The proxy reads it through src/server/csp-hashes.ts `shellHashesFor`; concrete paths come first,
// then the dynamic routes' fallback shells in the order of Next's routes manifest.
//
// The site pages (src/server/next/page-paths.ts) answer with the policy next.config.ts wrote before
// the build, so the run also exits 1 when one of their shells holds a script that policy refuses.
//
// On Vercel the proxy's function carries only the files its trace names, and Next writes that
// trace during `next build`, before this list exists. So `--placeholder` runs before `next build`
// and writes an empty list at the same path, the proxy's literal read of it (src/server/csp-hashes.ts)
// puts the path in the proxy's trace, and the run after the build fills the file the trace already
// names. It exits 1 when the trace
// does not name it: the held preview of bdcd4f3b5 read no list from `.next/` and refused the
// shells' scripts (docs/rebuild/lane-1.md, "The held preview"). The trace also records the
// file's hash while it is the placeholder, and Vercel's adapter passes that hash with the file
// (`.vc-config.json` `fileHashes`), so the placeholder carries a value unique to the build: the
// recorded hash then never names another build's list.
//
//   node scripts/build-csp-manifest.mjs --placeholder   before `next build`
//   node scripts/build-csp-manifest.mjs                 after it

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE_PAGES } from '../src/server/next/page-paths.ts';
import { prerenderedShells } from './prerendered-shells.mjs';

const APP = fileURLToPath(new URL('..', import.meta.url));
const NEXT = join(APP, '.next');
const OUT = join(APP, 'generated', 'csp-shells.json');
/** The traces of what reads the list, the file lists Vercel packages their functions from. */
const READER_TRACES = [
  'middleware.js.nft.json',
  'app/api/page/deck/[deckId]/route.js.nft.json',
  'app/api/page/docs/[[...path]]/route.js.nft.json',
  'app/api/page/open/route.js.nft.json',
].map((file) => join(NEXT, 'server', file));

await mkdir(dirname(OUT), { recursive: true });
if (process.argv.includes('--placeholder')) {
  await writeFile(OUT, `${JSON.stringify({ routes: [], placeholder: randomUUID() })}\n`);
  console.log("csp shells: an empty list at generated/csp-shells.json for the proxy's trace");
  process.exit(0);
}

/** Script types a browser runs, so the policy applies (`speculationrules` included). */
const RUNNABLE = new Set([
  '',
  'text/javascript',
  'application/javascript',
  'module',
  'speculationrules',
]);

const hashSource = (text) =>
  `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

/** Every inline script of a document that runs, by its text. */
function inlineScripts(html) {
  const out = [];
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = match[1] ?? '';
    if (/\ssrc\s*=/i.test(attrs)) continue;
    const type = (/\stype\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] ?? '').trim().toLowerCase();
    if (!RUNNABLE.has(type)) continue;
    out.push(match[2] ?? '');
  }
  return out;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const manifest = JSON.parse(await readFile(join(NEXT, 'routes-manifest.json'), 'utf8'));
const dynamicOrder = new Map(
  (manifest.dynamicRoutes ?? []).map((route, index) => [route.page, { index, regex: route.regex }]),
);

const exact = [];
const patterns = [];
/* Next answers every address no route matches from the app's `_not-found` shell, so its hashes are
   the last entry and match any path (lane 7 measured /nope answering 404 with its 16 flight scripts
   refused). The pages router's error documents answer no address here. */
let notFound = null;
const { layout, shells } = prerenderedShells(NEXT);
const seen = new Set();
for (const { file, page, router } of shells) {
  if (page === '/_global-error' || page === '/404' || page === '/500') continue;
  if (seen.has(page)) throw new Error(`two prerendered shells answer ${page}`);
  seen.add(page);
  const hashes = [...new Set(inlineScripts(await readFile(file, 'utf8')).map(hashSource))];
  if (page === '/_not-found') {
    if (router === 'app') notFound = { page, regex: '^/', hashes };
    continue;
  }
  if (page.includes('[')) {
    const dynamic = dynamicOrder.get(page);
    if (dynamic === undefined) throw new Error(`no route pattern for the shell ${page}`);
    patterns.push({ page, regex: dynamic.regex, hashes, order: dynamic.index });
  } else {
    exact.push({ page, regex: `^${escape(page === '/' ? '' : page)}(?:/)?$`, hashes });
  }
}
exact.sort((a, b) => a.page.localeCompare(b.page));
patterns.sort((a, b) => a.order - b.order);
if (notFound === null) {
  throw new Error(`no app _not-found shell among the ${shells.length} of the ${layout} layout`);
}
const routes = [
  ...exact,
  ...patterns.map(({ page, regex, hashes }) => ({ page, regex, hashes })),
  notFound,
];
await writeFile(OUT, `${JSON.stringify({ routes }, null, 1)}\n`);
const total = routes.reduce((sum, route) => sum + route.hashes.length, 0);
console.log(
  `csp shells: ${routes.length} routes (${exact.length} paths, ${patterns.length} patterns, the not-found shell), ${total} hashes, from the ${layout} layout`,
);

for (const file of READER_TRACES) {
  const trace = JSON.parse(await readFile(file, 'utf8'));
  const named = relative(dirname(file), OUT).split(sep).join('/');
  if (!trace.files.includes(named)) {
    console.error(
      `csp shells: the trace ${relative(APP, file)} does not name ${named}, so its function on Vercel would read no list (src/server/csp-hashes.ts SHELL_MANIFEST)`,
    );
    process.exitCode = 1;
  }
}

/* the policy each site page is served with, as Next compiled next.config.ts's header rules */
for (const page of SITE_PAGES) {
  const policy = manifest.headers
    .find((entry) => entry.source === page)
    ?.headers.find((header) => header.key === 'content-security-policy')?.value;
  const refused = exact
    .find((shell) => shell.page === page)
    ?.hashes.filter((hash) => !policy?.includes(hash));
  if (policy === undefined || refused === undefined || refused.length > 0) {
    console.error(
      `csp shells: ${page} ${policy === undefined ? 'has no policy' : refused === undefined ? 'has no shell' : `holds ${refused.length} inline scripts its policy refuses`} (next.config.ts siteHeaderRules)`,
    );
    process.exitCode = 1;
  }
}
