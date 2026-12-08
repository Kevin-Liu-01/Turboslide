// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { workedDocument } from '@turboslide/schema/fixtures';

import {
  DRAFT_SENTENCE,
  GENERAL_LINK_LABEL,
  LEGACY_SENTENCE,
  LINK_ROWS,
  LINK_URLS_KEY,
  ShareDialog,
  accessViewOfRecord,
  answeredAccess,
  authorizeSentence,
  forgetAnsweredAccess,
  isShareConflict,
  linkIsLive,
  liveLinksFor,
  loadAccess,
  newestAccess,
  noteAnsweredAccess,
  pruneLinkUrls,
  readLinkUrls,
  rememberLinkUrl,
  rowAddress,
  shareLinks,
  accessSentence,
  opensAlone,
} from '../dialogs/Share';
import type { AccessRecordJson } from '../dialogs/Share';
import { PublishDialog } from '../dialogs/Publish';
import { browserMove, focusDuring, focusFixup, nextTask } from './browser-move';
import { chooseOption } from './choose-option';
import { buildMenuContext, DEFAULT_SETTINGS } from '../editor-shell';
import type { EditorAccess, EditorShellInput } from '../editor-shell';
import { EditorShellContext } from '../editor-shell-context';
import type { EditorShellState } from '../editor-shell-context';
import { generalLinkIdOf } from '../dialogs/share-links';
import { focusableIn } from '../Dialog';
import { FORBIDDEN_DEFAULT_VIEW_WORDS, forbiddenWordsIn } from '../menus/strings';
import { hideTooltip } from '../Tooltip';

// The Share dialog of the focus round (docs/FOCUS.md 2.7 and section 5 rank 1; the orchestrator's
// ruling 2): the three link rows grant their role through a share link minted on the first Copy
// link and remembered on this browser; a legacy deck's rows carry the plain addresses and the
// view row promises nothing; the dialog reads the record and the deployment's mode from
// `/api/access/<deckId>` when the page carries no record, and says which mode the deployment runs;
// a write bases on the freshest revision and retries once on a conflict.

afterEach(() => {
  hideTooltip();
  cleanup();
  localStorage.clear();
  forgetAnsweredAccess();
});

const doc = workedDocument();
const SLIDE = 'content-rule';
const DECK = doc.deck.id;

function record(extra: Partial<AccessRecordJson> = {}): AccessRecordJson {
  return {
    deckId: DECK,
    owner: 'anon_11111111-1111-4111-8111-111111111111',
    pendingOwner: null,
    generalAccess: { mode: 'restricted', role: 'viewer' },
    grants: [],
    links: [],
    requests: [],
    settings: {
      editorsCanShare: true,
      viewersCanDownload: true,
      viewersCanSeeComments: false,
      showNamesToLinkVisitors: false,
      allowHtmlBlocks: false,
    },
    revision: 3,
    ...extra,
  };
}

type Store = { getItem: (key: string) => string | null; setItem: (key: string, v: string) => void };
function memoryStore(): Store & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

function host(
  input: EditorShellInput,
  overrides: Partial<EditorShellState> = {},
): { state: EditorShellState; say: ReturnType<typeof vi.fn> } {
  const say = vi.fn();
  const state = {
    input,
    platform: 'mac',
    menuContext: buildMenuContext(input, DEFAULT_SETTINGS, 'mac'),
    settings: DEFAULT_SETTINGS,
    setSetting: vi.fn(),
    runItem: vi.fn(),
    runControl: vi.fn(),
    panel: null,
    openPanel: vi.fn(),
    panelSection: null,
    closePanel: vi.fn(),
    reopenPanel: vi.fn(),
    wordArtOpen: false,
    setWordArtOpen: vi.fn(),
    registerFilmstrip: vi.fn(),
    setGuideUnderPointer: vi.fn(),
    dialog: null,
    openDialog: vi.fn(),
    closeDialog: vi.fn(),
    layoutGrid: null,
    openLayoutGrid: vi.fn(),
    closeLayoutGrid: vi.fn(),
    pickLayout: vi.fn(),
    renderDynamicSubmenu: () => null,
    menuOpen: null,
    setMenuOpen: vi.fn(),
    compact: false,
    setCompact: vi.fn(),
    toolFinderOpen: false,
    setToolFinderOpen: vi.fn(),
    paletteOpen: false,
    setPaletteOpen: vi.fn(),
    say,
    lastLayout: null,
    focusTitle: vi.fn(),
    registerTitleField: vi.fn(),
    commentCard: null,
    openCommentCard: vi.fn(),
    closeCommentCard: vi.fn(),
    stepComment: vi.fn(),
    diff: null,
    ...overrides,
  } satisfies EditorShellState as EditorShellState;
  return { state, say };
}

function Host({ state, children }: { state: EditorShellState; children: React.ReactNode }) {
  return <EditorShellContext value={state}>{children}</EditorShellContext>;
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** Opens the second stage of the dialog (docs/archive/rounds/PRODUCT.md section 2 rank 3): the More row. */
function openMore(): void {
  const more = document.querySelector('[data-control="dialog.share.more"]');
  if (more === null) throw new Error('no More row');
  fireEvent.click(more);
}

function clipboard(): { texts: string[] } {
  const texts: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: (text: string) => {
        texts.push(text);
        return Promise.resolve();
      },
    },
  });
  return { texts };
}

describe('the pure rules of the Share dialog', () => {
  it('names three rows that grant their role, the Present row carrying present=1', () => {
    expect(LINK_ROWS.map((row) => [row.id, row.role])).toEqual([
      ['view', 'viewer'],
      ['present', 'viewer'],
      ['edit', 'editor'],
    ]);
    expect(rowAddress('view', 'https://x.test/s/abc')).toBe('https://x.test/s/abc');
    expect(rowAddress('present', 'https://x.test/s/abc')).toBe('https://x.test/s/abc?present=1');
    expect(rowAddress('edit', 'https://x.test/s/abc')).toBe('https://x.test/s/abc');
  });

  it('gives a legacy deck its plain addresses with no read only promise on the view row', () => {
    const links = shareLinks('https://x.test', 'q4 review');
    expect(links.map((link) => link.url)).toEqual([
      'https://x.test/deck/q4%20review',
      'https://x.test/deck/q4%20review?present=1',
      'https://x.test/edit/q4%20review',
    ]);
    expect(links[0]?.note).toBeUndefined();
    expect(JSON.stringify(links)).not.toContain('Read only');
    expect(links[2]?.note).toBe('Anyone with this link can edit');
  });

  it('finds a row its live links by label, newest first', () => {
    const now = Date.parse('2026-09-15T12:00:00Z');
    const links = [
      { id: 'a', role: 'viewer', label: 'View link', createdAt: '2026-09-01T00:00:00Z' },
      {
        id: 'b',
        role: 'viewer',
        label: 'View link',
        createdAt: '2026-09-10T00:00:00Z',
        revokedAt: '2026-09-11T00:00:00Z',
      },
      { id: 'c', role: 'viewer', label: 'View link', createdAt: '2026-09-12T00:00:00Z' },
      {
        id: 'd',
        role: 'viewer',
        label: 'View link',
        createdAt: '2026-09-13T00:00:00Z',
        expiresAt: '2026-09-14T00:00:00Z',
      },
      { id: 'e', role: 'editor', label: 'Edit link', createdAt: '2026-09-14T00:00:00Z' },
    ] as const;
    expect(linkIsLive(links[1], now)).toBe(false);
    expect(linkIsLive(links[3], now)).toBe(false);
    expect(liveLinksFor(links, 'View link', now).map((link) => link.id)).toEqual(['c', 'a']);
    expect(liveLinksFor(links, 'Edit link', now).map((link) => link.id)).toEqual(['e']);
    expect(liveLinksFor(undefined, 'Edit link', now)).toEqual([]);
  });

  it('remembers the minted addresses per deck and forgets the ones of dead links', () => {
    const store = memoryStore();
    expect(readLinkUrls('d1', store)).toEqual({});
    rememberLinkUrl('d1', 'lnk_a', 'https://x.test/s/aaa', store);
    rememberLinkUrl('d1', 'lnk_b', 'https://x.test/s/bbb', store);
    rememberLinkUrl('d2', 'lnk_c', 'https://x.test/s/ccc', store);
    expect(readLinkUrls('d1', store)).toEqual({
      lnk_a: 'https://x.test/s/aaa',
      lnk_b: 'https://x.test/s/bbb',
    });
    expect(pruneLinkUrls('d1', ['lnk_b'], store)).toEqual({ lnk_b: 'https://x.test/s/bbb' });
    expect(readLinkUrls('d1', store)).toEqual({ lnk_b: 'https://x.test/s/bbb' });
    expect(readLinkUrls('d2', store)).toEqual({ lnk_c: 'https://x.test/s/ccc' });
    expect(pruneLinkUrls('d1', [], store)).toEqual({});
    expect(JSON.parse(store.map.get(LINK_URLS_KEY) ?? '{}')).toEqual({
      d2: { lnk_c: 'https://x.test/s/ccc' },
    });
    /* a torn store reads as empty and a refused write is swallowed */
    store.map.set(LINK_URLS_KEY, 'not json');
    expect(readLinkUrls('d1', store)).toEqual({});
    expect(readLinkUrls('d1', null)).toEqual({});
    expect(() => rememberLinkUrl('d1', 'x', 'y', null)).not.toThrow();
  });

  it('recognises the conflict sentences of a share write and no other error', () => {
    expect(
      isShareConflict(new Error('the access record is at revision 4, not 3; re-read and retry')),
    ).toBe(true);
    expect(
      isShareConflict(
        new Error('The sharing settings changed since they were read; reload and retry'),
      ),
    ).toBe(true);
    expect(isShareConflict(new Error('Rename: baseRevision 1 is stale'))).toBe(true);
    expect(isShareConflict(new Error('not available to you'))).toBe(false);
  });

  it('names the mode in one plain sentence, without the words the default view refuses', () => {
    const shadow = authorizeSentence('shadow');
    const enforce = authorizeSentence('enforce');
    expect(shadow).toContain('not enforced');
    expect(enforce).toContain('enforced');
    expect(authorizeSentence(undefined)).toBeNull();
    for (const sentence of [shadow, enforce, DRAFT_SENTENCE, LEGACY_SENTENCE]) {
      expect(forbiddenWordsIn(sentence ?? '')).toEqual([]);
    }
    for (const row of LINK_ROWS) expect(forbiddenWordsIn(row.note)).toEqual([]);
    expect(FORBIDDEN_DEFAULT_VIEW_WORDS.length).toBeGreaterThan(0);
  });

  it('shapes the route record the way the editor page shapes input.access', () => {
    const view = accessViewOfRecord(
      record({
        grants: [
          {
            principalId: null,
            email: 'buyer@example.test',
            role: 'commenter',
            invitedAt: '2026-09-01T00:00:00Z',
            acceptedAt: null,
            expiresAt: null,
          },
          {
            principalId: 'usr_maya',
            email: null,
            role: 'editor',
            invitedAt: '2026-09-01T00:00:00Z',
            acceptedAt: '2026-09-02T00:00:00Z',
            expiresAt: '2026-09-03T00:00:00Z',
          },
        ],
        links: [
          {
            id: 'lnk_live',
            role: 'viewer',
            label: 'View link',
            createdAt: '2026-09-01T00:00:00Z',
            expiresAt: null,
            revokedAt: null,
          },
          {
            id: 'lnk_dead',
            role: 'viewer',
            createdAt: '2026-09-01T00:00:00Z',
            expiresAt: null,
            revokedAt: '2026-09-02T00:00:00Z',
          },
        ],
        requests: [
          {
            id: 'req_1',
            principalId: null,
            email: 'someone@example.test',
            role: 'viewer',
            askedAt: '2026-09-04T00:00:00Z',
            respondedAt: null,
          },
          {
            id: 'req_2',
            principalId: 'anon_22222222-2222-4222-8222-222222222222',
            email: null,
            role: 'editor',
            askedAt: '2026-09-04T00:00:00Z',
            respondedAt: '2026-09-05T00:00:00Z',
          },
        ],
      }),
      { signedIn: true, via: 'owner', now: Date.parse('2026-09-15T00:00:00Z') },
    );
    expect(view.revision).toBe(3);
    expect(view.owner?.kind).toBe('anonymous');
    expect(view.owner?.label.length).toBeGreaterThan(0);
    expect(view.grants?.map((grant) => grant.status)).toEqual(['pending', 'expired']);
    expect(view.grants?.[1]?.principal?.kind).toBe('account');
    expect(view.links?.map((link) => link.id)).toEqual(['lnk_live']);
    expect(view.requests?.map((request) => request.id)).toEqual(['req_1']);
    expect(view.claimable).toBe(false);
    expect(view.via).toBe('owner');
    /* the claim is the admin's alone (security hotfix H3, DATA-V3) */
    expect(
      accessViewOfRecord(record({ owner: null }), { signedIn: true, via: 'admin' }).claimable,
    ).toBe(true);
    expect(
      accessViewOfRecord(record({ owner: null }), { signedIn: true, via: 'open' }).claimable,
    ).toBe(false);
    expect(accessViewOfRecord(record({ owner: null }), { signedIn: true }).claimable).toBe(false);
    expect(accessViewOfRecord(record({ owner: null }), { signedIn: false }).claimable).toBe(false);
  });

  it('reads the route with the cookie and answers null for a refusal or a torn body', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchFn = ((url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            record: record(),
            role: 'owner',
            via: 'owner',
            capabilities: ['read', 'share'],
            authorize: 'shadow',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    }) as unknown as typeof fetch;
    const got = await loadAccess('q4-review', { signedIn: false, fetchFn });
    expect(calls[0]?.url).toBe('/api/access/q4-review');
    expect(calls[0]?.init?.credentials).toBe('same-origin');
    expect(got?.authorize).toBe('shadow');
    expect(got?.role).toBe('owner');
    expect(got?.capabilities).toEqual(['read', 'share']);
    expect(got?.view.revision).toBe(3);
    const refused = (() =>
      Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }))) as typeof fetch;
    expect(await loadAccess('q4-review', { signedIn: false, fetchFn: refused })).toBeNull();
    const torn = (() => Promise.resolve(new Response('null', { status: 200 }))) as typeof fetch;
    expect(await loadAccess('q4-review', { signedIn: false, fetchFn: torn })).toBeNull();
    const down = (() => Promise.reject(new TypeError('failed to fetch'))) as typeof fetch;
    expect(await loadAccess('q4-review', { signedIn: false, fetchFn: down })).toBeNull();
  });
});

describe('ShareDialog', () => {
  const baseInput = (extra: Partial<EditorShellInput> = {}): EditorShellInput => ({
    deckId: DECK,
    document: doc,
    slideId: SLIDE,
    revision: 4,
    origin: 'https://x.test',
    dispatch: vi.fn(() => Promise.resolve({})),
    ...extra,
  });

  const restricted = (extra: Partial<EditorAccess> = {}): EditorAccess => ({
    revision: 3,
    owner: {
      principalId: 'anon_11111111-1111-4111-8111-111111111111',
      label: 'Iridium 609',
      trust: 'label',
      kind: 'anonymous',
    },
    generalAccess: { mode: 'restricted', role: 'viewer' },
    grants: [],
    links: [],
    requests: [],
    via: 'owner',
    ...extra,
  });

  it('shows the draft sentence and no link rows before the first write', async () => {
    const fetchFn = vi.fn();
    vi.stubGlobal('fetch', fetchFn);
    const { state } = host(baseInput({ save: { state: 'unsaved', draft: true } }));
    const { container } = render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    expect(document.querySelector('[data-control="dialog.share.draft"]')?.textContent).toBe(
      DRAFT_SENTENCE,
    );
    expect(document.querySelector('[data-control="dialog.share.view"]')).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(container).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it('mints a row link on the first Copy link, copies the same address on the second, and carries present=1 on the Present row', async () => {
    const { texts } = clipboard();
    const dispatch = vi.fn((action: string, input: unknown) => {
      const { role, label } = input as { role: string; label: string };
      expect(action).toBe('share.createLink');
      const id = `lnk_${label.split(' ')[0]?.toLowerCase() ?? 'x'}`;
      return Promise.resolve({
        url: `https://x.test/s/${id}tokentokentokentok`,
        link: { id, role, label },
        record: { revision: 5 },
      });
    });
    const fetchFn = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            record: record(),
            role: 'owner',
            via: 'owner',
            capabilities: ['read', 'share', 'settings', 'publish', 'transfer'],
            authorize: 'enforce',
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchFn);
    const { state, say } = host(
      baseInput({
        dispatch: dispatch as unknown as EditorShellInput['dispatch'],
        /* the links table is drawn under Anyone with the link alone (docs/archive/rounds/POLISH.md item 96):
           under Restricted no link opens the presentation */
        access: restricted({ generalAccess: { mode: 'link' as const, role: 'viewer' as const } }),
        role: 'owner',
        capabilities: ['read', 'share', 'settings', 'publish', 'transfer'],
      }),
    );
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    /* the link rows live behind More (rank 3): the first stage holds the one address field */
    expect(document.querySelector('[data-control="dialog.share.links"]')).toBeNull();
    expect(document.querySelector('[data-control="dialog.share.address"]')).not.toBeNull();
    openMore();
    /* the three rows in order, with their role words, in the one links table (item 96) */
    const rows = [...document.querySelectorAll('[data-control="dialog.share.links"] > li')];
    expect(rows.map((row) => row.getAttribute('data-control'))).toEqual([
      'dialog.share.view',
      'dialog.share.present',
      'dialog.share.edit',
    ]);
    expect(rows[0]?.textContent).toContain('Viewer');
    expect(rows[2]?.textContent).toContain('Editor');
    expect(document.body.textContent).not.toContain('Read only');
    /* the first Copy link on the View row mints a viewer link and copies its address */
    fireEvent.click(document.querySelector('[data-control="dialog.share.view.copy"]')!);
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]?.[1]).toMatchObject({
      id: DECK,
      baseRevision: 3,
      role: 'viewer',
      label: 'View link',
    });
    expect(texts).toEqual(['https://x.test/s/lnk_viewtokentokentokentok']);
    expect(say).toHaveBeenCalledWith('Link copied');
    expect(readLinkUrls(DECK)).toEqual({
      lnk_view: 'https://x.test/s/lnk_viewtokentokentokentok',
    });
    /* the Edit row mints an editor link based on the revision the first write answered */
    fireEvent.click(document.querySelector('[data-control="dialog.share.edit.copy"]')!);
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls[1]?.[1]).toMatchObject({
      baseRevision: 5,
      role: 'editor',
      label: 'Edit link',
    });
    expect(texts[1]).toBe('https://x.test/s/lnk_edittokentokentokentok');
    /* the Present row: a viewer link whose address carries present=1 */
    fireEvent.click(document.querySelector('[data-control="dialog.share.present.copy"]')!);
    await flush();
    await flush();
    expect(dispatch.mock.calls[2]?.[1]).toMatchObject({ role: 'viewer', label: 'Present link' });
    expect(texts[2]).toBe('https://x.test/s/lnk_presenttokentokentokentok?present=1');
    /* the mode sentence names the deployment's mode, read from the route */
    expect(fetchFn).toHaveBeenCalledWith(
      '/api/access/' + encodeURIComponent(DECK),
      expect.anything(),
    );
    const mode = document.querySelector('[data-control="dialog.share.authorize"]');
    expect(mode?.getAttribute('data-mode')).toBe('enforce');
    expect(mode?.textContent).toBe(authorizeSentence('enforce'));
    vi.unstubAllGlobals();
  });

  it('copies the remembered address again once the record lists the row link, without a write', async () => {
    const { texts } = clipboard();
    rememberLinkUrl(DECK, 'lnk_view', 'https://x.test/s/rememberedtokentokento');
    const dispatch = vi.fn(() => Promise.resolve({}));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }))),
    );
    const { state } = host(
      baseInput({
        dispatch: dispatch as unknown as EditorShellInput['dispatch'],
        access: restricted({
          generalAccess: { mode: 'link' as const, role: 'viewer' as const },
          links: [
            {
              id: 'lnk_view',
              role: 'viewer',
              label: 'View link',
              createdAt: '2026-09-15T00:00:00Z',
              expiresAt: null,
              revokedAt: null,
            },
          ],
        }),
        role: 'owner',
        capabilities: ['read', 'share'],
      }),
    );
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    openMore();
    expect(
      document.querySelector('[data-control="dialog.share.view"]')?.getAttribute('data-minted'),
    ).toBe('1');
    fireEvent.click(document.querySelector('[data-control="dialog.share.view.copy"]')!);
    await flush();
    expect(dispatch).not.toHaveBeenCalled();
    expect(texts).toEqual(['https://x.test/s/rememberedtokentokento']);
    /* no mode sentence when the route refused: nothing is promised either way */
    expect(document.querySelector('[data-control="dialog.share.authorize"]')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('shows the plain addresses and the open sentence for a legacy deck, and the shadow sentence from the route', async () => {
    const { texts } = clipboard();
    const dispatch = vi.fn(() => Promise.resolve({}));
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              record: record({ owner: null, generalAccess: { mode: 'open', role: 'editor' } }),
              role: 'editor',
              via: 'open',
              capabilities: ['read', 'write'],
              authorize: 'shadow',
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    const { state } = host(
      baseInput({
        dispatch: dispatch as unknown as EditorShellInput['dispatch'],
        access: restricted({ owner: null, generalAccess: { mode: 'open', role: 'editor' } }),
        role: 'editor',
        capabilities: ['read', 'write'],
      }),
    );
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    /* the first stage names the legacy access and its sentence; the rows sit behind More */
    expect(document.querySelector('[data-control="dialog.share.legacy"]')).not.toBeNull();
    expect(
      document.querySelector('[data-control="dialog.share.accessSentence"]')?.textContent,
    ).toBe(LEGACY_SENTENCE);
    openMore();
    expect(document.querySelector('[data-control="dialog.share.open"]')?.textContent).toBe(
      LEGACY_SENTENCE,
    );
    fireEvent.click(document.querySelector('[data-control="dialog.share.view.copy"]')!);
    fireEvent.click(document.querySelector('[data-control="dialog.share.present.copy"]')!);
    fireEvent.click(document.querySelector('[data-control="dialog.share.edit.copy"]')!);
    await flush();
    expect(dispatch).not.toHaveBeenCalled();
    expect(texts).toEqual([
      `https://x.test/deck/${DECK}`,
      `https://x.test/deck/${DECK}?present=1`,
      `https://x.test/edit/${DECK}`,
    ]);
    const mode = document.querySelector('[data-control="dialog.share.authorize"]');
    expect(mode?.getAttribute('data-mode')).toBe('shadow');
    expect(mode?.textContent).toContain('not enforced');
    vi.unstubAllGlobals();
  });

  it('reads the record from the route when the page carries none, and retries a conflicting write once on the fresh revision', async () => {
    clipboard();
    let revision = 7;
    const fetchFn = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            record: record({ revision, generalAccess: { mode: 'link', role: 'viewer' } }),
            role: 'owner',
            via: 'owner',
            capabilities: ['read', 'share'],
            authorize: 'enforce',
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchFn);
    const dispatch = vi.fn((_action: string, input: unknown) => {
      const base = (input as { baseRevision: number }).baseRevision;
      if (base !== 9) {
        revision = 9;
        return Promise.reject(
          new Error(`the access record is at revision 9, not ${base}; re-read and retry`),
        );
      }
      return Promise.resolve({
        url: 'https://x.test/s/freshtokentokentokentok',
        link: { id: 'lnk_fresh' },
        record: { revision: 10 },
      });
    });
    const { state } = host(
      baseInput({
        dispatch: dispatch as unknown as EditorShellInput['dispatch'],
        save: { state: 'saved' },
      }),
    );
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    /* the loading state first, then the record from the route */
    expect(document.querySelector('[data-control="dialog.share.loading"]')).not.toBeNull();
    await flush();
    await flush();
    expect(document.querySelector('[data-control="dialog.share.loading"]')).toBeNull();
    expect(document.querySelector('[data-control="dialog.share.mode"]')).not.toBeNull();
    expect(
      document.querySelector('[data-control="dialog.share.mode"]')?.getAttribute('value'),
    ).toBe('link');
    openMore();
    expect(document.querySelector('[data-control="dialog.share.owner"]')).not.toBeNull();
    fireEvent.click(document.querySelector('[data-control="dialog.share.edit.copy"]')!);
    await flush();
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls[0]?.[1]).toMatchObject({ baseRevision: 7 });
    expect(dispatch.mock.calls[1]?.[1]).toMatchObject({ baseRevision: 9 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[data-control="dialog.share.error"]')?.textContent).toBe('');
    vi.unstubAllGlobals();
  });

  it('reopens on the record the last write answered: the same address without a write, and the next mint on the answered revision (C2-F2)', async () => {
    const { texts } = clipboard();
    const minted = record({
      revision: 4,
      generalAccess: { mode: 'link', role: 'viewer' },
      links: [
        {
          id: 'lnk_view',
          role: 'viewer',
          label: 'View link',
          createdAt: '2026-09-16T00:00:00Z',
          expiresAt: null,
          revokedAt: null,
        },
      ],
    });
    const dispatch = vi.fn((_action: string, input: unknown) => {
      const { label, baseRevision } = input as { label: string; baseRevision: number };
      const id = `lnk_${label.split(' ')[0]?.toLowerCase() ?? 'x'}`;
      return Promise.resolve({
        url: `https://x.test/s/${id}tokentokentokentok`,
        link: { id, role: 'viewer', label },
        // the whole record, as share.createLink answers it (apps/cli/src/records/access.ts)
        record: { ...minted, revision: baseRevision + 1, createdAt: '2026-09-16T00:00:00Z' },
      });
    });
    /* the route answers the record from before the mint: another instance's 5 s entry */
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              record: record(),
              role: 'owner',
              via: 'owner',
              capabilities: ['share'],
            }),
            { status: 200 },
          ),
        ),
      ),
    );
    const input = baseInput({
      dispatch: dispatch as unknown as EditorShellInput['dispatch'],
      access: restricted({ generalAccess: { mode: 'link' as const, role: 'viewer' as const } }),
      role: 'owner',
      capabilities: ['read', 'share'],
    });
    const first = render(
      <Host state={host(input).state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    openMore();
    fireEvent.click(document.querySelector('[data-control="dialog.share.view.copy"]')!);
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0]?.[1]).toMatchObject({ baseRevision: 3, label: 'View link' });
    expect(texts).toEqual(['https://x.test/s/lnk_viewtokentokentokentok']);
    expect(answeredAccess(DECK)?.revision).toBe(4);
    expect(answeredAccess(DECK)?.view?.links?.map((link) => link.id)).toEqual(['lnk_view']);
    /* Done closes the dialog; the next open mounts it anew over the page's record at revision 3 */
    first.unmount();
    render(
      <Host state={host(input).state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    openMore();
    /* the View row finds the link the last open minted and copies the same address, no write */
    fireEvent.click(document.querySelector('[data-control="dialog.share.view.copy"]')!);
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(texts[1]).toBe('https://x.test/s/lnk_viewtokentokentokentok');
    /* the Present row mints on the revision the last write answered, not the page's 3 */
    fireEvent.click(document.querySelector('[data-control="dialog.share.present.copy"]')!);
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(dispatch.mock.calls[1]?.[1]).toMatchObject({ baseRevision: 4, label: 'Present link' });
    expect(texts[2]).toBe('https://x.test/s/lnk_presenttokentokentokentok?present=1');
    expect(answeredAccess(DECK)?.revision).toBe(5);
    expect(document.querySelector('[data-control="dialog.share.error"]')?.textContent ?? '').toBe(
      '',
    );
    vi.unstubAllGlobals();
  });

  it('keeps the page standing on the newest record and notes a partial answer by its revision alone', () => {
    const page = restricted({ revision: 3, via: 'owner', claimable: false });
    const later = accessViewOfRecord(record({ revision: 6 }), { signedIn: false });
    expect(newestAccess(page, undefined, later)).toMatchObject({ revision: 6, via: 'owner' });
    expect(newestAccess(page, later, undefined)?.revision).toBe(6);
    expect(newestAccess(undefined, undefined)).toBeUndefined();
    expect(newestAccess(page, restricted({ revision: 2 }))).toBe(page);
    noteAnsweredAccess(DECK, { record: { revision: 8 } });
    expect(answeredAccess(DECK)).toEqual({ revision: 8 });
    noteAnsweredAccess(DECK, { record: { ...record({ revision: 7 }) } });
    expect(answeredAccess(DECK)?.revision).toBe(8);
    noteAnsweredAccess(DECK, { record: { ...record({ revision: 9 }) } });
    expect(answeredAccess(DECK)?.view?.revision).toBe(9);
    noteAnsweredAccess(DECK, null);
    noteAnsweredAccess(DECK, { record: { revision: -1 } });
    expect(answeredAccess(DECK)?.revision).toBe(9);
    forgetAnsweredAccess(DECK);
    expect(answeredAccess(DECK)).toBeNull();
  });

  it('shows the claim block with its sentence for a claimable legacy view, and the legacy row alone for an anonymous browser', async () => {
    /* the rule share.spec.ts's legacy row reads (SPEC-3 6.1; `share.claim` is a signed in
       principal's): `claimable` is set by the page for a signed in account on an unowned deck and
       the block follows it; an anonymous owner sees the legacy row and no block */
    const fetchFn = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ error: 'not_found' }), { status: 404 })),
    );
    vi.stubGlobal('fetch', fetchFn);
    const legacy = (extra: Partial<EditorAccess> = {}): EditorAccess => ({
      revision: 0,
      owner: null,
      generalAccess: { mode: 'open', role: 'editor' },
      via: 'open',
      ...extra,
    });
    const anonymous = host(
      baseInput({ access: legacy(), role: 'editor', save: { state: 'saved' } }),
    );
    const first = render(
      <Host state={anonymous.state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    expect(document.querySelector('[data-control="dialog.share.legacy"]')?.textContent).toContain(
      'Anyone with the address can view (legacy)',
    );
    expect(document.querySelector('[data-control="dialog.share.claim"]')).toBeNull();
    first.unmount();

    const signedIn = host(
      baseInput({
        access: legacy({ claimable: true }),
        role: 'editor',
        save: { state: 'saved' },
        account: {
          principal: {
            principalId: 'usr_22222222-2222-4222-8222-222222222222',
            label: 'Maya Chen',
            trust: 'verified',
            kind: 'account',
          },
          signedIn: true,
          signInAvailable: true,
        },
      }),
    );
    render(
      <Host state={signedIn.state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    const claim = document.querySelector('[data-control="dialog.share.claim"]');
    expect(claim?.textContent).toContain('This presentation has no owner yet');
    expect(
      (document.querySelector('[data-control="dialog.share.claim.button"]') as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    vi.unstubAllGlobals();
  });

  it('reads the owner row from a resolved view with the badge or the guest word, and the email line for a sharer alone (people round)', async () => {
    const owner = {
      principalId: 'usr_owner',
      label: 'Cobalt 512',
      name: 'Ada Lovelace',
      trust: 'verified' as const,
      kind: 'account' as const,
    };
    const typed = {
      principalId: 'anon_maya',
      label: 'Titanium 471',
      name: 'Maya',
      trust: 'guest' as const,
      kind: 'anonymous' as const,
    };
    const grants = [
      {
        principal: typed,
        email: 'maya@example.test',
        role: 'editor' as const,
        invitedAt: '2026-09-10T00:00:00Z',
        acceptedAt: '2026-09-10T00:00:00Z',
        expiresAt: null,
        status: 'active' as const,
      },
    ];
    const asSharer = host(
      baseInput({
        access: restricted({ owner, grants, via: 'grant' }),
        capabilities: ['read', 'share'],
        presence: { others: [], self: undefined },
      }),
    );
    render(
      <Host state={asSharer.state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    const ownerRow = document.querySelector<HTMLElement>('[data-control="dialog.share.owner"]');
    expect(ownerRow?.querySelector('.ts-share-row-name')?.textContent).toContain('Ada Lovelace');
    expect(ownerRow?.querySelector('.ts-trust-mark')?.getAttribute('aria-label')).toBe('signed in');
    expect(ownerRow?.querySelector('.ts-chip')?.getAttribute('aria-label')).toBe(
      'Ada Lovelace, signed in',
    );
    const grantRow = document.querySelector<HTMLElement>('[data-control^="dialog.share.grant."]');
    expect(grantRow?.querySelector('.ts-share-row-name')?.textContent).toContain('Maya');
    expect(grantRow?.querySelector('.ts-share-row-trust')?.textContent).toContain('guest');
    expect(grantRow?.querySelector('.ts-share-row-name')?.getAttribute('title')).toBeNull();
    const email = grantRow?.querySelector<HTMLElement>('[data-control="dialog.share.row.0.email"]');
    expect(email?.textContent).toBe('maya@example.test');
    expect(email?.classList.contains('ts-share-row-email')).toBe(true);
    cleanup();
    /* a reader without share sees the same rows and no address */
    const asReader = host(
      baseInput({
        access: restricted({ owner, grants, via: 'link' }),
        capabilities: ['read'],
        presence: { others: [], self: undefined },
      }),
    );
    render(
      <Host state={asReader.state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    const readerGrant = document.querySelector<HTMLElement>(
      '[data-control^="dialog.share.grant."]',
    );
    expect(readerGrant?.querySelector('.ts-share-row-email')).toBeNull();
    expect(readerGrant?.querySelector('.ts-share-row-name')?.getAttribute('title')).toBeNull();
    /* the owner reading the dialog reads You on the row through the one own identity (3.11) */
    cleanup();
    const asOwner = host(
      baseInput({
        access: restricted({ owner, grants, via: 'owner' }),
        capabilities: ['read', 'share'],
        account: { principal: owner, signedIn: true, signInAvailable: true },
      }),
    );
    render(
      <Host state={asOwner.state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    expect(
      document.querySelector('[data-control="dialog.share.owner"] .ts-share-row-name')?.textContent,
    ).toContain('You');
  });

  it("names the person of a row's role change by address or by principal, the shape the action accepts (DROPDOWNS.md 8.2)", async () => {
    const dispatch = vi.fn((_action: string, _input: Record<string, unknown>) =>
      Promise.resolve({}),
    );
    const grants = [
      {
        email: 'lee@example.test',
        role: 'viewer' as const,
        invitedAt: '2026-09-10T00:00:00Z',
        expiresAt: null,
        status: 'pending' as const,
      },
      {
        principal: {
          principalId: 'usr_maya',
          label: 'Titanium 471',
          name: 'Maya',
          trust: 'verified' as const,
          kind: 'account' as const,
        },
        role: 'editor' as const,
        invitedAt: '2026-09-10T00:00:00Z',
        acceptedAt: '2026-09-10T00:00:00Z',
        expiresAt: null,
        status: 'active' as const,
      },
    ];
    const { state } = host(
      baseInput({
        dispatch: dispatch as unknown as EditorShellInput['dispatch'],
        access: restricted({ grants }),
        capabilities: ['read', 'share'],
      }),
    );
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    chooseOption('dialog.share.grant.lee@example.test.role', 'commenter');
    await flush();
    chooseOption('dialog.share.grant.usr_maya.role', 'viewer');
    await flush();
    expect(dispatch.mock.calls.map(([action, input]) => [action, input.who, input.role])).toEqual([
      ['share.setRole', { email: 'lee@example.test' }, 'commenter'],
      ['share.setRole', { principalId: 'usr_maya' }, 'viewer'],
    ]);
  });

  it('maps a fetched record through the identities map when one is given, else to the label the id gives (people round)', () => {
    const resolved = {
      principalId: 'usr_owner',
      label: 'Cobalt 512',
      name: 'Ada Lovelace',
      trust: 'verified' as const,
      kind: 'account' as const,
      email: 'ada@example.test',
    };
    const view = accessViewOfRecord(record({ owner: 'usr_owner' }), {
      signedIn: true,
      identities: { usr_owner: resolved },
    });
    expect(view.owner).toBe(resolved);
    const bare = accessViewOfRecord(record({ owner: 'usr_owner' }), { signedIn: true });
    expect(bare.owner?.name).toBeUndefined();
    expect(bare.owner?.trust).toBe('verified');
    expect(bare.owner?.label.length).toBeGreaterThan(0);
  });
});

// The product round (docs/archive/rounds/PRODUCT.md section 2 ranks 3 and 4; the rows share.dialog.one-link,
// share.dialog.slideshow-checkbox, share.dialog.more-row and share.dialog.you-label): the first
// stage holds the access select, its sentence, one address field with one Copy link and the show
// checkbox; the rest sits behind More; the own row reads You.
describe('the two stages of the Share dialog (product round)', () => {
  const baseInput = (extra: Partial<EditorShellInput> = {}): EditorShellInput => ({
    deckId: DECK,
    document: doc,
    slideId: 'content-rule',
    revision: 3,
    origin: 'https://x.test',
    dispatch: vi.fn(() => Promise.resolve({})),
    save: { state: 'saved' },
    ...extra,
  });
  const restricted = (extra: Partial<EditorAccess> = {}): EditorAccess => ({
    ...accessViewOfRecord(record({ revision: 3 }), { signedIn: false, via: 'owner' }),
    ...extra,
  });

  it('names what each access does in one sentence, with no instruction after it', () => {
    /* docs/archive/rounds/POLISH.md items 78 and 96: one statement per access, the same on every deployment */
    expect(accessSentence('link', 'editor', 'shadow')).toBe(
      'Anyone with the link can open and edit this presentation',
    );
    expect(accessSentence('link', 'editor', 'shadow')).not.toContain('Pick Viewer');
    expect(accessSentence('link', 'viewer', 'shadow')).toBe(
      'Anyone with the link can open it and cannot change it',
    );
    expect(accessSentence('restricted', 'viewer', 'shadow', true)).toBe(
      'Only you can open this presentation',
    );
    expect(accessSentence('restricted', 'viewer', 'enforce', true)).toBe(
      'Only you can open this presentation',
    );
    expect(accessSentence('restricted', 'viewer', 'enforce')).toBe(
      'Only people with access can open this presentation',
    );
    expect(accessSentence('open', 'editor', undefined)).toBe(LEGACY_SENTENCE);
  });

  it('says "Only you" under Restricted to the owner of a deck no person and no live link opens, and to nobody else', () => {
    /* post-deploy review: an edit link's holder read "Only you can open this presentation" on a
       deck with three live links and a pending invite */
    const bare: EditorAccess = {
      revision: 1,
      generalAccess: { mode: 'restricted', role: 'viewer' },
      grants: [],
      links: [],
    };
    expect(opensAlone(true, bare)).toBe(true);
    expect(opensAlone(false, bare)).toBe(false);
    expect(opensAlone(true, undefined)).toBe(false);
    const linked: EditorAccess = {
      ...bare,
      links: [
        {
          id: 'l1',
          role: 'editor',
          createdAt: '2026-10-01T00:00:00.000Z',
          expiresAt: null,
          revokedAt: null,
        },
      ],
    };
    expect(opensAlone(true, linked)).toBe(false);
    const revoked: EditorAccess = {
      ...bare,
      links: [
        {
          id: 'l1',
          role: 'editor',
          createdAt: '2026-10-01T00:00:00.000Z',
          expiresAt: null,
          revokedAt: '2026-10-02T00:00:00.000Z',
        },
      ],
    };
    expect(opensAlone(true, revoked)).toBe(true);
    const invited: EditorAccess = {
      ...bare,
      grants: [
        {
          email: 'someone@example.com',
          role: 'viewer',
          invitedAt: '2026-10-01T00:00:00.000Z',
          expiresAt: null,
          status: 'pending',
        },
      ],
    };
    expect(opensAlone(true, invited)).toBe(false);
  });

  it('shows the address for the selected access, copies the field, swaps it for the present link and keeps the rest behind More', async () => {
    const { texts } = clipboard();
    const dispatch = vi.fn(() => Promise.resolve({}));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }))),
    );
    const owner = 'anon_11111111-1111-4111-8111-111111111111';
    const { state } = host(
      baseInput({
        dispatch: dispatch as unknown as EditorShellInput['dispatch'],
        access: restricted({
          generalAccess: { mode: 'link', role: 'editor' },
          linkUrl: 'https://x.test/s/generaltokentokentokentok',
        }),
        role: 'owner',
        capabilities: ['read', 'share', 'settings'],
        account: {
          principal: { principalId: owner, label: 'Ink 100', trust: 'label', kind: 'anonymous' },
          signedIn: false,
          signInAvailable: false,
        },
      }),
    );
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    const address = document.querySelector<HTMLInputElement>(
      '[data-control="dialog.share.address"]',
    );
    expect(address?.readOnly).toBe(true);
    expect(address?.value).toBe('https://x.test/s/generaltokentokentokentok');
    expect(
      document.querySelector('[data-control="dialog.share.linkRole"]')?.getAttribute('value'),
    ).toBe('editor');
    expect(
      document.querySelector('[data-control="dialog.share.accessSentence"]')?.textContent,
    ).toBe('Anyone with the link can open and edit this presentation');
    /* one Copy link in the first stage, and it copies the field */
    expect(document.querySelectorAll('[data-control$=".copy"]')).toHaveLength(1);
    fireEvent.click(document.querySelector('[data-control="dialog.share.copy"]')!);
    await flush();
    expect(texts).toEqual(['https://x.test/s/generaltokentokentokentok']);
    expect(dispatch).not.toHaveBeenCalled();
    /* Open as a slideshow swaps the field for the present link and back */
    fireEvent.click(document.querySelector('[data-control="dialog.share.slideshow"]')!);
    expect(address?.value).toBe('https://x.test/s/generaltokentokentokentok?present=1');
    fireEvent.click(document.querySelector('[data-control="dialog.share.slideshow"]')!);
    expect(address?.value).toBe('https://x.test/s/generaltokentokentokentok');
    /* the invite row, the link rows and the gear wait behind More, which reads Settings once open */
    expect(document.querySelector('[data-control="dialog.share.emails"]')).toBeNull();
    expect(document.querySelector('[data-control="dialog.share.links"]')).toBeNull();
    expect(document.querySelector('[data-control="dialog.share.footer"]')).toBeNull();
    const more = document.querySelector('[data-control="dialog.share.more"]');
    expect(more?.textContent).toContain('More');
    openMore();
    expect(more?.textContent).toContain('Settings');
    expect(document.querySelector('[data-control="dialog.share.emails"]')).not.toBeNull();
    expect(document.querySelector('[data-control="dialog.share.links"]')).not.toBeNull();
    expect(document.querySelector('[data-control="dialog.share.gear"]')).not.toBeNull();
    /* the own row reads You (rank 4) */
    expect(document.querySelector('[data-control="dialog.share.owner"]')?.textContent).toContain(
      'You',
    );
    vi.unstubAllGlobals();
  });

  /* the display name is the title row plate's question (docs/NEXT.md 4.1.3 item 17; the row
     share.dialog.ruled-rows): the first Share on a browser with no name opens the dialog with no
     prompt, where the people round's band asked at the head of its body */
  const anonymous = (
    setName: (name: string) => Promise<unknown>,
    extra: Partial<NonNullable<EditorShellInput['account']>> = {},
  ): EditorShellInput =>
    baseInput({
      access: restricted(),
      role: 'owner',
      capabilities: ['read', 'share'],
      account: {
        principal: {
          principalId: 'anon_11111111-1111-4111-8111-111111111111',
          label: 'Ink 100',
          trust: 'label',
          kind: 'anonymous',
        },
        signedIn: false,
        signInAvailable: false,
        setName,
        ...extra,
      },
    });
  const notFound = () =>
    vi.fn(() => Promise.resolve(new Response('{"error":"not_found"}', { status: 404 })));

  it('opens without a name prompt for a browser with no display name, on the record and while it loads', async () => {
    const setName = vi.fn(() => Promise.resolve(undefined));
    vi.stubGlobal('fetch', notFound());
    const { state } = host(anonymous(setName));
    const first = render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    expect(document.querySelector('[data-control="dialog.share"]')).not.toBeNull();
    expect(document.querySelector('[data-control="dialog.namePrompt"]')).toBeNull();
    expect(setName).not.toHaveBeenCalled();
    first.unmount();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    const loading = host({ ...anonymous(setName), access: undefined, role: undefined });
    render(
      <Host state={loading.state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    expect(document.querySelector('[data-control="dialog.share"]')).not.toBeNull();
    expect(document.querySelector('[data-control="dialog.namePrompt"]')).toBeNull();
    vi.unstubAllGlobals();
  });

  /* the general link minted by the mode change (the realtime round's fix round 2, build/r1.md
   R1-R4g; the row share.dialog.grant-email-line): `share.setGeneralAccess` answers the record and
   the address, never the link, and the dialog kept the address in state alone, so after a reload
   the owner's field was empty and Copy link rotated the link already sent */
  const general = {
    id: 'lnk_general',
    role: 'viewer' as const,
    label: 'Anyone with the link',
    createdAt: '2026-10-02T00:00:00Z',
    expiresAt: null,
    revokedAt: null,
  };

  it('finds the newest live general link of a record', () => {
    expect(generalLinkIdOf([])).toBeNull();
    expect(
      generalLinkIdOf([
        { ...general, id: 'lnk_old', createdAt: '2026-10-01T00:00:00Z' },
        general,
        { ...general, id: 'lnk_dead', createdAt: '2026-10-03T00:00:00Z', revokedAt: 'x' },
        { ...general, id: 'lnk_view', label: 'View link', createdAt: '2026-10-04T00:00:00Z' },
      ]),
    ).toBe('lnk_general');
  });

  it('remembers it under the link the answer names, so the next open of the dialog shows it', async () => {
    const url = 'https://x.test/s/generalminttokentokentok';
    const answered = record({
      revision: 4,
      generalAccess: { mode: 'link', role: 'viewer' },
      links: [general],
    });
    const dispatch = vi.fn(() => Promise.resolve({ record: answered, url }));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }))),
    );
    const input = baseInput({
      dispatch: dispatch as unknown as EditorShellInput['dispatch'],
      access: accessViewOfRecord(record({ revision: 3 }), { signedIn: false, via: 'owner' }),
      role: 'owner',
      capabilities: ['read', 'share', 'settings'],
    });
    render(
      <Host state={host(input).state}>
        <ShareDialog />
      </Host>,
    );
    await flush();
    expect(document.querySelector('[data-control="dialog.share.mode"]')).not.toBeNull();
    chooseOption('dialog.share.mode', 'link');
    await flush();
    await flush();
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(readLinkUrls(DECK)).toEqual({ lnk_general: url });
    vi.unstubAllGlobals();
  });
});

// The focus after a choice (the keyboard verifier's pass 1 on the dropdown round, findings 1 and
// 6): a field disabled while its write ran dropped the focus to the page body, where the editor's
// keys acted on the slide behind the dialog; the expiry field unmounted after its choice with the
// focus on it; and Add expiration chosen with Tab lost the field the choice drew.
describe('the focus after a choice in the Share dialog (dropdown round, keyboard verifier)', () => {
  const lee = {
    email: 'lee@example.test',
    role: 'viewer' as const,
    invitedAt: '2026-09-10T00:00:00Z',
    expiresAt: null,
    status: 'pending' as const,
  };
  const leeRole = 'dialog.share.grant.lee@example.test.role';

  /** A write that answers when the test says so. */
  function writes() {
    const pending: Array<(value: unknown) => void> = [];
    const dispatch = vi.fn(
      (_action: string, _input: Record<string, unknown>) =>
        new Promise<unknown>((resolve) => {
          pending.push(resolve);
        }),
    );
    const answer = async (value: unknown = {}) => {
      await act(async () => {
        pending.shift()?.(value);
        await Promise.resolve();
      });
      await flush();
    };
    return { dispatch, answer };
  }

  function open(access: EditorAccess, dispatch: ReturnType<typeof writes>['dispatch']) {
    const input: EditorShellInput = {
      deckId: DECK,
      document: doc,
      slideId: SLIDE,
      revision: 4,
      origin: 'https://x.test',
      dispatch: dispatch as unknown as EditorShellInput['dispatch'],
      access,
      role: 'owner',
      capabilities: ['read', 'share', 'settings'],
    };
    render(
      <Host state={host(input).state}>
        <ShareDialog />
      </Host>,
    );
  }

  const owned = (extra: Partial<AccessRecordJson> = {}): EditorAccess =>
    accessViewOfRecord(record({ revision: 3, ...extra }), { signedIn: false, via: 'owner' });
  const trigger = (control: string) =>
    document.querySelector<HTMLButtonElement>(`[data-control="${control}"][role="combobox"]`);
  const keys = (element: HTMLElement, ...names: string[]) => {
    for (const name of names) fireEvent.keyDown(element, { key: name });
  };

  it('keeps the focus on General access and on the link role through the write each choice starts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }))),
    );
    const { dispatch, answer } = writes();
    open(owned(), dispatch);
    await flush();
    const mode = trigger('dialog.share.mode')!;
    act(() => mode.focus());
    keys(mode, 'ArrowDown', 'ArrowDown', 'Enter');
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['share.setGeneralAccess']);
    /* the write runs: the field keeps the focus, marked aria-disabled, with no disabled attribute */
    expect(document.activeElement).toBe(mode);
    expect(mode.disabled).toBe(false);
    expect(mode.getAttribute('aria-disabled')).toBe('true');
    await answer({
      record: record({ revision: 4, generalAccess: { mode: 'link', role: 'viewer' } }),
    });
    expect(document.activeElement).toBe(mode);
    expect(mode.hasAttribute('aria-disabled')).toBe(false);
    /* the link role the answer drew: the same through its own write */
    const linkRole = trigger('dialog.share.linkRole')!;
    expect(linkRole).not.toBeNull();
    act(() => linkRole.focus());
    keys(linkRole, 'ArrowDown', 'End', 'Enter');
    expect(dispatch).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(linkRole);
    expect(linkRole.disabled).toBe(false);
    await answer();
    expect(document.activeElement).toBe(linkRole);
    vi.unstubAllGlobals();
  });

  it('keeps the expiry field open and focused when Add expiration is chosen with Tab, and gives the focus back to the role field after the expiry', async () => {
    const { dispatch, answer } = writes();
    open({ ...owned(), grants: [lee] }, dispatch);
    await flush();
    const role = trigger(leeRole)!;
    act(() => role.focus());
    /* Viewer, Commenter, Editor, then Add expiration and Remove access */
    keys(role, 'ArrowDown', 'End', 'ArrowUp');
    expect(fireEvent.keyDown(role, { key: 'Tab' })).toBe(false);
    const expiry = trigger('dialog.share.grant.lee@example.test.expiry');
    expect(expiry).not.toBeNull();
    expect(document.activeElement).toBe(expiry);
    expect(dispatch).not.toHaveBeenCalled();
    /* the expiry by the keyboard: the field leaves, the role field takes the focus and keeps it */
    keys(expiry!, 'ArrowDown', 'ArrowDown', 'Enter');
    expect(trigger('dialog.share.grant.lee@example.test.expiry')).toBeNull();
    expect(dispatch.mock.calls.map(([action, input]) => [action, input.who])).toEqual([
      ['share.setExpiry', { email: 'lee@example.test' }],
    ]);
    expect(document.activeElement).toBe(trigger(leeRole));
    expect(trigger(leeRole)?.disabled).toBe(false);
    expect(trigger(leeRole)?.getAttribute('aria-disabled')).toBe('true');
    await answer();
    expect(document.activeElement).toBe(trigger(leeRole));
  });

  const leeRemove = 'dialog.share.grant.lee@example.test.remove';

  /**
   * Remove access from the role field by the keyboard: the confirm opens with the focus on Cancel
   * and writes nothing (the Glyphfield port, PLAN.md wave 1 item 6: ConfirmDialog replaced
   * window.confirm); its Remove Access closes it, gives the focus back to the role field and then
   * starts the write.
   */
  function removeLee(role: HTMLElement, dispatch: ReturnType<typeof writes>['dispatch']): void {
    keys(role, 'ArrowDown', 'End', 'Enter');
    const confirm = document.querySelector<HTMLElement>(`[data-control="${leeRemove}"]`);
    expect(confirm?.getAttribute('role')).toBe('alertdialog');
    expect(confirm?.querySelector('h2')?.textContent).toBe('Remove access for lee@example.test?');
    expect(document.activeElement).toBe(
      document.querySelector(`[data-control="${leeRemove}.cancel"]`),
    );
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector<HTMLElement>(`[data-control="${leeRemove}.ok"]`)!);
    expect(document.querySelector(`[data-control="${leeRemove}"]`)).toBeNull();
  }

  it('asks before Remove access: Cancel and Escape keep the person and give the focus back to the role field', async () => {
    const { dispatch } = writes();
    open({ ...owned(), grants: [lee] }, dispatch);
    await flush();
    const role = trigger(leeRole)!;
    act(() => role.focus());
    keys(role, 'ArrowDown', 'End', 'Enter');
    const cancel = document.querySelector<HTMLElement>(`[data-control="${leeRemove}.cancel"]`)!;
    expect(document.activeElement).toBe(cancel);
    /* Enter on the focused Cancel is the browser's click on it */
    fireEvent.keyDown(cancel, { key: 'Enter' });
    fireEvent.click(cancel);
    expect(document.querySelector(`[data-control="${leeRemove}"]`)).toBeNull();
    expect(document.activeElement).toBe(trigger(leeRole));
    keys(trigger(leeRole)!, 'ArrowDown', 'End', 'Enter');
    fireEvent.keyDown(document.querySelector(`[data-control="${leeRemove}"]`)!, {
      key: 'Escape',
    });
    expect(document.querySelector(`[data-control="${leeRemove}"]`)).toBeNull();
    /* the Share card stays open behind it */
    expect(document.querySelector('[data-control="dialog.share"]')).not.toBeNull();
    expect(document.activeElement).toBe(trigger(leeRole));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('gives the focus to the control at the row place after Remove access takes the row away', async () => {
    const { dispatch, answer } = writes();
    /* the browser blurs a focused control as it leaves the document (Chrome: focusout with no
       related target); jsdom sends nothing, so the removal sends it here */
    const removeChild = Node.prototype.removeChild;
    Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
      const active = document.activeElement;
      if (active !== null && child.contains(active))
        active.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      return removeChild.call(this, child) as T;
    };
    try {
      open({ ...owned(), grants: [lee] }, dispatch);
      await flush();
      const card = document.querySelector<HTMLElement>('[data-control="dialog.share"]')!;
      const role = trigger(leeRole)!;
      act(() => role.focus());
      const place = focusableIn(card).indexOf(role);
      expect(place).toBeGreaterThan(0);
      removeLee(role, dispatch);
      expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['share.remove']);
      expect(document.activeElement).toBe(role);
      await answer({ record: record({ revision: 4 }) });
      /* the card checks in a task of its own, after the focus move has ended (final pass 2, F1) */
      await nextTask();
      expect(trigger(leeRole)).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
      expect(card.contains(document.activeElement)).toBe(true);
      /* the control that stood after the row: More (final pass 3, F1: never by the old index) */
      expect(document.activeElement).toBe(
        document.querySelector('[data-control="dialog.share.more"]'),
      );
    } finally {
      Node.prototype.removeChild = removeChild;
    }
  });

  /* the final pass 1, finding 2: Firefox sends no focusout as the row leaves, and the focus stayed
     on the body; jsdom sends none either, so the removal here is Firefox's */
  it('gives the focus to the control at the row place after Remove access when the browser sends no focusout (Firefox)', async () => {
    const { dispatch, answer } = writes();
    open({ ...owned(), grants: [lee] }, dispatch);
    await flush();
    const card = document.querySelector<HTMLElement>('[data-control="dialog.share"]')!;
    const role = trigger(leeRole)!;
    act(() => role.focus());
    const place = focusableIn(card).indexOf(role);
    expect(place).toBeGreaterThan(0);
    removeLee(role, dispatch);
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['share.remove']);
    await answer({ record: record({ revision: 4 }) });
    await nextTask();
    expect(trigger(leeRole)).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(card.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(
      document.querySelector('[data-control="dialog.share.more"]'),
    );
  });

  /* the final pass 1, finding 4: the role field read "Add expiration" as its value while the
     expiry field beside it was open, so a screen reader did not read the person's role */
  it("keeps the person's role as the role field's value while the expiry field is open", async () => {
    const { dispatch } = writes();
    open({ ...owned(), grants: [lee] }, dispatch);
    await flush();
    const role = trigger(leeRole)!;
    act(() => role.focus());
    keys(role, 'ArrowDown', 'End', 'ArrowUp', 'Enter');
    expect(trigger('dialog.share.grant.lee@example.test.expiry')).not.toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
    const now = trigger(leeRole)!;
    expect(now.textContent).toContain('Viewer');
    expect(now.textContent).not.toContain('Add expiration');
    const listId = now.getAttribute('aria-controls')!;
    const chosen = document
      .getElementById(listId)
      ?.querySelector('[role="option"][aria-selected="true"]');
    expect(chosen?.textContent).toContain('Viewer');
  });

  /* the final pass 2, F1: the card's focus check ran in the gap of a focus move whenever the
     control losing the focus changed the card, and the browser dropped the person's move: Shift+Tab
     from the expiry field reached Settings, a click into Add people by email from the expiry field
     or from a field whose write ran left the address field empty. browserMove makes the gap. */
  const expiryOf = 'dialog.share.grant.lee@example.test.expiry';
  const emailsField = () =>
    document.querySelector<HTMLInputElement>('[data-control="dialog.share.emails"]');

  /** Opens Settings and the expiry field of lee's row, with the focus on the expiry field. */
  async function expiring(dispatch: ReturnType<typeof writes>['dispatch']) {
    open({ ...owned(), grants: [lee] }, dispatch);
    await flush();
    openMore();
    const role = trigger(leeRole)!;
    act(() => role.focus());
    keys(role, 'ArrowDown', 'End', 'ArrowUp', 'Enter');
    const expiry = trigger(expiryOf)!;
    expect(expiry).not.toBeNull();
    act(() => expiry.focus());
    return expiry;
  }

  it('lets Shift+Tab from the expiry field reach the role field above it', async () => {
    const { dispatch } = writes();
    const expiry = await expiring(dispatch);
    const taken = await browserMove(expiry, trigger(leeRole)!);
    expect(taken).toEqual([]);
    expect(trigger(expiryOf)).toBeNull();
    expect(document.activeElement).toBe(trigger(leeRole));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('lets a click from the expiry field into Add people by email keep the address typed', async () => {
    const { dispatch } = writes();
    const expiry = await expiring(dispatch);
    const emails = emailsField()!;
    const taken = await browserMove(expiry, emails);
    expect(taken).toEqual([]);
    expect(document.activeElement).toBe(emails);
    fireEvent.change(emails, { target: { value: 'pat@example.test' } });
    await nextTask();
    expect(emails.value).toBe('pat@example.test');
    expect(document.activeElement).toBe(emails);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('lets a click into Add people by email leave a role field and General access while their writes run', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }))),
    );
    try {
      const { dispatch, answer } = writes();
      open({ ...owned(), grants: [lee] }, dispatch);
      await flush();
      openMore();
      const emails = emailsField()!;
      /* a person's role chosen with the pointer: the field keeps the focus through the write */
      const role = trigger(leeRole)!;
      act(() => role.focus());
      chooseOption(leeRole, 'commenter');
      expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['share.setRole']);
      expect(document.activeElement).toBe(role);
      expect(role.getAttribute('aria-disabled')).toBe('true');
      const first = await browserMove(role, emails);
      expect(first).toEqual([]);
      expect(role.disabled).toBe(true);
      expect(document.activeElement).toBe(emails);
      fireEvent.change(emails, { target: { value: 'lost words' } });
      await answer();
      await nextTask();
      expect(document.activeElement).toBe(emails);
      expect(emails.value).toBe('lost words');
      /* General access the same */
      const mode = trigger('dialog.share.mode')!;
      act(() => mode.focus());
      chooseOption('dialog.share.mode', 'link');
      expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
        'share.setRole',
        'share.setGeneralAccess',
      ]);
      expect(document.activeElement).toBe(mode);
      const second = await browserMove(mode, emails);
      expect(second).toEqual([]);
      expect(document.activeElement).toBe(emails);
      await answer({
        record: record({ revision: 5, generalAccess: { mode: 'link', role: 'viewer' } }),
      });
      await nextTask();
      expect(document.activeElement).toBe(emails);
      expect(emails.value).toBe('lost words');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('lets Shift+Tab right after a choice by Enter go back while the write runs', async () => {
    const { dispatch, answer } = writes();
    open({ ...owned(), grants: [lee] }, dispatch);
    await flush();
    openMore();
    const card = document.querySelector<HTMLElement>('[data-control="dialog.share"]')!;
    const role = trigger(leeRole)!;
    act(() => role.focus());
    keys(role, 'ArrowDown', 'ArrowDown', 'Enter');
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['share.setRole']);
    /* the browser's Shift+Tab goes to the control before the field among those the write left
       enabled */
    const list = focusableIn(card);
    const back = list[list.indexOf(role) - 1]!;
    expect(back).toBeDefined();
    const taken = await browserMove(role, back);
    expect(taken).toEqual([]);
    expect(document.activeElement).toBe(back);
    await answer();
    await nextTask();
    expect(document.activeElement).toBe(back);
  });
});

/* The keyboard verifier's final pass 3 on the dropdown round, F1 (Chromium and Firefox): a Share
   control that took the disabled attribute for its own write dropped the focus, and the card gave
   it to the control at the old index of the list the write had shrunk. A Permissions box toggled
   with Space left the focus on Done and the next Space closed the dialog; Rotate landed on Done;
   Approve on the Permissions button below the body's visible part; Send on Publish to the web;
   Publish in Publish to the web on the Link tab. focusFixup drops the focus from a control that
   takes the attribute, as a browser does, and each write is held 1.5 s while the focus is read
   every 25 ms. */
describe('the focus through a Share write (final pass 3, F1)', () => {
  const HOLD_MS = 1500;
  let stop: () => void = () => undefined;
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  });

  /** A write that answers when the test says so. */
  function writes() {
    const pending: Array<(value: unknown) => void> = [];
    const dispatch = vi.fn(
      (_action: string, _input: Record<string, unknown>) =>
        new Promise<unknown>((resolve) => {
          pending.push(resolve);
        }),
    );
    const answer = async (value: unknown = {}) => {
      await act(async () => {
        pending.shift()?.(value);
        await Promise.resolve();
      });
      await flush();
      await nextTask();
    };
    return { dispatch, answer };
  }

  function shellOf(access: EditorAccess, dispatch: ReturnType<typeof writes>['dispatch']) {
    const input: EditorShellInput = {
      deckId: DECK,
      document: doc,
      slideId: SLIDE,
      revision: 4,
      origin: 'https://x.test',
      dispatch: dispatch as unknown as EditorShellInput['dispatch'],
      access,
      role: 'owner',
      capabilities: ['read', 'share', 'settings', 'publish'],
    };
    return host(input).state;
  }

  function open(access: EditorAccess, dispatch: ReturnType<typeof writes>['dispatch']) {
    const state = shellOf(access, dispatch);
    render(
      <Host state={state}>
        <ShareDialog />
      </Host>,
    );
    return state;
  }

  const owned = (extra: Partial<AccessRecordJson> = {}): EditorAccess =>
    accessViewOfRecord(record({ revision: 3, ...extra }), { signedIn: false, via: 'owner' });
  const at = (control: string) =>
    document.querySelector<HTMLElement>(`[data-control="${control}"]`);
  /** The readings that are Done, Close or the page body: the places the focus must never reach. */
  const lost = (seen: string[], dialog = 'dialog.share') =>
    seen.filter(
      (each) => each === `${dialog}.done` || each === `${dialog}.close` || each === 'BODY',
    );
  /** Records each element scrollIntoView ran on, with its options. */
  function scrolls() {
    const scrolled: Array<{ control: string | null; options: unknown }> = [];
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: function (this: HTMLElement, options: unknown) {
        scrolled.push({ control: this.getAttribute('data-control'), options });
      },
    });
    return scrolled;
  }

  it('keeps the focus on a Permissions box through its write: Space twice writes once and the dialog stays open on the box', async () => {
    stop = focusFixup();
    const { dispatch, answer } = writes();
    const state = open(owned(), dispatch);
    await flush();
    openMore();
    fireEvent.click(at('dialog.share.gear')!);
    const settings = { ...record().settings! };
    let revision = 3;
    for (const key of ['editorsCanShare', 'viewersCanDownload'] as const) {
      const control = `dialog.share.settings.${key}`;
      const box = at(control) as HTMLInputElement;
      expect(box.checked).toBe(true);
      act(() => box.focus());
      /* Space on a check box is its click; the second comes while the write runs */
      fireEvent.click(box);
      fireEvent.click(box);
      expect(dispatch.mock.calls.at(-1)?.[0]).toBe('share.settings');
      expect(dispatch.mock.calls.at(-1)?.[1]).toMatchObject({ [key]: false });
      const seen = await focusDuring(HOLD_MS);
      expect(lost(seen)).toEqual([]);
      expect(new Set(seen)).toEqual(new Set([control]));
      expect(box.disabled).toBe(false);
      expect(box.getAttribute('aria-disabled')).toBe('true');
      settings[key] = false;
      revision += 1;
      await answer({ record: record({ revision, settings: { ...settings } }) });
      expect(document.activeElement).toBe(box);
      expect(box.checked).toBe(false);
      expect(box.hasAttribute('aria-disabled')).toBe(false);
    }
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      'share.settings',
      'share.settings',
    ]);
    expect(state.closeDialog).not.toHaveBeenCalled();
    expect(at('dialog.share')).not.toBeNull();
  });

  it('keeps the focus on Rotate through the rotation, on the same row though its link is new', async () => {
    stop = focusFixup();
    const { texts } = clipboard();
    const { dispatch, answer } = writes();
    const general = {
      id: 'lnk_old',
      role: 'viewer' as const,
      label: GENERAL_LINK_LABEL,
      createdAt: '2026-10-01T00:00:00Z',
      expiresAt: null,
      revokedAt: null,
    };
    const mode = { mode: 'link' as const, role: 'viewer' as const };
    open(owned({ generalAccess: mode, links: [general] }), dispatch);
    await flush();
    openMore();
    const rotate = at('dialog.share.link.lnk_old.rotate')!;
    act(() => rotate.focus());
    /* Enter on a button is its click */
    fireEvent.click(rotate);
    expect(dispatch.mock.calls.map(([action, input]) => [action, input.linkId])).toEqual([
      ['share.rotateLink', 'lnk_old'],
    ]);
    const seen = await focusDuring(HOLD_MS);
    expect(lost(seen)).toEqual([]);
    expect(new Set(seen)).toEqual(new Set(['dialog.share.link.lnk_old.rotate']));
    await answer({
      record: record({
        revision: 4,
        generalAccess: mode,
        links: [
          { ...general, revokedAt: '2026-10-09T00:00:00Z' },
          { ...general, id: 'lnk_new', createdAt: '2026-10-09T00:00:00Z' },
        ],
      }),
      link: { id: 'lnk_new' },
      url: 'https://x.test/l/fresh',
    });
    expect(document.activeElement).toBe(rotate);
    expect(rotate.getAttribute('data-control')).toBe('dialog.share.link.lnk_new.rotate');
    expect(texts).toEqual(['https://x.test/l/fresh']);
  });

  it('moves the focus from Approve to the next request, then to the first control of the section after the requests, in view', async () => {
    stop = focusFixup();
    const scrolled = scrolls();
    const { dispatch, answer } = writes();
    /* asked a day before the run: the dialog drops a request asked 30 days or more before now
       (REQUEST_PENDING_MS, packages/schema/src/access.ts), so a fixed date stops drawing both
       requests a month after it was written. The clock stays real because focusDuring loops on
       Date.now(), which vi.setSystemTime without fake timers would freeze. */
    const ana = {
      id: 'req_a',
      principalId: null,
      email: 'ana@example.test',
      role: 'editor' as const,
      askedAt: new Date(Date.now() - 86_400_000).toISOString(),
      respondedAt: null,
    };
    const ben = { ...ana, id: 'req_b', email: 'ben@example.test', role: 'commenter' as const };
    const grant = (email: string, role: 'editor' | 'commenter') => ({
      principalId: null,
      email,
      role,
      invitedAt: '2026-10-09T00:00:00Z',
      acceptedAt: null,
      expiresAt: null,
    });
    open(owned({ requests: [ana, ben] }), dispatch);
    await flush();
    openMore();
    fireEvent.click(at('dialog.share.review.toggle')!);
    const first = at('dialog.share.request.req_a.approve')!;
    act(() => first.focus());
    fireEvent.click(first);
    expect(dispatch.mock.calls.map(([action, input]) => [action, input.requestId])).toEqual([
      ['share.respond', 'req_a'],
    ]);
    const held = await focusDuring(HOLD_MS);
    expect(lost(held)).toEqual([]);
    expect(new Set(held)).toEqual(new Set(['dialog.share.request.req_a.approve']));
    await answer({
      record: record({
        revision: 4,
        requests: [{ ...ana, respondedAt: '2026-10-09T00:00:00Z' }, ben],
        grants: [grant('ana@example.test', 'editor')],
      }),
    });
    expect(at('dialog.share.request.req_a')).toBeNull();
    expect(document.activeElement).toBe(at('dialog.share.request.req_b.notify'));
    expect(scrolled).toEqual([
      {
        control: 'dialog.share.request.req_b.notify',
        options: { block: 'nearest', inline: 'nearest' },
      },
    ]);
    /* the last request: the focus goes to the first control after the requests, Add people */
    const second = at('dialog.share.request.req_b.approve')!;
    act(() => second.focus());
    fireEvent.click(second);
    const heldAgain = await focusDuring(HOLD_MS);
    expect(lost(heldAgain)).toEqual([]);
    await answer({
      record: record({
        revision: 5,
        requests: [
          { ...ana, respondedAt: '2026-10-09T00:00:00Z' },
          { ...ben, respondedAt: '2026-10-09T00:00:01Z' },
        ],
        grants: [grant('ana@example.test', 'editor'), grant('ben@example.test', 'commenter')],
      }),
    });
    expect(at('dialog.share.requests')).toBeNull();
    expect(document.activeElement).toBe(at('dialog.share.emails'));
    expect(scrolled.at(-1)).toEqual({
      control: 'dialog.share.emails',
      options: { block: 'nearest', inline: 'nearest' },
    });
  });

  it('keeps the focus on Send through the invitation and after the field empties', async () => {
    stop = focusFixup();
    const { dispatch, answer } = writes();
    open(owned(), dispatch);
    await flush();
    openMore();
    fireEvent.change(at('dialog.share.emails')!, { target: { value: 'pat@example.test' } });
    const send = at('dialog.share.send') as HTMLButtonElement;
    act(() => send.focus());
    /* Space on a button is its click */
    fireEvent.click(send);
    fireEvent.click(send);
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['share.invite']);
    const seen = await focusDuring(HOLD_MS);
    expect(lost(seen)).toEqual([]);
    expect(new Set(seen)).toEqual(new Set(['dialog.share.send']));
    await answer({
      record: record({
        revision: 4,
        grants: [
          {
            principalId: null,
            email: 'pat@example.test',
            role: 'viewer',
            invitedAt: '2026-10-09T00:00:00Z',
            acceptedAt: null,
            expiresAt: null,
          },
        ],
      }),
    });
    expect((at('dialog.share.emails') as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(send);
    /* the empty field disables Send; it keeps the focus as an unavailable button */
    expect(send.disabled).toBe(false);
    expect(send.getAttribute('aria-disabled')).toBe('true');
  });

  it('keeps the focus on Publish in Publish to the web through the write, on the same button reading Stop publishing', async () => {
    stop = focusFixup();
    const { dispatch, answer } = writes();
    const state = shellOf(owned(), dispatch);
    render(
      <Host state={state}>
        <PublishDialog />
      </Host>,
    );
    await flush();
    const publish = at('dialog.publish.publish') as HTMLButtonElement;
    act(() => publish.focus());
    fireEvent.click(publish);
    fireEvent.click(publish);
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual(['deck.publish']);
    const seen = await focusDuring(HOLD_MS);
    expect(lost(seen, 'dialog.publish')).toEqual([]);
    expect(new Set(seen)).toEqual(new Set(['dialog.publish.publish']));
    expect(publish.disabled).toBe(false);
    expect(publish.getAttribute('aria-disabled')).toBe('true');
    await answer({ url: `/deck/${DECK}?p=tok&present=1`, embed: `/embed/${DECK}?p=tok` });
    expect(document.activeElement).toBe(publish);
    expect(publish.getAttribute('data-control')).toBe('dialog.publish.stop');
    expect(publish.textContent).toBe('Stop publishing');
    expect(state.closeDialog).not.toHaveBeenCalled();
  });
});
