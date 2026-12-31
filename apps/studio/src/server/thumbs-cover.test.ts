// The cover's two pictures (/decks draws the first slide at 320 px, then at 1280 px over it): one
// render keeps both, so a list opened after an edit has the sharp one at once.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { decodeImage, encodePngRgba } from '@turboslide/effects/io';
import type { Slide } from '@turboslide/schema/deck';
import { CONTENT_RULE } from '@turboslide/schema/fixtures';
import type { BlobClient } from '@turboslide/store/blob-store';
import { thumbPathname } from '@turboslide/store/blob-store';
import { memoryBlobClient } from '@turboslide/store/blob-fake';

const state = vi.hoisted(() => ({
  dir: '',
  shot: new Uint8Array(),
  renders: 0,
  shots: 0,
  hold: Promise.resolve(),
}));

const DECK = 'q8wf2kzr0uyb3nxc5vlp1a7h2m';
const slide = (id: string): Slide => ({ ...CONTENT_RULE, id });

vi.mock('./root', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  stateDir: () => state.dir,
  isUnsavedDraft: () => Promise.resolve(false),
  ensureDeckAssets: () => Promise.resolve(),
  workerClientOptions: () => ({}),
  openDeckStore: () =>
    Promise.resolve({
      read: () =>
        Promise.resolve({
          document: {
            deck: { revision: 3, sections: [{ id: 's1', slideIds: ['title', 'second'] }] },
            slides: { title: slide('title'), second: slide('second') },
          },
        }),
    }),
}));
vi.mock('@turboslide/render-worker/client', () => ({
  createWorkerClient: () => ({
    mode: 'local',
    submit: () => {
      state.renders += 1;
      return Promise.resolve({ id: 'job' });
    },
    wait: async () => {
      await state.hold;
      return { id: 'job', status: 'done', result: { records: [] } };
    },
    renderSlide: () => {
      state.shots += 1;
      return Promise.resolve({ png: state.shot, record: {} });
    },
  }),
}));

const { getThumbnail, slideStamp, warmThumbs, widthsToStore } = await import('./thumbs');

/** The widths the store holds for a slide, with each PNG's own width beside it. */
async function held(blob: BlobClient, slideId: string): Promise<[number, number][]> {
  const out: [number, number][] = [];
  for (const width of [160, 320, 640, 1280]) {
    const at = thumbPathname(DECK, slideStamp(slide(slideId)), 'light', width, slideId);
    const found = await blob.get(at);
    if (found !== null) out.push([width, (await decodeImage(found.bytes)).width]);
  }
  return out;
}

beforeEach(async () => {
  state.dir = mkdtempSync(join(tmpdir(), 'cover-thumbs-'));
  state.renders = 0;
  state.shots = 0;
  state.hold = Promise.resolve();
  state.shot = new Uint8Array(
    await encodePngRgba({
      width: 1600,
      height: 900,
      data: new Uint8Array(1600 * 900 * 4).fill(200),
    }),
  );
});
afterEach(() => rmSync(state.dir, { recursive: true, force: true }));

describe('the cover keeps its small and its sharp picture from one render', () => {
  it('pairs the two widths for the first slide alone, the sharp one first', () => {
    const order = ['title', 'second'];
    expect(widthsToStore(order, 'title', 320)).toEqual([1280, 320]);
    expect(widthsToStore(order, 'title', 1280)).toEqual([1280, 320]);
    expect(widthsToStore(order, 'title', 640)).toEqual([640]);
    expect(widthsToStore(order, 'second', 320)).toEqual([320]);
    expect(widthsToStore([], 'title', 320)).toEqual([320]);
  });

  it('stores both after a save, and renders nothing when both are there', async () => {
    const blob = memoryBlobClient();
    const input = { deckId: DECK, theme: 'light' as const };
    const first = await warmThumbs({ ...input, slideIds: ['title'] }, { blob });
    expect(first).toMatchObject({ ready: ['title'], failed: [], rendered: 1 });
    expect(state.renders).toBe(1);
    expect(await held(blob, 'title')).toEqual([
      [320, 320],
      [1280, 1280],
    ]);
    const again = await warmThumbs({ ...input, slideIds: ['title'] }, { blob });
    expect(again).toMatchObject({ ready: ['title'], rendered: 0, cached: 1 });
    expect(state.renders).toBe(1);
  });

  it('stores the small width alone for every other slide', async () => {
    const blob = memoryBlobClient();
    await warmThumbs({ deckId: DECK, theme: 'light', slideIds: ['second'] }, { blob });
    expect(await held(blob, 'second')).toEqual([[320, 320]]);
  });

  it('answers the asked width when the list renders the cover itself, with the other beside it', async () => {
    const blob = memoryBlobClient();
    const answer = await getThumbnail(
      { deckId: DECK, slideId: 'title', theme: 'light', width: 320 },
      { blob },
    );
    expect((await decodeImage(answer.png ?? new Uint8Array())).width).toBe(320);
    expect((await held(blob, 'title')).map(([width]) => width)).toEqual([320, 1280]);
  });

  it('starts one render however often the list asks while it runs', async () => {
    const blob = memoryBlobClient();
    const ask = (width: 320 | 1280) =>
      getThumbnail(
        { deckId: DECK, slideId: 'title', theme: 'light', width, r: '3' },
        { blob, renderBehind: true },
      );
    const answers = await Promise.all([ask(320), ask(1280), ask(320)]);
    expect(answers.map((answer) => answer.kind)).toEqual(['pending', 'pending', 'pending']);
    // the sharp picture is stored first and the small one after it, so each is waited for
    for (const width of [1280, 320] as const)
      await vi.waitFor(async () => expect((await ask(width)).fresh).toBe(true), 10_000);
    expect(state.shots).toBe(1);
  });

  it('starts no render of its own while the save renders the cover', async () => {
    const blob = memoryBlobClient();
    let finish: () => void = () => undefined;
    state.hold = new Promise<void>((done) => (finish = done));
    const save = warmThumbs({ deckId: DECK, theme: 'light', slideIds: ['title'] }, { blob });
    await vi.waitFor(() => expect(state.renders).toBe(1));
    const asked = await getThumbnail(
      { deckId: DECK, slideId: 'title', theme: 'light', width: 320, r: '3' },
      { blob, renderBehind: true },
    );
    expect(asked.kind).toBe('pending');
    finish();
    await save;
    // the save's one screenshot, and none for the ask
    expect(state.shots).toBe(1);
  });

  it('keeps the small picture when the sharp one cannot be stored', async () => {
    const memory = memoryBlobClient();
    const blob: BlobClient = {
      ...memory,
      put: (pathname, ...rest) =>
        pathname.includes('@1280/')
          ? Promise.reject(new Error('the store is busy'))
          : memory.put(pathname, ...rest),
    };
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const done = await warmThumbs({ deckId: DECK, theme: 'light', slideIds: ['title'] }, { blob });
    log.mockRestore();
    expect(done).toMatchObject({ ready: ['title'], failed: [] });
    expect((await held(memory, 'title')).map(([width]) => width)).toEqual([320]);
  });
});
