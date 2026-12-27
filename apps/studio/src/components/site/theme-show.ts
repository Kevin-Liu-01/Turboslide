import { motionReduced } from '@turboslide/viewer/reduce-motion';

import { roomOfSection } from './rooms';

/** How long each theme stands while the show plays by itself. */
const STAND_MS = 2600;

/**
 * The themes of /home (ThemeShow.tsx draws them): one slide in the nine themes. Pressing a small
 * slide draws the large one in that theme and gives the section, and so the page, its room
 * (rooms.ts). The nine are one tab stop, and the arrow keys, Home and End choose along them.
 *
 * Seen for the first time, the show goes through the nine once by itself and stops on the first.
 * A press, a key or the focus stops it for good, a pointer over it holds it, and it never starts
 * under reduced motion.
 */
export function attachThemeShow(show: HTMLElement): () => void {
  const section = show.closest<HTMLElement>('section') ?? show;
  const tiles = [...show.querySelectorAll<HTMLButtonElement>('.site-theme')];
  const slides = new Map(
    [...show.querySelectorAll<HTMLImageElement>('.site-theme-slide')].map((slide) => [
      slide.dataset.theme ?? '',
      slide,
    ]),
  );
  let wanted = '';
  const choose = (tile: HTMLButtonElement): void => {
    const id = tile.dataset.theme ?? '';
    const next = slides.get(id);
    if (next === undefined || id === wanted) return;
    wanted = id;
    for (const each of tiles) {
      each.setAttribute('aria-pressed', String(each === tile));
      each.tabIndex = each === tile ? 0 : -1;
    }
    const room = roomOfSection(tile);
    /* the new slide is drawn over the last one once its picture is ready, so no frame is empty */
    const land = (): void => {
      if (wanted !== id) return;
      for (const slide of slides.values()) {
        if (slide === next) slide.dataset.shown = 'now';
        else if (slide.dataset.shown === 'now') slide.dataset.shown = 'last';
        else delete slide.dataset.shown;
      }
      if (room === null) return;
      section.dataset.roomC = String(room.c);
      section.dataset.roomH = String(room.h);
    };
    next.loading = 'eager';
    next.decode().then(land, land);
  };

  let timer: number | undefined;
  let left = tiles.length;
  let held = false;
  let onScreen = false;
  const stop = (): void => {
    left = 0;
    window.clearTimeout(timer);
  };
  const arm = (): void => {
    window.clearTimeout(timer);
    if (left === 0 || held || !onScreen) return;
    timer = window.setTimeout(() => {
      left -= 1;
      const at = tiles.findIndex((tile) => tile.getAttribute('aria-pressed') === 'true');
      const next = tiles[(at + 1) % tiles.length];
      if (next !== undefined) choose(next);
      arm();
    }, STAND_MS);
  };
  const tileOf = (target: EventTarget | null): HTMLButtonElement | null =>
    target instanceof Element ? target.closest<HTMLButtonElement>('.site-theme') : null;
  const onClick = (event: MouseEvent): void => {
    const tile = tileOf(event.target);
    if (tile === null) return;
    stop();
    choose(tile);
  };
  const onKey = (event: KeyboardEvent): void => {
    const at = tiles.indexOf(tileOf(event.target) as HTMLButtonElement);
    const to = {
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      ArrowLeft: at - 1,
      ArrowUp: at - 1,
      Home: 0,
      End: tiles.length - 1,
    }[event.key];
    const next = to === undefined ? undefined : tiles.at(to % tiles.length);
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    stop();
    choose(next);
    next.focus();
  };
  const onOver = (event: PointerEvent): void => {
    held = event.type === 'pointerenter';
    arm();
  };
  show.addEventListener('click', onClick);
  show.addEventListener('keydown', onKey);
  show.addEventListener('focusin', stop);
  show.addEventListener('pointerenter', onOver);
  show.addEventListener('pointerleave', onOver);
  const seen =
    motionReduced() || typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(
          (entries) => {
            onScreen = entries.at(-1)?.isIntersecting === true;
            arm();
          },
          { threshold: 0.6 },
        );
  seen?.observe(show);
  return () => {
    stop();
    seen?.disconnect();
    show.removeEventListener('click', onClick);
    show.removeEventListener('keydown', onKey);
    show.removeEventListener('focusin', stop);
    show.removeEventListener('pointerenter', onOver);
    show.removeEventListener('pointerleave', onOver);
  };
}
