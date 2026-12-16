# Feel: 6238b3b9f

Base http://localhost:4368, commit `6238b3b9f`, 2026-12-16T09:08:44.561Z to 2026-12-16T09:17:07.739Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

The merged tree of the seven lanes on `next start` (tmp store, memory realtime), run once at a 1 minute load average of 10 to 23. Against `feel-before-local` (the Vite build of `8e9525831`, read at a load of 71 to 135) the 269 entries read 152 pass, 68 fail and 49 not measured or reported, against 95, 127 and 47; 59 entries went from fail to pass. Three went from pass to fail. E3's Event Timing at 1440 and 730 (8 ms to 24 ms) is lane 2's press, traced in lane-2.md and kept by Kevin on 2026-12-15; every run since lane 2's reads 24 ms. E1's cold first paint of /new at 730 (72 ms to 372 ms) flips between single runs (lane 4's run of `98fcb626d` read 64 ms at 730 and 320 ms at 1440). D3 and decks->new at 390 (314 and 304.6 ms) are over target as lanes 4 and 5 recorded (324 and 355.2 ms on `98fcb626d`, 517.1 and 477.9 ms on `166cd0a41`).

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | every input: Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 15.22 | 80 inputs from 7 rows; 80 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 10.42 | 80 inputs from 7 rows; 80 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 390 | 48 ms | ≤ 50 ms | pass | 18.21 | 68 inputs from 6 rows; 68 over the 16 ms reporting floor |
| G1 | every input: the next frame shows the new state | 1440 | 100 % | 100 % | pass | 15.22 | 80 of 80 |
| G1 | every input: the next frame shows the new state | 730 | 100 % | 100 % | pass | 10.42 | 80 of 80 |
| G1 | every input: the next frame shows the new state | 390 | 100 % | 100 % | pass | 18.21 | 68 of 68 |
| G2 | durations outside the motion tokens | all | 2 | ≤ 0 | **fail** | 19.23 | nonzero literal times in transition and animation declarations of 124 CSS files; 2 zero durations and 2 ease-in-out beside them; CSS in TSX not read |
| G2 | ease-in (literal and var(--pt-ease-in)) | all | 0 | ≤ 0 | pass | 19.23 |  |
| G3 | decks->edit cold, same document | 1440 | 101.1 ms |  |  | 12.54 | reported; the target is warm |
| G3 | decks->edit cold, same document | 730 | 87.3 ms |  |  | 17.1 | reported; the target is warm |
| G3 | decks->edit cold, same document | 390 | 321.6 ms |  |  | 19.07 | reported; the target is warm |
| G3 | decks->edit warm, same document | 1440 | 91.2 ms | ≤ 50 ms | **fail** | 12.54 |  |
| G3 | decks->edit warm, same document | 730 | 100.2 ms | ≤ 50 ms | **fail** | 17.1 |  |
| G3 | decks->edit warm, same document | 390 | 314 ms | ≤ 50 ms | **fail** | 19.07 |  |
| G3 | decks->new cold, same document | 1440 | 100.3 ms |  |  | 13.18 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 94.3 ms |  |  | 19.03 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 74.5 ms |  |  | 16.97 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 90.8 ms | ≤ 50 ms | **fail** | 13.18 |  |
| G3 | decks->new warm, same document | 730 | 99.3 ms | ≤ 50 ms | **fail** | 19.03 |  |
| G3 | decks->new warm, same document | 390 | 304.6 ms | ≤ 50 ms | **fail** | 16.97 |  |
| G3 | decks->trash cold, same document | 1440 | 38.6 ms |  |  | 12.76 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 40.9 ms |  |  | 19.03 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 65.9 ms |  |  | 16.97 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 36.8 ms | ≤ 50 ms | pass | 12.76 |  |
| G3 | decks->trash warm, same document | 730 | 40.3 ms | ≤ 50 ms | pass | 19.03 |  |
| G3 | decks->trash warm, same document | 390 | 66.8 ms | ≤ 50 ms | **fail** | 16.97 |  |
| G3 | edit->decks cold, same document | 1440 | 64.8 ms |  |  | 12.5 | reported; the target is warm |
| G3 | edit->decks cold, same document | 730 | 54.6 ms |  |  | 17.1 | reported; the target is warm |
| G3 | edit->decks cold, same document | 390 | 152.7 ms |  |  | 18.43 | reported; the target is warm |
| G3 | edit->decks warm, same document | 1440 | 59.1 ms | ≤ 50 ms | **fail** | 12.5 |  |
| G3 | edit->decks warm, same document | 730 | 53.4 ms | ≤ 50 ms | **fail** | 17.1 |  |
| G3 | edit->decks warm, same document | 390 | 143.4 ms | ≤ 50 ms | **fail** | 18.43 |  |
| G3 | home->decks cold, document navigation | 1440 | 41.3 ms |  |  | 13.54 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 37.3 ms |  |  | 19.73 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 168.7 ms |  |  | 16.09 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 45.2 ms | ≤ 50 ms | pass | 13.54 |  |
| G3 | home->decks warm, document navigation | 730 | 41.4 ms | ≤ 50 ms | pass | 19.73 |  |
| G3 | home->decks warm, document navigation | 390 | 185.4 ms | ≤ 50 ms | **fail** | 16.09 |  |
| G3 | home->new cold, document navigation | 1440 | 94 ms |  |  | 13.54 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 77.3 ms |  |  | 19.73 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 182.1 ms |  |  | 13.66 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 37.5 ms | ≤ 50 ms | pass | 13.54 |  |
| G3 | home->new warm, document navigation | 730 | 45.5 ms | ≤ 50 ms | pass | 19.73 |  |
| G3 | home->new warm, document navigation | 390 | 177.9 ms | ≤ 50 ms | **fail** | 13.66 |  |
| G3 | trash->decks cold, same document | 1440 | 52.3 ms |  |  | 12.76 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 45.9 ms |  |  | 18.07 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 133.5 ms |  |  | 18.73 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 58 ms | ≤ 50 ms | **fail** | 12.76 |  |
| G3 | trash->decks warm, same document | 730 | 56.2 ms | ≤ 50 ms | **fail** | 18.07 |  |
| G3 | trash->decks warm, same document | 390 | 135.5 ms | ≤ 50 ms | **fail** | 18.73 |  |
| G3 | worst warm link | 1440 | 91.2 ms | ≤ 50 ms | **fail** | 12.5 |  |
| G3 | worst warm link | 730 | 100.2 ms | ≤ 50 ms | **fail** | 16.69 |  |
| G3 | worst warm link | 390 | 314 ms | ≤ 50 ms | **fail** | 17.75 |  |
| G4 | decks->edit: the mark drawn and still in every frame | 1440 | yes | yes | pass | 12.5 | 120 frames sampled, 0 without the drawn mark (svg); 1 distinct mark boxes (x,y,w,h: 14,10,24,24); view-transition-name ts-mark, none |
| G4 | decks->edit: the mark drawn and still in every frame | 730 | yes | yes | pass | 16.69 | 120 frames sampled, 0 without the drawn mark (svg); 1 distinct mark boxes (x,y,w,h: 14,10,24,24); view-transition-name ts-mark, none |
| G4 | decks->edit: the mark drawn and still in every frame | 390 | yes | yes | pass | 17.75 | 120 frames sampled, 0 without the drawn mark (svg); 1 distinct mark boxes (x,y,w,h: 10,10,24,24); view-transition-name ts-mark, none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 17.09 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 21.9 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 10.24 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 17.88 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 17.86 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 10.19 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 17.09 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 18.75 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 10.09 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 14.2 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 21.59 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 9.81 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 18.65 |  |
| G5 | /home | 730 | 0 | 0 | pass | 18.72 |  |
| G5 | /home | 390 | 0 | 0 | pass | 10.2 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 14.91 |  |
| G5 | /new | 730 | 0 | 0 | pass | 22.77 |  |
| G5 | /new | 390 | 0 | 0 | pass | 10.04 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 15.69 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 24.15 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 10.3 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 |  |  |  | 10.6 | not measured: 0 controls in view |
| G6 | /decks view and sort keys: one shared hover plate | 730 |  |  |  | 11.34 | not measured: 0 controls in view |
| G6 | decks keys: no plate on touch | 390 |  |  |  | 24.24 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 20.24 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | yes | yes | pass | 10.64 |  |
| G6 | editor toolbar: one shared hover plate | 730 | yes | yes | pass | 12.74 |  |
| G6 | menu bar: one shared hover plate | 1440 | yes | yes | pass | 10.64 |  |
| G6 | menu bar: one shared hover plate | 730 | yes | yes | pass | 12.74 |  |
| G6 | menu rows: one shared hover plate | 1440 | yes | yes | pass | 10.51 |  |
| G6 | menu rows: one shared hover plate | 730 | yes | yes | pass | 12.74 |  |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 23.53 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | yes | yes | pass | 10.45 |  |
| G6 | viewer toolbar: one shared hover plate | 730 | yes | yes | pass | 11.86 |  |
| G7 | delete a slide: Undo offered and restores it in place | 1440 | yes | yes | pass | 12.77 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 3 role=status regions on the editor |
| G7 | delete a slide: Undo offered and restores it in place | 730 |  |  |  | 10.28 | not measured: the filmstrip is not shown at this width |
| G7 | delete a slide: Undo offered and restores it in place | 390 | yes | yes | pass | 20.7 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 3 role=status regions on the editor |
| G7 | delete an object: Undo offered and restores it in place | 1440 | yes | yes | pass | 12.71 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 730 | yes | yes | pass | 10.02 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 390 | yes | yes | pass | 19.61 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 1440 | yes | yes | pass | 12.71 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 730 | yes | yes | pass | 10.02 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 390 | yes | yes | pass | 19.61 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G8 | Escape closes and returns focus to the trigger in the next frame | 1440 | yes | yes | pass | 10.64 |  |
| G8 | Escape closes and returns focus to the trigger in the next frame | 730 | yes | yes | pass | 12.89 |  |
| G8 | Home and End move to the first and last rows | 1440 | yes | yes | pass | 10.64 | arrange has no enabled row |
| G8 | Home and End move to the first and last rows | 730 | yes | yes | pass | 12.89 | arrange has no enabled row |
| G8 | menu bar keyboard walk | 390 |  |  |  | 20.24 | not measured: no visible menu bar at this width |
| G8 | menu bar: every enabled row reached by the arrows | 1440 | yes | yes | pass | 10.64 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menu bar: every enabled row reached by the arrows | 730 | yes | yes | pass | 12.89 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menus in the top layer | 1440 | yes | yes | pass | 10.64 |  |
| G8 | menus in the top layer | 730 | yes | yes | pass | 12.89 |  |
| G8 | one menu open at a time | 1440 | yes | yes | pass | 10.64 | at most 1 [role=menu] open during the walk |
| G8 | one menu open at a time | 730 | yes | yes | pass | 12.89 | at most 1 [role=menu] open during the walk |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 1440 | no | yes | **fail** | 10.64 | 6 of 7 triggers |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 730 | no | yes | **fail** | 12.89 | 6 of 7 triggers |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 19.23 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 19.23 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 19.23 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | yes | yes | pass | 13.54 | gone |
| G9 | the empty /decks line ("No presentations yet") | 730 | yes | yes | pass | 19.73 | gone |
| G9 | the empty /decks line ("No presentations yet") | 390 | yes | yes | pass | 13.66 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | yes | yes | pass | 13.54 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | yes | yes | pass | 19.73 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | yes | yes | pass | 13.66 | gone |
| G10 | /deck/gt-brand | 1440 | 2,519.5 KB | ≤ 900 KB | **fail** | 17.09 |  |
| G10 | /deck/gt-brand | 730 | 2,519.5 KB | ≤ 900 KB | **fail** | 21.9 |  |
| G10 | /deck/gt-brand | 390 | 2,519.5 KB | ≤ 900 KB | **fail** | 10.24 |  |
| G10 | /decks | 1440 | 699.4 KB | ≤ 400 KB | **fail** | 17.88 |  |
| G10 | /decks | 730 | 699.4 KB | ≤ 400 KB | **fail** | 17.86 |  |
| G10 | /decks | 390 | 699.4 KB | ≤ 400 KB | **fail** | 10.19 |  |
| G10 | /decks/trash | 1440 | 584.4 KB | ≤ 400 KB | **fail** | 17.09 |  |
| G10 | /decks/trash | 730 | 584.4 KB | ≤ 400 KB | **fail** | 18.75 |  |
| G10 | /decks/trash | 390 | 584.4 KB | ≤ 400 KB | **fail** | 10.09 |  |
| G10 | /edit/gt-brand | 1440 | 3,124.7 KB | ≤ 1,600 KB | **fail** | 14.2 |  |
| G10 | /edit/gt-brand | 730 | 3,124.7 KB | ≤ 1,600 KB | **fail** | 21.59 |  |
| G10 | /edit/gt-brand | 390 | 3,124.7 KB | ≤ 1,600 KB | **fail** | 9.81 |  |
| G10 | /home | 1440 | 68 KB | ≤ 150 KB | pass | 18.65 |  |
| G10 | /home | 730 | 68 KB | ≤ 150 KB | pass | 18.72 |  |
| G10 | /home | 390 | 68 KB | ≤ 150 KB | pass | 10.2 |  |
| G10 | /new | 1440 | 3,028 KB | ≤ 1,600 KB | **fail** | 14.91 |  |
| G10 | /new | 730 | 3,028 KB | ≤ 1,600 KB | **fail** | 22.77 |  |
| G10 | /new | 390 | 3,028 KB | ≤ 1,600 KB | **fail** | 10.04 |  |
| G10 | /present/gt-brand | 1440 | 1,617.1 KB | ≤ 900 KB | **fail** | 15.69 |  |
| G10 | /present/gt-brand | 730 | 1,617.1 KB | ≤ 900 KB | **fail** | 24.15 |  |
| G10 | /present/gt-brand | 390 | 1,617.1 KB | ≤ 900 KB | **fail** | 10.3 |  |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 1440 | 287.8 ms |  |  | 14.2 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 730 | 267.6 ms |  |  | 21.59 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 390 | 1,012.2 ms |  |  | 9.81 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 1440 | 170.3 ms |  |  | 14.91 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 730 | 487.7 ms |  |  | 22.77 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 390 | 738.9 ms |  |  | 10.04 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 1440 | 148 ms | ≤ 200 ms | pass | 14.2 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 730 | 112 ms | ≤ 200 ms | pass | 21.59 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 390 | 148 ms | ≤ 200 ms | pass | 9.81 |  |
| E1 | first drawn frame /new (FCP, cold) | 1440 | 68 ms | ≤ 200 ms | pass | 14.91 |  |
| E1 | first drawn frame /new (FCP, cold) | 730 | 372 ms | ≤ 200 ms | **fail** | 22.77 |  |
| E1 | first drawn frame /new (FCP, cold) | 390 | 152 ms | ≤ 200 ms | pass | 10.04 |  |
| E1 | first write accepted (cold, /new) | 1440 | 389.3 ms | ≤ 600 ms | pass | 13.54 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 730 | 209.6 ms | ≤ 600 ms | pass | 19.73 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 390 | 806.8 ms | ≤ 600 ms | **fail** | 13.66 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E2 | drag: input to paint per pointermove (frame probe p75) | 1440 | 3.5 ms | ≤ 16 ms | pass | 11.06 | 19 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 12.8 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 730 | 8.6 ms | ≤ 16 ms | pass | 10.91 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 12.9 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 390 | 16.3 ms | ≤ 50 ms | pass | 25.49 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 17.6 ms; release wrote 0 revision(s) |
| E2 | pointerdown input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 11.66 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 8.8 ms, second frame 13.5 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 15.29 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 8.1 ms, second frame 12.6 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 390 | 40 ms | ≤ 50 ms | pass | 20.24 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 23 ms, second frame 20.4 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 1440 | 100 % | 100 % | pass | 11.66 | 12 of 12; frames until shown p75 painted 8.8 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 730 | 100 % | 100 % | pass | 15.29 | 12 of 12; frames until shown p75 painted 8.1 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 390 | 100 % | 100 % | pass | 20.24 | 12 of 12; frames until shown p75 painted 23 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 10.86 | 12 of 12 open in the next frame; 12 over the reporting floor; frame probe p75 4.7 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 13.7 | 12 of 12 open in the next frame; 12 over the reporting floor; frame probe p75 6.6 ms |
| E3 | menu bar | 390 |  |  |  | 20.24 | not measured: no visible menu bar at this width |
| E3 | moving across the bar switches menus in the next frame | 1440 | 100 % | 100 % | pass | 10.86 | 6 of 6; painted p75 4.1 ms after pointerover |
| E3 | moving across the bar switches menus in the next frame | 730 | 100 % | 100 % | pass | 13.7 | 6 of 6; painted p75 4.2 ms after pointerover |
| E3 | the menu opens on pointerdown (next frame, before the release) | 1440 | 100 % | 100 % | pass | 10.86 | 12 of 12 |
| E3 | the menu opens on pointerdown (next frame, before the release) | 730 | 100 % | 100 % | pass | 13.7 | 12 of 12 |
| E4 | phone layout: no overflow, a horizontal filmstrip | 390 | yes | yes | pass | 19.13 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more; filmstrip horizontal at {"x":0,"y":289,"w":390,"h":102,"horizontal":true}, stage {"x":0,"y":44,"w":390,"h":244} |
| E4 | toolbar fits: no wrap, no sideways scroll | 1440 | yes | yes | pass | 12.06 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key none |
| E4 | toolbar fits: no wrap, no sideways scroll | 730 | yes | yes | pass | 15.84 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 14.2 |  |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 730 |  | ≤ 0 |  | 21.59 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 390 | 0 cards | ≤ 0 | pass | 9.81 |  |
| E5 | reorder: the drop is one write | 1440 | 1 writes | 1 | pass | 12.58 |  |
| E5 | reorder: the drop is one write | 730 |  |  |  | 10.28 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the drop is one write | 390 | 1 writes | 1 | pass | 20.7 |  |
| E5 | reorder: the other cards make room while dragging | 1440 | yes | yes | pass | 12.58 | the strip is a column; released at 122,471; moved along it during the drag: {"title-2":-124,"title-1":-122}; order title-1-4ece,title-2,title-1,title became title-2,title-1,title-1-4ece,title |
| E5 | reorder: the other cards make room while dragging | 730 |  |  |  | 10.28 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the other cards make room while dragging | 390 | yes | yes | pass | 20.7 | the strip is a row; released at 382,333; moved along it during the drag: {"title-2":-150,"title-1":-77}; order title-1-ab98,title-2,title-1,title became title-2,title-1,title-1-ab98,title |
| E6 | keypress input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 13.46 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 9.2 ms |
| E6 | keypress input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 10.68 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 9.3 ms |
| E6 | keypress input to paint (Event Timing p75) | 390 | 24 ms | ≤ 50 ms | pass | 24.49 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 14.5 ms |
| E6 | the caret in the second click's next frame | 1440 | yes | yes | pass | 13.46 | caret drawn 41.8 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 730 | yes | yes | pass | 10.68 | caret drawn 44 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 390 | yes | yes | pass | 24.49 | caret drawn 117.6 ms after the second press (frame 1) |
| E7 | deleting a slide offers Undo in the toast | 1440 | yes | yes | pass | 12.77 | "Slide deletedUndo" |
| E7 | deleting a slide offers Undo in the toast | 730 |  |  |  | 10.28 | not measured: the filmstrip is not shown at this width |
| E7 | deleting a slide offers Undo in the toast | 390 | yes | yes | pass | 20.7 | "Slide deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 1440 | yes | yes | pass | 12.71 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 730 | yes | yes | pass | 10.02 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 390 | yes | yes | pass | 19.61 | "Text box deletedUndo" |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 13.07 | 12 of 12 results in the next frame; 0 showed no change; frame probe p75 12 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 10.48 | 12 of 12 results in the next frame; 0 showed no change; frame probe p75 14.2 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 390 | 40 ms | ≤ 50 ms | pass | 22.24 | 12 of 12 results in the next frame; 0 showed no change; frame probe p75 32.2 ms |
| E8 | looping animations during a save | 1440 | 0 | ≤ 0 | pass | 12.58 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 402 frames sampled; an export was not driven |
| E8 | looping animations during a save | 730 | 0 | ≤ 0 | pass | 10.28 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 388 frames sampled; an export was not driven |
| E8 | looping animations during a save | 390 | 0 | ≤ 0 | pass | 20.94 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 408 frames sampled; an export was not driven |
| E9 | click to the first slideshow frame (painted, p75) | 1440 | 12.6 ms | ≤ 50 ms | pass | 10.22 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 32 ms |
| E9 | click to the first slideshow frame (painted, p75) | 730 | 13.1 ms | ≤ 50 ms | pass | 11.86 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 32 ms |
| E9 | click to the first slideshow frame (painted, p75) | 390 | 58.7 ms | ≤ 50 ms | **fail** | 23.53 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 56 ms |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 17.88 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 17.86 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 10.19 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 10.6 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 11.34 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 24.24 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D2 | no view switch or sort while the list is empty | 1440 | yes | yes | pass | 10.6 |  |
| D2 | no view switch or sort while the list is empty | 730 | yes | yes | pass | 11.34 |  |
| D2 | no view switch or sort while the list is empty | 390 | yes | yes | pass | 24.24 |  |
| D2 | ways to start a presentation on an empty list | 1440 | 1 | 1 | pass | 10.6 | home.blank; the empty state reads "" |
| D2 | ways to start a presentation on an empty list | 730 | 1 | 1 | pass | 11.34 | home.blank; the empty state reads "" |
| D2 | ways to start a presentation on an empty list | 390 | 1 | 1 | pass | 24.24 | home.blank; the empty state reads "" |
| D3 | decks->edit warm, same document | 1440 | 91.2 ms | ≤ 50 ms | **fail** | 12.54 |  |
| D3 | decks->edit warm, same document | 730 | 100.2 ms | ≤ 50 ms | **fail** | 17.1 |  |
| D3 | decks->edit warm, same document | 390 | 314 ms | ≤ 50 ms | **fail** | 19.07 |  |
| D4 | / focuses search | 1440 | yes | yes | pass | 10.6 | focus on home.search |
| D4 | / focuses search | 730 | yes | yes | pass | 11.34 | focus on home.search |
| D4 | / focuses search | 390 | yes | yes | pass | 24.24 | focus on home.search |
| D4 | arrow keys walk the cards | 1440 | yes | yes | pass | 12.71 | 2 cards; from home.open.untitled-20261216-lpxcxgxvlplglgxxwc3bijinua: ArrowRight to home.open.untitled-20261216-fy2xfiigsxuenczfrpqbz7fpvq, ArrowDown to home.open.untitled-20261216-fy2xfiigsxuenczfrpqbz7fpvq |
| D4 | arrow keys walk the cards | 730 | yes | yes | pass | 10.02 | 2 cards; from home.open.untitled-20261216-6z4yjtakdwy7p6t3xou65vx2li: ArrowRight to home.open.untitled-20261216-wl45pjjw6ne4uoapoepjkrp24y, ArrowDown to home.open.untitled-20261216-wl45pjjw6ne4uoapoepjkrp24y |
| D4 | arrow keys walk the cards | 390 | yes | yes | pass | 18.84 | 2 cards; from home.open.untitled-20261216-rjm66uqvhfu7n4mbnkr35q73yq: ArrowRight to home.open.untitled-20261216-i6rvmdj5oczrod2zefkiks76te, ArrowDown to home.open.untitled-20261216-i6rvmdj5oczrod2zefkiks76te |
| D4 | Delete on a focused card moves it to the trash with Undo | 1440 | yes | yes | pass | 15.22 | card hidden true; snackbar "Moved to trashUndo"; restored true |
| D4 | Delete on a focused card moves it to the trash with Undo | 730 | yes | yes | pass | 10.42 | card hidden true; snackbar "Moved to trashUndo"; restored true |
| D4 | Delete on a focused card moves it to the trash with Undo | 390 | yes | yes | pass | 18.21 | card hidden true; snackbar "Moved to trashUndo"; restored true |
| D4 | Enter on a focused card opens it | 1440 | yes | yes | pass | 15.22 |  |
| D4 | Enter on a focused card opens it | 730 | yes | yes | pass | 10.42 |  |
| D4 | Enter on a focused card opens it | 390 | yes | yes | pass | 18.21 |  |
| D4 | search filters the list: input to paint, Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 15.22 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 6 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 10.42 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 8.5 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 390 | 24 ms | ≤ 50 ms | pass | 18.84 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 10.5 ms); 10 over the reporting floor |
| D5 | edit->decks warm, same document | 1440 | 59.1 ms | ≤ 50 ms | **fail** | 12.5 |  |
| D5 | edit->decks warm, same document | 730 | 53.4 ms | ≤ 50 ms | **fail** | 17.1 |  |
| D5 | edit->decks warm, same document | 390 | 143.4 ms | ≤ 50 ms | **fail** | 18.43 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 17.09 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 21.9 | not measured: no strip card in view at this width |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 10.24 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 11.34 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 24.24 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 9.5 ms | ≤ 50 ms | pass | 10.6 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 10.65 | 12 of 12 drawn in the next frame; frame probe p75 11.1 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 11.34 | 12 of 12 drawn in the next frame; frame probe p75 11.4 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 48 ms | ≤ 16 ms | **fail** | 24.24 | 12 of 12 drawn in the next frame; frame probe p75 40.7 ms |
| P3 | filled accents on the viewer bar | 1440 | 1 |  |  | 10.22 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 11.86 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 23.53 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | yes | yes | pass | 10.22 |  |
| P3 | the hint line is gone | 730 | yes | yes | pass | 11.86 |  |
| P3 | the hint line is gone | 390 | yes | yes | pass | 23.53 |  |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 0 KB | ≤ 0 KB | pass | 18.65 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 0 KB | ≤ 0 KB | pass | 18.72 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 0 KB | ≤ 0 KB | pass | 10.2 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 18.65 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 18.72 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 10.2 |  |
| H1 | LCP time | 1440 | 116 ms |  |  | 18.65 | reported |
| H1 | LCP time | 730 | 56 ms |  |  | 18.72 | reported |
| H1 | LCP time | 390 | 168 ms |  |  | 10.2 | reported |
| H2 | home->new warm (document navigation) | 1440 | 37.5 ms | ≤ 50 ms | pass | 13.54 |  |
| H2 | home->new warm (document navigation) | 730 | 45.5 ms | ≤ 50 ms | pass | 19.73 |  |
| H2 | home->new warm (document navigation) | 390 | 177.9 ms | ≤ 50 ms | **fail** | 13.66 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 18.65 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 18.72 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 10.2 |  |
