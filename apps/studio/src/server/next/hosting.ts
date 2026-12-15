import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { layoutBlobClient } from '@turboslide/store/blob-vercel';
import { hostingProviders, registerHostingProviders } from '@turboslide/store/hosted';
import { directorySeed } from '@turboslide/store/seed';
import { hasBlobToken } from '@turboslide/store/select';

/**
 * What the store needs from the deployment (the hosting round; docs/hosting.md; docs/REBUILD.md
 * 4.3 items 5 and 14): the seed decks, the runtime files of the theme, fonts and export packages,
 * and the Blob client. Under Nitro they were server assets read through `useStorage`; in the Next
 * app the build traces the same files into each function at their repository paths
 * (`outputFileTracingIncludes` in next.config.ts), so the seed and the packages are folders on
 * disk, read through `directorySeed`. `ensureServerSeams()` (./seams.ts) calls this once per
 * process before a request opens the store.
 *
 * In a checkout the store reads the workspace's decks/ and packages/ itself (server/root.ts), so
 * this names the packages folder and registers the Blob client alone, from a static import: the
 * client is what
 * `TURBOSLIDE_STORE=blob` on a dev server and every hosted instance use, and Turbopack bundles
 * the workspace package only through an import it can see.
 */

/** The folders of decks/ a deployment seeds from. */
const SEED_FOLDERS = ['templates', 'gt-brand'] as const;

/** The folders of packages/ whose runtime files the renderer and the exporter read. */
const PACKAGE_FOLDERS = ['theme', 'fonts', 'export', 'materials'] as const;

/**
 * The folder a function's traced files sit under: the nearest ancestor of the working directory
 * that holds both decks/templates and packages/theme, or null.
 */
function tracedRoot(start: string = process.cwd()): string | null {
  let dir = start;
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(join(dir, 'decks', 'templates')) && existsSync(join(dir, 'packages', 'theme')))
      return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * The packages/ folder of the checkout this process runs in, or null outside one. The theme,
 * fonts and export modules find their files through `import.meta.resolve` or
 * `new URL('../', import.meta.url)`, which in a Turbopack server chunk is missing or points into
 * .next/ (docs/rebuild/lane-1.md), so a checkout names the folder in TURBOSLIDE_PACKAGES_DIR, the
 * variable a deployment's materialized folder sets (server/root.ts).
 */
export function checkoutPackagesDir(env: Record<string, string | undefined>): string | null {
  const checkout = tracedRoot(env.TURBOSLIDE_ROOT ?? process.cwd());
  return checkout === null ? null : join(checkout, 'packages');
}

/**
 * The dist folder of @paper-design/shaders under `root`, or null: the materials package's link in a
 * checkout, else the pnpm store folder a function's trace carries (next.config.ts
 * `UNTRACED_PACKAGES`). The capture module resolves the package through
 * `createRequire(import.meta.url).resolve`, which Turbopack rewrites at build time into a module id
 * that is not a path, so the server capture of a shader frame waited 15 s for a page that never
 * loaded its script and failed (the core walk's `shaders.panel.one-home`). This names the folder
 * in TURBOSLIDE_PAPER_DIST, the variable `paperDistDir` reads first.
 */
function paperDistUnder(root: string): string | null {
  const linked = join(root, 'packages', 'materials', 'node_modules', '@paper-design', 'shaders');
  if (existsSync(join(linked, 'dist'))) return join(linked, 'dist');
  const store = join(root, 'node_modules', '.pnpm');
  if (!existsSync(store)) return null;
  for (const name of readdirSync(store).sort().reverse()) {
    if (!name.startsWith('@paper-design+shaders@')) continue;
    const dist = join(store, name, 'node_modules', '@paper-design', 'shaders', 'dist');
    if (existsSync(dist)) return dist;
  }
  return null;
}

export function registerNextHosting(env: Record<string, string | undefined> = process.env): void {
  if (hostingProviders() !== null) return;
  const hosted = env.VERCEL !== undefined && env.VERCEL !== '';
  const root = hosted ? tracedRoot() : null;
  const checkout = hosted ? null : checkoutPackagesDir(env);
  if (checkout !== null) env.TURBOSLIDE_PACKAGES_DIR ??= checkout;
  const paperRoot = root ?? (checkout === null ? null : dirname(checkout));
  const paper = paperRoot === null ? null : paperDistUnder(paperRoot);
  if (paper !== null) env.TURBOSLIDE_PAPER_DIST ??= paper;
  registerHostingProviders({
    source: 'next-trace',
    seed: root === null ? null : directorySeed(join(root, 'decks'), { only: SEED_FOLDERS }),
    packages:
      root === null ? null : directorySeed(join(root, 'packages'), { only: PACKAGE_FOLDERS }),
    // layout v2 through the split client when TURBOSLIDE_BLOB_PRIVATE_TOKEN is set, the public
    // client alone otherwise (gslides-parity SPEC-3 11.4; docs/hosting.md section 10; b2.md R9)
    blob: hasBlobToken(env) ? () => Promise.resolve(layoutBlobClient(env)) : null,
  });
}
