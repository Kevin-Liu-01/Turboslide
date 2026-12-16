// apps/studio/scripts/prerendered-shells.mjs lists the same pages from a plain build's
// `server/app` and `server/pages` and from an adapter build's `server/route-cache`, the layout
// Vercel's build writes (docs/rebuild/lane-1.md, "The adapter layout").
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { prerenderedShells } from '../apps/studio/scripts/prerendered-shells.mjs';

const made = [];

/** A `.next` folder holding the given files, each with a one-line body. */
function nextDir(files) {
  const dir = mkdtempSync(join(tmpdir(), 'ts-shells-'));
  made.push(dir);
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), '<!DOCTYPE html>\n');
  }
  return dir;
}

const pagesOf = ({ shells }) => shells.map(({ page, router }) => `${router} ${page}`).sort();

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('prerenderedShells', () => {
  const pages = [
    'app /',
    'app /_not-found',
    'app /deck/[deckId]',
    'app /decks',
    'app /docs',
    'app /docs/agents/cli',
    'app /index/about',
    'pages /404',
    'pages /home',
  ];

  it('reads the plain layout, route groups dropped and index as /', () => {
    const next = nextDir([
      'server/app/index.html',
      'server/app/_not-found.html',
      'server/app/(slides)/deck/[deckId].html',
      'server/app/(slides)/decks.html',
      'server/app/docs.html',
      'server/app/docs/agents/cli.html',
      'server/app/index/about.html',
      'server/app/_not-found.rsc',
      'server/pages/404.html',
      'server/pages/home.html',
    ]);
    const read = prerenderedShells(next);
    expect(read.layout).toBe('plain');
    expect(pagesOf(read)).toEqual(pages);
  });

  it("reads the adapter layout, Next's normalized paths inverted", () => {
    const next = nextDir([
      'server/route-cache/APP_PAGE/0a/$/index.html',
      'server/route-cache/APP_PAGE/1b/$/_not-found.html',
      'server/route-cache/APP_PAGE/2c/$/deck/[deckId].html',
      'server/route-cache/APP_PAGE/3d/$/decks.html',
      'server/route-cache/APP_PAGE/4e/$/docs.html',
      'server/route-cache/APP_PAGE/5f/$/docs/agents/cli.html',
      'server/route-cache/APP_PAGE/6a/$/index/index/about.html',
      'server/route-cache/APP_PAGE/6a/$/decks.rsc',
      'server/route-cache/APP_ROUTE/7b/$/llms.txt.body',
      'server/route-cache/PAGES/8c/$/404.html',
      'server/route-cache/PAGES/9d/$/home.html',
      'server/app/(slides)/decks/page.js',
    ]);
    const read = prerenderedShells(next);
    expect(read.layout).toBe('adapter');
    expect(pagesOf(read)).toEqual(pages);
  });

  it('reads an empty build as the plain layout with no shells', () => {
    expect(prerenderedShells(nextDir([]))).toEqual({ layout: 'plain', shells: [] });
  });
});
