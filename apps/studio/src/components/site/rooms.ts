import { stampRoom } from '@turboslide/chrome/room';
import type { Room } from '@turboslide/chrome/room';

/**
 * The room of a site page (docs/redesign/WASH.md 2): the page is one ground in the colour of the
 * slide on screen. A section names the room of its slide in `data-room-h` and `data-room-c`, and
 * `data-room-lights="down"` for the slideshow's dark room. The server draws the first section's
 * room on the page's root, so the first paint has it.
 */

/** A section's room as its attributes. */
export function roomAttributes(room: Room): { 'data-room-h': number; 'data-room-c': number } {
  return { 'data-room-h': room.h, 'data-room-c': room.c };
}

/** The room a section names now, or null when it names none. */
export function roomOfSection(section: HTMLElement): Room | null {
  const h = Number(section.dataset.roomH);
  const c = Number(section.dataset.roomC);
  return section.dataset.roomH !== undefined && Number.isFinite(h) && Number.isFinite(c)
    ? { h, c }
    : null;
}

/**
 * Gives the page the room of the section that crosses the middle of the window, and follows that
 * section while its own room changes (a theme chosen in it, a live editor whose agent tries one).
 * The surfaces move to the new colour over `--pt-dur-room` (site.css), at once under reduced
 * motion.
 */
export function attachRooms(site: HTMLElement): () => void {
  const sections = [...site.querySelectorAll<HTMLElement>('section[data-room-h]')];
  if (sections.length === 0 || typeof IntersectionObserver === 'undefined') return () => undefined;
  let current: HTMLElement | null = null;
  const paint = (): void => {
    if (current === null) return;
    const room = roomOfSection(current);
    if (room === null) return;
    stampRoom(room, site);
    /* the document too, for what shows past the page's end as it is pulled */
    stampRoom(room);
    if (current.dataset.roomLights === 'down') site.dataset.lights = 'down';
    else delete site.dataset.lights;
  };
  /* the last section that starts above the middle, so a jump past a section still leaves its room */
  const middle = new IntersectionObserver(
    () => {
      const line = window.innerHeight / 2;
      const next = sections.filter((el) => el.getBoundingClientRect().top <= line).at(-1);
      if (next === undefined || next === current) return;
      current = next;
      paint();
    },
    { rootMargin: '-50% 0px -50% 0px' },
  );
  const changed = new MutationObserver((records) => {
    if (records.some((record) => record.target === current)) paint();
  });
  for (const section of sections) {
    middle.observe(section);
    changed.observe(section, { attributes: true, attributeFilter: ['data-room-h', 'data-room-c'] });
  }
  return () => {
    middle.disconnect();
    changed.disconnect();
  };
}

/**
 * Keeps a section and the live editor in it in one room. The editor stamps its deck's room on its
 * own root, and the section takes it, so the page changes as the agent changes the theme. A
 * section with `data-room-keep` is the other way round: the editor takes the section's hue, for a
 * slide whose colour is in its picture. A hue the visitor fixed in Customize wins over both.
 */
export function shareRoom(section: HTMLElement | null, frame: HTMLIFrameElement): () => void {
  const inner = frame.contentDocument?.documentElement;
  const room = section === null ? null : roomOfSection(section);
  if (section === null || room === null || inner === undefined) return () => undefined;
  if (section.dataset.roomKeep !== undefined) {
    if (inner.style.getPropertyValue('--ts-room-own-h') === '')
      inner.style.setProperty('--ts-room-own-h', String(room.h));
    return () => undefined;
  }
  const read = (): void => {
    const h = inner.style.getPropertyValue('--ts-room-slide-h').trim();
    const c = inner.style.getPropertyValue('--ts-room-slide-c').trim();
    if (h === '' || c === '') return;
    if (section.dataset.roomH !== h) section.dataset.roomH = h;
    if (section.dataset.roomC !== c) section.dataset.roomC = c;
  };
  if (inner.style.getPropertyValue('--ts-room-slide-h') === '') stampRoom(room, inner);
  read();
  const stamped = new MutationObserver(read);
  stamped.observe(inner, { attributes: true, attributeFilter: ['style'] });
  return () => stamped.disconnect();
}
