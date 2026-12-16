# The rebuild: a 10x product feel on Next.js 16.5

Status: approved by Kevin on 2026-12-11 with the recommended default of every decision in
section 9 ("Approve defaults"). Lane 0 and the lane 1 spike are done (`docs/rebuild/lane-0.md`,
`lane-1.md`); the spike failed the script policy, and on 2026-12-14 Kevin chose the policy without
`'strict-dynamic'` (decision 7, "Drop strict-dynamic"). Lane 1's port is under way. Branch `rebuild-next`
in the worktree `.claude/worktrees/rebuild-next`, cut from `origin/main` at `edeecf123`
(2026-12-10). Nothing is pushed or deployed without Kevin's yes, one lane per ship, through the
guard ([[turboslide-ship-rules]], [[turboslide-deploy-guard]]).

## 1. Kevin's goals

Kevin, 2026-12-11: "make turboslide have a 10x product feel. ask my portfolio redesign session for
what this entails but we need to elevate the product experience from good patterns like recordly
locally and make a new rebuild for me. also move to next 16.5".

Stated back, in his order:

1. Every surface a person touches (the editor, `/decks`, the viewer and the slideshow, `/home`)
   answers like a desktop app. An input shows its result in the next frame, a click on a link
   lands on a drawn page, nothing waits on motion and nothing pops.
2. The motion, feedback and keyboard language comes from Recordly and from the portfolio redesign
   of 2026-12-10, which measured the same language at 10x to 34x faster than the release it
   replaced. Recordly is AGPL-3.0, so only its behaviour and numbers are carried, never its code
   (Kevin, 2026-12-02).
3. It is a rebuild of the app on Next.js 16.5, not a patch. The TanStack Start app is deleted
   once the Next app carries everything (the pinned rule, cutover not compatibility).
4. Nothing people or agents can do today is lost. The deck, the action table on its four
   transports, the store and realtime tiers, auth, PPTX export and the core gate stay.

Decisions taken on his behalf, each one open to a veto in section 9:

- "10x" is measured per operation, input to next paint and click to drawn page, against a
  "before" taken on today's build (section 3). The report gives the ratio for every row, including
  the rows that miss. The portfolio build reached 10x to 34x on desktop and never 100x
  (`~/k7-rescue/redesign-1210/build-a/final/REPORT.md`, "Operations").
- The editor keeps the shape sellers know (title row, menu bar, toolbar, filmstrip, stage, notes).
  The rebuild changes how it answers, moves and reads, not where things are. The core gate's 390
  rows keep their ids, so the gate proves nothing was lost.
- Kevin's standing rulings stand: the radius ladder, Katagami Text chrome and Inter slides, custom
  dropdowns, sentence case headings and Title Case buttons, two-click text editing, no taglines,
  eyebrows or helper text, nothing moves on its own, selection blue for editor affordances only,
  no Google mentions ([[turboslide-design-round]]). Two of them collide with the portfolio kit
  and are put to Kevin in section 9 instead of being decided here.

## 2. The bar

### 2.1 Sources

| Source                                                                   | What it gave                                                                                 | Files                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portfolio redesign (session "Portfolio redesign", 2026-12-10)            | The no-wait rule, the motion tokens, the component kit, the per-surface gates and the method | `~/k7-rescue/redesign-1210/BRIEF.md` sections 3 to 6, `build-a/PLAN.md`, `build-a/final/REPORT.md`                                                                                                                          |
| Recordly study (same session)                                            | Every motion literal in Recordly, measured at runtime                                        | `~/k7-rescue/redesign-1210/study/recordly.md`                                                                                                                                                                               |
| Recordly, read directly (Kevin's fork, `~/repos/Recordly` at `670e2cd2`) | Shell, navigation, keys, empty states, feedback, perceived speed                             | `src/components/ui/sliding-highlight.tsx`, `src/components/ui/loading-transition.tsx`, `src/index.css:495-519`, `src/components/launch/hooks/useHudStateTransition.ts`, `src/components/video-editor/layout/` (section 2.5) |
| Kevin's rules                                                            | Static, cached or shell; never block navigation; cut helper text; motion budget              | the `less-is-more-web` and `product-vocabulary` skills, `kb get design-taste` ("Fast-feeling UI", "Motion on every interaction"), memory [[web-latency-rules]]                                                              |
| Today's Turboslide                                                       | The motion tokens, the budgets and the production shots                                      | `packages/chrome/src/tokens.css:160-176`, `docs/performance.md` 3.1 and 3.2, section 3 below                                                                                                                                |

### 2.2 The no-wait rule

Every input has two parts (portfolio `BRIEF.md` section 3, Recordly study section 1).

- **State.** What the person asked for (the selection, the open menu, the slide order, the text,
  the route) is committed to the DOM in the input's own task and is on screen in the next frame.
  Nothing awaits an animation, a timer, a decode or a fetch before committing. A write is
  optimistic: the stage shows it at once and a refusal puts the old state back with a toast.
- **Settle.** An optional tail on `transform`, `opacity` or `clip-path` only, at most 140 ms in
  and 90 ms out, starting from the value on screen. It never gates input. A `pointerdown` in the
  capture phase finishes any running animation under the pointer, and `::view-transition` takes
  `pointer-events: none`, so a click never lands on a moving target.

### 2.3 Motion tokens

Today `packages/chrome/src/tokens.css:160-176` uses the CSS keywords `ease-out` and `ease-in`,
six durations from 120 to 220 ms and a 1.2 s looping pulse for saving and exporting. The rebuild
replaces the block with these values, re-typed from the portfolio brief (section 3, "Tokens") and
the Recordly study (section 2), not copied from either codebase.

| Token                          | Value                                                                             | Use                                                                                                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--pt-ease`                    | `cubic-bezier(0.22, 1, 0.36, 1)`                                                  | Every enter, leave, fade and view transition. Recordly's HUD morph curve (`useHudStateTransition.ts`). `ease-in` leaves the product (design taste: "never ease-in"). |
| `--pt-spring`                  | a critically damped `linear()` spring sampled at 17 stops, 180 ms                 | Anything that moves position or size: the hover plate, the filmstrip making room, the panel edges. No overshoot (Recordly study section 2, "Springs").               |
| `--pt-dur-in` / `--pt-dur-out` | 140 ms / 90 ms                                                                    | Menus, popovers, tooltips, toasts, dialogs. Every exit takes `pointer-events: none` at t = 0.                                                                        |
| `--pt-dur-tint`                | 100 ms                                                                            | Colour and fill on hover, fine pointers only.                                                                                                                        |
| `--pt-dur-view`                | 180 ms in, 90 ms out, no delay                                                    | Route view transitions.                                                                                                                                              |
| `--pt-press`                   | `scale(.97)`, `.98` for small keys                                                | Set on `pointerdown` with no transition; released over `--pt-dur-out`.                                                                                               |
| Overlay entry                  | from `scale(.96)` and 4 px off the anchor side, `transform-origin` at the trigger | Menus, dropdowns and popovers grow from what opened them (Recordly study section 4).                                                                                 |
| Reduced motion                 | every duration and distance 0                                                     | One block, as today.                                                                                                                                                 |

The 1.2 s saving and exporting pulses go. A pulse that never stops is the "fake telemetry" smell
(`ui-smells` 3) and moves on its own. The status becomes a word and a number with no animation.

The brand lint gains `css/motion-token`: a `transition` or `animation` that names a duration or a
curve other than a token fails `pnpm check`, as `css/z-index` and `css/no-shadow` do today.

### 2.4 The bar, item by item

Each item has a check that a script runs. The checks run in one new harness, `scripts/probes/feel.mjs`
(lane 0), in Playwright Chromium at 1440 by 900, 730 by 900 and 390 by 844 (mobile emulation at 4x
CPU slowdown for 390). It measures input to next paint from Event Timing and a frame probe after
each input, click to the new route's first drawn frame, CLS over load plus 3 s plus one scroll
(the `less-is-more-web` 8.4 probe), decoded JS, CSS and font bytes per route, and it records
0.2x frame strips through CDP `Animation.setPlaybackRate` for review. It writes
`docs/rebuild/feel-<sha>.json` and a table, with `uptime` beside every run because the Mac is
shared ([[turboslide-dev-traps]]).

**Every surface (G)**

| Id  | Item                                                                                                                                                                                                                                                                       | Check                                                                                                       | Source                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| G1  | Every input in the E, D, P and H tables commits its state in its own task.                                                                                                                                                                                                 | The frame after the input shows the new state; Event Timing p75 at or under 16 ms at 1440 and 50 ms at 390. | `BRIEF.md` 3                                                   |
| G2  | Motion reads only the tokens of 2.3; nothing uses `ease-in`; exits are pointer-transparent from t = 0.                                                                                                                                                                     | `css/motion-token` lint; frame strips show no dead control and no blank surface.                            | `BRIEF.md` 3, Recordly study 2                                 |
| G3  | Navigation lands drawn. Each product route has a static shell (section 4.2) that a link prefetches on viewport or hover, so the click shows the destination's frame in the next frame and the data streams in under it. The old page is never held behind a loading state. | Click to first drawn frame at or under 50 ms warm on every link in the four surfaces.                       | [[web-latency-rules]], Next `link.md` "prefetch"               |
| G4  | The chrome does not redraw between routes. The mark and the title row keep a `view-transition-name` with `animation: none`.                                                                                                                                                | Frame strip of `/decks` to `/edit` shows the mark still.                                                    | `BRIEF.md` 3 "View transitions"                                |
| G5  | Placeholders are the layout. Each shell's placeholders have the content's boxes, the content fades in under them over 140 ms, and nothing moves.                                                                                                                           | CLS 0 at all three widths on every route.                                                                   | Recordly `loading-transition.tsx`, `EditorLoadingSkeleton.tsx` |
| G6  | One hover plate per control group (the toolbar, the menu bar, menu rows, the `/decks` view and sort keys, the viewer toolbar, the slideshow controls). It slides between neighbours over `min(180, 120 + d * 0.2)` ms, copies the target's corner, never shows on touch.   | Frame strip across five toolbar buttons; touch emulation shows none.                                        | Recordly `sliding-highlight.tsx`, `BRIEF.md` 4 "Shared plate"  |
| G7  | Undo over confirm. One `role=status` toast region holds one line and at most one action, leaves after 4 s, and keeps errors. Delete forever is the only confirm.                                                                                                           | Delete a slide, an object, a deck: each offers Undo and Undo restores it in place.                          | `product-vocabulary` "Undo over confirm", `BRIEF.md` 4 "Toast" |
| G8  | Every menu, dropdown and popover sits in the top layer with combobox keys (arrows, Home, End, typeahead, Enter, Space, Escape). Pressing an open trigger closes it, one popover is open at a time, and Escape returns focus to the trigger in the same frame.              | A keyboard walk of every menu and dropdown with no mouse.                                                   | `BRIEF.md` 4 "Menu and Select"                                 |
| G9  | No helper text. The viewer's "Arrow keys move. Press ? for every shortcut." and the empty `/decks` "No presentations yet" with a second New Presentation under a Blank presentation tile go (section 3).                                                                   | `scan.sh` of `ui-smells` and `copy.test.ts` pass; a before and after list of cuts per surface.              | `less-is-more-web` 5                                           |
| G10 | Each route ships only the code it runs. Static pages ship no editor code.                                                                                                                                                                                                  | Decoded JS per route under the section 3 targets.                                                           | `docs/performance.md` 5                                        |

**The editor (E)**, `/edit/<id>` and `/new`

| Id  | Item                                                                                                                                                                                                                                                                                 | Check                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | The title row, menu bar, toolbar, filmstrip frame and stage frame are the route's static shell. The first slide paints from its cached picture in the stage before the editor hydrates.                                                                                              | First drawn frame at or under 200 ms cold locally; first write accepted at or under 600 ms cold on production at 1440 (1,267 ms on 2026-09-14). |
| E2  | A `pointerdown` on an object shows the ring, the eight squares and the chip in that frame. A drag follows the pointer one to one with the snap guides in the same frame. Release commits one write and plays no settle.                                                              | Input to paint per `pointermove` p75 at or under 16 ms at 1440.                                                                                 |
| E3  | The menu bar opens on `pointerdown`. Moving across the bar switches menus with no delay. A submenu opens on hover along a safe triangle. Menus grow from their trigger over 140 ms with one plate sliding between rows.                                                              | Frame strip; keyboard walk of every menu.                                                                                                       |
| E4  | The toolbar folds its trailing groups into a More key by container query at 730, never wrapping or scrolling sideways. At 390 the editor is the stage, a bottom toolbar and the filmstrip as a horizontal strip (today the strip sits under the stage and half the screen is blank). | Shots at 730 and 390; no horizontal overflow.                                                                                                   |
| E5  | Thumbnails draw from their pictures in the first paint. A dragged card follows the pointer and the others make room on `--pt-spring`; the drop is one write.                                                                                                                         | No blank card in any frame of a cold load; reorder strip.                                                                                       |
| E6  | Two-click editing stays. The caret appears in the second click's frame, and a typed letter is on screen in the next frame.                                                                                                                                                           | Keypress input to paint p75 at or under 16 ms.                                                                                                  |
| E7  | Undo and redo show the result in the next frame. Deleting a slide or an object offers Undo in the toast.                                                                                                                                                                             | G7 check on the editor.                                                                                                                         |
| E8  | The save state is a word in the title row (Saved, Saving, Offline) with no pulse. A conflict keeps its card with the holder and Force.                                                                                                                                               | Frame strip during a write shows no looping motion.                                                                                             |
| E9  | Slideshow from the editor enters full screen in the click's task with the current slide drawn in the next frame.                                                                                                                                                                     | Click to first slideshow frame at or under 50 ms.                                                                                               |

**`/decks` (D)**, with `/decks/templates` and `/decks/trash`

| Id  | Item                                                                                                                                                                              | Check                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| D1  | The app bar, the search field, the start band and the list frame are static. The person's list streams in under placeholders the size of a row of cards.                          | Static shell from the CDN; CLS 0.                                            |
| D2  | One way to start when the list is empty: the start band. No second New Presentation, and no view switch or sort until there is something to sort.                                 | Empty-state shot at three widths.                                            |
| D3  | Hovering a card prefetches the editor's shell. The click lands in the editor's frame next frame, and the card's picture becomes the stage through one named view transition.      | Click to drawn editor at or under 50 ms warm (598 ms on 2026-09-14).         |
| D4  | Arrow keys walk the cards with the plate as focus, Enter opens, Delete moves to trash with Undo, `/` focuses search, and search filters the loaded list in the keystroke's frame. | Keyboard walk; search input to paint at or under 16 ms.                      |
| D5  | Going back from the editor to `/decks` is a client navigation to a held page.                                                                                                     | Edit to decks at or under 50 ms (1,114 ms as a document load on 2026-09-14). |

**The viewer and the slideshow (P)**, `/deck/<id>`, `/present/<id>`, the presenter view

| Id  | Item                                                                                                                                                                                            | Check                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| P1  | The strip and the stage paint from the slide pictures with the HTML. No black card in the strip at any moment (section 3 shows three after 2.5 s).                                              | Cold load frame strip.                                 |
| P2  | Present enters full screen in the click's task. A slide change is on screen in the next frame. The next and previous slides are decoded ahead. Nothing advances on its own (Kevin, 2026-11-16). | Slide change at or under 16 ms (14 ms today: hold it). |
| P3  | The viewer toolbar is one control group with the plate, and the help key replaces the hint line.                                                                                                | G6 and G9 checks.                                      |

**`/home` and the site (H)**

| Id  | Item                                                                                                                                                            | Check                                                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| H1  | `/home` is static and cached at the CDN, its first paint needs no script, and its heading is the LCP. The header Kevin picked (`c7a2a18cb`) and the field stay. | LCP element and time; JS before first paint 0 bytes.    |
| H2  | The links into the product prefetch `/new` and `/decks`, so New Presentation lands on the drawn editor next frame.                                              | Home to new at or under 50 ms warm.                     |
| H3  | The field's Bayer reveal keeps its motion as the page's signature, but the text and the links are readable and pressable in the first frame.                    | Frame 1 of the strip shows the heading and the buttons. |

### 2.5 What Recordly adds beyond the portfolio kit

The portfolio session carried Recordly's plate, its selection pill, overlay origins, toasts and
container-query header. A direct read of the fork at `670e2cd2` for a slides editor adds these,
each re-typed as behaviour (paths relative to `~/repos/Recordly`):

| Id  | Pattern                                                                                                                                                                                                                                          | Recordly                                                                                                       | Here                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | The destination paints before any script. The main process decides home or editor, an inline script stamps the theme, and the HTML carries a CSS skeleton with the real layout's sizes (56 px header, 64 px rail, 320 px inspector, 16:9 stage). | `index.html:8-38`, `index.html:52-175`, `electron/editorStartupView.ts:1-18`                                   | Next's static App Shell per route (E1, D1) with the existing theme stamp before paint.                                                                                                                                                                                                                             |
| R2  | Home is laid over a warm editor. Leaving the editor saves and re-takes its thumbnail; Resume or Escape returns with no reload and no transition.                                                                                                 | `dashboard/Dashboard.tsx:36-90`, `project/useProjectOpenActions.ts:363-406`                                    | With Cache Components, Next keeps up to three routes alive and hidden through React `<Activity>` (`preserving-ui-state.md`), so `/edit` to `/decks` and back returns to the same editor, scroll and selection, with no reload (D5). The room connection closes on hide and reopens on show through effect cleanup. |
| R3  | Escape closes the innermost thing first: a nested popover, then its parent; a detail, then the mode; editing, then the selection.                                                                                                                | `components/ui/popover.tsx:86-100`, `layout/InlineCropEditor.tsx:126-138`                                      | The editor's Escape ladder (A1: text, then object, then selection) extended to menus, dialogs and panels (G8).                                                                                                                                                                                                     |
| R4  | Focus rings appear for keyboard users only, and every panel hands focus back to the control that opened it.                                                                                                                                      | `src/lib/pointerFocus.ts:3-47`, `layout/EditorPreviewPanel.tsx:168-171`                                        | G8.                                                                                                                                                                                                                                                                                                                |
| R5  | Keys are scoped. Global keys are ignored inside fields, dialogs, menus and listboxes; a held key is released on window blur; repeats are ignored where a repeat would double an action.                                                          | `hooks/useEditorGlobalInteractions.ts:28-91`, `timeline/hooks/useTimelineKeyboardShortcuts.ts:83-96`           | The editor's key table.                                                                                                                                                                                                                                                                                            |
| R6  | One shortcut registry feeds the tooltips, the empty rows' hints and the settings list, so a key shown anywhere is the key that works.                                                                                                            | `src/lib/shortcuts.ts:1-200`                                                                                   | The menu model already carries keys (`packages/chrome/src/menus/model.ts`); the toolbar tooltips and the shortcuts dialog read the same rows.                                                                                                                                                                      |
| R7  | The header steps down by container query at 860, 760, 680 and 520 px: labels drop to 36 px squares, then 28 px controls, then the readouts move above. Nothing wraps.                                                                            | `src/index.css:191-321`                                                                                        | E4.                                                                                                                                                                                                                                                                                                                |
| R8  | Confirmation scales with what can be lost. Timeline deletes rely on Undo; library removals act at once with an inline Undo; file deletion gets one review step.                                                                                  | `library/RecordingLibraryPanel.tsx:252-266`, `dashboard/DashboardLibraryActions.tsx:34-117`                    | G7: Undo everywhere, the one confirm on Delete forever.                                                                                                                                                                                                                                                            |
| R9  | A long job lives in one docked card that names the file, never shows 100 % before the file exists, keeps the result when the save dialog is cancelled, and leaves after 10 s unless hovered or focused.                                          | `layout/ExportActivityCard.tsx:35-91`, `export/exportStatusModel.ts:38-47`, `export/runMp4Export.ts:358-389`   | PPTX export: one card bottom right with the deck's file name and a page count, no looping pulse (E8).                                                                                                                                                                                                              |
| R10 | Density. 56 px header, 36 px buttons with 16 px icons, 13 px chrome text, weights 400 to 600, six neutrals and one accent.                                                                                                                       | `layout/AppFrameHeader.tsx:37`, `layout/EditorHeader.tsx:129-217`, `node_modules/@heroui/styles` default theme | The chrome's sizes in lane 2 are checked against these, and the chrome keeps one accent per surface.                                                                                                                                                                                                               |

Where Recordly falls short and a Google Slides user would notice, the editor does better: the save
state is visible (Recordly computes it and never shows it, `layout/EditorHeader.tsx:64-93`), the
shortcuts dialog is reachable with `?` and `Cmd /` (Recordly's two cheat sheets are never
mounted), and the `/decks` grid walks with the arrow keys (Recordly's home has none).

## 3. Today, before

Production, read only, 2026-12-11 at load 119 to 139: Playwright Chromium, time to the `load`
event, then a shot after 2.5 s. These are not ready times, only a first look. The shots are in
this session's scratchpad, and lane 0 retakes them into `docs/rebuild/before/`.

| Route            | 1440     | 730    | 390    | Seen                                                                                                                                                                                                                                 |
| ---------------- | -------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/home`          | 702 ms   | 774 ms | 705 ms | The heading in the selection ring. Nothing to cut.                                                                                                                                                                                   |
| `/decks`         | 216 ms   | 272 ms | 268 ms | No `h1`. An empty list shows "No presentations yet" and a second New Presentation under the start band's Blank presentation tile, plus a view switch and a sort with nothing to sort.                                                |
| `/deck/gt-brand` | 3,078 ms | 804 ms | 825 ms | Strip cards 2 to 4 still black after 2.5 s. A hint line ("Arrow keys move. Press ? for every shortcut."). Two accents on one bar (the vermilion Present beside the blue product controls). 1,755 DOM nodes at 1440 and 5,434 at 390. |
| `/new`           | 500 ms   | 396 ms | 329 ms | 112 px of chrome in three rows, all hairlines and square corners. At 390 the filmstrip sits under the stage and about half the screen is blank, and Print takes a key in the phone toolbar.                                          |

From `docs/performance.md` 3.1 and 3.2 (2026-09-14, the last full budget run): 3.0 to 3.2 MB of
decoded JavaScript on every product route, ready at 750 to 1,270 ms, `decks->edit` 598 ms,
`edit->decks` 1,114 ms as a document load, slide change 14 ms. Lane 0 measures all of section 2.4
on today's build before anything changes, so every after has a before from the same harness.

Targets per route, decoded JavaScript: `/home` 150 KB, `/decks` 400 KB, `/deck` and `/present`
900 KB, `/edit` 1.6 MB. Lane 0 can raise a target only with the measured reason written beside it.

## 4. The move to Next.js 16.5

### 4.1 The version

`next` 16.5.1, the `latest` tag on npm on 2026-12-11 (16.5.0 shipped before it; 16.6 is canary).
Its peers accept the catalog's `react` and `react-dom` 19.3.0, and it needs Node 20.9 or later
(the repo runs 24.22.1). TypeScript stays 6.0.3. It is installed in this worktree's ignored
`.turboslide/next-scratch/` and its bundled docs were read there:
`app/getting-started/upgrading.md`, `app/guides/migrating/from-vite.md`,
`app/guides/upgrading/version-16.md`, `app/guides/view-transitions.md`,
`app/guides/server-actions.md`, `app/api-reference/file-conventions/proxy.md`, and the config pages
`cacheComponents`, `partialPrefetching`, `serverActions`, `output`, `serverExternalPackages`,
`transpilePackages` and `agentRules`.

Facts from those docs that shape the plan:

- Cache Components with Partial Prefetching (`cacheComponents: true`, `partialPrefetching: true`)
  prerender each route's static App Shell, serve it at once and stream the dynamic parts. A `Link`
  prefetches the shell by default, and `prefetch="navigation"` also renders the deferred content
  for a likely click (`link.md` "prefetch", glossary "App Shell"). This is Kevin's
  static-cached-shell rule built into the router, and it is the main reason the move pays for the
  feel.
- React 19.3's `<ViewTransition>` and `addTransitionType` work in the App Router with no
  configuration (`view-transitions.md`), which covers G4, D3 and the directional slide moves.
- Server Actions are dispatched one at a time per client (`server-actions.md:26`). The editor's
  writes and parallel reads therefore go to route handlers called with `fetch`, and the plan uses
  no Server Actions (4.3 item 1).
- `proxy.ts` replaces middleware and runs on Node by default (`proxy.md` "Runtime"). Cookie writes
  happen only in a route handler, a Server Function or the proxy (`cookies.md`).
- Route handlers get no `Origin` check from Next (only Server Actions do, `serverActions.md`
  "allowedOrigins"), so today's CSRF filter moves into the handler wrapper (4.3 item 2).
- `outputFileTracingIncludes` carries files the trace misses into a route's function, which
  replaces the Nitro server assets; `serverExternalPackages` keeps `sharp`,
  `@sparticuz/chromium` and `playwright-core` out of the bundle.
- From 16.5 `next dev` writes a managed block into the app's `AGENTS.md` on every start
  (`agentRules.md`). The plan lets it write `apps/studio/AGENTS.md` (a new file beside the app; the
  root `AGENTS.md` is untouched) and commits it.

### 4.2 The map

Read from `origin/main` at `edeecf123` by two surveys of the worktree on 2026-12-11. Today's
`apps/studio/src/routes` holds 62 route modules (20 pages, 41 server routes, the root), 23 dash
files, and 5 route stylesheets; 58 server functions sit in 16 files (23 GET, 35 POST); 100 files
import `@tanstack/*`. No file under `packages/` imports TanStack, Vite or Nitro, so the port stays
inside `apps/studio`, its configs and the scripts that read its output. Every address below keeps
its path, its methods, its status codes and its headers; a `$` segment becomes `[param]` and a
splat becomes `[...path]`.

**Pages.** The `Shell` column is what the route prerenders as its App Shell (lane 1 keeps
today's skeletons as the shell; lane 3 makes them the bar of G5).

| Today                                                                                                                                                               | Next                                                                                                                                                                                                                                    | Shell, then streamed                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `__root.tsx` (`head()`, boot scripts, `NotFoundPage`, devtools)                                                                                                     | `app/layout.tsx` with `generateMetadata`, the same boot scripts, `app/not-found.tsx`; devtools dropped                                                                                                                                  | The document, the fonts and the theme stamp                         |
| `index.tsx` (`/`, a 307 to `/new` with `noindex`)                                                                                                                   | `redirects()` plus a `headers()` row, as Nitro does on Vercel today                                                                                                                                                                     | none                                                                |
| `new.tsx`, `edit.$deckId.tsx`, `present.$deckId.tsx` (`ssr: 'data-only'`, 0 ms skeletons, `shouldReload: false`)                                                    | `app/new/page.tsx`, `app/edit/[deckId]/page.tsx`, `app/present/[deckId]/page.tsx`: a server page that reads the deck (`readDraftDeck`, `readEditorDeck`) inside `<Suspense>` and hands it to the client `EditorRoot` or `PresenterPage` | `NewSkeleton`, `EditorSkeleton`, `PresenterSkeleton`; then the deck |
| `deck.$deckId.tsx`, `embed.$deckId.tsx` (a page plus a GET handler on the same path for the published player's 410, and route `headers` for `x-robots-tag` on `?p`) | `app/deck/[deckId]/page.tsx`, `app/embed/[deckId]/page.tsx`; the deck read is `'use cache'` with `cacheTag('deck:<id>:<rev>')` for a public deck; the 410 gate and the header move to the proxy                                         | The viewer frame and strip boxes; then the first slide and the deck |
| `print.$deckId.tsx`                                                                                                                                                 | `app/print/[deckId]/page.tsx`, dynamic                                                                                                                                                                                                  | none (printing waits on the whole deck, as today)                   |
| `decks.index.tsx` (2,137 lines; an unawaited `listHomeDecks` promise read by `useAwaited`), `decks.templates.tsx`, `decks.trash.tsx`                                | `app/decks/page.tsx`, `app/decks/templates/page.tsx`, `app/decks/trash/page.tsx`: a server page passes the listing promise to the client list, which reads it with `use()`                                                              | The app bar, the search field, the start band; then the list        |
| `home.tsx`, `about.tsx`, `features.tsx`, `faq.tsx` (prerendered; `/home` ships one script, `home-entry.ts?worker&url`, and no React or router)                      | Pages Router pages under `pages/` with `unstable_runtimeJS: false`, prerendered, so they keep shipping no framework runtime (4.3 item 18)                                                                                               | The whole page                                                      |
| `docs.tsx`, `docs.$.tsx` (every page prerendered)                                                                                                                   | `app/docs/layout.tsx`, `app/docs/[...slug]/page.tsx` with `generateStaticParams`, on fumadocs' Next integration                                                                                                                         | The whole page                                                      |
| `docs.{$}[.]md.ts`, `docs.search[.]json.ts`, `docs.llms-full[.]txt.ts`, `sitemap[.]xml.ts`                                                                          | `GET` route handlers that read no request data, so Cache Components prerenders them; the `.md` twins answer through a rewrite of `/docs/:path*.md` to `app/docs-md/[...slug]/route.ts`                                                  | Static                                                              |
| `try.tsx` (`ssr: false`, `useBlocker`)                                                                                                                              | `app/try/page.tsx` mounting the client `TryPage` with no server render; the blocker becomes the Navigation API's `navigate` event plus `beforeunload` (4.3 item 21)                                                                     | none                                                                |
| `signin.tsx`, `device.tsx`, `dev.auth.tsx`                                                                                                                          | Server pages that read their facts with `cookies()` and `headers()`                                                                                                                                                                     | none                                                                |

**Server routes.** All 41 become `route.ts` files at the same addresses, each wrapped by one
`route()` helper that runs today's middleware chain for it (4.3 item 19). `runtime = 'nodejs'` on
all; `dynamic = 'force-dynamic'` and the `maxDuration` of 4.3 item 15 where they stream or work
long.

| Group                | Routes                                                                                                                                                                                                                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent                | `/api/actions/[action]` (GET, POST, PUT, DELETE), `/api/agent`, `/mcp` (GET is an SSE stream), `/llms.txt`, `/llms-full.txt`, `/openapi.json` (static), `/api/assist`                                                                                                                   |
| Files                | `/fonts/[...path]`, `/decks/[deckId]/assets/[...path]` (streams), `/api/logo/[...path]` (GET, HEAD, POST), `/api/avatar/[...path]`, `/api/render/[slideId]`, `/api/export/[deckId]`, `/api/download/[token]` (streams), `/api/decks/[deckId]/bundle`, `/api/decks/bundle`, `/s/[token]` |
| Realtime             | `/api/decks/[deckId]/stream` (SSE, 240 to 290 s), `ops`, `presence`, `checkpoint`, `seed`, `ticket`, `/api/health`; the realtime Worker calls `seed`, `checkpoint` and `health` by these exact paths                                                                                    |
| Accounts and sharing | `/api/auth/[...path]` (better-auth), `/api/access/[...path]`, `/api/share/[...path]`, `/api/comments/[...path]`, `/api/notify/[...path]`                                                                                                                                                |
| Cron                 | `/api/cron/backup`, `/api/cron/restore-drill`, and `/api/logo/refresh` inside the logo route; `vercel.json` keeps the three schedules                                                                                                                                                   |
| `/api/x/*`           | `csp/report`, `errors`, `export/[...path]`, `render/[...path]`, `sign-in`, `upload/[...path]` (GET, POST, streamed PUT)                                                                                                                                                                 |

**Server functions.** The editor already reaches the server through one seam,
`editor/backend.ts` `EditorBackend`, whose server implementation is `editor/backend-server.ts`
(181 lines); `try/tab-backend.ts` is the in-tab one. Lane 1 rewrites that one file from server
function calls to `fetch('/api/s/<name>')`.

| File                                                                                                                                                                                                                                | Functions        | Next                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/decks.ts`                                                                                                                                                                                                                   | 16               | `listHomeDecks`, `listTrashedDecks`, `deckRevision` and the loaders' `getDeck` become server reads in their pages. The browser's calls (`listDecks`, `createDeck`, rename, copy, trash, restore, remove, `readDeckCard`, `sourceDeckSlides`, `getDeck`, `getDeckSlides`) become `/api/s/decks/*` handlers; `getDeck` and `getDeckSlides` keep their CDN header for a public deck (`decks.ts:891-932`). `getHostingFacts` and `deckDetailsFn` have no caller and are deleted. |
| `server/download.ts`                                                                                                                                                                                                                | 10               | `/api/s/export/*`, 800 s on the long ones; `pollExport` stays a one second poll.                                                                                                                                                                                                                                                                                                                                                                                             |
| `server/write.ts`                                                                                                                                                                                                                   | 7                | `readEditorDeck` and `readDraftDeck` are server reads in their pages and a handler for the editor's access refresh; `writeDeck` (with its refusal status codes), `heldOpIds`, `saveVersion`, `listVersions` and `leaseSlide` are `/api/s/write/*`.                                                                                                                                                                                                                           |
| `server/templates.ts`                                                                                                                                                                                                               | 6                | The gallery list is a server read; the four writes are handlers; `readDefaultKitFn` has no caller and is deleted.                                                                                                                                                                                                                                                                                                                                                            |
| `server/sessions.ts`                                                                                                                                                                                                                | 4                | `/api/s/sessions/*`; the back to back poll of `useStudioSession` keeps working because handlers run in parallel.                                                                                                                                                                                                                                                                                                                                                             |
| `server/bundle.ts`, `render.ts`, `lint.ts`, `warm.ts`, `agent-actions.ts`, `health.ts`                                                                                                                                              | 3, 2, 1, 1, 1, 1 | Handlers; `thumbGrantFn` has no caller and is deleted; `getServerHealth` becomes the `/decks` page's server read and keeps the server only marker.                                                                                                                                                                                                                                                                                                                           |
| Outside `server/`: `decks.index.tsx` `readHomeCookies`, `decks.trash.tsx` `readTrashCookies`, `device.tsx` `readDeviceFacts`, `dev.auth.tsx` `galleryOpen`, `components/home/sign-in.tsx` `readSignInFacts` and `answerSignInMerge` | 6                | The five reads become server reads with `cookies()` and `headers()`; `answerSignInMerge` sets a cookie and becomes a handler. The trash cookies stay scoped to `Path=/decks`, which a handler under `/api/s/` never receives, as `/_serverFn/` never did.                                                                                                                                                                                                                    |

**The rest of the app.**

| Today                                                                                                                                                                                  | Next                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start.ts` `createStart` with five request middlewares and `bindServerSeams()`                                                                                                         | `proxy.ts` for documents, the `route()` helper for handlers (4.3 item 19), and `instrumentation.ts` `register()` for `bindServerSeams()`                                                                |
| `router.tsx`: `defaultPreload: 'intent'` with 30 s stale time, `scrollRestoration`, typed view transitions, `defaultErrorComponent: PageRefused`, the dither worker factory, the nonce | `Link` prefetch (lane 3 sets it per link), Next's own scroll restoration, `transitionTypes` on `Link` and `router.push` (4.3 item 17), `app/error.tsx`, a client effect in the root layout, 4.3 item 13 |
| `-link-slot.tsx` `RouterLinkSlot` (the chrome's `linkComponent`)                                                                                                                       | `next/link` behind the same `LinkSlotProps`                                                                                                                                                             |
| `useNavigate`, `useRouter().invalidate`, `preloadRoute`, `useLocation`, `useParams`, `useMatch`, `notFound`, `redirect` (in 30 files)                                                  | `useRouter().push`, `router.refresh`, `router.prefetch`, `usePathname`, `useParams`, the page's own params, `notFound()`, `redirect()`                                                                  |
| `vite.config.ts`, `vite.deploy.config.ts` (684 lines), `vite.no-watch.config.ts`, both `tsr.config.json`, `hosting-plugin.ts`, `plugins/shutdown.ts`                                   | `next.config.ts` and `instrumentation.ts`; everything else deleted                                                                                                                                      |
| Catalog: `@tanstack/react-start`, `react-router`, `react-router-devtools`, `router-cli`, `devtools-vite`, `react-devtools`, `nitro`, `vite` and `@vitejs/plugin-react` in the studio   | Removed; `next` 16.5.1 added, pinned. `@tanstack/eslint-config` stays as the lint base.                                                                                                                 |

### 4.3 The hard parts

Each of these is a place where TanStack Start and Next differ in kind, not in spelling. Each has
its answer and the check that proves it.

1. **Server functions.** 58 server functions in 16 files call `createServerFn`, and the calls
   travel as `POST /_serverFn/<id>` with seroval payloads. `createServerFn` has no Next equivalent with
   the same contract. A server function that a route only reads on load (the deck, its slides,
   the listing) becomes a server component read inside the route, cached with `'use cache'` and
   `cacheTag` per deck and revision where the answer is public, uncached where it is personal.
   Every server function the browser calls becomes a named route handler under `app/api/s/<name>/`
   called with `fetch` and JSON, and the plan uses no Server Actions at all. Server Actions run one
   at a time per client (`server-actions.md:26`), which would queue the editor's writes behind its
   reads; they run inside the page's function, so the per route `maxDuration` that
   `/_serverFn/**` has today (800 s, `vite.deploy.config.ts:663-673`) could not follow them; and
   they post to the page's own URL, which the firewall and the specs could not tell apart. A
   named handler keeps each of those. Check: every server function of today appears once in the
   map of 4.2 with its new form, and the gate's rows that reach it pass.
2. **CSRF.** Today `createCsrfMiddleware()` (`apps/studio/src/start.ts:35-51`, filter and failure
   in `server/headers.ts:573-650`) guards server functions and lets the bearer routes through.
   Every `/api/s/` handler takes one shared same origin guard with the same filter and the same
   failure body, and the agent routes keep the bearer rule of `packages/agent/src/http/`. Check:
   `security.spec.ts`, the CSRF case of `accounts.spec.ts:388` and a cross site POST to each
   handler answer 403.
3. **The client app inside a server tree.** The editor, the room client, the window API
   (`window.turboslide.studio`) and the shell bridge are client state end to end. They move as
   they are behind one `'use client'` boundary per route (`EditorRoot`, the viewer page, the
   presenter), and the server parts above them are the static shell and the deck read. Nothing in
   `packages/chrome` or `packages/viewer` imports the router; they already take `linkComponent`,
   which becomes Next's `Link`. Check: `describe()` from the window API answers the same state
   before and after; the window-api spec.
4. **Search params and the hash.** `validateEditSearch` and the other `validateSearch` functions
   become one parse of `searchParams` per page with the same zod schemas, and the slide address
   stays the hash. Check: every deep link the gate uses opens the same slide.
5. **Nitro server assets.** The deck seeds (`decks/templates`, `decks/gt-brand`) and the
   renderer's runtime files ride in the function through `outputFileTracingIncludes` on the
   routes that read them, and `apps/studio/src/server/root.ts` reads them from the traced paths
   instead of Nitro's storage. Check: the hosted smoke's template copy row and a render on the
   lane 1 preview.
6. **Chromium and sharp in functions.** `serverExternalPackages` keeps `@sparticuz/chromium`,
   `playwright-core` and `sharp` out of the bundle, the render and export handlers declare
   `runtime = 'nodejs'` and their `maxDuration`, and `check-vercel-output.mjs` is rewritten for
   Next's output to fail any function over 250 MB. Check: the synchronous export row of the
   hosted smoke on the preview.
7. **`waitUntil`.** `@vercel/functions` `waitUntil` becomes Next's `after()`, which runs on Vercel
   and locally alike. Check: the thumbnail and checkpoint work it starts still lands.
8. **The MCP and HTTP agent routes.** They are already Web `Request` to `Response` adapters over
   framework free code, so they become route handlers with no change below the adapter. The
   streamable HTTP transport keeps its session map in the process, as today. Check:
   `apps/cli/e2e/mcp-http.mjs` and `agent-http.spec.ts`.
9. **Cookies.** The sealed `__Host-ts_id` cookie is minted where Next allows a write: the proxy
   for a first visit, a route handler after that (`cookies.md`). Server components only read it.
   The 13 files that call `getRequest`, `setResponseHeader`, `setCookie` or `setResponseStatus`
   from `@tanstack/react-start/server` take the handler's `Request` or `next/headers` instead, and
   better-auth's `tanstackStartCookies` (`server/auth/better-auth.ts:25`) becomes its
   `nextCookies`. Check: the roles spec's anonymous rows, the name prompt and the accounts spec.
10. **The bundle checks.** The server only marker (`TURBOSLIDE_SERVER_ONLY_MARKER_7f3a`) and the
    `node:` import scan move to Next's output (`.next/server` and `.next/static`), and every
    server module imports `server-only` so a leak fails the build instead of the check. Check:
    `check-client-bundle.mjs` rewritten, then step 6.
11. **Workers and wasm.** The dither worker and the wasm glue in `packages/native/wasm/` load
    through `new Worker(new URL(...))` and a `.wasm` asset URL, which Turbopack supports but which
    the spike must prove first. Check: `dither.spec.ts`.
12. **Docs.** `/docs` runs on `fumadocs-core` and `fumadocs-mdx` through `fumadocs-mdx/vite` and
    `fumadocs-mdx/macro` (`src/docs/source.ts:3`). The MDX compile has a Next plugin of its own,
    and the docs addresses become `generateStaticParams`. Check: the docs spec and the pages'
    shots.
13. **The security policy on static pages.** Today every document carries a CSP with
    `script-src 'self' 'nonce-…' 'strict-dynamic'` (`server/headers.ts:392`), and the prerendered
    pages carry a nonce fixed per build that `vite.deploy.config.ts:489-517` writes into
    `.vercel/output/config.json` after the build. Next applies a nonce only while it renders a
    request, so a nonce makes a page dynamic and a Partial Prerendering shell cannot carry one
    (`content-security-policy.md:181, 385-397`). Next's way to keep static pages under a strict
    policy is the experimental `sri` option, which hashes the script files, but the App Router
    also writes inline scripts, and whether those pass a policy without `'unsafe-inline'` is
    unproven. The spike tests it first. If the static shells cannot keep today's strength, the
    plan does not weaken the policy on its own: the choice comes to Kevin (section 9 item 7).
    Measured on the spike (`docs/rebuild/lane-1.md`, proof 4): a static shell carries no nonce,
    and Next writes the client component chunks without an integrity value, so no form with
    `'strict-dynamic'` hydrates. Kevin's choice (2026-12-14): every document carries
    `script-src 'self' 'nonce-<per request>' <hashes> 'wasm-unsafe-eval'`, where `proxy.ts` mints
    the nonce and sets the policy on the request and the response, and `<hashes>` is the list of
    `'sha256-…'` sources of the route's prerendered shell (its inline script bodies and the
    integrity values of its chunks), written by a step after `next build` into a manifest the
    proxy reads by route. The rest of `buildCsp` is unchanged, and so are `report-uri`, the report
    only mode and `TURBOSLIDE_CSP`. Check: the hosted smoke's header rows and zero CSP reports on
    a walk of every route in Chromium, Firefox and WebKit.
14. **Nitro's plugins and assets.** `server/hosting-plugin.ts` registers the seed from Nitro's
    storage (`useStorage('assets:decks')`) and `server/plugins/shutdown.ts` flushes the rooms on
    SIGTERM. The seed registration moves to `instrumentation.ts` `register()` over files read
    with `fs` from the traced paths. The shutdown flush moves there too, under
    `NEXT_MANUAL_SIG_HANDLE` on a self hosted `next start` (`self-hosting.md:287-300`; it never
    runs on Vercel, as today). `decks/gt-brand/assets`, served today by Nitro's public assets,
    is copied into `public/` at build. Check: `check-sigterm.mjs` rewritten for `next start`;
    the template copy row.
15. **Headers, redirects and function budgets.** Nitro's route rules
    (`vite.deploy.config.ts:387-425`), the docs and contract rules (325-365) and the deck asset
    route with its attachment and sandbox headers (644-658) become `headers()` and `redirects()`
    in `next.config.ts`, with the same values. The two budgets become `maxDuration` exports: 800
    s on the export, render and bundle handlers and on the heavy `/api/s/` handlers, 60 s on
    assist. The realtime Worker's calls into the studio (`GET /api/decks/<id>/seed`,
    `POST /api/decks/<id>/checkpoint`, `/api/health`; `deck-room.ts:1831, 2403`, `watch.ts:42`)
    and the three cron paths in `vercel.json` keep their addresses exactly. Check: the rewritten
    `check-vercel-output.mjs`.
16. **Vite's import forms.** 15 files use `?url`, `?raw` or `?worker&url` imports, three read
    `import.meta.env.SSR` or `DEV`, and `__TURBOSLIDE_BUILD__` comes from Vite's `define`. They
    become `new URL('./x', import.meta.url)`, `fs` reads on the server, `typeof window` and
    `process.env.NODE_ENV`, and `env` in `next.config.ts`. Check: tsc and the site graph test
    rewritten for the new form.
17. **View transitions between routes.** The router sets `defaultViewTransition` with
    `routeTransitionTypes` (`src/router.tsx:92`), and `core/docs.spec.ts:101-116` and
    `roles.spec.ts:513` wait on the transitions it makes. They become React `<ViewTransition>`,
    with the type passed through `transitionTypes` on `Link` and on `router.push`
    (`view-transitions.md:226-240`, `use-router.md:49-53`), which Next supports with no flag
    since 16.3 (`version-16.md:1272`). Check: those two specs.
18. **Pages that ship no framework.** `/home` ships one script, `home-entry.ts?worker&url`, and
    `StaticHeadContent` strips the modulepreload links (`__root.tsx:34`); `/about`, `/features`
    and `/faq` are prerendered the same way. An App Router page always ships Next's runtime and
    React, and a route handler can neither set `dynamic` under Cache Components nor import
    `react-dom/server` (measured on the spike). These four pages therefore live under `pages/`
    with `export const config: PageConfig = { unstable_runtimeJS: false }`: Next prerenders them
    and their HTML carries no framework script, only the page's own file (424 bytes and one
    script on the spike). Their stylesheet is imported in `pages/_app.tsx`, and every other route
    stays in `app/`. Check: decoded JS on `/home` at or under today's.
19. **The request middleware chain.** Today five middlewares run in order (`start.ts:35-51`):
    the principal (which mints `__Host-ts_id` on documents and binds the principal to the
    `Request` in a `WeakMap`), the security headers with the nonce and server timing, the 415
    rule, CSRF with its filter and exemptions (`headers.ts:573-650`), and the 307 to `/signin`
    while a merge question is open. The proxy cannot wrap a handler or hand it the same `Request`,
    so the chain splits in two. `proxy.ts` takes what a document needs: the cookie, the nonce and
    the security headers, the merge redirect, the `/deck` and `/embed` 410 gate and `?p` header,
    and the `/present?screen=1` redirect. One `route()` helper wraps every handler and runs the
    whole chain inside it, so each handler sees exactly what it sees today. Check: the security,
    roles and accounts specs, and the hosted smoke's header rows.
20. **Status codes after the shell.** With Cache Components the prerendered shell starts the
    response, so it answers 200 and a later `notFound()` streams a `noindex` page instead of a
    404 (`loading.md` "Status codes"). The hosted smoke requires a 404 with the You need access
    page on `/edit/<missing>` and `/deck/<restricted>`
    (`scripts/hosted-smoke.mjs:433-456`). The proxy therefore runs the deck read check on
    document requests to `/edit`, `/deck`, `/embed`, `/present` and `/print` and answers 404 with
    that page before any shell. A client navigation skips the check and the page streams the same
    page. Check: those smoke rows.
21. **History written outside the router, and `/try`'s blocker.** `packages/viewer/src/hash.ts:98`,
    `routes/new.tsx`, `EditorRoot.tsx:701` and `-hash-guard.ts` call `History.prototype.replaceState`
    to step around the router. Next also patches `history`, so each call is retested on the new
    router. `/try` uses `useBlocker` (`try/TryPage.tsx:55`); the App Router has none, so the page
    listens to the Navigation API's `navigate` event and `beforeunload`. Check: the hash deep
    links of item 4, the new deck's address after the first write (the write probe), the try
    page's rows.
22. **Long streams.** The deck stream (SSE, 15 s heartbeat, 240 to 290 s lifetime,
    `Last-Event-ID` resume) and the MCP notification stream run as `force-dynamic` Node handlers
    with their `maxDuration` and no buffering, and keep their state per instance in the same
    `globalThis` singletons. Check: the realtime and presence specs on the memory tier.

### 4.4 The check chain and the drivers

`pnpm check` is 34 steps today (`scripts/check.mjs:294-443`, `--list`; `AGENTS.md` still says 25
and the acceptance history 31). Read against Next:

| Steps                                | What happens to them                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1, 7 to 16, 19, 22 to 25, 28, 29, 33 | Unchanged. They drive the CLI, the renderer, the fonts, the brand files and the audit, none of which touch the framework.                                                                                                                                                                                                                                                                                                  |
| 18, 20                               | Unchanged commands; only the server under them becomes `next dev`.                                                                                                                                                                                                                                                                                                                                                         |
| 2                                    | Deleted (`tsr generate` and both `tsr.config.json` files).                                                                                                                                                                                                                                                                                                                                                                 |
| 3                                    | The `openapi[.]json.ts` pathspec moves to `app/openapi.json/route.ts`.                                                                                                                                                                                                                                                                                                                                                     |
| 4                                    | `tsc -b` needs `next-env.d.ts` and Next's route types instead of `routeTree.gen.ts`.                                                                                                                                                                                                                                                                                                                                       |
| 5                                    | Ten test files that mock `@tanstack/react-start`, build the router or walk `?url` imports are rewritten (`-edit-reload`, `-print-close`, `write.test.ts:231-237`, `TryPage.test.ts`, `site/graph.test.ts`, `-home-css`, `scripts/entry-graph.test.mjs`, `scripts/check-client-bundle.test.mjs`, `packages/lint/src/brand/run.test.ts:40` and the three Start mocks).                                                       |
| 6                                    | `next build`; `check-client-bundle.mjs` reads `.next/server` and `.next/static` and keeps its ceilings per route; the greps' allowlists (`INNER_HTML_ALLOW`, `OVERWRITE_ALLOW`) follow the moved files.                                                                                                                                                                                                                    |
| 17, 21, 26, 32                       | The server becomes `next dev`; the specs that read TanStack's wire format change (below).                                                                                                                                                                                                                                                                                                                                  |
| 27                                   | The layout shift audit runs against `next start -p 4344` of the production build.                                                                                                                                                                                                                                                                                                                                          |
| 30                                   | `vercel build` of the Next app and `check-vercel-output.mjs` rewritten for Next's Build Output: the header rules, the `/` redirect, the static files and the 250 MB function cap carry over, the Nitro route parsing does not.                                                                                                                                                                                             |
| 31                                   | The perf budget runs against `next start` of the production build. As the code reads today, a full run fails here: the dev server started at step 17 stays up until step 32 and step 31 refuses to start while 4321 answers (`check.mjs:861-864`, 934, 1003). The rewrite stops the dev server before any step that needs the production server, and lane 1 fixes this first on `main`'s copy too if Kevin wants it there. |
| 34                                   | `knip.json` takes `app/**`, `next.config.ts`, `instrumentation.ts` and `proxy.ts` as entries, and `scripts/knip-allow.json` (378 studio rows) is re-baselined once, downward only.                                                                                                                                                                                                                                         |

The runner's `ensureServer` (`check.mjs:771-819`) spawns `next dev -p 4321` with the same
environment and drops the crawl of Vite's module graph (711-769) for a warm up of the listed
pages; `ensureNodeServer` (859-902) builds and runs `next start`.

The drivers. The probes and the gate address pages by URL and wait on markers the app writes
(`[data-hydrated]`, `.pt-viewer[data-settled]`, `window.turboslide.studio`), so
`core-gate.mjs`, `editor-walk-probe.mjs` and `core-walk/**`, `new-write-probe.mjs`,
`tooltip-audit.mjs`, `layout-shift-audit.mjs` and `playwright.config.ts` stay as they are. What
reads TanStack itself changes:

- Server function calls go over the wire as `POST /_serverFn/<id>` with seroval payloads. Eleven
  specs filter on that path (`editor`, `enforce`, `present`, `viewer`, `window-api` and six under
  `core/`), `viewer.spec.ts:194-216` and `core/export.spec.ts:3205-3230` parse seroval,
  `core/docs.spec.ts:689-695` reads `/__tsr/staticServerFnCache`, and `enforce.spec.ts` reads the
  server function ids out of `.output/server`. Under Next those calls become named route handlers
  (`/api/s/<name>`, 4.2), which is simpler to filter: each spec matches the handler it means.
- `landing.spec.ts`, `dither.spec.ts`, `present.spec.ts` and `core/home/site.ts` import or detect
  Vite's dev URLs (`/src/`, `/@fs/`, `/@vite`) and move to the app's own markers.
- `scripts/probes/sync-cost-probe.mjs`, `scripts/perf-budget.mjs` (the idle and preload counters)
  and `hosted-smoke.mjs` `playShadersRow` (1679-1777) count `/_serverFn/` or walk Vite's module
  graph, and are rewritten for those rows only.
- `apps/cli/e2e/mcp-http.mjs` and `deck-transfer.mjs` spawn `next dev` when nothing answers.
- `scripts/build-logo-index-snapshot.mjs` loads a server module through Vite's module runner and
  moves to Node's type stripping.
- Outside the scripts: the firewall's rule R1 rate limits `/_serverFn/` (`firewall/rules.json:13-21`)
  and is re-pointed at `/api/s/`, `.github/workflows/check.yml:54` drops `tsr generate`, and
  `turbo.json`, `.vercelignore`, `.gitignore`, `.prettierignore`, `tooling/eslint-config` and the
  self-hosting docs learn `.next`.

The deploy contract: the guard builds whatever `apps/studio/vercel.json` says from the root of
`~/repos/Turboslide-vector` (`docs/gslides-parity/cloudflare/build/guard.patch:272`). Lane 1
changes that file to `"framework": "nextjs"` and `"buildCommand": "pnpm run build"`, keeps the
three crons on their paths, and keeps `TURBOSLIDE_BUILD_COMMIT` read the same way, so the guard
may need no change. Section 9 item 6 asks to read the guard and confirm it.

## 5. In place, not beside

Recommendation: rebuild `apps/studio` in place on the `rebuild-next` branch.

The other way is a new `apps/web` on Next beside `apps/studio`, moving one surface at a time and
deleting `apps/studio` at the end. It loses on five counts:

1. The core gate cannot run whole across two apps. The local gate runs on the `tmp` store and the
   `memory` realtime tier, and both live inside one process, so a row that goes from `/decks` (one
   app) to `/edit` (the other) sees two different stores and two different rooms.
2. Everything that names the app would be doubled for weeks: port 4321 and the one-server rule,
   `scripts/check.mjs`, `playwright.config.ts`, the probes, `.vercelignore`, the guard's checkout.
3. Vercel's root directory is `apps/studio`. A new app would end with a rename or a project
   settings change, and settings changes are outside this task.
4. The chrome and the viewer are shared packages, so the product-feel work would land in both apps
   at once anyway.
5. Cutover, not compatibility: in place there is never a second app to keep alive, and lane 1
   deletes TanStack Start, the router, Nitro and their configs in the same lane that adds Next.

In place, the branch carries one app at every commit. Lane 1 swaps the framework with no visible
change and ships alone, so a red after it names the framework. The lanes after it change what
people see, one surface each, on the new framework.

## 6. The lanes

Eight lanes, in order. Each starts by merging `origin/main` into `rebuild-next` and ends with the
same exit: `pnpm exec tsc -b` and `pnpm test` green, `pnpm check` green on the rewritten steps of
section 4.4, the whole core gate green locally with `retries` 0, the agent surfaces answering
(`/api/agent`, `/mcp` through `apps/cli/e2e/mcp-http.mjs`, `/llms.txt` and `/openapi.json` byte
identical to `packages/agent/generated/`), and the lane's feel rows at 1440, 730 and 390 in
`docs/rebuild/feel-<sha>.json` beside the before. A lane ships only on Kevin's yes, through the
guard, one lane per ship. Each lane's notes go in `docs/rebuild/lane-<n>.md`.

| Lane                            | What it does                                                                                                                                                                                                                                                                                                                                                                     | Exit beyond the common one                                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 0. Measure                      | `scripts/probes/feel.mjs` (section 2.4), run on today's build locally and read only on production; the before shots retaken into `docs/rebuild/before/`. No product change.                                                                                                                                                                                                      | Every G, E, D, P and H row has a before number or a before frame strip.                                                                     |
| 1. Next                         | The port of section 4.2 with no visible change: the App Router routes, the route handlers, the server functions, the proxy, the Next config, the build and the check chain. TanStack Start, the TanStack Router, Nitro, `routeTree.gen.ts`, both `tsr.config.json` files and the Vite configs of `apps/studio` are deleted in the same lane. The spike of section 8 comes first. | The shots of section 3 match the before at every width (a pixel diff, the slides exact); the hosted smoke passes on the lane's one preview. |
| 2. The kit                      | The motion tokens and `css/motion-token` (2.3), the press, the hover plate, the overlay entry, the top layer popovers with combobox keys, the one toast region with Undo, focus for keyboard users only, the scoped key table (R4 to R6). Decisions 4 and 5 of section 9 land here.                                                                                              | G2, G6, G7 and G8 on every surface; the tooltip audit in both passes.                                                                       |
| 3. Shells                       | Cache Components and Partial Prefetching on every product route, the static shells and their placeholders, `Link` prefetch on viewport and `prefetch="navigation"` on hover, the named view transitions, `<Activity>` for `/edit` and `/decks`.                                                                                                                                  | G3, G4, G5 and G10; the per route JS targets of section 3.                                                                                  |
| 4. The editor                   | E1 to E9: the cached first slide, pointerdown selection and one to one drag, the menu bar on pointerdown, the toolbar's container query steps and the 390 layout, the filmstrip springs, the save word, the export card (R9), the slideshow in the click's task.                                                                                                                 | E rows; the whole gate's editor areas twice in a row.                                                                                       |
| 5. `/decks`                     | D1 to D5: the static shell, the one start band, the hover prefetch and the card to stage view transition, the keyboard walk, the held page on the way back.                                                                                                                                                                                                                      | D rows.                                                                                                                                     |
| 6. The viewer and the slideshow | P1 to P3: pictures in the first paint, no black strip card, decoded neighbours, one accent per bar, the help key in place of the hint line.                                                                                                                                                                                                                                      | P rows.                                                                                                                                     |
| 7. `/home` and the site         | H1 to H3: static and cached, the heading as LCP, the product links prefetched, the field never gating the first frame. `/docs` and the Not found page take the kit.                                                                                                                                                                                                              | H rows; LCP and CLS at three widths.                                                                                                        |

The kit lands before the surfaces so each surface lane only composes it. Lanes 4 to 7 touch
different routes and could run in parallel sessions after lane 3, each in its own worktree; they
still ship one at a time.

## 7. What stays the same

| Part                                                                                                                                  | Why it stays                                                              | Proof it stayed                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The deck schema, the validator, the grammar linter (`packages/schema`, `packages/lint`)                                               | Framework free; every client reads one document                           | vitest; `pnpm generate:contracts` writes no diff                                                                                                                      |
| The action table and its four transports (`packages/schema/src/actions.ts`, `@turboslide/agent/dispatch`, CLI, MCP, HTTP, window API) | The agent surface is the product's other half                             | `/api/agent` lists the same actions; `agent-http.spec.ts`; `apps/cli/e2e/mcp-http.mjs`; `/llms.txt` and `/openapi.json` byte identical to `packages/agent/generated/` |
| The store tiers (`file`, `tmp`, `blob` with private documents) and the version log                                                    | Framework free (`@turboslide/store/select`)                               | the store's vitest; the write probe                                                                                                                                   |
| Realtime on the Cloudflare `do` tier (`apps/realtime-worker`), memory locally                                                         | The Worker is its own app; the studio only mints tickets and forwards ops | the realtime spec rows; the guard's production realtime rows                                                                                                          |
| Auth (the sealed `__Host-ts_id` cookie, better-auth on D1, Google sign in) and `authorize()` in enforce mode                          | Same handlers behind new route files                                      | `roles`, `share`, `security` specs                                                                                                                                    |
| PPTX export, renders and the render worker (`packages/export`, `apps/render-worker`, `@sparticuz/chromium` hosted)                    | Framework free; the routes only start jobs                                | check steps 22 to 24; the hosted smoke's export rows                                                                                                                  |
| The chrome and the viewer packages (`packages/chrome`, `packages/viewer`) as router-free React                                        | They take a `linkComponent` slot already, so they accept Next's `Link`    | their vitest; the tooltip audit                                                                                                                                       |
| The core gate (`docs/gslides-parity/focus/core-matrix.json`, 390 rows by id) and its two drivers                                      | It is the definition of "nothing lost"                                    | whole gate green locally at every lane's end, `retries` 0                                                                                                             |
| Production on Vercel (`turboslide-gt`, root `apps/studio`), the Blob stores, the Worker, D1, the domains                              | No settings change is needed for an in-place rebuild                      | the guard's preview and production passes                                                                                                                             |

## 8. Risks and the stop rule

| Risk                                                                                                                                                        | What it would cost                                                           | What the plan does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lane 1 is large (62 route modules, 58 server functions, 100 files importing TanStack, about 30 scripts and specs; section 4.2)                              | Weeks on a branch while `main` moves                                         | A spike of one day first, which proves six things on a throwaway route: Turbopack builds a page that imports the editor, the viewer and the chrome from source (4.3 item 16); the dither worker and the wasm glue load (item 11); `/home` prerenders with no framework runtime (item 18); the static shells keep today's script policy (item 13); the proxy answers a 404 with the access page before a shell (item 20); fumadocs builds on Next (item 12). The port then goes surface by surface on the branch, the gate's rows for each surface run as it lands, and the whole gate runs at the lane's end. If the spike fails in a day, the plan stops and the blocker goes to Kevin. |
| Turbopack and the workspace's TypeScript source packages (`.ts` import extensions, erasable syntax, the wasm glue, web workers, CSS imported from packages) | Build failures in packages no one is changing                                | The spike covers each kind once. `transpilePackages` lists every workspace package; a package that cannot be bundled is named in section 4.3 with its fix.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Functions and Chromium on Vercel                                                                                                                            | A render or export route over the size cap, or Chromium missing from a trace | `serverExternalPackages` for `@sparticuz/chromium`, `playwright-core` and `sharp`; `outputFileTracingIncludes` for the Chromium binary and the deck seeds on exactly the routes that need them; `scripts/check-vercel-output.mjs` rewritten to read Next's output and fail over 250 MB.                                                                                                                                                                                                                                                                                                                                                                                                  |
| Cost                                                                                                                                                        | Prefetching can multiply requests ([[turboslide-pipeline-cost-rules]])       | Shell prefetches are static and served by the CDN. `prefetch="navigation"`, which renders per person, runs only on hover or `pointerdown`, never on viewport entry. The `cost.*` rows of the gate run on the lane 1 preview.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `main` moves during the rebuild                                                                                                                             | Every studio change on `main` after `edeecf123` must be ported               | Each lane starts by merging `origin/main` into `rebuild-next` and lists the ported commits in its notes; section 9 asks Kevin whether to pause studio work on `main` during lane 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| The guard's build path                                                                                                                                      | The first preview fails if the guard calls the Nitro build itself            | Section 9 asks to read `gt-follow.sh` before lane 1 ships.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A hidden editor kept alive by `<Activity>`                                                                                                                  | Memory and a second room connection                                          | Effects clean up on hide, so the room disconnects; at most three routes are kept. The feel harness reads the heap after ten round trips.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The shared Mac's load                                                                                                                                       | Timing rows read red at load 100 and up                                      | Every timing row records `uptime`; a red at high load is rerun narrowed once the load drops ([[turboslide-dev-traps]]).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

The stop rule is the ship rules' rule: one lane per ship, a core row red twice on production is a
stop, and the guard puts the previous deployment back. Lane 1 changes no visible behaviour, so a
red after its ship names the framework, and the fix or the revert happens within the hour.

## 9. Open decisions for Kevin

Each has a recommended default; the build starts on the defaults unless Kevin says otherwise.

1. **In place or beside.** Default: in place on `rebuild-next` (section 5).
2. **Ship cadence.** Default: lane 1 (the framework swap, nothing visible) ships alone through the
   guard first, then one lane per ship. The other way is one ship at the end of lane 7.
3. **`main` during lane 1.** Default: no changes to `apps/studio` or `packages/chrome` on `main`
   while lane 1 is open, so the branch does not chase a moving app. Hotfixes still go to `main`
   and are merged into the branch the same day.
4. **Lines and corners in the chrome.** Two of Kevin's rules collide. The Turboslide ladder sets 0
   for structure, with hairlines between the title row, the menu bar, the toolbar and the panels
   ([[turboslide-design-round]]). His 2026-11-18 rule says rounded, never right-angled, and the
   portfolio kit separates surfaces by value with no hairlines (`BRIEF.md` 4). Default: panels,
   menus and the stage's well separate by value instead of hairlines; on the radius ladder
   (`packages/chrome/src/tokens.css` above `:root`, pinned by `scale.test.ts`) a small floating
   plate keeps 6 px and only a window (a dialog, a card, the hover preview, a /home figure frame)
   takes 8 px; and the slide itself stays square. The other way keeps today's hairlines and
   square structure.
5. **Tooltips.** `AGENTS.md` requires every control's tooltip to show its name, one sentence and
   its key; the portfolio kit and the design taste page want the name and the key only. Default:
   the visible tooltip shows the name and the key, and the sentence moves to the control's
   accessible description, so screen readers and agents still read it and the tooltip audit
   checks it there.
6. **The deploy guard.** Lane 1's first preview needs the guard to build Next instead of Nitro.
   Default: I read `~/.config/turboslide/gt-follow.sh` (not its env files), stage a
   `gt-follow.sh.new` beside it under its patch rule, and Kevin swaps it in at lane 1's ship. The
   other way is that Kevin or the guard's owner session makes the change.
7. **The script policy on static shells, only if the spike fails it.** Today every page enforces
   `script-src` with a nonce and `'strict-dynamic'`, and Next cannot put a nonce in a prerendered
   shell (4.3 item 13). Default: the spike tries Next's hashed scripts with a strict policy; if
   it holds, nothing changes for Kevin. If it does not, the plan stops and asks him to choose
   between two things: the product routes render per request (each navigation waits on a
   function, which costs G3), or the static shells allow `'unsafe-inline'` scripts. The plan
   never picks the weaker policy on its own. Settled on 2026-12-14: the spike found a third form,
   and Kevin chose it ("Drop strict-dynamic"): `'self'`, a nonce per request and a hash list per
   route, without `'strict-dynamic'` and without `'unsafe-inline'` (4.3 item 13).
