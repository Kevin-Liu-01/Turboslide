# Feel: lane3-final

Base http://localhost:4375, commit `6bebe784b`, 2026-12-15T20:18:51.824Z to 2026-12-15T20:23:37.391Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G3 | decks->edit cold, same document | 1440 | 148.1 ms |  |  | 51.86 | reported; the target is warm |
| G3 | decks->edit cold, same document | 730 | 154.7 ms |  |  | 62.01 | reported; the target is warm |
| G3 | decks->edit cold, same document | 390 | 559.2 ms |  |  | 51.08 | reported; the target is warm |
| G3 | decks->edit warm, same document | 1440 | 147.6 ms | ≤ 50 ms | **fail** | 51.86 |  |
| G3 | decks->edit warm, same document | 730 | 163 ms | ≤ 50 ms | **fail** | 62.01 |  |
| G3 | decks->edit warm, same document | 390 | 526.7 ms | ≤ 50 ms | **fail** | 51.08 |  |
| G3 | decks->new cold, same document | 1440 | 52 ms |  |  | 53.52 | reported; the target is warm |
| G3 | decks->new cold, same document | 730 | 60.6 ms |  |  | 62.26 | reported; the target is warm |
| G3 | decks->new cold, same document | 390 | 86.4 ms |  |  | 54.6 | reported; the target is warm |
| G3 | decks->new warm, same document | 1440 | 138.7 ms | ≤ 50 ms | **fail** | 53.52 |  |
| G3 | decks->new warm, same document | 730 | 140.5 ms | ≤ 50 ms | **fail** | 62.26 |  |
| G3 | decks->new warm, same document | 390 | 494 ms | ≤ 50 ms | **fail** | 54.6 |  |
| G3 | decks->trash cold, same document | 1440 | 51.1 ms |  |  | 52.28 | reported; the target is warm |
| G3 | decks->trash cold, same document | 730 | 43.3 ms |  |  | 61.92 | reported; the target is warm |
| G3 | decks->trash cold, same document | 390 | 92.3 ms |  |  | 53.76 | reported; the target is warm |
| G3 | decks->trash warm, same document | 1440 | 57.9 ms | ≤ 50 ms | **fail** | 52.28 |  |
| G3 | decks->trash warm, same document | 730 | 57.9 ms | ≤ 50 ms | **fail** | 61.92 |  |
| G3 | decks->trash warm, same document | 390 | 99.6 ms | ≤ 50 ms | **fail** | 53.76 |  |
| G3 | edit->decks cold, same document | 1440 | 87.1 ms |  |  | 51.79 | reported; the target is warm |
| G3 | edit->decks cold, same document | 730 | 76.4 ms |  |  | 62.89 | reported; the target is warm |
| G3 | edit->decks cold, same document | 390 | 228.3 ms |  |  | 49.95 | reported; the target is warm |
| G3 | edit->decks warm, same document | 1440 | 103.6 ms | ≤ 50 ms | **fail** | 51.79 |  |
| G3 | edit->decks warm, same document | 730 | 80.1 ms | ≤ 50 ms | **fail** | 62.89 |  |
| G3 | edit->decks warm, same document | 390 | 228 ms | ≤ 50 ms | **fail** | 49.95 |  |
| G3 | home->decks cold, document navigation | 1440 | 45.6 ms |  |  | 54.44 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 730 | 61.7 ms |  |  | 61.67 | reported; the target is warm |
| G3 | home->decks cold, document navigation | 390 | 306.5 ms |  |  | 56.57 | reported; the target is warm |
| G3 | home->decks warm, document navigation | 1440 | 65.8 ms | ≤ 50 ms | **fail** | 54.44 |  |
| G3 | home->decks warm, document navigation | 730 | 53.6 ms | ≤ 50 ms | **fail** | 61.67 |  |
| G3 | home->decks warm, document navigation | 390 | 295.9 ms | ≤ 50 ms | **fail** | 56.57 |  |
| G3 | home->new cold, document navigation | 1440 | 118.3 ms |  |  | 55 | reported; the target is warm |
| G3 | home->new cold, document navigation | 730 | 109.7 ms |  |  | 61.67 | reported; the target is warm |
| G3 | home->new cold, document navigation | 390 | 312.9 ms |  |  | 57.93 | reported; the target is warm |
| G3 | home->new warm, document navigation | 1440 | 109.8 ms | ≤ 50 ms | **fail** | 55 |  |
| G3 | home->new warm, document navigation | 730 | 109.8 ms | ≤ 50 ms | **fail** | 61.67 |  |
| G3 | home->new warm, document navigation | 390 | 276.6 ms | ≤ 50 ms | **fail** | 57.93 |  |
| G3 | trash->decks cold, same document | 1440 | 71.5 ms |  |  | 52.28 | reported; the target is warm |
| G3 | trash->decks cold, same document | 730 | 84.4 ms |  |  | 60.88 | reported; the target is warm |
| G3 | trash->decks cold, same document | 390 | 179 ms |  |  | 52.65 | reported; the target is warm |
| G3 | trash->decks warm, same document | 1440 | 108.3 ms | ≤ 50 ms | **fail** | 52.28 |  |
| G3 | trash->decks warm, same document | 730 | 73.5 ms | ≤ 50 ms | **fail** | 60.88 |  |
| G3 | trash->decks warm, same document | 390 | 186.5 ms | ≤ 50 ms | **fail** | 52.65 |  |
| G3 | worst warm link | 1440 | 147.6 ms | ≤ 50 ms | **fail** | 51.4 |  |
| G3 | worst warm link | 730 | 163 ms | ≤ 50 ms | **fail** | 61.94 |  |
| G3 | worst warm link | 390 | 526.7 ms | ≤ 50 ms | **fail** | 49.15 |  |
| G4 | decks->edit: the mark drawn and still in every frame | 1440 | no | yes | **fail** | 51.4 | 120 frames sampled, 0 without the drawn mark (svg); 2 distinct mark boxes (x,y,w,h: 40,20,24,24 then 14,10,24,24); view-transition-name ts-mark, none |
| G4 | decks->edit: the mark drawn and still in every frame | 730 | no | yes | **fail** | 61.94 | 120 frames sampled, 0 without the drawn mark (svg); 3 distinct mark boxes (x,y,w,h: 20,20,24,24 then 14,10,24,24 then 12,10,24,24); view-transition-name ts-mark, none |
| G4 | decks->edit: the mark drawn and still in every frame | 390 | no | yes | **fail** | 49.15 | 120 frames sampled, 0 without the drawn mark (svg); 3 distinct mark boxes (x,y,w,h: 16,20,24,24 then 10,10,24,24 then 8,10,24,24); view-transition-name ts-mark, none |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 61.78 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 57.66 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 60.36 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 65.47 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 56.5 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 60.88 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 63.51 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 56.5 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 60.65 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 57.57 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 60.15 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 59.75 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 65.42 |  |
| G5 | /home | 730 | 0 | 0 | pass | 55.93 |  |
| G5 | /home | 390 | 0 | 0 | pass | 60.61 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 59.27 |  |
| G5 | /new | 730 | 0 | 0 | pass | 60.17 |  |
| G5 | /new | 390 | 0 | 0 | pass | 62.42 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 59.9 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 60.53 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 62.8 |  |
| G10 | /deck/gt-brand | 1440 | 2,514.2 KB | ≤ 900 KB | **fail** | 61.78 |  |
| G10 | /deck/gt-brand | 730 | 2,514.2 KB | ≤ 900 KB | **fail** | 57.66 |  |
| G10 | /deck/gt-brand | 390 | 2,514.2 KB | ≤ 900 KB | **fail** | 60.36 |  |
| G10 | /decks | 1440 | 697.5 KB | ≤ 400 KB | **fail** | 65.47 |  |
| G10 | /decks | 730 | 697.5 KB | ≤ 400 KB | **fail** | 56.5 |  |
| G10 | /decks | 390 | 697.5 KB | ≤ 400 KB | **fail** | 60.88 |  |
| G10 | /decks/trash | 1440 | 628.5 KB | ≤ 400 KB | **fail** | 63.51 |  |
| G10 | /decks/trash | 730 | 628.5 KB | ≤ 400 KB | **fail** | 56.5 |  |
| G10 | /decks/trash | 390 | 628.5 KB | ≤ 400 KB | **fail** | 60.65 |  |
| G10 | /edit/gt-brand | 1440 | 3,287 KB | ≤ 1,600 KB | **fail** | 57.57 |  |
| G10 | /edit/gt-brand | 730 | 3,287 KB | ≤ 1,600 KB | **fail** | 60.15 |  |
| G10 | /edit/gt-brand | 390 | 3,287 KB | ≤ 1,600 KB | **fail** | 59.75 |  |
| G10 | /home | 1440 | 68 KB | ≤ 150 KB | pass | 65.42 |  |
| G10 | /home | 730 | 68 KB | ≤ 150 KB | pass | 55.93 |  |
| G10 | /home | 390 | 68 KB | ≤ 150 KB | pass | 60.61 |  |
| G10 | /new | 1440 | 3,219.9 KB | ≤ 1,600 KB | **fail** | 59.27 |  |
| G10 | /new | 730 | 3,219.9 KB | ≤ 1,600 KB | **fail** | 60.17 |  |
| G10 | /new | 390 | 3,219.9 KB | ≤ 1,600 KB | **fail** | 62.42 |  |
| G10 | /present/gt-brand | 1440 | 1,617.8 KB | ≤ 900 KB | **fail** | 59.9 |  |
| G10 | /present/gt-brand | 730 | 1,617.8 KB | ≤ 900 KB | **fail** | 60.53 |  |
| G10 | /present/gt-brand | 390 | 1,617.8 KB | ≤ 900 KB | **fail** | 62.8 |  |
