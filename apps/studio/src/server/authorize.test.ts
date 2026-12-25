import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, describe, expect, it } from 'vitest';

import { synthesizeLegacyRecord } from '@turboslide/identity/access';
import { ACTIONS } from '@turboslide/schema/actions';

import {
  ACCESS_RECORD_FILE,
  CAPABILITIES,
  DeniedError,
  anonymousContext,
  authorFor,
  authorize,
  authorizeMode,
  bindAuthorNamer,
  bindAuthorize,
  bootstrapAgentContext,
  boundDecide,
  capabilityForAction,
  carriesBootstrapToken,
  denialBody,
  fileRecordLoader,
  missingRecordMode,
  namedDeckCheck,
  requestContext,
} from './authorize';
import type { AccessRecord, AuthContext, Capability } from './authorize';
import { studioSessionSecret } from './auth/middleware';
import { sealPrincipalCookie } from './auth/session';
import { setSecurityLogSink } from './log';
import type { SecurityLine } from './log';

// The server wrapper of gslides-parity SPEC-3 6.2 over the identity package's decide() (merge 1b,
// build-3/integrator.md section 4): the file record loader of a checkout, the request context
// from the bootstrap bearer or the sealed cookie, the server derived author (8.2), and every
// denial refused and logged as one line whatever TURBOSLIDE_AUTHORIZE says (security hotfix H3,
// DATA-1). The matrix itself is pinned cell by cell in packages/identity/src/access.test.ts.

const OWNER: AuthContext = {
  principal: { id: 'usr_owner', kind: 'account', email: 'owner@example.test', admin: false },
  linkGrants: [],
};
const STRANGER: AuthContext = {
  principal: { id: 'anon_11111111-1111-4111-8111-111111111111', kind: 'anonymous', admin: false },
  linkGrants: [],
};

function restricted(): AccessRecord {
  return {
    ...synthesizeLegacyRecord('q4-review'),
    owner: 'usr_owner',
    createdBy: 'usr_owner',
    generalAccess: { mode: 'restricted', role: 'viewer' },
    links: [
      {
        id: 'lnk_view01',
        hash: `sha256:${'a'.repeat(64)}`,
        role: 'viewer',
        createdAt: '2026-09-01T00:00:00Z',
        createdBy: 'usr_owner',
        revokedAt: null,
        expiresAt: null,
      },
    ],
    grants: [
      {
        principalId: 'usr_editor',
        email: null,
        role: 'editor',
        invitedBy: 'usr_owner',
        invitedAt: '2026-09-01T00:00:00Z',
        acceptedAt: '2026-09-01T00:00:00Z',
        expiresAt: null,
      },
    ],
  };
}

const lines: SecurityLine[] = [];
setSecurityLogSink((line) => lines.push(line));

afterEach(() => {
  lines.length = 0;
  bindAuthorize({
    decide: boundDecide,
    loadRecord: () => Promise.resolve(null),
    inTrash: () => Promise.resolve(false),
    now: () => Date.now(),
  });
  bindAuthorNamer(undefined);
});

describe('a deck in the trash', () => {
  const BY_LINK: AuthContext = {
    ...STRANGER,
    linkGrants: [{ linkId: 'lnk_view01', deckId: 'q4-review', role: 'viewer' }],
  };

  it('is a 404 for a link visitor, and nobody else asks whether it is there', async () => {
    let asked = 0;
    const bind = (trashed: () => Promise<boolean>) =>
      bindAuthorize<AccessRecord>({
        loadRecord: () => Promise.resolve(restricted()),
        inTrash: () => {
          asked += 1;
          return trashed();
        },
      });
    bind(() => Promise.resolve(false));
    expect(await authorize(BY_LINK, 'q4-review', 'read')).toMatchObject({ ok: true, via: 'link' });
    bind(() => Promise.resolve(true));
    expect(await authorize(BY_LINK, 'q4-review', 'read')).toMatchObject({ status: 404 });
    asked = 0;
    expect(await authorize(OWNER, 'q4-review', 'restore')).toMatchObject({ ok: true });
    expect(await authorize(STRANGER, 'q4-review', 'read')).toMatchObject({ status: 404 });
    expect(asked).toBe(0);
  });

  it('refuses the link visitor when the stamp cannot be read', async () => {
    bindAuthorize<AccessRecord>({
      loadRecord: () => Promise.resolve(restricted()),
      inTrash: () => Promise.reject(new Error('the store refused')),
    });
    expect(await authorize(BY_LINK, 'q4-review', 'read')).toMatchObject({ status: 404 });
    expect(await authorize(OWNER, 'q4-review', 'read')).toMatchObject({ ok: true });
  });
});

describe('the mode', () => {
  it('is enforce whatever TURBOSLIDE_AUTHORIZE says (H3, DATA-1: production carried shadow)', () => {
    expect(authorizeMode({})).toBe('enforce');
    expect(authorizeMode({ TURBOSLIDE_AUTHORIZE: 'ENFORCE ' })).toBe('enforce');
    expect(authorizeMode({ TURBOSLIDE_AUTHORIZE: 'shadow' })).toBe('enforce');
    expect(authorizeMode({ TURBOSLIDE_AUTHORIZE: 'yes' })).toBe('enforce');
    // the checkout's file store alone reads it since H3 (access.ts missingRecordRule)
    expect(missingRecordMode({})).toBe('open');
    expect(missingRecordMode({ TURBOSLIDE_MISSING_RECORD: 'notFound' })).toBe('notFound');
  });
});

describe('the bound decide() (the identity package, SPEC-3 6.2)', () => {
  it('reads a null record as a deck that does not exist: one 404 for a principal, 401 with no identity (H3, DATA-V3)', () => {
    /* the bound loader answers the record of every deck the store holds (access.ts
       missingRecordRule), so null is a missing deck, never the legacy open editor deck */
    for (const capability of CAPABILITIES) {
      expect(boundDecide(null, STRANGER, capability)).toEqual({
        ok: false,
        status: 404,
        code: 'not_found',
      });
      expect(boundDecide(null, OWNER, capability)).toMatchObject({ ok: false, status: 404 });
    }
    expect(boundDecide(null, anonymousContext(), 'read')).toEqual({
      ok: false,
      status: 401,
      code: 'unauthorized',
    });
    // a caller with no identity at all reads an open deck as its general access role (the focus
    // round's enforce preview, packages/identity/src/access.ts decide()), the way the same caller
    // reads it one request later with the cookie; a restricted deck stays 401 for nobody
    const open = {
      ...restricted(),
      generalAccess: { mode: 'open' as const, role: 'viewer' as const },
    };
    expect(boundDecide(open, anonymousContext(), 'read')).toMatchObject({
      ok: true,
      role: 'viewer',
      via: 'open',
    });
    expect(boundDecide(open, anonymousContext(), 'write')).toMatchObject({
      ok: false,
      status: 401,
    });
    expect(boundDecide(restricted(), anonymousContext(), 'read')).toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it('gives a stranger one 404 on a restricted deck and the owner everything', () => {
    const record = restricted();
    for (const capability of CAPABILITIES) {
      expect(boundDecide(record, STRANGER, capability)).toMatchObject({ ok: false, status: 404 });
      expect(boundDecide(record, OWNER, capability)).toMatchObject({ ok: true, role: 'owner' });
    }
  });

  it('gives the bootstrap bearer the admin role', () => {
    const record = restricted();
    expect(boundDecide(record, bootstrapAgentContext('token'), 'remove')).toEqual({
      ok: true,
      role: 'owner',
      via: 'admin',
    });
    expect(boundDecide(record, bootstrapAgentContext('localhost'), 'transfer')).toMatchObject({
      ok: true,
      via: 'admin',
    });
    // a deck that does not exist is nothing to administer
    expect(boundDecide(null, bootstrapAgentContext('token'), 'read')).toMatchObject({
      ok: false,
      status: 404,
    });
  });
});

describe('the file record loader (a checkout, SPEC-3 6.9)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'turboslide-authz-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it('answers null for a deck without a record and the validated record when one exists', async () => {
    process.env.TURBOSLIDE_ROOT = tmp;
    try {
      const dir = join(tmp, 'decks', 'q4-review', '.turboslide');
      mkdirSync(dir, { recursive: true });
      expect(await fileRecordLoader('q4-review')).toBeNull();
      const record = { ...restricted(), assetKey: 'abcdefghijklmnopqrstuv' };
      writeFileSync(join(dir, 'access.json'), JSON.stringify(record));
      expect(ACCESS_RECORD_FILE).toBe(join('.turboslide', 'access.json'));
      const loaded = await fileRecordLoader('q4-review');
      expect(loaded?.owner).toBe('usr_owner');
      expect(loaded?.generalAccess.mode).toBe('restricted');
      writeFileSync(join(dir, 'access.json'), JSON.stringify({ owner: 3 }));
      await expect(fileRecordLoader('q4-review')).rejects.toThrow(TypeError);
      expect(await fileRecordLoader('not a slug!')).toBeNull();
    } finally {
      delete process.env.TURBOSLIDE_ROOT;
    }
  });
});

describe('authorize() refuses every denial (SPEC-3 6.2; H3, DATA-1)', () => {
  it('refuses with the status of the decision and one log line, with TURBOSLIDE_AUTHORIZE=shadow set', async () => {
    const before = process.env.TURBOSLIDE_AUTHORIZE;
    process.env.TURBOSLIDE_AUTHORIZE = 'shadow';
    try {
      bindAuthorize({ loadRecord: () => Promise.resolve(restricted()) });
      const denied = await authorize(STRANGER, 'q4-review', 'write', {
        action: 'slide.update',
        transport: 'window',
      });
      expect(denied).toEqual({ ok: false, status: 404, code: 'not_found' });
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({
        event: 'authorize.deny',
        status: 404,
        reason: 'not_found',
        deckId: 'q4-review',
        action: 'slide.update',
        capability: 'write',
        identity: STRANGER.principal?.id,
        transport: 'window',
      });
      expect(lines[0]).not.toHaveProperty('shadow');
      for (const capability of ['read', 'rename', 'copy', 'trash', 'remove'] as const)
        expect(await authorize(STRANGER, 'q4-review', capability)).toMatchObject({
          ok: false,
          status: 404,
        });
      const editor: AuthContext = {
        principal: { id: 'usr_editor', kind: 'account', admin: false },
        linkGrants: [],
      };
      const forbidden = await authorize(editor, 'q4-review', 'remove');
      expect(forbidden).toMatchObject({ ok: false, status: 403, code: 'forbidden' });
      if (!forbidden.ok) {
        expect(denialBody(forbidden, 'remove')).toEqual({
          error: 'forbidden',
          capability: 'remove',
        });
        expect(denialBody(denied as typeof forbidden, 'read')).toEqual({ error: 'not_found' });
      }
      expect(await authorize(anonymousContext(), 'q4-review', 'read')).toEqual({
        ok: false,
        status: 401,
        code: 'unauthorized',
      });
      expect(await authorize(OWNER, 'q4-review', 'remove')).toEqual({
        ok: true,
        role: 'owner',
        via: 'owner',
      });
    } finally {
      if (before === undefined) delete process.env.TURBOSLIDE_AUTHORIZE;
      else process.env.TURBOSLIDE_AUTHORIZE = before;
    }
  });

  it('treats a loader failure as a 404, logged', async () => {
    bindAuthorize({ loadRecord: () => Promise.reject(new TypeError('bad json')) });
    expect(await authorize(OWNER, 'q4-review', 'read')).toEqual({
      ok: false,
      status: 404,
      code: 'not_found',
    });
    expect(lines[0]).toMatchObject({ event: 'authorize.error', reason: 'TypeError' });
  });

  it('uses the bound decide() and never writes an address into the log', async () => {
    bindAuthorize({
      decide: () => ({ ok: false, status: 403, code: 'forbidden', capability: 'write' }),
    });
    const leaky: AuthContext = {
      principal: { id: 'someone@example.test', kind: 'account', admin: false },
      linkGrants: [],
    };
    expect(await authorize(leaky, 'q4-review', 'write')).toMatchObject({ status: 403 });
    expect(lines[0]?.identity).toBe('[redacted]');
    expect(JSON.stringify(lines)).not.toContain('example.test');
  });

  it('gives a link viewer the viewer role and refuses its write', async () => {
    bindAuthorize({ loadRecord: () => Promise.resolve(restricted()) });
    const viewerByLink: AuthContext = {
      ...STRANGER,
      linkGrants: [{ linkId: 'lnk_view01', deckId: 'q4-review', role: 'viewer' }],
    };
    expect(await authorize(viewerByLink, 'q4-review', 'read')).toEqual({
      ok: true,
      role: 'viewer',
      via: 'link',
    });
    expect(await authorize(viewerByLink, 'q4-review', 'write')).toMatchObject({
      ok: false,
      status: 403,
    });
  });
});

describe('the deck an action names (H3, DATA-1)', () => {
  it('decides deck.copy, trash, restore, remove and slide.import on the deck the input names', async () => {
    bindAuthorize({
      loadRecord: (deckId) => Promise.resolve(deckId === 'q4-review' ? restricted() : null),
    });
    /* the stranger's own deck passes the transport's decision; the deck it names does not */
    const stranger = namedDeckCheck(STRANGER, true);
    for (const capability of ['copy', 'trash', 'restore', 'remove'] as const) {
      const refused = stranger('q4-review', capability, `deck.${capability}`);
      await expect(refused).rejects.toBeInstanceOf(DeniedError);
      await expect(refused).rejects.toMatchObject({ status: 404, body: { error: 'not_found' } });
      /* a deck that does not exist answers the same */
      await expect(stranger('no-such-deck', capability, 'deck')).rejects.toMatchObject({
        status: 404,
        body: { error: 'not_found' },
      });
    }
    await expect(namedDeckCheck(OWNER, true)('q4-review', 'remove', 'deck.remove')).resolves.toBe(
      undefined,
    );
    /* a request with no identity is refused; outside a request (the CLI) nothing is decided */
    await expect(
      namedDeckCheck(null, true)('q4-review', 'copy', 'deck.copy'),
    ).rejects.toMatchObject({ status: 401 });
    await expect(namedDeckCheck(null, false)('q4-review', 'copy', 'deck.copy')).resolves.toBe(
      undefined,
    );
  });
});

describe('the request context and the derived author (SPEC-3 8.2)', () => {
  it('is the stranger outside a request and with no cookie, the admin agent with the bearer, the cookie principal otherwise', async () => {
    expect(await requestContext()).toEqual(anonymousContext());
    const bare = new Request('https://studio.example.test/x');
    expect(await requestContext(bare)).toEqual(anonymousContext());
    /* the room routes' rule, now the server functions' as well (H3, DATA-V4): a cookieless
       request the localhost rule admits is the checkout holder */
    const local = await requestContext(new Request('http://localhost:4333/x'));
    expect(local.agent?.tokenId).toBe('localhost');
    process.env.TURBOSLIDE_TOKEN = 'fake-bootstrap-token-for-the-test';
    try {
      const bearer = new Request('http://localhost:4333/x', {
        headers: {
          authorization: 'Bearer fake-bootstrap-token-for-the-test',
          'x-turboslide-author': 'agent:run-7',
        },
      });
      expect(carriesBootstrapToken(bearer)).toBe(true);
      const agent = await requestContext(bearer);
      expect(agent.agent).toMatchObject({
        tokenId: 'bootstrap',
        scopes: ['admin'],
        runId: 'run-7',
      });
      const wrong = new Request('http://localhost:4333/x', {
        headers: { authorization: 'Bearer fake-bootstrap-token-for-the-tesT' },
      });
      expect(carriesBootstrapToken(wrong)).toBe(false);
    } finally {
      delete process.env.TURBOSLIDE_TOKEN;
    }
    // sealed under the process secret the middleware resolves (the file or the derived one)
    const sealed = await sealPrincipalCookie(STRANGER.principal!.id, studioSessionSecret());
    const withCookie = new Request('http://localhost:4333/x', {
      headers: { cookie: `__Host-ts_id=${sealed}` },
    });
    const ctx = await requestContext(withCookie);
    expect(ctx.principal?.id).toBe(STRANGER.principal!.id);
    expect(ctx.agent).toBeUndefined();
  });

  it('loads the link grants of a cookie principal for the server functions, as the routes do (SPEC-3 6.4; H3)', async () => {
    const { principalStore } = await import('./room');
    const { newPrincipalRecord } = await import('@turboslide/identity/principal');
    const grants = [{ linkId: 'lnk_view01', deckId: 'q4-review', role: 'viewer' as const }];
    await principalStore().put({
      ...newPrincipalRecord(STRANGER.principal!.id),
      linkGrants: grants,
    });
    const sealed = await sealPrincipalCookie(STRANGER.principal!.id, studioSessionSecret());
    const withCookie = new Request('https://studio.example.test/x', {
      headers: { cookie: `__Host-ts_id=${sealed}` },
    });
    const loaded = await requestContext(withCookie);
    expect(loaded.principal?.id).toBe(STRANGER.principal!.id);
    expect(loaded.linkGrants).toEqual(expect.arrayContaining(grants));
    /* the grants make the difference between 404 and the viewer role on a restricted deck */
    bindAuthorize({ loadRecord: () => Promise.resolve(restricted()) });
    expect(await authorize(loaded, 'q4-review', 'read')).toEqual({
      ok: true,
      role: 'viewer',
      via: 'link',
    });
    expect(await authorize(STRANGER, 'q4-review', 'read')).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it('derives the author from the identity, never from the body', () => {
    const anon = authorFor(STRANGER, { kind: 'human', name: 'kevin' });
    expect(anon.kind).toBe('human');
    expect(anon.principalId).toBe(STRANGER.principal!.id);
    expect(anon.name).not.toBe('kevin');
    expect(anon.name.length).toBeGreaterThan(0);
    const agent = authorFor(bootstrapAgentContext('token', 'run-7'));
    expect(agent).toEqual({
      kind: 'agent',
      name: 'agent',
      runId: 'run-7',
      principalId: 'agent:bootstrap',
    });
    expect(authorFor(anonymousContext(), { kind: 'human', name: 'studio' })).toEqual({
      kind: 'human',
      name: 'studio',
    });
    bindAuthorNamer(() => 'Maya');
    expect(authorFor(OWNER).name).toBe('Maya');
    expect(JSON.stringify(authorFor(OWNER))).not.toContain('@');
  });

  it('DeniedError carries the 6.2 body as its message and the status', () => {
    const error = new DeniedError(403, { error: 'forbidden', capability: 'write' });
    expect(error.status).toBe(403);
    expect(JSON.parse(error.message)).toEqual({ error: 'forbidden', capability: 'write' });
  });
});

describe('capabilityForAction (SPEC-3 6.2 per route, section 12 per action)', () => {
  it('names the capability each action needs on its deck', () => {
    const expected: Record<string, Capability | null> = {
      'deck.remove': 'remove',
      'deck.trash': 'trash',
      'deck.restore': 'restore',
      'deck.copy': 'copy',
      'deck.rename': 'rename',
      'deck.publish': 'publish',
      'deck.unpublish': 'publish',
      'deck.list': null,
      'deck.create': null,
      'share.settings': 'settings',
      'share.transferOwnership': 'transfer',
      'share.get': 'read',
      'share.createLink': 'share',
      'share.requestAccess': null,
      'comment.list': 'readComments',
      'comment.get': 'readComments',
      'comment.link': 'readComments',
      'comment.add': 'comment',
      'comment.resolve': 'comment',
      'activity.list': 'history',
      'version.list': 'history',
      'version.diff': 'history',
      'version.save': 'history',
      'version.restore': 'history',
      'diff.run': 'history',
      'deck.watch': 'history',
      'presence.follow': 'follow',
      'presence.list': 'presence',
      'export.run': 'export',
      'build.run': 'export',
      'account.me': null,
      'notification.list': null,
      'admin.flag': null,
      'slide.update': 'write',
      'deck.info': 'read',
      'not.an.action': 'read',
    };
    for (const [id, capability] of Object.entries(expected))
      expect(capabilityForAction(id), id).toBe(capability);
  });

  it('needs history for every action of the version group (HR-SD#1d)', () => {
    // each one answers the log or the document at an older revision, which a viewer and a
    // commenter are refused in version.list
    const group = Object.values(ACTIONS).filter((spec) => spec.group === 'version');
    expect(group.map((spec) => spec.id).sort()).toEqual([
      'diff.run',
      'version.diff',
      'version.list',
      'version.restore',
      'version.save',
    ]);
    for (const spec of group) expect(capabilityForAction(spec.id), spec.id).toBe('history');
  });
});
