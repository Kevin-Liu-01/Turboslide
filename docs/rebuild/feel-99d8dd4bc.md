# Feel: 99d8dd4bc

Base http://localhost:4368, commit `99d8dd4bc`, 2026-12-15T06:22:38.667Z to 2026-12-15T06:32:33.201Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | every input: Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 78.04 | 80 inputs from 7 rows; 68 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 50.7 | 80 inputs from 7 rows; 68 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 390 | 56 ms | ≤ 50 ms | **fail** | 56.58 | 68 inputs from 6 rows; 68 over the 16 ms reporting floor |
| G1 | every input: the next frame shows the new state | 1440 | 85 % | 100 % | **fail** | 78.04 | 68 of 80 |
| G1 | every input: the next frame shows the new state | 730 | 85 % | 100 % | **fail** | 50.7 | 68 of 80 |
| G1 | every input: the next frame shows the new state | 390 | 82.4 % | 100 % | **fail** | 56.58 | 56 of 68 |
| G2 | durations outside the motion tokens | all | 27 | ≤ 0 | **fail** | 76.1 | nonzero literal times in transition and animation declarations of 123 CSS files; 2 zero durations and 2 ease-in-out beside them; CSS in TSX not read |
| G2 | ease-in (literal and var(--pt-ease-in)) | all | 11 | ≤ 0 | **fail** | 76.1 |  |
| G3 | decks->edit cold, same document | 1440 | 55.1 ms |  |  | 60.79 | reported; the target is warm |
| G3 | decks->edit cold, same document | 730 | 54.7 ms |  |  | 80.57 | reported; the target is warm |
| G3 | decks->edit cold, same document | 390 | 131.5 ms |  |  | 62.91 | reported; the target is warm |
| G3 | decks->edit warm, same document | 1440 | 66.6 ms | ≤ 50 ms | **fail** | 60.79 |  |
| G3 | decks->edit warm, same document | 730 | 63.3 ms | ≤ 50 ms | **fail** | 80.57 |  |
| G3 | decks->edit warm, same document | 390 | 111.5 ms | ≤ 50 ms | **fail** | 62.91 |  |
| G3 | decks->new cold, same document | 1440 | 60.7 ms |  |  | 64.34 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 53.6 ms |  |  | 75.4 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 144.4 ms |  |  | 54.8 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 64.8 ms | ≤ 50 ms | **fail** | 64.34 |  |
| G3 | decks->new warm, same document | 730 | 61.1 ms | ≤ 50 ms | **fail** | 75.4 |  |
| G3 | decks->new warm, same document | 390 | 156.2 ms | ≤ 50 ms | **fail** | 54.8 |  |
| G3 | decks->trash cold, same document | 1440 | 318.1 ms |  |  | 61.99 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 329 ms |  |  | 75.37 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 390.8 ms |  |  | 54.58 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 313.9 ms | ≤ 50 ms | **fail** | 61.99 |  |
| G3 | decks->trash warm, same document | 730 | 320.1 ms | ≤ 50 ms | **fail** | 75.37 |  |
| G3 | decks->trash warm, same document | 390 | 78.6 ms | ≤ 50 ms | **fail** | 54.58 |  |
| G3 | edit->decks cold, same document | 1440 | 71.5 ms |  |  | 58.72 | reported; the target is warm |
| G3 | edit->decks cold, same document | 730 | 333.4 ms |  |  | 78.84 | reported; the target is warm |
| G3 | edit->decks cold, same document | 390 | 187.9 ms |  |  | 68.85 | reported; the target is warm |
| G3 | edit->decks warm, same document | 1440 | 83.5 ms | ≤ 50 ms | **fail** | 58.72 |  |
| G3 | edit->decks warm, same document | 730 | 334.3 ms | ≤ 50 ms | **fail** | 78.84 |  |
| G3 | edit->decks warm, same document | 390 | 202 ms | ≤ 50 ms | **fail** | 68.85 |  |
| G3 | home->decks cold, document navigation | 1440 | 40.8 ms |  |  | 67.67 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 76.9 ms |  |  | 73.78 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 243.6 ms |  |  | 54.8 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 48.8 ms | ≤ 50 ms | pass | 67.67 |  |
| G3 | home->decks warm, document navigation | 730 | 52.8 ms | ≤ 50 ms | **fail** | 73.78 |  |
| G3 | home->decks warm, document navigation | 390 | 272.1 ms | ≤ 50 ms | **fail** | 54.8 |  |
| G3 | home->new cold, document navigation | 1440 | 77 ms |  |  | 64.34 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 68.8 ms |  |  | 67.32 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 175.6 ms |  |  | 56.09 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 49 ms | ≤ 50 ms | pass | 64.34 |  |
| G3 | home->new warm, document navigation | 730 | 68.9 ms | ≤ 50 ms | **fail** | 67.32 |  |
| G3 | home->new warm, document navigation | 390 | 302.2 ms | ≤ 50 ms | **fail** | 56.09 |  |
| G3 | trash->decks cold, same document | 1440 | 326 ms |  |  | 61.99 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 327.1 ms |  |  | 76.7 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 409.6 ms |  |  | 54.37 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 335 ms | ≤ 50 ms | **fail** | 61.99 |  |
| G3 | trash->decks warm, same document | 730 | 331.5 ms | ≤ 50 ms | **fail** | 76.7 |  |
| G3 | trash->decks warm, same document | 390 | 407.8 ms | ≤ 50 ms | **fail** | 54.37 |  |
| G3 | worst warm link | 1440 | 335 ms | ≤ 50 ms | **fail** | 61.07 |  |
| G3 | worst warm link | 730 | 334.3 ms | ≤ 50 ms | **fail** | 78.84 |  |
| G3 | worst warm link | 390 | 407.8 ms | ≤ 50 ms | **fail** | 70.22 |  |
| G4 | decks->edit: the mark drawn and still in every frame | 1440 | no | yes | **fail** | 61.07 | 120 frames sampled, 4 without the drawn mark (svg, skeleton); 3 distinct mark boxes (x,y,w,h: 40,20,24,24 then 12,14,25,16 then 14,10,24,24); view-transition-name none |
| G4 | decks->edit: the mark drawn and still in every frame | 730 | no | yes | **fail** | 77.01 | 120 frames sampled, 76 without the drawn mark (svg, skeleton); 3 distinct mark boxes (x,y,w,h: 20,20,24,24 then 12,14,25,16 then 13,10,24,24); view-transition-name none |
| G4 | decks->edit: the mark drawn and still in every frame | 390 | no | yes | **fail** | 70.22 | 120 frames sampled, 7 without the drawn mark (svg, skeleton); 3 distinct mark boxes (x,y,w,h: 16,20,24,24 then 12,14,25,16 then 8,10,24,24); view-transition-name none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 71.62 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 71.45 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 52.61 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 72.45 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 72.45 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 52.66 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 71.62 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 71.45 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 52.61 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 65.76 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 68.05 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 55.44 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 75.37 |  |
| G5 | /home | 730 | 0 | 0 | pass | 73.62 |  |
| G5 | /home | 390 | 0 | 0 | pass | 50.8 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 67.48 |  |
| G5 | /new | 730 | 0 | 0 | pass | 68.84 |  |
| G5 | /new | 390 | 0 | 0 | pass | 55.4 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 67 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 70.48 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 55.26 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 | no | yes | **fail** | 61.37 | absent today: no element follows the pointer across 3 controls; 2 of them tint their own ground on hover |
| G6 | /decks view and sort keys: one shared hover plate | 730 | no | yes | **fail** | 56.9 | absent today: no element follows the pointer across 3 controls; 2 of them tint their own ground on hover |
| G6 | decks keys: no plate on touch | 390 |  |  |  | 58.6 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 64.23 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | no | yes | **fail** | 55.09 | absent today: no element follows the pointer across 5 controls; 3 of them tint their own ground on hover |
| G6 | editor toolbar: one shared hover plate | 730 | no | yes | **fail** | 63.04 | absent today: no element follows the pointer across 5 controls; 3 of them tint their own ground on hover |
| G6 | menu bar: one shared hover plate | 1440 | no | yes | **fail** | 55.09 | absent today: no element follows the pointer across 5 controls; 5 of them tint their own ground on hover |
| G6 | menu bar: one shared hover plate | 730 | no | yes | **fail** | 61.19 | absent today: no element follows the pointer across 5 controls; 5 of them tint their own ground on hover |
| G6 | menu rows: one shared hover plate | 1440 | no | yes | **fail** | 55.24 | absent today: 4 of 5 rows tint their own ground on hover |
| G6 | menu rows: one shared hover plate | 730 | no | yes | **fail** | 61.19 | absent today: 4 of 5 rows tint their own ground on hover |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 59.18 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | no | yes | **fail** | 58.05 | absent today: no element follows the pointer across 5 controls; 4 of them tint their own ground on hover |
| G6 | viewer toolbar: one shared hover plate | 730 | no | yes | **fail** | 59.15 | absent today: no element follows the pointer across 5 controls; 4 of them tint their own ground on hover |
| G7 | delete a slide: Undo offered and restores it in place | 1440 | yes | yes | pass | 75.64 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 2 role=status regions on the editor |
| G7 | delete a slide: Undo offered and restores it in place | 730 |  |  |  | 51.35 | not measured: the filmstrip is not shown at this width |
| G7 | delete a slide: Undo offered and restores it in place | 390 | yes | yes | pass | 58.12 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 2 role=status regions on the editor |
| G7 | delete an object: Undo offered and restores it in place | 1440 | yes | yes | pass | 75.67 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 730 | yes | yes | pass | 51.72 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 390 | yes | yes | pass | 58.12 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 1440 | yes | yes | pass | 75.67 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 730 | yes | yes | pass | 51.72 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 390 | yes | yes | pass | 58.12 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G8 | Escape closes and returns focus to the trigger in the next frame | 1440 | yes | yes | pass | 54.48 |  |
| G8 | Escape closes and returns focus to the trigger in the next frame | 730 | yes | yes | pass | 63.04 |  |
| G8 | Home and End move to the first and last rows | 1440 | yes | yes | pass | 54.48 | arrange has no enabled row |
| G8 | Home and End move to the first and last rows | 730 | yes | yes | pass | 63.04 | arrange has no enabled row |
| G8 | menu bar keyboard walk | 390 |  |  |  | 64.23 | not measured: no visible menu bar at this width |
| G8 | menu bar: every enabled row reached by the arrows | 1440 | yes | yes | pass | 54.48 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menu bar: every enabled row reached by the arrows | 730 | yes | yes | pass | 63.04 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menus in the top layer | 1440 | yes | yes | pass | 54.48 |  |
| G8 | menus in the top layer | 730 | yes | yes | pass | 63.04 |  |
| G8 | one menu open at a time | 1440 | yes | yes | pass | 54.48 | at most 1 [role=menu] open during the walk |
| G8 | one menu open at a time | 730 | yes | yes | pass | 63.04 | at most 1 [role=menu] open during the walk |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 1440 | no | yes | **fail** | 54.48 | 6 of 7 triggers |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 730 | no | yes | **fail** | 63.04 | 6 of 7 triggers |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 76.1 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 74.09 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 76.1 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | no | yes | **fail** | 64.34 | present |
| G9 | the empty /decks line ("No presentations yet") | 730 | no | yes | **fail** | 67.32 | present |
| G9 | the empty /decks line ("No presentations yet") | 390 | no | yes | **fail** | 56.09 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | no | yes | **fail** | 64.34 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | no | yes | **fail** | 67.32 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | no | yes | **fail** | 56.09 | present |
| G10 | /deck/gt-brand | 1440 | 2,496.9 KB | ≤ 900 KB | **fail** | 71.62 |  |
| G10 | /deck/gt-brand | 730 | 2,496.9 KB | ≤ 900 KB | **fail** | 71.45 |  |
| G10 | /deck/gt-brand | 390 | 2,496.9 KB | ≤ 900 KB | **fail** | 52.61 |  |
| G10 | /decks | 1440 | 1,160.3 KB | ≤ 400 KB | **fail** | 72.45 |  |
| G10 | /decks | 730 | 1,160.3 KB | ≤ 400 KB | **fail** | 72.45 |  |
| G10 | /decks | 390 | 1,160.3 KB | ≤ 400 KB | **fail** | 52.66 |  |
| G10 | /decks/trash | 1440 | 613.5 KB | ≤ 400 KB | **fail** | 71.62 |  |
| G10 | /decks/trash | 730 | 613.5 KB | ≤ 400 KB | **fail** | 71.45 |  |
| G10 | /decks/trash | 390 | 613.5 KB | ≤ 400 KB | **fail** | 52.61 |  |
| G10 | /edit/gt-brand | 1440 | 3,298.5 KB | ≤ 1,600 KB | **fail** | 65.76 |  |
| G10 | /edit/gt-brand | 730 | 3,298.5 KB | ≤ 1,600 KB | **fail** | 68.05 |  |
| G10 | /edit/gt-brand | 390 | 3,298.5 KB | ≤ 1,600 KB | **fail** | 55.44 |  |
| G10 | /home | 1440 | 55.4 KB | ≤ 150 KB | pass | 75.37 |  |
| G10 | /home | 730 | 55.4 KB | ≤ 150 KB | pass | 73.62 |  |
| G10 | /home | 390 | 55.4 KB | ≤ 150 KB | pass | 50.8 |  |
| G10 | /new | 1440 | 3,240.4 KB | ≤ 1,600 KB | **fail** | 67.48 |  |
| G10 | /new | 730 | 3,240.4 KB | ≤ 1,600 KB | **fail** | 68.84 |  |
| G10 | /new | 390 | 3,240.4 KB | ≤ 1,600 KB | **fail** | 55.4 |  |
| G10 | /present/gt-brand | 1440 | 1,593.7 KB | ≤ 900 KB | **fail** | 67 |  |
| G10 | /present/gt-brand | 730 | 1,593.7 KB | ≤ 900 KB | **fail** | 70.48 |  |
| G10 | /present/gt-brand | 390 | 1,593.7 KB | ≤ 900 KB | **fail** | 55.26 |  |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 1440 | 409.6 ms |  |  | 65.76 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 730 | 535.8 ms |  |  | 68.05 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 390 | 1,440.4 ms |  |  | 55.44 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 1440 | 384.8 ms |  |  | 67.48 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 730 | 533.7 ms |  |  | 68.84 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 390 | 1,104.7 ms |  |  | 55.4 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 1440 | 160 ms | ≤ 200 ms | pass | 65.76 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 730 | 216 ms | ≤ 200 ms | **fail** | 68.05 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 390 | 232 ms | ≤ 200 ms | **fail** | 55.44 |  |
| E1 | first drawn frame /new (FCP, cold) | 1440 | 176 ms | ≤ 200 ms | pass | 67.48 |  |
| E1 | first drawn frame /new (FCP, cold) | 730 | 268 ms | ≤ 200 ms | **fail** | 68.84 |  |
| E1 | first drawn frame /new (FCP, cold) | 390 | 164 ms | ≤ 200 ms | pass | 55.4 |  |
| E1 | first write accepted (cold, /new) | 1440 | 804.8 ms | ≤ 600 ms | **fail** | 64.34 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 730 | 306.2 ms | ≤ 600 ms | pass | 67.32 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 390 | 1,206.8 ms | ≤ 600 ms | **fail** | 56.09 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E2 | drag: input to paint per pointermove (frame probe p75) | 1440 | 4 ms | ≤ 16 ms | pass | 69.87 | 19 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 15 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 730 | 7.6 ms | ≤ 16 ms | pass | 53.61 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 13.1 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 390 | 19.2 ms | ≤ 50 ms | pass | 62.39 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 17.7 ms; release wrote 0 revision(s) |
| E2 | pointerdown input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 59.26 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 7.2 ms, second frame 11.9 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 72.07 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 8 ms, second frame 13.8 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 390 | 40 ms | ≤ 50 ms | pass | 64.23 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 31.7 ms, second frame 25.5 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 1440 | 100 % | 100 % | pass | 59.26 | 12 of 12; frames until shown p75 painted 7.2 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 730 | 100 % | 100 % | pass | 72.07 | 12 of 12; frames until shown p75 painted 8 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 390 | 100 % | 100 % | pass | 64.23 | 12 of 12; frames until shown p75 painted 31.8 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 1440 | 8 ms | ≤ 16 ms | pass | 55.87 | 12 of 12 open in the next frame; 0 over the reporting floor; frame probe p75 5.9 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 730 | 8 ms | ≤ 16 ms | pass | 69.14 | 12 of 12 open in the next frame; 0 over the reporting floor; frame probe p75 4.4 ms |
| E3 | menu bar | 390 |  |  |  | 64.23 | not measured: no visible menu bar at this width |
| E3 | moving across the bar switches menus in the next frame | 1440 | 0 % | 100 % | **fail** | 55.87 | 0 of 6; painted p75 12.6 ms after pointerover |
| E3 | moving across the bar switches menus in the next frame | 730 | 0 % | 100 % | **fail** | 69.14 | 0 of 6; painted p75 15.3 ms after pointerover |
| E3 | the menu opens on pointerdown (next frame, before the release) | 1440 | 0 % | 100 % | **fail** | 55.87 | 0 of 12 |
| E3 | the menu opens on pointerdown (next frame, before the release) | 730 | 0 % | 100 % | **fail** | 69.14 | 0 of 12 |
| E4 | phone layout: no overflow, a horizontal filmstrip | 390 | no | yes | **fail** | 66.6 | toolbar rows 1, controls past the edge 4, page overflow false, toolbar scrolls sideways true, More key toolbar.more; filmstrip horizontal at {"x":0,"y":329,"w":390,"h":102,"horizontal":true}, stage {"x":0,"y":84,"w":390,"h":244} |
| E4 | toolbar fits: no wrap, no sideways scroll | 1440 | yes | yes | pass | 60.32 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key none |
| E4 | toolbar fits: no wrap, no sideways scroll | 730 | yes | yes | pass | 75.73 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 65.76 |  |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 730 |  | ≤ 0 |  | 68.05 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 390 | 0 cards | ≤ 0 | pass | 55.44 |  |
| E5 | reorder: the drop is one write | 1440 | 1 writes | 1 | pass | 75.64 |  |
| E5 | reorder: the drop is one write | 730 |  |  |  | 51.35 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the drop is one write | 390 | 1 writes | 1 | pass | 59.35 |  |
| E5 | reorder: the other cards make room while dragging | 1440 | no | yes | **fail** | 75.64 | moved during the drag: {}; order title-1-4ba4,title-2,title-1,title became title-2,title-1,title-1-4ba4,title |
| E5 | reorder: the other cards make room while dragging | 730 |  |  |  | 51.35 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the other cards make room while dragging | 390 | no | yes | **fail** | 59.35 | moved during the drag: {}; order title-1-5354,title-2,title-1,title became title-2,title-1,title-1-5354,title |
| E6 | keypress input to paint (Event Timing p75) | 1440 | 16 ms | ≤ 16 ms | pass | 76.05 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 7 ms |
| E6 | keypress input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 52.36 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 8.9 ms |
| E6 | keypress input to paint (Event Timing p75) | 390 | 32 ms | ≤ 50 ms | pass | 62.07 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 16.5 ms |
| E6 | the caret in the second click's next frame | 1440 | yes | yes | pass | 76.05 | caret drawn 49.7 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 730 | yes | yes | pass | 52.36 | caret drawn 51.4 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 390 | yes | yes | pass | 62.07 | caret drawn 149 ms after the second press (frame 1) |
| E7 | deleting a slide offers Undo in the toast | 1440 | yes | yes | pass | 75.64 | "Slide deletedUndo" |
| E7 | deleting a slide offers Undo in the toast | 730 |  |  |  | 51.35 | not measured: the filmstrip is not shown at this width |
| E7 | deleting a slide offers Undo in the toast | 390 | yes | yes | pass | 58.12 | "Slide deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 1440 | yes | yes | pass | 75.67 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 730 | yes | yes | pass | 51.72 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 390 | yes | yes | pass | 58.12 | "Text box deletedUndo" |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 77.31 | 0 of 12 results in the next frame; 0 showed no change; frame probe p75 0.8 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 52.95 | 0 of 12 results in the next frame; 0 showed no change; frame probe p75 0.8 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 390 | 48 ms | ≤ 50 ms | pass | 62.79 | 0 of 12 results in the next frame; 0 showed no change; frame probe p75 35.6 ms |
| E8 | looping animations during a save | 1440 | 0 | ≤ 0 | pass | 76.56 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 543 frames sampled; an export was not driven |
| E8 | looping animations during a save | 730 | 0 | ≤ 0 | pass | 51.35 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 530 frames sampled; an export was not driven |
| E8 | looping animations during a save | 390 | 0 | ≤ 0 | pass | 60.08 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 531 frames sampled; an export was not driven |
| E9 | click to the first slideshow frame (painted, p75) | 1440 | 12.8 ms | ≤ 50 ms | pass | 55.62 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 730 | 12.5 ms | ≤ 50 ms | pass | 59.74 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 390 | 65.6 ms | ≤ 50 ms | **fail** | 59.98 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 56 ms |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 72.45 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 72.45 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 52.66 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 61.37 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 56.9 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 58.6 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D2 | no view switch or sort while the list is empty | 1440 | no | yes | **fail** | 61.37 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 730 | no | yes | **fail** | 56.9 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 390 | no | yes | **fail** | 58.6 | shown: home.view.grid, home.view.list, home.sort |
| D2 | ways to start a presentation on an empty list | 1440 | 2 | 1 | **fail** | 61.37 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 730 | 2 | 1 | **fail** | 56.9 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 390 | 2 | 1 | **fail** | 58.6 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D3 | decks->edit warm, same document | 1440 | 66.6 ms | ≤ 50 ms | **fail** | 60.79 |  |
| D3 | decks->edit warm, same document | 730 | 63.3 ms | ≤ 50 ms | **fail** | 80.57 |  |
| D3 | decks->edit warm, same document | 390 | 111.5 ms | ≤ 50 ms | **fail** | 62.91 |  |
| D4 | / focuses search | 1440 | no | yes | **fail** | 61.37 | focus on BODY |
| D4 | / focuses search | 730 | no | yes | **fail** | 56.9 | focus on BODY |
| D4 | / focuses search | 390 | no | yes | **fail** | 58.6 | focus on BODY |
| D4 | arrow keys walk the cards | 1440 | no | yes | **fail** | 76.65 | 2 cards; from home.open.untitled-20261215-sq64r4znv254mub3zzvo4d5ite: ArrowRight to home.open.untitled-20261215-sq64r4znv254mub3zzvo4d5ite, ArrowDown to home.open.untitled-20261215-sq64r4znv254mub3zzvo4d5ite |
| D4 | arrow keys walk the cards | 730 | no | yes | **fail** | 51.72 | 2 cards; from home.open.untitled-20261215-pfi4oalhgjvqopwabmysxk7luu: ArrowRight to home.open.untitled-20261215-pfi4oalhgjvqopwabmysxk7luu, ArrowDown to home.open.untitled-20261215-pfi4oalhgjvqopwabmysxk7luu |
| D4 | arrow keys walk the cards | 390 | no | yes | **fail** | 56.11 | 2 cards; from home.open.untitled-20261215-ioklmvey4f6onctigivcj5pmeq: ArrowRight to home.open.untitled-20261215-ioklmvey4f6onctigivcj5pmeq, ArrowDown to home.open.untitled-20261215-ioklmvey4f6onctigivcj5pmeq |
| D4 | Delete on a focused card moves it to the trash with Undo | 1440 | no | yes | **fail** | 78.04 | card hidden false; snackbar not shown; restored false |
| D4 | Delete on a focused card moves it to the trash with Undo | 730 | no | yes | **fail** | 50.7 | card hidden false; snackbar not shown; restored false |
| D4 | Delete on a focused card moves it to the trash with Undo | 390 | no | yes | **fail** | 56.58 | card hidden false; snackbar not shown; restored false |
| D4 | Enter on a focused card opens it | 1440 | yes | yes | pass | 78.04 |  |
| D4 | Enter on a focused card opens it | 730 | yes | yes | pass | 50.7 |  |
| D4 | Enter on a focused card opens it | 390 | yes | yes | pass | 56.58 |  |
| D4 | search filters the list: input to paint, Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 76.65 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 9.9 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 50.7 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 10.3 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 390 | 24 ms | ≤ 50 ms | pass | 56.58 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 12.8 ms); 10 over the reporting floor |
| D5 | edit->decks warm, same document | 1440 | 83.5 ms | ≤ 50 ms | **fail** | 58.72 |  |
| D5 | edit->decks warm, same document | 730 | 334.3 ms | ≤ 50 ms | **fail** | 78.84 |  |
| D5 | edit->decks warm, same document | 390 | 202 ms | ≤ 50 ms | **fail** | 68.85 |  |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 71.62 |  |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 71.45 | not measured: no strip card in view at this width |
| P1 | blank strip cards at 0.5, 1, 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 52.61 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 56.9 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 58.6 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 10.5 ms | ≤ 50 ms | pass | 61.37 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 58.13 | 12 of 12 drawn in the next frame; frame probe p75 12.4 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 56.9 | 12 of 12 drawn in the next frame; frame probe p75 12.6 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 56 ms | ≤ 16 ms | **fail** | 58.6 | 12 of 12 drawn in the next frame; frame probe p75 51.7 ms |
| P3 | filled accents on the viewer bar | 1440 | 0 |  |  | 58.05 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 60.56 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 59.18 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | no | yes | **fail** | 58.05 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 730 | no | yes | **fail** | 60.56 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 390 | no | yes | **fail** | 59.18 | shown: "Arrow keys move. Press ? for every shortcut." |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 55.4 KB | ≤ 0 KB | **fail** | 75.37 | 3 inline scripts of 2032 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 55.4 KB | ≤ 0 KB | **fail** | 73.62 | 3 inline scripts of 2032 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 55.4 KB | ≤ 0 KB | **fail** | 50.8 | 3 inline scripts of 2032 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 75.37 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 73.62 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 50.8 |  |
| H1 | LCP time | 1440 | 280 ms |  |  | 75.37 | reported |
| H1 | LCP time | 730 | 164 ms |  |  | 73.62 | reported |
| H1 | LCP time | 390 | 252 ms |  |  | 50.8 | reported |
| H2 | home->new warm (document navigation) | 1440 | 49 ms | ≤ 50 ms | pass | 64.34 |  |
| H2 | home->new warm (document navigation) | 730 | 68.9 ms | ≤ 50 ms | **fail** | 67.32 |  |
| H2 | home->new warm (document navigation) | 390 | 302.2 ms | ≤ 50 ms | **fail** | 56.09 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 75.37 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 73.62 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 50.8 |  |
