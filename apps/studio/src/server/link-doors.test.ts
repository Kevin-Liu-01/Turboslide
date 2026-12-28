import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { tokenHash } from '@turboslide/identity/access';
import { doChannel } from '@turboslide/realtime/do';
import { linkMark } from '@turboslide/realtime/doors';
import type { AccessRecord, GrantRole, ShareLink } from '@turboslide/schema/access';
import type { DeckDocument } from '@turboslide/schema/deck';
import { memoryBlobClient } from '@turboslide/store/blob-fake';
import { blobAccessStore, registerHostingProviders } from '@turboslide/store/hosted';
import { directorySeed } from '@turboslide/store/seed';

// How access through a share link ends (docs/SPEED.md "Decks shared by link"), over the studio's
// real access store and deck collection on the in-memory Blob fake, the real Worker client and the
// Worker's own door rules on SQLite. The network between the two is the one stand-in, and it can
// fail or let something else happen first.

const REPO = join(import.meta.dirname, '../../../..');
const WORKER = join(REPO, 'apps/realtime-worker');
const overlay = mkdtempSync(join(tmpdir(), 'ts-link-doors-'));
const events: string[] = [];
const late: Promise<unknown>[] = [];

vi.mock('@vercel/functions', async (original) => ({
  ...(await original<object>()),
  waitUntil: (work: Promise<unknown>) => {
    late.push(work);
  },
}));

/** The part of D1 the doors use, over SQLite. */
function d1(sqlite: DatabaseSync) {
  const prepared = (sql: string, values: (string | number | null)[]) => ({
    bind: (...next: (string | number | null)[]) => prepared(sql, next),
    first: () => Promise.resolve(sqlite.prepare(sql).get(...values) ?? null),
    run: () => Promise.resolve(sqlite.prepare(sql).run(...values)),
    now: () => {
      const statement = sqlite.prepare(sql);
      if (/^\s*SELECT/i.test(sql)) return { results: statement.all(...values) };
      return { results: [], meta: { changes: Number(statement.run(...values).changes) } };
    },
  });
  return {
    prepare: (sql: string) => prepared(sql, []),
    batch: (statements: ReturnType<typeof prepared>[]) => {
      sqlite.exec('BEGIN');
      const results = statements.map((statement) => statement.now());
      sqlite.exec('COMMIT');
      return Promise.resolve(results);
    },
  };
}

type WorkerDoors = {
  openDoor: (db: unknown, token: string) => Promise<string | null>;
  serveDoors: (db: unknown, deck: string, verb: string, body: unknown) => Promise<Response>;
};

const db = d1(new DatabaseSync(':memory:'));
let worker: WorkerDoors;
/** Runs before the Worker reads a call; a throw is a lost connection. */
let onCall: (verb: string) => Promise<void> = () => Promise.resolve();

const channel = doChannel({
  host: 'rooms.test',
  bearer: 'b',
  fetch: async (input: string | URL | Request, init?: RequestInit) => {
    const [, , , deck = '', verb = ''] = new URL(String(input)).pathname.split('/');
    await onCall(verb);
    const answer = await worker.serveDoors(db, deck, verb, JSON.parse(String(init?.body)));
    events.push(`${verb} ${answer.status}`);
    return answer;
  },
});

const fake = memoryBlobClient('https://fake.public.blob.vercel-storage.com');
const logged = new Proxy(fake, {
  get(target, key, receiver) {
    const value: unknown = Reflect.get(target, key, receiver);
    if ((key !== 'put' && key !== 'del') || typeof value !== 'function') return value;
    return async (...args: unknown[]) => {
      const result: unknown = await Reflect.apply(value, target, args);
      if (/deck\.json|access\.json/.test([args[0]].flat().map(String).join(' ')))
        events.push('stored');
      return result;
    };
  },
});

let count = 0;
const newToken = (): string => `tokentokentoken${String((count += 1)).padStart(7, '0')}`;

function linkOf(token: string, role: GrantRole, patch: Partial<ShareLink> = {}): ShareLink {
  return {
    id: `lnk_${token.slice(-8)}`,
    hash: tokenHash(token),
    role,
    label: 'test',
    createdBy: 'anon_owner',
    createdAt: '2026-12-25T10:00:00.000Z',
    expiresAt: null,
    revokedAt: null,
    ...patch,
  };
}

/** Everything the server left to do past its answers. */
async function settled(): Promise<void> {
  while (late.length > 0) await late.shift();
}

let deck = '';
let viewer = '';
let editor = '';

async function writeRecord(change: (record: AccessRecord) => AccessRecord): Promise<void> {
  const { accessStore, closedDeckRecord, linkIndex } = await import('./access');
  const [store, index] = [await accessStore(), await linkIndex()];
  store.drop(deck);
  const held = (await store.read(deck))?.record;
  const next = change(held ?? closedDeckRecord(deck, '2026-12-25T10:00:00.000Z'));
  for (const { hash, id } of next.links)
    if ((await index.get(hash)) === null) await index.put(hash, { deckId: deck, linkId: id });
  await store.write(deck, next);
}

const revoke = (token: string) =>
  writeRecord((record) => ({
    ...record,
    links: record.links.map((link) =>
      link.hash === tokenHash(token) ? { ...link, revokedAt: '2026-12-25T11:00:00.000Z' } : link,
    ),
  }));

const heading = async (text: string): Promise<DeckDocument> => {
  const { openDeckStore } = await import('./root');
  const store = await openDeckStore(deck);
  const { document } = await store.read();
  const slideId = document.deck.sections[0]?.slideIds[0] ?? '';
  const outcome = await store.write({
    baseRevision: document.deck.revision,
    author: { kind: 'agent', name: 'agent', runId: 'a' },
    mutations: [{ op: 'slide.set', slideId, path: '/heading', value: text }],
  });
  if (!outcome.ok) throw new Error(outcome.message);
  return outcome.document;
};

/** What a holder of the link sees before the server answers. */
type Seen = { title: string; html: string; edits: string[] };
const seen = async (token: string): Promise<Seen | null> => {
  const view = await worker.openDoor(db, token);
  return view === null ? null : (JSON.parse(view) as Seen);
};

beforeAll(async () => {
  for (const [name, value] of Object.entries({
    TURBOSLIDE_STORE: 'blob',
    BLOB_READ_WRITE_TOKEN: 'fake',
    TURBOSLIDE_AUTHORIZE: 'enforce',
    TURBOSLIDE_OVERLAY_DIR: overlay,
    TURBOSLIDE_SESSION_SECRET: 'x'.repeat(40),
    TURBOSLIDE_DOWNLOAD_SECRET: 'y'.repeat(40),
    TURBOSLIDE_TOKEN: 'z'.repeat(40),
  }))
    vi.stubEnv(name, value);
  // a path the studio's type check does not follow into the Worker's own project
  worker = (await import(join(WORKER, 'src/doors.ts'))) as WorkerDoors;
  for (const file of ['0001_control.sql', '0007_link_doors.sql'])
    for (const sql of readFileSync(join(WORKER, 'migrations', file), 'utf8')
      .replace(/^--.*$/gm, '')
      .split(';'))
      if (sql.trim() !== '') await db.prepare(sql).run();
  registerHostingProviders({
    source: 'link-doors.test',
    seed: directorySeed(join(REPO, 'decks'), { only: ['templates', 'gt-brand'] }),
    blob: () => Promise.resolve(logged),
  });
  const { ensureServerSeams } = await import('./next/seams');
  await ensureServerSeams();
  // the room's own state, with the Worker's channel where the do tier keeps it
  const { linkDoors } = await import('./room');
  expect(linkDoors()).toBeNull();
  const held = globalThis as typeof globalThis & {
    __turboslideRoom?: { doChannel: Pick<typeof channel, 'doors' | 'flag'> | null };
  };
  if (held.__turboslideRoom === undefined) throw new Error('the room has no state');
  held.__turboslideRoom.doChannel = {
    doors: channel.doors,
    flag: () => Promise.resolve(true),
  };
}, 60_000);

beforeEach(async () => {
  onCall = () => Promise.resolve();
  const { createStoredDeck } = await import('./root');
  deck = (await createStoredDeck({ name: `Plan ${(count += 1)}`, from: 'blank' })).deckId;
  [viewer, editor] = [newToken(), newToken()];
  await heading('First words');
  await writeRecord((record) => ({
    ...record,
    links: [linkOf(viewer, 'viewer'), linkOf(editor, 'editor')],
  }));
  await settled();
  events.length = 0;
}, 60_000);

afterAll(async () => {
  await settled();
  vi.unstubAllEnvs();
  rmSync(overlay, { recursive: true, force: true });
});

describe('what a link shows', () => {
  it('is the first slide and the title, the same for every role', async () => {
    const view = await seen(viewer);
    expect(view?.html).toContain('First words');
    expect(await seen(editor)).toEqual(view);
    expect(Object.keys(view ?? {}).sort()).toEqual(['edits', 'format', 'html', 'room', 'title']);
  });

  it('marks the links that let their holders edit, and tells no holder about the others', async () => {
    const marks = async () => (await seen(editor))?.edits ?? [];
    const first = await marks();
    expect(first).toContain(linkMark(tokenHash(editor)));
    expect(first).not.toContain(linkMark(tokenHash(viewer)));
    expect(first).toHaveLength(8);
    expect(first.every((mark) => /^[0-9a-f]{8}$/.test(mark))).toBe(true);
    // a drawing after an edit keeps the mark, and a link turned down to viewing loses it
    await heading('Second words');
    await settled();
    expect(await marks()).toContain(linkMark(tokenHash(editor)));
    await writeRecord((record) => ({
      ...record,
      links: [linkOf(viewer, 'viewer'), linkOf(editor, 'viewer')],
    }));
    await settled();
    expect(await marks()).toHaveLength(8);
    expect(await marks()).not.toContain(linkMark(tokenHash(editor)));
  });

  it('is nothing for an expired link, a link nobody made and a deck without links', async () => {
    const [expired, unlisted] = [newToken(), newToken()];
    await writeRecord((record) => ({
      ...record,
      links: [linkOf(expired, 'viewer', { expiresAt: '2026-01-01T00:00:00.000Z' })],
    }));
    await settled();
    expect(await seen(expired)).toBeNull();
    expect(await seen(unlisted)).toBeNull();
    expect(await seen(viewer)).toBeNull();
  });

  it('follows an edit, and an older drawing never replaces a newer one', async () => {
    const older = await heading('Second words');
    await settled();
    expect((await seen(viewer))?.html).toContain('Second words');
    await heading('Third words');
    await settled();
    const { redrawLinkView } = await import('./link-doors');
    await redrawLinkView(deck, older);
    expect((await seen(viewer))?.html).toContain('Third words');
  });

  it('is current when an edit lands while it is being made', async () => {
    await writeRecord((record) => ({ ...record, links: [] }));
    await settled();
    onCall = async (verb) => {
      if (verb !== 'keep') return;
      onCall = () => Promise.resolve();
      await heading('Edited meanwhile');
    };
    await writeRecord((record) => ({ ...record, links: [linkOf(viewer, 'viewer')] }));
    await settled();
    expect((await seen(viewer))?.html).toContain('Edited meanwhile');
  });
});

describe('how access ends', () => {
  const trash = async () => (await import('./root')).ensureDecks().then((d) => d.trash(deck));
  const remove = async () => (await import('./root')).ensureDecks().then((d) => d.remove(deck));

  it('turning a link off ends it before the record is stored, and leaves the other', async () => {
    let atStore: unknown = 'not read';
    const put = vi.spyOn(fake, 'put').mockImplementationOnce(async (...args) => {
      atStore = await seen(viewer);
      put.mockRestore();
      return fake.put(...args);
    });
    await revoke(viewer);
    expect(atStore).toBeNull();
    expect(await seen(viewer)).toBeNull();
    await settled();
    expect(await seen(viewer)).toBeNull();
    expect((await seen(editor))?.html).toContain('First words');
  });

  it('a replaced link opens and the one it replaced does not', async () => {
    const next = newToken();
    await writeRecord((record) => ({ ...record, links: [linkOf(next, 'viewer')] }));
    await settled();
    expect(await seen(viewer)).toBeNull();
    expect(await seen(editor)).toBeNull();
    expect((await seen(next))?.html).toContain('First words');
  });

  it('restricting, trashing and deleting end every link before they are stored', async () => {
    await writeRecord((record) => ({ ...record, links: [] }));
    expect(events.slice(0, 2)).toEqual(['close 200', 'stored']);
    await settled();
    expect(await seen(viewer)).toBeNull();

    await writeRecord((record) => ({ ...record, links: [linkOf(viewer, 'viewer')] }));
    await settled();
    expect(await seen(viewer)).not.toBeNull();
    events.length = 0;
    await trash();
    expect(events.indexOf('close 200')).toBeLessThan(events.indexOf('stored'));
    expect(await seen(viewer)).toBeNull();
    await settled();
    expect(await seen(viewer)).toBeNull();
    // a visit to the trashed deck makes nothing
    const { keepLinkDoor } = await import('./link-doors');
    await keepLinkDoor(deck);
    expect(await seen(viewer)).toBeNull();

    events.length = 0;
    await remove();
    expect(events[0]).toBe('close 200');
    await settled();
    await keepLinkDoor(deck).catch(() => undefined);
    expect(await seen(viewer)).toBeNull();
  });

  it('a close the Worker does not confirm refuses the write', async () => {
    onCall = (verb) =>
      verb === 'close' ? Promise.reject(new TypeError('no connection')) : Promise.resolve();
    await expect(revoke(viewer)).rejects.toThrow('no connection');
    await expect(trash()).rejects.toThrow('no connection');
    await expect(remove()).rejects.toThrow('no connection');
    expect(events).toEqual([]);
    const { readStoredAccessFresh } = await import('./access');
    const { hasStoredDeck, viewStoredDeck } = await import('./root');
    expect((await readStoredAccessFresh(deck))?.record.links[0]?.revokedAt).toBeNull();
    expect(await hasStoredDeck(deck)).toBe(true);
    expect((await viewStoredDeck(deck))?.deck.trashedAt).toBeUndefined();
  });

  it('a view that was being made when the link was turned off is refused', async () => {
    await writeRecord((record) => ({ ...record, links: [] }));
    await settled();
    onCall = async (verb) => {
      if (verb !== 'keep') return;
      onCall = () => Promise.resolve();
      await writeRecord((record) => ({ ...record, links: [] }));
    };
    await writeRecord((record) => ({ ...record, links: [linkOf(viewer, 'viewer')] }));
    await settled();
    expect(events).toContain('keep 409');
    expect(await seen(viewer)).toBeNull();
  });

  it('a write that fails after the close leaves the doors shut', async () => {
    const put = vi.spyOn(fake, 'put').mockRejectedValue(new Error('the store refused'));
    await expect(revoke(viewer)).rejects.toThrow();
    put.mockRestore();
    await settled();
    const { keepLinkDoor } = await import('./link-doors');
    await keepLinkDoor(deck);
    expect(await seen(viewer)).toBeNull();
    expect(await seen(editor)).toBeNull();
  });
});

describe('what the opening page gets for a token', () => {
  const ORIGIN = 'https://turboslide.test';
  type Opened = { status: number; body: Record<string, unknown>; cookies: string[]; text: string };

  async function openAs(
    token: unknown,
    init: { cookie?: string; present?: boolean; headers?: Record<string, string> } = {},
  ): Promise<Opened> {
    const { POST } = await import('../app/s/open/route');
    const answer = await POST(
      new Request(`${ORIGIN}/s/open`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'sec-fetch-site': 'same-origin',
          ...(init.cookie === undefined ? {} : { cookie: init.cookie }),
          ...init.headers,
        },
        body: JSON.stringify({ token, present: init.present ?? false }),
      }),
      { params: Promise.resolve({}) },
    );
    expect(answer.headers.get('cache-control')).toBe('no-store');
    const text = await answer.text();
    return {
      status: answer.status,
      text,
      body: JSON.parse(text) as Record<string, unknown>,
      cookies: answer.headers.getSetCookie(),
    };
  }

  const cookieOf = (opened: Opened): string =>
    opened.cookies.map((cookie) => cookie.split(';')[0]).join('; ');

  /** What the visitor holding these cookies may do on the deck, asked as their next request. */
  async function roleOf(cookie: string): Promise<string | null> {
    const [{ route }, { authorize, requestContext }] = await Promise.all([
      import('./next/route'),
      import('./authorize'),
    ]);
    const asked = route(async () => {
      const decision = await authorize(await requestContext(), deck, 'read', { probe: true });
      return Response.json(decision.ok ? decision.role : null);
    });
    const answer = await asked(new Request(`${ORIGIN}/edit/${deck}`, { headers: { cookie } }), {
      params: Promise.resolve({}),
    });
    return (await answer.json()) as string | null;
  }

  it('is a grant of the link’s own role for this visitor alone, and no token', async () => {
    const [one, two] = [await openAs(viewer), await openAs(editor)];
    for (const [opened, token] of [
      [one, viewer],
      [two, editor],
    ] as const) {
      expect(opened.status).toBe(200);
      expect(opened.body).toMatchObject({
        deckId: deck,
        location: `/edit/${deck}`,
        deck: { deckId: deck, via: 'link', role: token === viewer ? 'viewer' : 'editor' },
      });
      expect(opened.text + opened.cookies.join()).not.toContain(token);
    }
    expect(cookieOf(one)).not.toBe(cookieOf(two));
    expect(await roleOf(cookieOf(one))).toBe('viewer');
    expect(await roleOf(cookieOf(two))).toBe('editor');
    expect(await roleOf('')).toBeNull();
  });

  it('is nothing while the deck is in the trash, and the same link again once it is restored', async () => {
    const decks = await (await import('./root')).ensureDecks();
    const { readAccess } = await import('./access');
    const inside = cookieOf(await openAs(editor));
    expect(await roleOf(inside)).toBe('editor');
    const before = await readAccess(deck);

    await decks.trash(deck);
    // whoever opened it earlier is out at once, and nobody comes in
    expect(await roleOf(inside)).toBeNull();
    const refused = await openAs(viewer);
    expect([refused.status, refused.body.deckId]).toEqual([404, undefined]);
    const { authorize } = await import('./authorize');
    const owner = {
      principal: { id: 'anon_owner', kind: 'anonymous' as const, admin: false },
      linkGrants: [],
    };
    await writeRecord((record) => ({ ...record, owner: 'anon_owner' }));
    expect(await authorize(owner, deck, 'restore')).toMatchObject({ ok: true, role: 'owner' });
    await writeRecord((record) => ({ ...record, owner: before?.owner ?? null }));

    await decks.restore(deck);
    await settled();
    expect((await readAccess(deck))?.links).toEqual(before?.links);
    expect(await roleOf(inside)).toBe('editor');
    expect((await openAs(viewer)).status).toBe(200);
    // the early slide is back before the next visitor
    expect((await seen(viewer))?.html).toContain('First words');
  });

  it('counts a trash and a restore on another instance at once', async () => {
    const decks = await (await import('./root')).ensureDecks();
    const { inTrash } = await import('./trash-state');
    const kept = (globalThis as unknown as { __turboslideTrash: Map<string, object> })
      .__turboslideTrash;
    // this instance read the deck's state just before the change, and heard nothing of it
    const elsewhere = async (change: () => Promise<unknown>) => {
      await settled();
      await inTrash(deck);
      const held = kept.get(deck);
      await change();
      await settled();
      if (held !== undefined) kept.set(deck, { ...held, at: Date.now() });
    };
    await elsewhere(() => decks.trash(deck));
    expect((await openAs(viewer)).status).toBe(404);
    await elsewhere(() => decks.restore(deck));
    expect((await openAs(viewer)).status).toBe(200);
  });

  it('is the show for a viewer’s Present link and the editor for any other', async () => {
    expect((await openAs(viewer, { present: true })).body).toEqual({
      deckId: deck,
      location: `/deck/${deck}?present=1`,
    });
    expect((await openAs(editor, { present: true })).body.location).toBe(`/edit/${deck}`);
  });

  it('is refused for a dead link, a broken one and another site’s page', async () => {
    await revoke(viewer);
    for (const token of [viewer, newToken(), 'short', 7, null]) {
      const opened = await openAs(token);
      expect(opened.status).toBe(404);
      expect(opened.body.refused).toContain('not available');
      // the index still names the deck of a link that was turned off, and its read has begun
      expect(Object.keys(opened.body)).toEqual(['refused']);
    }
    expect((await openAs(editor, { headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(
      403,
    );
    expect((await openAs(editor, { headers: { 'content-type': 'text/plain' } })).status).toBe(404);
  });

  it('is the deck the editor’s page would have read', async () => {
    const opened = await openAs(viewer);
    const { route } = await import('./next/route');
    const { readEditorDeckJson } = await import('./write');
    const read = route(async () => new Response(await readEditorDeckJson({ deckId: deck })));
    const answer = await read(
      new Request(`${ORIGIN}/api/s/write.readEditorDeck`, {
        headers: { cookie: cookieOf(opened) },
      }),
      { params: Promise.resolve({}) },
    );
    // what each read makes anew: the room's pass, its times and the reader's replay floor
    const lasting = (payload: unknown) => ({ ...(payload as object), room: null });
    expect(lasting(await answer.json())).toEqual(lasting(opened.body.deck));
  });

  it.each([
    ['is turned off', () => revoke(viewer)],
    [
      'is turned off on another instance',
      async () => {
        const store = blobAccessStore(fake);
        const held = await store.read(deck);
        if (held === null) throw new Error('the deck has no record');
        await store.write(deck, { ...held.record, links: [] }, { ifMatch: held.etag });
      },
    ],
    [
      'is replaced',
      () => writeRecord((record) => ({ ...record, links: [linkOf(newToken(), 'viewer')] })),
    ],
    [
      'ends because the deck is restricted',
      () =>
        writeRecord((record) => ({
          ...record,
          links: [],
          generalAccess: { mode: 'restricted', role: 'viewer' },
        })),
    ],
    [
      'ends because the deck is trashed',
      () => import('./root').then(async (root) => (await root.ensureDecks()).trash(deck)),
    ],
    [
      'ends because the deck is deleted',
      () => import('./root').then(async (root) => (await root.ensureDecks()).remove(deck)),
    ],
  ])('is no deck when the link %s while it is being opened', async (_, end) => {
    // the ending lands once the link was found and the deck is being read, before the grant is stored
    let ended = false;
    const put = fake.put.bind(fake);
    const spy = vi.spyOn(fake, 'put').mockImplementation(async (pathname, ...rest) => {
      if (pathname.startsWith('users/') && !ended) {
        ended = true;
        await end();
      }
      return put(pathname, ...rest);
    });
    const opened = await openAs(viewer);
    spy.mockRestore();
    expect(ended).toBe(true);
    expect(opened.status).toBe(200);
    expect(opened.body.deck).toBeNull();
    expect(opened.text).not.toContain('First words');
  });

  it('is the address alone when the deck could not be read with it', async () => {
    const write = await import('./write');
    const spy = vi.spyOn(write, 'readEditorDeckJson').mockRejectedValue(new Error('no answer'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await openAs(viewer)).body).toEqual({ deckId: deck, location: `/edit/${deck}` });
    spy.mockRestore();
    quiet.mockRestore();
  });

  it('ends with the link for a visitor who already opened it', async () => {
    const cookie = cookieOf(await openAs(editor));
    expect(await roleOf(cookie)).toBe('editor');
    await revoke(editor);
    expect(await roleOf(cookie)).toBeNull();
  });

  it('makes a view again when the deck has none', async () => {
    const { closeLinkDoors } = await import('./link-doors');
    await (
      await closeLinkDoors(deck)
    )();
    expect(await seen(viewer)).toBeNull();
    await openAs(viewer);
    await settled();
    expect((await seen(viewer))?.html).toContain('First words');
  });
});
