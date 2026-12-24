import { PREFERENCES_BOOT_STATEMENT } from '@turboslide/chrome/chrome-preferences';
import { LOOK_BOOT_STATEMENT } from '@turboslide/chrome/look';
import { ROOM_BOOT_STATEMENT } from '@turboslide/chrome/room';
import { SITE } from '@turboslide/theme/brand/site';

import { ANALYTICS_BOOT_SCRIPT } from './analytics';
import { HOME_VIEW_BOOT_STATEMENT } from './decks-home-cookie';

// The inline scripts of the document's head (SPEC 3.4), in the order the root layout writes them
// (app/layout.tsx). They carry no nonce: the root layout is part of every prerendered shell, and a
// shell carries none (docs/REBUILD.md 4.3 item 13). The proxy admits each one by its sha256 instead
// (`BOOT_SCRIPT_HASHES`), so this module holds the exact text both sides read. It imports nothing
// that runs in a browser, so the proxy and the layout share it.

/**
 * zod's jitless flag for the browser (packages/schema/src/jitless.ts says why): written before any
 * chunk evaluates a schema. The App Router gives no module a guaranteed first place in the client
 * graph, so the flag is an inline statement of the head, as the theme is.
 */
export const ZOD_JITLESS_BOOT_SCRIPT =
  '(globalThis.__zod_globalConfig||(globalThis.__zod_globalConfig={})).jitless=true;';

/**
 * The theme boot script of the product round (docs/archive/rounds/PRODUCT.md 3.1.1; audit-interface 12): the
 * stored `gt-theme`, then the deck's older `gt-deck-theme`, then on a first visit the operating
 * system's appearance through `prefers-color-scheme`, dark only when the system says dark, so a
 * seller on a light office display opens a light home page and a light editor the way Google
 * Slides, Keynote and Pitch open. The stored choice wins on every visit after the first (View >
 * Appearance and the Light and Dark buttons of /home write the key). The viewer package's
 * `THEME_BOOT_SCRIPT`, which defaulted to dark, stays for the deck document (deck/parts/head.html
 * carries its own copy); the studio's document uses this one. Its second statement stamps
 * Tools > Preferences > Reduce motion and Show tooltips from the editor's stored settings
 * (`ts-editor-settings`; the Glyphfield port, PLAN.md wave 1 item 7, chrome-preferences.ts), so
 * tokens.css zeroes the chrome's durations and the tooltip manager shows no plate before first
 * paint on every route. Its third stamps Customize's look (`ts-look`; docs/redesign/WASH.md 8), and
 * its fourth the room of the deck in the address (room.ts), so no page changes colour as it loads,
 * and its last the view the deck list was left in (decks-home-cookie.ts).
 */
export const APPEARANCE_BOOT_SCRIPT = `try{var t=localStorage.getItem('gt-theme');if(t!=='light'&&t!=='dark')t=localStorage.getItem('gt-deck-theme');if(t!=='light'&&t!=='dark')t=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t)}catch(e){document.documentElement.setAttribute('data-theme','light')}${PREFERENCES_BOOT_STATEMENT}${LOOK_BOOT_STATEMENT}${ROOM_BOOT_STATEMENT}${HOME_VIEW_BOOT_STATEMENT}`;

/**
 * The shell geometry boot script (gslides-parity SPEC-3 9.2 D1, D4, D6; research-3 05 3.3): runs
 * in the head before first paint beside the theme boot script and stamps the saved geometry the
 * viewer shell would otherwise apply in a mount effect (`gt-shell-sb`, `gt-shell-density`,
 * `gt-shell-mode:deck:<id>` in localStorage; `?present=1` in the address) on `<html>` as
 * `data-boot-sb`, `data-boot-density`, `data-boot-mode` and `data-boot-present`, so the chrome's
 * CSS carries the unsettled frame (`.pt-viewer:not([data-settled])`, ViewerShell.css) and a saved
 * closed list or outline density moves nothing at hydration. Attributes only; the React state
 * still boots in its effect and stamps `data-settled` after it, so the server markup is unchanged.
 * A storage that refuses to answer (a private window) stamps nothing and the default frame stands.
 */
export const SHELL_BOOT_SCRIPT =
  "(function(){try{var d=document.documentElement,l=localStorage;var sb=l.getItem('gt-shell-sb');if(sb==='0'||sb==='1')d.setAttribute('data-boot-sb',sb);var de=l.getItem('gt-shell-density');if(de==='outline'||de==='thumbs')d.setAttribute('data-boot-density',de);var m=/^\\/(?:deck|embed|edit)\\/([^/?#]+)/.exec(location.pathname);if(m){var id=decodeURIComponent(m[1]);var mode=l.getItem('gt-shell-mode:deck:'+id);if(mode==='slide'||mode==='grid'||mode==='book')d.setAttribute('data-boot-mode',mode)}if(/[?&]present=1(?:&|$)/.test(location.search))d.setAttribute('data-boot-present','1')}catch(e){}})();";

/**
 * The `theme-color` statement (SPEC-4 1.6; R02 2.4): the meta carries the dark ground in the
 * server's HTML and this script, written after it, sets it to the stamped theme's ground before
 * first paint, so the browser's own bars follow the stored theme and not the operating system's.
 * `writeThemeColor` (@turboslide/viewer/theme-state) keeps it on the page's own ground after that.
 */
export const THEME_COLOR_BOOT_SCRIPT = `(function(){try{var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',document.documentElement.getAttribute('data-theme')==='light'?'${SITE.themeColor.light}':'${SITE.themeColor.dark}')}catch(e){}})();`;

/**
 * Reveals a streamed part on the next frame (docs/rebuild/lane-1.md, step 31). React 19.2's inline
 * runtime throttles the reveal of a server boundary: once the shell has painted a frame it records
 * the time in the global `$RT`, and `$RC` then holds each reveal until 300 ms after that frame. A
 * partially prerendered route sends its static shell first and its dynamic part a few milliseconds
 * later, so whenever the browser painted between the two (every load whose CSS and fonts were
 * cached) the page stayed blank for 300 ms: the warm loads of `/new`, `/deck`, `/edit` and
 * `/present` measured 450 to 600 ms against main's 150 to 220 ms. The statement pins `$RT` to
 * undefined, which `$RC` reads as no frame yet, so a reveal waits for the next frame alone, as on a
 * cold load. Boundaries that complete in one frame are still revealed together (`$RB`).
 */
export const REVEAL_BOOT_SCRIPT =
  "try{Object.defineProperty(window,'$RT',{configurable:false,get:function(){},set:function(){}})}catch(e){}";

/** Every inline script the root layout writes, in its order. */
export const BOOT_SCRIPTS: readonly string[] = [
  ZOD_JITLESS_BOOT_SCRIPT,
  REVEAL_BOOT_SCRIPT,
  APPEARANCE_BOOT_SCRIPT,
  SHELL_BOOT_SCRIPT,
  THEME_COLOR_BOOT_SCRIPT,
  ANALYTICS_BOOT_SCRIPT,
];
