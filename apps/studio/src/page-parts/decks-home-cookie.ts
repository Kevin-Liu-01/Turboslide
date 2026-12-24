/**
 * The /decks page's saved view and sort (gslides-parity SPEC-3 9.2 L1; research-3 05 3.4 L1), a
 * plain module so the page's server part (app/(slides)/decks/page.tsx) reads the cookie with the
 * same parser the client part writes it with (decks-page.tsx).
 */

export type HomeSort = 'opened' | 'modified' | 'title';
/** `covers` puts one deck in the middle; `grid` and `list` lay all of them out */
export type HomeView = 'covers' | 'grid' | 'list';

export function isHomeView(value: unknown): value is HomeView {
  return value === 'covers' || value === 'grid' || value === 'list';
}

export type HomeSettings = { sort: HomeSort; view: HomeView };

/* covers is the default (docs/redesign/WASH.md 6); a view a person chose before stays theirs */
export const DEFAULT_SETTINGS: HomeSettings = { sort: 'opened', view: 'covers' };

/**
 * The saved view and sort as a cookie the server part reads: `ts-home=view:list;sort:title`, same
 * origin, one year, so the server renders the rows or the cards and the order the rep chose and
 * the first client render agrees with it (no reflow of the recent band after hydration).
 * localStorage stays the mirror. The `opened` order is this browser's history; the Recent cookie
 * of page-parts/recent.ts carries the newest twelve opens to the server, so the band paints in its
 * final order at first byte when the cookie is there and is hidden until mounted
 * (`data-pending`) when it is not (a browser that refuses cookies, or one whose record predates
 * round four).
 */
const HOME_COOKIE = 'ts-home';
const HOME_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

/** the same choice in localStorage, and the root's attribute the list's frame reads */
export const HOME_SETTINGS_KEY = 'turboslide:home';
const HOME_VIEW_ATTRIBUTE = 'data-home-view';

/** Tells the frame of the next listing which view it stands in for. */
export function stampHomeView(view: HomeView): void {
  document.documentElement.setAttribute(HOME_VIEW_ATTRIBUTE, view);
}

/**
 * The saved view on the root before the first paint, as a statement of the document's head: the
 * list's frame is part of the static shell, which no request shapes, so it holds a frame per view
 * and decks.css shows the one this attribute names.
 */
export const HOME_VIEW_BOOT_STATEMENT = `try{var hv=(JSON.parse(localStorage.getItem('${HOME_SETTINGS_KEY}')||'{}')||{}).view;document.documentElement.setAttribute('${HOME_VIEW_ATTRIBUTE}',hv==='grid'||hv==='list'?hv:'covers')}catch(e){}`;

export function parseHomeCookie(header: string | null | undefined): HomeSettings | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== HOME_COOKIE) continue;
    const value = decodeURIComponent(rest.join('='));
    const out: HomeSettings = { ...DEFAULT_SETTINGS };
    for (const field of value.split(';')) {
      const [key, raw] = field.split(':');
      if (key === 'view' && isHomeView(raw)) out.view = raw;
      if (key === 'sort' && (raw === 'opened' || raw === 'modified' || raw === 'title'))
        out.sort = raw;
    }
    return out;
  }
  return null;
}

export function homeCookieValue(settings: HomeSettings): string {
  return `${HOME_COOKIE}=${encodeURIComponent(`view:${settings.view};sort:${settings.sort}`)}; Path=/; Max-Age=${HOME_COOKIE_MAX_AGE_S}; SameSite=Lax`;
}
