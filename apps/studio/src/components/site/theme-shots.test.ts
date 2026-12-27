import { describe, expect, it } from 'vitest';

import { roomOfDeck, roomOfHex } from '@turboslide/chrome/deck-room';
import { THEME_RECORDS } from '@turboslide/theme/themes';

import { SITE_FACTS } from './facts';
import { SECTION_ROOMS, THEME_SHOTS } from './theme-shots';

// /home's themes: every theme of the product once, by its own name, each with the room the editor
// itself gives a deck in that theme.
describe('the theme shots', () => {
  const records = Object.values(THEME_RECORDS);

  it('show every theme once, by its name', () => {
    expect(THEME_SHOTS).toHaveLength(SITE_FACTS.themes);
    expect(Object.fromEntries(THEME_SHOTS.map((shot) => [shot.id, shot.name]))).toEqual(
      Object.fromEntries(records.map((record) => [record.id, record.name])),
    );
  });

  it('take the room the editor gives a deck in the theme', () => {
    for (const shot of THEME_SHOTS) {
      const record = records.find((each) => each.id === shot.id);
      if (record === undefined || shot.id === 'general-translation') continue;
      const room =
        shot.id === 'simple'
          ? roomOfHex(record.colors.light.accent)
          : roomOfDeck({ id: '', theme: shot.id, appearance: record.defaultAppearance });
      expect(shot.room, shot.id).toEqual(room);
    }
    expect(SECTION_ROOMS.northwind).toEqual(THEME_SHOTS.find((shot) => shot.id === 'swiss')?.room);
  });
});
