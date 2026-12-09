// Make a copy at a version (Version history > a version's More > Make a copy; gslides-parity
// SPEC-3 5.7): deck.copy with `atRevision` makes a deck that holds the document the version log
// rebuilds at that revision, and without it the current document, as before. The command
// (`deck copy --at-revision`) and the dispatcher's deck.copy (registerDeckActions, the handler the
// MCP server runs) copy a temp deck from the repository's blank template whose title heading two
// writes changed, the shape of versions-by-author.spec.ts: the earlier version holds the heading
// without " beta", the current document holds it with.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { createDispatcher } from '@turboslide/agent/dispatch';
import type { Author } from '@turboslide/schema/mutations';
import { openFileStore } from '@turboslide/store/file-store';
import { createDeck } from '@turboslide/store/templates';

import { runCli } from '../cli.ts';
import { lintLists } from '../deps/theme.ts';
import { registerDeckActions } from './deck.ts';

const REPO_DECKS = join(import.meta.dirname, '..', '..', '..', '..', 'decks');
const author: Author = { kind: 'human', name: 'tester' };
const EARLIER = 'General Translation';
const CURRENT = 'General Translation beta';

let root: string;
let decksDir: string;
let deckId: string;
/** the revision whose heading reads EARLIER, and the current one, whose heading reads CURRENT */
let earlier: number;
let current: number;

type Run = { code: number; stderr: string; json: unknown };

async function run(argv: string[]): Promise<Run> {
  let stdout = '';
  let stderr = '';
  const code = await runCli([...argv, '--json'], {
    cwd: root,
    env: { USER: 'tester', TURBOSLIDE_DECKS_DIR: decksDir },
    streams: { stdout: (t) => (stdout += t), stderr: (t) => (stderr += t) },
    stdin: async () => '',
  });
  return { code, stderr, json: stdout.trim() === '' ? undefined : (JSON.parse(stdout) as unknown) };
}

/** The title slide's heading in a deck folder under decks/. */
function heading(id: string): string {
  const slide = JSON.parse(readFileSync(join(decksDir, id, 'slides', 'title.json'), 'utf8')) as {
    heading?: string;
  };
  return slide.heading ?? '';
}

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'turboslide-deck-copy-at-revision-'));
  decksDir = join(root, 'decks');
  mkdirSync(join(decksDir, 'templates'), { recursive: true });
  symlinkSync(join(REPO_DECKS, 'templates', 'blank'), join(decksDir, 'templates', 'blank'));
  const created = createDeck(decksDir, { name: 'Versions walk', from: 'blank' });
  deckId = created.deckId;
  const store = openFileStore({ dir: created.dir });
  for (const value of [EARLIER, CURRENT]) {
    const { document } = await store.read();
    const outcome = await store.write({
      baseRevision: document.deck.revision,
      author,
      mutations: [{ op: 'slide.set', slideId: 'title', path: '/heading', value }],
    });
    expect(outcome.ok).toBe(true);
  }
  current = (await store.read()).document.deck.revision;
  earlier = current - 1;
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('deck copy --at-revision (the command)', () => {
  test('copies the document at the earlier revision, and the current one without the flag', async () => {
    const atEarlier = await run([
      'deck',
      'copy',
      deckId,
      '--name',
      'At the earlier version',
      '--at-revision',
      String(earlier),
    ]);
    expect(atEarlier.code, atEarlier.stderr).toBe(0);
    expect(atEarlier.json).toMatchObject({
      deckId: 'at-the-earlier-version',
      sourceDeckId: deckId,
      title: 'At the earlier version',
      revision: 0,
    });
    expect(heading('at-the-earlier-version')).toBe(EARLIER);

    const now = await run(['deck', 'copy', deckId, '--name', 'As it is now']);
    expect(now.code, now.stderr).toBe(0);
    expect(now.json).toMatchObject({ deckId: 'as-it-is-now', revision: 0 });
    expect(heading('as-it-is-now')).toBe(CURRENT);

    // the source is untouched by either copy
    expect(heading(deckId)).toBe(CURRENT);
  });

  test('refuses a revision the log does not reach and a flag that is not a revision', async () => {
    const beyond = await run([
      'deck',
      'copy',
      deckId,
      '--name',
      'Beyond the log',
      '--at-revision',
      String(current + 5),
    ]);
    expect(beyond.code).toBe(2);
    expect(beyond.stderr).toContain(`Revision ${current + 5} is not in the version log`);
    const word = await run(['deck', 'copy', deckId, '--name', 'Word', '--at-revision', 'one']);
    expect(word.code).toBe(2);
    expect(word.stderr).toContain('--at-revision wants a non-negative integer, got one');
  });
});

describe("the dispatcher's deck.copy (registerDeckActions)", () => {
  test('copies at atRevision, at the state before the first write, and as it is without atRevision', async () => {
    const dispatcher = createDispatcher();
    const store = openFileStore({ dir: join(decksDir, deckId) });
    registerDeckActions(dispatcher, { store, lint: lintLists(), decksDir });
    const copy = (name: string, atRevision?: number) =>
      dispatcher.dispatch(
        'deck.copy',
        {
          id: deckId,
          name,
          ...(atRevision === undefined ? {} : { atRevision }),
          baseRevision: current,
        },
        { author, deckDir: join(decksDir, deckId) },
      ) as Promise<{ deckId: string; revision: number }>;

    const atEarlier = await copy('Dispatched earlier', earlier);
    expect(atEarlier).toMatchObject({ deckId: 'dispatched-earlier', revision: 0 });
    expect(heading(atEarlier.deckId)).toBe(EARLIER);

    // the blank template's heading, before either write
    const atStart = await copy('Dispatched start', earlier - 1);
    expect(heading(atStart.deckId)).not.toContain('General Translation');

    // the current revision named, or none: the current document
    expect(heading((await copy('Dispatched current', current)).deckId)).toBe(CURRENT);
    expect(heading((await copy('Dispatched now')).deckId)).toBe(CURRENT);

    // the base check is the same with or without atRevision
    await expect(
      dispatcher.dispatch(
        'deck.copy',
        { id: deckId, name: 'Stale', atRevision: earlier, baseRevision: earlier },
        { author, deckDir: join(decksDir, deckId) },
      ),
    ).rejects.toMatchObject({ name: 'ConflictError', currentRevision: current });
  });
});
