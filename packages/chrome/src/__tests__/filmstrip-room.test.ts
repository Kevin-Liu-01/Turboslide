import { describe, expect, it } from 'vitest';

import { roomShifts, slotDrop } from '../Filmstrip';
import type { FilmSlots } from '../Filmstrip';

/* four cards 80 px tall on a 92 px pitch, the column strip */
const column: FilmSlots = {
  axis: 'y',
  ids: ['a', 'b', 'c', 'd'],
  start: [14, 106, 198, 290],
  size: [80, 80, 80, 80],
};

describe('the filmstrip makes room while a card is dragged (docs/REBUILD.md 2.4 E5)', () => {
  it('reads the drop from the places measured at the start, the dragged card left out', () => {
    expect(slotDrop(column, ['a'], 20)).toEqual({ id: 'b', half: 'before' });
    expect(slotDrop(column, ['a'], 150)).toEqual({ id: 'c', half: 'before' });
    expect(slotDrop(column, ['a'], 250)).toEqual({ id: 'd', half: 'before' });
    expect(slotDrop(column, ['a'], 400)).toEqual({ id: 'd', half: 'after' });
    expect(slotDrop(column, ['a', 'b', 'c', 'd'], 100)).toBeNull();
  });

  it('moves each card to its place in the dropped order and leaves the others', () => {
    const order = ['a', 'b', 'c', 'd'];
    /* a dragged below c: b and c move up one pitch, a lands where c stood, d stays */
    const shifts = roomShifts(column, order, ['b', 'c', 'a', 'd']);
    expect(Object.fromEntries(shifts)).toEqual({ a: 184, b: -92, c: -92 });
    /* d dragged to the top: everything above it moves down one pitch */
    expect(Object.fromEntries(roomShifts(column, order, ['d', 'a', 'b', 'c']))).toEqual({
      d: -276,
      a: 92,
      b: 92,
      c: 92,
    });
  });

  it('moves nothing once the strip already shows the dropped order (the write landed)', () => {
    const next = ['b', 'c', 'a', 'd'];
    expect(roomShifts(column, next, next).size).toBe(0);
  });
});
