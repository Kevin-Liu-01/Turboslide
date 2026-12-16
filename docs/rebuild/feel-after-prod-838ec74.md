# Feel: after-prod-838ec74

Base https://www.turboslide.com (read only), commit `838ec743a`, 2026-12-16T23:41:56.014Z to 2026-12-16T23:48:36.286Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

Notes added by hand after the run (the integrator, 2026-12-16), against feel-before-prod.md of 2026-12-12 (load 105 then, 30 now; 61 of 155 rows passed then, 99 of 162 now):

- E1 editor ready on /new reads 3,151, 3,710 and 3,724 ms against 1,052, 1,285 and 1,184 ms before. Six further cold loads at 1440 at 23:50 UTC read 629 to 864 ms. /new is prerendered with cacheComponents, so the CDN sends the cached shell in 30 to 180 ms and the rest of the document streams from the function on every request, ending at 0.45 to 0.58 s when the function is warm. DOMContentLoaded, and so the studio handle, waits for the end of the document, and a cold function holds it for about 3 s. The first drawn frame is 188 ms against 892 ms before.
- /deck/gt-brand waits on the function for its first byte as well: the document's headers came at 0.38 to 0.75 s and its end at 0.8 to 1.6 s on a CDN HIT. The page and its `generateMetadata` both await `loadDeckView` with the search params (apps/studio/src/app/(slides)/deck/[deckId]/page.tsx), the likely per request work; this was not traced further. One cold load at 1440 painted first at 6.4 s.
- H1 LCP time at 1440 is 1,772 ms against 444 ms: the LCP element is the same hero picture, fetched for the first time at its new address under `/_next/static/immutable/media/`. At 730 and 390 it reads 184 and 356 ms against 376 and 408 ms.
- E3 click opens the menu reads 24 ms of Event Timing against 8 ms because the menu now opens on pointerdown, which Event Timing reports; the frame probe's paint is 5.5 ms against 5.8 ms and every menu opens in the next frame.
- G5 /deck/gt-brand at 390 fails on a shift of 0.0004 of the toolbar's right group (`div.pt-bar-r`); the run of 2026-12-12 saw the same shift of 0.00035 inside the input window, where it was not counted.
- G10 /decks reads 700,000 bytes of the route's own JS against 1,315,272 before, and the page prefetches 2,643,530 more (832,498 encoded, 31 files) for later navigations.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | every input: Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 31.76 | 46 inputs from 4 rows; 46 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 30.95 | 46 inputs from 4 rows; 46 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 390 | 56 ms | ≤ 50 ms | **fail** | 21.72 | 34 inputs from 3 rows; 34 over the 16 ms reporting floor |
| G1 | every input: the next frame shows the new state | 1440 | 100 % | 100 % | pass | 31.76 | 46 of 46 |
| G1 | every input: the next frame shows the new state | 730 | 100 % | 100 % | pass | 30.95 | 46 of 46 |
| G1 | every input: the next frame shows the new state | 390 | 100 % | 100 % | pass | 21.72 | 34 of 34 |
| G2 | durations outside the motion tokens | all | 2 | ≤ 0 | **fail** | 27.86 | nonzero literal times in transition and animation declarations of 124 CSS files; 2 zero durations and 2 ease-in-out beside them; CSS in TSX not read |
| G2 | ease-in (literal and var(--pt-ease-in)) | all | 0 | ≤ 0 | pass | 27.86 |  |
| G3 | decks->new cold, same document | 1440 | 47.9 ms |  |  | 27.03 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 49.6 ms |  |  | 34.87 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 104.6 ms |  |  | 29.53 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 20.5 ms | ≤ 50 ms | pass | 27.03 |  |
| G3 | decks->new warm, same document | 730 | 53.7 ms | ≤ 50 ms | **fail** | 34.87 |  |
| G3 | decks->new warm, same document | 390 | 94.3 ms | ≤ 50 ms | **fail** | 29.53 |  |
| G3 | decks->trash cold, same document | 1440 | 17.1 ms |  |  | 26.71 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 44.7 ms |  |  | 34.08 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 88.5 ms |  |  | 30.52 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 48.5 ms | ≤ 50 ms | pass | 26.71 |  |
| G3 | decks->trash warm, same document | 730 | 48.6 ms | ≤ 50 ms | pass | 34.08 |  |
| G3 | decks->trash warm, same document | 390 | 69.6 ms | ≤ 50 ms | **fail** | 30.52 |  |
| G3 | edit->decks (from /new) cold, same document | 1440 | 54.3 ms |  |  | 30.87 | reported; the target is warm |
| G3 | edit->decks (from /new) cold, same document | 730 | 66.4 ms |  |  | 36.35 | reported; the target is warm |
| G3 | edit->decks (from /new) cold, same document | 390 | 129.8 ms |  |  | 29.83 | reported; the target is warm |
| G3 | edit->decks (from /new) warm, same document | 1440 | 60.4 ms | ≤ 50 ms | **fail** | 30.87 |  |
| G3 | edit->decks (from /new) warm, same document | 730 | 79 ms | ≤ 50 ms | **fail** | 36.35 |  |
| G3 | edit->decks (from /new) warm, same document | 390 | 210.2 ms | ≤ 50 ms | **fail** | 29.83 |  |
| G3 | home->decks cold, document navigation | 1440 | 102.4 ms |  |  | 27.38 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 80 ms |  |  | 33.38 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 314.1 ms |  |  | 25.92 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 66.9 ms | ≤ 50 ms | **fail** | 27.38 |  |
| G3 | home->decks warm, document navigation | 730 | 74.6 ms | ≤ 50 ms | **fail** | 33.38 |  |
| G3 | home->decks warm, document navigation | 390 | 373.4 ms | ≤ 50 ms | **fail** | 25.92 |  |
| G3 | home->new cold, document navigation | 1440 | 223.5 ms |  |  | 27.68 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 95 ms |  |  | 34.37 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 336.7 ms |  |  | 25.57 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 127.2 ms | ≤ 50 ms | **fail** | 27.68 |  |
| G3 | home->new warm, document navigation | 730 | 143.4 ms | ≤ 50 ms | **fail** | 34.37 |  |
| G3 | home->new warm, document navigation | 390 | 237.9 ms | ≤ 50 ms | **fail** | 25.57 |  |
| G3 | trash->decks cold, same document | 1440 | 64.3 ms |  |  | 27.29 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 68.1 ms |  |  | 34.55 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 144.9 ms |  |  | 30.52 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 64.1 ms | ≤ 50 ms | **fail** | 27.29 |  |
| G3 | trash->decks warm, same document | 730 | 69.5 ms | ≤ 50 ms | **fail** | 34.55 |  |
| G3 | trash->decks warm, same document | 390 | 170.6 ms | ≤ 50 ms | **fail** | 30.52 |  |
| G3 | worst warm link | 1440 | 127.2 ms | ≤ 50 ms | **fail** | 29.2 |  |
| G3 | worst warm link | 730 | 143.4 ms | ≤ 50 ms | **fail** | 38.4 |  |
| G3 | worst warm link | 390 | 373.4 ms | ≤ 50 ms | **fail** | 28.89 |  |
| G4 | decks->new: the mark drawn and still in every frame | 1440 | yes | yes | pass | 29.2 | 120 frames sampled, 0 without the drawn mark (svg); 1 distinct mark boxes (x,y,w,h: 14,10,24,24); view-transition-name ts-mark, none |
| G4 | decks->new: the mark drawn and still in every frame | 730 | yes | yes | pass | 38.4 | 120 frames sampled, 0 without the drawn mark (svg); 1 distinct mark boxes (x,y,w,h: 14,10,24,24); view-transition-name ts-mark, none |
| G4 | decks->new: the mark drawn and still in every frame | 390 | yes | yes | pass | 28.89 | 120 frames sampled, 0 without the drawn mark (svg); 1 distinct mark boxes (x,y,w,h: 10,10,24,24); view-transition-name ts-mark, none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 27.91 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 33.47 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 28.92 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 28.43 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 32.66 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 30.87 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 29.12 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 33.16 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 29.52 |  |
| G5 | /edit/gt-brand | 1440 |  |  |  | 27.68 | not measured: read only base: the editor of a real deck is not opened |
| G5 | /edit/gt-brand | 730 |  |  |  | 34.37 | not measured: read only base: the editor of a real deck is not opened |
| G5 | /edit/gt-brand | 390 |  |  |  | 25.57 | not measured: read only base: the editor of a real deck is not opened |
| G5 | /home | 1440 | 0 | 0 | pass | 27.86 |  |
| G5 | /home | 730 | 0 | 0 | pass | 31.76 |  |
| G5 | /home | 390 | 0 | 0 | pass | 30.95 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 28 |  |
| G5 | /new | 730 | 0 | 0 | pass | 34.66 |  |
| G5 | /new | 390 | 0 | 0 | pass | 26.89 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 25.99 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 34.55 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 29.16 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 |  |  |  | 31.76 | not measured: 0 controls in view |
| G6 | /decks view and sort keys: one shared hover plate | 730 |  |  |  | 30.95 | not measured: 0 controls in view |
| G6 | decks keys: no plate on touch | 390 |  |  |  | 21.52 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 25.56 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | yes | yes | pass | 27.25 |  |
| G6 | editor toolbar: one shared hover plate | 730 | yes | yes | pass | 35.16 |  |
| G6 | menu bar: one shared hover plate | 1440 | yes | yes | pass | 27.25 |  |
| G6 | menu bar: one shared hover plate | 730 | yes | yes | pass | 35.16 |  |
| G6 | menu rows: one shared hover plate | 1440 | yes | yes | pass | 26.83 |  |
| G6 | menu rows: one shared hover plate | 730 | yes | yes | pass | 33.87 |  |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 22.53 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | yes | yes | pass | 29.14 |  |
| G6 | viewer toolbar: one shared hover plate | 730 | yes | yes | pass | 32.61 |  |
| G7 | delete with Undo | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| G7 | delete with Undo | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| G7 | delete with Undo | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| G8 | Escape closes and returns focus to the trigger in the next frame | 1440 | yes | yes | pass | 27.25 |  |
| G8 | Escape closes and returns focus to the trigger in the next frame | 730 | yes | yes | pass | 35.16 |  |
| G8 | Home and End move to the first and last rows | 1440 | yes | yes | pass | 27.25 | arrange has no enabled row |
| G8 | Home and End move to the first and last rows | 730 | yes | yes | pass | 35.16 | arrange has no enabled row |
| G8 | menu bar keyboard walk | 390 |  |  |  | 25.56 | not measured: no visible menu bar at this width |
| G8 | menu bar: every enabled row reached by the arrows | 1440 | yes | yes | pass | 27.25 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menu bar: every enabled row reached by the arrows | 730 | yes | yes | pass | 35.16 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menus in the top layer | 1440 | yes | yes | pass | 27.25 |  |
| G8 | menus in the top layer | 730 | yes | yes | pass | 35.16 |  |
| G8 | one menu open at a time | 1440 | yes | yes | pass | 27.25 | at most 1 [role=menu] open during the walk |
| G8 | one menu open at a time | 730 | yes | yes | pass | 35.16 | at most 1 [role=menu] open during the walk |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 1440 | no | yes | **fail** | 27.25 | 6 of 7 triggers |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 730 | no | yes | **fail** | 35.16 | 6 of 7 triggers |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 27.86 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 27.86 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 27.86 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | yes | yes | pass | 27.68 | gone |
| G9 | the empty /decks line ("No presentations yet") | 730 | yes | yes | pass | 34.37 | gone |
| G9 | the empty /decks line ("No presentations yet") | 390 | yes | yes | pass | 25.57 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | yes | yes | pass | 27.68 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | yes | yes | pass | 34.37 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | yes | yes | pass | 25.57 | gone |
| G10 | /deck/gt-brand | 1440 | 2,524.2 KB | ≤ 900 KB | **fail** | 27.91 |  |
| G10 | /deck/gt-brand | 730 | 2,524.2 KB | ≤ 900 KB | **fail** | 33.47 |  |
| G10 | /deck/gt-brand | 390 | 2,524.2 KB | ≤ 900 KB | **fail** | 28.92 |  |
| G10 | /decks | 1440 | 700 KB | ≤ 400 KB | **fail** | 28.43 |  |
| G10 | /decks | 730 | 700 KB | ≤ 400 KB | **fail** | 32.66 |  |
| G10 | /decks | 390 | 700 KB | ≤ 400 KB | **fail** | 30.87 |  |
| G10 | /decks/trash | 1440 | 585 KB | ≤ 400 KB | **fail** | 29.12 |  |
| G10 | /decks/trash | 730 | 585 KB | ≤ 400 KB | **fail** | 33.16 |  |
| G10 | /decks/trash | 390 | 585 KB | ≤ 400 KB | **fail** | 29.52 |  |
| G10 | /edit/gt-brand | 1440 |  |  |  | 27.68 | not measured: read only base: the editor of a real deck is not opened |
| G10 | /edit/gt-brand | 730 |  |  |  | 34.37 | not measured: read only base: the editor of a real deck is not opened |
| G10 | /edit/gt-brand | 390 |  |  |  | 25.57 | not measured: read only base: the editor of a real deck is not opened |
| G10 | /home | 1440 | 620 KB | ≤ 150 KB | **fail** | 27.86 |  |
| G10 | /home | 730 | 620 KB | ≤ 150 KB | **fail** | 31.76 |  |
| G10 | /home | 390 | 620 KB | ≤ 150 KB | **fail** | 30.95 |  |
| G10 | /new | 1440 | 3,032.7 KB | ≤ 1,600 KB | **fail** | 28 |  |
| G10 | /new | 730 | 3,032.7 KB | ≤ 1,600 KB | **fail** | 34.66 |  |
| G10 | /new | 390 | 3,032.7 KB | ≤ 1,600 KB | **fail** | 26.89 |  |
| G10 | /present/gt-brand | 1440 | 1,617.7 KB | ≤ 900 KB | **fail** | 25.99 |  |
| G10 | /present/gt-brand | 730 | 1,617.7 KB | ≤ 900 KB | **fail** | 34.55 |  |
| G10 | /present/gt-brand | 390 | 1,617.7 KB | ≤ 900 KB | **fail** | 29.16 |  |
| E1 | editor ready /new (studio handle and settled stage, cold) | 1440 | 3,151.2 ms |  |  | 28 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 730 | 3,710.4 ms |  |  | 34.66 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 390 | 3,724.5 ms |  |  | 26.89 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | first drawn frame /edit/gt-brand | 1440 |  |  |  | 27.68 | not measured: read only base: the editor of a real deck is not opened |
| E1 | first drawn frame /edit/gt-brand | 730 |  |  |  | 34.37 | not measured: read only base: the editor of a real deck is not opened |
| E1 | first drawn frame /edit/gt-brand | 390 |  |  |  | 25.57 | not measured: read only base: the editor of a real deck is not opened |
| E1 | first drawn frame /new (FCP, cold) | 1440 | 188 ms | ≤ 200 ms | pass | 28 | the target names the local build |
| E1 | first drawn frame /new (FCP, cold) | 730 | 204 ms | ≤ 200 ms | **fail** | 34.66 | the target names the local build |
| E1 | first drawn frame /new (FCP, cold) | 390 | 232 ms | ≤ 200 ms | **fail** | 26.89 | the target names the local build |
| E1 | first write accepted (cold, /new) | 1440 |  |  |  | 27.68 | not measured: read only base: a first write creates a deck |
| E1 | first write accepted (cold, /new) | 730 |  |  |  | 34.37 | not measured: read only base: a first write creates a deck |
| E1 | first write accepted (cold, /new) | 390 |  |  |  | 25.57 | not measured: read only base: a first write creates a deck |
| E2 | drag | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| E2 | drag | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| E2 | drag | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| E2 | pointerdown input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 26.4 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 6.5 ms, second frame 12.4 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 41.24 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 7.5 ms, second frame 13.2 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 390 | 40 ms | ≤ 50 ms | pass | 25.56 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 30.8 ms, second frame 27.2 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 1440 | 100 % | 100 % | pass | 26.4 | 12 of 12; frames until shown p75 painted 6.5 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 730 | 100 % | 100 % | pass | 41.24 | 12 of 12; frames until shown p75 painted 7.5 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 390 | 100 % | 100 % | pass | 25.56 | 12 of 12; frames until shown p75 painted 30.8 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 24.75 | 12 of 12 open in the next frame; 12 over the reporting floor; frame probe p75 5.5 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 38.91 | 12 of 12 open in the next frame; 12 over the reporting floor; frame probe p75 5.6 ms |
| E3 | menu bar | 390 |  |  |  | 25.56 | not measured: no visible menu bar at this width |
| E3 | moving across the bar switches menus in the next frame | 1440 | 100 % | 100 % | pass | 24.75 | 6 of 6; painted p75 5.6 ms after pointerover |
| E3 | moving across the bar switches menus in the next frame | 730 | 100 % | 100 % | pass | 38.91 | 6 of 6; painted p75 5.4 ms after pointerover |
| E3 | the menu opens on pointerdown (next frame, before the release) | 1440 | 100 % | 100 % | pass | 24.75 | 12 of 12 |
| E3 | the menu opens on pointerdown (next frame, before the release) | 730 | 100 % | 100 % | pass | 38.91 | 12 of 12 |
| E4 | phone layout: no overflow, a horizontal filmstrip | 390 | yes | yes | pass | 26.83 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more; filmstrip horizontal at {"x":0,"y":289,"w":390,"h":102,"horizontal":true}, stage {"x":0,"y":44,"w":390,"h":244} |
| E4 | toolbar fits: no wrap, no sideways scroll | 1440 | yes | yes | pass | 27.66 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key none |
| E4 | toolbar fits: no wrap, no sideways scroll | 730 | yes | yes | pass | 39.17 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more |
| E5 | blank filmstrip cards in a cold /new (worst mark) | 1440 |  | ≤ 0 |  | 28 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /new (worst mark) | 730 |  | ≤ 0 |  | 34.66 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /new (worst mark) | 390 |  | ≤ 0 |  | 26.89 | not measured: no filmstrip card in view at this width |
| E5 | reorder | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| E5 | reorder | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| E5 | reorder | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| E6 | typing | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| E6 | typing | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| E6 | typing | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| E7 | undo and redo | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| E7 | undo and redo | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| E7 | undo and redo | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| E8 | the save word during a write | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| E8 | the save word during a write | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| E8 | the save word during a write | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| E9 | click to the first slideshow frame (painted, p75) | 1440 | 11.9 ms | ≤ 50 ms | pass | 27.57 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 730 | 14.2 ms | ≤ 50 ms | pass | 32.44 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 390 | 68.8 ms | ≤ 50 ms | **fail** | 23.44 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 56 ms |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 28.43 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 32.66 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 30.87 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 31.76 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 30.95 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 21.72 |  |
| D1 | the document from the CDN (x-vercel-cache) | 1440 | HIT | HIT | pass | 28.43 |  |
| D1 | the document from the CDN (x-vercel-cache) | 730 | HIT | HIT | pass | 32.66 |  |
| D1 | the document from the CDN (x-vercel-cache) | 390 | HIT | HIT | pass | 30.87 |  |
| D2 | no view switch or sort while the list is empty | 1440 | yes | yes | pass | 31.76 |  |
| D2 | no view switch or sort while the list is empty | 730 | yes | yes | pass | 30.95 |  |
| D2 | no view switch or sort while the list is empty | 390 | yes | yes | pass | 21.52 |  |
| D2 | ways to start a presentation on an empty list | 1440 | 1 | 1 | pass | 31.76 | home.blank; the empty state reads "" |
| D2 | ways to start a presentation on an empty list | 730 | 1 | 1 | pass | 30.95 | home.blank; the empty state reads "" |
| D2 | ways to start a presentation on an empty list | 390 | 1 | 1 | pass | 21.52 | home.blank; the empty state reads "" |
| D3 | decks->edit warm | 1440 |  |  |  | 29.2 | not measured: read only base: a visitor has no deck of their own on /decks, and making one is a write |
| D3 | decks->edit warm | 730 |  |  |  | 38.4 | not measured: read only base: a visitor has no deck of their own on /decks, and making one is a write |
| D3 | decks->edit warm | 390 |  |  |  | 28.89 | not measured: read only base: a visitor has no deck of their own on /decks, and making one is a write |
| D4 | / focuses search | 1440 | yes | yes | pass | 31.76 | focus on home.search |
| D4 | / focuses search | 730 | yes | yes | pass | 30.95 | focus on home.search |
| D4 | / focuses search | 390 | yes | yes | pass | 21.52 | focus on home.search |
| D4 | search, arrows, Enter and Delete on cards | 1440 |  |  |  | 31.76 | not measured: read only base: needs a write or typing |
| D4 | search, arrows, Enter and Delete on cards | 730 |  |  |  | 30.95 | not measured: read only base: needs a write or typing |
| D4 | search, arrows, Enter and Delete on cards | 390 |  |  |  | 21.72 | not measured: read only base: needs a write or typing |
| D5 | edit->decks warm, same document (from /new) | 1440 | 60.4 ms | ≤ 50 ms | **fail** | 30.87 |  |
| D5 | edit->decks warm, same document (from /new) | 730 | 79 ms | ≤ 50 ms | **fail** | 36.35 |  |
| D5 | edit->decks warm, same document (from /new) | 390 | 210.2 ms | ≤ 50 ms | **fail** | 29.83 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 1440 | 1 cards | ≤ 0 | **fail** | 27.91 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 33.47 | not measured: no strip card in view at this width |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 28.92 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 31.12 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 21.52 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 13.5 ms | ≤ 50 ms | pass | 28.86 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 28.33 | 12 of 12 drawn in the next frame; frame probe p75 11.3 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 31.12 | 12 of 12 drawn in the next frame; frame probe p75 12.5 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 48 ms | ≤ 16 ms | **fail** | 21.52 | 12 of 12 drawn in the next frame; frame probe p75 45.5 ms |
| P3 | filled accents on the viewer bar | 1440 | 1 |  |  | 29.14 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 33.44 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 22.53 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | yes | yes | pass | 29.14 |  |
| P3 | the hint line is gone | 730 | yes | yes | pass | 33.44 |  |
| P3 | the hint line is gone | 390 | yes | yes | pass | 22.53 |  |
| H1 | cached at the CDN (x-vercel-cache) | 1440 | HIT | HIT | pass | 27.86 |  |
| H1 | cached at the CDN (x-vercel-cache) | 730 | HIT | HIT | pass | 31.76 |  |
| H1 | cached at the CDN (x-vercel-cache) | 390 | HIT | HIT | pass | 30.95 |  |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 0 KB | ≤ 0 KB | pass | 27.86 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 0 KB | ≤ 0 KB | pass | 31.76 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 0 KB | ≤ 0 KB | pass | 30.95 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 27.86 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 31.76 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 30.95 |  |
| H1 | LCP time | 1440 | 1,772 ms |  |  | 27.86 | reported |
| H1 | LCP time | 730 | 184 ms |  |  | 31.76 | reported |
| H1 | LCP time | 390 | 356 ms |  |  | 30.95 | reported |
| H2 | home->new warm (document navigation) | 1440 | 127.2 ms | ≤ 50 ms | **fail** | 27.68 |  |
| H2 | home->new warm (document navigation) | 730 | 143.4 ms | ≤ 50 ms | **fail** | 34.37 |  |
| H2 | home->new warm (document navigation) | 390 | 237.9 ms | ≤ 50 ms | **fail** | 25.57 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 27.86 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 31.76 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 30.95 |  |
