# Contracts between builders that the scripts assume

Moved from `AGENTS.md` on 2026-12-10.

- `turboslide render --out <dir> --json` writes `<dir>/render.json` as `RenderRecord[]` (SPEC 4.2)
  whose `image` is the PNG path, relative to `<dir>` or absolute, and names the files
  `<nn>-<slideId>-<theme>.png` (SPEC 7.2). `compare-to-shoot.mjs` reads the records first and
  falls back to the file names.
- Slide numbering is `deck.json` `sections[].slideIds` flattened, `n = index + 1` (SPEC 4.2).
- `decks/gt-brand/import-report.json` has one row per slide with the slide `id` and an `html`
  field that is `null` or `{ reason }` when an escape block was needed; `htmlBlocks` at the top
  level is the count. `scripts/lib/import-report.mjs` documents the other shapes it accepts.
- `turboslide import --json` prints `{ slides, sections, htmlBlocks, ... }` on stdout (the
  acceptance asserts 95, 8 and 7: the seven speed mark slides stay html blocks until the importer
  maps an inline `<svg>` to a typed block).
- `apps/studio` keeps a route that calls a server function returning
  `TURBOSLIDE_SERVER_ONLY_MARKER_7f3a` (today `src/server/health.ts` from `routes/index.tsx`);
  `scripts/check-client-bundle.mjs` fails when the marker is missing from `dist/server` or present
  in `dist/client`, or when a Solid or devtools chunk lands in the server output.
- The root `tsr.config.json` exists so that the literal acceptance line
  `pnpm exec tsr generate --config apps/studio/tsr.config.json` works from the repo root: the
  `tsr` CLI has no `--config` flag (yargs ignores it) and reads `tsr.config.json` from the working
  directory, so the root copy points at `apps/studio/src/routes`. The app's own `tsr.config.json`
  is read by the Vite plugin. Both produce the same route list; since round three the Start Vite
  plugin appends a `declare module '@tanstack/react-start'` `Register` block (ten lines) that the
  CLI does not write, so the two copies differ by that block alone and `tsc -b` passes with either
  (round four, `build-4/b3.md` finding 5).
- `pnpm generate:contracts` runs `packages/agent/src/generate/main.ts` with Node's type stripping;
  it must write every generated file deterministically so `git diff --exit-code` passes. From M4
  the outputs include `packages/agent/generated/llms.txt` and `llms-full.txt`; from M5
  `packages/schema/src/rules.json` (the rule ids in table order) and
  `packages/lint/fixtures/index.json` (per rule: the fixture deck slides the static layer raises
  it on and the test files under `packages/lint/src` that name it; `null` for a rule with
  neither, which `packages/agent/src/__tests__/fixtures.test.ts` and the last M5 acceptance line
  refuse). A new rule therefore needs a planted slide in `packages/lint/src/fixtures/deck.ts` or
  a test naming it before the chain passes. Step 3 of `scripts/check.mjs` diffs both files.
- `GET /api/agent` keeps `actions` as the window API's action list (the M3 window-api spec compares
  it with `describe().actions` in the page); the manifest's grouped ids are `actionsByGroup`.
- A deck bundle is one zip holding `manifest.json` and `decks/<id>/...` in the layout of SPEC 4.1
  (`@turboslide/store/pack`, `unpack`, `zip`); `GET /api/decks/:deckId/bundle` and
  `POST /api/decks/bundle` move it hosted, with the bearer or a ticket from the `bundle.ts` server
  functions, and a bundle over a function's 4.5 MB body cap travels by a stored Blob copy
  (`docs/deck-transfer.md`).
- `apps/studio` depends on `@turboslide/cli` (its `./store-actions` export, so the HTTP and MCP
  writes run the CLI's store actions) and on `@turboslide/mcp`; the render worker already depended
  on the CLI the same way. Since round two the window transport runs the same store actions too:
  every `on(...)` handler of the editor's controller (`apps/studio/src/editor/controller.tsx`; the
  edit route file until round four's merge 1) is the store action over the editor's store, so one
  implementation serves the four transports (SPEC 7.1).
- The canvas model of round two (gslides-parity SPEC-2 section 1): every slide is a canvas. A
  canvas write (`block.set /pos`, `block.move` with `z`, a positioned `block.insert`, the arrange,
  rotate, flip, group, crop and duplicate actions, `slide.toCanvas`, `slide.setLayout` to
  freeform, `diagram.insert`) on a slide that is not on the freeform layout converts it first,
  losslessly, through `toCanvas` of `@turboslide/schema/canvas` over the boxes one DOM function
  measures: `measureCanvasBoxes` of `@turboslide/render/measure-dom` on a 1x sheet with the prompts
  drawn, after `awaitSheetReady`, relative to the `.ts-stage` element, at 1/64 px. The editor
  evaluates it on a hidden sheet in the current theme (`@turboslide/viewer/canvas-measure`,
  bound as the store actions' `measureCanvas` and `measureFit` on the window transport); the CLI
  and the MCP server evaluate it on a headless page (`apps/cli/src/deps/canvas.ts`); the hosted
  studio's `/api/actions` runs the read only `turboslide slide measure <ids> --deck <dir> --json`
  through the render worker (its CLI child process, or the worker's `measure` job over
  `TURBOSLIDE_WORKER_URL`; `apps/studio/src/server/measure.ts`). The `pos` every transport writes
  are identical in Chromium (SPEC-2 0.104); the five GT slides with a code panel measure one pixel
  differently between the themes (b2.md decision 2), so a conversion made in dark and viewed in
  light, or the reverse, differs by that pixel there. `scripts/canvas-fidelity.mjs` (check step 24)
  converts every slide of the GT deck and the templates and compares the two renders per theme,
  measuring in the theme it compares.
- A route module of `apps/studio` may import a `src/server/*.ts` module only when everything the
  module exports is a server function wrapper or a pure helper with no worker, headless or `node:`
  import: TanStack Start's client transform strips a server function's handler and the imports
  only the handler used, but a plain exported function keeps its imports alive in the browser
  graph. Merge 1 of round two put `measureSlidesThroughWorker` (which reaches
  `@turboslide/render-worker/cli` and `node:child_process`) in `server/render.ts`, a module the
  edit route imports for `renderSlideImages`, and no editor page booted on any dev server or on the
  preview until merge 2 moved it to `server/measure.ts`, imported by `server/actions.ts` alone.
  `scripts/check-client-bundle.mjs` (step 6) fails on `node:fs`, `node:path`, `node:zlib` and
  `node:child_process` in a client chunk, but only the dev server shows the module graph a build
  tree shakes, so a boot probe of `/new` on a dev server is part of every merge.

- The round three seams (gslides-parity SPEC-3; MILESTONES-3 "The seams every builder types
  against"), as merge 1 installed them:
  - `@turboslide/schema/{comments,access,transform,blocks/dither}` are subpath exports.
    `Author.principalId?`, `text.splice` and `text.mark` in `MUTATION_OPS` with exact inverses,
    `PictureDither` on `picture` and `shot`, `Asset.variants`, `HtmlBlock.htmlSanitized?`, the 64
    GS3 action ids in `ACTION_IDS` (169) with the milestone `GS3` and the six new action groups;
    `transformSplice`, `transformMark`, `transformMutation` and `transformAgainst` throw
    `NotImplementedError` until B1's day 3.
  - `@turboslide/realtime/{channel,protocol,keys,memory,blob,coalesce,admission,select}` (the
    `client/*` exports name B2's day 4 files). No `node:` import anywhere in the package. The
    redis tier and its `ioredis` client left in hardening HR-C#8.
  - `@turboslide/identity/{ids,labels,hues,names,access,resolve,marks,principal,sha256,index}`,
    browser safe. `decide(record, ctx, capability, options?)` is the matrix of SPEC-3 6.2 with its
    cell by cell test; `readPrincipal(request, secret)` lives in
    `apps/studio/src/server/auth/session.ts`.
  - `DeckStore.putAsset(relative, bytes, contentType?)` and `removeAsset(relative)` on
    `@turboslide/store/store` for the file, tmp and blob backends: nothing under `assets/` is ever
    overwritten (`AssetExistsError`; identical bytes are idempotent) and names carry the digest
    (`digestAssetName`, `assetDigest` of `@turboslide/store/file-store`). `VersionRecord.ops?`;
    `access.json` is not mirrored and `comments/` travels with the records.
  - `authorize(ctx, deckId, capability)` in `apps/studio/src/server/authorize.ts`, shadow by
    default; `SERVER_SIDE_WINDOW_ACTIONS` carries the ids of SPEC-3 11.3 and the dispatcher
    answers `NotImplementedError` 501 for a landed id without a handler; `TURBOSLIDE_TRUST_PROXY`
    decides whether a forwarded host is believed.
  - The renderer's DOM: `.picture[data-dither][data-dither-key][data-dither-state]`,
    `canvas.picture-dither` in live renders only, `img[width][height]` on every emitted image,
    `iframe.ts-x-frame` behind `RenderOptions.htmlFrame`, and the collaborator classes and
    geometry of `@turboslide/render/collab` (`COLLAB_CLASSES`, `COLLAB_GEOMETRY`).
    `@turboslide/render/{collab,dither-key,blocks/dither-attrs,blocks/html-frame,blocks/img-size}`
    are exports; `@turboslide/materials` and `@turboslide/chrome` depend on `@turboslide/render`
    directly.
  - The chrome contract: `EditorShellInput` gains `presence`, `comments`, `inbox`, `access`,
    `account`, `sync`, `role`, `capabilities` and `mode`; `MenuRole` is the schema's `Role` plus
    `none`, `MenuCapability` is the schema's `Capability`, `MenuActionId` is `ActionId` again,
    `PictureDitherLike` is `PictureDither` and `MarkSpecLike` is `MarkSpec` (the names kept). The
    model loads under plain Node for the parity audit. The theme sprite carries Heroicons `bell`
    and `inbox` (70 symbols; `ICON_NAMES` agrees).
  - `apps/studio`'s unit tests run under vitest (`apps/studio/vitest.config.ts`, `src/**/*.test.ts`)
    and in the root `pnpm test`; `apps/studio/e2e/*.spec.ts` stay Playwright's. Every package has a
    `vitest.config.ts`, so `cd <package> && ../../node_modules/.bin/vitest run` runs it alone.
  - Merge 2 (`docs/gslides-parity/build-3/integrator.md` section 8): the studio's deck dispatcher
    (`apps/studio/src/server/actions.ts` `deckDispatcher(deckId, { request? })`) composes the
    round in a fixed order, the later registration of an id winning: the readers, the CLI's store
    actions (`picture.dither`, `version.diff` included), the deck folder actions, the hosted
    collection actions and `slide.import`, B1's record actions (`@turboslide/cli/record-actions`
    over the studio's store with the access record read and written through
    `hostedAccessHooks` of `server/access.ts`, `RecordDeps.access`), B2's stream path for the
    twelve comment ids (`commentCallerFor` then `runCommentAction`) and the inbox for the three
    notification ids, `admin.migrateStorage`, B3's account and admin ids with the request's
    identity (`auth/actions.ts`), the materials package's `asset.*`, `material.*` and
    `picture.materialize` (the dither pipeline), the worker actions and `admin.flag`. The two
    background writes stay the record actions' (one write per call; the file, url and upload
    forms through `asset.add`), on the CLI too (`apps/cli/src/dispatch.ts` forwards
    `picture.materialize` alone to the materials package). The caller of the record, comment,
    notification and account actions is the request's identity (B3's `requestIdentity`), never
    the body; a cookieless request the localhost rule admits (curl, `--to` on a dev server, an MCP
    client) is the checkout holder `agent:localhost` on both identity paths (`server/actions.ts`
    `callerFactsFor`, `server/room.ts` `requestIdentity`), so a walk sees one caller. The access
    record lives at `decks/<id>/.turboslide/access.json` on a checkout (the CLI, the access store
    and `authorize()` agree) and in the access store hosted; `bindAuthorize({ loadRecord })`,
    `bindIdentityHooks({ findShareLink, deckIndex })` and the one limiter's bind run once per
    server process from `apps/studio/src/start.ts` (`bindServerSeams`). `/api/share/<id>/<action>`
    dispatches the same handlers. The CSRF filter passes a bearer on the three room routes and GET
    on `/device` and `/api/auth/magic-link/verify`; `playwright.config.ts` and `scripts/check.mjs`
    start their servers with `TURBOSLIDE_LOCAL_OPEN=1` and `TURBOSLIDE_AUTH_RATE_LIMIT=off`.

- The round four seams (gslides-parity SPEC-4; MILESTONES-4 "The seams every builder types
  against"; the orchestrator's rulings above SPEC-4 where they differ), as merge 1 installed them:
  - The brand module: `@turboslide/theme/brand` (`packages/theme/src/brand.ts`, framework free,
    `bayer8` from `@turboslide/effects/bayer`) is the one geometry source (SPEC-4 0.10):
    `BRAND_TOKENS` and `BRAND_TOKENS_NARROW`, `WINDOW`, `FIELD_END`, `isBody`, `windowDistance`,
    `field`, `markBits(N)`, `litCount`, `markPath(unit = 2)`, `cellRects`, `markGrid(sizePx)`,
    `markSvg`, `markBlocks`, `CELL_THRESHOLD_PX = 64`, the tile data (`TILE_SIZES`, `solidWindow`,
    `tileMarkPath`), the WCAG helpers and `SELECTION_COLORS`. `TurboslideMark.tsx`,
    `scripts/build-brand.ts` and the CLI banner import it, and nothing else computes the mark's
    bits or path, so the tab icon, the title row, the README, the card and the terminal draw one
    form. `@turboslide/theme/brand/site` is `SITE` (`description`, `imageAlt`,
    `origin(requestOrigin?)`, `themeColor`, `icons`, `twins`, `card`, `manifest`, `robots`) and
    `/home` reads the twins and the brand paths from it. `@turboslide/chrome/brand.css` carries the
    eleven `--ts-` identity tokens on `:root`, the 760 px block, the two `::view-transition-*`
    rules of 0.40 and the lockup and Not found classes; `__root.tsx` loads it after `tokens.css`
    for every route, so no route sheet declares a `--ts-` identity token (`grep -cE --
'--ts-(cell|mark|h1|h2|h3|lead|body|small|figure|rail|plate)\b' apps/studio/src/styles.css`
    is 0; round three's `--ts-` presence tokens stay).
  - The chrome components (B1): `TurboslideMark({ size, tile? })` (the solid path under 64 px, the
    cells of `markBits` from 64 px, `currentColor`, `crispEdges`; `role="img"`
    `aria-label="Turboslide"` alone and `aria-hidden` inside a labelled link),
    `AppBarBrand({ linkComponent?, homeTo = '/decks', aboutTo = '/home' })` (the mark as
    `appbar.home`, the word as `appbar.about`), `EmptyFigure({ title, sentence, action?, figure,
mark? })`, `TitleHomeLink` (`title.home`), and `Progress` with the deck's ramp masked on the
    fill's leading sixteen cells (`shiftOf`, `rampEdgeMask`). The `linkComponent` seam (SPEC-4
    0.16): `EditorShellInput.linkComponent?: LinkComponent` (`editor-shell.ts` `LinkSlotProps`:
    `{ to, preload?: 'intent', className?, children }` plus the anchor attributes) is the router's
    `Link` wrapped by the studio, so the chrome stays router free and a click on the title row's
    mark is a same document transition; a plain anchor when absent. B3 fills it in `EditorRoot`
    and mounts `AppBarBrand` on `/decks` (b1.md R5). `Thumb.capture?: 'never' | 'when-available'`
    is typed at merge 1 so `Sidebar` compiles against the seam; the behaviour is B4's day 2.
  - The selection colour (the orchestrator's ruling 1 over SPEC-4 0.3 and 0.9; Kevin's directive
    that the canvas boxes turn blue): `--pt-select` (`#1a73e8` light, `#3d86f0` dark) and
    `--pt-guide` (`#d6336c`, `#f0397a`) are the only additions to `packages/chrome/src/tokens.css`,
    and the acceptance gate `git diff --exit-code packages/chrome/src/tokens.css` reads "differs
    from `BASE` by that block only". The readers are the canvas selection ring, the eight handles
    and the rotation handle, the marquee, the hover outline, the crop frame, the group box and
    the selection chip (`Overlay.css`, `Marquee.css`) and the snap guides (`Guides.css`); the
    chrome lint's `select` and `guides` scopes (`packages/lint/src/chrome.ts`,
    `TURBOSLIDE_CHROME.select` and `.guides`, `SHELL_CHROME.tokens.select` and `.guide`) are the
    allow list, and a border or an outline in either colour anywhere else is a finding. Each
    value holds 3:1 against both the paper and the ink of its appearance (`brand.ts`
    `SELECTION_COLORS`, pinned in `brand.test.ts`), so a ring reads on a white slide and on a
    dark photograph. The remote collaborator outlines keep the six hues; the exports, the deck
    content, the menus, `/home`, the card and the README stay paper and ink.
  - The editor split (SPEC-4 0.44, PP 7 row 1; B3's day 1): `apps/studio/src/routes/edit.$deckId.tsx`
    is the route alone (`Route` with the skeleton and `EditMissing`, `EditPage`; 89 lines),
    `routes/-edit-search.ts` holds `validateEditSearch` (a dash prefixed file is not a route),
    `apps/studio/src/editor/controller.tsx` holds `createEditorController` with the hotfix's write
    path (`reportedRevision()`, `checkBase`, the room client wiring, `adoptExternal`, the `on(...)`
    table) and `toViewerDeck`, `editor/EditorRoot.tsx` holds `EditorRoot`, the stage and the
    banners with the two `recordDeckOpened` call sites, and `editor/shell-bridge.tsx` the shell
    glue; `new.tsx` imports `EditorRoot` directly. The import direction is route to `EditorRoot`
    to the controller and the shell bridge, never back into the page. Every unit moved verbatim
    (82 of 82; b3.md 1.1), so the route's reference module no longer carries the editor.
    `scripts/check.mjs` `INNER_HTML_ALLOW` names `editor/EditorRoot.tsx` for the sprite mount.
  - `import()` (SPEC-4 0.44): this file carries no rule against dynamic import. In the browser
    graph it is allowed in three places and nowhere else, all landed at merge 2 (B4's day 4;
    b4.md R13): `packages/viewer/src/MaterialMount.tsx` (`@turboslide/materials/mount` on the
    first `[data-recipe]` root), `packages/chrome/src/EditorShell.tsx` through `lib/lazyDialog.ts`
    (the 26 dialogs, `DiagramPanel`, `EditHtmlPanel` and `ShortcutsDialog` on first open under
    `Suspense`, preloaded when a menu first opens) and `packages/chrome/src/SourceDrawer.tsx`
    (CodeMirror through `source/editor` on the first open). SPEC-4's fourth place, the one `marked`
    importer in `packages/render`, does not exist: no `marked` is in the tree, so that diet row is
    void. Everywhere else the client code under `apps/studio/src/{routes,editor,components}`,
    `packages/chrome/src` and `packages/viewer/src` has none (the two `import('./x').Type` forms
    in `editor-shell.ts` and `editor-shell-context.ts` are type positions). The router's
    `lazyRouteComponent` importers are the Start plugin's, and the `import()` calls inside server
    function handlers (`apps/studio/src/server/*.ts`, `start.ts`) and the Node only packages are
    the server's, keeping those imports out of the client graph.
  - Static pages (docs/SITE.md D13; 2026-11-05): `/home`'s server render loads no client router,
    React or app module, only its own script, `apps/studio/src/components/site/home-entry.ts`,
    named in `PAGE_SCRIPTS` of `routes/__root.tsx` and bundled alone through Vite's `?worker&url`
    (a page script, not a worker, and no `import()`). It attaches the page's behaviours through
    the framework free modules the components call on mount, so `/home` reached by a client
    navigation behaves the same. Its graph imports no React, router, `.tsx` or stylesheet
    (`components/site/graph.test.ts`), which is why the chrome's tooltip manager (`tip.ts`), its
    top layer manager (`top-layer.ts`) and the viewer's document theme (`theme-state.ts`) are
    modules of their own; `Tooltip.tsx`, `Layer.ts` and `theme.ts` keep the React parts and
    re-export the moved names.
  - The studio side of the seams as merge 2 installed them (B3's days 2 to 5, b3.md R10):
    `apps/studio/src/routes/-link-slot.tsx` `RouterLinkSlot` is the router's `Link` as the
    chrome's `LinkComponent` slot (`EditorRoot` fills `linkComponent` with it, `AppBarBrand` on
    `/decks` and `/decks/trash` takes it); `decks.index.tsx` exports `useStreamedList(promise)`
    (one mounted list that suspends on the first promise and takes later ones through an effect;
    the loaders return the store listing unawaited so the shell and the Recent row render at
    first byte); the Recent row is a cookie mirror `ts-recent` of the `localStorage` record scoped
    to `Path=/decks` and pruned to twelve entries (`routes/-recent.ts`); `getDeck` and
    `getDeckSlides` are GET server functions whose RPC answer carries `public, s-maxage=60,
stale-while-revalidate=3600` only for the public shape of an open or published deck at the
    named revision (`private, no-store` otherwise, never on the document); the You need access
    page is `routes/-access-page.tsx` `AccessPage({ deckId })` over
    `@turboslide/chrome/YouNeedAccess`, mounted as the `notFoundComponent` of the deck, edit,
    present and print routes (the print route's line is the integrator's on b3.md R7); the
    presenter is its own chunk (`components/PresenterPage.tsx`, imported inside `component`, so
    `scripts/check.mjs` `INNER_HTML_ALLOW` names it and not the route file). The shell driver's
    default `readySelector` and the chrome lint's roots carry `.ts-site` (the root of `/home`,
    `/docs` and the site pages since docs/SITE.md D7, in place of b2.md R1's `.ts-product`) and
    `.ts-notfound`.
  - `turboslide --version` (SPEC-4 0.17; B1's day 3): a flag parsed in `apps/cli/src/cli.ts`
    before the command table and handled by `apps/cli/src/commands/banner.ts`; it prints
    `markBlocks(8)` from the brand module beside the word, the version, the hosted address, the
    action count and `effects backend: <describeBackends().selected>`, with no colour so
    `NO_COLOR` changes nothing, and `turboslide info` prints the same header before the deck
    facts. `apps/cli/src/commands/version.ts` stays the `version save|list|restore` command.
  - The head (SPEC-4 1.6; B1's day 1): `__root.tsx` carries the description, `application-name`,
    `apple-mobile-web-app-title`, the `og:*` and `twitter:*` set with the static card at
    `SITE.origin()` (which reads `TURBOSLIDE_PUBLIC_ORIGIN`, else the production origin),
    `/favicon.ico` with `sizes="32x32"` before `/icon.svg`, the touch icon, the manifest and one
    `theme-color` that a boot script after `<HeadContent />` sets to the stamped theme's paper;
    `NOINDEX_ROUTES` carries `/edit/$deckId`. `NotFound` is an `EmptyFigure` with the 64 px mark
    and three tooltipped buttons (`notfound.new`, `notfound.decks`, `notfound.about`). The icon
    set under `apps/studio/public/` (`icon.svg`, `favicon.ico` with three entries at 16, 32 and
    48, `apple-touch-icon.png`, `manifest.webmanifest`, `robots.txt`, `icons/*.png`) is written by
    `node scripts/build-brand.ts` and checked byte for byte against `brand-manifest.json` by
    check step 29; edit the generator, never a generated file.
