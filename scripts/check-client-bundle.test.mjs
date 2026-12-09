// The Solid chunk check of scripts/check-client-bundle.mjs (tanstack report 5.5): a script in the
// server output named for Solid fails, and a server asset is not a Solid chunk for its name. The
// deploy build serves the shader stills raw, and Nitro wraps each one in a script named for it,
// so packages/materials/previews/pulsing-border--solid-line.webp reaches
// .output/server/_virtual/pulsing-border--solid-line.webp.mjs. Check steps 6 and 31 read that
// folder whenever a deploy build's output is in the checkout, and failed on the wrapper's name.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-client-bundle.mjs');

/** Nitro's raw wrapper of a server asset, as the node-server build writes it under _virtual/. */
const wrapper = (asset) =>
  [
    'import { base64ToUint8Array } from "./virtual_nitro-raw-helpers.mjs";',
    `//#region virtual:nitro:raw:/repo/packages/materials/previews/${asset}.js`,
    'var asset_default = base64ToUint8Array("UklGRpoAAABXRUJQ");',
    '//#endregion',
    'export { asset_default as default };',
    '',
  ].join('\n');

let roots = [];
afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

/**
 * Runs the check on a build tree it passes (a client script, the server marker in the server
 * output) plus `files`, by path under the tree's root: `dist/...` or `.output/server/...`.
 */
function check(files) {
  const root = mkdtempSync(join(tmpdir(), 'ts-client-bundle-'));
  roots.push(root);
  const tree = {
    'dist/client/assets/index-a1b2c3.js': 'export const page = 1;\n',
    'dist/server/index.mjs': "export const marker = 'TURBOSLIDE_SERVER_ONLY_MARKER';\n",
    ...files,
  };
  for (const [path, text] of Object.entries(tree)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const run = spawnSync(process.execPath, [SCRIPT, join(root, 'dist')], { encoding: 'utf8' });
  return { status: run.status, out: `${run.stdout}${run.stderr}` };
}

// one Node process a test: well under a second on an idle machine, so the bound leaves room for a
// loaded one
describe('the Solid chunk check of the server output', { timeout: 30_000 }, () => {
  it('passes a picture named for a solid line, as a file and as the script Nitro wraps it in', () => {
    const run = check({
      'dist/server/assets/pulsing-border--solid-line-a1b2c3.webp': 'RIFF',
      '.output/server/_virtual/pulsing-border--solid-line.webp.mjs': wrapper(
        'pulsing-border--solid-line.webp',
      ),
    });
    expect(run.out).toContain('check-client-bundle: ok');
    expect(run.status).toBe(0);
  });

  it('fails a script named for Solid, and a wrapped asset whose text carries Solid', () => {
    const run = check({
      '.output/server/_chunks/solid-a1b2c3.mjs': 'export const web = 1;\n',
      '.output/server/_virtual/strings.json.mjs': 'export default ["solid-js"];\n',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain(
      'Solid or devtools chunk in server output (file name): ../.output/server/_chunks/solid-a1b2c3.mjs',
    );
    expect(run.out).toContain(
      'Solid or devtools code in server output (/solid-js/): ../.output/server/_virtual/strings.json.mjs',
    );
  });
});
