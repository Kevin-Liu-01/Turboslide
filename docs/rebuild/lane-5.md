# Lane 5: /decks

The notes of lane 5 of `docs/REBUILD.md` (section 6): rows D1 to D5 of section 2.4 on `/decks`,
with `/decks/trash` and `/decks/templates`. The branch is `claude/rebuild-lane-5-decks-5f2bd5`,
cut from lane 2's branch at 295c652ce and merged with `rebuild-next` at 297947907. It is not
merged back, pushed or deployed.

## What changed

The files are the three route files under `apps/studio/src/app/(slides)/decks/` and the page parts
`decks-page.tsx`, `trash-page.tsx`, `templates-page.tsx` and `decks.css`. No other lane's file was
edited.

### D1: the static shell

- The three pages drop `export const instant = false`. Each route passes a promise of its
  request's facts to the page without awaiting it, so the page's frame is the route's
  prerendered shell (`.next/server/app/decks.html` and its two siblings).
- On `/decks` the shell holds the app bar, the search field, the start band and the list's frame:
  the head and one row of empty entries at the entries' size, under `aria-busy`. Sign In reads the
  request, so the shell keeps its slot at its width (`.ts-appbar-slot`, hidden) and the facts
  fill it.
- The trash's prerender suspended above its list's boundary because the page read the clock
  during render. That left the route with an empty shell (the layout's null fallback). The clock is
  now read after mount, and the rows word the stored date until then.
- The gallery renders its bar and heading statically and streams its groups under a frame of
  three empty cards per group.

### D2: one way to start

The start band is the one way to start. An empty list draws nothing under it: the line "No
presentations yet" is gone, along with the second New Presentation, and the view switch and sort
show only beside entries. A search with no match keeps its line and Clear Search.

### D3: hover prefetch and the named thumbnail

- A card's `pointerenter` makes sure the editor's shell is cached (`router.prefetch(path, { kind:
'shell' })`, once per card and page). A `kind: 'navigation'` prefetch was tried first. It was
  still in flight when the probe clicked 300 ms after the hover, and the navigation waited for it:
  170.9 ms against 62.4 on the shell.
- Each thumbnail sits in `<ViewTransition name={'ts-deck-<id>'} share="ts-deck-morph"
default="none">`. The morph needs the editor's stage to carry the same name in the navigation's
  commit. Lane 4 was asked to wrap the stage, and lane 3 to own the name helper and the
  `ts-deck-morph` CSS. Neither had answered when this was written, so the name is built inline in
  `decks-page.tsx` and no morph plays yet. With `default="none"` and no pair, React starts no
  transition (`commitExitViewTransitions` skips a "none" class).

### D4: the keyboard

- The arrow keys, Home and End walk the entries. The list is one tab stop (roving `tabIndex`), the
  grid's columns are read from the cards' offsets, and the list view walks by rows.
- Enter opens. Delete or Backspace moves the entry to the trash with the snackbar's Undo and
  focuses its neighbour. `/` focuses and selects the search from anywhere but a field, a menu, a
  list box or a dialog. In the field, Escape empties it and a second Escape leaves it.
- The query lives in a small external store (`createQueryStore`, read through
  `useSyncExternalStore`). A keystroke renders the field and the list that read it, not the page,
  and the entries are memoized with callbacks that call the list's latest handlers. The filter
  still runs in the keystroke's own render.

### D5: the held page

Next keeps `/decks` mounted and hidden after a client navigation. Every streamed read suspends on
its first promise only and takes later ones through an effect, so a return never falls back to the
frame. A `useLayoutEffect` cleanup closes the card menu, the copy dialog, the gallery's menu and
confirm, and the trash's confirm when the page is hidden.

### Readiness and bytes

- `data-hydrated` now marks `/decks` once the store's list or its empty state has rendered, not
  when the shell hydrated. A reader before the listing lands (the specs, D2) read the frame.
- The PowerPoint download's module (`rpc/download`) loads at the click. It carried the export
  planner and with it `@turboslide/schema/deck` and zod, 355,541 bytes that the list never runs.
  The script that `/decks` names in its HTML went from 1,290,356 to 810,088 bytes.

## Numbers

`feel-166cd0a41.json` and `.md` are the feel harness's run of D1 to D5, G3, G5, G6, G9 and G10
at 1440, 730 and 390. It ran against `next start` of 166cd0a41 on 4377 on the tmp store (the store
of lane 2's before), from 20:06 to 20:11 UTC on 2026-12-15 at load averages of 40 to 78. The before
is lane 2's `feel-12524a223`.

| Row | Case                              | 1440 before | 1440 after | 730 before | 730 after | 390 before | 390 after |
| --- | --------------------------------- | ----------- | ---------- | ---------- | --------- | ---------- | --------- |
| D1  | static shell, CLS                 | pass, 0     | pass, 0    | pass, 0    | pass, 0   | pass, 0    | pass, 0   |
| D2  | ways to start on an empty list    | 2           | 1          | 2          | 1         | 2          | 1         |
| D2  | no view switch or sort when empty | fail        | pass       | fail       | pass      | fail       | pass      |
| D3  | decks->edit warm                  | 62.4 ms     | 147.6 ms   | 60.9 ms    | 53.6 ms   | 139.7 ms   | 517.1 ms  |
| D4  | `/` focuses search                | fail        | pass       | fail       | pass      | fail       | pass      |
| D4  | arrow keys walk                   | fail        | pass       | fail       | pass      | fail       | pass      |
| D4  | search, Event Timing p75          | 24 ms       | 16 ms      | 24 ms      | 16 ms     | 24 ms      | 24 ms     |
| D4  | Delete with Undo                  | fail        | pass       | fail       | pass      | fail       | pass      |
| D4  | Enter opens                       | pass        | pass       | pass       | pass      | pass       | pass      |
| D5  | edit->decks warm                  | 81.1 ms     | 73.7 ms    | 87.3 ms    | 72 ms     | 248.2 ms   | 173.4 ms  |
| G3  | trash->decks warm                 | 100.6 ms    | 72.5 ms    | 103.7 ms   | 71.8 ms   | 290.2 ms   | 175.9 ms  |
| G3  | home->decks warm                  | 65.7 ms     | 45.4 ms    | 57.6 ms    | 45.6 ms   | 266.7 ms   | 231.6 ms  |
| G9  | the empty /decks line             | fail        | pass       | fail       | pass      | fail       | pass      |

The 390 search row passes against its 50 ms mobile target in both runs.

### What is still over

- **D3.** The warm click to the drawn editor read 147.6 ms at 1440 and 53.6 ms at 730. A second
  run of two passes read 142.2 and 144.4 ms at 1440, and 61.9 and 141.6 ms at 730. A build with
  plain thumbnails (no `<ViewTransition>`) read 148 and 162.2 ms at 1440, and 149.8 and 152.7 ms
  at 730, so the named thumbnail costs nothing measurable. Lane 3's run of its own branch on the
  same base, without this lane's code, read 129.2 and 133 ms, against 43.1 ms in its first run.
  The hover starts no request, because the viewport prefetch already has the shell. The time is
  in the editor's render after the click, which is lane 4's. The morph waits on lanes 3 and 4.
- **D5.** 72 to 74 ms on desktop against 50, down from 81 to 87. The page is held: in the pane the
  way back drew the hydrated page with its cards 10.3 ms after the click. What remains is the
  router's work on the way out of the editor.
- **decks->new.** 145.1 ms against 55.9 before at 1440. Lane 3's run on the same base read 113.5
  and 161.2, so the move is the shared tree's (the `/new` route is lane 4's), not this lane's.
- **G10.** In `feel-166cd0a41`, `/decks` loaded 3,539,966 bytes and `/decks/trash` 753,620.
  Of the 52 script files on `/decks`, 36 were viewport prefetches. They preloaded the code of
  `/new`, `/edit/<id>`, `/decks/trash` and `/decks/templates` at 437 ms. Lane 1's harness
  (merged as c9f5f43f2) now leaves prefetched scripts out of G10. Under it, on 47255a956 at 1440:
  - `/decks` reads 698,377 bytes against a 400,000 target. It read 1,174 KB of its own before
    this lane. The rest is the React, Next and layout floor, about 572 KB, which is lane 3's.
  - `/decks/trash` reads 584,081 bytes, under its 600,000 budget. It read 613,465 at the start
    and 627,739 after the merge. The cut is Delete forever's confirm, which now loads when the
    pointer or the focus reaches the list (`trash-page.tsx` `loadDeleteForever`). It carried the
    chrome's strings with the sign-in words, about 26 KB. Lane 2 has since moved `DIALOGS` to
    `menus/dialog-words.ts` (d8fb629d1), which reaches this branch through `rebuild-next`.
- **G4.** At lane 3's request, the app bar of `/decks`, `/decks/trash` and `/decks/templates`
  is now the editor's title row box: full width and 44 px, with the mark at 14,10 (10,10 under
  480 px). The bar used to sit in the page's wrap at 64 px, with the mark at 40,20 at 1440. A
  measure at 1440, 730, 479 and 390 read the mark at those boxes on all three pages. When the
  search drops to its own row, it lines up with the wrap. G4 still reads no at all three widths,
  for the editor skeleton's mark at 12,14,25,16, which lane 3 is moving. The decks gate after the
  change read 83 passed and the same three known failures.
- **G6** on the `/decks` view and sort keys reads "not measured": the probe hovers them on a
  fresh visitor's list, which D2 now leaves without keys.

### The gate's failures

| Row                                              | Why                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `decks.list.own-and-shared`                      | This lane's: the empty marker had no box, so Playwright read it as hidden. It now keeps a 1 px block (`decks.css`) and passes on the rerun |
| `decks.og.deck-card`                             | The published player's picture answered 404 once. It passed on the rerun                                                                   |
| `decks.pages.scrollbar`                          | The tmp store's trash is empty, so `/decks/trash` does not scroll (lane-2.md, the same failure)                                            |
| `templates.gallery.page`                         | From template gallery is an `advanced` row (lane-2.md, the same failure)                                                                   |
| `decks.home.copy-rules`                          | The site heading "Charts, tables and themes" holds a comma. Lane 3's run fails it the same way                                             |
| `home.hero.swap-no-shift`, `home.hero.no-writes` | `/home`, lane 7's: the first frame after paint read 87.1 ms against more than 88                                                           |
| `decks.recent.this-browser-sentence`             | Not driven: the spec skips it                                                                                                              |

## The exit

| Check                                                  | Result                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm exec tsc -b`                                     | exit 0                                                                                                                                                                                                                                                                                                                               |
| `pnpm test`                                            | 7,264 passed, 6 failed at their 5 s timeouts at a load average of 80 (`coverage.test.ts`, `authorize`, `version-stand-ins`, `agent-comments`, `index-facts`, `memory-restart`). The six files pass alone with `--testTimeout 30000` (265 tests). After the last changes the studio's page parts, app and components pass (163 tests) |
| core gate, `--only specs --spec decks,home`, retries 0 | 97 of 105 passed, 7 failed, 1 not driven (below)                                                                                                                                                                                                                                                                                     |
| `/api/agent`, `/llms.txt`, `/mcp` initialize           | 200, 200, 200 (server `turboslide`)                                                                                                                                                                                                                                                                                                  |
| `/openapi.json` against `packages/agent/generated/`    | byte identical                                                                                                                                                                                                                                                                                                                       |
| tooltip audit, default and `--advanced`                | `/decks`, `/decks/trash` and `/decks/templates`: 0 missing, 0 title only, 0 without a sentence. Both passes exit 2 on `/edit/tooltip-audit`, which answers 404 since access enforcement (lane-1.md), and list 14 sentenceless editor menu rows, none in this lane's files                                                            |
| `eslint` on the touched files                          | two errors, both on the base (`decks-page.tsx` `onRefused` and the restoring poll)                                                                                                                                                                                                                                                   |

## Shots

`docs/rebuild/lane-5/`: `decks-empty-1440.png`, `decks-empty-730.png` and `decks-empty-390.png`
(the D2 empty state, from the feel run), `trash-1440.png`, `trash-390.png`, `templates-1440.png`
and `templates-390.png`, all on `next start` of 166cd0a41 on the tmp store.

## At integration

`544057f47` set the bar's end inset to 8 px under 480 px, while `.ts-appbar-nav` still gave back
the last button's 10 px padding, so on `/decks/trash` at 390 the Recent presentations button
ended at 392 px and `decks.trash.ruled-rows` failed on the merged tree. On rebuild-next the nav
gives back the padding up to the inset (`max(-10px, -1 * var(--bar-end))`): unchanged at 480 px
and wider, and the button's box ends on the window's edge at 390. The row passes.
