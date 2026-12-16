# Feel: 98fcb626d

Base http://localhost:4376, commit `98fcb626d`, 2026-12-16T04:46:43.042Z to 2026-12-16T04:55:27.621Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G1 | every input: Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 17.7 | 80 inputs from 7 rows; 80 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 32.38 | 80 inputs from 7 rows; 80 over the 16 ms reporting floor |
| G1 | every input: Event Timing p75 | 390 | 56 ms | ≤ 50 ms | **fail** | 19.6 | 68 inputs from 6 rows; 68 over the 16 ms reporting floor |
| G1 | every input: the next frame shows the new state | 1440 | 100 % | 100 % | pass | 17.7 | 80 of 80 |
| G1 | every input: the next frame shows the new state | 730 | 100 % | 100 % | pass | 32.38 | 80 of 80 |
| G1 | every input: the next frame shows the new state | 390 | 100 % | 100 % | pass | 19.6 | 68 of 68 |
| G2 | durations outside the motion tokens | all | 2 | ≤ 0 | **fail** | 15.25 | nonzero literal times in transition and animation declarations of 123 CSS files; 2 zero durations and 2 ease-in-out beside them; CSS in TSX not read |
| G2 | ease-in (literal and var(--pt-ease-in)) | all | 0 | ≤ 0 | pass | 15.25 |  |
| G3 | decks->edit cold, same document | 1440 | 94.8 ms |  |  | 14.95 | reported; the target is warm |
| G3 | decks->edit cold, same document | 730 | 79.8 ms |  |  | 16.82 | reported; the target is warm |
| G3 | decks->edit cold, same document | 390 | 343.7 ms |  |  | 26.28 | reported; the target is warm |
| G3 | decks->edit warm, same document | 1440 | 87.5 ms | ≤ 50 ms | **fail** | 14.95 |  |
| G3 | decks->edit warm, same document | 730 | 109.9 ms | ≤ 50 ms | **fail** | 16.82 |  |
| G3 | decks->edit warm, same document | 390 | 324 ms | ≤ 50 ms | **fail** | 26.28 |  |
| G3 | decks->new cold, same document | 1440 | 102.1 ms |  |  | 14.35 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 79.9 ms |  |  | 17.54 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 329 ms |  |  | 27.87 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 107.1 ms | ≤ 50 ms | **fail** | 14.35 |  |
| G3 | decks->new warm, same document | 730 | 80.8 ms | ≤ 50 ms | **fail** | 17.54 |  |
| G3 | decks->new warm, same document | 390 | 355.2 ms | ≤ 50 ms | **fail** | 27.87 |  |
| G3 | decks->trash cold, same document | 1440 | 22.1 ms |  |  | 14.35 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 38 ms |  |  | 17.54 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 80.7 ms |  |  | 26.92 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 49.9 ms | ≤ 50 ms | pass | 14.35 |  |
| G3 | decks->trash warm, same document | 730 | 36.4 ms | ≤ 50 ms | pass | 17.54 |  |
| G3 | decks->trash warm, same document | 390 | 76.9 ms | ≤ 50 ms | **fail** | 26.92 |  |
| G3 | edit->decks cold, same document | 1440 | 63.9 ms |  |  | 14.88 | reported; the target is warm |
| G3 | edit->decks cold, same document | 730 | 65.4 ms |  |  | 16.82 | reported; the target is warm |
| G3 | edit->decks cold, same document | 390 | 208 ms |  |  | 25.54 | reported; the target is warm |
| G3 | edit->decks warm, same document | 1440 | 64.1 ms | ≤ 50 ms | **fail** | 14.88 |  |
| G3 | edit->decks warm, same document | 730 | 67.1 ms | ≤ 50 ms | **fail** | 16.82 |  |
| G3 | edit->decks warm, same document | 390 | 203.1 ms | ≤ 50 ms | **fail** | 25.54 |  |
| G3 | home->decks cold, document navigation | 1440 | 69.7 ms |  |  | 14.11 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 53.4 ms |  |  | 17.15 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 353.2 ms |  |  | 28.64 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 65.5 ms | ≤ 50 ms | **fail** | 14.11 |  |
| G3 | home->decks warm, document navigation | 730 | 49.6 ms | ≤ 50 ms | pass | 17.15 |  |
| G3 | home->decks warm, document navigation | 390 | 239.4 ms | ≤ 50 ms | **fail** | 28.64 |  |
| G3 | home->new cold, document navigation | 1440 | 101.7 ms |  |  | 14.21 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 105.3 ms |  |  | 15.16 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 296.9 ms |  |  | 29.04 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 45.6 ms | ≤ 50 ms | pass | 14.21 |  |
| G3 | home->new warm, document navigation | 730 | 105.7 ms | ≤ 50 ms | **fail** | 15.16 |  |
| G3 | home->new warm, document navigation | 390 | 251.9 ms | ≤ 50 ms | **fail** | 29.04 |  |
| G3 | trash->decks cold, same document | 1440 | 96.6 ms |  |  | 15.04 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 73.7 ms |  |  | 17.41 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 272.3 ms |  |  | 26.92 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 85.3 ms | ≤ 50 ms | **fail** | 15.04 |  |
| G3 | trash->decks warm, same document | 730 | 74.8 ms | ≤ 50 ms | **fail** | 17.41 |  |
| G3 | trash->decks warm, same document | 390 | 289.8 ms | ≤ 50 ms | **fail** | 26.92 |  |
| G3 | worst warm link | 1440 | 107.1 ms | ≤ 50 ms | **fail** | 14.88 |  |
| G3 | worst warm link | 730 | 109.9 ms | ≤ 50 ms | **fail** | 16.99 |  |
| G3 | worst warm link | 390 | 355.2 ms | ≤ 50 ms | **fail** | 24.7 |  |
| G4 | decks->edit: the mark drawn and still in every frame | 1440 | no | yes | **fail** | 14.88 | 120 frames sampled, 3 without the drawn mark (svg, skeleton); 3 distinct mark boxes (x,y,w,h: 40,20,24,24 then 12,14,25,16 then 14,10,24,24); view-transition-name none |
| G4 | decks->edit: the mark drawn and still in every frame | 730 | no | yes | **fail** | 16.99 | 120 frames sampled, 38 without the drawn mark (svg, skeleton); 3 distinct mark boxes (x,y,w,h: 20,20,24,24 then 12,14,25,16 then 14,10,24,24); view-transition-name none |
| G4 | decks->edit: the mark drawn and still in every frame | 390 | no | yes | **fail** | 24.7 | 120 frames sampled, 7 without the drawn mark (svg, skeleton); 3 distinct mark boxes (x,y,w,h: 16,20,24,24 then 12,14,25,16 then 10,10,24,24); view-transition-name none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 16.28 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 16.38 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 33.81 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 16.57 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 17.17 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 33.24 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 16.57 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 16.76 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 33.7 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 14.32 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 15.35 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 29.83 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 16.88 |  |
| G5 | /home | 730 | 0 | 0 | pass | 17.8 |  |
| G5 | /home | 390 | 0 | 0 | pass | 33.61 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 14.87 |  |
| G5 | /new | 730 | 0 | 0 | pass | 16.4 |  |
| G5 | /new | 390 | 0 | 0 | pass | 31.99 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 15.38 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 16.35 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 32.86 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 | yes | yes | pass | 15.38 |  |
| G6 | /decks view and sort keys: one shared hover plate | 730 | yes | yes | pass | 18.19 |  |
| G6 | decks keys: no plate on touch | 390 |  |  |  | 23.42 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 25.79 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | yes | yes | pass | 13.84 |  |
| G6 | editor toolbar: one shared hover plate | 730 | yes | yes | pass | 16.88 |  |
| G6 | menu bar: one shared hover plate | 1440 | yes | yes | pass | 13.84 |  |
| G6 | menu bar: one shared hover plate | 730 | yes | yes | pass | 16.88 |  |
| G6 | menu rows: one shared hover plate | 1440 | yes | yes | pass | 13.85 |  |
| G6 | menu rows: one shared hover plate | 730 | yes | yes | pass | 16.88 |  |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 24.74 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | yes | yes | pass | 15.24 |  |
| G6 | viewer toolbar: one shared hover plate | 730 | yes | yes | pass | 18.32 |  |
| G7 | delete a slide: Undo offered and restores it in place | 1440 | yes | yes | pass | 18.17 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 3 role=status regions on the editor |
| G7 | delete a slide: Undo offered and restores it in place | 730 |  |  |  | 29.11 | not measured: the filmstrip is not shown at this width |
| G7 | delete a slide: Undo offered and restores it in place | 390 | yes | yes | pass | 21.06 | deleted true; snackbar "Slide deletedUndo" with action Undo; restored in place true; 3 role=status regions on the editor |
| G7 | delete an object: Undo offered and restores it in place | 1440 | yes | yes | pass | 18.17 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 730 | yes | yes | pass | 29.11 | lead: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | delete an object: Undo offered and restores it in place | 390 | yes | yes | pass | 20.73 | heading: blocks 2 to 1; snackbar "Text box deletedUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 1440 | yes | yes | pass | 17.76 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 730 | yes | yes | pass | 29.98 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G7 | move a deck to the trash: Undo offered and restores it | 390 | yes | yes | pass | 20.73 | card hidden true; snackbar "Moved to trashUndo" with action Undo; restored true |
| G8 | Escape closes and returns focus to the trigger in the next frame | 1440 | yes | yes | pass | 13.84 |  |
| G8 | Escape closes and returns focus to the trigger in the next frame | 730 | yes | yes | pass | 16.87 |  |
| G8 | Home and End move to the first and last rows | 1440 | yes | yes | pass | 13.84 | arrange has no enabled row |
| G8 | Home and End move to the first and last rows | 730 | yes | yes | pass | 16.87 | arrange has no enabled row |
| G8 | menu bar keyboard walk | 390 |  |  |  | 25.79 | not measured: no visible menu bar at this width |
| G8 | menu bar: every enabled row reached by the arrows | 1440 | yes | yes | pass | 13.84 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menu bar: every enabled row reached by the arrows | 730 | yes | yes | pass | 16.87 | 9 of 9 menus walked; rows reached 69 of 69 enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row) |
| G8 | menus in the top layer | 1440 | yes | yes | pass | 13.84 |  |
| G8 | menus in the top layer | 730 | yes | yes | pass | 16.87 |  |
| G8 | one menu open at a time | 1440 | yes | yes | pass | 13.84 | at most 1 [role=menu] open during the walk |
| G8 | one menu open at a time | 730 | yes | yes | pass | 16.87 | at most 1 [role=menu] open during the walk |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 1440 | no | yes | **fail** | 13.84 | 6 of 7 triggers |
| G8 | toolbar dropdowns: the keyboard opens them and Escape returns focus | 730 | no | yes | **fail** | 16.87 | 6 of 7 triggers |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 15.25 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 15.25 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 15.25 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | no | yes | **fail** | 14.21 | present |
| G9 | the empty /decks line ("No presentations yet") | 730 | no | yes | **fail** | 15.16 | present |
| G9 | the empty /decks line ("No presentations yet") | 390 | no | yes | **fail** | 29.04 | present |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | yes | yes | pass | 14.21 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | yes | yes | pass | 15.16 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | yes | yes | pass | 29.04 | gone |
| G10 | /deck/gt-brand | 1440 | 2,518.6 KB | ≤ 900 KB | **fail** | 16.28 |  |
| G10 | /deck/gt-brand | 730 | 2,518.6 KB | ≤ 900 KB | **fail** | 16.38 |  |
| G10 | /deck/gt-brand | 390 | 2,518.6 KB | ≤ 900 KB | **fail** | 33.81 |  |
| G10 | /decks | 1440 | 1,175 KB | ≤ 400 KB | **fail** | 16.57 |  |
| G10 | /decks | 730 | 1,175 KB | ≤ 400 KB | **fail** | 17.17 |  |
| G10 | /decks | 390 | 1,175 KB | ≤ 400 KB | **fail** | 33.24 |  |
| G10 | /decks/trash | 1440 | 627.7 KB | ≤ 400 KB | **fail** | 16.57 |  |
| G10 | /decks/trash | 730 | 627.7 KB | ≤ 400 KB | **fail** | 16.76 |  |
| G10 | /decks/trash | 390 | 627.7 KB | ≤ 400 KB | **fail** | 33.7 |  |
| G10 | /edit/gt-brand | 1440 | 3,093.4 KB | ≤ 1,600 KB | **fail** | 14.32 |  |
| G10 | /edit/gt-brand | 730 | 3,093.4 KB | ≤ 1,600 KB | **fail** | 15.35 |  |
| G10 | /edit/gt-brand | 390 | 3,093.4 KB | ≤ 1,600 KB | **fail** | 29.83 |  |
| G10 | /home | 1440 | 68 KB | ≤ 150 KB | pass | 16.88 |  |
| G10 | /home | 730 | 68 KB | ≤ 150 KB | pass | 17.8 |  |
| G10 | /home | 390 | 68 KB | ≤ 150 KB | pass | 33.61 |  |
| G10 | /new | 1440 | 3,027 KB | ≤ 1,600 KB | **fail** | 14.87 |  |
| G10 | /new | 730 | 3,027 KB | ≤ 1,600 KB | **fail** | 16.4 |  |
| G10 | /new | 390 | 3,027 KB | ≤ 1,600 KB | **fail** | 31.99 |  |
| G10 | /present/gt-brand | 1440 | 1,616.7 KB | ≤ 900 KB | **fail** | 15.38 |  |
| G10 | /present/gt-brand | 730 | 1,616.7 KB | ≤ 900 KB | **fail** | 16.35 |  |
| G10 | /present/gt-brand | 390 | 1,616.7 KB | ≤ 900 KB | **fail** | 32.86 |  |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 1440 | 276.7 ms |  |  | 14.32 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 730 | 360.7 ms |  |  | 15.35 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /edit/gt-brand (studio handle and settled stage, cold) | 390 | 1,301.2 ms |  |  | 29.83 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 1440 | 429.1 ms |  |  | 14.87 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 730 | 201.6 ms |  |  | 16.4 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | editor ready /new (studio handle and settled stage, cold) | 390 | 1,043.3 ms |  |  | 31.99 | the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 1440 | 128 ms | ≤ 200 ms | pass | 14.32 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 730 | 176 ms | ≤ 200 ms | pass | 15.35 |  |
| E1 | first drawn frame /edit/gt-brand (FCP, cold) | 390 | 180 ms | ≤ 200 ms | pass | 29.83 |  |
| E1 | first drawn frame /new (FCP, cold) | 1440 | 320 ms | ≤ 200 ms | **fail** | 14.87 |  |
| E1 | first drawn frame /new (FCP, cold) | 730 | 64 ms | ≤ 200 ms | pass | 16.4 |  |
| E1 | first drawn frame /new (FCP, cold) | 390 | 164 ms | ≤ 200 ms | pass | 31.99 |  |
| E1 | first write accepted (cold, /new) | 1440 | 958.3 ms | ≤ 600 ms | **fail** | 14.21 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 730 | 294.9 ms | ≤ 600 ms | pass | 15.16 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E1 | first write accepted (cold, /new) | 390 | 1,192.5 ms | ≤ 600 ms | **fail** | 29.04 | navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready |
| E2 | drag: input to paint per pointermove (frame probe p75) | 1440 | 3.7 ms | ≤ 16 ms | pass | 16.23 | 19 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 12.6 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 730 | 7.5 ms | ≤ 16 ms | pass | 18.5 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 11.1 ms; release wrote 0 revision(s) |
| E2 | drag: input to paint per pointermove (frame probe p75) | 390 | 19.3 ms | ≤ 50 ms | pass | 22.21 | 20 of 20 moves drawn within 8 px of the pointer in the next frame; second frame p75 18.2 ms; release wrote 0 revision(s) |
| E2 | pointerdown input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 13.93 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 7.5 ms, second frame 14.7 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 15.86 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 8.1 ms, second frame 15.3 ms |
| E2 | pointerdown input to paint (Event Timing p75) | 390 | 40 ms | ≤ 50 ms | pass | 25.79 | 12 of 12 inputs over the 16 ms reporting floor; frame probe p75 painted 28.6 ms, second frame 25.3 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 1440 | 100 % | 100 % | pass | 13.93 | 12 of 12; frames until shown p75 painted 7.5 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 730 | 100 % | 100 % | pass | 15.86 | 12 of 12; frames until shown p75 painted 8.1 ms |
| E2 | pointerdown shows the ring, eight squares and the chip in the next frame | 390 | 100 % | 100 % | pass | 25.79 | 12 of 12; frames until shown p75 painted 28.6 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 13.6 | 12 of 12 open in the next frame; 12 over the reporting floor; frame probe p75 5.2 ms |
| E3 | click opens the menu: input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 16.94 | 12 of 12 open in the next frame; 12 over the reporting floor; frame probe p75 5.8 ms |
| E3 | menu bar | 390 |  |  |  | 25.79 | not measured: no visible menu bar at this width |
| E3 | moving across the bar switches menus in the next frame | 1440 | 100 % | 100 % | pass | 13.6 | 6 of 6; painted p75 5.3 ms after pointerover |
| E3 | moving across the bar switches menus in the next frame | 730 | 100 % | 100 % | pass | 16.94 | 6 of 6; painted p75 5.6 ms after pointerover |
| E3 | the menu opens on pointerdown (next frame, before the release) | 1440 | 100 % | 100 % | pass | 13.6 | 12 of 12 |
| E3 | the menu opens on pointerdown (next frame, before the release) | 730 | 100 % | 100 % | pass | 16.94 | 12 of 12 |
| E4 | phone layout: no overflow, a horizontal filmstrip | 390 | yes | yes | pass | 23.59 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more; filmstrip horizontal at {"x":0,"y":289,"w":390,"h":102,"horizontal":true}, stage {"x":0,"y":44,"w":390,"h":244} |
| E4 | toolbar fits: no wrap, no sideways scroll | 1440 | yes | yes | pass | 14.35 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key none |
| E4 | toolbar fits: no wrap, no sideways scroll | 730 | yes | yes | pass | 16.19 | toolbar rows 1, controls past the edge 0, page overflow false, toolbar scrolls sideways false, More key toolbar.more |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 14.32 |  |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 730 |  | ≤ 0 |  | 15.35 | not measured: no filmstrip card in view at this width |
| E5 | blank filmstrip cards in a cold /edit/gt-brand (worst mark) | 390 | 0 cards | ≤ 0 | pass | 29.83 |  |
| E5 | reorder: the drop is one write | 1440 | 1 writes | 1 | pass | 18.36 |  |
| E5 | reorder: the drop is one write | 730 |  |  |  | 29.11 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the drop is one write | 390 | 0 writes | 1 | **fail** | 21.59 | the order did not change: the drag did not drop |
| E5 | reorder: the other cards make room while dragging | 1440 | yes | yes | pass | 18.36 | the strip is a column; moved along it during the drag: {"title-2":-124,"title-1":-123}; order title-1-a0e4,title-2,title-1,title became title-2,title-1,title-1-a0e4,title |
| E5 | reorder: the other cards make room while dragging | 730 |  |  |  | 29.11 | not measured: the filmstrip is not shown at this width |
| E5 | reorder: the other cards make room while dragging | 390 | yes | yes | pass | 21.59 | the strip is a row; moved along it during the drag: {"title-2":-150,"title-1":-148}; order title-1-69fa,title-2,title-1,title became title-1-69fa,title-2,title-1,title |
| E6 | keypress input to paint (Event Timing p75) | 1440 | 24 ms | ≤ 16 ms | **fail** | 18.26 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 7.7 ms |
| E6 | keypress input to paint (Event Timing p75) | 730 | 24 ms | ≤ 16 ms | **fail** | 20.86 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 8.9 ms |
| E6 | keypress input to paint (Event Timing p75) | 390 | 32 ms | ≤ 50 ms | pass | 21.79 | 12 of 12 letters on screen in the next frame; 12 over the reporting floor; frame probe p75 16.8 ms |
| E6 | the caret in the second click's next frame | 1440 | yes | yes | pass | 18.26 | caret drawn 47.2 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 730 | yes | yes | pass | 20.86 | caret drawn 91.6 ms after the second press (frame 1) |
| E6 | the caret in the second click's next frame | 390 | yes | yes | pass | 21.79 | caret drawn 161.7 ms after the second press (frame 1) |
| E7 | deleting a slide offers Undo in the toast | 1440 | yes | yes | pass | 18.17 | "Slide deletedUndo" |
| E7 | deleting a slide offers Undo in the toast | 730 |  |  |  | 29.11 | not measured: the filmstrip is not shown at this width |
| E7 | deleting a slide offers Undo in the toast | 390 | yes | yes | pass | 21.06 | "Slide deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 1440 | yes | yes | pass | 18.17 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 730 | yes | yes | pass | 29.11 | "Text box deletedUndo" |
| E7 | deleting an object offers Undo in the toast | 390 | yes | yes | pass | 20.73 | "Text box deletedUndo" |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 17.76 | 12 of 12 results in the next frame; 0 showed no change; frame probe p75 12.1 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 24.56 | 12 of 12 results in the next frame; 0 showed no change; frame probe p75 13.9 ms |
| E7 | undo and redo (Meta+Z, Meta+Shift+Z): input to paint, Event Timing p75 | 390 | 48 ms | ≤ 50 ms | pass | 21.46 | 12 of 12 results in the next frame; 0 showed no change; frame probe p75 39.5 ms |
| E8 | looping animations during a save | 1440 | 0 | ≤ 0 | pass | 18.74 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 403 frames sampled; an export was not driven |
| E8 | looping animations during a save | 730 | 0 | ≤ 0 | pass | 25.63 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 404 frames sampled; an export was not driven |
| E8 | looping animations during a save | 390 | 0 | ≤ 0 | pass | 21.99 | save states seen: saved > unsaved > saved; words: "All changes saved" > "Saving…" > "All changes saved"; 404 frames sampled; an export was not driven |
| E9 | click to the first slideshow frame (painted, p75) | 1440 | 13.2 ms | ≤ 50 ms | pass | 13.78 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 730 | 12.9 ms | ≤ 50 ms | pass | 18.32 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 24 ms |
| E9 | click to the first slideshow frame (painted, p75) | 390 | 71.6 ms | ≤ 50 ms | **fail** | 24.74 | 10 of 10 drawn in the click's next frame; full screen entered 10 of 10 (headless may refuse it); Event Timing p75 64 ms |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 16.57 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 17.17 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 33.24 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 15.38 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 18.19 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 23.42 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D2 | no view switch or sort while the list is empty | 1440 | no | yes | **fail** | 15.85 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 730 | no | yes | **fail** | 18.19 | shown: home.view.grid, home.view.list, home.sort |
| D2 | no view switch or sort while the list is empty | 390 | no | yes | **fail** | 23.42 | shown: home.view.grid, home.view.list, home.sort |
| D2 | ways to start a presentation on an empty list | 1440 | 2 | 1 | **fail** | 15.85 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 730 | 2 | 1 | **fail** | 18.19 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D2 | ways to start a presentation on an empty list | 390 | 2 | 1 | **fail** | 23.42 | home.blank, home.empty.new; the empty state reads "No presentations yetNew Presentation" |
| D3 | decks->edit warm, same document | 1440 | 87.5 ms | ≤ 50 ms | **fail** | 14.95 |  |
| D3 | decks->edit warm, same document | 730 | 109.9 ms | ≤ 50 ms | **fail** | 16.82 |  |
| D3 | decks->edit warm, same document | 390 | 324 ms | ≤ 50 ms | **fail** | 26.28 |  |
| D4 | / focuses search | 1440 | no | yes | **fail** | 15.85 | focus on BODY |
| D4 | / focuses search | 730 | no | yes | **fail** | 18.19 | focus on BODY |
| D4 | / focuses search | 390 | no | yes | **fail** | 23.42 | focus on BODY |
| D4 | arrow keys walk the cards | 1440 | no | yes | **fail** | 17.76 | 2 cards; from home.open.untitled-20261216-mniznxpdvenxruyybfzcksq2va: ArrowRight to home.open.untitled-20261216-mniznxpdvenxruyybfzcksq2va, ArrowDown to home.open.untitled-20261216-mniznxpdvenxruyybfzcksq2va |
| D4 | arrow keys walk the cards | 730 | no | yes | **fail** | 29.98 | 2 cards; from home.open.untitled-20261216-m4mcd6pgp62lclhdlevnzzcz3u: ArrowRight to home.open.untitled-20261216-m4mcd6pgp62lclhdlevnzzcz3u, ArrowDown to home.open.untitled-20261216-m4mcd6pgp62lclhdlevnzzcz3u |
| D4 | arrow keys walk the cards | 390 | no | yes | **fail** | 20.35 | 2 cards; from home.open.untitled-20261216-debgyvu5w3erjl6xiyp3hfseeq: ArrowRight to home.open.untitled-20261216-debgyvu5w3erjl6xiyp3hfseeq, ArrowDown to home.open.untitled-20261216-debgyvu5w3erjl6xiyp3hfseeq |
| D4 | Delete on a focused card moves it to the trash with Undo | 1440 | no | yes | **fail** | 17.7 | card hidden false; snackbar not shown; restored false |
| D4 | Delete on a focused card moves it to the trash with Undo | 730 | no | yes | **fail** | 32.38 | card hidden false; snackbar not shown; restored false |
| D4 | Delete on a focused card moves it to the trash with Undo | 390 | no | yes | **fail** | 19.6 | card hidden false; snackbar not shown; restored false |
| D4 | Enter on a focused card opens it | 1440 | yes | yes | pass | 17.7 |  |
| D4 | Enter on a focused card opens it | 730 | yes | yes | pass | 32.38 |  |
| D4 | Enter on a focused card opens it | 390 | yes | yes | pass | 19.6 |  |
| D4 | search filters the list: input to paint, Event Timing p75 | 1440 | 24 ms | ≤ 16 ms | **fail** | 17.7 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 9 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 730 | 24 ms | ≤ 16 ms | **fail** | 32.38 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 9.1 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 390 | 24 ms | ≤ 50 ms | pass | 20.35 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 13.5 ms); 10 over the reporting floor |
| D5 | edit->decks warm, same document | 1440 | 64.1 ms | ≤ 50 ms | **fail** | 14.88 |  |
| D5 | edit->decks warm, same document | 730 | 67.1 ms | ≤ 50 ms | **fail** | 16.82 |  |
| D5 | edit->decks warm, same document | 390 | 203.1 ms | ≤ 50 ms | **fail** | 25.54 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 1440 | 3 cards | ≤ 0 | **fail** | 16.28 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 16.38 | not measured: no strip card in view at this width |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 33.81 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 18.19 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 23.8 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 10.3 ms | ≤ 50 ms | pass | 15.85 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 16.18 | 12 of 12 drawn in the next frame; frame probe p75 12.2 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 18.19 | 12 of 12 drawn in the next frame; frame probe p75 11.3 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 56 ms | ≤ 16 ms | **fail** | 23.8 | 12 of 12 drawn in the next frame; frame probe p75 52.2 ms |
| P3 | filled accents on the viewer bar | 1440 | 1 |  |  | 15.24 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 18.32 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 24.74 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | no | yes | **fail** | 15.24 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 730 | no | yes | **fail** | 18.32 | shown: "Arrow keys move. Press ? for every shortcut." |
| P3 | the hint line is gone | 390 | no | yes | **fail** | 24.74 | shown: "Arrow keys move. Press ? for every shortcut." |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 68 KB | ≤ 0 KB | **fail** | 16.88 | 3 inline scripts of 2032 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 68 KB | ≤ 0 KB | **fail** | 17.8 | 3 inline scripts of 2032 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 68 KB | ≤ 0 KB | **fail** | 33.61 | 3 inline scripts of 2032 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 16.88 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 17.8 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 33.61 |  |
| H1 | LCP time | 1440 | 108 ms |  |  | 16.88 | reported |
| H1 | LCP time | 730 | 128 ms |  |  | 17.8 | reported |
| H1 | LCP time | 390 | 272 ms |  |  | 33.61 | reported |
| H2 | home->new warm (document navigation) | 1440 | 45.6 ms | ≤ 50 ms | pass | 14.21 |  |
| H2 | home->new warm (document navigation) | 730 | 105.7 ms | ≤ 50 ms | **fail** | 15.16 |  |
| H2 | home->new warm (document navigation) | 390 | 251.9 ms | ≤ 50 ms | **fail** | 29.04 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 16.88 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 17.8 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 33.61 |  |
