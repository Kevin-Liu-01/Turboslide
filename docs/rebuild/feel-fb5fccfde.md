# Feel: fb5fccfde

Base http://localhost:4379, commit `fb5fccfde`, 2026-12-15T20:01:56.280Z to 2026-12-15T20:05:26.853Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G5 | /deck/gt-brand | 1440 | 0 | 0 | pass | 65.92 |  |
| G5 | /deck/gt-brand | 730 | 0 | 0 | pass | 77.68 |  |
| G5 | /deck/gt-brand | 390 | 0.0004 | 0 | **fail** | 54.48 |  |
| G5 | /decks | 1440 | 0 | 0 | pass | 65.04 |  |
| G5 | /decks | 730 | 0 | 0 | pass | 67.43 |  |
| G5 | /decks | 390 | 0 | 0 | pass | 58.48 |  |
| G5 | /decks/trash | 1440 | 0 | 0 | pass | 65.04 |  |
| G5 | /decks/trash | 730 | 0 | 0 | pass | 73.57 |  |
| G5 | /decks/trash | 390 | 0 | 0 | pass | 56.52 |  |
| G5 | /edit/gt-brand | 1440 | 0 | 0 | pass | 68.63 |  |
| G5 | /edit/gt-brand | 730 | 0 | 0 | pass | 71.24 |  |
| G5 | /edit/gt-brand | 390 | 0 | 0 | pass | 49.92 |  |
| G5 | /home | 1440 | 0 | 0 | pass | 65.05 |  |
| G5 | /home | 730 | 0 | 0 | pass | 67.04 |  |
| G5 | /home | 390 | 0 | 0 | pass | 60.61 |  |
| G5 | /new | 1440 | 0 | 0 | pass | 68.77 |  |
| G5 | /new | 730 | 0 | 0 | pass | 73.44 |  |
| G5 | /new | 390 | 0 | 0 | pass | 50.7 |  |
| G5 | /present/gt-brand | 1440 | 0 | 0 | pass | 68.93 |  |
| G5 | /present/gt-brand | 730 | 0 | 0 | pass | 74.17 |  |
| G5 | /present/gt-brand | 390 | 0 | 0 | pass | 52.68 |  |
| G10 | /deck/gt-brand | 1440 | 2,513.7 KB | ≤ 900 KB | **fail** | 65.92 |  |
| G10 | /deck/gt-brand | 730 | 2,513.7 KB | ≤ 900 KB | **fail** | 77.68 |  |
| G10 | /deck/gt-brand | 390 | 2,513.7 KB | ≤ 900 KB | **fail** | 54.48 |  |
| G10 | /decks | 1440 | 1,174.6 KB | ≤ 400 KB | **fail** | 65.04 |  |
| G10 | /decks | 730 | 1,174.6 KB | ≤ 400 KB | **fail** | 67.43 |  |
| G10 | /decks | 390 | 1,174.6 KB | ≤ 400 KB | **fail** | 58.48 |  |
| G10 | /decks/trash | 1440 | 627.9 KB | ≤ 400 KB | **fail** | 65.04 |  |
| G10 | /decks/trash | 730 | 627.9 KB | ≤ 400 KB | **fail** | 73.57 |  |
| G10 | /decks/trash | 390 | 627.9 KB | ≤ 400 KB | **fail** | 56.52 |  |
| G10 | /edit/gt-brand | 1440 | 3,285.8 KB | ≤ 1,600 KB | **fail** | 68.63 |  |
| G10 | /edit/gt-brand | 730 | 3,285.8 KB | ≤ 1,600 KB | **fail** | 71.24 |  |
| G10 | /edit/gt-brand | 390 | 3,285.8 KB | ≤ 1,600 KB | **fail** | 49.92 |  |
| G10 | /home | 1440 | 68 KB | ≤ 150 KB | pass | 65.05 |  |
| G10 | /home | 730 | 68 KB | ≤ 150 KB | pass | 67.04 |  |
| G10 | /home | 390 | 68 KB | ≤ 150 KB | pass | 60.61 |  |
| G10 | /new | 1440 | 3,219.4 KB | ≤ 1,600 KB | **fail** | 68.77 |  |
| G10 | /new | 730 | 3,219.4 KB | ≤ 1,600 KB | **fail** | 73.44 |  |
| G10 | /new | 390 | 3,219.4 KB | ≤ 1,600 KB | **fail** | 50.7 |  |
| G10 | /present/gt-brand | 1440 | 1,616.9 KB | ≤ 900 KB | **fail** | 68.93 |  |
| G10 | /present/gt-brand | 730 | 1,616.9 KB | ≤ 900 KB | **fail** | 74.17 |  |
| G10 | /present/gt-brand | 390 | 1,616.9 KB | ≤ 900 KB | **fail** | 52.68 |  |
| H1 | JS before first paint (external scripts fetched before FCP) | 1440 | 0 KB | ≤ 0 KB | pass | 65.05 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 730 | 0 KB | ≤ 0 KB | pass | 67.04 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | JS before first paint (external scripts fetched before FCP) | 390 | 0 KB | ≤ 0 KB | pass | 60.61 | 5 inline scripts of 3033 characters beside them (the theme stamp among them); render-blocking external JS 0 bytes |
| H1 | LCP element is the heading | 1440 | no | yes | **fail** | 65.05 |  |
| H1 | LCP element is the heading | 730 | no | yes | **fail** | 67.04 |  |
| H1 | LCP element is the heading | 390 | no | yes | **fail** | 60.61 |  |
| H1 | LCP time | 1440 | 140 ms |  |  | 65.05 | reported |
| H1 | LCP time | 730 | 128 ms |  |  | 67.04 | reported |
| H1 | LCP time | 390 | 200 ms |  |  | 60.61 | reported |
| H2 | home->new warm (document navigation) | 1440 | 101.6 ms | ≤ 50 ms | **fail** | 67.79 |  |
| H2 | home->new warm (document navigation) | 730 | 77.7 ms | ≤ 50 ms | **fail** | 70.02 |  |
| H2 | home->new warm (document navigation) | 390 | 231.1 ms | ≤ 50 ms | **fail** | 48.83 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 1440 | yes | yes | pass | 65.05 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 730 | yes | yes | pass | 67.04 |  |
| H3 | heading and buttons readable and pressable in the first painted frame | 390 | yes | yes | pass | 60.61 |  |
