#!/usr/bin/env node
// The hash sources of the prerendered shells (docs/REBUILD.md 4.3 item 13; Kevin, 2026-12-14:
// "Drop strict-dynamic"). A prerendered shell is served as the build wrote it, so the inline
// scripts Next put in it (the flight data) carry no nonce, and the policy admits them by their
// hashes. This step runs after `next build` (the package's `build`), reads every prerendered HTML
// file under .next/server/app and .next/server/pages, and writes .next/csp-shells.json: one entry
// per shell with the route's pattern and the `'sha256-…'` source of each inline script that runs
// (a data block, `application/json` or `application/ld+json`, is not script and needs none). The
// proxy reads it through src/server/csp-hashes.ts `shellHashesFor`; concrete paths come first,
// then the dynamic routes' fallback shells in the order of Next's routes manifest.
//
//   node scripts/build-csp-manifest.mjs

import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('..', import.meta.url));
const NEXT = join(APP, '.next');
const OUT = join(NEXT, 'csp-shells.json');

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

async function htmlFiles(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true, recursive: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name));
}

/**
 * The route a prerendered file answers: its path under the folder without the route groups
 * (`(slides)/decks.html` answers `/decks`), `index` as `/`.
 */
function routeOf(root, file) {
  const path = relative(root, file)
    .split(sep)
    .filter((segment) => !/^\(.+\)$/.test(segment))
    .join('/')
    .replace(/\.html$/, '');
  return path === 'index' || path === '' ? '/' : `/${path.replace(/\/index$/, '')}`;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const manifest = JSON.parse(await readFile(join(NEXT, 'routes-manifest.json'), 'utf8'));
const dynamicOrder = new Map(
  (manifest.dynamicRoutes ?? []).map((route, index) => [route.page, { index, regex: route.regex }]),
);

const exact = [];
const patterns = [];
for (const root of [join(NEXT, 'server/app'), join(NEXT, 'server/pages')]) {
  for (const file of await htmlFiles(root)) {
    const page = routeOf(root, file);
    /* Next's own error documents answer no address the proxy sees */
    if (page === '/_not-found' || page === '/_global-error' || page === '/404' || page === '/500')
      continue;
    const hashes = [...new Set(inlineScripts(await readFile(file, 'utf8')).map(hashSource))];
    if (page.includes('[')) {
      const dynamic = dynamicOrder.get(page);
      if (dynamic === undefined) throw new Error(`no route pattern for the shell ${page}`);
      patterns.push({ page, regex: dynamic.regex, hashes, order: dynamic.index });
    } else {
      exact.push({ page, regex: `^${escape(page === '/' ? '' : page)}(?:/)?$`, hashes });
    }
  }
}
exact.sort((a, b) => a.page.localeCompare(b.page));
patterns.sort((a, b) => a.order - b.order);
const routes = [...exact, ...patterns.map(({ page, regex, hashes }) => ({ page, regex, hashes }))];
await writeFile(OUT, `${JSON.stringify({ routes }, null, 1)}\n`);
const total = routes.reduce((sum, route) => sum + route.hashes.length, 0);
console.log(
  `csp shells: ${routes.length} routes (${exact.length} paths, ${patterns.length} patterns), ${total} hashes`,
);
