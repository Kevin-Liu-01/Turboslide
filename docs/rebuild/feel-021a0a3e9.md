# Feel: 021a0a3e9

Base http://localhost:4378, commit `021a0a3e9`, 2026-12-15T19:29:55.356Z to 2026-12-15T19:33:19.583Z, Chrome 147.0.7727.15 (chromium-1217). Written by `scripts/probes/feel.mjs`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from `uptime` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.

| Row | Case | Width | Value | Target | Pass | Load | Status and note |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 1440 | 0 cards | ≤ 0 | pass | 61.28 |  |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 730 |  | ≤ 0 |  | 71.87 | not measured: no strip card in view at this width |
| P1 | blank strip cards every 100 ms to 2.5 s (worst mark) | 390 |  | ≤ 0 |  | 79.17 | not measured: no strip card in view at this width |
| P2 | Present from the viewer | 730 |  |  |  | 77.81 | not measured: no visible Present key at this width |
| P2 | Present from the viewer | 390 |  |  |  | 76.44 | not measured: no visible Present key at this width |
| P2 | Present from the viewer: click to the first present frame (painted, p75) | 1440 | 11.6 ms | ≤ 50 ms | pass | 72.32 | 10 of 10 in the next frame |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 1440 | 32 ms | ≤ 16 ms | **fail** | 72.79 | 12 of 12 drawn in the next frame; frame probe p75 10.8 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 730 | 32 ms | ≤ 16 ms | **fail** | 77.81 | 12 of 12 drawn in the next frame; frame probe p75 12.5 ms |
| P2 | slide change (ArrowRight): input to paint, Event Timing p75 | 390 | 64 ms | ≤ 16 ms | **fail** | 76.44 | 12 of 12 drawn in the next frame; frame probe p75 59.5 ms |
| P3 | filled accents on the viewer bar | 1440 | 1 |  |  | 71.54 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 730 | 0 |  |  | 76.84 | reported (section 3 names two accents on one bar); help key present |
| P3 | filled accents on the viewer bar | 390 | 0 |  |  | 77.78 | reported (section 3 names two accents on one bar); help key present |
| P3 | the hint line is gone | 1440 | yes | yes | pass | 71.54 |  |
| P3 | the hint line is gone | 730 | yes | yes | pass | 76.84 |  |
| P3 | the hint line is gone | 390 | yes | yes | pass | 77.78 |  |
