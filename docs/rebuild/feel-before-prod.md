# Feel: before-prod

Base https://www.turboslide.com (read only), commit `8e9525831`, 2026-12-12T06:23:43.378Z to 2026-12-12T06:34:08.815Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

Rerun entries (marked "rerun" in the note) replace the first run's entries for: D1, D2, D4 at 390 (2026-12-12T06:46:32.977Z to 2026-12-12T06:47:20.540Z, the first run met the Vercel Security Checkpoint on /decks at 390).

Corrected by hand after the run (scripts/probes/feel.mjs now does both itself): G3 home->decks warm at 1440 recorded a null time as a fail and is not measured. D1, D2 and D4 at 390 timed out on /decks because production began answering this browser with the Vercel Security Checkpoint (403, "Failed to verify your browser", Code 21) at about 06:31 UTC, after every other entry had been recorded on the real pages; single loads at 06:36, 06:38 and 06:40 UTC still got it at 390 and 1440 while curl got 200, and a load at 06:43 UTC got the real page. The probe never tries to pass the checkpoint.

The POST requests the read only guard blocked on /new are the studio session poll (`pollFn` of apps/studio/src/server/sessions.ts); each aborted poll retried after 2 s, so the count reflects the guard, not the product.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | every input: Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 85.83 | 46 inputs from 4 rows; 34 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 127.59 | 46 inputs from 4 rows; 34 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 390 | 72 ms | ≤ 50 ms | **fail** | 75.08 | 34 inputs from 3 rows; 34 over the 16 ms reporting floor |
| G1 | every input: the next frame shows the new state | 1440 | 100 % | 100 % | pass | 85.83 | 46 of 46 |
| G1 | every input: the next frame shows the new state | 730 | 100 % | 100 % | pass | 127.59 | 46 of 46 |
| G1 | every input: the next frame shows the new state | 390 | 100 % | 100 % | pass | 75.08 | 34 of 34 |
| G2 | durations outside the motion tokens | all | 27 | ≤ 0 | **fail** | 110.79 | nonzero literal times in transition and animation declarations of 123 CSS files; 2 zero durations and 2 ease-in-out beside them; CSS in TSX not read |
| G2 | ease-in (literal and var(--pt-ease-in)) | all | 11 | ≤ 0 | **fail** | 110.79 |  |
| G3 | decks->new cold, same document | 1440 | 7.8 ms |  |  | 93.29 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 7.6 ms |  |  | 112.13 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 95 ms |  |  | 132.22 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 7.1 ms | ≤ 50 ms | pass | 93.29 |  |
| G3 | decks->new warm, same document | 730 | 61.8 ms | ≤ 50 ms | **fail** | 112.13 |  |
| G3 | decks->new warm, same document | 390 | 97.9 ms | ≤ 50 ms | **fail** | 132.22 |  |
| G3 | decks->trash cold, same document | 1440 | 36 ms |  |  | 93.35 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 35.6 ms |  |  | 109.24 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 75.9 ms |  |  | 129.36 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 39.1 ms | ≤ 50 ms | pass | 93.35 |  |
| G3 | decks->trash warm, same document | 730 | 35.8 ms | ≤ 50 ms | pass | 109.24 |  |
| G3 | decks->trash warm, same document | 390 | 90 ms | ≤ 50 ms | **fail** | 129.36 |  |
| G3 | edit->decks (from /new) cold, same document | 1440 | 55.5 ms |  |  | 94.72 | reported; the target is warm |
| G3 | edit->decks (from /new) cold, same document | 730 | 52.1 ms |  |  | 107.66 | reported; the target is warm |
| G3 | edit->decks (from /new) cold, same document | 390 | 228.2 ms |  |  | 127.39 | reported; the target is warm |
| G3 | edit->decks (from /new) warm, same document | 1440 | 59 ms | ≤ 50 ms | **fail** | 94.72 |  |
| G3 | edit->decks (from /new) warm, same document | 730 | 83.4 ms | ≤ 50 ms | **fail** | 107.66 |  |
| G3 | edit->decks (from /new) warm, same document | 390 | 256.4 ms | ≤ 50 ms | **fail** | 127.39 |  |
| G3 | home->decks cold, document navigation | 1440 | 341.9 ms |  |  | 91.4 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 50.1 ms |  |  | 110.58 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 206.1 ms |  |  | 131.89 | reported; the target is warm |
| G3 | home->decks warm | 1440 |  | ≤ 50 ms |  | 91.4 | not measured: the click stamp or the destination first paint was not read (the run recorded a null as a fail; corrected by hand) |
| G3 | home->decks warm, document navigation | 730 | 54.2 ms | ≤ 50 ms | **fail** | 110.58 |  |
| G3 | home->decks warm, document navigation | 390 | 447.9 ms | ≤ 50 ms | **fail** | 131.89 |  |
| G3 | home->new cold, document navigation | 1440 | 366.4 ms |  |  | 94.48 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 674.1 ms |  |  | 106.28 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 710.7 ms |  |  | 128.72 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 334.1 ms | ≤ 50 ms | **fail** | 94.48 |  |
| G3 | home->new warm, document navigation | 730 | 342 ms | ≤ 50 ms | **fail** | 106.28 |  |
| G3 | home->new warm, document navigation | 390 | 535.5 ms | ≤ 50 ms | **fail** | 128.72 |  |
| G3 | trash->decks cold, same document | 1440 | 45.7 ms |  |  | 92.52 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 57.5 ms |  |  | 109.46 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 336.6 ms |  |  | 128.21 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 56.1 ms | ≤ 50 ms | **fail** | 92.52 |  |
| G3 | trash->decks warm, same document | 730 | 58.2 ms | ≤ 50 ms | **fail** | 109.46 |  |
| G3 | trash->decks warm, same document | 390 | 243.8 ms | ≤ 50 ms | **fail** | 128.21 |  |
| G3 | worst warm link | 1440 | 334.1 ms | ≤ 50 ms | **fail** | 92.59 |  |
| G3 | worst warm link | 730 | 342 ms | ≤ 50 ms | **fail** | 106.97 |  |
| G3 | worst warm link | 390 | 535.5 ms | ≤ 50 ms | **fail** | 127.44 |  |
| G4 | decks->new: the mark drawn and still in every frame | 1440 | no | yes | **fail** | 92.59 | 120 frames sampled, 8 without the drawn mark (skeleton, svg); 2 distinct mark boxes (x,y,w,h: 12,14,25,16 then 14,10,24,24); view-transition-name none |
| G4 | decks->new: the mark drawn and still in every frame | 730 | no | yes | **fail** | 106.97 | 120 frames sampled, 11 without the drawn mark (skeleton, svg); 2 distinct mark boxes (x,y,w,h: 12,14,25,16 then 11,10,24,24); view-transition-name none |
| G4 | decks->new: the mark drawn and still in every frame | 390 | no | yes | **fail** | 123.56 | 120 frames sampled, 39 without the drawn mark (skeleton, svg); 2 distinct mark boxes (x,y,w,h: 12,14,25,16 then 8,10,24,24); view-transition-name none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 112.82 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 86.08 |  |
| G5 | /deck/gt-brand | 390 | 0 | 0 | pass | 128.7 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 110.13 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 84.89 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 125.14 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 112.28 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 85.22 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 126.33 |  |
| G5 | /edit/gt-brand | 1440 |  |  |  | 94.48 | not measured: read only base: the editor of a real deck is not opened |
| G5 | /edit/gt-brand | 730 |  |  |  | 106.28 | not measured: read only base: the editor of a real deck is not opened |
| G5 | /edit/gt-brand | 390 |  |  |  | 128.72 | not measured: read only base: the editor of a real deck is not opened |
| G5 | /home | 1440 | 0 | 0 | pass | 113.45 |  |
| G5 | /home | 730 | 0 | 0 | pass | 85.83 |  |
| G5 | /home | 390 | 0 | 0 | pass | 127.59 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 101.8 |  |
| G5 | /new | 730 | 0 | 0 | pass | 99.62 |  |
| G5 | /new | 390 | 0 | 0 | pass | 126.7 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 105.7 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 96.72 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 125.28 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 | no | yes | **fail** | 85.83 | absent today: no element follows the pointer across 3 controls; 2 of them tint their own ground on hover |
| G6 | /decks view and sort keys: one shared hover plate | 730 | no | yes | **fail** | 127.59 | absent today: no element follows the pointer across 3 controls; 2 of them tint their own ground on hover |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 116.93 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | no | yes | **fail** | 86.17 | absent today: no element follows the pointer across 5 controls; 3 of them tint their own ground on hover |
| G6 | editor toolbar: one shared hover plate | 730 | no | yes | **fail** | 104.64 | absent today: no element follows the pointer across 5 controls; 3 of them tint their own ground on hover |
| G6 | menu bar: one shared hover plate | 1440 | no | yes | **fail** | 86.17 | absent today: no element follows the pointer across 5 controls; 5 of them tint their own ground on hover |
| G6 | menu bar: one shared hover plate | 730 | no | yes | **fail** | 104.64 | absent today: no element follows the pointer across 5 controls; 5 of them tint their own ground on hover |
| G6 | menu rows: one shared hover plate | 1440 | no | yes | **fail** | 84.31 | absent today: 4 of 5 rows tint their own ground on hover |
| G6 | menu rows: one shared hover plate | 730 | no | yes | **fail** | 108.83 | absent today: 4 of 5 rows tint their own ground on hover |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 104.17 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | no | yes | **fail** | 85.99 | absent today: no element follows the pointer across 5 controls; 4 of them tint their own ground on hover |
| G6 | viewer toolbar: one shared hover plate | 730 | no | yes | **fail** | 123.26 | absent today: no element follows the pointer across 5 controls; 4 of them tint their own ground on hover |
| G7 | delete with Undo | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| G7 | delete with Undo | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| G7 | delete with Undo | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| G8 | Escape closes and returns focus to the trigger in the next frame | 1440 | yes | yes | pass | 85.11 |  |
| G8 | Escape closes and returns focus to the trigger in the next frame | 730 | yes | yes | pass | 104.64 |  |
| G8 | Home and End move to the first and last rows | 1440 | yes | yes | pass | 85.11 | arrange has no enabled row |
| G8 | Home and End move to the first and last rows | 730 | yes | yes | pass | 104.64 | arrange has no enabled row |
| G8 | menu bar keyboard walk | 390 |  |  |  | 116.93 | not measured: no visible menu bar at this width |
| G8 | menu bar: every enabled row reached by the arrows | 1440 | yes | yes | pass | 85.11 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menu bar: every enabled row reached by the arrows | 730 | yes | yes | pass | 104.64 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menus in the top layer | 1440 | yes | yes | pass | 85.11 |  |
| G8 | menus in the top layer | 730 | yes | yes | pass | 104.64 |  |
| G8 | one menu open at a time | 1440 | yes | yes | pass | 85.11 | at most 1 [role=menu] open during the walk |
| G8 | one menu open at a time | 730 | yes | yes | pass | 104.64 | at most 1 [role=menu] open during the walk |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 1440 | no | yes | **fail** | 85.11 | 6 of 7 triggers |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 730 | no | yes | **fail** | 104.64 | 6 of 7 triggers |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 113.45 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 113.45 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 110.79 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | no | yes | **fail** | 94.48 | present |
| G9 | the empty /decks line ("No presentations yet") | 730 | no | yes | **fail** | 106.28 | present |
| G9 | the empty /decks line ("No presentations yet") | 390 | no | yes | **fail** | 128.72 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | no | yes | **fail** | 94.48 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | no | yes | **fail** | 106.28 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | no | yes | **fail** | 128.72 | present |
| G10 | /deck/gt-brand | 1440 | 2,379.5 KB | ≤ 900 KB | **fail** | 112.82 |  |
| G10 | /deck/gt-brand | 730 | 2,379.5 KB | ≤ 900 KB | **fail** | 86.08 |  |
| G10 | /deck/gt-brand | 390 | 2,379.5 KB | ≤ 900 KB | **fail** | 128.7 |  |
| G10 | /decks | 1440 | 1,315.3 KB | ≤ 400 KB | **fail** | 110.13 |  |
| G10 | /decks | 730 | 1,315.3 KB | ≤ 400 KB | **fail** | 84.89 |  |
| G10 | /decks | 390 | 1,315.3 KB | ≤ 400 KB | **fail** | 125.14 |  |
| G10 | /decks/trash | 1440 | 569.5 KB | ≤ 400 KB | **fail** | 112.28 |  |
| G10 | /decks/trash | 730 | 569.5 KB | ≤ 400 KB | **fail** | 85.22 |  |
| G10 | /decks/trash | 390 | 569.5 KB | ≤ 400 KB | **fail** | 126.33 |  |
| G10 | /edit/gt-brand | 1440 |  |  |  | 94.48 | not measured: read only base: the editor of a real deck is not opened |
| G10 | /edit/gt-brand | 730 |  |  |  | 106.28 | not measured: read only base: the editor of a real deck is not opened |
| G10 | /edit/gt-brand | 390 |  |  |  | 128.72 | not measured: read only base: the editor of a real deck is not opened |
| G10 | /home | 1440 | 604.9 KB | ≤ 150 KB | **fail** | 113.45 |  |
| G10 | /home | 730 | 604.9 KB | ≤ 150 KB | **fail** | 85.83 |  |
| G10 | /home | 390 | 604.9 KB | ≤ 150 KB | **fail** | 127.59 |  |
| G10 | /new | 1440 | 2,922.3 KB | ≤ 1,600 KB | **fail** | 101.8 |  |
| G10 | /new | 730 | 2,922.3 KB | ≤ 1,600 KB | **fail** | 99.62 |  |
| G10 | /new | 390 | 2,922.3 KB | ≤ 1,600 KB | **fail** | 126.7 |  |
| G10 | /present/gt-brand | 1440 | 1,407.1 KB | ≤ 900 KB | **fail** | 105.7 |  |
| G10 | /present/gt-brand | 730 | 1,407.1 KB | ≤ 900 KB | **fail** | 96.72 |  |
| G10 | /present/gt-brand | 390 | 1,407.1 KB | ≤ 900 KB | **fail** | 125.28 |  |
| E1 | editor ready /new (studio handle and settled stage, cold) | 1440 | 1,052.3 ms |  |  | 101.8 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 730 | 1,285.7 ms |  |  | 99.62 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 390 | 1,184.3 ms |  |  | 126.7 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | first drawn frame /edit/gt-brand | 1440 |  |  |  | 94.48 | not measured: read only base: the editor of a real deck is not opened |
| E1 | first drawn frame /edit/gt-brand | 730 |  |  |  | 106.28 | not measured: read only base: the editor of a real deck is not opened |
| E1 | first drawn frame /edit/gt-brand | 390 |  |  |  | 128.72 | not measured: read only base: the editor of a real deck is not opened |
| E1 | first drawn frame /new (FCP, cold) | 1440 | 892 ms | ≤ 200 ms | **fail** | 101.8 | the target names the local build |
| E1 | first drawn frame /new (FCP, cold) | 730 | 596 ms | ≤ 200 ms | **fail** | 99.62 | the target names the local build |
| E1 | first drawn frame /new (FCP, cold) | 390 | 696 ms | ≤ 200 ms | **fail** | 126.7 | the target names the local build |
| E1 | first write accepted (cold, /new) | 1440 |  |  |  | 94.48 | not measured: read only base: a first write creates a deck |
| E1 | first write accepted (cold, /new) | 730 |  |  |  | 106.28 | not measured: read only base: a first write creates a deck |
| E1 | first write accepted (cold, /new) | 390 |  |  |  | 128.72 | not measured: read only base: a first write creates a deck |
| E2 | drag | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| E2 | drag | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| E2 | drag | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| E2 | pointerdown input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 87.32 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 7.2 ms, second frame 13.7 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 105.14 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 7.1 ms, second frame 11.7 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 390 | 112 ms | ≤ 50 ms | **fail** | 116.93 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 99.1 ms, second frame 97 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 1440 | 100 % | 100 % | pass | 87.32 | 12 of 12; frames until shown p75 painted 7.2 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 730 | 100 % | 100 % | pass | 105.14 | 12 of 12; frames until shown p75 painted 7.1 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 390 | 100 % | 100 % | pass | 116.93 | 12 of 12; frames until shown p75 painted 99.1 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 1440 | 8 ms | ≤ 16 ms | pass | 85.23 | 12 of 12 open in the next frame; 0 over the reporting floor; frame probe p75 5.8 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 730 | 8 ms | ≤ 16 ms | pass | 106.72 | 12 of 12 open in the next frame; 0 over the reporting floor; frame probe p75 5.7 ms |
| E3 | menu bar | 390 |  |  |  | 116.93 | not measured: no visible menu bar at this width |
| E3 | moving across the bar switches menus in the next frame | 1440 | 0 % | 100 % | **fail** | 85.23 | 0 of 6; painted p75 246.2 ms after pointerover |
| E3 | moving across the bar switches menus in the next frame | 730 | 0 % | 100 % | **fail** | 106.72 | 0 of 6; painted p75 59.2 ms after pointerover |
| E3 | the menu opens on pointerdown (next frame, before the release) | 1440 | 0 % | 100 % | **fail** | 85.23 | 0 of 12 |
| E3 | the menu opens on pointerdown (next frame, before the release) | 730 | 0 % | 100 % | **fail** | 106.72 | 0 of 12 |
| E4 | phone layout: no overflow, a horizontal filmstrip | 390 | no | yes | **fail** | 118.55 | toolbar rows 1, controls past the edge 4, page overflow false, toolbar scrolls sideways true, More key toolbar.more; filmstrip horizontal at {"x":0,"y":329,"w":390,"h":102,"horizontal":true}, stage {"x":0,"y":84,"w":390,"h":244} |
| E4 | toolbar fits: no wrap, no sideways scroll | 1440 | yes | yes | pass | 89.82 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key none |
| E4 | toolbar fits: no wrap, no sideways scroll | 730 | yes | yes | pass | 107.85 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more |
| E5 | blank filmstrip cards in a cold /new (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 101.8 | /new has one slide on a read only base |
| E5 | blank filmstrip cards in a cold /new (worst mark) | 730 |  | ≤ 0 |  | 99.62 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /new (worst mark) | 390 | 0 cards | ≤ 0 | pass | 126.7 | /new has one slide on a read only base |
| E5 | reorder | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| E5 | reorder | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| E5 | reorder | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| E6 | typing | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| E6 | typing | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| E6 | typing | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| E7 | undo and redo | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| E7 | undo and redo | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| E7 | undo and redo | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| E8 | the save word during a write | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| E8 | the save word during a write | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| E8 | the save word during a write | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| E9 | click to the first slideshow frame (painted, p75) | 1440 | 11.7 ms | ≤ 50 ms | pass | 84.69 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 730 | 11.2 ms | ≤ 50 ms | pass | 115.97 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 390 | 63.3 ms | ≤ 50 ms | **fail** | 107.75 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 64 ms |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 110.13 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 84.89 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 86.44 | rerun |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 85.83 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 127.59 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 93.69 | rerun |
| D1 | the document from the CDN (x-vercel-cache) | 1440 | MISS | HIT | **fail** | 110.13 |  |
| D1 | the document from the CDN (x-vercel-cache) | 730 | MISS | HIT | **fail** | 84.89 |  |
| D1 | the document from the CDN (x-vercel-cache) | 390 | MISS | HIT | **fail** | 86.44 | rerun |
| D2 | no view switch or sort while the list is empty | 1440 | no | yes | **fail** | 83.99 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 730 | no | yes | **fail** | 127.59 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 390 | no | yes | **fail** | 93.69 | rerun: shown: home.view.grid, home.view.list, home.sort |
| D2 | ways to start a presentation on an empty list | 1440 | 2 | 1 | **fail** | 83.99 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 730 | 2 | 1 | **fail** | 127.59 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 390 | 2 | 1 | **fail** | 93.69 | rerun: home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D3 | decks->edit warm | 1440 |  |  |  | 92.59 | not measured: read only base: a visitor has no deck of their own on /decks, and making one is a write |
| D3 | decks->edit warm | 730 |  |  |  | 106.97 | not measured: read only base: a visitor has no deck of their own on /decks, and making one is a write |
| D3 | decks->edit warm | 390 |  |  |  | 123.56 | not measured: read only base: a visitor has no deck of their own on /decks, and making one is a write |
| D4 | / focuses search | 1440 | no | yes | **fail** | 83.99 | focus on BODY |
| D4 | / focuses search | 730 | no | yes | **fail** | 127.59 | focus on BODY |
| D4 | / focuses search | 390 | no | yes | **fail** | 93.69 | rerun: focus on BODY |
| D4 | search, arrows, Enter and Delete on cards | 1440 |  |  |  | 85.83 | not measured: read only base: needs a write or typing |
| D4 | search, arrows, Enter and Delete on cards | 730 |  |  |  | 127.59 | not measured: read only base: needs a write or typing |
| D4 | search, arrows, Enter and Delete on cards | 390 |  |  |  | 75.08 | not measured: read only base: needs a write or typing |
| D5 | edit->decks warm, same document (from /new) | 1440 | 59 ms | ≤ 50 ms | **fail** | 94.72 |  |
| D5 | edit->decks warm, same document (from /new) | 730 | 83.4 ms | ≤ 50 ms | **fail** | 107.66 |  |
| D5 | edit->decks warm, same document (from /new) | 390 | 256.4 ms | ≤ 50 ms | **fail** | 127.39 |  |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 1440 | 3 cards | ≤ 0 | **fail** | 112.82 |  |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 86.08 | not measured: no strip card in view at this width |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 128.7 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 126.68 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 99.9 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 11.2 ms | ≤ 50 ms | pass | 83.99 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 120 ms | ≤ 16 ms | **fail** | 86.84 | 12 of 12 drawn in the next frame; frame probe p75 57.2 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 126.68 | 12 of 12 drawn in the next frame; frame probe p75 10.6 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 64 ms | ≤ 16 ms | **fail** | 99.9 | 12 of 12 drawn in the next frame; frame probe p75 64.7 ms |
| P3 | filled accents on the viewer bar | 1440 | 0 |  |  | 85.99 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 123.26 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 104.17 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | no | yes | **fail** | 85.99 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 730 | no | yes | **fail** | 123.26 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 390 | no | yes | **fail** | 104.17 | shown: "Arrow keys move. Press ? for every shortcut." |
| H1 | cached at the CDN (x-vercel-cache) | 1440 | HIT | HIT | pass | 113.45 |  |
| H1 | cached at the CDN (x-vercel-cache) | 730 | HIT | HIT | pass | 85.83 |  |
| H1 | cached at the CDN (x-vercel-cache) | 390 | HIT | HIT | pass | 127.59 |  |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 53.2 KB | ≤ 0 KB | **fail** | 113.45 | 4 inline scripts of 2629 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 53.2 KB | ≤ 0 KB | **fail** | 85.83 | 4 inline scripts of 2629 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 53.2 KB | ≤ 0 KB | **fail** | 127.59 | 4 inline scripts of 2629 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 113.45 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 85.83 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 127.59 |  |
| H1 | LCP time | 1440 | 444 ms |  |  | 113.45 | reported |
| H1 | LCP time | 730 | 376 ms |  |  | 85.83 | reported |
| H1 | LCP time | 390 | 408 ms |  |  | 127.59 | reported |
| H2 | home->new warm (document navigation) | 1440 | 334.1 ms | ≤ 50 ms | **fail** | 94.48 |  |
| H2 | home->new warm (document navigation) | 730 | 342 ms | ≤ 50 ms | **fail** | 106.28 |  |
| H2 | home->new warm (document navigation) | 390 | 535.5 ms | ≤ 50 ms | **fail** | 128.72 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 113.45 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 85.83 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 127.59 |  |
