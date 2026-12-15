#!/usr/bin/env node
// The GT deck's pictures as static files of the deployment (docs/REBUILD.md 4.3 item 14;
// gslides-parity SPEC-4 0.35). The functions carry the seed decks without these 34 MB
// (next.config.ts `SEED_FILES`), so the CDN answers `/decks/gt-brand/assets/<file>` from
// public/ before the assets route runs, as Nitro's `publicAssets` did until lane 1, and a fresh
// instance fetches them from there (server/root.ts `fetchSeedAsset`). The package's `build` runs
// this before `next build`; the held preview of bdcd4f3b5 answered 404 for every one without it
// (docs/rebuild/lane-1.md, "The held preview").
//
// Only the raster types are copied. Any other file (the material recipe's `.json`, an `.svg`)
// stays with the assets route, which serves it as an attachment under a sandboxing policy
// (server/headers.ts `assetResponseHeaders`; report 04 F5), a rule a public file cannot carry.
//
//   node scripts/copy-seed-twins.mjs

import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = join(APP, '..', '..');
const DECK = 'gt-brand';
const FROM = join(REPO, 'decks', DECK, 'assets');
const TO = join(APP, 'public', 'decks', DECK, 'assets');
/** The types the route serves inline too (server/headers.ts `INLINE_TYPES`). */
const RASTER = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

await rm(join(APP, 'public', 'decks'), { recursive: true, force: true });
await mkdir(TO, { recursive: true });
const entries = await readdir(FROM, { withFileTypes: true });
let copied = 0;
let left = 0;
for (const entry of entries) {
  if (!entry.isFile()) continue;
  if (!RASTER.has(extname(entry.name).toLowerCase())) {
    left += 1;
    continue;
  }
  await copyFile(join(FROM, entry.name), join(TO, entry.name));
  copied += 1;
}
console.log(
  `seed twins: ${copied} pictures of ${DECK} in public/, ${left} left to the assets route`,
);
