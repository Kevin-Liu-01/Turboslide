# Lane 0: the feel harness and the before numbers

The notes of lane 0 of `docs/REBUILD.md` (section 6). `scripts/probes/feel.mjs` is the harness,
and its tables are `feel-before-local.md` (the node-server build of `8e9525831` on port 4371)
and `feel-before-prod.md` (production, read only). The twelve shots are under `before/`.

## How far one run can be trusted

The machine's one minute load average was 71 to 135 through both runs. A first full local run
of the same build and the second one disagree on pass or fail for 11 entries; the local table's
header lists them. A row near its target needs two agreeing runs before a lane claims it.

## Findings the plan did not have

1. **The production checkpoint.** About ten minutes into the production run every headless load
   met a 403 Vercel Security Checkpoint ("Failed to verify your browser", code 21) on `/home` and
   `/decks` at every width, while curl got 200. It lifted after about ten minutes, and the three
   rows it stopped were measured again. `firewall/rules.json` holds two candidates: R11 (every
   path, 200 requests per 10 s keyed on the TLS fingerprint alone) and managed Bot Protection.
   Which one is live was not read. Later lanes keep production runs short, or Kevin decides on a
   bypass.
2. **Production `/home` loads Google Analytics:** `gtag.js` at 551,688 bytes decoded (185,137
   encoded) plus a collect POST per load, so `/home` is 604.9 KB of script on production and
   53.2 KB locally. Every other route's script bytes match the local build exactly.
3. **`/home` prefetches the app.** Its speculation rules fetch 130 to 264 script files after
   load: about 0.96 MB compressed on production, 6.0 to 12.1 MB decoded. With R11 enforced, one
   visit comes close to its 200 request window.
4. **The LCP of `/home` is the hero picture** (`hero-1280-light.webp` at 1440 and 730,
   `hero-358` at 390), not the heading H1 names.
5. **A slide change is slower than the plan's "14 ms today".** The slide is drawn in the next
   frame 12 times of 12, but Event Timing's input to paint p75 is 32 to 128 ms at the desktop
   widths.
6. **`/edit` to `/decks` is already an in-page navigation:** 33 to 83 ms at the desktop widths,
   not the 1,114 ms full load the plan cites; at 390 it runs a view transition and takes 160 to
   256 ms.
7. **Undo and redo are slow:** Event Timing p75 168 to 216 ms at the desktop widths in the
   second run, and the result lands in the next frame in at most 1 of 12 tries.
8. **Menus open on click, never on pointerdown,** and moving across the bar switches menus one
   frame late. The zoom value dropdown (`view.zoom.value`) closes on Escape without returning
   focus to its trigger.
9. **The snackbar holds 5 s** (`SNACKBAR_HOLD_MS`, `packages/chrome/src/Snackbar.tsx`) where G7
   says 4 s, and the editor has two `role=status` regions where G7 wants one.
10. **The mark moves between routes:** (40,20) on `/decks` at 1440 and (20,20) at 730 against
    (14,10) or (13,10) in the editor; at 390 a placeholder box shows for 4 to 39 frames before
    the mark. No `view-transition-name` is set.
11. **At 730** the editor drops the filmstrip, and the viewer drops the strip and the Present key.
12. **Layout shift:** `/deck/gt-brand` at 390 shifts 0.0004 locally in both runs (the toolbar's
    right group moves at about 1.5 s); at 730 it shifted 0.1464 once and 0 the next time.
13. **`/decks` is a CDN MISS on production** at every width, while `/home` is a HIT.
14. **Two notes on the measurement.** The POSTs the read only guard blocked on `/new` were the
    studio session poll, which retried every 2 s only because the guard refused it. Production's
    script bytes match the local build of `8e9525831` exactly, so the production table's commit
    names the checkout, not a deployment read separately.

## What could not be measured

On production, every row that needs a write or typing (E1's first write, E2's drag, E5's
reorder, E6, E7, E8, G7 and D4's keys), `/edit/gt-brand` (E1, G5 and G10 there; the read only
run uses `/new` where a link needs an editor) and D3 (an anonymous visitor has no deck). At 730
the editor has no filmstrip, so P1, E5 and the slide delete rows do not run. At 390 there is no
menu bar (E3, G8), no hover (G6), no strip card in view (P1) and no Present key (P2).
