import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { HERO_POSTER_EAGER, SITE_SCRIPT_LOADER } from '../components/site/first-paint';
import { SPECULATION_RULES_JSON } from '../components/site/speculation-rules';
import { BOOT_SCRIPTS } from '../page-parts/boot-scripts';
import { LINK_BOOT_SCRIPT } from '../page-parts/link-boot';
import { PRINT_FIT_SCRIPT } from '../page-parts/print-fit';

/**
 * The hash sources of the script policy (docs/REBUILD.md 4.3 item 13; Kevin, 2026-12-14: "Drop
 * strict-dynamic"). Every document carries `script-src 'self' 'nonce-<per request>' <hashes>
 * 'wasm-unsafe-eval'` (server/headers.ts `buildCsp`). A page rendered for the request carries the
 * nonce on Next's own inline scripts; a prerendered shell carries none, so its inline scripts pass
 * by their hashes:
 *
 * - the inline scripts the app writes itself, which are constants: the root layout's boot scripts
 *   (page-parts/boot-scripts.ts, which pages/_document.tsx writes a subset of), print's fit script,
 *   /home's Speculation Rules, the site pages' two first paint scripts and the opening page's. Every document's policy
 *   names them, so a page rendered for the request needs no nonce on them either, and a site page
 *   holds no other script, so its whole policy is known before the build (next.config.ts).
 * - the inline scripts Next writes into each prerendered shell (the flight data), which change
 *   with every build: scripts/build-csp-manifest.mjs reads them from the build's HTML after `next
 *   build` into `generated/csp-shells.json`, one entry per route with the route's pattern, and
 *   `shellHashesFor` names the entry whose pattern the path matches. A dev server prerenders
 *   nothing; the list a checkout's last build left only adds sources to its policy.
 *
 * Server only: the module reads node:crypto and node:fs (the proxy runs on Node).
 */

/** One CSP hash source for a script's text. */
export function hashSource(text: string): string {
  return `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
}

/** The app's own inline scripts, every one a constant. */
const CONSTANT_SCRIPTS: readonly string[] = [
  ...BOOT_SCRIPTS,
  PRINT_FIT_SCRIPT,
  SPECULATION_RULES_JSON,
  HERO_POSTER_EAGER,
  SITE_SCRIPT_LOADER,
  LINK_BOOT_SCRIPT,
];

/** The policy of a page that holds no other script: a site page's (next.config.ts). */
export const CONSTANT_SCRIPT_HASHES: readonly string[] = [
  ...new Set(CONSTANT_SCRIPTS.map(hashSource)),
];

/** The build's manifest as scripts/build-csp-manifest.mjs writes it. */
type ShellManifest = {
  routes: { page: string; regex: string; hashes: string[] }[];
};

/**
 * The manifest under the app's folder, the working directory of `next start`, `next dev` and the
 * function on Vercel. The path is a literal under `process.cwd()`, so the tracer puts this one file
 * in the proxy's function (docs/rebuild/lane-1.md, "The held preview").
 */
const SHELL_MANIFEST = join(process.cwd(), 'generated', 'csp-shells.json');

type CompiledRoute = { regex: RegExp; hashes: readonly string[] };

let compiled: readonly CompiledRoute[] | null = null;

/** The manifest's routes, read once per process; none before a build. */
function shellRoutes(): readonly CompiledRoute[] {
  if (compiled !== null) return compiled;
  try {
    const manifest = JSON.parse(readFileSync(SHELL_MANIFEST, 'utf8')) as ShellManifest;
    compiled = manifest.routes.map((route) => ({
      regex: new RegExp(route.regex),
      hashes: route.hashes,
    }));
  } catch {
    compiled = [];
  }
  return compiled;
}

/** The hash sources of the prerendered shell a path is answered from, or none. */
function shellHashesFor(pathname: string): readonly string[] {
  return shellRoutes().find((route) => route.regex.test(pathname))?.hashes ?? [];
}

/** Every hash source the policy of one document names. */
export function scriptHashesFor(pathname: string): readonly string[] {
  return [...CONSTANT_SCRIPT_HASHES, ...shellHashesFor(pathname)];
}
