import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { fontFilePath, fontsStylesheetPath } from '@turboslide/fonts/names';
import type { SeedSource } from '@turboslide/store/seed';
import { selectStore } from '@turboslide/store/select';

import { serveFonts } from './fonts';

// The fonts route reads a face from the bundle's packages group, one file per request
// (root.ts `bundledPackageFile`). Until 2026-12-09 it read the folder TURBOSLIDE_PACKAGES_DIR
// names, which only the render paths write (`ensureDeckAssets`, hardening PS#7): a fresh
// node-server build answered 404 for geist.woff2 and fraunces.woff2 until one render had run,
// then 200, and the deploy guard's first walks read "a Geist face loaded false" on every pass of
// 2026-12-08 and 9. The runtime here is the one root.ts keeps on globalThis, with a package seed
// that counts its calls.

type RuntimeHolder = { __turboslideRuntime?: unknown };
const shared = globalThis as typeof globalThis & RuntimeHolder;

const GEIST = 'fonts/assets/geist/geist.woff2';
/** Bytes no catalog file starts with, so the answer shows which source it came from. */
const SEEDED = new TextEncoder().encode('wOF2 from the bundle');

/** The route's splat for a path the client requests (`/fonts/<rest>`). */
const splat = (path: string): string => path.replace(/^\/fonts\//, '');

let calls: { keys: number; reads: string[] };
let packagesDir: string | undefined;

/** A package seed holding the given files; `keys` counts a listing, which a materialization does first. */
function packageSeed(files: Record<string, Uint8Array>): SeedSource {
  return {
    name: 'packages under test',
    keys: () => {
      calls.keys += 1;
      return Promise.resolve(Object.keys(files));
    },
    read: (key) => {
      calls.reads.push(key);
      const bytes = files[key];
      return bytes === undefined
        ? Promise.reject(new RangeError(`No seed entry ${key}`))
        : Promise.resolve(bytes);
    },
  };
}

/** The runtime root.ts reads: only `packages` matters to the route. */
function useRuntime(kind: 'tmp' | 'file', packages: SeedSource | null): void {
  shared.__turboslideRuntime = {
    selection: selectStore(kind === 'tmp' ? { TURBOSLIDE_STORE: 'tmp' } : {}),
    decks: null,
    blob: null,
    packages,
  };
}

beforeEach(() => {
  calls = { keys: 0, reads: [] };
  packagesDir = process.env.TURBOSLIDE_PACKAGES_DIR;
  delete process.env.TURBOSLIDE_PACKAGES_DIR;
});

afterEach(() => {
  delete shared.__turboslideRuntime;
  if (packagesDir === undefined) delete process.env.TURBOSLIDE_PACKAGES_DIR;
  else process.env.TURBOSLIDE_PACKAGES_DIR = packagesDir;
});

describe('the fonts route on a hosted instance that has not rendered', () => {
  it('answers a face from the bundle without writing the packages folder', async () => {
    useRuntime('tmp', packageSeed({ [GEIST]: SEEDED }));
    const response = await serveFonts(splat(fontFilePath('geist', 'geist.woff2')));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('font/woff2');
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(response.headers.get('content-length')).toBe(String(SEEDED.byteLength));
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(SEEDED);
    expect(calls).toEqual({ keys: 0, reads: [GEIST] });
    expect(process.env.TURBOSLIDE_PACKAGES_DIR).toBeUndefined();
  });

  it('answers 404 for a catalog file the bundle does not carry', async () => {
    useRuntime('tmp', packageSeed({}));
    const response = await serveFonts(splat(fontFilePath('fraunces', 'fraunces.woff2')));
    expect(response.status).toBe(404);
    expect(calls.reads).toEqual(['fonts/assets/fraunces/fraunces.woff2']);
  });

  it('reads nothing for a file the catalog does not name', async () => {
    useRuntime('tmp', packageSeed({ [GEIST]: SEEDED }));
    const response = await serveFonts(splat(fontFilePath('geist', 'other.woff2')));
    expect(response.status).toBe(404);
    expect(calls).toEqual({ keys: 0, reads: [] });
  });

  it('answers the stylesheet without reading a file', async () => {
    useRuntime('tmp', packageSeed({}));
    const response = await serveFonts(splat(fontsStylesheetPath(['geist'], 'current')));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`url('${fontFilePath('geist', 'geist.woff2')}')`);
    expect(calls).toEqual({ keys: 0, reads: [] });
  });
});

describe('the fonts route in a checkout', () => {
  it('answers the workspace file when the process has no package group', async () => {
    useRuntime('file', null);
    const response = await serveFonts(splat(fontFilePath('geist', 'geist.woff2')));
    expect(response.status).toBe(200);
    const workspace = readFileSync(
      new URL('../../../../packages/fonts/assets/geist/geist.woff2', import.meta.url),
    );
    expect(Buffer.from(await response.arrayBuffer()).equals(workspace)).toBe(true);
  });
});
