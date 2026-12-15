/**
 * Two constant inline scripts that keep a site page's first paint free of script work
 * (docs/REBUILD.md 2.4 H1 and H3). Both are plain text with no import, so the prerendered page
 * carries them as written and the policy admits them by their hashes
 * (scripts/build-csp-manifest.mjs reads every inline script of the built HTML).
 */

/**
 * Loads the site script (components/site/site-entry.ts) after the first contentful paint, so the
 * page paints with no script fetched (H1: JS before first paint 0 bytes) and the field and the
 * frames attach right after it (H3). It waits for the browser's own `first-contentful-paint`
 * entry, not a frame: a first frame can paint no content while the faces load (measured at 1440,
 * the first contentful paint 232 ms after a frame that drew none). The `load` event can come before
 * the first paint (measured at 4x CPU: load at 118 ms, the first contentful paint at 228 ms), so
 * where the browser reports paint entries `load` only arms a three second backstop, and it is the
 * trigger only where it reports none. A hidden tab, which paints nothing, loads at once. The
 * address is the loader's own `data-src` (pages/_document.tsx writes it from
 * public/_site/manifest.json), so the text stays one constant across builds.
 */
export const SITE_SCRIPT_LOADER =
  "(function(){var s=document.currentScript,u=s&&s.getAttribute('data-src');if(!u)return;var done=false;function go(){if(done)return;done=true;var e=document.createElement('script');e.type='module';e.src=u;document.head.appendChild(e)}function later(){setTimeout(go,0)}if(document.visibilityState==='hidden')return go();document.addEventListener('visibilitychange',go,{once:true});var t=typeof PerformanceObserver==='function'&&PerformanceObserver.supportedEntryTypes;if(!t||t.indexOf('paint')<0){addEventListener('load',later,{once:true});return}addEventListener('load',function(){setTimeout(go,3000)},{once:true});var o=new PerformanceObserver(function(l){if(l.getEntriesByName('first-contentful-paint').length){o.disconnect();later()}});o.observe({type:'paint',buffered:true})})();";

/**
 * Makes the hero's poster in the appearance the page draws an eager load (HeroBox.tsx). The two
 * posters are lazy, so the hidden appearance's is never fetched (ThemePicture.tsx); a lazy image
 * waits for layout before its fetch starts, which put the drawn poster one to three frames after
 * the heading. The boot script has stamped `data-theme` in the head, so this runs right after the
 * hero's markup and starts the drawn poster's fetch while the page is still parsing.
 */
export const HERO_POSTER_EAGER =
  "(function(){var d=document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light';var l=document.querySelectorAll('[data-hero-box] .site-pic.is-'+d+' img');for(var i=0;i<l.length;i++)l[i].loading='eager'})();";
