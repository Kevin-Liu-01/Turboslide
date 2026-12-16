// The prerendered HTML documents a `next build` wrote, in either of the two layouts Next 16.5
// writes them in.
//
// - Without a build adapter (a local `next build`, `next start`, the check chain) each document
//   sits under `.next/server/app` or `.next/server/pages` at its page's path, route groups kept as
//   folders: `server/app/(slides)/decks.html` answers `/decks`.
// - With one, which is how Vercel builds (it sets `NEXT_ADAPTER_PATH`; the build log reads
//   "Running onBuildComplete from Vercel"), every document goes to
//   `server/route-cache/<kind>/<sha256 of the source route>/$<path>.html`
//   (next/dist/server/lib/route-cache-key.js `getRouteCacheKey`, with `normalizePagePath`, so `/`
//   is `$/index.html`), and `server/app` holds none.
//
// scripts/build-csp-manifest.mjs and scripts/check-vercel-output.mjs list shells through here, so
// a local build and Vercel's read the same documents. The guard's pass of dc6d4204b failed on
// Vercel because the manifest step read `server/app` alone (docs/rebuild/lane-1.md, "The adapter
// layout"). A local build reproduces Vercel's layout with `NEXT_ADAPTER_PATH` set to a module
// whose default export is `{ name, onBuildComplete() {} }`.

import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** The route cache's kind folders that hold documents, and the router each one is. */
const DOCUMENT_KINDS = { APP_PAGE: 'app', PAGES: 'pages' };

/** Every file under a folder whose name ends in `.html`, as absolute paths. */
function htmlUnder(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** A path under a folder as a URL path, `/` separated, `.html` dropped. */
function pathUnder(root, file) {
  return `/${relative(root, file).split(sep).join('/')}`.replace(/\.html$/, '');
}

/**
 * The page a document of the plain layout answers: its path without the route groups, `index`
 * as `/`.
 */
function plainPage(root, file) {
  const path = pathUnder(root, file)
    .split('/')
    .filter((segment) => !/^\(.+\)$/.test(segment))
    .join('/');
  return path === '/index' || path === '' ? '/' : path.replace(/\/index$/, '');
}

/**
 * The page a document of the route cache answers: the path after its `$` folder, the inverse of
 * `normalizePagePath` (`/index` is `/`, and a page under `/index` gained a second `index`).
 */
function cachedPage(dollar, file) {
  const path = pathUnder(dollar, file);
  if (path === '/index') return '/';
  return path.startsWith('/index/') ? path.slice('/index'.length) : path;
}

/**
 * The build's prerendered documents under `nextDir` (an app's `.next`), each with the page it
 * answers and its router, and the layout they were read from: `adapter` when the route cache
 * holds any, else `plain`.
 *
 * @param {string} nextDir
 * @returns {{ layout: 'adapter' | 'plain', shells: { file: string, page: string, router: 'app' | 'pages' }[] }}
 */
export function prerenderedShells(nextDir) {
  const server = join(nextDir, 'server');
  const cached = [];
  for (const [kind, router] of Object.entries(DOCUMENT_KINDS)) {
    const kindDir = join(server, 'route-cache', kind);
    if (!existsSync(kindDir)) continue;
    for (const owner of readdirSync(kindDir, { withFileTypes: true })) {
      if (!owner.isDirectory()) continue;
      const dollar = join(kindDir, owner.name, '$');
      for (const file of htmlUnder(dollar)) {
        cached.push({ file, page: cachedPage(dollar, file), router });
      }
    }
  }
  if (cached.length > 0) return { layout: 'adapter', shells: cached };
  const plain = [];
  for (const router of ['app', 'pages']) {
    const root = join(server, router);
    for (const file of htmlUnder(root)) plain.push({ file, page: plainPage(root, file), router });
  }
  return { layout: 'plain', shells: plain };
}
