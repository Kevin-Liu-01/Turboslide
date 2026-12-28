// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LINK_PANEL_ATTRIBUTE } from '@turboslide/chrome/look';
import { tokenHash } from '@turboslide/identity/access';
import { LINK_VIEW_FORMAT, linkMark } from '@turboslide/realtime/doors';

import {
  LINK_BOOT_SCRIPT,
  LINK_GLOBAL,
  LINK_SHOW_ID,
  LINK_STAGE_ID,
  LINK_STORAGE_KEY,
} from './link-boot';

// The first script of the page a share link opens in, run as the browser runs it: from its own
// element, with the Worker answering `fetch`.

const TOKEN = 'abcdefghijklmnop-_1234';
const ROOM = 'https://rooms.test';
const VIEW = {
  format: LINK_VIEW_FORMAT,
  title: 'Plan',
  room: { h: 48, c: 0.08 },
  html: '<div class="pt-frame"><div class="pt-sheet-stage"><div class="backdrop"></div>First words</div></div>',
};

/** The page's own window, where an inline script runs; Vitest's `window` is Node's global. */
const page = (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window;
const asked = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

async function run(room: string | null = ROOM): Promise<void> {
  const script = document.createElement('script');
  if (room !== null) script.dataset.room = room;
  script.textContent = LINK_BOOT_SCRIPT;
  document.body.append(script);
  await new Promise((done) => setTimeout(done, 0));
}

const visit = (address: string): void => history.replaceState({ held: 1 }, '', address);
const held = (): unknown => Reflect.get(page, LINK_GLOBAL);
const text = (id: string): string => document.getElementById(id)?.textContent ?? 'no box';

beforeEach(() => {
  sessionStorage.clear();
  Reflect.deleteProperty(page, LINK_GLOBAL);
  document.title = 'Turboslide';
  document.body.innerHTML = `<div id="${LINK_STAGE_ID}"></div><div id="${LINK_SHOW_ID}"></div>`;
  asked.mockReset().mockImplementation(() => Promise.resolve(Response.json(VIEW)));
  Reflect.set(page, 'fetch', asked);
  document.documentElement.removeAttribute(LINK_PANEL_ATTRIBUTE);
});

describe('the first script of an opening link', () => {
  it('takes the token out of the address and asks with it in the body alone', async () => {
    visit(`/open#${TOKEN}`);
    await run();
    expect(location.href).not.toContain(TOKEN);
    expect([location.pathname, location.search, location.hash]).toEqual(['/open', '', '']);
    expect(history.state).toEqual({ held: 1 });
    expect(asked).toHaveBeenCalledTimes(1);
    const [url, init] = asked.mock.calls[0] ?? ['', {}];
    expect(url).toBe(`${ROOM}/links/open`);
    expect(init).toMatchObject({ method: 'POST', body: TOKEN, credentials: 'omit' });
    expect(held()).toEqual({ token: TOKEN, present: false });
    expect(text(LINK_STAGE_ID)).toBe('First words');
    expect(text(LINK_SHOW_ID)).toBe('');
    expect(document.title).toBe('Plan, editor, Turboslide');
    const { style } = document.documentElement;
    expect(style.getPropertyValue('--ts-room-slide-h')).toBe('48');
    expect(style.getPropertyValue('--ts-room-slide-c')).toBe('0.08');
    expect(document.querySelector('.pt-sheet-stage > .backdrop')).not.toBeNull();
  });

  it('fills the page for a Present link, whichever side of the token its query is on', async () => {
    for (const address of [`/open?present=1#${TOKEN}`, `/open#${TOKEN}?present=1`]) {
      visit(address);
      await run();
      expect(held(), address).toEqual({ token: TOKEN, present: true });
      expect(location.pathname + location.search + location.hash).toBe('/open');
      expect(text(LINK_SHOW_ID)).toBe('First words');
      expect(text(LINK_STAGE_ID)).toBe('');
      expect(document.querySelector('.pt-frame.is-present > .backdrop')).not.toBeNull();
    }
  });

  it("says whether the slide stands beside the inspector, from the link's own mark", async () => {
    Object.defineProperty(page, 'crypto', { value: globalThis.crypto, configurable: true });
    const column = () => document.documentElement.getAttribute(LINK_PANEL_ATTRIBUTE);
    const mine = linkMark(tokenHash(TOKEN));
    for (const [edits, kept] of [
      [['00000000', mine], '1'],
      [['00000000', linkMark(tokenHash('another'))], '0'],
      [undefined, '0'],
    ] as const) {
      document.documentElement.removeAttribute(LINK_PANEL_ATTRIBUTE);
      asked.mockImplementation(() => Promise.resolve(Response.json({ ...VIEW, edits })));
      visit(`/open#${TOKEN}`);
      await run();
      await vi.waitFor(() => expect(column()).toBe(kept));
      expect(text(LINK_STAGE_ID)).toBe('First words');
    }
  });

  it('opens the same link after a reload, and another link in its place', async () => {
    visit(`/open#${TOKEN}`);
    await run();
    await run();
    expect(held()).toEqual({ token: TOKEN, present: false });
    expect(asked).toHaveBeenCalledTimes(2);
    const other = TOKEN.replace('a', 'b');
    visit(`/open#${other}`);
    await run();
    expect(held()).toEqual({ token: other, present: false });
  });

  it('asks nothing without a token, or without a Worker', async () => {
    for (const address of ['/open', '/open#short', `/open#${TOKEN}x`]) {
      visit(address);
      await run();
      expect(held(), address).toBeNull();
    }
    visit(`/open#${TOKEN}`);
    await run(null);
    expect(held()).toEqual({ token: TOKEN, present: false });
    expect(asked).not.toHaveBeenCalled();
  });

  it('leaves the skeleton for a dead link, another format and a lost connection', async () => {
    for (const answer of [
      () => Promise.resolve(new Response(null, { status: 204 })),
      () => Promise.resolve(new Response(null, { status: 404 })),
      () => Promise.resolve(Response.json({ ...VIEW, format: LINK_VIEW_FORMAT + 1 })),
      () => Promise.reject(new TypeError('no connection')),
    ]) {
      asked.mockImplementation(answer);
      visit(`/open#${TOKEN}`);
      await run();
      expect(text(LINK_STAGE_ID)).toBe('');
      expect(document.title).toBe('Turboslide');
    }
  });

  it('opens the link in a tab that may not store it', async () => {
    const refuse = vi
      .spyOn(Object.getPrototypeOf(page.sessionStorage) as Storage, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('refused', 'SecurityError');
      });
    visit(`/open#${TOKEN}`);
    await run();
    refuse.mockRestore();
    expect(sessionStorage.getItem(LINK_STORAGE_KEY)).toBeNull();
    expect(held()).toEqual({ token: TOKEN, present: false });
    expect(text(LINK_STAGE_ID)).toBe('First words');
  });
});
