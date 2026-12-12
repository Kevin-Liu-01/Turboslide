# Feel: before-local

Base http://localhost:4371, commit `8e9525831`, 2026-12-12T06:09:07.915Z to 2026-12-12T06:23:00.193Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

The Mac was shared and loaded (1 minute load average 71 to 135 through the run). A first full run of the same build ran from 05:56 to 06:07 UTC (its JSON is .turboslide/feel/before-local/run-a-feel-before-local.json; its 730 reorder and delete rows are void, the harness has since skipped a hidden filmstrip). Against this run it flips pass and fail on 11 entries: E1 /new FCP at 1440 (244 ms fail, here 60 ms pass), E1 first write at 1440 (569.2 ms pass, here 1,317.8 ms fail), E5 blank cards on /edit at 1440 (1, here 0), E6 keypress at 1440 (16 ms pass, here 24 ms fail) and at 390 (56 ms fail, here 32 ms pass), G5 /deck/gt-brand at 730 (CLS 0.1464 fail from a shift of the sheet and stage at 215 ms, here 0), E1 /edit FCP at 730 (92 ms pass, here 300 ms fail), G3 and D5 edit->decks at 730 (42.8 ms pass, here 58.9 ms fail), E7 undo and redo at 390 (360 ms fail, here 40 ms pass) and G1 at 390 (56 ms fail, here 48 ms pass). A single run is not a verdict on those rows.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | every input: Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 133 | 80 inputs from 7 rows; 67 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 102.66 | 80 inputs from 7 rows; 65 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 390 | 48 ms | ≤ 50 ms | pass | 105.22 | 68 inputs from 6 rows; 68 over the 16 ms reporting floor |
| G1 | every input: the next frame shows the new state | 1440 | 85 % | 100 % | **fail** | 133 | 68 of 80 |
| G1 | every input: the next frame shows the new state | 730 | 86.3 % | 100 % | **fail** | 102.66 | 69 of 80 |
| G1 | every input: the next frame shows the new state | 390 | 83.8 % | 100 % | **fail** | 105.22 | 57 of 68 |
| G2 | durations outside the motion tokens | all | 27 | ≤ 0 | **fail** | 98.23 | nonzero literal times in transition and animation declarations of 123 CSS files; 2 zero durations and 2 ease-in-out beside them; CSS in TSX not read |
| G2 | ease-in (literal and var(--pt-ease-in)) | all | 11 | ≤ 0 | **fail** | 98.23 |  |
| G3 | decks->edit cold, same document | 1440 | 87.6 ms |  |  | 84.05 | reported; the target is warm |
| G3 | decks->edit cold, same document | 730 | 85 ms |  |  | 100.27 | reported; the target is warm |
| G3 | decks->edit cold, same document | 390 | 54.5 ms |  |  | 97.9 | reported; the target is warm |
| G3 | decks->edit warm, same document | 1440 | 84.8 ms | ≤ 50 ms | **fail** | 84.05 |  |
| G3 | decks->edit warm, same document | 730 | 83 ms | ≤ 50 ms | **fail** | 100.27 |  |
| G3 | decks->edit warm, same document | 390 | 56.2 ms | ≤ 50 ms | **fail** | 97.9 |  |
| G3 | decks->new cold, same document | 1440 | 68.8 ms |  |  | 86.28 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 73.6 ms |  |  | 101.77 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 95.1 ms |  |  | 100.33 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 63.6 ms | ≤ 50 ms | **fail** | 86.28 |  |
| G3 | decks->new warm, same document | 730 | 63.7 ms | ≤ 50 ms | **fail** | 101.77 |  |
| G3 | decks->new warm, same document | 390 | 103.4 ms | ≤ 50 ms | **fail** | 100.33 |  |
| G3 | decks->trash cold, same document | 1440 | 55.8 ms |  |  | 84.01 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 38.9 ms |  |  | 104.51 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 80.3 ms |  |  | 99.18 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 38.5 ms | ≤ 50 ms | pass | 84.01 |  |
| G3 | decks->trash warm, same document | 730 | 40.9 ms | ≤ 50 ms | pass | 104.51 |  |
| G3 | decks->trash warm, same document | 390 | 90.1 ms | ≤ 50 ms | **fail** | 99.18 |  |
| G3 | edit->decks cold, same document | 1440 | 32.5 ms |  |  | 86.41 | reported; the target is warm |
| G3 | edit->decks cold, same document | 730 | 36.8 ms |  |  | 102.78 | reported; the target is warm |
| G3 | edit->decks cold, same document | 390 | 159.6 ms |  |  | 98.03 | reported; the target is warm |
| G3 | edit->decks warm, same document | 1440 | 64.9 ms | ≤ 50 ms | **fail** | 86.41 |  |
| G3 | edit->decks warm, same document | 730 | 58.9 ms | ≤ 50 ms | **fail** | 102.78 |  |
| G3 | edit->decks warm, same document | 390 | 185.5 ms | ≤ 50 ms | **fail** | 98.03 |  |
| G3 | home->decks cold, document navigation | 1440 | 192.9 ms |  |  | 86.34 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 60.8 ms |  |  | 106.71 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 287.7 ms |  |  | 100.71 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 163.2 ms | ≤ 50 ms | **fail** | 86.34 |  |
| G3 | home->decks warm, document navigation | 730 | 65 ms | ≤ 50 ms | **fail** | 106.71 |  |
| G3 | home->decks warm, document navigation | 390 | 188.4 ms | ≤ 50 ms | **fail** | 100.71 |  |
| G3 | home->new cold, document navigation | 1440 | 417.1 ms |  |  | 84.28 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 209 ms |  |  | 109.38 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 208.7 ms |  |  | 100.6 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 261.1 ms | ≤ 50 ms | **fail** | 84.28 |  |
| G3 | home->new warm, document navigation | 730 | 109 ms | ≤ 50 ms | **fail** | 109.38 |  |
| G3 | home->new warm, document navigation | 390 | 237.5 ms | ≤ 50 ms | **fail** | 100.6 |  |
| G3 | trash->decks cold, same document | 1440 | 60.7 ms |  |  | 82.57 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 49.6 ms |  |  | 102.87 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 233.4 ms |  |  | 98.77 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 60.4 ms | ≤ 50 ms | **fail** | 82.57 |  |
| G3 | trash->decks warm, same document | 730 | 60.3 ms | ≤ 50 ms | **fail** | 102.87 |  |
| G3 | trash->decks warm, same document | 390 | 279.1 ms | ≤ 50 ms | **fail** | 98.77 |  |
| G3 | worst warm link | 1440 | 261.1 ms | ≤ 50 ms | **fail** | 83.74 |  |
| G3 | worst warm link | 730 | 109 ms | ≤ 50 ms | **fail** | 99.59 |  |
| G3 | worst warm link | 390 | 279.1 ms | ≤ 50 ms | **fail** | 97.55 |  |
| G4 | decks->edit: the mark drawn and still in every frame | 1440 | no | yes | **fail** | 83.74 | 120 frames sampled, 0 without the drawn mark (svg); 2 distinct mark boxes (x,y,w,h: 40,20,24,24 then 14,10,24,24); view-transition-name none |
| G4 | decks->edit: the mark drawn and still in every frame | 730 | no | yes | **fail** | 98.34 | 120 frames sampled, 0 without the drawn mark (svg); 2 distinct mark boxes (x,y,w,h: 20,20,24,24 then 13,10,24,24); view-transition-name none |
| G4 | decks->edit: the mark drawn and still in every frame | 390 | no | yes | **fail** | 97.55 | 120 frames sampled, 4 without the drawn mark (skeleton, svg); 2 distinct mark boxes (x,y,w,h: 12,14,25,16 then 8,10,24,24); view-transition-name none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 84.85 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 129.15 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 98.41 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 89.18 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 126.22 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 102.74 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 87.89 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 127.16 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 99.15 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 79.99 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 114.73 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 99.82 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 91.94 |  |
| G5 | /home | 730 | 0 | 0 | pass | 125.37 |  |
| G5 | /home | 390 | 0 | 0 | pass | 102.8 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 80.34 |  |
| G5 | /new | 730 | 0 | 0 | pass | 121.86 |  |
| G5 | /new | 390 | 0 | 0 | pass | 99.46 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 82.33 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 125.41 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 96.78 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 | no | yes | **fail** | 115.08 | absent today: no element follows the pointer across 3 controls; 2 of them tint their own ground on hover |
| G6 | /decks view and sort keys: one shared hover plate | 730 | no | yes | **fail** | 93.73 | absent today: no element follows the pointer across 3 controls; 2 of them tint their own ground on hover |
| G6 | decks keys: no plate on touch | 390 |  |  |  | 94.03 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 97.07 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | no | yes | **fail** | 71.18 | absent today: no element follows the pointer across 5 controls; 3 of them tint their own ground on hover |
| G6 | editor toolbar: one shared hover plate | 730 | no | yes | **fail** | 95.82 | absent today: no element follows the pointer across 5 controls; 3 of them tint their own ground on hover |
| G6 | menu bar: one shared hover plate | 1440 | no | yes | **fail** | 75.97 | absent today: no element follows the pointer across 5 controls; 5 of them tint their own ground on hover |
| G6 | menu bar: one shared hover plate | 730 | no | yes | **fail** | 95.82 | absent today: no element follows the pointer across 5 controls; 5 of them tint their own ground on hover |
| G6 | menu rows: one shared hover plate | 1440 | no | yes | **fail** | 82.46 | absent today: 4 of 5 rows tint their own ground on hover |
| G6 | menu rows: one shared hover plate | 730 | no | yes | **fail** | 95.82 | absent today: 4 of 5 rows tint their own ground on hover |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 92.98 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | no | yes | **fail** | 97.42 | absent today: no element follows the pointer across 5 controls; 4 of them tint their own ground on hover |
| G6 | viewer toolbar: one shared hover plate | 730 | no | yes | **fail** | 96.57 | absent today: no element follows the pointer across 5 controls; 4 of them tint their own ground on hover |
| G7 | delete a slide: Undo offered and restores it in place | 1440 | yes | yes | pass | 125.64 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 2 role=status regions on the editor |
| G7 | delete a slide: Undo offered and restores it in place | 730 |  |  |  | 95.21 | not measured: the filmstrip is not shown at this width |
| G7 | delete a slide: Undo offered and restores it in place | 390 | yes | yes | pass | 97.72 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 2 role=status regions on the editor |
| G7 | delete an object: Undo offered and restores it in place | 1440 | yes | yes | pass | 127.43 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 730 | yes | yes | pass | 95.21 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 390 | yes | yes | pass | 97.72 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 1440 | yes | yes | pass | 129.96 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 730 | yes | yes | pass | 100.88 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 390 | yes | yes | pass | 97.58 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G8 | Escape closes and returns focus to the trigger in the next frame | 1440 | yes | yes | pass | 71.18 |  |
| G8 | Escape closes and returns focus to the trigger in the next frame | 730 | yes | yes | pass | 97.2 |  |
| G8 | Home and End move to the first and last rows | 1440 | yes | yes | pass | 71.18 | arrange has no enabled row |
| G8 | Home and End move to the first and last rows | 730 | yes | yes | pass | 97.2 | arrange has no enabled row |
| G8 | menu bar keyboard walk | 390 |  |  |  | 97.07 | not measured: no visible menu bar at this width |
| G8 | menu bar: every enabled row reached by the arrows | 1440 | yes | yes | pass | 71.18 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menu bar: every enabled row reached by the arrows | 730 | yes | yes | pass | 97.2 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menus in the top layer | 1440 | yes | yes | pass | 71.18 |  |
| G8 | menus in the top layer | 730 | yes | yes | pass | 97.2 |  |
| G8 | one menu open at a time | 1440 | yes | yes | pass | 71.18 | at most 1 [role=menu] open during the walk |
| G8 | one menu open at a time | 730 | yes | yes | pass | 97.2 | at most 1 [role=menu] open during the walk |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 1440 | no | yes | **fail** | 71.18 | 6 of 7 triggers |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 730 | no | yes | **fail** | 97.2 | 6 of 7 triggers |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 96.07 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 95.18 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 96.77 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | no | yes | **fail** | 84.28 | present |
| G9 | the empty /decks line ("No presentations yet") | 730 | no | yes | **fail** | 109.38 | present |
| G9 | the empty /decks line ("No presentations yet") | 390 | no | yes | **fail** | 100.6 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | no | yes | **fail** | 84.28 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | no | yes | **fail** | 109.38 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | no | yes | **fail** | 100.6 | present |
| G10 | /deck/gt-brand | 1440 | 2,379.5 KB | ≤ 900 KB | **fail** | 84.85 |  |
| G10 | /deck/gt-brand | 730 | 2,379.5 KB | ≤ 900 KB | **fail** | 129.15 |  |
| G10 | /deck/gt-brand | 390 | 2,379.5 KB | ≤ 900 KB | **fail** | 98.41 |  |
| G10 | /decks | 1440 | 1,315.3 KB | ≤ 400 KB | **fail** | 89.18 |  |
| G10 | /decks | 730 | 1,315.3 KB | ≤ 400 KB | **fail** | 126.22 |  |
| G10 | /decks | 390 | 1,315.3 KB | ≤ 400 KB | **fail** | 102.74 |  |
| G10 | /decks/trash | 1440 | 569.5 KB | ≤ 400 KB | **fail** | 87.89 |  |
| G10 | /decks/trash | 730 | 569.5 KB | ≤ 400 KB | **fail** | 127.16 |  |
| G10 | /decks/trash | 390 | 569.5 KB | ≤ 400 KB | **fail** | 99.15 |  |
| G10 | /edit/gt-brand | 1440 | 2,918 KB | ≤ 1,600 KB | **fail** | 79.99 |  |
| G10 | /edit/gt-brand | 730 | 2,918 KB | ≤ 1,600 KB | **fail** | 114.73 |  |
| G10 | /edit/gt-brand | 390 | 2,918 KB | ≤ 1,600 KB | **fail** | 99.82 |  |
| G10 | /home | 1440 | 53.2 KB | ≤ 150 KB | pass | 91.94 |  |
| G10 | /home | 730 | 53.2 KB | ≤ 150 KB | pass | 125.37 |  |
| G10 | /home | 390 | 53.2 KB | ≤ 150 KB | pass | 102.8 |  |
| G10 | /new | 1440 | 2,922.3 KB | ≤ 1,600 KB | **fail** | 80.34 |  |
| G10 | /new | 730 | 2,922.3 KB | ≤ 1,600 KB | **fail** | 121.86 |  |
| G10 | /new | 390 | 2,922.3 KB | ≤ 1,600 KB | **fail** | 99.46 |  |
| G10 | /present/gt-brand | 1440 | 1,407.1 KB | ≤ 900 KB | **fail** | 82.33 |  |
| G10 | /present/gt-brand | 730 | 1,407.1 KB | ≤ 900 KB | **fail** | 125.41 |  |
| G10 | /present/gt-brand | 390 | 1,407.1 KB | ≤ 900 KB | **fail** | 96.78 |  |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 1440 | 936.9 ms |  |  | 79.99 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 730 | 491.4 ms |  |  | 114.73 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 390 | 1,641.9 ms |  |  | 99.82 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 1440 | 331.2 ms |  |  | 80.34 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 730 | 229.7 ms |  |  | 121.86 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 390 | 682.8 ms |  |  | 99.46 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 1440 | 480 ms | ≤ 200 ms | **fail** | 79.99 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 730 | 300 ms | ≤ 200 ms | **fail** | 114.73 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 390 | 584 ms | ≤ 200 ms | **fail** | 99.82 |  |
| E1 | first drawn frame /new (FCP, cold) | 1440 | 60 ms | ≤ 200 ms | pass | 80.34 |  |
| E1 | first drawn frame /new (FCP, cold) | 730 | 72 ms | ≤ 200 ms | pass | 121.86 |  |
| E1 | first drawn frame /new (FCP, cold) | 390 | 128 ms | ≤ 200 ms | pass | 99.46 |  |
| E1 | first write accepted (cold, /new) | 1440 | 1,317.8 ms | ≤ 600 ms | **fail** | 84.28 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 730 | 287.8 ms | ≤ 600 ms | pass | 109.38 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 390 | 803.7 ms | ≤ 600 ms | **fail** | 100.6 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E2 | drag: input to paint per pointermove (frame probe p75) | 1440 | 9.4 ms | ≤ 16 ms | pass | 128.37 | 19 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 47.3 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 730 | 9.2 ms | ≤ 16 ms | pass | 91.08 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 15.2 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 390 | 17.7 ms | ≤ 50 ms | pass | 90.88 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 17 ms; release wrote 0 revision(s) |
| E2 | pointerdown input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 77.4 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 6.7 ms, second frame 13.8 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 93.54 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 8.1 ms, second frame 14.8 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 390 | 40 ms | ≤ 50 ms | pass | 97.07 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 26.2 ms, second frame 23.5 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 1440 | 100 % | 100 % | pass | 77.4 | 12 of 12; frames until shown p75 painted 6.7 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 730 | 100 % | 100 % | pass | 93.54 | 12 of 12; frames until shown p75 painted 8.1 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 390 | 100 % | 100 % | pass | 97.07 | 12 of 12; frames until shown p75 painted 26.3 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 1440 | 8 ms | ≤ 16 ms | pass | 74.66 | 12 of 12 open in the next frame; 0 over the reporting floor; frame probe p75 5.9 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 730 | 8 ms | ≤ 16 ms | pass | 95.07 | 12 of 12 open in the next frame; 0 over the reporting floor; frame probe p75 6.4 ms |
| E3 | menu bar | 390 |  |  |  | 97.07 | not measured: no visible menu bar at this width |
| E3 | moving across the bar switches menus in the next frame | 1440 | 0 % | 100 % | **fail** | 74.66 | 0 of 6; painted p75 136.5 ms after pointerover |
| E3 | moving across the bar switches menus in the next frame | 730 | 0 % | 100 % | **fail** | 95.07 | 0 of 6; painted p75 16.9 ms after pointerover |
| E3 | the menu opens on pointerdown (next frame, before the release) | 1440 | 0 % | 100 % | **fail** | 74.66 | 0 of 12 |
| E3 | the menu opens on pointerdown (next frame, before the release) | 730 | 0 % | 100 % | **fail** | 95.07 | 0 of 12 |
| E4 | phone layout: no overflow, a horizontal filmstrip | 390 | no | yes | **fail** | 97.48 | toolbar rows 1, controls past the edge 4, page overflow false, toolbar scrolls sideways true, More key toolbar.more; filmstrip horizontal at {"x":0,"y":329,"w":390,"h":102,"horizontal":true}, stage {"x":0,"y":84,"w":390,"h":244} |
| E4 | toolbar fits: no wrap, no sideways scroll | 1440 | yes | yes | pass | 78.92 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key none |
| E4 | toolbar fits: no wrap, no sideways scroll | 730 | yes | yes | pass | 94.02 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 79.99 |  |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 730 |  | ≤ 0 |  | 114.73 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 390 | 0 cards | ≤ 0 | pass | 99.82 |  |
| E5 | reorder: the drop is one write | 1440 | 1 writes | 1 | pass | 124.82 |  |
| E5 | reorder: the drop is one write | 730 |  |  |  | 90.96 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the drop is one write | 390 | 1 writes | 1 | pass | 94.21 |  |
| E5 | reorder: the other cards make room while dragging | 1440 | no | yes | **fail** | 124.82 | moved during the drag: {}; order title-1-983b,title-2,title-1,title became title-2,title-1,title-1-983b,title |
| E5 | reorder: the other cards make room while dragging | 730 |  |  |  | 90.96 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the other cards make room while dragging | 390 | no | yes | **fail** | 94.21 | moved during the drag: {}; order title-1-37ac,title-2,title-1,title became title-2,title-1,title-1-37ac,title |
| E6 | keypress input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 135.18 | 12 of 12 letters on screen in the next frame; 11 over the reporting floor; frame probe p75 9.2 ms |
| E6 | keypress input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 88.99 | 12 of 12 letters on screen in the next frame; 11 over the reporting floor; frame probe p75 9.8 ms |
| E6 | keypress input to paint (Event Timing p75) | 390 | 32 ms | ≤ 50 ms | pass | 93.86 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 13.9 ms |
| E6 | the caret in the second click's next frame | 1440 | yes | yes | pass | 135.18 | caret drawn 48.5 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 730 | yes | yes | pass | 88.99 | caret drawn 55.8 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 390 | yes | yes | pass | 93.86 | caret drawn 123.9 ms after the second press (frame 1) |
| E7 | deleting a slide offers Undo in the toast | 1440 | yes | yes | pass | 125.64 | "Slide deletedUndo" |
| E7 | deleting a slide offers Undo in the toast | 730 |  |  |  | 95.21 | not measured: the filmstrip is not shown at this width |
| E7 | deleting a slide offers Undo in the toast | 390 | yes | yes | pass | 97.72 | "Slide deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 1440 | yes | yes | pass | 127.43 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 730 | yes | yes | pass | 95.21 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 390 | yes | yes | pass | 97.72 | "Text box deletedUndo" |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 1440 | 216 ms | ≤ 16 ms | **fail** | 131.5 | 0 of 12 results in the next frame; 0 showed no change; frame probe p75 0.7 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 730 | 168 ms | ≤ 16 ms | **fail** | 87.24 | 1 of 12 results in the next frame; 0 showed no change; frame probe p75 0.7 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 390 | 40 ms | ≤ 50 ms | pass | 92.94 | 1 of 12 results in the next frame; 0 showed no change; frame probe p75 32.2 ms |
| E8 | looping animations during a save | 1440 | 0 | ≤ 0 | pass | 128.9 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 544 frames sampled; an export was not driven |
| E8 | looping animations during a save | 730 | 0 | ≤ 0 | pass | 90.96 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 571 frames sampled; an export was not driven |
| E8 | looping animations during a save | 390 | 0 | ≤ 0 | pass | 93.18 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 515 frames sampled; an export was not driven |
| E9 | click to the first slideshow frame (painted, p75) | 1440 | 12.3 ms | ≤ 50 ms | pass | 89.93 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 730 | 11.5 ms | ≤ 50 ms | pass | 99.54 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 390 | 58.4 ms | ≤ 50 ms | **fail** | 94.29 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 64 ms |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 89.18 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 126.22 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 102.74 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 118.04 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 93.73 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 94.03 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D2 | no view switch or sort while the list is empty | 1440 | no | yes | **fail** | 115.08 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 730 | no | yes | **fail** | 93.73 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 390 | no | yes | **fail** | 94.03 | shown: home.view.grid, home.view.list, home.sort |
| D2 | ways to start a presentation on an empty list | 1440 | 2 | 1 | **fail** | 115.08 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 730 | 2 | 1 | **fail** | 93.73 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 390 | 2 | 1 | **fail** | 94.03 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D3 | decks->edit warm, same document | 1440 | 84.8 ms | ≤ 50 ms | **fail** | 84.05 |  |
| D3 | decks->edit warm, same document | 730 | 83 ms | ≤ 50 ms | **fail** | 100.27 |  |
| D3 | decks->edit warm, same document | 390 | 56.2 ms | ≤ 50 ms | **fail** | 97.9 |  |
| D4 | / focuses search | 1440 | no | yes | **fail** | 115.08 | focus on BODY |
| D4 | / focuses search | 730 | no | yes | **fail** | 93.73 | focus on BODY |
| D4 | / focuses search | 390 | no | yes | **fail** | 94.03 | focus on BODY |
| D4 | arrow keys walk the cards | 1440 | no | yes | **fail** | 129.96 | 2 cards; from home.open.untitled-20261212-cvn5l35bwonfxsxd7s6inn6bi4: ArrowRight to home.open.untitled-20261212-cvn5l35bwonfxsxd7s6inn6bi4, ArrowDown to home.open.untitled-20261212-cvn5l35bwonfxsxd7s6inn6bi4 |
| D4 | arrow keys walk the cards | 730 | no | yes | **fail** | 103.93 | 2 cards; from home.open.untitled-20261212-cduffp3fvfrdfueiis3fi65gxy: ArrowRight to home.open.untitled-20261212-cduffp3fvfrdfueiis3fi65gxy, ArrowDown to home.open.untitled-20261212-cduffp3fvfrdfueiis3fi65gxy |
| D4 | arrow keys walk the cards | 390 | no | yes | **fail** | 99.05 | 2 cards; from home.open.untitled-20261212-yafbfplhisnlcpom4b4zmw5zo4: ArrowRight to home.open.untitled-20261212-yafbfplhisnlcpom4b4zmw5zo4, ArrowDown to home.open.untitled-20261212-yafbfplhisnlcpom4b4zmw5zo4 |
| D4 | Delete on a focused card moves it to the trash with Undo | 1440 | no | yes | **fail** | 133 | card hidden false; snackbar not shown; restored false |
| D4 | Delete on a focused card moves it to the trash with Undo | 730 | no | yes | **fail** | 102.9 | card hidden false; snackbar not shown; restored false |
| D4 | Delete on a focused card moves it to the trash with Undo | 390 | no | yes | **fail** | 99.05 | card hidden false; snackbar not shown; restored false |
| D4 | Enter on a focused card opens it | 1440 | yes | yes | pass | 133 |  |
| D4 | Enter on a focused card opens it | 730 | yes | yes | pass | 102.9 |  |
| D4 | Enter on a focused card opens it | 390 | yes | yes | pass | 105.22 |  |
| D4 | search filters the list: input to paint, Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 133 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 6.4 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 730 | 80 ms | ≤ 16 ms | **fail** | 102.9 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 52.9 ms); 9 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 390 | 32 ms | ≤ 50 ms | pass | 99.05 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 13.9 ms); 10 over the reporting floor |
| D5 | edit->decks warm, same document | 1440 | 64.9 ms | ≤ 50 ms | **fail** | 86.41 |  |
| D5 | edit->decks warm, same document | 730 | 58.9 ms | ≤ 50 ms | **fail** | 102.78 |  |
| D5 | edit->decks warm, same document | 390 | 185.5 ms | ≤ 50 ms | **fail** | 98.03 |  |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 1440 | 3 cards | ≤ 0 | **fail** | 84.85 |  |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 129.15 | not measured: no strip card in view at this width |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 98.41 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 94.92 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 94.03 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 11.6 ms | ≤ 50 ms | pass | 107.34 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 128 ms | ≤ 16 ms | **fail** | 104.67 | 12 of 12 drawn in the next frame; frame probe p75 58.7 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 112 ms | ≤ 16 ms | **fail** | 94.92 | 12 of 12 drawn in the next frame; frame probe p75 14.4 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 48 ms | ≤ 16 ms | **fail** | 94.03 | 12 of 12 drawn in the next frame; frame probe p75 42.5 ms |
| P3 | filled accents on the viewer bar | 1440 | 0 |  |  | 93.45 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 100.62 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 92.98 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | no | yes | **fail** | 93.45 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 730 | no | yes | **fail** | 100.62 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 390 | no | yes | **fail** | 92.98 | shown: "Arrow keys move. Press ? for every shortcut." |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 53.2 KB | ≤ 0 KB | **fail** | 91.94 | 4 inline scripts of 2629 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 53.2 KB | ≤ 0 KB | **fail** | 125.37 | 4 inline scripts of 2629 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 53.2 KB | ≤ 0 KB | **fail** | 102.8 | 4 inline scripts of 2629 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 91.94 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 125.37 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 102.8 |  |
| H1 | LCP time | 1440 | 208 ms |  |  | 91.94 | reported |
| H1 | LCP time | 730 | 640 ms |  |  | 125.37 | reported |
| H1 | LCP time | 390 | 288 ms |  |  | 102.8 | reported |
| H2 | home->new warm (document navigation) | 1440 | 261.1 ms | ≤ 50 ms | **fail** | 84.28 |  |
| H2 | home->new warm (document navigation) | 730 | 109 ms | ≤ 50 ms | **fail** | 109.38 |  |
| H2 | home->new warm (document navigation) | 390 | 237.5 ms | ≤ 50 ms | **fail** | 100.6 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 91.94 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 125.37 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 102.8 |  |
