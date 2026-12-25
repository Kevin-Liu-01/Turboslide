// The words of a share link that does not open, for the page `/s/<token>` answers
// (server/link-exchange.ts) and the opening page (open-page.tsx).

export const LINK_REFUSED = 'You need access';
/** A dead link, in the words of a missing deck (SPEC-3 6.2, 6.8). */
export const NOT_AVAILABLE = 'This presentation is not available to you, or does not exist.';
/** A browser with cookies blocked cannot follow a share link (6.4). */
export const COOKIES_NEEDED =
  'This link needs cookies to open. Allow cookies for this site and open the link again, or sign in.';
