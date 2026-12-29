// Hardening HR-SD#1d (the verifier of HR-SD#1c): the window's own server functions answered a
// reader who may not share a deck with other people's principal ids, because they do not run
// through the dispatcher's stand-in step. These run the real server functions of write.ts and
// decks.ts, the real access store and the real identity runtime over a file store on the memory
// tier. The wrappers of src/rpc/ call the server functions in process through a stand-in for the
// stub (docs/REBUILD.md 4.3 item 1), and `getRequest` answers the request of the call. Three
// browsers: the owner, an invited editor while Editors Can Share is off, and an invited viewer.
// Then the editor's Make a copy at a version through the same dispatcher, and the viewer's, which
// it refuses; the last describe adds a commenter and copies the deck as each of the four, every
// copy without what its copier may not download.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { AccessGrant } from '@turboslide/identity/access';
import type { Author } from '@turboslide/schema/mutations';

/** The request the server functions read as `getRequest()`; each call sets it. */
let current: Request | undefined;

/* `getRequest` answers the request of the call; the scope's writes are no-ops outside a request
   scope (server/next/request-scope.ts), so they need no stand-in */
vi.mock('./next/request-scope', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getRequest: () => {
    if (current === undefined) throw new Error('no request');
    return current;
  },
}));

/* the wrappers of src/rpc/ reach the server functions through their stubs (rpc/call.ts); here a
   stub runs the registered function in process, the validator then the handler
   (server/next/server-fn.ts), with no fetch in between */
vi.mock('../rpc/call', async () => {
  const { serverFnEntry } = await import('./next/server-fn');
  return {
    rpcFn: (name: string) => async (call?: { data?: unknown }) => {
      const entry = serverFnEntry(name);
      if (entry === undefined) throw new Error(`no server function ${name}`);
      return entry.run(call?.data);
    },
  };
});

const DECK = 'window-stand-ins';
const AT = '2026-10-10T00:00:00.000Z';
const ORIGIN = 'http://localhost:4881';

// the store, the realtime tier and the secrets are read when the modules first run
const ENV: Record<string, string> = {
  TURBOSLIDE_STORE: 'file',
  TURBOSLIDE_REALTIME: 'memory',
  TURBOSLIDE_DOWNLOAD_SECRET: 'a-download-secret-for-tests-only-0123456789',
  TURBOSLIDE_SESSION_SECRET: 'an-obviously-fake-session-secret-for-tests-0123456789',
};
const saved: Record<string, string | undefined> = {};
const root = mkdtempSync(join(tmpdir(), 'turboslide-window-stand-ins-'));
mkdirSync(join(root, 'decks'), { recursive: true });
for (const [name, value] of Object.entries({ ...ENV, TURBOSLIDE_ROOT: root })) {
  saved[name] = process.env[name];
  process.env[name] = value;
}
for (const name of ['TURBOSLIDE_TOKEN', 'TURBOSLIDE_ROOM_SECRET', 'TURBOSLIDE_ROOM_HOST']) {
  saved[name] = process.env[name];
  delete process.env[name];
}

const { buildIdentityRuntime, setIdentityRuntime } = await import('./auth/identity');
const { ensurePrincipal } = await import('./auth/session');
const { bindAuthorize, boundDecide } = await import('./authorize');
const { COPY_COMMENTS_REFUSAL, createWithRecord, loadAccessRecord, readStoredAccess, writeAccess } =
  await import('./access');
const { deckDispatcher } = await import('./actions');
const { runDeckAction } = await import('../rpc/agent-actions');
const decks = await import('../rpc/decks');
const { closeRoom, flushRoom } = await import('./room');
const { setSecurityLogSink } = await import('./log');
const { createStoredDeck, openDeckStore } = await import('./root');
const { standInFor } = await import('./stand-ins');
const write = await import('../rpc/write');
/* the server modules register the functions the wrappers above call */
await Promise.all([import('./agent-actions'), import('./decks'), import('./write')]);

setSecurityLogSink(() => undefined);

type Browser = { id: string; cookie: string; name: string };
const people: Record<'owner' | 'editor' | 'viewer', Browser> = {
  owner: { id: '', cookie: '', name: 'Olive' },
  editor: { id: '', cookie: '', name: 'Eda' },
  viewer: { id: '', cookie: '', name: 'Vic' },
};
let slideId = '';

/** Every principal id a text carries but the reader's own. */
function othersIn(text: string, reader: Browser): string[] {
  return [...text.matchAll(/(?:anon_|usr_|agent:)[A-Za-z0-9_-]+/g)]
    .map((match) => match[0])
    .filter((id) => id !== reader.id);
}

/** Runs one server function call as a browser. */
async function as<T>(who: Browser, call: () => Promise<T>): Promise<T> {
  current = new Request(`${ORIGIN}/edit/${DECK}`, { headers: { cookie: who.cookie } });
  try {
    return await call();
  } finally {
    current = undefined;
  }
}

function grant(principalId: string, role: AccessGrant['role'], by: string): AccessGrant {
  return {
    principalId,
    email: null,
    role,
    invitedBy: by,
    invitedAt: AT,
    acceptedAt: AT,
    expiresAt: null,
  };
}

function authorOf(who: Browser): Author {
  return { kind: 'human', name: who.name, principalId: who.id };
}

/** One action through the deck's dispatcher for a browser's request, as the editor's window runs it. */
async function dispatchAs(who: Browser, action: string, input: object): Promise<unknown> {
  const request = new Request(`${ORIGIN}/edit/${DECK}`, { headers: { cookie: who.cookie } });
  const { dispatcher } = await deckDispatcher(DECK, { request });
  return dispatcher.dispatch(action, input, {
    author: authorOf(who),
    deckDir: join(root, 'decks', DECK),
  });
}

let runtime: ReturnType<typeof buildIdentityRuntime>;

beforeAll(async () => {
  bindAuthorize({ decide: boundDecide, loadRecord: loadAccessRecord, now: () => Date.now() });
  runtime = buildIdentityRuntime({
    env: { TURBOSLIDE_AUTH_DB: 'state/auth.sqlite', TURBOSLIDE_MAIL: 'capture', ...ENV },
    root,
    stateDir: join(root, 'state'),
    hosted: false,
    announce: () => undefined,
    log: () => undefined,
  });
  await runtime.ready;
  await setIdentityRuntime(runtime);
  for (const who of Object.values(people)) {
    const minted = await ensurePrincipal(new Request(`${ORIGIN}/edit/${DECK}`), runtime.secret);
    if (minted === null || minted.setCookie === undefined) throw new Error('no browser cookie');
    who.id = minted.principal.id;
    who.cookie = minted.setCookie.split(';')[0] ?? '';
  }
  // the owner makes the deck and writes three versions; the first heading is replaced later
  const ownerCtx = {
    principal: { id: people.owner.id, kind: 'anonymous' as const, admin: false },
    linkGrants: [],
  };
  await createWithRecord(DECK, ownerCtx, () =>
    createStoredDeck({ name: 'Window stand-ins', from: 'blank', id: DECK }),
  );
  const store = await openDeckStore(DECK);
  slideId = (await store.read()).document.deck.sections[0]?.slideIds[0] ?? '';
  for (const title of ['Figure 4471 draft', 'Two', 'Three']) {
    const baseRevision = (await store.read()).document.deck.revision;
    const outcome = await store.write({
      baseRevision,
      author: authorOf(people.owner),
      mutations: [{ op: 'deck.set', path: '/title', value: title }],
    });
    expect(outcome.ok).toBe(true);
  }
  // Editors Can Share off; the editor and the viewer invited by the owner
  const stored = await readStoredAccess(DECK);
  if (stored === null) throw new Error('the deck has no record');
  const record = stored.record;
  await writeAccess(
    DECK,
    {
      ...record,
      settings: { ...record.settings, editorsCanShare: false },
      grants: [
        ...record.grants,
        grant(people.editor.id, 'editor', people.owner.id),
        grant(people.viewer.id, 'viewer', people.owner.id),
      ],
      revision: record.revision + 1,
    },
    stored.etag,
  );
}, 120_000);

afterAll(async () => {
  await setIdentityRuntime(undefined);
  bindAuthorize({ loadRecord: () => Promise.resolve(null) });
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
}, 120_000);

describe("the window's long poll of the version log (HR-SD#1d, watchDeckFn)", () => {
  it('is gone: no server function answers the log and the owner to a reader', async () => {
    const watch = (write as Record<string, unknown>).watchDeck as
      | ((input: { deckId: string; since: number; timeoutMs: number }) => Promise<unknown>)
      | undefined;
    if (watch !== undefined) {
      // what the function answered a viewer before it was removed: the owner's id and the
      // replaced heading, which version.list refuses the viewer
      const answer = JSON.stringify(
        await as(people.viewer, () => watch({ deckId: DECK, since: 0, timeoutMs: 0 })),
      );
      expect(othersIn(answer, people.viewer)).toEqual([]);
      expect(answer).not.toContain('Figure 4471');
    }
    expect(watch).toBeUndefined();
    // the window's version list stays the one answer of the log: refused to the viewer as a
    // missing deck is, with a 404 and no server failure, and read with the owner as a stand-in
    // by the editor who may not share
    for (const deckId of [DECK, 'no-such-deck'])
      await expect(as(people.viewer, () => write.listVersions({ deckId }))).rejects.toMatchObject({
        name: 'RangeError',
        message: `No deck ${deckId}`,
        status: 404,
      });
    const listed = JSON.stringify(
      await as(people.editor, () => write.listVersions({ deckId: DECK })),
    );
    expect(othersIn(listed, people.editor)).toEqual([]);
    expect(listed).toContain(standInFor(DECK, people.owner.id));
  });
});

describe("the window's write conflict (HR-SD#1d, writeDeckFn)", () => {
  /** A stale write of the title from a browser: base revision 1, under three newer records. */
  async function staleWrite(who: Browser): Promise<string> {
    return JSON.stringify(
      await as(who, () =>
        write.writeDeck({
          deckId: DECK,
          write: {
            baseRevision: 1,
            author: authorOf(who),
            mutations: [{ op: 'deck.set', path: '/title', value: `${who.name}'s title` }],
          },
        }),
      ),
    );
  }

  it('names the other authors by stand-ins to an editor who may not share, and writes nothing', async () => {
    const store = await openDeckStore(DECK);
    const before = (await store.read()).document.deck.revision;
    const answer = await staleWrite(people.editor);
    expect(answer).toContain('"code":"conflict"');
    expect(othersIn(answer, people.editor)).toEqual([]);
    expect(answer).toContain(`"principalId":"${standInFor(DECK, people.owner.id)}"`);
    expect((await store.read()).document.deck.revision).toBe(before);
  });

  it('keeps the ids for the owner, who may share', async () => {
    const answer = await staleWrite(people.owner);
    expect(answer).toContain('"code":"conflict"');
    expect(answer).toContain(`"principalId":"${people.owner.id}"`);
  });
});

describe('Make a copy with Copy comments (HR-SD#1d)', () => {
  /** Every comment file of a deck folder, as text. */
  function commentFiles(deckId: string): string {
    const dir = join(root, 'decks', deckId, 'comments');
    if (!existsSync(dir)) return '';
    return readdirSync(dir)
      .map((name) => readFileSync(join(dir, name), 'utf8'))
      .join('\n');
  }

  /** One deck.copy through the deck's dispatcher, as the editor's Make a copy dialog sends it. */
  async function dispatchCopy(who: Browser, input: object): Promise<unknown> {
    const baseRevision = (await (await openDeckStore(DECK)).read()).document.deck.revision;
    return dispatchAs(who, 'deck.copy', { id: DECK, baseRevision, ...input });
  }

  beforeAll(async () => {
    // the owner's thread on the first slide, in the deck's sidecar once the room flushes
    await dispatchAs(people.owner, 'comment.add', {
      anchor: { kind: 'slide', slideId },
      body: { text: 'For the owner only', mentions: [] },
    });
    await flushRoom(DECK);
    expect(commentFiles(DECK)).toContain(people.owner.id);
  }, 120_000);

  it('refuses Copy comments to an editor who may not share, on /decks and in the editor', async () => {
    const made = await as(people.editor, () =>
      decks.copyStoredDeck({ deckId: DECK, name: 'Copy with comments', copyComments: true }),
    ).catch((error: unknown) => error);
    if (!(made instanceof Error)) {
      // what the copy carried before: the owner's principal id in the copied threads
      expect(othersIn(commentFiles((made as { deckId: string }).deckId), people.editor)).toEqual(
        [],
      );
    }
    expect(made).toBeInstanceOf(Error);
    expect((made as Error).message).toBe(COPY_COMMENTS_REFUSAL);
    await expect(
      dispatchCopy(people.editor, { name: 'Copy with comments', copyComments: true }),
    ).rejects.toThrow(COPY_COMMENTS_REFUSAL);
  });

  it('copies for that editor without the comments, and for the owner with them', async () => {
    const plain = await as(people.editor, () =>
      decks.copyStoredDeck({ deckId: DECK, name: 'Copy without comments' }),
    );
    expect(commentFiles(plain.deckId)).toBe('');
    const owned = (await dispatchCopy(people.owner, {
      name: 'The owner copy',
      copyComments: true,
    })) as { deckId: string };
    expect(commentFiles(owned.deckId)).toContain('For the owner only');
  });
});

describe('the record a publish answers (HR-SD#1d sweep, deck.publish and deck.unpublish)', () => {
  const recordRevision = async (): Promise<number> =>
    (await readStoredAccess(DECK))?.record.revision ?? 0;

  it('answers an editor who may not share the record share.get gives it, the 409 included', async () => {
    const base = await recordRevision();
    const published = JSON.stringify(
      await dispatchAs(people.editor, 'deck.publish', { id: DECK, baseRevision: base }),
    );
    expect(othersIn(published, people.editor)).toEqual([]);
    expect(published).toContain(`"owner":"${standInFor(DECK, people.owner.id)}"`);
    expect(published).toContain('"links":[]');
    // a stale base: the 409 carries the current record, shaped the same way
    const stale = (await dispatchAs(people.editor, 'deck.unpublish', {
      id: DECK,
      baseRevision: base,
    }).catch((error: unknown) => error)) as Error & { current?: unknown };
    expect(stale.name).toBe('ConflictError');
    expect(othersIn(JSON.stringify(stale.current), people.editor)).toEqual([]);
    const unpublished = JSON.stringify(
      await dispatchAs(people.editor, 'deck.unpublish', {
        id: DECK,
        baseRevision: await recordRevision(),
      }),
    );
    expect(othersIn(unpublished, people.editor)).toEqual([]);
  });

  it('answers the owner the whole record', async () => {
    const published = JSON.stringify(
      await dispatchAs(people.owner, 'deck.publish', {
        id: DECK,
        baseRevision: await recordRevision(),
      }),
    );
    expect(published).toContain(people.viewer.id);
    expect(published).toContain(people.editor.id);
    await dispatchAs(people.owner, 'deck.unpublish', {
      id: DECK,
      baseRevision: await recordRevision(),
    });
  });
});

describe("Make a copy at a version (gslides-parity SPEC-3 5.7, deck.copy's atRevision)", () => {
  const EARLIER = 'General Translation';
  const CURRENT = 'General Translation beta';
  /** the revision at which the first slide's heading reads EARLIER, and the head (CURRENT) */
  let earlier = 0;
  let head = 0;

  /** The first slide's heading in a deck of the file store; the copy keeps the slide ids. */
  async function headingOf(deckId: string): Promise<string> {
    const { document } = await (await openDeckStore(deckId)).read();
    return (document.slides[slideId] as { heading?: string } | undefined)?.heading ?? '';
  }

  /** One deck.copy through the deck's dispatcher, as the editor's Make a copy dialog sends it. */
  async function copyAs(who: Browser, name: string, atRevision?: number): Promise<string> {
    const made = (await dispatchAs(who, 'deck.copy', {
      id: DECK,
      name,
      ...(atRevision === undefined ? {} : { atRevision }),
      baseRevision: head,
    })) as { deckId: string; revision: number };
    expect(made.revision).toBe(0);
    return made.deckId;
  }

  beforeAll(async () => {
    // two writes of the first slide's heading, the shape of versions-by-author.spec.ts; the copy
    // takes its title from the name, so the deck title the setup wrote cannot tell versions apart
    const store = await openDeckStore(DECK);
    for (const value of [EARLIER, CURRENT]) {
      const outcome = await store.write({
        baseRevision: (await store.read()).document.deck.revision,
        author: authorOf(people.owner),
        mutations: [{ op: 'slide.set', slideId, path: '/heading', value }],
      });
      expect(outcome.ok).toBe(true);
    }
    head = (await store.read()).document.deck.revision;
    earlier = head - 1;
  }, 120_000);

  it('copies the version the dialog names, and the current document without one', async () => {
    expect(await headingOf(await copyAs(people.owner, 'Copy at a version', earlier))).toBe(EARLIER);
    // an editor copies the same version: the copy is a read of the deck's own log
    expect(await headingOf(await copyAs(people.editor, 'Editor copy at a version', earlier))).toBe(
      EARLIER,
    );
    expect(await headingOf(await copyAs(people.owner, 'Copy as it is now'))).toBe(CURRENT);
    expect(await headingOf(await copyAs(people.owner, 'Copy at the newest', head))).toBe(CURRENT);
    // the source is untouched by every copy
    expect(await headingOf(DECK)).toBe(CURRENT);
    expect((await (await openDeckStore(DECK)).read()).document.deck.revision).toBe(head);
  });

  it('refuses the viewer a copy at a version, and copies the deck as it is now', async () => {
    // Viewers Can Download is on by default, so the viewer holds `copy`; a copy at a revision
    // answers the document of an earlier version, which version.list and version.diff refuse
    // the viewer (`history`, an editor's)
    const refused = await copyAs(people.viewer, 'Viewer copy at a version', earlier).catch(
      (error: unknown) => error,
    );
    if (typeof refused === 'string') {
      // what the copy carried before: the heading the owner replaced
      expect(await headingOf(refused)).not.toBe(EARLIER);
    }
    expect(refused).toMatchObject({
      name: 'DeniedError',
      status: 403,
      body: { error: 'forbidden', capability: 'history' },
    });
    // refused before the copy's record is written: no deck and no record
    expect(existsSync(join(root, 'decks', 'viewer-copy-at-a-version', 'deck.json'))).toBe(false);
    expect(await readStoredAccess('viewer-copy-at-a-version')).toBeNull();
    // the copy as it is now stays the viewer's
    expect(await headingOf(await copyAs(people.viewer, 'Viewer copy as it is now'))).toBe(CURRENT);
  });

  it('refuses a revision the log does not reach, and leaves no deck and no record', async () => {
    await expect(copyAs(people.owner, 'Beyond the log', head + 5)).rejects.toThrow(
      `Revision ${head + 5} is not in the version log`,
    );
    // the record written before the copy is removed again (createWithRecord); the state folder it
    // sat in does not take the id (deckFolderTaken), so the same name copies at once
    expect(existsSync(join(root, 'decks', 'beyond-the-log', 'deck.json'))).toBe(false);
    expect(await readStoredAccess('beyond-the-log')).toBeNull();
    expect(await headingOf(await copyAs(people.owner, 'Beyond the log', earlier))).toBe(EARLIER);
  });
});

// What a copy carries for its copier (docs/security.md "A copy carries what its copier may
// download"; access.ts copyShapeFor): SPEC-3 6.3 keeps the notes from a reader below editor and
// the skipped slides from a reader below commenter, and a viewer or a commenter holds `copy` under
// viewersCanDownload (on by default). The copier owns the copy and reads all of it there, so the
// copy leaves out what the copier may not download, as export.run does: the notes without
// exportNotes, the skipped slides without readSkipped.
describe('Make a copy carries only what the copier may download: the notes, the skipped slides', () => {
  const NOTES = 'Speaker notes 6611, for the editors';
  const HELD = 'held-back';
  const commenter: Browser = { id: '', cookie: '', name: 'Cora' };
  type Facts = { notes: string | undefined; held: boolean };

  /** What a browser's editor read of a deck carries: the first slide's notes, the skipped slide. */
  async function readAs(who: Browser, deckId: string): Promise<Facts> {
    const deck = await as(who, () => write.readEditorDeck({ deckId }));
    if (deck === null) throw new Error(`${who.name} reads no deck ${deckId}`);
    const { slides } = deck.document;
    return { notes: slides[slideId]?.notes, held: slides[HELD] !== undefined };
  }

  /** The same two facts in the file store, before any reader's shaping. */
  async function storedFacts(deckId: string): Promise<Facts> {
    const { slides } = (await (await openDeckStore(deckId)).read()).document;
    return { notes: slides[slideId]?.notes, held: slides[HELD] !== undefined };
  }

  /** The source's revision, the base every copy names. */
  async function head(): Promise<number> {
    return (await (await openDeckStore(DECK)).read()).document.deck.revision;
  }

  /** /decks' Make a copy: the window's copyStoredDeck. */
  async function copyFromDecks(who: Browser, name: string, more: object = {}): Promise<string> {
    return (await as(who, () => decks.copyStoredDeck({ deckId: DECK, name, ...more }))).deckId;
  }

  /** The editor's File > Make a copy: the window's runDeckAction, `copy` decided on both decks. */
  async function copyFromEditor(who: Browser, name: string, more: object = {}): Promise<string> {
    const input = { id: DECK, name, baseRevision: await head(), ...more };
    const made = (await as(who, () =>
      runDeckAction({ deckId: DECK, action: 'deck.copy', input, author: authorOf(who) }),
    )) as { deckId: string };
    return made.deckId;
  }

  /** The agent transports' handler: deck.copy on the deck's dispatcher with the caller's request. */
  async function copyFromAgent(who: Browser, name: string): Promise<string> {
    const input = { id: DECK, name, baseRevision: await head() };
    return ((await dispatchAs(who, 'deck.copy', input)) as { deckId: string }).deckId;
  }

  beforeAll(async () => {
    // the editor's read answers the room's live document on the memory tier, and the describes
    // above wrote the store directly; a closed room loads the store's head at the next read
    await closeRoom(DECK);
    // the owner writes notes on the first slide and adds a second slide, skipped
    const store = await openDeckStore(DECK);
    const { document } = await store.read();
    const first = document.slides[slideId];
    const sectionId = document.deck.sections[0]?.id;
    if (first === undefined || sectionId === undefined) throw new Error('no first slide');
    const outcome = await store.write({
      baseRevision: document.deck.revision,
      author: authorOf(people.owner),
      mutations: [
        { op: 'slide.set', slideId, path: '/notes', value: NOTES },
        {
          op: 'slide.insert',
          sectionId,
          after: slideId,
          slide: { ...first, id: HELD, skip: true },
        },
      ],
    });
    expect(outcome.ok).toBe(true);
    // a fourth browser, invited by the owner as a commenter
    const minted = await ensurePrincipal(new Request(`${ORIGIN}/edit/${DECK}`), runtime.secret);
    if (minted === null || minted.setCookie === undefined) throw new Error('no browser cookie');
    commenter.id = minted.principal.id;
    commenter.cookie = minted.setCookie.split(';')[0] ?? '';
    const stored = await readStoredAccess(DECK);
    if (stored === null) throw new Error('the deck has no record');
    await writeAccess(
      DECK,
      {
        ...stored.record,
        grants: [...stored.record.grants, grant(commenter.id, 'commenter', people.owner.id)],
        revision: stored.record.revision + 1,
      },
      stored.etag,
    );
  }, 120_000);

  it('reads the source by role: the owner both, the commenter the skipped slide, the viewer neither', async () => {
    expect(await readAs(people.owner, DECK)).toEqual({ notes: NOTES, held: true });
    expect(await readAs(commenter, DECK)).toEqual({ notes: undefined, held: true });
    expect(await readAs(people.viewer, DECK)).toEqual({ notes: undefined, held: false });
  });

  it("leaves both out of a viewer's copy, from /decks and from the editor, whatever the input asks", async () => {
    const viewerCopies = [
      await copyFromDecks(people.viewer, 'Viewer copy from decks'),
      await copyFromEditor(people.viewer, 'Viewer copy from the editor', { removeNotes: false }),
    ];
    for (const deckId of viewerCopies) {
      expect(await storedFacts(deckId)).toEqual({ notes: undefined, held: false });
      expect(await readAs(people.viewer, deckId)).toEqual({ notes: undefined, held: false });
      // the viewer owns the copy, which is why the copy itself leaves them out
      expect((await readStoredAccess(deckId))?.record.owner).toBe(people.viewer.id);
    }
    // a skipped slide the viewer names is missing to the viewer, as a slide that does not exist is
    await expect(
      copyFromDecks(people.viewer, 'Viewer names the skipped slide', { slideIds: [HELD] }),
    ).rejects.toThrow(`No slide "${HELD}" in ${DECK}`);
  });

  it("leaves the notes out of a commenter's copy and keeps the skipped slide", async () => {
    const deckId = await copyFromAgent(commenter, 'Commenter copy');
    expect(await storedFacts(deckId)).toEqual({ notes: undefined, held: true });
    expect(await readAs(commenter, deckId)).toEqual({ notes: undefined, held: true });
  });

  it("keeps both in the owner's and an editor's copies; Remove speaker notes still removes them", async () => {
    expect(await storedFacts(await copyFromDecks(people.owner, 'Owner copy'))).toEqual({
      notes: NOTES,
      held: true,
    });
    expect(await storedFacts(await copyFromEditor(people.editor, 'Editor copy'))).toEqual({
      notes: NOTES,
      held: true,
    });
    expect(
      await storedFacts(
        await copyFromEditor(people.editor, 'Editor copy without notes', { removeNotes: true }),
      ),
    ).toEqual({ notes: undefined, held: true });
  });
});
