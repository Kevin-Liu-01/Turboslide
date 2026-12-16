# Lane 4: the editor (docs/REBUILD.md section 6, rows E1 to E9 and R9)

Branch `claude/rebuild-lane-4-editor-4f2e97`, cut from lane 2's `claude/rebuild-lane-2-0c3e80`
at 295c652ce. The before is lane 2's run, `docs/rebuild/feel-12524a223.md`.

## What changed, by row

- **E1, the cached first slide.** `packages/viewer/src/Sheet.tsx` marks the stage
  `data-fit="css"` until the shell has measured it, and `Sheet.css` sizes the sheet with container
  units: fitSheet() in CSS, with the pads of `SHEET_PAD`, rounded to whole pixels, one pixel out,
  and the stage scaled by `tan(atan2(width, 1600px))`. The measured inline fit then writes the
  same numbers, so the handover moves nothing. Measured before hydration, with the JS chunks
  blocked, against after: identical boxes at 1440 by 900, 1013 by 677, 730 by 900 and 390 by 844
  (for example 1130 by 637 at 283, 156 at 1440). `sheet.test.ts` pins the pads against
  `SHEET_PAD`. The editor controller renders its first snapshot's slides in `DEFAULT_THEME`, so
  the server HTML carries the stage slide and the filmstrip's first cards (`Thumb` `eager`,
  `useNearWindow` `initial`, the `LiveClone.css` container fallback for `--k`). There are no
  hydration warnings in either theme.
- **E2.** The pointerdown already shows the ring, the squares and the chip in the next frame
  (12 of 12). The Event Timing p75 of 24 ms sits at the harness's floor, as E3's press does,
  which Kevin accepted at 24 ms.
- **E3.** `MenuBar.tsx` opens a title on a mouse press, through `flushSync` so the plate draws in
  the press's frame; a touch still opens on the click. Moving across the bar switches menus in
  the next frame. `Menu.tsx` opens a submenu at once and holds the open one for 200 ms only while
  the pointer travels inside the safe triangle toward it (`menu-aim.ts`, `menu-aim.test.ts`).
- **E4.** `EditorToolbar.css` makes the toolbar a size container: under 600 px it drops Print and
  Paint format, under 440 px Search, and the Menus key goes square. `PhoneEditor.css` puts the
  toolbar in the bottom row on a phone, between the strip and the safe area. The stage comes
  first, then the sideways filmstrip, then the notes. `edit-page.css` and the export card stand
  above that row.
- **E5.** While a card is dragged, the other cards move to their places in the dropped order on
  `--pt-spring`, in the column and in the phone's sideways strip. The dragged card, faded, sits
  where it would land. The drop is read from the pointer against the places measured at drag
  start (`slotDrop`), so a card moving out from under a still pointer never moves the drop. The
  drop is still one write (`slide.move` or `section.set`). The dropped order holds until the write
  lands, or for 1 s (`filmstrip-room.test.ts`). The list handles dragenter, dragover and drop.
  The first build cancelled dragover only. When a card moved under a still pointer, Chromium made
  that card the target with a dragenter and no dragover, then refused the drop at release (traced:
  dragenter on the card, dragleave, dragend, no drop). This failed the core walk's
  `slides.reorder` drags. Cancelling dragenter on the list lands the walk's above and below drags,
  a release in a gap, and the phone strip at 390 (`b902364ff`).
- **E7.** The undo chain (`serial-chain.ts`) starts a task on an idle chain in the caller's task.
  A Cmd+Z therefore commits inside the keydown, and React renders it at the keydown's discrete
  priority. Before, it committed a microtask later, on the default lane, and painted a frame late.
  Traced on dev: the heading changes before the keydown finishes bubbling.
- **E8.** It already passed: no looping motion during a write at any width. The phrases stay
  SPEC-3 15's ("All changes saved", "Saving…", "Offline. Changes will save when you reconnect").
- **R9.** `ExportCard.tsx` and `ExportCard.css` add one paper card at the bottom right
  (`data-control="export.card"`). It names the file and reads the progress sentence ("Preparing
  your PDF, slide 3 of 6"), never a percentage. Once the file is saved it reads "Saved, N pages"
  with Details, and it leaves 10 s later unless hovered or focused. A refusal reads its one
  sentence and stays until dismissed, as an error notice does (gate run 1's
  `export.refusal.sentence-and-retry` read an empty card 60 s after a refusal that had left at
  10 s). It enters and leaves on the
  in and out durations and nothing in it loops. The Download dialog's PDF and PowerPoint paths
  write to it instead of the snackbar (`export-card.test.tsx`, `download-dialog.test.tsx`).
- **E9.** No change in this lane's files. The slideshow draws its first slide in the click's next
  frame at every width (10 of 10). At 390 under load the click's task is long: a profile at 4x CPU
  throttle shows a 64 ms forced layout from `getBoundingClientRect` in the slideshow's
  `useLayoutEffect` pin, which is lane 6's `Slideshow.tsx`. Sent to lane 6.
- **The deck morph (lane 5's D3).** `Sheet` takes `transitionName` and wraps the paper in
  `<ViewTransition name share="ts-deck-morph" default="none">`. The editor passes
  `ts-deck-<id>`, the name of lane 5's card picture, so the /decks card morphs into the sheet when
  both render in one navigation, and an unpaired name starts nothing. It moves to lane 3's
  `deckStageTransitionName` once that lands.
- **The title row's mark (lane 3's G4).** `.ts-title-home` keeps its 32 px box at every width
  (`flex: 0 0 auto`), so the mark stays on the skeleton's pixels.
- **The notes pane on a view link.** Measured on `next start` with a viewer share link at 1440,
  730 and 390: the notes pane and the sheet keep one box from the first painted frame (no pop).
  `NotesPane.tsx` drew the "Click to add speaker notes" prompt to a reader; a reader's pane now
  draws no prompt (`NotesPane.test.tsx`).

## Requests sent

- Lane 1: repoint `export.download.pdf-direct` and `export.download.one-name-rule` from the
  snackbar to the export card; decide how feel.mjs `e5Reorder` should read a sideways strip; the
  stale `SUBMENU_HOVER_MS` comment at `scripts/gslides-parity-audit.mjs:556`.
- Lane 1: E7's undo probe arms its frame watch on the Meta keydown, so the change it measures
  lands before the probe looks; filter the arming to the Z key.
- Lane 6: the E9 forced layout above.
- Lane 6: told them about the three shared viewer files (Sheet, `useNearWindow`, LiveClone.css).
  The defaults are unchanged.

- Lane 1, after the gate: have the chrome walk open the search card some other way when E4
  folds the Search button; record the JPEG row's snackbar in the page instead of polling it; and
  clamp feel's E5 release point to the viewport on a row strip.

Lane 1 answered the first two with `98fcb626d` and `251f35435` (both merged) and the E5 clamp
with `eb5a3366a` on rebuild-next (every E5 row passes at 390 and 1440 on this lane's build). Lane 1 answered the first three: `46d768260` (merged) moves the PDF and PowerPoint export rows to
`export.card`, and the JPG, PNG, HTML and ZIP rows stay on the snackbar, since only those two
formats use the card. `28052a0a6` reads the strip's own axis in E5. `add17cb0a` arms E7 on the
z keydown.

## Requests answered

- Lane 3 (G4): `.ts-title-home` takes `flex: 0 0 auto` (`a0a02dbb4`). At 730 and 390 px the
  32 px home link had shrunk to 29.2 and 28.5 px, which moved the mark off the skeleton's pixels.
- Lane 3 (presence while hidden): their `activity.mjs`, run on this lane's `next start` build,
  logs one leave POST at the hide and no presence POST until the editor shows again. The
  presence requests it counted as open are POSTs whose answers the client never reads (it reads
  only a 400), so Playwright never reports them finished. The room follows the stream on hide and
  show (REBUILD section 8). No change.
- Lane 5 (D3, the deck morph): the name sits on the paper, not on SlideView's root, which keeps
  `ts-stage` (`8d14a8ce7`). The sheet is no longer hidden before measure, but the stage comes in
  the page's dynamic part, so a cold click may not have it in the navigation's commit.

## Numbers

All on a `next start` build of `62ed14619` on port 4376, tmp store, memory realtime tier. The
only commits after it are lane 1's e2e changes, `98fcb626d` and `251f35435`, which are spec files.

**The gate's editor areas, twice in a row** (`core-gate.mjs --only probe`, then `--only specs
--spec chrome,slides,surface,export,documents,sync`; retries 0 in all four):

| Run | Walk (711 rows)                             | Specs (140 rows)                   |
| --- | ------------------------------------------- | ---------------------------------- |
| 1   | 690 passed, 12 failed, 9 not driven, 4470 s | 133 passed, 5 failed, 2 not driven |
| 2   | 691 passed, 11 failed, 9 not driven, 4476 s | 133 passed, 5 failed, 2 not driven |

- Every walk failure is in lane 2's "both walks" baseline (`docs/rebuild/lane-2.md`):
  `versions.undo-restore`, `tables.menu.format-table-rows`, `tables.cell.align-menu`,
  `inbox.bell-panel-toggle`, the `logos.picker.*` and `shaders.*` rows and
  `chrome.menus.structure-sweep`. The reorder rows (`slides.reorder.*`, `undo-drag`,
  `two-selected-drag`) pass in both.
- Spec failures:
  - `charts.export.pdf` and `slides.import.tiles-in-view-first` are in the same baseline.
  - `surface.domain.build-commit` fails because a local server has no deploy commit.
  - `chrome.font.official-inter`: /home loads two Inter files, which is lane 7's page. Lane 1
    rechecks it after lane 7 merges.
  - `export.picture.progress-and-capture` was a race in the spec. On a cached render, "Preparing
    your JPEG" showed 23 ms after the click and was replaced 16 ms later, between two 50 ms polls.
    Lane 1's `251f35435` records the snackbar in the page, and the row passes on this server, 1 of
    1, with the progress 4 ms after the click.
- An earlier attempt at run 1 (on `b902364ff`) is not counted. The server reached its job
  deadline during `export.print.opens`, so every row after that read a refused connection. Its two
  real failures in this lane's files are fixed:
  - `9dba2321f`: a refusal now stays on the export card.
  - `chrome.radius.*` and `chrome.plates.separation`: the walk clicked the Search button that E4
    folds under 440 px. Lane 1's `98fcb626d` opens the card through Help > Search the menus, and
    the five rows pass in both runs.

**Feel** (`docs/rebuild/feel-98fcb626d.json` and `.md`, at 1440, 730 and 390; the 730 filmstrip
rows are not measured because the strip is hidden at that width):

- E1: FCP of /edit/gt-brand is 128, 176 and 180 ms (264, 156 and 192 at `06d46f04a`), and FCP
  of /new is 320, 64 and 164 ms. The first accepted write misses its 600 ms target at 1440 and
  390 (958 and 1,193 ms), with the load average between 20 and 60 on the shared Mac.
- E2: the pointermove frame probe p75 is 3.7, 7.5 and 19.3 ms, and the ring and chip draw in
  the next frame 12 of 12 at every width.
- E3: the menu opens on pointerdown and switches on hover in the next frame, 100 percent at 1440
  and 730. Event Timing reads 24 ms, the value Kevin accepted.
- E4: no wrap, no sideways scroll and no page overflow at 1440, 730 and 390.
- E5: the other cards make room at 1440 and now at 390 (no at `06d46f04a`). The drop is one
  write at 1440. At 390 the probe releases at 85 percent of the third card, x 431 in a 390 px
  viewport, so the release is off the page and no drop fires. Released at the card's middle, the
  same drag moves the slide. Lane 1's `eb5a3366a` clamps the release to the viewport (382 at
  390), and the drop is one write there too.
- E6 to E8: the caret shows in the second click's next frame, and delete shows Undo. Undo and
  redo read 32, 32 and 48 ms, and no animation loops during a save.
- E9: 13.2 and 12.9 ms at 1440 and 730. At 390 it is 71.6 ms (74.6 before), lane 6's open item.

**Checks**: on the final tree `pnpm exec tsc -b` exits 0 and `pnpm test` passes 733 files and
7,285 tests (8 skipped, 2 todo).

**Agent surfaces**: `/api/agent`, `/llms.txt` and `/mcp` (initialize) answer 200, and
`/openapi.json` is byte-identical to `packages/agent/generated/openapi.json`.

**Tooltip audit** (default and `--advanced`): 0 controls without a tooltip, 0 with a native title
only, 14 rows without a sentence (the non-strict list). Both passes exit 2 for the freeform
page's 404 on the tmp store.

**The Recent card** (`62ed14619`): after /edit/gt-brand on this build, the `ts-recent` cookie
holds the slide count (85), and /decks draws the card with its picture and "85" in the Slides
column. Before, the mirror card read 0 slides.

**After shots**: `docs/rebuild/lane-4/new-{1440,730,390}.png`,
`edit-gt-brand-{1440,730,390}.png` and `view-link-{1440,730,390}.png` (a viewer link minted on
this server).

## Open items

- E9 at 390: lane 6 measured one tap at 6 commits, 2 of them before the first frame, each
  re-rendering 110 to 122 components (most of them the title row and the toolbar). The first is
  the shell's `present`, the second the controller's snapshot carrying `view.present` through
  `useSyncExternalStore`, which cannot take a transition. The fix is to memoize the title row and
  the toolbar on the shell fields they read, and to publish `view.present` after the first frame.
  Both are in this lane's files and are left for a follow-up.
- `fitSheet` rounds at exact halves in floating point, so 595 of 462,501 stage sizes (lane 6's
  sweep) differ by 1 px from the CSS fit (`round()` cannot repeat it). Integer arithmetic in
  `fitSheet` would make the two agree everywhere.
- knip (check step 34) reports 5 unused exports (`HOME_LEAD`, `flushHeldTyping`, `heldTyping`,
  `HERO_TRANSITION`, `menuSentence`), all already there at the base 295c652ce.
- The tooltip audit's freeform pass reads `/edit/tooltip-audit?edit=1`, which the tmp store
  answers 404, so the audit exits 2 with no control missing in the passes it walked.

## At integration

- The CSS fit of a show did not know the show's bar row. Opened as `/deck/<id>?present=1` at
  1440 by 900, the server render drew the sheet at y 44, and the measured fit moved it to y 16,
  because `showStageSize()` (`apps/studio/src/components/show-stage.ts`) takes the bar's 56 px
  row off the box when the letterbox under the sheet is thinner than the row. That shift of
  0.0181 failed `present.link.first-paint-show` on the merged tree. Lane 6's branch passed the
  row because its present sheet stayed hidden until it was measured. On rebuild-next,
  `Sheet.css` now takes the same row off `--pt-fit-ah`, the box height the sheet fits and
  centres in, under the same bounds, and `show-stage.test.ts` pins the number and the bound to
  `SHOW_BAR_ROW`. In the browser the first CSS-fit frame (66 to 101 ms) and the measured fit
  agree to the pixel at 1440 by 900, 1280 by 800, 1920 by 1080, 1366 by 768, 1024 by 768,
  1280 by 1000, and 1440 by 810, 811, 920 and 921 (letterbox bands of 0, 1, 110 and 111 px).
  CLS is 0 at all ten sizes and at 390 by 844.
