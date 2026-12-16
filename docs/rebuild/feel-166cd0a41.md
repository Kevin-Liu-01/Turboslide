# Feel: 166cd0a41

Base http://localhost:4377, commit `166cd0a41`, 2026-12-15T20:06:19.084Z to 2026-12-15T20:11:03.997Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G3 | decks->edit cold, same document | 1440 | 146.2 ms |  |  | 64.26 | reported; the target is warm |
| G3 | decks->edit cold, same document | 730 | 150.3 ms |  |  | 48.62 | reported; the target is warm |
| G3 | decks->edit cold, same document | 390 | 118.8 ms |  |  | 41.64 | reported; the target is warm |
| G3 | decks->edit warm, same document | 1440 | 147.6 ms | ≤ 50 ms | **fail** | 64.26 |  |
| G3 | decks->edit warm, same document | 730 | 53.6 ms | ≤ 50 ms | **fail** | 48.62 |  |
| G3 | decks->edit warm, same document | 390 | 517.1 ms | ≤ 50 ms | **fail** | 41.64 |  |
| G3 | decks->new cold, same document | 1440 | 150.4 ms |  |  | 65.88 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 146.6 ms |  |  | 49.99 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 541.5 ms |  |  | 40.85 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 145.1 ms | ≤ 50 ms | **fail** | 65.88 |  |
| G3 | decks->new warm, same document | 730 | 181 ms | ≤ 50 ms | **fail** | 49.99 |  |
| G3 | decks->new warm, same document | 390 | 477.9 ms | ≤ 50 ms | **fail** | 40.85 |  |
| G3 | decks->trash cold, same document | 1440 | 47 ms |  |  | 65.41 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 46 ms |  |  | 49.11 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 88.5 ms |  |  | 41.35 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 47 ms | ≤ 50 ms | pass | 65.41 |  |
| G3 | decks->trash warm, same document | 730 | 53.6 ms | ≤ 50 ms | **fail** | 49.11 |  |
| G3 | decks->trash warm, same document | 390 | 86.2 ms | ≤ 50 ms | **fail** | 41.35 |  |
| G3 | edit->decks cold, same document | 1440 | 76.5 ms |  |  | 63.92 | reported; the target is warm |
| G3 | edit->decks cold, same document | 730 | 66.6 ms |  |  | 48.09 | reported; the target is warm |
| G3 | edit->decks cold, same document | 390 | 132.1 ms |  |  | 41.27 | reported; the target is warm |
| G3 | edit->decks warm, same document | 1440 | 73.7 ms | ≤ 50 ms | **fail** | 63.92 |  |
| G3 | edit->decks warm, same document | 730 | 72 ms | ≤ 50 ms | **fail** | 48.09 |  |
| G3 | edit->decks warm, same document | 390 | 173.4 ms | ≤ 50 ms | **fail** | 41.27 |  |
| G3 | home->decks cold, document navigation | 1440 | 45.5 ms |  |  | 68.57 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 69.7 ms |  |  | 47.21 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 254 ms |  |  | 41.02 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 45.4 ms | ≤ 50 ms | pass | 68.57 |  |
| G3 | home->decks warm, document navigation | 730 | 45.6 ms | ≤ 50 ms | pass | 47.21 |  |
| G3 | home->decks warm, document navigation | 390 | 231.6 ms | ≤ 50 ms | **fail** | 41.02 |  |
| G3 | home->new cold, document navigation | 1440 | 117.6 ms |  |  | 68.57 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 105.6 ms |  |  | 47.21 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 355.2 ms |  |  | 41.02 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 129.7 ms | ≤ 50 ms | **fail** | 68.57 |  |
| G3 | home->new warm, document navigation | 730 | 109.7 ms | ≤ 50 ms | **fail** | 47.21 |  |
| G3 | home->new warm, document navigation | 390 | 328.4 ms | ≤ 50 ms | **fail** | 41.02 |  |
| G3 | trash->decks cold, same document | 1440 | 63.7 ms |  |  | 65.41 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 64.9 ms |  |  | 48.62 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 152.1 ms |  |  | 41.35 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 72.5 ms | ≤ 50 ms | **fail** | 65.41 |  |
| G3 | trash->decks warm, same document | 730 | 71.8 ms | ≤ 50 ms | **fail** | 48.62 |  |
| G3 | trash->decks warm, same document | 390 | 175.9 ms | ≤ 50 ms | **fail** | 41.35 |  |
| G3 | worst warm link | 1440 | 147.6 ms | ≤ 50 ms | **fail** | 62.24 |  |
| G3 | worst warm link | 730 | 181 ms | ≤ 50 ms | **fail** | 47.04 |  |
| G3 | worst warm link | 390 | 517.1 ms | ≤ 50 ms | **fail** | 41.25 |  |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 74.21 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 52.44 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 42.7 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 71.71 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 55.59 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 43.13 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 74.21 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 53.78 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 43.2 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 72.59 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 49.38 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 42.06 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 64.46 |  |
| G5 | /home | 730 | 0 | 0 | pass | 57.39 |  |
| G5 | /home | 390 | 0 | 0 | pass | 44.36 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 74.99 |  |
| G5 | /new | 730 | 0 | 0 | pass | 49.93 |  |
| G5 | /new | 390 | 0 | 0 | pass | 40.59 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 78.13 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 50.88 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 41.68 |  |
| G6 | /decks view and sort keys: one shared hover plate | 1440 |  |  |  | 59.36 | not measured: 0 controls in view |
| G6 | /decks view and sort keys: one shared hover plate | 730 |  |  |  | 47.25 | not measured: 0 controls in view |
| G6 | decks keys: no plate on touch | 390 |  |  |  | 40.56 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar and menu bar: no plate on touch | 390 |  |  |  | 41.31 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | editor toolbar: one shared hover plate | 1440 | yes | yes | pass | 62.24 |  |
| G6 | editor toolbar: one shared hover plate | 730 | yes | yes | pass | 46.32 |  |
| G6 | menu bar: one shared hover plate | 1440 | yes | yes | pass | 61.74 |  |
| G6 | menu bar: one shared hover plate | 730 | yes | yes | pass | 46.32 |  |
| G6 | menu rows: one shared hover plate | 1440 | yes | yes | pass | 61.74 |  |
| G6 | menu rows: one shared hover plate | 730 | yes | yes | pass | 46.32 |  |
| G6 | viewer toolbar: no plate on touch | 390 |  |  |  | 41.31 | not measured: touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does |
| G6 | viewer toolbar: one shared hover plate | 1440 | yes | yes | pass | 59.36 |  |
| G6 | viewer toolbar: one shared hover plate | 730 | yes | yes | pass | 47.25 |  |
| G9 | apps/studio/src/components/site/copy.test.ts | all | yes | yes | pass | 54.9 | 4 passed (4) |
| G9 | packages/theme/src/copy.test.ts | all | yes | yes | pass | 54.9 | 4 passed (4) |
| G9 | scan.sh apps/studio copy | all | 0 hits | ≤ 0 | pass | 54.9 |  |
| G9 | the empty /decks line ("No presentations yet") | 1440 | yes | yes | pass | 68.57 | gone |
| G9 | the empty /decks line ("No presentations yet") | 730 | yes | yes | pass | 47.21 | gone |
| G9 | the empty /decks line ("No presentations yet") | 390 | yes | yes | pass | 41.02 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 1440 | yes | yes | pass | 68.57 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 730 | yes | yes | pass | 47.21 | gone |
| G9 | the viewer hint line ("Arrow keys move. Press ? for every shortcut.") | 390 | yes | yes | pass | 41.02 | gone |
| G10 | /deck/gt-brand | 1440 | 2,513.4 KB | ≤ 900 KB | **fail** | 74.21 |  |
| G10 | /deck/gt-brand | 730 | 2,513.4 KB | ≤ 900 KB | **fail** | 52.44 |  |
| G10 | /deck/gt-brand | 390 | 2,513.4 KB | ≤ 900 KB | **fail** | 42.7 |  |
| G10 | /decks | 1440 | 3,540 KB | ≤ 400 KB | **fail** | 71.71 |  |
| G10 | /decks | 730 | 3,540 KB | ≤ 400 KB | **fail** | 55.59 |  |
| G10 | /decks | 390 | 3,540 KB | ≤ 400 KB | **fail** | 43.13 |  |
| G10 | /decks/trash | 1440 | 753.6 KB | ≤ 400 KB | **fail** | 74.21 |  |
| G10 | /decks/trash | 730 | 753.6 KB | ≤ 400 KB | **fail** | 53.78 |  |
| G10 | /decks/trash | 390 | 753.6 KB | ≤ 400 KB | **fail** | 43.2 |  |
| G10 | /edit/gt-brand | 1440 | 3,441.3 KB | ≤ 1,600 KB | **fail** | 72.59 |  |
| G10 | /edit/gt-brand | 730 | 3,441.3 KB | ≤ 1,600 KB | **fail** | 49.38 |  |
| G10 | /edit/gt-brand | 390 | 3,441.3 KB | ≤ 1,600 KB | **fail** | 42.06 |  |
| G10 | /home | 1440 | 68 KB | ≤ 150 KB | pass | 64.46 |  |
| G10 | /home | 730 | 68 KB | ≤ 150 KB | pass | 57.39 |  |
| G10 | /home | 390 | 68 KB | ≤ 150 KB | pass | 44.36 |  |
| G10 | /new | 1440 | 3,383.1 KB | ≤ 1,600 KB | **fail** | 74.99 |  |
| G10 | /new | 730 | 3,383.1 KB | ≤ 1,600 KB | **fail** | 49.93 |  |
| G10 | /new | 390 | 3,383.1 KB | ≤ 1,600 KB | **fail** | 40.59 |  |
| G10 | /present/gt-brand | 1440 | 1,616.7 KB | ≤ 900 KB | **fail** | 78.13 |  |
| G10 | /present/gt-brand | 730 | 1,616.7 KB | ≤ 900 KB | **fail** | 50.88 |  |
| G10 | /present/gt-brand | 390 | 1,616.7 KB | ≤ 900 KB | **fail** | 41.68 |  |
| D1 | CLS of /decks | 1440 | 0 | 0 | pass | 71.71 |  |
| D1 | CLS of /decks | 730 | 0 | 0 | pass | 55.59 |  |
| D1 | CLS of /decks | 390 | 0 | 0 | pass | 43.13 |  |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 1440 | yes | yes | pass | 59.36 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 730 | yes | yes | pass | 47.25 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D1 | static shell in the server HTML (app bar, search, start band, list frame) | 390 | yes | yes | pass | 40.56 | local: no CDN to read; the shell is read from the server HTML with scripts off |
| D2 | no view switch or sort while the list is empty | 1440 | yes | yes | pass | 59.36 |  |
| D2 | no view switch or sort while the list is empty | 730 | yes | yes | pass | 47.25 |  |
| D2 | no view switch or sort while the list is empty | 390 | yes | yes | pass | 40.56 |  |
| D2 | ways to start a presentation on an empty list | 1440 | 1 | 1 | pass | 59.36 | home.blank; the empty state reads "" |
| D2 | ways to start a presentation on an empty list | 730 | 1 | 1 | pass | 47.25 | home.blank; the empty state reads "" |
| D2 | ways to start a presentation on an empty list | 390 | 1 | 1 | pass | 40.56 | home.blank; the empty state reads "" |
| D3 | decks->edit warm, same document | 1440 | 147.6 ms | ≤ 50 ms | **fail** | 64.26 |  |
| D3 | decks->edit warm, same document | 730 | 53.6 ms | ≤ 50 ms | **fail** | 48.62 |  |
| D3 | decks->edit warm, same document | 390 | 517.1 ms | ≤ 50 ms | **fail** | 41.64 |  |
| D4 | / focuses search | 1440 | yes | yes | pass | 59.36 | focus on home.search |
| D4 | / focuses search | 730 | yes | yes | pass | 47.25 | focus on home.search |
| D4 | / focuses search | 390 | yes | yes | pass | 40.56 | focus on home.search |
| D4 | arrow keys walk the cards | 1440 | yes | yes | pass | 59.36 | 2 cards; from home.open.untitled-20261215-gn6ye6q56wisir2dpxum3sgbdy: ArrowRight to home.open.untitled-20261215-o6i5xmyrx4eh7mdbz62e4yueka, ArrowDown to home.open.untitled-20261215-o6i5xmyrx4eh7mdbz62e4yueka |
| D4 | arrow keys walk the cards | 730 | yes | yes | pass | 46.11 | 2 cards; from home.open.untitled-20261215-u263xhndjxfbvarybzm6pmkz2i: ArrowRight to home.open.untitled-20261215-k5xepcmchwbf4mxgbpkyvzooea, ArrowDown to home.open.untitled-20261215-k5xepcmchwbf4mxgbpkyvzooea |
| D4 | arrow keys walk the cards | 390 | yes | yes | pass | 40.56 | 2 cards; from home.open.untitled-20261215-zfkcuysa3inqzmbgskj6oe72qm: ArrowRight to home.open.untitled-20261215-imuq55m6v5pxxooutxfqbu5mbq, ArrowDown to home.open.untitled-20261215-imuq55m6v5pxxooutxfqbu5mbq |
| D4 | Delete on a focused card moves it to the trash with Undo | 1440 | yes | yes | pass | 58.29 | card hidden true; snackbar "Moved to trashUndo"; restored true |
| D4 | Delete on a focused card moves it to the trash with Undo | 730 | yes | yes | pass | 45.22 | card hidden true; snackbar "Moved to trashUndo"; restored true |
| D4 | Delete on a focused card moves it to the trash with Undo | 390 | yes | yes | pass | 40.51 | card hidden true; snackbar "Moved to trashUndo"; restored true |
| D4 | Enter on a focused card opens it | 1440 | yes | yes | pass | 58.29 |  |
| D4 | Enter on a focused card opens it | 730 | yes | yes | pass | 45.22 |  |
| D4 | Enter on a focused card opens it | 390 | yes | yes | pass | 40.51 |  |
| D4 | search filters the list: input to paint, Event Timing p75 | 1440 | 16 ms | ≤ 16 ms | pass | 58.29 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 7.6 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 730 | 16 ms | ≤ 16 ms | pass | 46.11 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 8.6 ms); 10 over the reporting floor |
| D4 | search filters the list: input to paint, Event Timing p75 | 390 | 24 ms | ≤ 50 ms | pass | 40.51 | 10 of 10 keystrokes filtered the list in the next frame (frames until filtered p75 painted 13.4 ms); 10 over the reporting floor |
| D5 | edit->decks warm, same document | 1440 | 73.7 ms | ≤ 50 ms | **fail** | 63.92 |  |
| D5 | edit->decks warm, same document | 730 | 72 ms | ≤ 50 ms | **fail** | 48.09 |  |
| D5 | edit->decks warm, same document | 390 | 173.4 ms | ≤ 50 ms | **fail** | 41.27 |  |
