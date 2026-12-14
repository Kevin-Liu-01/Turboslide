#!/usr/bin/env node
// The site pages' one script (docs/REBUILD.md 4.3 item 18; docs/SITE.md D13): /home, /features,
// /faq and /about are static Pages Router documents that ship no React (`unstable_runtimeJS:
// false`), so their behaviours come from src/components/site/site-entry.ts, bundled here on its own
// into public/_site/ under a content hashed name, beside manifest.json, which pages/_document.tsx
// reads at build to write the script's address. The package's `build` runs this before `next
// build`; `next dev` hydrates the pages with React, whose components attach themselves
// (components/site/SitePage.tsx), so a dev server needs no bundle.
//
//   node scripts/build-site-script.mjs            write public/_site/
//   node scripts/build-site-script.mjs --metafile print the modules the bundle holds, by size
//
// The bundle is plain script: components/site/graph.test.ts keeps every stylesheet and React out
// of the entry's import graph. The one asset import in that graph is the field's deck slide as
// text (`lighthouse.json?raw`), which the `raw` plugin answers as esbuild's text loader would.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const APP = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = join(APP, 'src/components/site/site-entry.ts');
const OUT = join(APP, 'public/_site');
/** The served folder, under the immutable cache rule of next.config.ts. */
const SERVED = '/_site';

/** `?raw` imports as their file's text (Vite's spelling, kept by the sources Vite still builds). */
const raw = {
  name: 'raw',
  setup(bundler) {
    bundler.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.slice(0, -'?raw'.length)),
      namespace: 'raw',
    }));
    bundler.onLoad({ filter: /.*/, namespace: 'raw' }, async (args) => ({
      contents: await readFile(args.path, 'utf8'),
      loader: 'text',
    }));
  },
};

const result = await build({
  entryPoints: [ENTRY],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  metafile: true,
  conditions: ['browser', 'import'],
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [raw],
  logLevel: 'warning',
});

const [file] = result.outputFiles;
if (file === undefined) throw new Error('esbuild wrote no output');

if (process.argv.includes('--metafile')) {
  const inputs = Object.values(result.metafile.outputs)[0]?.inputs ?? {};
  for (const [name, input] of Object.entries(inputs).sort(
    (a, b) => b[1].bytesInOutput - a[1].bytesInOutput,
  ))
    console.log(`${String(input.bytesInOutput).padStart(8)}  ${name}`);
  console.log(`${String(file.contents.byteLength).padStart(8)}  total`);
  process.exit(0);
}

const hash = createHash('sha256').update(file.contents).digest('hex').slice(0, 12);
const name = `site-entry.${hash}.js`;
await rm(OUT, { recursive: true, force: true });
await mkdir(dirname(join(OUT, name)), { recursive: true });
await writeFile(join(OUT, name), file.contents);
await writeFile(join(OUT, 'manifest.json'), `${JSON.stringify({ script: `${SERVED}/${name}` })}\n`);
console.log(`site script: ${SERVED}/${name} (${file.contents.byteLength} B)`);
