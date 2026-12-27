import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccessRecord } from '@turboslide/schema/access';
import { memoryBlobClient } from '@turboslide/store/blob-fake';
import { pushDeckDir } from '@turboslide/store/blob-store';
import { registerHostingProviders } from '@turboslide/store/hosted';
import { directorySeed } from '@turboslide/store/seed';

// The CDN's copies over the studio's real access store and deck collection on the in-memory Blob
// fake (docs/SPEED.md step 1): what enters a copy, and which writes delete it. The CDN's delete
// call and the page Next renders are the two stand-ins.

const events: string[] = [];
const late: Promise<unknown>[] = [];
let purgeFails = false;

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<object>()),
  dangerouslyDeleteByTag: (tag: string) => {
    events.push(`purge ${tag}`);
    return purgeFails ? Promise.reject(new Error('refused')) : Promise.resolve();
  },
  waitUntil: (work: Promise<unknown>) => {
    late.push(work);
  },
}));

const REPO = join(import.meta.dirname, '../../../..');
const DECK = 'open-deck';
const TAG = `turboslide-deck-${DECK}`;
const CONTEXT = Symbol.for('@vercel/request-context');
const overlay = mkdtempSync(join(tmpdir(), 'ts-page-copy-'));
const fake = memoryBlobClient('https://fake.public.blob.vercel-storage.com');

/** The Blob client with every change of the deck in the event log, beside the purges. */
const logged = new Proxy(fake, {
  get(target, key, receiver) {
    const value: unknown = Reflect.get(target, key, receiver);
    if ((key !== 'put' && key !== 'del') || typeof value !== 'function') return value;
    return async (...args: unknown[]) => {
      const result: unknown = await Reflect.apply(value, target, args);
      const file = [args[0]].flat().map(String).join(' ');
      if (/deck\.json|access\.json/.test(file)) events.push(`${key} ${file.split('/').pop()}`);
      return result;
    };
  },
});

type Seen = { url: string; headers: Headers };
const pages: Seen[] = [];
/** What happens on the server while the page is being drawn. */
let whileDrawing: () => Promise<void> = () => Promise.resolve();
const VIEWER = `data-shell="deck:${DECK}"`;
let drawn = VIEWER;

function stubPage(): void {
  vi.stubGlobal('fetch', async (url: URL, init: { headers: Headers }) => {
    pages.push({ url: String(url), headers: init.headers });
    await whileDrawing();
    const nonce = init.headers.get('x-nonce') ?? '';
    return new Response(
      `<html><div ${drawn}></div><script nonce="${nonce}">flight()</script><script>smuggled()</script>` +
        `<script src="/_next/a.js" nonce="${nonce}"></script></html>`,
      { headers: { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'inner=1' } },
    );
  });
}

function vercelContext(purge: boolean): void {
  Reflect.set(globalThis, CONTEXT, { get: () => (purge ? { purge: {} } : {}) });
}

async function modules() {
  const [access, root, copy] = await Promise.all([
    import('./access'),
    import('./root'),
    import('./page-copy'),
  ]);
  return { access, root, copy };
}

async function record(generalAccess?: AccessRecord['generalAccess']): Promise<void> {
  const { access } = await modules();
  const store = await access.accessStore();
  store.drop(DECK);
  const held = await store.read(DECK);
  const now = '2026-12-24T10:00:00.000Z';
  const base = held?.record ?? { ...access.seedDeckRecord('gt-brand', now), deckId: DECK };
  await store.write(DECK, { ...base, ...(generalAccess === undefined ? {} : { generalAccess }) });
}

const open = async (search = '', init: RequestInit = {}): Promise<Response> => {
  const { copy } = await modules();
  return copy.deckDocument(
    new Request(`https://turboslide.test/api/page/deck/${DECK}${search}`, init),
    DECK,
  );
};

const isCopy = (answer: Response): boolean =>
  answer.headers.has('vercel-cdn-cache-control') || answer.headers.has('vercel-cache-tag');

let openAccess: AccessRecord['generalAccess'];
let restricted: AccessRecord['generalAccess'];

beforeAll(async () => {
  for (const [name, value] of Object.entries({
    VERCEL: '1',
    TURBOSLIDE_STORE: 'blob',
    BLOB_READ_WRITE_TOKEN: 'fake',
    TURBOSLIDE_AUTHORIZE: 'enforce',
    TURBOSLIDE_OVERLAY_DIR: overlay,
    TURBOSLIDE_SESSION_SECRET: 'x'.repeat(40),
    TURBOSLIDE_DOWNLOAD_SECRET: 'y'.repeat(40),
    TURBOSLIDE_TOKEN: 'z'.repeat(40),
    TURBOSLIDE_REALTIME: 'memory',
  }))
    vi.stubEnv(name, value);
  vercelContext(true);
  for (const id of ['gt-brand', DECK])
    await pushDeckDir(fake, id, join(REPO, 'decks/gt-brand'), { overwrite: false });
  registerHostingProviders({
    source: 'page-copy.test',
    seed: directorySeed(join(REPO, 'decks'), { only: ['templates', 'gt-brand'] }),
    blob: () => Promise.resolve(logged),
  });
  const { access } = await modules();
  openAccess = access.seedDeckRecord('gt-brand', '2026-12-24T10:00:00.000Z').generalAccess;
  restricted = { ...openAccess, mode: 'restricted' };
}, 60_000);

beforeEach(async () => {
  vercelContext(true);
  purgeFails = false;
  whileDrawing = () => Promise.resolve();
  drawn = VIEWER;
  stubPage();
  await record(openAccess);
  pages.length = 0;
  events.length = 0;
});

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await Promise.all(late);
  Reflect.deleteProperty(globalThis, CONTEXT);
  vi.unstubAllEnvs();
  rmSync(overlay, { recursive: true, force: true });
}, 30_000);

describe('the copy of a deck page', () => {
  it('is tagged with the deck, carries no cookie and names no nonce', async () => {
    const answer = await open('?theme=dark', { headers: { cookie: '__Host-ts_id=someone' } });
    expect(answer.status).toBe(200);
    expect(answer.headers.get('vercel-cache-tag')).toBe(`${TAG},turboslide-decks`);
    expect(answer.headers.get('vercel-cdn-cache-control')).toBe('max-age=86400');
    expect(answer.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(answer.headers.get('set-cookie')).toBeNull();
    expect(answer.headers.get('x-frame-options')).toBe('DENY');
    expect(answer.headers.get('content-security-policy')).not.toContain('nonce');
    // the page was read as a stranger, at the deck's own address
    expect(pages).toHaveLength(1);
    expect(pages[0]?.url).toBe(`https://turboslide.test/deck/${DECK}?theme=dark`);
    expect(pages[0]?.headers.get('x-turboslide-url')).toBe(`/deck/${DECK}?theme=dark`);
    expect(pages[0]?.headers.get('cookie')).toBeNull();
  });

  it('admits the scripts Next wrote and refuses one the deck smuggled in', async () => {
    const { hashSource } = await import('./csp-hashes');
    const policy = (await open()).headers.get('content-security-policy') ?? '';
    expect(policy).toContain(hashSource('flight()'));
    expect(policy).not.toContain(hashSource('smuggled()'));
  });

  it('is never made of a restricted deck', async () => {
    await record(restricted);
    pages.length = 0;
    const answer = await open();
    expect(answer.status).toBe(404);
    expect(isCopy(answer)).toBe(false);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    // the one read of the page is the 404's body, for this caller
    expect(pages).toHaveLength(1);
  });

  it('is never made from this instance’s memory of a record another one restricted', async () => {
    expect(isCopy(await open())).toBe(true);
    const { blobAccessStore } = await import('@turboslide/store/access-store');
    const elsewhere = blobAccessStore(fake);
    const held = await elsewhere.read(DECK);
    await elsewhere.write(DECK, { ...held!.record, generalAccess: restricted });
    expect(isCopy(await open())).toBe(false);
  });

  it('is dropped when the deck is restricted or trashed while the page is drawn', async () => {
    whileDrawing = async () => {
      whileDrawing = () => Promise.resolve();
      await record(restricted);
    };
    expect(isCopy(await open())).toBe(false);

    await record(openAccess);
    const { root } = await modules();
    whileDrawing = async () => {
      whileDrawing = () => Promise.resolve();
      await (await root.ensureDecks()).trash(DECK);
    };
    expect(isCopy(await open())).toBe(false);
    // and none is made while the deck stays in the trash
    expect(isCopy(await open())).toBe(false);
    await (await root.ensureDecks()).restore(DECK);
    expect(isCopy(await open())).toBe(true);
  });

  it('knows the viewer by the root its shell draws', async () => {
    const { ViewerShell } = await import('@turboslide/chrome/ViewerShell');
    const { viewerMark } = await import('./page-copy');
    const shell = createElement(ViewerShell, {
      id: `deck:${DECK}`,
      title: 'Open',
      sections: [],
      modes: ['slide'],
      thumb: 'row',
      hash: false,
      keys: 'paged',
      children: null,
    });
    expect(viewerMark(DECK)).toBe(VIEWER);
    expect(renderToStaticMarkup(shell)).toContain(VIEWER);
  });

  it('is not made when the page is not the viewer, or when this request could not delete it', async () => {
    drawn = `class="ts-access-page" data-deck="${DECK}"`;
    expect(isCopy(await open())).toBe(false);
    drawn = VIEWER;
    vercelContext(false);
    expect(isCopy(await open())).toBe(false);
  });

  it('answers a HEAD with the same headers and no body', async () => {
    const answer = await open('', { method: 'HEAD' });
    expect(isCopy(answer)).toBe(true);
    expect(await answer.text()).toBe('');
  });
});

describe('the writes that delete it', () => {
  it('a share write deletes the copies before and after the record is stored', async () => {
    await record(restricted);
    expect(events).toEqual([`purge ${TAG}`, 'put access.json', `purge ${TAG}`]);
  });

  it('a share write is refused when the copies cannot be deleted', async () => {
    const { access } = await modules();
    const stored = async () => {
      const store = await access.accessStore();
      store.drop(DECK);
      return (await store.read(DECK))?.record.generalAccess;
    };
    purgeFails = true;
    await expect(record(restricted)).rejects.toThrow('refused');
    expect(events.filter((event) => event.startsWith('put'))).toEqual([]);
    expect(await stored()).toEqual(openAccess);
    purgeFails = false;
    vercelContext(false);
    await expect(record(restricted)).rejects.toThrow('no way to delete');
    expect(await stored()).toEqual(openAccess);
  });

  it('a move to the trash and a commit delete the copies, and a deletion does first', async () => {
    const { root } = await modules();
    const decks = await root.ensureDecks();
    await decks.trash(DECK);
    const at = events.indexOf('put deck.json');
    expect(events.slice(0, at)).toContain(`purge ${TAG}`);
    expect(events.slice(at)).toContain(`purge ${TAG}`);
    await decks.restore(DECK);

    const store = await decks.open(DECK);
    events.length = 0;
    const outcome = await store.write({
      baseRevision: await store.revision(),
      author: { kind: 'agent', name: 'agent', runId: 'a' },
      mutations: [
        { op: 'block.set', slideId: 'avoid', blockId: 'h', path: '/text', value: 'New heading' },
      ],
    });
    expect(outcome.ok).toBe(true);
    await vi.waitFor(() => expect(events).toContain(`purge ${TAG}`));
    expect(events.indexOf('put deck.json')).toBeLessThan(events.indexOf(`purge ${TAG}`));

    await decks.trash(DECK);
    purgeFails = true;
    await expect(decks.remove(DECK)).rejects.toThrow('refused');
    expect(await decks.has(DECK)).toBe(true);
    purgeFails = false;
    events.length = 0;
    await decks.remove(DECK);
    expect(events[0]).toBe(`purge ${TAG}`);
    expect(await decks.has(DECK)).toBe(false);
  });
});
