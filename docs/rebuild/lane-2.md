# Lane 2: the kit

The notes of lane 2 of `docs/REBUILD.md` (section 6): the motion, the hover, the press, the
overlays, the focus, the notices, the keys and the density of the chrome, with decisions 4 and 5
of section 9. The brand and the slides are unchanged and no route was redesigned. The branch is
`claude/rebuild-lane-2-0c3e80`, cut from `rebuild-next` at 7f249630d and merged with it before
each block; it is not merged back, pushed or deployed (Kevin decides when lane 2 ships).

## Motion (REBUILD.md 2.3, G2)

- `MOTION` in `packages/theme/src/scale.ts` holds the numbers: the house curve
  `cubic-bezier(0.22, 1, 0.36, 1)`, a critically damped 180 ms spring sampled into a CSS `linear()`,
  140 ms in, 90 ms out, 100 ms for a hover tint, 180 ms and 90 ms for a view, the press scales
  0.97 and 0.98, the overlay's 4 px rise from 0.96, and the hover plate's slide. `tokens.css`
  declares each as a `--pt-` property and `scale.test.ts` holds the two together. Reduced motion
  sets every duration and distance to 0 in one block.
- The brand lint's `css/motion-token` fails a transition or an animation that names a duration
  or a curve other than a token. Every sheet of the chrome, the viewer and the studio's pages
  reads the tokens. The saving, exporting and upload loops are gone, and a view transition takes
  no pointer.
- One exception stays: the standalone export's chrome (the HTML a deck builds into) keeps its
  160 ms literals, because that file carries no `tokens.css`.

## Press, hover plate and overlay entry (2.2, G6, G8)

- `packages/chrome/src/feel.ts` is installed once per document (`root-effects.tsx`,
  `site-entry.ts`) with three capture-phase listeners. A `pointerdown` marks the control
  `data-press` in the input's own task and the scale shows on the next frame; the release returns
  over the out duration. The same `pointerdown` finishes every running animation under the
  pointer, so a press never lands on a moving target. A control focused by a pointer carries
  `data-pointer-focus` and draws no ring (R4); Tab clears the mark.
- `packages/chrome/src/hover-plate.ts` gives each group (a toolbar, the menu bar, a menu, or an
  element marked `data-plate-group` such as the `/decks` view and sort keys) one plate. The plate
  is a span drawn under the controls and shaped with `clip-path: inset(... round r)`, so it
  copies each control's corner and moves on the compositor. It slides to a neighbour over
  `min(180, 120 + d * 0.2)` ms, enters from scale 0.94 elsewhere, never moves on touch, and is
  hidden on a device without hover and in forced colours.
- The plate carries the pointer's momentum (Kevin, "Send both fixes", 2026-12-14). This
  re-types the behaviour of Recordly's `src/components/ui/sliding-highlight.tsx` at 670e2cd2,
  lines 41 to 118. Capture-phase `pointerover` and `pointermove` track a mouse's velocity
  (never touch), and a sample older than 100 ms counts as rest. The velocity is projected onto
  the plate's displacement, so only motion toward the target counts. While a slide still runs,
  its own signed velocity replaces the pointer's, so a quick reversal first goes on along the
  old path. The start velocity is clamped (an enter from rest takes the lower cap). The
  critically damped spring is solved once per launch and baked into `linear()` (`scale.ts`
  `springCss`), so the slide stays on the compositor. With no launch it is `--pt-spring`, and
  reduced motion keeps every slide at 0. A running slide continues to any control of the
  group, and a pointer in a gap keeps the plate while it is within 16 px of a control, so a
  fast flick across a skipped key does not drop and re-enter the plate.
- The plate goes to the input that marked a control last (12524a223). A pointer that moves
  after the keyboard focused a control takes the plate, and the next keyboard focus takes it
  back; the ring stays on the focused control. Before this, keyboard focus always won, so after
  a keyboard walk of the toolbar a pointer crossing it drew no plate. The feel row G6 found it
  on the editor toolbar at 1440 and 730 when it ran after G8.
- Overlays grow from their trigger: `place.ts` `entryOf` gives the side and the origin, and
  `tokens.css` runs the 140 ms entry from 0.96 and 4 px back toward the anchor.
- G8: the popovers sit in the top layer (`top-layer.ts`, `Layer.ts`). A walk of every popover
  trigger on the editor, the editor with a text run selected and `/decks` (28 controls) found each
  one opening on a click and on its key, closing on a second press, closing on Escape and
  returning the focus to its trigger. The one row that did not open is `view.zoom.value`, the
  zoom field's text input, which takes typing and is not a trigger; its arrow passes. The
  one-open-at-a-time pair on `/decks` (sort, then a card's menu) could not click the second
  trigger because the open sort list covers that card's menu button at 1440 by 900; the list sits
  over the button, so this is geometry and not a second open popover.

## Notices (G7)

- One `role=status` region draws every notice: `notice.ts` is a framework-free store, and the
  oldest mounted `Snackbar` draws (`registerRegion`). `Toast.tsx` and `Toast.css` are deleted. A
  notice leaves after 4 s (`NOTICE_HOLD_MS`) and pauses while hovered or focused; an error stays
  until dismissed.
- The viewer's first-visit hint ("Arrow keys move. Press ? for every shortcut.") is a notice
  like the others, so it draws at the bottom edge now and no longer under the toolbar. The book
  view's phone rule that started its head 48 px down to clear that hint (41ed65d19) is deleted.
- Undo replaces a confirm wherever the write can be reversed. Share's Remove access acts at once
  and offers Undo through `share.invite`. The confirms that stay are the writes with no way back:
  Delete forever, the profile's Delete account, Remove access on a grant held by a principal with
  no address to invite back, and an organisation template's Delete (`template.delete` removes its
  slides and record, and no action restores them).

## Focus and keys (R4 to R6)

- `Panel.tsx` records its opener (or the menu row that opened it) and returns the focus there on
  close, unless the focus already moved somewhere real. The viewer's index panel keeps its own
  focus handling and was not changed.
- `useEditorKeys.ts`: inside an open menu or listbox only `menu` scope bindings and the menus'
  access keys run (the filmstrip's listbox excepted). A held key repeats only for the repeatable
  set (undo, redo, size, indent, move slide, order) and for canvas and filmstrip moves; menus,
  item runs and commits ignore `event.repeat`. `useShellKeys.ts` leaves a menu, a listbox and a
  dialog their own keys.
- R6: tooltip chords come from the shortcut registry. The font size steppers, the notes pane's
  focus key and the JSON inspector's commit key read `tooltipKey` over the registry rows, the same
  rows the shortcuts dialog lists.

## Density (R10), recorded and not changed

Measured on the editor at 1440: the chrome's CSS weights are 83 rules at 500, 6 at 400 and 1 at
600; body text is 13 px at 400. The header is 112 px (title row 44, menu bar 28, toolbar 40)
against Recordly's 56, and controls are 32 px (Share 32) against Recordly's 36. These stay for the
Google Slides parity the editor keeps (`docs/FOCUS.md`); the lane changed no size.

## Decision 4: shade over hairlines

- The menu bar, the title row, the editor toolbar and the viewer toolbar lose their bottom rule;
  the sidebar loses its right rule, the right panel its left rule and the notes pane its top rule.
  The surfaces separate by value: the stage's well is `--pt-plate` against the paper header and
  filmstrip. This replaces the rule Kevin asked for between the menu bar and the toolbar on
  2026-09-24.
- Below 900 px the right panel floats over the stage, so it keeps a 1 px `--pt-edge` left edge.
- The corners follow Kevin's radius ladder (the comment above `:root` in `tokens.css`, pinned by
  `scale.test.ts`): a small floating plate (`.pt-float`: tooltips, menus, popovers, pickers, the
  snackbar, the name prompt bar) keeps 6 px (`--pt-radius`), and only a window (`.pt-window`:
  dialogs, cards, the hover preview, the /home figure frames) takes 8 px. The slide stays square.
  The decision's first wording, "the ladder's 8 px where they float", misread that ladder; commit
  0136106a6 moved `.pt-float` to 8 px and Kevin had it moved back ("Send both fixes",
  2026-12-14).

## Decision 5: the sentence as the accessible description

- The plate draws the name and the key only. `tipProps` and `attachTip` put the sentence on the
  anchor's `aria-description`; the `.pt-tip-doc` span and the `aria-describedby` wiring are gone.
  `AGENTS.md`'s tooltip rule says so.
- Controls that had no sentence got one: the toolbar's icon keys (search, undo, redo, print, text
  box, image, shape, line, layout, theme, hide menus, the size steppers, bold, italic, underline,
  link, spacing, both indents, format options), the filmstrip cards, the menu bar titles (built
  from the first rows the menu shows), the snackbar's Dismiss and the select triggers.
- A menu row draws no plate: the row already shows its name and its key, which is all the plate
  shows now. Its sentence is its `aria-description`, and `data-tip` stays for the audit.
- `scripts/tooltip-audit.mjs` reads the sentence from `aria-description`, counts a control
  without one apart, and fails on one only under `--strict`. Its freeform walk was broken before
  this lane (the inspector's block rows and the arrange bar it clicked are gone); it now clicks a
  block on the stage and walks the move chip and the handles. It also opens each menu bar menu.
- The probes read `aria-description` where they read `data-tip-doc`, which no control sets now.
  Two of lane 1's e2e specs still read `data-tip-doc` first and fall back to `data-tip`
  (`core/shaders.spec.ts`, `core/svg.spec.ts`); both still pass through the fallback.

| Pass         | Pages walked                                                                                       | Missing | Title only | Broken | No sentence |
| ------------ | -------------------------------------------------------------------------------------------------- | ------- | ---------- | ------ | ----------- |
| default      | a share link to the scratch deck, `/edit/gt-brand`, `/deck/gt-brand`, `/decks`, the freeform stage | 0       | 0          | 0      | 54          |
| `--advanced` | the same                                                                                           | 0       | 0          | 0      | 56          |

Both passes exit 0. The rows without a sentence are menu rows whose model entry has no `doc`
(New presentation, Open, Cut, Copy and the like); their label is the whole statement, and
`--strict` would name them.

## Files of lane 1 this lane touched

Lane 1 owns the routes, the check chain and the e2e specs. Lane 2 changed, and told lane 1's
session:

- `apps/studio/src/page-parts/deck-strip.tsx` (one line, `aria-description`), the decks,
  templates, trash and print pages, `Slideshow`, `PresenterPage`, `deck-page.css`,
  `EditorRoot.tsx`, `root-effects.tsx` and `site-entry.ts` (the notice region and `installFeel`);
- e2e selectors from `.pt-toast` to the snackbar (`viewer.spec.ts`, `present.spec.ts`,
  `core/pages-r1f.ts`, `core/lib.ts` and four more) and the tooltip reads from the plate's
  sentence to `aria-description` (`editor.spec.ts`, `accounts.spec.ts`, `core/share.spec.ts`,
  `core/svg.spec.ts`).
- `scripts/probes/core-walk/areas/images.mjs`, the row `images.present.picture-and-ground`. It
  failed before this lane on every checkout (12-12 in `hungry-antonelli`, where the show read
  `rgb(7, 7, 7)`, and 12-14 in `musing-rhodes`, where it read `rgb(255, 255, 255)`; the last pass on
  record is 2026-09-25). Since 760135207 (2026-11-12) the show paints the theme's paper on
  `.pt-slide[data-paper]` under the slide's own `.slide-bg`, and the probe read the sheet's own
  background first, which is the covered paper. Its `groundOf` now reads the topmost painted
  layer under the blocks and falls back to the sheet. The product is unchanged.
- The walk and the core specs read the kit as it now draws (f3d5308d0, 4882a6fb8). The walk's
  tooltip reads append the hovered anchor's `aria-description` to the plate, and the swatch rows
  do the same. `clearAll` and `httpAction` dismiss an error notice that stands from before the
  row's action, because an error stays (G7). `chrome.separators.once` passes when no seam draws a
  rule (decision 4). `chrome.hover.ground` reads the plate's ground. The Versions mark column
  measures from the panel's padding box, and the roster row waits for the menu's entry to end.
  In the specs, Remove access acts at once with Undo, so the `remove.ok` click is gone. The
  select, facts and phone submenu rows wait for the entry animation before measuring, and the
  theme picker's tooltip read carries the sentence.
- `scripts/probes/feel.mjs` (37192c2e5). G6 read a ground's alpha with `Number`, which is NaN
  for the fourth field of `rgba(7, 7, 7, 0.06)` (" 0.06)"), so every translucent ground read as
  undrawn. It also measured a candidate by its bounding box, while the plate spans its group and
  is cut to one control by `clip-path: inset(...)`. Before the fix, G6 read "absent today" on
  every surface of this branch.

## Verification

The lane's server is `next dev --port 4373` from this worktree, on the tmp store with fake
secrets of 32 characters or more, under `job run`. The feel rows ran on `next start` of the same
tree (below). 4321 answered for another session throughout, so the check steps that serve on
4321 were not run there. The Mac was shared with other sessions,
with a load average near 90 during the shots.

| Check                                                                         | Result                                                                            |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm --filter @turboslide/studio exec next typegen`, then `pnpm exec tsc -b` | exit 0                                                                            |
| `pnpm test`                                                                   | 729 files, 7253 passed, 8 skipped, exit 0                                         |
| typegen and `tsc -b` on the merged tree (eb9e85ebb)                           | exit 0                                                                            |
| `pnpm test` on the merged tree                                                | 729 files, 7258 passed, 8 skipped, 2 todo, exit 0                                 |
| chrome and theme vitest after the momentum fix                                | 148 files, 1474 passed; `feel.test.ts` 14, `scale.test.ts` 16                     |
| chrome vitest and `tsc -b` after the input recency fix (12524a223)            | 138 files, 1289 passed, 2 todo; `feel.test.ts` 15; `tsc -b` exit 0                |
| chrome vitest, `route-styles.test.ts` and `tsc -b` on the merge b3f532fa8     | 138 files, 1289 passed, 2 todo; 3 passed; `tsc -b` exit 0                         |
| `node scripts/check.mjs --only 3,19,29,33`                                    | passed: the generated files tracked, the format, the brand builds, the brand lint |
| brand lint                                                                    | 0 open findings, 21 accepted                                                      |
| `/api/agent`, `/llms.txt`, `/llms-full.txt`, `/openapi.json`                  | 200 each                                                                          |
| `/openapi.json` against `packages/agent/generated/openapi.json`               | byte identical                                                                    |
| `/mcp` initialize                                                             | 200, server `turboslide`                                                          |
| tooltip audit, default and `--advanced`                                       | exit 0 both (the table under decision 5)                                          |
| G8 walk, 28 popover triggers                                                  | 27 pass; the zoom field is a text input, not a trigger                            |

## Shots and strips

Every file is under `docs/rebuild/lane-2/`, taken on 4373 at 1440 by 900 and at 390 with mobile
emulation (`shots.json` and `strips.json` record the method, the load and each file's facts).

- Shots: `home`, `decks`, `deck-gt-brand` (the viewer), `new` and `edit`, each at 1440 and 390.
  `edit-*.png` is the scratch deck opened through a share link.
- `g6-slow-sweep-1440.png`: the pointer crosses five toolbar controls in 1189 ms, and the plate
  slides with it from control to control (159 distinct frames of 182).
- `g6-fast-flick-1440.png`: the same five controls in 70 ms. The plate makes one continuous
  slide that carries the pointer's momentum and settles in about 90 ms (78 distinct frames of
  98).
- `overlay-entry-insert-menu-1440.png`: the Insert menu growing from its trigger, 16 rows from
  0 to 143 ms in a 64 colour palette.

Both strips were taken with the page's animations at 0.2x through CDP while the pointer moved in
real time, on a quiet server.

## The feel rows

`feel-12524a223.json` and `feel-12524a223.md` are the feel harness's run at 1440, 730 and 390. It
ran against `next start` of 12524a223 on 4373, built by `pnpm --filter @turboslide/studio run
build` with the dev server's environment, from 08:49 to 08:58 UTC on 2026-12-15 at load averages
of 39 to 59. Lane 1's `feel-99d8dd4bc` ran on `next start` at 54 to 76. An earlier run of this
branch on `next dev` is not kept, because `next dev` serves unminified bundles (`/home` weighed
5,611,278 bytes there against 55,431) and its rows do not compare.

Of 269 entries, 245 have lane 1's verdict. 7 now pass that failed, 7 now fail that passed, and the
10 desktop G6 entries pass where lane 1 read "absent today".

- G2: ease-in 0 (lane 1: 11). Two literal durations remain (lane 1: 27). One is the slide
  theme's `cut 140ms ease-out` in `gt-ink-paper/sheet.css`, the deck's own motion under the
  parity chain. The other is the `/home` caret's `1.1s steps(1) infinite` blink in `site.css`.
- G6: all 10 desktop entries pass at 1440 and 730: the editor toolbar, the menu bar, the menu
  rows, the viewer toolbar and the `/decks` keys. The editor toolbar passes after the G8 walk
  only since 12524a223. The harness does not measure the three touch entries at 390, because it
  reads the touch half only where a plate exists; `feel.test.ts` holds that rule.
- G7: all 8 measured entries pass. Deleting a slide, deleting an object and moving a deck to the
  trash each offer Undo, and Undo restores the item. The slide entry at 730 is not measured,
  because that width shows no filmstrip.
- G8: 10 entries pass. The toolbar dropdown entry fails at 1440 and 730 with 6 of 7 triggers, as
  in lane 1's run. The seventh is `view.zoom.value`, the zoom field's text input (the G8 walk
  above).
- G1 matches lane 1 at every width: Event Timing p75 of 24, 24 and 56 ms, and 85, 85 and 85.3
  percent of inputs shown in the next frame.
- Fail to pass: the viewer's hint line at all three widths (it is a notice now), E1's first drawn
  frame of `/new` and of `/edit/gt-brand` at 730, and G3's `/decks` to `/decks/trash` warm at 730
  (320 to 49 ms).

The pass to fail entries:

- E3, a click that opens a menu, input to paint at 1440 and 730: 8 to 24 ms. It is the press. A
  probe of 12 File menu clicks on `/new` at 1440, repeated twice per case, removed the kit's
  listeners through CDP. Without the kit's `pointerdown` listener the click reads 8 ms. Without
  the hover plate's listeners, the focus mark's or the release's alone, it still reads 24.
  Reduced motion, the overlay entry turned off and the press scale held at 1 also read 24. A
  trace of six clicks puts the kit's handlers under 1 ms. After the first click, each click's
  frame is committed 5 to 14 ms after the input with or without the press, so the cost comes
  after the commit. With the press, each frame reached the screen 11 to 18 ms after its commit;
  without it, 0.2 to 0.4 ms after. A copy of the handler isolates two parts, each one drawn frame. The press adds a
  transform to a control that has none; an inline `scale` toggle costs the same, and a toggle of
  a background or of an attribute with no rule costs nothing. The release animates back over 90
  ms, as a Web Animation or as a CSS transition. A resting `scale: 1` on the keys together with
  an instant release reads 8 ms. Neither part changed. REBUILD.md 2.3 asks for the 90 ms return,
  and a resting transform makes every control its own stacking context. Kevin kept the press as
  it is on 2026-12-15, so E3 stays at 24 ms against its 16 ms target. The menu itself is in the
  next frame in all 12 samples of both runs.
- E6, keypress input to paint at 1440: 16 to 24 ms. Lane 1's own run read 24 ms at 730.
- G3 and H2, `/home` to `/new` warm at 1440: 49 to 117.9 ms, and `/home` to `/decks` warm: 48.8
  to 65.7 ms. Both are document navigations. The same rows read 302.2 and 272.1 ms in lane 1's
  run at 390 and 190.3 and 266.7 ms in this one.
- P1, blank filmstrip cards at 1440: 0 to 3. The three dark cards (`title`, `thesis`,
  `reputation`) were blank at the 1 s mark, the run's first cold view after the server started.
  This is the same pattern as main's `feel-before-local`. P1 alone, rerun twice at load 55 and
  66, read 0 with the strip in view at 500 ms.

## The core gate

The gate cannot be green on this branch while `rebuild-next` itself fails rows. The comparison
below sorts every failure by whose files it touches.

### Run 1, the whole gate

`node scripts/probes/core-gate.mjs --base http://localhost:4373 --out .turboslide/core-gate-lane2`
ran from 18:33 on 2026-12-14 against the product at 8a262c72f, with that commit's probe and spec
files.

- The walk took 4878 s. It drove 808 steps: 771 ok, 28 failed and 9 not driven. It logged 166
  console errors, 161 of them 409 responses.
- The specs took 3.1 h over 464 tests: 403 passed, 42 failed, 10 skipped and 9 did not run.
- The cost probe started at 22:59 and was stopped by PID before the server's 23:04 deadline. It
  ran alone later (below).

Lane 1's walk on `rebuild-next` (`.claude/worktrees/rebuild-next/.turboslide/core-gate/core-walk.json`,
started 2026-12-15T03:04Z) drove 779 ok, 20 failed and 9 not driven, with 13 console errors,
8 of them 409 responses.

| Walk failures              | Rows                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| both walks (19)            | `tables.menu.format-table-rows`, `tables.cell.align-menu`, `versions.undo-restore`, `view.mode.rows`, `view.mode.viewing-hides-toolbar`, `brand.colors.primary-live`, `brand.layout.tiles-in-kit`, `brand.agent.set-get`, the four `logos.*` rows (the search keeps only the first letter typed), five `shaders.*` rows, `inbox.bell-panel-toggle`, `chrome.menus.structure-sweep` (the picture context menu has 18 rows, not 17) |
| lane 1's walk only (1)     | `images.present.picture-and-ground`, fixed in the probe by 1ac5d8596                                                                                                                                                                                                                                                                                                                                                              |
| lane 2's walk only (9)     | `charts.pie.add-series-refused`, `versions.window-mark-column`, `people.own-chip-follows-avatar`, `brand.colors.role-tooltips`, `shaders.panel.control-sentences`, `assist.outside-write.snackbar`, `chrome.separators.once`, `chrome.hover.ground`, `surface.menus.open-close-escape`                                                                                                                                            |
| not driven, both walks (9) | the same nine rows in both                                                                                                                                                                                                                                                                                                                                                                                                        |

The nine rows in lane 2's walk only read the kit as it was before this lane, except
`surface.menus.open-close-escape`, which counted 409 console errors while the menus opened. The
409s are `POST /api/s/agentActions.runDeckAction` (177 in the server log), the shader frame
capturer's `shader.frame` writes refused as stale. Its retry is bounded (`CONFLICT_RESCHEDULES`
5 per frame key, `packages/viewer/src/shader-frame.ts`), and the walk's deck keeps the shader
blocks the shaders area placed. The memory tier takes a tab's commit late under load (the load
average stood near 70 to 90 all evening), so more writes meet a stale head. Opening and closing
the nine menus alone on a fresh deck makes no 409.

### Reruns on the merged tree

`rebuild-next` was merged at eb9e85ebb (lane 1's 522c61be1 to 81aa449db), and the server was
restarted with the accounts environment of `playwright.config.ts`: the identity database,
captured mail and the fake Google client.

- Run 2, the walk over the eight areas of those nine rows (`--only probe --areas
charts,share,people,brand,shaders,assist,chrome,surface`), 914 s: 138 steps ok, 7 failed,
  3 not driven. Eight of the nine pass, `surface.menus.open-close-escape` among them.
  `assist.outside-write.snackbar` read "The shader’s frame didn’t save" 2 ms after the write: the
  capturer's last miss had arrived after the row's `clearAll` and stayed. 4882a6fb8 makes
  `httpAction` dismiss it.
- Run 3, the shaders and assist areas with 4882a6fb8, 251 s: all eight assist rows pass. The
  four `shaders.*` failures are rows that fail on lane 1's walk as well.
- Run 4, 25 spec rows (`--only specs --rows`), 20.4 min: 11 passed, 14 failed.
- Run 5, the cost probe alone (`--only cost`), 1839 s: 13 rows, 5 passed, 0 failed, 8 not
  driven (the D1, Durable Object, Redis and Worker rows have no backend on the memory tier), none
  over its ceiling, verdict ok.

| Spec failures of run 1 (42)                                                                                                    | Now                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `themes.picker.keyboard`, `chrome.select.keyboard`, `.pointer`, `.phone`, `.look`, `chrome.phone.menus-key`                    | lane 2's: the plate's sentence, Remove access with Undo, and measurements taken mid-entry. Fixed by f3d5308d0 and passing in run 4                                                         |
| `export.picture.progress-and-capture`, `surface.advanced.remembered`, `fonts.preload.italic-on-edit-only`                      | pass in run 4                                                                                                                                                                              |
| `accounts.plate.signin-page`, `accounts.dialog-in-brand`                                                                       | pass in run 4. Run 1's server had no identity database                                                                                                                                     |
| `accounts.signin.one-dialog`, `accounts.sign-in-everywhere`                                                                    | fail: they wait for `home.nav.signIn`; the control is `site.nav.signIn`                                                                                                                    |
| `assist.viewer.disabled`                                                                                                       | fail: nothing on `rebuild-next` mounts `AssistViewerPanel`                                                                                                                                 |
| `templates.gallery.page`                                                                                                       | fail: From template gallery is an `advanced` row, so File > New collapses to New presentation and no tab opens                                                                             |
| `svg.intake.long-comment`                                                                                                      | fail: the intake refuses `public/icon.svg` (a 508 character head comment since 7836ebc82) as "not a picture"                                                                               |
| `decks.recent.drops-trashed`                                                                                                   | fail in the spec and pass by hand: the deck is gone from /decks after a reload. The spec loads /decks before the background `deck.trash` lands                                             |
| `decks.pages.scrollbar`                                                                                                        | fail: the tmp store's trash is empty, so /decks/trash does not scroll; /decks and the gallery draw the 8 px bar                                                                            |
| `decks.notfound.sentence-case`                                                                                                 | fail: `.site-btn` is 40 px plus a 1 px border                                                                                                                                              |
| `share.view-link-excludes-skipped-and-notes`                                                                                   | fail: the View link's HTML holds `"notes"`. This lane adds no such key                                                                                                                     |
| `assist.snackbar.names-change`, `help.docs.page`, `charts.export.pdf`, `slides.import.tiles-in-view-first`, `svg.copy.markup`  | fail. The first fails the same way in lane 1's own spec run. The docs page draws two h1, the PDF legend is cut, and the import tiles and the copy read ahead miss their budgets under load |
| `agent-http` manifest, `chrome.font.one-subset`, `chrome.font.official-inter`, `decks.home.copy-rules`, `help.docs.nav-client` | not rerun: the manifest, the font files, the home copy and the docs routes, none of them in this lane's files                                                                              |
| seven `shaders.*` rows, three `logos.*` rows                                                                                   | not rerun: the render, capture and logo search the walk's rows fail in both walks. This lane's one shader file change is the chevron's transition curve                                    |
| `home.page.after-editor`, `surface.domain.build-commit`                                                                        | not rerun: /home has had no client router since d1d91b7f6, and a local server has no deploy commit                                                                                         |
