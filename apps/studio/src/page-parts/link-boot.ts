import { LINK_PANEL_ATTRIBUTE } from '@turboslide/chrome/look';
import { LINK_VIEW_FORMAT } from '@turboslide/realtime/doors';

/**
 * The first script of the page a share link opens in (app/(slides)/open/page.tsx; docs/SPEED.md
 * "Decks shared by link"). It runs while the document is still arriving, long before the app's own
 * JavaScript: it takes the token out of the address, asks the realtime Worker for the deck's first
 * slide, turns the window to the slide's room and draws the slide where the editor's sheet will
 * stand. The page's client part then opens the deck itself (open-page.tsx).
 *
 * The view marks the links that let their holders edit (doors.ts `edits`). The script looks for this
 * link's own mark, the start of the token's SHA-256, and puts on the root whether the slide stands
 * beside the inspector's column (chrome look.ts `LINK_PANEL_ATTRIBUTE`).
 *
 * The token stays in this tab's `sessionStorage` until the deck is open, so a reload in between
 * works. It goes out in request bodies alone, because every address is logged. A tab whose storage
 * is refused opens the link all the same and loses it on a reload.
 *
 * The text is a constant the script policy names by its hash (server/csp-hashes.ts), so the
 * Worker's origin comes from the script's own `data-room`. It imports nothing that runs in a
 * browser.
 */

export const LINK_STORAGE_KEY = 'ts-link';
/** Where the script leaves the link for the page's client part. */
export const LINK_GLOBAL = '__tsLink';
/** The box of the first slide in the editor's skeleton, and the one a Present link fills. */
export const LINK_STAGE_ID = 'ts-link-stage';
export const LINK_SHOW_ID = 'ts-link-show';

export type FollowedLink = { token: string; present: boolean };

export const LINK_BOOT_SCRIPT = `(function(){var k='${LINK_STORAGE_KEY}',m=/^#([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/.exec(location.hash),l=null;if(m){l={token:m[1],present:/[?&]present=1(?![^&#])/.test(location.href)};try{sessionStorage.setItem(k,JSON.stringify(l))}catch(e){}}else{try{l=JSON.parse(sessionStorage.getItem(k))}catch(e){}}history.replaceState(history.state,'',location.pathname);window.${LINK_GLOBAL}=l;var room=document.currentScript.getAttribute('data-room');if(!l||!room)return;fetch(room+'/links/open',{method:'POST',body:l.token,credentials:'omit',referrerPolicy:'no-referrer'}).then(function(r){return r.status===200?r.json():null}).then(function(v){if(!v||v.format!==${LINK_VIEW_FORMAT})return;var draw=function(d){var a=d&&Array.from(new Uint8Array(d,0,4),function(x){return(x+256).toString(16).slice(1)}).join(''),b=document.getElementById(l.present?'${LINK_SHOW_ID}':'${LINK_STAGE_ID}');if(!b)return false;var s=document.documentElement.style;s.setProperty('--ts-room-slide-h',v.room.h);s.setProperty('--ts-room-slide-c',v.room.c);document.documentElement.setAttribute('${LINK_PANEL_ATTRIBUTE}',a&&v.edits.indexOf(a)>=0?'1':'0');b.innerHTML=v.html;if(l.present){var f=b.firstChild;f.classList.add('is-present');f.prepend(f.querySelector('.backdrop'));b.querySelector('.pt-sheet-stage').setAttribute('data-present','')}else document.title=v.title+', editor, Turboslide';return true},go=function(d){if(!draw(d))document.addEventListener('DOMContentLoaded',function(){draw(d)})},c=window.crypto&&crypto.subtle;if(l.present||!v.edits||!c)return go(null);return c.digest('SHA-256',new TextEncoder().encode(l.token)).then(go)}).catch(function(){})})();`;
