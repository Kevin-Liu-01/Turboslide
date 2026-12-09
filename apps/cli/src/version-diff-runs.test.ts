// version.diff answers the runs whose words changed (gslides-parity SPEC-3 0.44, 5.7), the data
// of Show changes' underline and strike. Its mutations are diffDecks', which write a changed Text
// whole, so the overlay drew the block plate and never the run underline (the side session of
// 2026-12-08; versions-by-author.spec.ts line 195). The records here are the room's text ops on a
// temp deck from the repository's blank template: the title's heading, which a text op names at
// /heading and the sheet draws as heading/text, and a canvas text block. One record is what the
// Version history panel picks; a range of several is what an agent may ask for.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import type { Author, Mutation } from '@turboslide/schema/mutations';
import type { DeckStore } from '@turboslide/store/store';
import { openFileStore } from '@turboslide/store/file-store';
import { createDeck } from '@turboslide/store/templates';

import { lintLists } from './deps/theme.ts';
import { versionDiff } from './store-actions.ts';
import type { StoreActionDeps } from './store-actions.ts';

const REPO_DECKS = join(import.meta.dirname, '..', '..', '..', 'decks');
const author: Author = { kind: 'human', name: 'tester' };

let root: string;
let store: DeckStore;
let deps: StoreActionDeps;
/** the revision after each write, by name */
const revisionOf: Record<string, number> = {};

async function write(name: string, mutations: Mutation[]): Promise<void> {
  const { document } = await store.read();
  await store.write({ baseRevision: document.deck.revision, author, mutations });
  revisionOf[name] = (await store.read()).document.deck.revision;
}

function splice(slideId: string, blockId: string, path: string, at: number, insert: string) {
  return { op: 'text.splice' as const, slideId, blockId, path, at, remove: 0, insert };
}

describe('version.diff runs', () => {
  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'turboslide-version-diff-runs-'));
    const decksDir = join(root, 'decks');
    mkdirSync(join(decksDir, 'templates'), { recursive: true });
    symlinkSync(join(REPO_DECKS, 'templates', 'blank'), join(decksDir, 'templates', 'blank'));
    const created = createDeck(decksDir, { name: 'Quarterly review', from: 'blank' });
    store = openFileStore({ dir: created.dir });
    deps = { store, lint: lintLists() };
    const section = (await store.read()).document.deck.sections[0]?.id;
    if (section === undefined) throw new Error('the blank template has a section');
    await write('setup', [
      { op: 'slide.set', slideId: 'title', path: '/heading', value: 'Quarterly review' },
      {
        op: 'slide.insert',
        sectionId: section,
        after: 'title',
        slide: {
          schemaVersion: 1,
          id: 'canvas',
          kind: 'content',
          layout: { type: 'freeform' },
          slots: {
            main: [
              {
                id: 'note',
                type: 'text',
                text: 'Draft',
                pos: { x: 136, y: 128, w: 480, h: 72, z: 0 },
              },
            ],
          },
        },
      },
    ]);
    await write('heading', [splice('title', 'heading', '/heading', 16, ' beta')]);
    await write('note', [splice('canvas', 'note', '/text', 5, ' two')]);
    await write('unheading', [
      {
        op: 'text.splice',
        slideId: 'title',
        blockId: 'heading',
        path: '/heading',
        at: 16,
        remove: 5,
        insert: '',
      },
    ]);
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('one record: the title heading is heading/text, the canvas block its own run', async () => {
    const heading = await versionDiff(deps, { from: revisionOf.setup, to: revisionOf.heading });
    expect(heading.runs).toEqual([
      { slideId: 'title', blockId: 'heading', path: '/text', kind: 'insert' },
    ]);
    // the plate's block and the run's block agree
    expect(heading.byAuthor[0]?.blocks).toEqual([
      { slideId: 'title', blockId: 'heading', ops: ['text.splice'] },
    ]);
    const note = await versionDiff(deps, { from: revisionOf.heading, to: revisionOf.note });
    expect(note.runs).toEqual([
      { slideId: 'canvas', blockId: 'note', path: '/text', kind: 'insert' },
    ]);
    const unheading = await versionDiff(deps, { from: revisionOf.note, to: revisionOf.unheading });
    expect(unheading.runs).toEqual([
      { slideId: 'title', blockId: 'heading', path: '/text', kind: 'delete' },
    ]);
  });

  test('several records: the runs the range changed in all', async () => {
    const two = await versionDiff(deps, { from: revisionOf.setup, to: revisionOf.note });
    expect(two.runs).toEqual([
      { slideId: 'canvas', blockId: 'note', path: '/text', kind: 'insert' },
      { slideId: 'title', blockId: 'heading', path: '/text', kind: 'insert' },
    ]);
    // the heading's word was typed and deleted again inside the range: its plate stays, as the
    // records touched it, and its run is not marked
    const three = await versionDiff(deps, { from: revisionOf.setup, to: revisionOf.unheading });
    expect(three.runs).toEqual([
      { slideId: 'canvas', blockId: 'note', path: '/text', kind: 'insert' },
    ]);
    expect(three.byAuthor[0]?.blocks.map((row) => row.blockId)).toEqual(['heading', 'note']);
  });
});
