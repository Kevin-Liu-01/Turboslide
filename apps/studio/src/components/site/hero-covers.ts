import { attachHeroBox } from './frame-boxes';
import type { OnPress, OnTheme } from './frame-boxes';
import { roomOfSection } from './rooms';
import { HERO_COVERS } from './theme-shots';

/** How long the arriving slide covers the editor at most, when the editor never says it is themed. */
const LAND_CAP_MS = 2400;

/** Where a cover stands when `centre` is in the middle: 0 there, 1 to its right, -1 to its left. */
export function placeOf(index: number, centre: number, count = HERO_COVERS.length): number {
  const ahead = (((index - centre) % count) + count) % count;
  return ahead > count / 2 ? ahead - count : ahead;
}

/**
 * The hero's covers (HeroCovers.tsx draws them; docs/redesign/WASH.md 6): the live editor is the
 * cover in the middle, and the same presentation in the other themes stands beside it, the way
 * the deck list shows its decks. Pressing a cover turns the row: the cover comes to the middle as
 * its slide, the page takes its room at once, the editor under it takes its theme (`theme`), and
 * the slide then settles onto the slide on the editor's stage and clears. A cover that leaves the
 * middle grows out of that slide again. The arrow keys turn the row too.
 *
 * `follow` is the other direction: when the deck takes a theme in the editor, from the Theme
 * panel, an undo or an agent, the row turns to it and nothing stands over the editor.
 *
 * A cover's place is its `data-at`; site.css moves it there with a transition, so a press during a
 * turn bends the turn. The middle cover carries `data-landed` while the editor shows.
 */
export function attachHeroCovers(
  rail: HTMLElement,
  theme: OnTheme,
): { follow: OnTheme; detach: () => void } {
  const section = rail.closest<HTMLElement>('section');
  const covers = [...rail.querySelectorAll<HTMLButtonElement>('.site-cover')];
  const placeNow = (cover: HTMLElement): number => Number(cover.dataset.at);
  let centre = covers.findIndex((cover) => placeNow(cover) === 0);
  /* the theme the middle waits for, while its slide stands over the editor */
  let landing: string | null = null;
  let cap: number | undefined;

  /** The pictures of the covers in sight and of the next ones, which carry no `src` until then. */
  const fetchNear = (reach: number): void => {
    for (const cover of covers) {
      const picture = cover.querySelector('img');
      const src = picture?.dataset.src;
      if (picture === null || src === undefined || Math.abs(placeNow(cover)) > reach) continue;
      delete picture.dataset.src;
      picture.src = src;
    }
  };
  /** Tells the stylesheet where the slide on the editor's stage stands, from the row's middle. */
  const measure = (): void => {
    const frame = rail.querySelector<HTMLIFrameElement>('iframe');
    const slide = frame?.contentDocument?.querySelector('.pt-stagewrap .ts-stage');
    if (slide === null || slide === undefined) return;
    const rect = slide.getBoundingClientRect();
    if (rect.width === 0) return;
    const { offsetWidth: width, offsetHeight: height } = rail;
    rail.style.setProperty('--slide-x', `${rect.left + rect.width / 2 - width / 2}px`);
    rail.style.setProperty('--slide-y', `${rect.top + rect.height / 2 - height / 2}px`);
    rail.style.setProperty('--slide-s', String(rect.width / width));
  };
  const land = (): void => {
    window.clearTimeout(cap);
    landing = null;
    measure();
    const middle = covers[centre];
    if (middle !== undefined) middle.dataset.landed = '';
  };
  const turnTo = (index: number, quiet: boolean): void => {
    if (index === centre || covers[index] === undefined) return;
    measure();
    centre = index;
    covers.forEach((cover, i) => {
      const at = placeOf(i, centre, covers.length);
      cover.dataset.at = String(at);
      cover.tabIndex = Math.abs(at) === 1 ? 0 : -1;
      cover.setAttribute('aria-pressed', String(at === 0));
      if (at !== 0 || !quiet) delete cover.dataset.landed;
    });
    fetchNear(2);
    if (quiet) land();
  };

  const choose = (index: number): void => {
    const cover = covers[index];
    const id = cover?.dataset.theme;
    if (cover === undefined || id === undefined || index === centre) return;
    turnTo(index, false);
    const room = roomOfSection(cover);
    if (section !== null && room !== null) {
      section.dataset.roomC = String(room.c);
      section.dataset.roomH = String(room.h);
    }
    landing = id;
    window.clearTimeout(cap);
    theme(id);
    /* a frame that is still loading keeps the slide up; the cap is for one that is there */
    if (rail.querySelector('[data-hero-box][data-state="done"]') !== null)
      cap = window.setTimeout(land, LAND_CAP_MS);
  };

  const follow: OnTheme = (id) => {
    if (id === landing) {
      land();
      return;
    }
    /* the editor answers for a cover that was already left again */
    if (landing !== null) return;
    turnTo(
      covers.findIndex((cover) => cover.dataset.theme === id),
      true,
    );
  };

  const coverOf = (target: EventTarget | null): number =>
    target instanceof Element
      ? covers.indexOf(target.closest('.site-cover') as HTMLButtonElement)
      : -1;
  /** Turns by one, with the focus on the cover that took the pressed one's place. */
  const step = (by: -1 | 1, focus: boolean): void => {
    choose((centre + by + covers.length) % covers.length);
    if (focus)
      covers[(centre + by + covers.length) % covers.length]?.focus({ preventScroll: true });
  };
  const onClick = (event: MouseEvent): void => {
    const cover = covers[coverOf(event.target)];
    if (cover === undefined) return;
    const at = placeNow(cover);
    if (Math.abs(at) === 1) step(at === 1 ? 1 : -1, document.activeElement === cover);
    else choose(covers.indexOf(cover));
  };
  const onKey = (event: KeyboardEvent): void => {
    if (coverOf(event.target) < 0) return;
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (by === 0) return;
    event.preventDefault();
    step(by, true);
  };
  /* the pictures one turn away are fetched as a pointer or the focus comes to the row */
  const near = (): void => fetchNear(2);
  rail.addEventListener('click', onClick);
  rail.addEventListener('keydown', onKey);
  rail.addEventListener('pointerover', near, { once: true });
  rail.addEventListener('focusin', near, { once: true });
  return {
    follow,
    detach: () => {
      window.clearTimeout(cap);
      rail.removeEventListener('click', onClick);
      rail.removeEventListener('keydown', onKey);
      rail.removeEventListener('pointerover', near);
      rail.removeEventListener('focusin', near);
    },
  };
}

/**
 * The hero's row and the live editor in it, each hearing the other: the covers ask the editor for
 * a theme, and the editor tells the covers the theme its deck took. `press` is the title's.
 */
export function attachHero(rail: HTMLElement): { press: OnPress; detach: () => void } {
  const box = rail.querySelector<HTMLElement>('[data-hero-box]');
  if (box === null) return { press: () => undefined, detach: () => undefined };
  const hero = attachHeroBox(box, (theme) => covers.follow(theme));
  const covers = attachHeroCovers(rail, hero.theme);
  return {
    press: hero.press,
    detach: () => {
      covers.detach();
      hero.detach();
    },
  };
}
