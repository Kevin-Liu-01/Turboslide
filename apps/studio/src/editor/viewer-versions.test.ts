import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TAB_ONLY } from '@turboslide/chrome/menus/strings';
import type { Capability } from '@turboslide/schema/access';

import { heroDocument } from '../try/hero-deck';
import { createTabBackend } from '../try/tab-backend';
import type { TabPerson } from '../try/tab-backend';
import { createEditorController } from './controller';
import type { EditorController } from './controller';

// A page whose reader may not read the version history holds no version rows, so every
// checkpoint frame looked like a gap and asked the server for the log, which refused it after
// each edit of anyone in the deck. The page asks only when its capabilities name `history`.

const DECK = 'viewer-versions';

const person = (name: string, last: string): TabPerson => ({
  author: {
    kind: 'human',
    name,
    principalId: `anon_0f1e2d3c-4b5a-4978-8a9b-0c1d2e3f4a5${last}`,
  },
  role: 'editor',
  trust: 'label',
  hue: 1,
});

const reader = person('Tin 6', 'b');
const writer = person('Cobalt 118', 'a');

describe('the version log of a page behind a checkpoint', () => {
  const running: EditorController[] = [];
  let stopRoom: () => void = () => undefined;

  beforeEach(() => {
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });
  });

  afterEach(() => {
    for (const controller of running.splice(0)) controller.stop();
    stopRoom();
    vi.unstubAllGlobals();
  });

  /** How often a page with no version rows reads the log after someone else's edit is saved. */
  async function readsAfterAnEdit(capabilities: Capability[]): Promise<number> {
    const { backend, room, payloadFor } = createTabBackend({
      deckId: DECK,
      document: heroDocument(DECK),
      people: [writer, reader],
      tabOnly: {
        sentence: TAB_ONLY.sentence,
        dialogs: ['share'],
        action: { label: 'New Presentation', run: () => undefined },
      },
      openPage: () => undefined,
      checkpointIdleMs: 50,
    });
    stopRoom = () => room.stop();
    const listVersions = vi.fn(backend.listVersions);
    const writing = createEditorController({
      deckId: DECK,
      author: writer.author,
      payload: payloadFor(writer),
      backend,
    });
    const reading = createEditorController({
      deckId: DECK,
      author: reader.author,
      payload: { ...payloadFor(reader), capabilities, versions: [] },
      backend: { ...backend, listVersions },
    });
    running.push(writing, reading);
    writing.start();
    reading.start();
    const before = reading.getSnapshot().document.deck.revision;
    await writing.editorAdapter().invoke?.('text.insert', {
      slideId: 'agenda',
      blockId: 'h',
      path: '/text',
      at: 6,
      text: ' today',
      baseRevision: writing.getSnapshot().document.deck.revision,
    });
    await vi.waitFor(
      () => expect(reading.getSnapshot().document.deck.revision).toBeGreaterThan(before),
      { timeout: 5000, interval: 20 },
    );
    // the read, when there is one, leaves 500 ms after the frame
    await new Promise((resolve) => setTimeout(resolve, 900));
    return listVersions.mock.calls.length;
  }

  it('is not read by a viewer or a commenter', async () => {
    expect(await readsAfterAnEdit(['read', 'presence'])).toBe(0);
    expect(await readsAfterAnEdit(['read', 'presence', 'comment'])).toBe(0);
  });

  it('is read by an editor whose rows are behind', async () => {
    expect(await readsAfterAnEdit(['read', 'presence', 'write', 'history'])).toBeGreaterThan(0);
  });
});
