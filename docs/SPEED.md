# Speed and backend plan

Kevin, 2026-12-24: "is there are new browser hardware or acceleration we can do? redesign the
internals to make it 100x faster too and make the backend much better".

Branch `claude/speed-backend`, cut from `62fcee464`, the commit production serves. The redesign on
`claude/redesign-ui` owns `packages/viewer`, `packages/chrome` and the editor's UI files.

## Baseline, 2026-12-24

Plain GETs from Kevin's Mac to `https://www.turboslide.com`, one at a time, load average 5 to 8.
Times are to the last byte of the document unless the row says otherwise. They leave out drawing.
Each row is one to three readings, so the rows show the size of the problem, not a percentile.

| Request                                                          | Time                              |
| ---------------------------------------------------------------- | --------------------------------- |
| `/deck/gt-brand`, first request of the run                       | 11,567 ms (first byte 7,200 ms)   |
| `/deck/gt-brand`, about two minutes after the last visit         | 4,798 ms                          |
| `/deck/gt-brand`, 65 s after the last visit                      | 5,275 ms                          |
| `/deck/gt-brand`, 22 s after the last visit, open answer expired | 1,356 ms                          |
| `/deck/gt-brand`, repeated at once                               | 318 to 435 ms                     |
| `/present/gt-brand`, first, then repeated                        | 3,996 ms, then 518 to 671 ms      |
| `/decks`, first, about two minutes idle, repeated                | 1,763 ms, 1,816 ms, 211 to 233 ms |
| `/home`, first, then repeated                                    | 1,816 ms, then 84 to 170 ms       |
| `/api/health`, first, then repeated                              | 1,723 ms, then 122 to 187 ms      |
| A script of 12 to 230 KB from the CDN                            | 15 to 84 ms                       |

The same commit under `next start` on this Mac, tmp store (files on disk), three fresh processes:
the first `/deck/gt-brand` took 260 to 294 ms and later ones 21 to 24 ms. `/home` was requested
first in each process, so its 308 to 753 ms holds the process's own start.

What the readings support:

- The wait is on the server. The same code opens the deck in 0.3 s cold when its files are local.
- `/home` is prerendered and still waited 1.8 s, because `src/proxy.ts` runs for every page address
  and its function was asleep. The function's trace is 91.5 MB, 36 MB of it `apps/studio/public`.
- The deck page wakes a second function after the proxy's. Its trace is 227.9 MB, 68 MB of it
  Chromium, which the page does not use to show a deck.
- The proxy's deck check reads the access record and opens the deck's store before the first byte.
  A mirror that holds nothing made 56 store calls for a deck of 1,000 records
  (`docs/performance.md` section 10).
- Not proven: how the 7.2 s divides between loading code and storage reads, and that the 4 s wait
  after about a minute is a new function instance. Step 1 measures both first.

Decoded script per route, from the feel run of 2026-12-16 (not read again today): `/new` 3,033 KB
against a target of 1,600, `/deck` 2,524 against 900, `/present` 1,618 against 900, `/decks` 700
against 400, `/home` 620 against 150. Clicks already draw in the next frame on desktop.

Not measured yet, because the redesign session holds the browser on this Mac: save, a second person
seeing an edit, the editor on a large deck, export, and phone width.

## The plan

Each step has its rule before it is tried. A step that misses its rule is dropped.

1. **Open without waking a server.** Static pages skip the proxy's function. A deck anyone may open
   is served from the edge as one published copy per revision, and the store read behind it is one
   object. Pass: the document of an open deck ends within 300 ms in five of five opens after ten
   idle minutes, on a preview. A deck made restricted, trashed or deleted stops being served at
   once, a restricted deck never enters the shared copy, and the security headers are unchanged in
   strength.
2. **Open from this device.** A deck opened before draws from the browser's own copy, then catches
   up. Pass: the first slide draws within 100 ms with the network throttled, and a deck the person
   can no longer read is removed and not drawn as current.
3. **One home for a deck.** The deck's Cloudflare object, which already orders every edit, becomes
   the source of truth and publishes the copies of step 1. Vercel Blob keeps backups. Pass: the
   editor's document within 500 ms after ten idle minutes, saves no slower than the baseline still
   to be read, backups and exports proven by a restore and an export, and the bill within
   `docs/NEXT.md`'s $20 a month. Moving real decks needs Kevin.
4. **Send less script.** Each route to its target above, after the redesign merges.
5. **The graphics chip.** HTML-in-Canvas for slide changes, Stack and the filmstrip (Chrome 157 and
   later; this Mac has 159), and WebGPU for the shaders. Pass: a lower longest frame at phone
   width with no loss of text sharpness or accessibility; today's drawing stays as the fallback.

The Rust dither needs no step: `apps/studio/src/workers/dither.worker.ts` already loads its wasm
build. `docs/performance.md` line 51 still says otherwise.

100x is possible where a sleeping server is the wait: 11.6 s to about 0.12 s. It is not possible for
an open that takes 0.3 s today, or for a click that already draws in the next frame.
