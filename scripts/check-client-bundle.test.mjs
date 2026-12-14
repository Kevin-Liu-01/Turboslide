// The Solid chunk check of scripts/check-client-bundle.mjs (tanstack report 5.5): a script in the
// server output named for Solid fails, and a picture is not a Solid chunk for its name. The
// materials ship packages/materials/previews/pulsing-border--solid-line.webp, which a build may
// copy beside its server chunks; check steps 6 and 31 failed on that name once, under Nitro.
// Since the Next rebuild the tree is `next build`'s: `.next/static` and `.next/server`.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'check-client-bundle.mjs');

let roots = [];
afterEach(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots = [];
});

/**
 * Runs the check on a build tree it passes (a client script, the server marker in the server
 * output) plus `files`, by path under the app's root: `.next/static/...` or `.next/server/...`.
 */
function check(files) {
  const root = mkdtempSync(join(tmpdir(), 'ts-client-bundle-'));
  roots.push(root);
  const tree = {
    '.next/static/chunks/page-a1b2c3.js': 'export const page = 1;\n',
    '.next/server/app/page.js': "export const marker = 'TURBOSLIDE_SERVER_ONLY_MARKER';\n",
    ...files,
  };
  for (const [path, text] of Object.entries(tree)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const run = spawnSync(process.execPath, [SCRIPT, join(root, '.next')], { encoding: 'utf8' });
  return { status: run.status, out: `${run.stdout}${run.stderr}` };
}

// one Node process a test: well under a second on an idle machine, so the bound leaves room for a
// loaded one
describe('the Solid chunk check of the server output', { timeout: 30_000 }, () => {
  it('passes a picture named for a solid line', () => {
    const run = check({
      '.next/server/media/pulsing-border--solid-line-a1b2c3.webp': 'RIFF',
    });
    expect(run.out).toContain('check-client-bundle: ok');
    expect(run.status).toBe(0);
  });

  it('fails a script named for Solid, and a chunk whose text carries Solid', () => {
    const run = check({
      '.next/server/chunks/solid-a1b2c3.js': 'export const web = 1;\n',
      '.next/server/chunks/strings-d4e5f6.js': 'export default ["solid-js"];\n',
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain(
      'Solid or devtools chunk in server output (file name): server/chunks/solid-a1b2c3.js',
    );
    expect(run.out).toContain(
      'Solid or devtools code in server output (/solid-js/): server/chunks/strings-d4e5f6.js',
    );
  });

  it('fails the server-only marker in a client chunk', () => {
    const run = check({
      '.next/static/chunks/leak-a1b2c3.js': "const m = 'TURBOSLIDE_SERVER_ONLY_MARKER';\n",
    });
    expect(run.status).toBe(1);
    expect(run.out).toContain(
      'server-only marker found in client file static/chunks/leak-a1b2c3.js',
    );
  });
});
