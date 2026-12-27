import { useLayoutEffect } from 'react';

import { rememberRoom, stampRoom } from '@turboslide/chrome/room';
import type { Room } from '@turboslide/chrome/room';

/**
 * Turns the window to the room of the slide on screen, and keeps the cover's for the next load of
 * the deck (room.ts ROOM_BOOT_STATEMENT). The effect runs again each time Next shows a page it had
 * hidden, so a return to the page returns to its room.
 */
export function useRoom(deckId: string, room: Room, cover: Room): void {
  const { h, c } = room;
  useLayoutEffect(() => stampRoom({ h, c }), [h, c]);
  const { h: coverH, c: coverC } = cover;
  useLayoutEffect(() => {
    rememberRoom(deckId, { h: coverH, c: coverC });
  }, [deckId, coverH, coverC]);
}
