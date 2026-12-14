/**
 * The /decks page's saved view and sort (gslides-parity SPEC-3 9.2 L1; research-3 05 3.4 L1), a
 * plain module so the page's server part (app/(slides)/decks/page.tsx) reads the cookie with the
 * same parser the client part writes it with (decks-page.tsx).
 */

export type HomeSort = 'opened' | 'modified' | 'title';
export type HomeView = 'grid' | 'list';

export type HomeSettings = { sort: HomeSort; view: HomeView };

/* the ruled rows are the default view since Round 1 (docs/NEXT.md 4.1.3 item 10; DECK-GRAMMAR 39:
   lists are ruled rows); the cards stay one click away under Grid view */
export const DEFAULT_SETTINGS: HomeSettings = { sort: 'opened', view: 'list' };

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
export const HOME_COOKIE = 'ts-home';
const HOME_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

export function parseHomeCookie(header: string | null | undefined): HomeSettings | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== HOME_COOKIE) continue;
    const value = decodeURIComponent(rest.join('='));
    const out: HomeSettings = { ...DEFAULT_SETTINGS };
    for (const field of value.split(';')) {
      const [key, raw] = field.split(':');
      if (key === 'view' && (raw === 'grid' || raw === 'list')) out.view = raw;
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
