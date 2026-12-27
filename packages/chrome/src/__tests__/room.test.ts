// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';

import { roomOfDeck, roomOfHex } from '../deck-room.ts';
import {
  DEFAULT_ROOM,
  ROOM_BOOT_STATEMENT,
  ROOM_HUES,
  ROOMS_STORAGE,
  knownRoom,
  rememberRoom,
  roomIndexOf,
  roomOfId,
  stampRoom,
  takeNewRoom,
} from '../room.ts';

const root = document.documentElement;

/** Runs the head's statement as the browser would at an address, and reads what it stamped. */
function boot(address: string): { h: number; c: number } | null {
  root.removeAttribute('style');
  window.history.replaceState(null, '', address);
  // the statement is a script of the document's head: this is how it runs there
  // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval
  new Function(ROOM_BOOT_STATEMENT)();
  const h = root.style.getPropertyValue('--ts-room-slide-h');
  const c = root.style.getPropertyValue('--ts-room-slide-c');
  return h === '' ? null : { h: Number(h), c: Number(c) };
}

beforeEach(() => {
  window.localStorage.clear();
  delete window.__tsNewRoom;
});

describe('the room before the first paint', () => {
  it('is the room the page stamps, for a deck seen before and one never seen', () => {
    for (const id of ['gt-brand', 'untitled-20261224-emmemmyumcngvtj3ak5xmjgdfi', 'a', 'z9'])
      for (const page of ['edit', 'deck', 'present', 'print', 'embed'])
        expect(boot(`/${page}/${id}?mode=grid`)).toEqual(knownRoom(id));
    rememberRoom('gt-brand', { h: 92, c: 0.18 });
    expect(boot('/edit/gt-brand')).toEqual({ h: 92, c: 0.18 });
    expect(knownRoom('gt-brand')).toEqual({ h: 92, c: 0.18 });
  });

  it('draws a hue for a new presentation and hands it to the draft once', () => {
    const room = boot('/new');
    const index = takeNewRoom();
    expect(index).not.toBeNull();
    expect(room).toEqual({ h: ROOM_HUES[index ?? 0], c: DEFAULT_ROOM.c });
    expect(takeNewRoom()).toBeNull();
  });

  it('is the deck opened last on the deck list, and the default elsewhere', () => {
    expect(boot('/decks')).toBeNull();
    rememberRoom('one', { h: 28, c: 0.12 });
    rememberRoom('two', { h: 200, c: 0.12 });
    rememberRoom('one', { h: 28, c: 0.12 });
    expect(boot('/decks')).toEqual({ h: 28, c: 0.12 });
    expect(boot('/decks/stack')).toEqual({ h: 28, c: 0.12 });
    expect(boot('/decks/trash')).toBeNull();
    expect(boot('/home')).toBeNull();
  });

  it('survives a storage that holds something else', () => {
    window.localStorage.setItem(ROOMS_STORAGE, 'not json');
    expect(boot('/edit/gt-brand')).toEqual(roomOfId('gt-brand'));
    window.localStorage.setItem(ROOMS_STORAGE, '{"gt-brand":["x",null]}');
    expect(boot('/edit/gt-brand')).toEqual(roomOfId('gt-brand'));
  });
});

describe('the room of a deck', () => {
  it('is its background when that is a colour', () => {
    const blue = roomOfDeck({
      id: 'a',
      theme: 'simple',
      appearance: 'light',
      background: '#1d3f8f',
    });
    expect(blue.h).toBeGreaterThan(250);
    expect(blue.h).toBeLessThan(275);
    expect(blue.c).toBeLessThanOrEqual(0.18);
  });

  it('is the hue of its id when nothing on it is coloured', () => {
    expect(roomOfHex('#ffffff')).toBeNull();
    expect(roomOfHex('#808080')).toBeNull();
    for (const id of ['a', 'b', 'gt-brand'])
      expect(
        roomOfDeck({ id, theme: 'simple', appearance: 'light', background: '#ffffff' }),
      ).toEqual({ h: ROOM_HUES[roomIndexOf(id)], c: DEFAULT_ROOM.c });
  });

  it('goes back to the default with none', () => {
    stampRoom({ h: 10, c: 0.1 });
    stampRoom(null);
    expect(root.style.getPropertyValue('--ts-room-slide-h')).toBe(String(DEFAULT_ROOM.h));
  });
});
