# Lane 3: shells

The notes of lane 3 of `docs/REBUILD.md` (section 6): Cache Components and Partial Prefetching on
every product route, the static shells and their placeholders, `Link` prefetch, the named view
transitions and `<Activity>` for `/edit` and `/decks`. The branch is
`claude/rebuild-lane-3-shells-b9e02b`, cut from lane 2's branch at 295c652ce and merged with
`rebuild-next` (d783d9b94 at the last merge); it is not merged back, pushed or deployed. Every
number below comes from a `next start` build on port 4375 (`TURBOSLIDE_STORE=tmp`, the memory
realtime tier), Chrome for Testing 147.0.7727.15, on a Mac whose one minute load average sat
between 45 and 105 for the whole lane, so the timing rows read slow on both sides.

## What was already on

- `cacheComponents: true` and `partialPrefetching: true` were set in `apps/studio/next.config.ts`
  by lane 1. The build marks `/decks`, `/new`, `/edit`, `/deck`, `/present`, `/print`, `/embed`
  and `/signin` partial prerenders, `/try` static, and the four `pages/` routes static.
- Next keeps the last three routes of a level alive inside a hidden React `<Activity>`
  (`MAX_BF_CACHE_ENTRIES`, lane-1.md step 32). Nothing in the app wraps a route itself;
  `RouteStyleScope` (lane 1) keeps a hidden page's styles from leaking.

## Links (REBUILD 6 lane 3, section 8)

- `apps/studio/src/page-parts/link-slot.tsx` exports `ProductLink`. It is `next/link` with the
  default `prefetch`, which under Partial Prefetching fetches the destination's App Shell when the
  link enters the viewport, one request per route however many links point there; Next moves a
  hovered link to the front of its queue. A path under `pages/` renders a plain anchor.
- REBUILD section 6 also names `prefetch="navigation"` on hover. The first version of
  `ProductLink` ran `router.prefetch(href, { kind: 'navigation' })` on mouse hover, focus and
  pointer down. It was removed: no page here defers content with `navigation()` or `prefetch()`
  from `next/cache` (the only import from it is `io()`), so that stage holds nothing past the
  shell, and lane 5 measured that one still in flight at the click held the navigation (D3, card
  to editor: 170 ms at 1440, 145 ms with the shell alone). A page that adds `navigation()` content
  is the time to measure it again.
- The chrome's `RouterLinkSlot` (the title row's mark and the app bar lockup) renders
  `ProductLink`. The four static pages under `pages/` stay plain anchors.
- The other `next/link` users are other lanes' files: `decks-page.tsx`, `trash-page.tsx` and
  `templates-page.tsx` (lane 5, told), `print-page.tsx` and `refused-page.tsx` (lane 6),
  `components/docs/PathLink.tsx`, `site/NotFoundPage.tsx` and `site/SiteLink.tsx` (lane 7). Each
  can take `ProductLink` with the same props.

## The editor skeleton's mark (G4)

- G4 samples the mark inside the app bar link, the title row link or the title row every frame of
  `/decks` to `/edit`. Before this lane the skeleton drew a 25 by 16 plate where the mark goes, so
  74 of 120 frames had no mark, and three boxes showed (40,20 on `/decks`, 12,14 for the plate,
  14,10 for the editor at 1440).
- `EditorSkeleton` now draws `TurboslideMark` at 24 px in a 32 px box. `styles.css` holds
  TitleRow.css's numbers for it (the 44 px row, the 10 px left inset, 6 px under 480 px), because
  the skeleton paints before the editor's sheet arrives. The rules sat first in a component sheet
  of their own; a client navigation waits for a route's new stylesheets before it commits, so they
  moved into the sheet the slides group's layout already loads on `/decks`. The mark lands at
  14,10 (10,10 under 480 px), the box the editor's title row means to use. `styles.css` lost the
  plate's rule. `scripts/entry-graph.test.mjs` now allows the mark's import in the skeleton and
  holds that the mark reaches no schema module.
- After: 0 of 120 frames without the mark at every width. G4 still fails on two boxes that are
  not this lane's:
  - `/decks` draws its app bar mark at 40,20 (1440), 20,20 (730) and 16,20 (390). Lane 5 was
    asked to move it to 14,10 and 10,10 under 480 px, keeping `data-control="appbar.home"`.
  - The editor's home link shrinks under flex at narrow widths (29.2 px at 730, 28.5 px at 390),
    so its mark sits at 12.6 and 8.2. Lane 4 added `flex: 0 0 auto` to `.ts-title-home` as
    a0a02dbb4 on its branch.
- On a document load of `/new` the skeleton is never painted: the draft streams in the same
  response and React reveals both boundaries in one batch (lane-1.md step 32 saw the same on
  `next dev`). Sampled every frame at 1440, 730 and 390, only the editor's mark showed.

## View transitions (G4, REBUILD 4.3 item 17)

- `apps/studio/src/view-transitions.css`, imported by the root layout after `brand.css`, names the
  title row `ts-title-row` and the mark's link box `ts-mark` (the editor's and the skeleton's
  `.ts-title-row .ts-title-home`, and `/decks`' `[data-control='appbar.home']`). Their groups,
  image pairs and new images run `animation: none` and the old images are `display: none`, so any
  view transition on the page (the viewer's mode change in `ViewerShell.css`, lane 5's card to
  stage morph of D3) shows the chrome in its new state in the first frame. A hidden route is
  `display: none` inside its Activity, so each name has one live element. The row G4 reads now
  reports `view-transition-name ts-mark`.
- No route wide cross fade was added. React 19.3's view transition commit
  (`react-dom-client.production.js`, the suspensey commit around lines 15795 to 15845 and 17700
  to 17730) waits for `document.fonts.ready` and for every image in the viewport that is not yet
  complete, up to 800 ms (50 ms over the bandwidth estimate), before it reveals the new page. A
  route change wrapped in `<ViewTransition>` would therefore hold the destination's paint on the
  slide twins and the deck cards, which breaks the no wait rule of REBUILD 2.2 and G3's 50 ms.
  `core/docs.spec.ts:101-116` and `roles.spec.ts:513` accept a navigation with or without a
  transition. Lane 5 was told about the image wait for D3: the stage's twin must be decoded before
  the morph starts.

## Activity: `/edit` and `/decks`

Checked on the 4375 build with one scratch deck made through `/new` and the window actions and
removed by id through `/api/actions/deck.trash` and `deck.remove`
(`docs/rebuild/lane-3/probes/activity.mjs`):

- `/edit` to `/decks` by the title row mark is a same document navigation; the editor stays in the
  DOM, hidden. Its room stream (`/api/decks/<id>/stream`) closed on hide and a new one opened when
  the card brought `/edit` back, and the editor kept its state (a value set on `window` survived;
  no reload).
- The presence requests also follow the room. The probe counted presence POSTs as open because
  Playwright fires no `requestfinished` for a response whose body the page never reads, and
  `postPresence` reads it only on a 400. Lane 4 logged every presence request on its build: one
  `presence?leave=1` on hide, nothing while hidden, a POST on show, then the 5 s heartbeat.

## Script per route (G10, REBUILD 3)

- `/decks` loaded the deck schema and zod through `rpc/download.ts`, which imported two pure
  helpers from `@turboslide/export/batch/plan`, whose module imports
  `@turboslide/schema/deck`. `secondsLeft` and `leftWords` moved to
  `packages/export/src/batch/estimate.ts` (`@turboslide/export/batch/estimate`, tests in
  `estimate.test.ts`), and the plan module and `batch/index.ts` no longer carry them.
- Measured with a CDP split of the document's own scripts and the ones fetched after load at Low
  priority (Next's viewport prefetch of the destinations), decoded bytes at 1440:

| Route          | Own before | Own after | Prefetched after |
| -------------- | ---------: | --------: | ---------------: |
| `/decks`       |   1,174 KB |    698 KB |         2,838 KB |
| `/decks/trash` |     628 KB |    628 KB |           124 KB |

- The 400 KB target of `/decks` and `/decks/trash` cannot hold under the App Router: Next's
  runtime and React alone are about 472 KB decoded on any App Router route (the Turbopack
  analyzer for `/decks`: `node_modules/next` 472,049 bytes). `/decks/trash` carries about 82 KB
  of its own code above that floor. Lane 1 has the measurement.
- The other routes are over their targets by code this lane does not own (esbuild metafiles per
  page entry):
  - `/deck` (2,514 KB, target 900): `DeckViewer.tsx` imports `ViewerShell.tsx`, which imports
    `EditorShell.tsx` (960 KB of chrome); the schema is 578 KB, zod 455 KB, the shaders 138 KB.
    Lane 6.
  - `/present` (1,618 KB, target 900): `PresenterPage.tsx` imports `@turboslide/schema/deck`
    and with it zod (about 1 MB). Lane 6.
  - `/new` and `/edit` (3,220 and 3,287 KB, target 1,600): the editor. Lane 4.
  - Every slide drawing route reaches zod through `packages/render/src/slide.ts` and
    `@turboslide/schema/color`. Splitting the schema's pure helpers from its zod schemas is the
    one change that would move all of them; it is a follow-up, not a lane's file.

## Gates

`docs/rebuild/feel-6bebe784b.json` and `.md` hold G3, G4, G5 and G10 at 1440, 730 and 390 on a
`next start` build of `6bebe784b`, beside lane 2's `feel-12524a223` as the before (the same rows
on lane 2's head; load 41 to 56 there, 49 to 65 here). The after shots are in
`docs/rebuild/lane-3/` (`shots.json` lists them: `/home`, `/decks`, `/deck/gt-brand` and `/new`
at the three widths, 1,869,736 bytes).

| Row                                  | Before (12524a223)              | After (6bebe784b)                   |
| ------------------------------------ | ------------------------------- | ----------------------------------- |
| G3 worst warm link, 1440 / 730 / 390 | 117.9 / 109.8 / 290.2 ms, fail  | 147.6 / 163 / 526.7 ms, fail        |
| G4, frames without the mark          | 76 / 4 / 8 of 120, fail         | 0 / 0 / 0 of 120, fail on the boxes |
| G5                                   | 0 everywhere but `/deck` at 390 | the same (`/deck` at 390 0.0004)    |
| G10 `/decks` own scripts             | 1,173.6 KB, fail                | 697.5 KB, fail                      |
| G10 `/decks/trash`                   | 627 KB, fail                    | 628.5 KB, fail                      |
| G10 `/new`, `/edit/gt-brand`         | 3,256.3, 3,314 KB, fail         | 3,219.9, 3,287 KB, fail             |
| G10 `/deck`, `/present`              | 2,512.7, 1,616 KB, fail         | 2,514.2, 1,617.8 KB, fail           |
| G10 `/home`                          | 68 KB, pass                     | 68 KB, pass                         |

G3 by link: `decks->trash` passed at 1440 and 730 in the lane's middle run (45.7, 49.5 ms) and
read 57.9 in the final one; `home->decks`, `home->new` and `trash->decks` read as before;
`decks->edit` and `decks->new` warm read 147.6 and 138.7 ms at 1440, slower than before (62.4
and 55.9). The next section measures why; it is not the schema split.

### The warm click to the editor

The harness's warm visit is a second `/decks` page in the same browser context: the editor's
chunks are in the HTTP cache by then. A CPU profile of the click
(`docs/rebuild/lane-3/probes/prof2.mjs`: the same context, a 300 ms hover,
a real click, sampling at 0.2 ms) shows the cold click running almost no script, while the warm
click evaluates the editor's modules in the click's own task: 38 to 49 ms in Turbopack's module
factory (`turbopack-*.js` `J`) and 15 to 20 ms more in the editor's chunks. The title row is in
the DOM 20 to 28 ms after the click on both visits, but on the warm one the frame that paints it
waits for that evaluation. That is the warm decks to editor time the harness reads.

The schema split is not the cause. A build of the same tree with `/decks` importing
`@turboslide/schema/deck` again ran the same 38 to 42 ms on the warm click. Evaluating the schema
on hover through a dynamic import in `ProductLink` did not change it either (38 to 41 ms), so
that code was not kept. The before rows (lane 2's 62.4 and 55.9 ms at 1440) and this lane's
first baseline (43.1 ms for decks to edit, 113.5 ms for decks to new, at a load of 71) differ from
each other by as much as from the after rows; on this machine the warm editor links vary by about
100 ms between runs of one build. The evaluation in the click's task belongs to the editor's
entry (lane 4): less module work before the first commit, or modules evaluated at idle once the
prefetch has them, would take it off the click.

Core gate rows of the touched areas (`core-gate.mjs --only specs --spec decks,surface,chrome,docs`,
retries 0, on 4375): 156 rows, 146 passed, 9 failed, 1 not driven (`decks.recent.this-browser-sentence`).
Rerun alone on `6bebe784b`, `surface.domain.build-commit` (the first run's server carried the
commit before the merge), `decks.card.rename-everywhere` (500 ms under a load of 90) and
`surface.skeleton.matches-editor` passed. Seven failed again, none in a lane 3 file:

- `help.docs.page` fails on main (lane-1.md step 32).
- `help.docs.nav-client`: after the Next click the page requested 28 script chunks, the
  prefetches of other routes. The docs pages draw `PathLink` and `next/link`, not `ProductLink`
  or `RouterLinkSlot`. Lane 7's area.
- `help.docs.prerendered`: `/docs` answers `cache-control s-maxage=31536000` where the row wants
  `/home`'s none. Header rules, lane 1 or 7.
- `chrome.font.official-inter`: `/home` loads two Inter files, one a full answer of the Latin
  file. `/home` is a static page with no lane 3 file in it. Lane 7.
- `decks.home.copy-rules`: the heading "Charts, tables and themes" has a comma. Lane 7's copy.
- `decks.pages.scrollbar`: `/decks` and `/decks/templates` draw an 8 px scrollbar where the row
  wants none. Lane 5.
- `templates.gallery.page`: File > New > From template gallery opened no tab within 20 s. Lane 4
  (the menu) or 5 (the page); not read further.

`pnpm exec tsc -b` passed on the merged head. `pnpm test` ran 731 files, 7,260 tests passed and
2 failed, `editor-shell-render.test.tsx` (a keyboard row at 1,069 ms) and `memory-restart.test.ts`
(5,307 ms); both passed when run alone, at a load average near 100 during the full run. On 4375
`/api/agent`, `/llms.txt` and `/llms-full.txt` answered 200, `/openapi.json` was byte identical to
`packages/agent/generated/openapi.json`, and an MCP `initialize` on `/mcp?deck=gt-brand` answered
200 (`?deck=fixture` answers 404 on a tmp store, which holds no fixture deck). No file under
`packages/chrome` changed, so the tooltip audit was not run. The brand lint read 0 open
findings, `prettier --check` passed on every changed file, and `check-client-bundle.mjs` and
`check.mjs --greps` passed on the build.

## Not done here

- Placeholders for the routes whose page holds `fallback={null}` (`/deck`, `/embed`, `/print`,
  `/try`): those page files belong to lane 6 (and `/try` to no lane), and their G5 rows pass at
  1440 and 730. `/deck` at 390 reads 0.0004, lane 6's row.
- The `/decks` shell (D1, and G3's `home->decks`, `decks->trash` and `trash->decks`): the page
  awaits `io()` outside a boundary and sets `instant = false`, so a navigation waits for the
  server render. Lane 5 was asked to render the app bar, the search, the start band and the list
  frame with no request read outside Suspense and to put the list behind a boundary with card
  sized placeholders.

## Requests to other lanes

- Lane 4: `flex: 0 0 auto` on `.ts-title-home` (done, a0a02dbb4); the presence question
  (answered: the room and presence stop on hide); the warm click's module evaluation above.
- Lane 5: the `/decks`, `/decks/trash` and `/decks/templates` app bar mark at the editor's box;
  the static shell (no request read outside a boundary, the list behind one with card sized
  placeholders, `instant = false` removed; done on its branch as 166cd0a41); `ProductLink` for the
  card links and the start band; the image wait of a React view transition for D3.
- For lane 5's D3: `apps/studio/src/page-parts/view-transition-names.ts` exports
  `deckStageTransitionName(deckId)` (`ts-deck-` and the id with every character outside
  `[A-Za-z0-9_-]` replaced by `_`) and `DECK_MORPH_CLASS` (`ts-deck-morph`), and
  `view-transitions.css` runs that class's group, old and new images on `--pt-dur-view` and
  `--pt-ease`. The card and the stage wrap their picture in
  `<ViewTransition name={deckStageTransitionName(id)} share={DECK_MORPH_CLASS} default="none">`.
- Lane 1: G10 to count a route's own scripts apart from prefetched ones (done in d783d9b94); the
  Next runtime floor of about 472 KB against the 400 KB `/decks` target.
- Lanes 6 and 7: `ProductLink` is available for their `next/link` users; it adds the static page
  anchors and nothing else, so `next/link` stays correct where a link never reaches `pages/`.

The probes in `docs/rebuild/lane-3/probes/` run with `node <file> <origin>` from the repository
root, with `TURBOSLIDE_CHROME` naming the Chrome for Testing binary.
