import { SELF, env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';

import { tokenHash } from '@turboslide/identity/access';
import {
  DOORS_CLOSED_HEADER,
  LINK_HOLD_MS,
  LINK_VIEW_MAX_AGE_MS,
} from '@turboslide/realtime/doors';

import { closeDoors, doorState, keepView, openDoor, redrawView } from '../src/doors.ts';
import { ORIGIN, call, fakeApp, uniqueDeck } from './lib.ts';

// The link doors (docs/SPEED.md "Decks shared by link"): a view answers a live link's token alone,
// and no order of closes, holds and late makers opens a door that a write closed.

const db = env.ACCOUNTS;
const NOW = Date.now();
const VIEW = '{"format":1,"title":"Plan","slides":2,"html":"<p>one</p>"}';

let count = 0;
/** A token no other test used, in the grammar of a share token. */
const newToken = (): string => `tokentokentoken${String((count += 1)).padStart(7, '0')}`;

const post = (path: string, body: unknown): Promise<Response> =>
  call(path, { method: 'POST', body: JSON.stringify(body) });

const open = (token: string, headers: Record<string, string> = {}): Promise<Response> =>
  SELF.fetch('https://rooms.test/links/open', { method: 'POST', body: token, headers });

async function keep(
  deck: string,
  token: string,
  options: { revision?: number; view?: string; expiresAt?: number | null; now?: number } = {},
): Promise<boolean> {
  const now = options.now ?? NOW;
  const state = await doorState(db, deck, now);
  if (state === null) throw new Error('no door tables');
  return keepView(
    db,
    deck,
    {
      gen: state.gen,
      revision: options.revision ?? 1,
      links: [{ hash: tokenHash(token), expiresAt: options.expiresAt ?? null }],
      view: options.view ?? VIEW,
    },
    now,
  );
}

describe('the link doors', () => {
  let deck = '';
  let token = '';
  beforeEach(() => {
    deck = uniqueDeck('door');
    token = newToken();
  });

  it('answers the view to the token alone, over the routes, and logs no token in an address', async () => {
    const state: { gen: number } = await (await post(`/links/decks/${deck}/begin`, {})).json();
    const kept = await post(`/links/decks/${deck}/keep`, {
      gen: state.gen,
      revision: 3,
      links: [{ hash: tokenHash(token), expiresAt: null }],
      view: VIEW,
    });
    expect(kept.status).toBe(200);
    const answered = await open(token, { origin: ORIGIN });
    expect(answered.status).toBe(200);
    expect(await answered.text()).toBe(VIEW);
    expect(answered.headers.get('cache-control')).toBe('no-store');
    expect(answered.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    for (const wrong of [newToken(), tokenHash(token), deck, '', 'x'.repeat(5000)])
      expect((await open(wrong)).status).toBe(204);
    /* the same words for a dead link and for no link */
    await closeDoors(db, deck, null);
    expect(await (await open(token)).text()).toBe(await (await open(newToken())).text());
  });

  it('refuses the app routes without the bearer and refuses a malformed body', async () => {
    for (const verb of ['begin', 'keep', 'redraw', 'close', 'lift'])
      expect(
        (
          await SELF.fetch(`https://rooms.test/links/decks/${deck}/${verb}`, {
            method: 'POST',
            body: '{}',
          })
        ).status,
      ).toBe(401);
    expect((await post(`/links/decks/${deck}/close`, {})).status).toBe(400);
    expect((await post(`/links/decks/${deck}/close`, { hold: 'x' })).status).toBe(400);
    expect(
      (await post(`/links/decks/${deck}/keep`, { gen: 1, revision: 1, view: VIEW, links: [] }))
        .status,
    ).toBe(400);
    expect((await post(`/links/decks/${deck}/other`, {})).status).toBe(404);
    expect((await post('/links/decks/Not_A_Slug/begin', {})).status).toBe(404);
  });

  it('a close ends the view, and a view begun before it is refused', async () => {
    expect(await keep(deck, token)).toBe(true);
    const before = await doorState(db, deck, NOW);
    const hold = crypto.randomUUID();
    expect((await post(`/links/decks/${deck}/close`, { hold })).status).toBe(200);
    expect(await openDoor(db, token, NOW)).toBeNull();
    const links = [{ hash: tokenHash(token), expiresAt: null }];
    const stale = { gen: before?.gen ?? 0, revision: 1, links, view: VIEW };
    expect(await keepView(db, deck, stale, NOW)).toBe(false);
    /* a maker that began under the hold read the record before the write landed */
    const during = await doorState(db, deck, Date.now());
    expect(during?.held).toBe(true);
    expect((await post(`/links/decks/${deck}/keep`, { ...stale, gen: during?.gen })).status).toBe(
      409,
    );
    expect(await openDoor(db, token, NOW)).toBeNull();
    /* the late maker of before the close is refused after the hold too */
    expect((await post(`/links/decks/${deck}/lift`, { hold })).status).toBe(200);
    expect(await keepView(db, deck, stale, Date.now())).toBe(false);
    expect(await openDoor(db, token, Date.now())).toBeNull();
    expect(await keep(deck, token, { now: Date.now() })).toBe(true);
    expect(await openDoor(db, token, Date.now())).toBe(VIEW);
  });

  it('two writes hold apart: the end of one does not open the door on the other', async () => {
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    await closeDoors(db, deck, first, NOW);
    await closeDoors(db, deck, second, NOW);
    await post(`/links/decks/${deck}/lift`, { hold: second });
    expect(await keep(deck, token)).toBe(false);
    await post(`/links/decks/${deck}/lift`, { hold: first });
    expect(await keep(deck, token)).toBe(true);
  });

  it('a hold nobody lifted ends by itself', async () => {
    await closeDoors(db, deck, crypto.randomUUID(), NOW);
    expect(await keep(deck, token, { now: NOW + LINK_HOLD_MS - 1 })).toBe(false);
    expect(await keep(deck, token, { now: NOW + LINK_HOLD_MS + 1 })).toBe(true);
  });

  it('a replaced link stops and its successor opens; another deck is not touched', async () => {
    const [other, otherToken, next] = [uniqueDeck('door'), newToken(), newToken()];
    await keep(deck, token);
    await keep(other, otherToken);
    /* a keep replaces the whole list of the deck's links */
    await keep(deck, next);
    expect(await openDoor(db, token, NOW)).toBeNull();
    expect(await openDoor(db, next, NOW)).toBe(VIEW);
    await closeDoors(db, deck, null, NOW);
    expect(await openDoor(db, next, NOW)).toBeNull();
    expect(await openDoor(db, otherToken, NOW)).toBe(VIEW);
  });

  it('refuses an expired link, a view past its age and one from before doorsFrom', async () => {
    await keep(deck, token, { expiresAt: NOW + 1000 });
    expect(await openDoor(db, token, NOW + 999)).toBe(VIEW);
    expect(await openDoor(db, token, NOW + 1000)).toBeNull();
    await keep(deck, token);
    expect(await openDoor(db, token, NOW + LINK_VIEW_MAX_AGE_MS - 1)).toBe(VIEW);
    expect(await openDoor(db, token, NOW + LINK_VIEW_MAX_AGE_MS)).toBeNull();
    expect((await post('/control/flags', { doorsFrom: String(NOW) })).status).toBe(200);
    expect(await openDoor(db, token, NOW)).toBeNull();
    await keep(deck, token, { now: NOW + 1 });
    expect(await openDoor(db, token, NOW + 1)).toBe(VIEW);
    await post('/control/flags', { doorsFrom: '0' });
  });

  it('answers nothing while realtime is off', async () => {
    await keep(deck, token);
    await post('/control/flags', { realtime: 'off' });
    expect((await open(token)).status).toBe(204);
    await post('/control/flags', { realtime: 'on' });
    expect((await open(token)).status).toBe(200);
  });

  it('an edit replaces the drawing, never with an older one, and opens no closed door', async () => {
    await keep(deck, token, { revision: 5 });
    await redrawView(db, deck, 7, 'seven');
    expect(await openDoor(db, token, NOW)).toBe('seven');
    await redrawView(db, deck, 6, 'six');
    expect(await openDoor(db, token, NOW)).toBe('seven');
    /* a maker that read revision 6 keeps the newer drawing and its links */
    await keep(deck, token, { revision: 6, view: 'six' });
    expect(await openDoor(db, token, NOW)).toBe('seven');
    /* an edit does not lengthen the time since access was read */
    expect((await doorState(db, deck, NOW))?.madeAt).toBe(NOW);
    await closeDoors(db, deck, null, NOW);
    await redrawView(db, deck, 9, 'nine');
    expect(await openDoor(db, token, NOW)).toBeNull();
    expect((await doorState(db, deck, NOW))?.revision).toBeNull();
  });

  it('closes when an app from before the doors changes access or removes the deck', async () => {
    fakeApp(deck);
    await keep(deck, token);
    await call(`/rooms/${deck}/access-changed`, {
      method: 'POST',
      body: '{}',
      headers: { [DOORS_CLOSED_HEADER]: '1' },
    });
    expect(await openDoor(db, token, NOW)).toBe(VIEW);
    await post(`/rooms/${deck}/access-changed`, {});
    expect(await openDoor(db, token, NOW)).toBeNull();
    await keep(deck, token);
    await post(`/rooms/${deck}/purge`, {});
    expect(await openDoor(db, token, NOW)).toBeNull();
  });

  it('without the tables a link has no view and a close is not refused', async () => {
    await db.batch(
      ['link_decks', 'link_doors', 'link_holds'].map((table) => db.prepare(`DROP TABLE ${table}`)),
    );
    expect((await open(token)).status).toBe(204);
    expect((await post(`/links/decks/${deck}/begin`, {})).status).toBe(503);
    expect((await post(`/links/decks/${deck}/close`, { hold: crypto.randomUUID() })).status).toBe(
      200,
    );
  });
});
