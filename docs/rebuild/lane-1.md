# Lane 1: the move to Next.js 16.5

The notes of lane 1 of `docs/REBUILD.md` (section 6): what was found, decided and measured, in
order.

## The deploy guard (decision 6)

Read on 2026-12-11 with Kevin's approval (`~/.config/turboslide/gt-follow.sh`, 799 lines; its
env files were not opened). The guard builds nothing locally. It deploys with
`vercel deploy --archive=tgz` from the root of `~/repos/Turboslide-vector` (lines 528 and 615),
so Vercel builds whatever `apps/studio/vercel.json` says. The guard depends on these parts of the
tree, and the move keeps each:

- `apps/studio/vercel.json` as the build's instructions (lane 1 sets `"framework": "nextjs"` and
  the build command);
- `scripts/hosted-smoke.mjs --base <origin> --token-env TURBOSLIDE_TOKEN` (line 328) and
  `scripts/probes/core-gate.mjs --base --only --out --matrix` (line 383), by their flags;
- `scripts/hosting/production.json`, `scripts/hosting/worker-hash.mjs` and
  `scripts/hosting/d1-export.mjs`;
- `/api/agent` reporting `TURBOSLIDE_BUILD_COMMIT` (line 526);
- the docs only rule: every changed path under `docs/`, a markdown file or `README.md`.

So the guard needs no change for Next, and no `gt-follow.sh.new` is staged. The one thing to
confirm on lane 1's single preview is that the Vercel project carries no output directory
override that would fight the `nextjs` framework preset.

## The spike (docs/REBUILD.md section 8)

Run on 2026-12-11 in `apps/next-spike` (throwaway, deleted when lane 1 starts the port) on
Next.js 16.5.1 with Turbopack, `cacheComponents` and `partialPrefetching` on, built with
`next build` and served by `next start` on port 4372. Every browser row below ran in
Chromium, Firefox and WebKit through Playwright's installed builds, one page at a time under
`.turboslide/e2e.lock`.

| Proof                                          | Result | What was measured                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Turbopack builds the editor, viewer, chrome | Holds  | A server component reads `decks/gt-brand` with the store and renders slide 1 of 85 with the renderer; a client component imports `ViewerShell` (which mounts the editor shell), `Stage` and the window registry from source. One fix: `packages/render/src/sanitize/html.ts` adds `turbopackIgnore` beside `@vite-ignore` on the two server-only imports, because Turbopack followed the variable specifiers into jsdom in the client graph. |
| 2. The dither worker and the wasm glue load    | Holds  | `new Worker(new URL('../../workers/probe.worker.ts', import.meta.url), { type: 'module' })` imports `ditherGray` and the native crate's glue, and `wasmInit()` answers with 18 exports in all three browsers.                                                                                                                                                                                                                                |
| 3. `/home` with no framework runtime           | Holds  | Not as the plan wrote it: a route handler cannot set `dynamic` under `cacheComponents` and App Router code may not import `react-dom/server`. A Pages Router page with `export const config: PageConfig = { unstable_runtimeJS: false }` prerenders to 424 bytes of HTML whose only script is the page's own file. The four static pages live under `pages/`, with their stylesheet imported in `pages/_app.tsx`.                            |
| 4. Static shells keep today's script policy    | Fails  | Section below. Decision 7 applies: the plan stops here for Kevin.                                                                                                                                                                                                                                                                                                                                                                            |
| 5. A missing deck answers 404 before any shell | Holds  | `NextResponse.rewrite(url, { status: 404 })` drops the status (measured 200). The proxy instead fetches the static access page and returns its body with status 404 and `private, no-store`; the page hydrates.                                                                                                                                                                                                                              |
| 6. fumadocs builds on Next                     | Holds  | `createMDX({ index: false, macro: { include: ['*.ts'] } })` with the studio's `mdxOptions`; a pattern with a slash never matched under a Turbopack root at the repository root, and the rule's content condition limits it to files that import `fumadocs-mdx/macro`. 35 docs pages prerender once the pages get their MDX components.                                                                                                       |

### Proof 4: the script policy

Today's documents carry `script-src 'self' 'nonce-<n>' 'strict-dynamic' 'wasm-unsafe-eval'`,
with a nonce per request on dynamic pages and one nonce per build on the prerendered ones
(`apps/studio/src/server/headers.ts` `buildCsp`, `staticPageCsp`). Measured on the spike:

- A static page (`/`, the docs, `/access`) is served from the prerender with six to eleven
  inline scripts and no nonce, whatever the request carries.
- A partial prerender (`/viewer`, `/gated/[deckId]`) under a request nonce: Next puts the nonce
  on the inline scripts it streams after the shell, but not on the shell's prerendered
  `<script src>` tags or its first inline script, and `'strict-dynamic'` refuses them. No page
  hydrates.
- The experimental SRI build with `script-src 'self'` (the Next guide's form): every inline
  script is refused. No page hydrates.
- `'strict-dynamic'` with the nonce plus build-time hashes of each shell's inline scripts and
  the integrity values of its chunks: all three browsers admit everything hashed, and refuse
  only the client component chunks Next writes without an integrity value (2 on `/`, 18 on
  `/viewer`). The SRI manifest holds those values; React's flight client writes every such
  chunk with `integrity: void 0` (`next/dist/compiled/react-server-dom-turbopack`,
  `prepareDestinationWithChunks`).
- `'self'` with the nonce plus the same hashes and no `'strict-dynamic'`: all 15 loads (five
  pages, three browsers) hydrate, and the dither worker runs. The one console line is
  Firefox's note on a caught `eval` probe on `/viewer`.

The three ways forward, for Kevin:

1. Drop `'strict-dynamic'`: `'self'`, a nonce per request and a hash list per route written
   after `next build`. Measured to work everywhere. Any script file this origin serves may run
   if HTML is ever injected; the origin serves no user script (assets live on the Blob host
   and every answer carries `nosniff`). Static pages trade today's build-wide nonce for exact
   hashes.
2. Keep `'strict-dynamic'` and give up static shells: Cache Components off, every document
   rendered per request with a nonce on every script (Next's documented setup; not run in the
   spike). Lane 3's static shells and partial prefetching go with it, and every document load
   costs a server render.
3. Keep `'strict-dynamic'` with the hash list and patch the flight client so client component
   chunks carry their integrity values from the manifest: a `pnpm patch` on Next's compiled
   React, re-applied and re-proved on every Next upgrade until upstream writes the value.

### Kevin's choice

On 2026-12-14 Kevin chose the first way ("Drop strict-dynamic"). Every document carries
`script-src 'self' 'nonce-<per request>' <hashes> 'wasm-unsafe-eval'`: `proxy.ts` mints the nonce
and sets the policy on the request and on the response, and a step after `next build` writes the
hash sources of each prerendered shell into a manifest the proxy reads by route. The rest of
`buildCsp` stays as it is. `docs/REBUILD.md` 4.3 item 13 and section 9 item 7 record it.

## The port

The port follows `docs/rebuild/lane-1-port.md`. What the first builds found, in order:

- Turbopack refuses a directory URL (`new URL('../', import.meta.url)`) as a module it cannot
  resolve. The four in the server graph (`packages/fonts/src/catalog-node.ts`, `export.ts`,
  `packages/agent/src/generate/contracts.ts`, `fixtures.ts`) carry `/* turbopackIgnore: true */`,
  which leaves the expression as written.
- The `?raw` rule of `next.config.ts` applies to a relative path and not to a request that goes
  through a package's `exports`, so `server/contracts.ts` imports the four generated contracts by
  relative path.
- The editor runs the CLI's store actions in the page, and they reach `@turboslide/lint/run`,
  whose rendered layer reads screenshots through `node:fs`, `node:path` and `node:zlib` from the
  CLI alone. Vite shimmed them in the browser; Turbopack refuses the chunk. A browser alias to an
  empty module fixed the build at first, but Next still gave the page its own polyfills for
  `path` and `zlib`, and browserify-zlib carries the `assert` polyfill, whose `util` dependency
  evaluates `Function("return function*() {}")`; the script policy refused it on `/try`, `/new`
  and `/edit` (lane 7's finding). The rendered layer now loads the three through
  `process.getBuiltinModule` when a rule reads a screenshot (`packages/lint/src/rendered/bitmap.ts`,
  `png.ts`), so the client graph names no built-in and the alias is gone.
- `src/pages/` puts Next's compat navigation types in `next-env.d.ts`, which type `usePathname`,
  `useSearchParams` and `useParams` as nullable. The App Router callers read them through
  `src/page-parts/navigation.ts` (`usePath`, `useSearch`, `useDeckId`), whose fallbacks exist for
  the types alone. The four site pages type `config` as `PageConfig`, which Next's own type check
  of `.next/types/validator.ts` requires.
- Cache Components prerenders a dynamic route's shell without its address, so a client component
  that reads the address outside a `<Suspense>` stops the build (`CLIENT_HOOK_DYNAMIC`). The root
  layout's `RootEffects` draws nothing and sits in a `<Suspense fallback={null}>`.
- A promise a server component passes to a client component arrives as React's flight thenable:
  its `then` returns nothing and it has no `catch`. `/decks` chained `.then().catch()` on its
  listing and showed its error page in the browser. The three chains in
  `page-parts/decks-page.tsx` (the restore poll, `useStreamedList`, `KeptStoreList`) start from
  `Promise.resolve` of the thenable; `/decks/trash` goes through the same hook.
- A route file may export only the handlers and the route options. `titledFileName` moved from
  the bundle route to `server/export-sync.ts`; four other exports nobody imported lost `export`,
  and `mcpSessions`, which nothing called, was deleted.

## Open for the hosting lane

The ship of lane 1 needs these settled on its one preview, with Kevin's yes for the preview:

1. `.next/csp-shells.json`, the hash list `proxy.ts` reads, is written after `next build`, so
   the file tracer never sees it and `outputFileTracingIncludes` cannot name it. On Vercel the
   proxy may not find it and static pages would lose their hashes. The fix is to write the list
   into a module the proxy imports, or to read it from the static output.
2. A missing deck answers 404 with the page's own body, fetched by the proxy from its own origin
   with `x-turboslide-gate: 1`. Vercel Authentication on a preview may refuse that fetch.
3. The proxy's bundle carries the server graph (`server/next/seams.ts` reaches the store, the CLI's
   store actions and the materials). It runs on the Node runtime, so it works, but its cold start
   and its size are measured on the preview before the ship.
4. The gate reads the deck's revision and does not consult the trash, so a trashed deck streams a
   200 page that then renders Not found.
5. Turbopack warns that 27 dynamic file reads (`existsSync(path)` with a computed path in the
   render worker, the export package, the store and the studio's tokens and links) make the
   tracer include the whole project. Each function's traced size is read by step 30 against
   Vercel's 250 MB cap.

Items 1 and 2 failed on the held preview of `bdcd4f3b5` and are fixed (section "The held
preview" below).

## Step 30

`docs/REBUILD.md` section 6 names `vercel build` for step 30. It needs the project's settings
from a credentialed `vercel pull`, which no check step may run, so `scripts/check-vercel-output.mjs`
reads the `.next` folder that `next build` wrote. Every row Vercel would derive comes from the
same files: the header rules and redirects of `routes-manifest.json`, the proxy's matcher, the
public files, the prerendered documents, `csp-shells.json`, and each route's `.nft.json` trace
with Next's server runtime, summed against the 250 MB cap. The Nitro rows (the compiled route
list, the single nonce of HR-W#3b, the links inside a function) are gone with Nitro; decision 7
replaces the single nonce with two rows: every shell's inline scripts are admitted by the shell's
own entry, and no shell carries a nonce fixed at build.

The first green build traced 394 MB per route. Three causes, each fixed in `next.config.ts` or
the catalog:

- Turbopack adds an `outputFileTracingIncludes` glob after it applies the excludes, and a glob
  that matches a folder brings the whole folder. `../../decks/gt-brand/**/*` and then
  `../../decks/gt-brand/*` both carried the 34 MB assets folder, which the exclude could not
  remove. The seed include now names `decks/gt-brand/*.json`, `slides/` and `versions/`.
- The 27 dynamic file reads make Turbopack trace the whole app folder, which held the Vite and
  Nitro outputs of the old app (112 MB in `.output`) and the specs. They are excluded by name.
- Next 16.5.1 requires `sharp` ^0.35.6 and the catalog pinned 0.35.5, so every function carried
  two copies of sharp and libvips (17 MB each). The catalog moved to 0.35.6, the copy Next
  installs.

Step 6's rule against webp data URLs in a client chunk (HR-PC#3) counts Next's blur placeholders
apart: a static image import carries an 8 px webp in `blurDataURL`, a few hundred bytes, while the
shader stills are 371 files under `static/media`.

## The unit tests and the browser pass of 2026-12-14

The full `pnpm test` run reported 4 failures in 7,219 tests. None came from the port's code:

- `src/server/auth/links.test.ts`: the tests run on a fixed clock of 2026-09-13 and the principal
  record lives 90 days, so from 2026-12-12 the memory store's key expiry, which reads the real
  clock, dropped records the tests had just written. The cause is the date, not the port. The
  test's memory store now takes the test clock (`memoryPrincipalStore(() => NOW.getTime())`).
- `src/try/TryPage.test.ts`: the `/try` link guard moved from the router's `useBlocker` to a
  capture click listener inside `useMountEffect`, whose cleanup runs one timer tick after the
  unmount (so a remount in the same tick keeps the session). The test flushes that tick with fake
  timers before it counts the removed listener.
- `docs/readme/docs-index.test.mjs`: `docs/README.md` now links `REBUILD.md` and `rebuild/`.

`apps/studio/.source/` is fumadocs-mdx's compiled source config, written by `next build` and
`next dev`; it is in `.gitignore` and `.prettierignore`.

The browser pass on `next start` (port 4368, tmp store, memory channel) after the flight thenable
fix: `/decks` and `/decks/trash` render with no console error, a deck made on `/new` moves the
address to `/edit/<id>`, and the title row's mark returns to `/decks` in the same document with the
new deck in the recent list. A blank editor stage in the pane's screenshots at 4 to 6 seconds was
the pane, not the page: the pane was hidden, so the browser throttled its paints, while the DOM
held the slide at its full size 1.3 seconds after the navigation started. The stage's first paint
is measured by the perf budget (check step 31) in a visible headless page, never by the pane.

Open for the feel lane: `/new` and `/decks` log Chrome's warning that three to five CSS chunks
were preloaded and not used within a few seconds of the load event. Each is a request competing
with the first paint.

## Leftovers of the old app found in the sweep

- better-auth carried `tanstackStartCookies()`, whose after hook imports
  `@tanstack/react-start/server` to set the cookies of a direct `auth.api.*` call (a session
  refreshed by `getSession`, a sign out). Under Next that import has no request context. The plugin
  is `scopeCookies()` (`apps/studio/src/server/auth/scope-cookies.ts`), which hands better-auth's
  `Set-Cookie` values unchanged to the request scope that `route()` writes on the answer, and skips
  a call through the `/api/auth/*` handler, whose answer carries its own. better-auth's
  `nextCookies()` would write through `next/headers`, a second path beside the scope.
  `scope-cookies.test.ts` pins the three cases and fails without the plugin.
- The shutdown hook waited six seconds for a listener `close` hook that `next start` never sends
  under manual signal handling; it now flushes at the signal (`closeWaitMs: 0`).
- `scripts/hosted-smoke.mjs`'s `static csp /home` and `static csp /docs` rows required a nonce on
  the page. A prerendered shell carries none under decision 7: the built `/home` has 6 inline
  scripts and `/docs` 52, all admitted by hash. The rows now require every runnable inline script
  to be admitted by the policy's nonce or by its sha256, and no nonce attribute other than the
  policy's.
- Comments that named `vite.deploy.config.ts`, the Nitro plugin or `vite dev` as the current
  build now name `next.config.ts`, `next/hosting.ts` and `next start`; the eslint list of files
  that need a default export names Next's route files and site pages in place of the Vite
  configs. Comments that explain why code is shaped as it was under TanStack Start stay as
  history.

## The type check lives in `tsc -b`

Check step 6 (`pnpm build`) failed in `next build`'s TypeScript pass with TS6305: the studio's
project references point at `apps/cli/dist/types`, and Turbo builds the CLI's tsdown bundle first,
whose `clean: true` empties `dist/` after step 4's `tsc -b` wrote the declarations there. A fresh
clone and the Vercel build have no `dist/types` at all, so the same pass would fail on every
deployment. `next.config.ts` sets `typescript.ignoreBuildErrors`: the type check is `tsc -b`
(check step 4 and CI), which builds the references in order, as it was under Vite, whose build
never type checked. Each build is about two minutes shorter (the pass took 116 s on the shared
Mac).

Step 5's full run passed 7,217 of 7,219 with two failures on timing at a load average near 70:
`packages/realtime/src/blob.test.ts` (a package the port does not touch) and
`apps/studio/src/server/version-stand-ins.test.ts` (5.5 s on a 5 s timeout). Each file passes
alone (27 of 27 and 11 of 11).

## The Prototemplate steps

Check steps 7, 8 and 12 read the Prototemplate checkout at `/Users/kevinliu/repos/Prototemplate/deck`.
That deck has moved on since the GT deck was last imported: step 7 imports 93 slides, 8 sections
and 19 HTML blocks where step 8 expects 95, 8 and 7, and the import rewrites about 90 files of the
committed `decks/gt-brand` (restored from `HEAD` after the run). Neither the deck nor the importer
is part of the port, so the lane runs the chain as CI does, with `TURBOSLIDE_PROTOTEMPLATE_DECK`
naming a missing folder so the three steps skip. Bringing the GT deck up to the Prototemplate
deck is its own change.

## The dev server's checks (check step 17)

Step 17 runs `viewer.spec.ts` against `next dev` on 4321. Its first run read three findings from
the dev server's log:

- Cache Components' prerender check reported `Date.now()` in `ensurePrincipal` (under
  `withPageScope`) on `/deck`, `/edit` and `/new`, and `new Date()` in the `/decks` page. With
  `partialPrefetching` on, headers and cookies resolve inside a runtime prefetch, so reading them
  first no longer keeps the time read out of a prerender. `withPageScope` and the `/decks` page
  now `await io()` (`next/cache`) before their request-time reads. No route opts into the runtime
  prefetch, so no prefetch loses data by it.
- Every load of `/deck/gt-brand` posted a `script-src` report for `eval`: React's development
  build rebuilds server component stacks with eval. `buildCsp` admits `'unsafe-eval'` when
  `NODE_ENV` is `development` (`next dev` alone, as Next's CSP guide does); `headers.test.ts` pins
  that production and test carry none.
- Five of the eight tests failed on `page.goto: net::ERR_ABORTED` and request timeouts, at a load
  average near 70. The log shows no request of those tests reaching the server and two asset
  streams of `/decks/gt-brand/assets/` open until the server stopped (6.8 minutes).

The rerun of 2026-12-14 failed the same five tests, and its cause was the runner, not the server.
`check.mjs` ran every step with `spawnSync`, which stops its event loop for the whole step, while
the dev server's standard output and error are pipes into that loop (`cappedLog`). `next dev`
prints a block per compile, filled the socket buffer and blocked in `write()`: a `sample` of
`next-server` showed its main thread in `StreamBase::WriteString` under `uv__try_write`, `lsof`
showed the far end of its two sockets in `check.mjs`, and the server used 0.4 percent CPU and did
not answer `/robots.txt` within 20 s. The Vite dev server printed too little to fill the buffer,
which is why the old chain never met it. `check.mjs` now runs a step through `runStep`, an
asynchronous spawn that keeps the loop draining both servers' pipes (`next dev` here, and
`next start` under step 31, which pipes the same way).

With the runner fixed, step 17 failed three tests of eight, and none of them was the dev server:

- The home cards' captures (test 8): every `/api/render/<slide>?w=160` answered 204 because the
  render failed. The render worker finds the CLI through `import.meta.resolve`, which a Turbopack
  server chunk keeps `import.meta` without, so it fell back to running the CLI inside the studio
  process, where the theme module's own `import.meta.resolve` threw `e.resolve is not a function`
  and the CLI exited 2. Two changes, one per cause. `apps/render-worker/src/cli.ts`
  `cliPackagePath` walks up to the checkout from `TURBOSLIDE_ROOT` or the working directory when
  there is no `import.meta.resolve`, so a checkout's studio spawns the CLI again (SPEC 3.3 item 7;
  its one read carries Next's `turbopackIgnore` opt out, since a function never reaches it and the
  build had traced the whole project for it). `apps/studio/src/server/next/hosting.ts` names the
  checkout's `packages/` in `TURBOSLIDE_PACKAGES_DIR` (`checkoutPackagesDir`), the variable a
  deployment's materialized folder already sets and every theme, fonts and export reader takes,
  because their `import.meta.resolve` and `new URL('../', import.meta.url)` point into `.next/`
  inside a chunk. Both have tests.
- The embed (test 5): the list page's template plate sits over the spec's fixed iframe. Main's
  `9f88747c6` raises the iframe's z-index, which the rebase brings.
- The twins on a second visit (test 6), on the dev server alone: the trace shows five of the
  sidebar's 400 px copies still loading when the test navigated, so the navigation cut them off,
  they never reached the cache and the second visit fetched them for the first time, while the
  copies the first visit finished came from the cache with no bytes. The spec now reads the first
  visit's resource entries and asserts that those are not fetched again, which is what SPEC-4 4.5
  asks; under `next start` every copy finishes first and the test passed as written.

## The after shots

`docs/rebuild/after/` holds the twelve shots of section 3 of `docs/REBUILD.md`, taken on
2026-12-14 by `node scripts/probes/feel.mjs --shots docs/rebuild/after` against `next start` on
4368 (the tmp store, the memory channel, no accounts), with `shots.json` beside them, and
`edit-1440.png` of `/edit` on a scratch deck made through `/new` and removed by id afterwards. The
pixel difference from `before/` is under 0.2 percent on `/decks` and on `/home` at 730 and 390,
and 0.5 to 1.2 percent on `/new`. The visible differences come from the data and the environment,
not the port:

- `/deck/gt-brand` at 1440 and 730: slide 1 paints its picture across the whole stage. The
  checkout's `opener-brand` is an opener, which does that by design (`stage.css` `.is-picture`,
  head:249), while production's Blob copy of the deck has that slide converted to a freeform
  content slide with the picture inside the sheet.
- `/home` at 1440 and `/new`: no Sign In, because the slot adds the link only when the deployment
  offers a sign-in method (`components/site/sign-in-slot.ts`) and the local server has no
  accounts. `/new` also shows the tmp store's banner, and the hero animation is at another frame.

## Step 18 on the rebased tree

The chrome lint failed on main before the port: the deck page's Present button (`28a037b0e`,
2026-10-30) draws a vermilion border, a colour outside the lint's roles, and production shows the
same four findings in `oklch(0.56 0.2 33)`, which Turbopack serializes as `lab()`. Because step 18
chains its six pages with `&&`, `/decks` was never reached on main, and it carries a second
finding: a dark deck's 64 by 36 row plate has a 2 px inset of the page's own colour, which the lint
reads as an invisible seam. Both are fixed without a visible change:

- the Present button's border is transparent at rest, so its fill paints the same pixels, and
  turns vermilion on hover, where the frame shows (`page-parts/deck-page.css`);
- the row plate's inset is 3 px, which is no longer a seam strip (`page-parts/decks.css`).

Step 18 then passed alone on 2026-12-14: 78 audits over the six pages, three widths and two
themes, no findings, in 121.3 s.

## Step 20 on the rebased tree

The parity audit's first run on the port (2026-12-14, 2609 s on the runner's `next dev`) counted
2663 rows passed and 201 failed. Two causes belonged to the port, and both are fixed:

- A hydration mismatch on the editor's filmstrip. `useNearWindow`
  (`packages/viewer/src/GridView.tsx`) answered every card near on the server, which has no
  IntersectionObserver, while the client's first render had none near, so every card hydrated
  with a `data-near` the client did not render. `next dev` reports a mismatch in its overlay, a
  `role="dialog"` inside the `nextjs-portal` shadow root, and Playwright's selectors pierce open
  shadow roots, so every dialog row read the overlay as a second dialog: Escape "left it open" and
  the overlay's buttons were "controls without a tooltip". The server now answers as a browser
  with an observer, so no card is near in the HTML and the first client render agrees. Main's
  TanStack server rendered the same mismatch, which React logged to the console in development
  with no overlay. After the fix `/home`, `/new`, `/decks`, `/deck/gt-brand` and `/edit/gt-brand`
  log no console error and show no overlay at 1440 and 390 on `next dev`.
- The title row slots (`title.row.slots`). The audit read the row as soon as it was attached. A
  streamed page attaches the row inside a hidden boundary until its reveal runs, so one cold read
  measured every slot at zero width and then in place while nothing moved on screen. The audit now
  reads the row when it becomes visible.

The rerun (1454 s) counted 2758 passed and 108 failed, none of them new. The 108 are the audit's
September model against today's product, which the port did not change (it changed comments alone
in `packages/chrome` and `packages/viewer`), so they fail on main too. The audit was not run on
main to prove it:

- the menu rows moved or renamed since round four (File > New, the presence and side panel rows)
  and the save words, which the title row no longer shows before the first edit (`TitleRow.tsx`);
- the click model of focus cycle 2: one click selects an object and places no caret, so the
  audit's line and group selections and the rows it expects enabled on a text selection fail;
- access enforced since security hotfix H3: a second browser without access gets the You need
  access page, so the tooltip audit's `/edit` read is a 404, the viewer link lands on `/edit`, the
  collaborator context times out and Insert > Comment is disabled for a commenter;
- the Format options, Background, Theme, version history and Download dialogs as they stand today.
  File > Download > Web page passed by hand on `next dev`: `build.run` took 2.9 s and the browser
  received the file.

One failed row is a real shift that main has too, recorded for lane 3 or 4. With Tools > Advanced
tools on, the title row's 60 px inbox slot is empty in the server's HTML, because the switch lives
in `localStorage`, and fills at hydration, so the presence, comments and side panel controls move
68 px left (measured twice on `next dev` with `{"advancedTools":true}` stored before load; nothing
moves with the switch off). The fix is to read the switch before first paint, the way
`PREFERENCES_BOOT_STATEMENT` stamps the three preferences, and reserve every parked slot it shows.

## Step 21 on the rebased tree

Step 21 failed on the port with 23 failed and 31 passed (18.2 min). Main's step 21, run from a
worktree at `9f88747c6` with main's own `scripts/check.mjs`, failed with 22 failed and 34 passed
(15.5 min). 21 failures were the same test on both sides and fail on main without the port: one
or more tests in each of `canvas`, `charts`, `deck-transfer` (5), `export-batch`, `filmstrip`,
`gslides-actions` (3), `home`, `hygiene`, `objects`, `tables`, `ten-tasks` (3), `text-editing` and
`text-styles`.

Two failures were the port's, and both are fixed:

- `present.spec.ts`, the laser and the toolbar. The laser dot under the pointer took the click on
  `present.options`. `.ts-slideshow > * { pointer-events: auto }` in `Slideshow.css` and the laser
  layer's own `pointer-events: none` have the same weight, and Turbopack orders the two files the
  other way from Vite, so the later rule won. The slideshow's rule for the laser now sets
  `pointer-events: none` itself. The spec passes on `next dev` with the file store.
- `landing.spec.ts`, the `/` redirect. Next's own server drops a `headers()` rule's headers when a
  config redirect matches (`resolve-routes.js` returns `resHeaders: null`), so the 307 carries no
  `x-robots-tag` on `next dev` or `next start`. The deployment merges the `/` header rule into the
  redirect, so the spec no longer reads the header from the dev server. Check step 30 reads it from
  the build's routes manifest and `scripts/hosted-smoke.mjs` reads it on the deployment.

With the header read removed, the same test reached its title read and showed a title change that
main has too. The `/new` head said "Untitled presentation, Turboslide" and the editor set
"Untitled presentation, editor, Turboslide" at hydration, so the tab title changed once the page
was interactive. Main's spec passed because it read the title before hydration. The `/new` head now
says the editor's words, and the two landing specs that read it expect them.

The landing spec's server function helper now sends the input as JSON text inside the body's `d`
and parses the JSON text answer, as the editor does (`rpc/write.ts`). The test it serves, the first
write against a draft id, then fails as it does on main: the created deck has no assets where the
spec expects 4. The spec runs serially, so on both sides the tests after it never ran in step 21.
Run past it, the next test fails on a stale line that main shares: it expects "Not saved yet" on a
fresh draft, which the title row stops showing before the first edit since the product round
(`TitleRow.tsx`, the same file on both sides). The landing spec's remaining failures are spec drift
for lane 3 or 4, with the 21 shared failures above.

## Steps 22 to 26 on the rebased tree

Step 22 passed in 78.6 s. Step 23 skipped because this worktree has no fonts venv. Step 24 passed in
131.0 s.

Step 25 ran because a Docker daemon answered, and it failed after 1121.4 s. Inside the render worker
image the native export's verify read seven slides over budget in each theme against LibreOffice
26.8.3.1: 03 table, 05 links, 07 styles, 21 table-merge, 25 diagram and 27 spacing in both themes,
and 14 word-art in dark (0.059 to 1.010 percent). The port changed nothing on that path: the export,
render, theme, schema and headless packages, the CLI and the fixture deck are main's, apart from
comments and a `turbopackIgnore` hint inside the sanitizer's two dynamic imports, which Node ignores.
The failure is main's by construction. Main's own step 25 was not run to prove it (19 minutes of
container build), and the last recorded pass is the M4 and M5 run of 2026-09-11 on an older
LibreOffice.

Step 26's first start exited in 3.9 s. Next 16 runs one `next dev` per app folder whatever the port
("Another next dev server is already running"), and a spare port server of this lane was still up in
`apps/studio`. Every own `next dev` in the worktree is stopped before a chain step that starts one.

Step 26's second start counted 18 failed, 17 passed and 33 not run (23.7 min). Twelve of the failures
were in `accounts.spec.ts`, and most of those waited 60 to 120 s for a page that never hydrated. The
cause was the specs' own context helper. `e2e/core/lib.ts` `ownerContext` and the second person
contexts of `core/share.spec.ts` and `core/realtime.spec.ts` answered every WebSocket but `/rooms/`
with a mock that sends nothing, so that Vite's HMR client could not reload a page while another lane
edited the worktree. Next's dev client waits on its HMR socket before it hydrates, so under the mock
no page got a React root: `/signin`, `/device` and `/decks` showed the server's HTML with no fiber
after 30 s, and hydrated in 2 to 18 s without the mock. The three copies of the mock are removed.
The rule that no lane edits a source file while a run is on the checkout's servers is what keeps a
page still now, and `core/lib.ts` and every spec that builds its contexts there (the core gate's
seven `core/*.spec.ts` among them) reach a hydrated page again.

Two of the accounts failures are spec drift that main shares: a viewer's share link lands on
`/edit/<id>` since the polish round's item 101 (`routes/s.$token.ts` on main, `app/s/[token]` here),
where the two tests expect `/deck/<id>`.

A missing deck answered 200 to every client but a browser's navigation. The proxy's deck gate
(`src/proxy.ts`) answered 404 only to a request whose fetch metadata said `document` or whose
`accept` held `text/html`, so curl, an agent and a spec's request context got the streamed page
with 200. The old route loaders answered 404 to every GET. The teardown of `core/lib.ts` waits for
each scratch deck to answer 404 after Delete forever, so every spec that builds its decks there
failed in its `afterAll`, and `security.spec.ts` read 200 where it wants 404. The gate now treats
any GET or HEAD without fetch metadata as a document load; a browser's own `fetch()` says `empty`
and a client navigation sends `rsc`, and both still stream. `/deck/<missing>` answered 404 with the
access page only after hydration, because `notFound()` inside the streamed part reaches the
browser as a digest, so the hosted smoke's row read no `access.page` in the HTML. The viewer now
draws `AccessPage` in its own streamed part, `/embed` answers `notFound()` itself, and the dead
`deck/[deckId]/not-found.tsx` is removed. Measured on `next dev`: `/edit`, `/deck`, `/present` and
`/print` of a missing deck answer 404 to curl with `cache-control: private, no-store`; the 404 HTML
of `/deck` carries `data-control="access.page"` and `noindex`; in a browser the page hydrates and
keeps its address.

The own chip kept a dead picture. `people.avatar-fallback-plate` removes the picture's files and
expects a fresh context to draw the initials plate. The editor's HTML is server rendered now
(the old route was `ssr: 'data-only'`), so the `<img>` failed before hydration attached
`onError` and React never heard of it. `IdentityChip.tsx` also checks the image at mount
(`complete` with `naturalWidth` 0) and falls back the same way.

The link visitor saw the owner twice. `people.avatar-link-visitor` read "The owner (2)" where it
wants "The owner". A reader who may not share the deck sees stand-ins (`ref_` and an HMAC over the
deck and the principal) in place of other people's ids. On a checkout without
`TURBOSLIDE_DOWNLOAD_SECRET` the HMAC key is a random value that `server/tokens.ts` mints once per
module instance. Vite loaded that module once per process, but Next loads it once per layer (the
page's server function and the room each have their own copy), so the page named the owner with
one stand-in and the room's roster with another, and the visitor's identity index counted two
people. The value now lives on `globalThis`, the way `bundle-core.ts` keeps its ticket key and
`log.ts` its salts. A deployment is not affected, because every hosted store requires the variable.

The dither row needed the parked section. `dither.spec.ts`'s timing test drives the Format options
Dither section's slider, which the focus round parked behind Tools > Advanced tools
(`format-sections.ts`, `advanced: true`). Main's copy of the test reached the dither runtime through
Vite's `/@fs` module path and never opened the section; the port's copy opens it, so the test now
turns the switch on through the product (`menu.tools.advancedTools`, read back from
`describe().state.settings.advancedTools`) and off again after the measure. It passes with a p95 of
44.6 ms; main's module path read 36.8 ms.

Step 26's last run on the port counted 6 failed, 53 passed, 7 skipped and 2 not run. Main's own
step 26, run from the baseline worktree at `9f88747c6` with main's `scripts/check.mjs`, counted 7
failed, 52 passed, 7 skipped and 2 not run. The port's six failures (accounts 1406, 2325 and 2386,
comments 533, presence 468, share 153) all fail on main too; main also fails realtime 776. Main
skips accounts 257, 284 and 465 because its probe of `/edit/e2e-accounts` answers 404, and the
port now skips them the same way. Presence 270 failed once in an earlier port run on a layout shift
of the title row and passed in the two runs after it.

## Steps 27 to 34

Step 27, the layout shift audit, ran against `next start` on 4344 for the port and `vite preview`
on 4344 for main, both on the tmp store with the runner's two fake secrets. Both fail. Main failed
35 rows and the port's first run 41, seven of them the port's alone:

- At 390 wide `/new` and `/edit` moved the stage's sheet by 0.0045 on load. The shell's first
  stage measure reached the page one commit before the mount effect's `narrow`, `booted` and
  `sidebarOpen` (read from React's fiber state at each commit), so the sheet showed at the 28 px
  pad and moved to the 12 px pad on the next commit. Main rendered the editor in the browser only,
  where the two landed together. `ViewerShell` now publishes the stage size once it has booted,
  so the sheet first appears at its place.
- With scripts blocked, `/deck`, `/decks` and `/print` read their anchors moving from
  `[0, 0, 0, 0]` to their places. Next streams a page's dynamic part inside a hidden container
  and an inline script swaps it into place, so before the swap the anchors have no box. The audit
  now reads an anchor with no layout box as absent. An appearance is not a shift, and the
  layout-shift observer recorded none on those rows.

The port's second run failed 34 rows, and main's run failed every one of them. The shared rows
are the `/deck` toolbar's count and arrows in the saved view variants, the `/edit` sheet under
notes hidden, the `/deck` sidebar under the outline and the toolbar's right group under the saved
grid, the `/embed` toolbar at 1280 and 390, the `/new` and `/deck` stage and toolbar at 390, the
`/edit` state panel's frame budget, `present 1440 light`, and the text of `span.gt-word`,
`div.big` and `p.lead` when the fonts arrive 1.5 s late. Main's one extra row is a `.ts-recent`
height change on `/decks` with scripts blocked.

Step 28, `pnpm audit --prod --audit-level=high`, fails on both sides: 19 advisories at high or
above on the port and 22 on main, the port's set being main's without three `seroval`
advisories (TanStack Start's serializer, gone with it). One of them is critical: better-auth
GHSA-965c-763c-88jm, an OAuth state usable as a magic link. It is the same on main and in
production and needs a better-auth release; it is not lane 1's to change.

Step 29, the generated files, passed in 12.7 s.

Step 31, the perf budget against `next start`, fails on both sides. Main's run from the baseline
worktree at `9f88747c6` met 139 of 159 budgets, with 20 of 239 rows failed; the port's first run failed 32. Both
sides fail the script weight of every product route but the trash, the DOM node counts of the
viewer, the editor and the filmstrip, and the write path's paint, acknowledgement and home card
rows. The port's own failures were these:

- The warm loads. `/`, `/new`, `/deck`, `/edit` and `/present` reached ready in 450 to 600 ms on a
  second visit, later than on their cold loads, where main took 150 to 220 ms. React 19.2's inline
  runtime holds a streamed boundary's reveal until 300 ms after the shell's first painted frame:
  `$RC` reads that frame's time from the global `$RT`. A partially prerendered route sends its
  static shell and then its dynamic part, and when the CSS and fonts come from the cache the
  browser paints the empty shell in between, so the page stayed blank for 300 ms. On a cold load
  the stylesheets still block the first frame and the reveal happens on the next one.
  `REVEAL_BOOT_SCRIPT` (`page-parts/boot-scripts.ts`) pins `$RT` to undefined in the head, and the
  viewer's warm first paint moved from 400 ms to 148 ms. The warm rows of `/deck`, `/edit` and
  `/present` and the home to `/new` transition meet their budgets again.
- `/decks/trash` loaded 1,169,245 bytes of script against main's 569,456, because it imported five
  small exports from the home page's module and the App Router loads a client module whole. They
  now live in `page-parts/deck-card-parts.tsx`, and the trash loads 613,465 bytes.
- The capture of a slide after a save read 17.6 s and 2.7 s in the two chain runs against main's
  1.4 s. Alone on the last build it read 1.7 s, inside its 2 s budget.

Two rows stay over their budgets, and the lanes that own them take them:

- `/` and `/new` read a warm LCP of 264 to 272 ms and `/` a warm ready of 254 ms, against 250
  (main 176 to 184 and 166). The editor's stage paints at boot on both sides: main rendered the
  editor in the browser only, and the port hides the stage until the shell has measured it (step
  27). The port boots later with 3.16 MB of script against main's 2.96 MB. Lane 4's cached first
  slide (E1) and lane 3's per route script targets move it.
- `/decks/trash` at 613,465 bytes against its 600,000 budget. The rest of the difference is the
  chunks it shares with `/decks` and Next's router. Lane 3's per route script targets take it.

Both sides were measured at load averages of 50 to 65.

Step 33, the brand lint, passed in 5.6 s.

Step 34, knip, failed with 80 new findings and 41 entries no longer reported. On main the route
files were knip entries, so the exports they carried were never reported; in the port those moved
to `page-parts/` and `rpc/`, and every unused one surfaced. The exports nothing imports lost
`export` and the declarations nothing reads were deleted, each dead on main too or serving main's
browser loaders. `holdDraft` went with them: `/new` reads its draft on the server, so the hold had
no reader. The allow list follows the five batched export entries to `rpc/download.ts` and spells
the namespace reads as knip does (`S.slideOrder`), and `--prune` dropped 24 entries. Step 34 now
reports main's four new findings and nothing else (`HOME_LEAD`, `flushHeldTyping`, `heldTyping`,
`HERO_TRANSITION`); main fails the same four.

The studio's eslint is not a chain step, but the port added to it: 710 errors and 120 warnings
against main's 687 and 89. The errors that moved with their route files cancel; the rest were in
files the port wrote (the type parameter names of `server/next/`, two files outside the typed
project, a generated bundle) and an unused `eslint-disable` directive on every Next page. The
studio now counts 683 errors and 85 warnings.

## Step 32, the core gate

The whole gate ran once on `81aa449db` against the chain's `next dev` on 4321 (15,740 s, retries
zero): 1,204 rows, 1,095 passed, 61 failed, 48 not driven (2 of them manual) and 24 local rows
not recorded. Main's runs for the comparison came from the baseline worktree at `9f88747c6` on a
`vite dev` server on 4369 with the chain's environment: the 52 spec rows the port did not pass
(main passed 10, failed 34 and did not drive 8), and the walk over brand, versions, text, arrange
and fonts (209 rows, 203 passed, 1 failed, 5 not driven), beside the walks of the other areas
recorded earlier in this file's browser pass.

The rows split three ways.

- Shared with main: 34 spec failures and the 8 non cost spec rows not driven, 14 walk failures
  (`brand.agent.set-get`, the logo picker's three, the shader rows, the two table menus,
  `images.present.picture-and-ground`, `inbox.bell-panel-toggle` and
  `chrome.menus.structure-sweep`) and all 9 walk rows not driven. The 8 `cost.*` rows need a
  cloud tier and are not driven against a local server on either side.
- The port's alone: 10 spec rows and 3 walk rows, below.
- Environmental: `decks.home.links-and-card` follows the footer's commit link, and GitHub answers
  404 for a commit that is not pushed. Main's server carried the pushed `9f88747c6`.

The 10 spec rows:

- `decks.notfound.sentence-case`: the Not found page's buttons read 42 px for 40. The root
  `not-found.tsx` renders under the root layout alone, which loads no app sheet, so the global
  `box-sizing: border-box` was missing. It now imports `styles.css` as the two groups' layouts do.
- `surface.advanced.remembered`: `describe()` read Advanced tools off 574 ms after a reload on a
  browser that kept it on. `EditorShell` published its first commit's settings, the defaults,
  before the mount effect read the stored set, and the Next port's hydration leaves that render
  long enough for a reader to see it. The shell no longer publishes the defaults object.
- `help.docs.nav-client`: two `.ts-docs-title` elements after a client navigation. With
  `cacheComponents` Next keeps the last three routes of each level mounted inside a hidden React
  `<Activity>` (`MAX_BF_CACHE_ENTRIES` in Next's `bfcache-state-manager.js`), so the page left
  behind is still in the document. The spec reads the visible match.
- `surface.skeleton.matches-editor`: the skeleton's plate read 0 by 0. The page streams behind
  the slides group's boundary (G3 below), so the skeleton first lands in React's hidden `S:`
  holder, and `$RC` reveals it in a `requestAnimationFrame` registered after the spec's own.
  On `next dev` the editor's server render arrives in the same stream before that frame and
  React reveals both boundaries in one batch, so no skeleton is painted: the first frame is the
  server rendered editor, whose sheet stays `visibility: hidden` until the client has measured
  the stage (`packages/viewer/src/Sheet.tsx`). The production shell carries the skeleton in its
  static part (`.next/server/app/new.html`). The spec reads the first painted frame, whichever it
  carries, and holds the skeleton's plate, or the editor's sheet when it first shows, to the
  sheet's final box. On 4368 the sheet first showed at 541 ms at its final box, off by 0 px.
- `home.page.after-editor`: the editor's overlay sheet was not loaded on `/home`. `/home` is a
  static page with no client router on the port (docs/REBUILD.md 4.3 item 18), reached by a
  document load that leaves the editor's sheets behind, so the hazard the row guards against
  cannot arise. The spec accepts a document load and keeps the layout readings.
- `share.view-link-excludes-skipped-and-notes`: the spec matched `"notes"` in the view link's
  page. The one match was the shell's `data-control="notes"` on the notes pane, which the
  editor's static shell draws before the role is known; no note text and no notes key reached
  the visitor's 71 responses or the final DOM. The spec looks for the payload key, raw or as
  flight data escapes it, and the note's words.
- `chrome.font.one-subset`: Next names a media file `name.<13 characters>.woff2` where Vite wrote
  `name-<8>`. The name patterns take both. The files requested are main's.
- `export.download.one-name-rule`: the web page and the bundle came down as `five.html` and
  `five.zip`, the picture files as `GT pitch for Acme`. `export.print.opens` runs before it on the
  same deck and types over the cover heading. The memory room applies those ops one at a time, so
  the emptied heading stops the deck title following it, while the store's checkpoint applies
  them coalesced and its title follows to "five" (`packages/schema/src/reduce.ts`
  `followTitle`). The editor reads the room's document and the export routes read the store's.
  Run as a pair on 4368 with the typing row first, both rows passed, so the divergence depends on
  when the checkpoint coalesces. The reducer, `server/room.ts`, the realtime and store packages
  and the name rule (`titledFileName`, moved unchanged from main's bundle route to
  `server/export-sync.ts`) are main's code, so the row is not counted as the port's. The
  divergence itself is a finding for the realtime lane: two readers of one deck can see two
  titles.
- `decks.card.thumbnail-slide-1`: no thumbnail within 10 s at a load average near 70. It passed
  on the rerun.

The 3 walk rows passed when the port ran brand and versions alone (24 rows, 22 passed, 2 not
driven as on main) and arrange then brand (94 rows, 90 passed, `brand.agent.set-get` failed as on
main, 3 not driven as on main). They failed in the whole walk, which by then had opened many
decks in one tab:

- `brand.colors.primary-live` read the title slide at `#2f5ce0` after the kit primary was set to
  `#0b3d91`, and `brand.layout.tiles-in-kit` read no tile in the kit's colour. A slide's theme
  and kit stylesheet is a `<style>` inside the slide, scoped to the theme and not to the deck
  (`packages/render/src/theme-css.ts`), and the `<style>` elements of a page Next keeps hidden
  still apply. Measured on 4368: after a Simple theme deck with a kit primary, a Simple deck
  without a kit drew `#0b3d91`; after the plain deck, the kit deck drew `#2f5ce0`. Main's router
  unmounted the page it left. Every page of the slides group now sits in `RouteStyleScope`
  (`components/RouteStyleScope.tsx`, `route-styles.ts`): two inert `<template>` markers around
  the page and a layout effect that turns the page's styles off (`media="not all"`) when React
  hides or unmounts it and back on when it shows it, inside the commit. The same walk then read
  each deck in its own colours in every order.
- `versions.undo-restore`: Cmd+Z after a restore left one slide apart at revision 563, restoring
  the 52nd version. It passed alone on the port at revision 10, as on main at 175; main was not
  run to the whole walk's state, so the row is not classified.

Two dev only findings:

- `/decks`, `/decks/trash` and `/decks/templates` raised Next's "uncached data during
  prerendering or a navigation" error on every render of `next dev`, and the error opened the dev
  overlay, whose `geist-latin.woff2` then failed the font row on `/decks`. The three pages read
  the request outside a `<Suspense>` of their own because the slides group's layout holds the one
  boundary they stream behind (G3 below). They now export `instant = false`, the declaration
  Next names for a route that may hold a navigation (`next/dist/docs/app/guides/
instant-navigation.md`); it switches off the instant navigation check and changes no prefetch
  (Next's `create-transport-tree-from-loader-tree.js`). The font row passed after it.
- A viewer of `/edit/<id>` sees the notes pane in the static shell until the role arrives, and
  the pane then leaves: a layout pop on the view link, for the lane that owns E1.
- On `next dev` the stage of `/new` stays blank paper until hydration (541 ms on 4368), where
  main painted the skeleton's plate at 107 ms on `vite dev` (its 52 row run, off by 0 px). The sheet's fit is measured on the client,
  so the server render hides it. A fit in CSS (container units, as the skeleton's plate already
  uses in `packages/chrome/src/brand.css`) would show the sheet in its server render; also for
  the lane that owns E1.

The 10 rows ran again on 4368 with `help.docs.page` and `export.print.opens`, on `865e0eee8`
and the working tree that became `f802ce15d`: 8 passed and 4 failed. `help.docs.page` failed as
on main, `decks.home.links-and-card` on the commit link, `chrome.font.one-subset` on the dev
overlay and `surface.skeleton.matches-editor` on the hidden holder. With `instant = false` and
the painted frame read, the font row and the skeleton row passed. A walk over brand, versions,
decks, view and share after `RouteStyleScope` read 50 rows: 48 passed, none failed, and
`brand.logo.use-on-every-slide` and `brand.objects.kit-colours-first` were not driven, as on
main. `brand.agent.set-get`, which fails on main, passed, and so did `versions.undo-restore`.
Its 8 console errors are 404s for the thumbnails of this pass's three probe decks, which the
walk's browser cannot read; they were deleted afterwards.

So of the rows step 32 drives, the port fails none that main passes, apart from the commit link,
which a pushed commit answers, and `versions.undo-restore` in the whole walk, which was not run on
main to the same state. The 24 local rows are the accounts rows, which the gate lists apart and
drives only with `--only accounts` against a node server with an identity database
(`core-gate.mjs` `LOCAL_SPEC_DRIVERS`); this pass compared them on neither side. That is the
working bar of the lane exit, not the exit itself: the gate is not green on either side, and its
shared failures are recorded above.

On `f802ce15d`, `pnpm exec tsc -b` passed and `pnpm test` passed 728 files (7,232 tests, 5
skipped, 2 todo). On 4368 `/api/agent`, `/llms.txt`, `/llms-full.txt` and `/openapi.json` answered
200, and an MCP `initialize` on `/mcp?deck=fixture` answered 200. The lane's one preview, the
after shots against it and the hosted smoke wait for Kevin's yes to push and deploy through the
guard.

## The held preview

On Kevin's "Push lane 1" (2026-12-15), `9f88747c6..bdcd4f3b5` went to `main` as a fast-forward
after `tsc -b`, `pnpm generate:contracts` (no diff) and `prettier --check` (clean), and the guard
ran one pass (`gt-follow.sh --once`). The Next build deployed through the guard unchanged
(`turboslide-a4ze93mkg`, `dpl_99uS9h5UitHrRxy9NRQfKMQ253Bb`) and the preview Worker redeployed
with `/health` on the commit. The guard held the commit at 17:25:28Z on the preview smoke, 45 of
60, and production stayed on `9f88747c6`. Four causes were the "Open for the hosting lane" items
above, met as written, and two were new. Each is fixed:

| Smoke rows                                                                                                                 | Cause                                                                                                                                                                                                                                                                                                                          | Fix                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/agent`, cross site text/plain POST, build commit, effects backend, and the six scratch deck rows (`deck.create 500`) | `playwright-core` is a server external, and its `lib/coreBundle.js` requires `browsers.json` by a computed path the tracer never sees. Every route that loads it answered 500 (`Cannot find module '/var/task/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/browsers.json'` in the runtime log). New. | The package's two computed reads, `browsers.json` and `package.json`, join `UNTRACED_PACKAGES` in `next.config.ts` (the whole package was 13 MB that the cap had no room for). Step 30 fails when a route traces the bundle without the file. The proxy's trace names the package and never loads it: a load hook on `next start` saw no load across the pages and one on `/api/agent`.                                                                           |
| `/decks/gt-brand/assets/cover-fumadocs.png`                                                                                | The functions carry the GT deck without its pictures, which `REBUILD.md` 4.3 item 14 makes public files, and no build step copied them, so the assets route found nothing (the seed wrote "0 twins of gt-brand"). New.                                                                                                         | `apps/studio/scripts/copy-seed-twins.mjs` copies the raster types into `public/decks/gt-brand/assets/` before `next build`. The recipe's `.json` stays with the route, which serves it as an attachment. The copies leave the route traces through `UNREAD_APP_FILES`, since the app folder's trace took them into every route (263 MB, over the cap). Step 30 compares the two folders.                                                                          |
| `static csp /docs` (30 of 36 inline scripts refused)                                                                       | Item 1: the hash list was written to `.next/` after `next build`, so the proxy's function carried none and named only the 8 constant hashes.                                                                                                                                                                                   | The list moves to `apps/studio/generated/csp-shells.json`. `build-csp-manifest.mjs --placeholder` writes an empty one before `next build`, the proxy reads it by a literal path under `process.cwd()`, which puts it in the proxy's trace, and the run after the build fills it and exits 1 when the trace does not name it. Turbopack applies no include or exclude to the proxy's entry under the route glob, `middleware` or `proxy`. Step 30 reads the trace. |
| `/deck/<unknown> access`                                                                                                   | Item 2: the proxy's second request for the page's body met Vercel Authentication, so the 404 carried a `location` to `vercel.com/sso-api` and no access page.                                                                                                                                                                  | The second request carries the function's own OIDC token in `x-vercel-trusted-oidc-idp-token`, the header Trusted Sources reads, and a 404 drops any `location`. Only a preview can show it working.                                                                                                                                                                                                                                                              |
| `static headers /home/`                                                                                                    | Next's trailing slash redirect runs before the proxy and the header rules, so its 308 carried none of the page headers.                                                                                                                                                                                                        | `skipTrailingSlashRedirect` is on and the proxy answers the 308 with the page headers. Its target is absolute, because Next's proxy adapter parses the location as a URL and a relative one answered 500.                                                                                                                                                                                                                                                         |
| Tools > Preferences > Play animated patterns                                                                               | `hosted-smoke.mjs` matched `static/chunks/`, and a Vercel build serves Next's chunks under `static/immutable/chunks/` (348 references on the preview's `/new`, none read).                                                                                                                                                     | The pattern takes the `immutable/` segment. On the held preview it found the menu row in the 23rd chunk.                                                                                                                                                                                                                                                                                                                                                          |

`/decks` answers with `content-security-policy-report-only` on the preview, which is the path's
mode on main too, so it is not one of the causes. The rerun of `decks.home.links-and-card` against
the held preview failed in its setup, because `/new`'s editor never settled while every write
answered 500. Its scratch deck `untitled-20261215-hlddvecwemkwdodtj7ztwvhmfm` may be on the
preview store; it is removed by id through the next preview's actions route.

On the fixed tree, step 30 meets 47 of 47 assertions after `next build` (the largest route 228.0
MB), and `scripts/hosted-smoke.mjs` against `next start` on 4368 passes 51 of 53. Both failures
happen only on a local server. Next's own server drops the `/` header rule on a config redirect
(section "Step 21 on the rebased tree", `landing.spec.ts`), and `build commit` reads the stamp a
deploy sets (`TURBOSLIDE_BUILD_COMMIT`). Every row the held preview failed passes there. The OIDC
header on the access page's second request can only be checked on a preview, because a local server
has no Vercel Authentication in front of it.

## The adapter layout

On Kevin's "Push it" (2026-12-16) the seven lane tree went to `main` as `f4f5f006f..dc6d4204b`, a
fast-forward, and on his "Ship it" the guard ran one pass (`gt-follow.sh --once`). The preview
build `turboslide-a02i2moeh` (`dpl_AxsvsCL1VG9uK3wfTZNxMeFDreaF`) failed after `next build`, in
`build-csp-manifest.mjs`: "no _not-found shell under .next/server/app". No check ran, the guard
recorded an error (attempt 1 of 3), and production stayed on `87312187e`.

Vercel builds Next 16.5 through a build adapter: it sets `NEXT_ADAPTER_PATH`, and the build log
reads "Running onBuildComplete from Vercel". With an adapter, Next writes every prerendered
document to `.next/server/route-cache/<kind>/<sha256 of the source route>/$<path>.html`
(`next/dist/server/lib/route-cache-key.js` `getRouteCacheKey`, the path through
`normalizePagePath`), and `.next/server/app` holds none. The step read `server/app` and
`server/pages` alone, so on Vercel it found no shell at all. Before `d783d9b94` made the
not-found shell required, it wrote an empty list there without a word, and every shell's flight
scripts would have been refused, the `static csp /docs` fault of the held preview above.
Step 30 read the same two folders, so it passed on the local build.

A local build reproduces Vercel's layout with `NEXT_ADAPTER_PATH` set to a module whose default
export is `{ name, onBuildComplete() {} }`: 0 documents under `server/app`, 55 under the route
cache, and the same error. The fix:

- `apps/studio/scripts/prerendered-shells.mjs` lists the prerendered documents of either layout,
  each with its page and its router: the route cache's `APP_PAGE` and `PAGES` folders with
  `normalizePagePath` inverted, else `server/app` and `server/pages` with the route groups
  dropped. `build-csp-manifest.mjs` and `scripts/check-vercel-output.mjs` read the documents
  through it, and `scripts/prerendered-shells.test.mjs` holds both layouts to the same pages.
- On the adapter build the step writes 55 routes (48 paths, 6 patterns, the not-found shell) and
  1,523 hashes from the adapter layout, and the proxy's trace names the list. On a plain build it
  writes the same 55 pages, patterns, order and hash counts from the plain layout. Step 30 meets
  47 of 47 assertions on the plain build. On the adapter build it meets 46 of 47: every prerender
  and csp row passes, and `route traces` reads no server runtime, because Next writes no
  `next-server.js.nft.json` with an adapter. Step 30 runs on the plain build of step 6.
- The proxy's trace records the list's hash during `next build`, while the file is the
  placeholder, and Vercel's adapter passes that hash with the file (`.vc-config.json`
  `fileHashes`). The placeholder now carries a value unique to the build, so the recorded hash
  never names another build's list. Whether Vercel reads the file at upload or trusts the hash
  is not visible from here. The preview smoke's `static csp /docs` row reads the served policy
  against the page's inline scripts, so a list that did not reach the function holds the pass.

## The recipe

On Kevin's "Fix, push, ship" `a00b309dd` went to `main` and the guard ran a second pass. The
adapter fix held on Vercel: the preview `turboslide-ez51h0aol` built and passed the smoke at 61
of 61, the walk at 129 0 2 0 and the specs at 9 of 9. Promoted as `turboslide-4vlxjfrgq` at
19:06:57Z, it read 60 of 61 on the production smoke, and the guard put `87312187e` back at
19:11:34Z.

The row was `json asset attachment`: GET `/decks/gt-brand/assets/liquid-metal-diamond.recipe.json`
answered 302 on production, where the row takes a 200 attachment or a 404. The preview answered
404, because its store has no copy of the file, and the old app answers 200 with `attachment` and
`nosniff`. The function carried the GT deck without its `assets` folder (`next.config.ts`
`SEED_FILES`), and `scripts/copy-seed-twins.mjs` copies the raster types alone into `public/` and
leaves the other types to the assets route. So the route found no local file on production and
redirected to the Blob copy, whose answer carries none of the route's attachment rules.

The deck's `.json` and `.svg` assets join `SEED_FILES` (the one file today, 1,098 bytes), so the
seed the route reads (`server/next/hosting.ts` `directorySeed`) carries them, and step 30 gains
the row "the GT deck's other assets in the assets route", which reads the assets route's trace.
On the build from before the fix the row reads "1 of 1 not carried"; on the fixed build step 30
meets 48 of 48 assertions (the largest route 228.1 MB, one file more), and `next start` of it on
the tmp store answers the recipe with 200, `attachment`, `nosniff` and `sandbox; default-src
'none'`. The preview's `json asset attachment` row should read the seed's copy, a 200 where it
read a 404.

## The feel rows

`feel-99d8dd4bc.json` and `feel-99d8dd4bc.md` are the feel harness's run on `next start` of
`99d8dd4bc`, at load averages of 54 to 76, beside `feel-before-local`, main's build `8e9525831` at
71 to 135. Of 269 entries, 259 have the verdict they had before, 6 pass that failed and 4 fail
that passed.

- Better: E1's first drawn frame of `/edit/gt-brand` at 1440 (480 to 160 ms), P1's blank
  filmstrip cards at 1440 (3 to 0), G3 and H2 home to `/new` warm (261 to 49 ms), G3 home to
  `/decks` warm (163 to 49 ms) and E6's keypress at 1440 (24 to 16 ms).
- Worse: G3 `/decks` to `/decks/trash` at 1440 and 730 (39 and 41 ms to 314 and 320 ms), E1's first
  drawn frame of `/new` cold at 730 (72 to 268 ms) and G1's Event Timing p75 at 390 (48 to 56 ms).

The G3 rows were the port's. `/decks`, `/decks/trash` and `/decks/templates` each wrapped their
page in a `<Suspense fallback={null}>` of their own, so a same document navigation mounted a new
boundary, committed its empty fallback and React held the reveal 300 ms after it. The trash to
`/decks` row (60 to 335 ms) and `/edit` to `/decks` at 730 (59 to 334 ms) had the same cause and
kept their verdict only because both fail the 50 ms target either way. The `(slides)` layout now
holds the one boundary, and a transition between the group's pages keeps the page it leaves
until the next one has rendered. G3 alone on `next start` of `80b949df2` read `/decks` to
`/decks/trash` at 49.2 and 48.7 ms, trash to `/decks` at 93.5 and 102.4 ms and `/edit` to `/decks`
at 78.2 and 81.7 ms, at 1440 and 730.

E1 on `/new` is the editor's boot, which step 31 reads too. Its editor ready rows are slower at
every width (1440 331 to 385 ms, 730 230 to 534 ms, 390 683 to 1,105 ms) while `/edit/gt-brand`'s
are faster at 1440 and 390. Lane 4's cached first slide (E1) takes it. G1 at 390 moved by one
Event Timing step, inside the single run flips lane 0 recorded.

## The fresh presentation from the cache

The feel run on production after the ship of `838ec743a` (`feel-after-prod-838ec74.md`) found two
pages that waited on a function behind a shell the CDN already had. `/new` streamed its draft
from the function on every request, so its document ended 0.45 to 0.58 s after the request on a
warm function and about 3 s on a cold one, and the editor's handle waited for that end. On
`/deck/gt-brand` the proxy's document check read the access record and the store's revision
before the first byte (0.38 to 0.75 s on a CDN hit), and the page then read the revision again.

`/new` is a static page now (`○ /new` in the build's route table). Its document is the editor's
skeleton and a preload of `write.readDraftBase`, a GET answer every visitor shares: the default
template's document titled Untitled presentation at revision 0, the sprite, the hosting facts,
the default kit, the realtime tier and the sign in methods. The browser names the draft and stamps
it (`page-parts/new-draft.ts`, the id module `server/deck-id.ts` shared by both sides); the
first write to an unsaved draft id creates the deck under the id the client sends, so a client
made id behaves as the server made one did. The visitor's own identity is a second GET,
`write.readOwnIdentity` (`private, no-store`), which the editor adopts when it arrives
(`controller.adoptIdentity`), so the editor mounts on the shared part alone.

The shared part's cache (`server/draft-base-cdn.ts`):

- The CDN keeps it a minute and serves it stale for a day while it reads it again
  (`Vercel-CDN-Cache-Control`), under the tag `turboslide-draft-base`.
- The browser keeps it ten seconds (`Cache-Control: public, max-age=10`). Chromium hands a
  preloaded answer to `fetch()` only while the answer is fresh in the browser's own terms (a
  `fetch()` is a raw resource, which the per document reuse rule exempts). With no browser
  lifetime the editor's call reloaded the preloaded answer: on `next start` every load sent the
  request twice, the second with the preload's headers and no initiator. With ten seconds the
  load sends it once.
- Every template write (save, rename, delete and Use for new presentations, on every transport)
  ends in the store's `templates.push`, which `server/root.ts` wraps so the push deletes the
  tagged CDN entry; the next `/new` reads the new default. The other parts move only with a
  deployment, which starts with an empty CDN cache.

`/deck` and `/embed` read the deck once per document: `loadDeckView` calls `getDeck` alone and
names the rest of the slides by the revision the payload carries. `getDeck` used an input revision
only for an RPC's cache header, so the earlier `deckRevision` call was an authorize and a
manifest read for nothing.

The proxy's check keeps the answer for a deck open to anyone (`via: 'open'`) for 60 s in Vercel's
Runtime Cache (`server/open-decks.ts`; an in-memory map on a checkout) and skips its read while the
entry holds. An owner's, a grant's or a link's answer is never kept, a request with a publish
token always reads, and an id that is not a slug answers 404 without a read. A share write
deletes the entry in its region. What the entry can get wrong: a deck made restricted or deleted
within the minute answers the check as open, so the page answers 200 with the You need access
page its own `getDeck` draws (no slide reaches the caller) where the check answered 404. Each
gated document costs one Runtime Cache read, and an open deck one write a minute per region.

Measured on `next start` of this tree (port 4368, load 12 to 32):

- `/new`: the document ends 6 to 10 ms after the request, first paint 44 to 72 ms at 1440, the
  editor ready (studio handle and settled stage) at 160 to 231 ms at 1440, 158 to 212 ms at 730
  and 711 to 807 ms at 390 (feel row E1, three runs); the first write accepted at 213 to 239 ms
  at 1440 and 216 to 224 ms at 730, and 992 to 1,016 ms at 390, over the 600 ms target as in
  every earlier local run. One `readDraftBase` request per load.
- `/deck/gt-brand`: 200; `/deck/<unknown>` and `/deck/bad%2Fid`: 404 with the page's body.
- `scripts/probes/new-write-probe.mjs` against the tmp store: every step ok.
- `landing.spec.ts` on the file store: 7 of 7, after two stale lines main shares were corrected
  (the created deck's asset count, which is the starting template's since the blank template
  lost its four in `b997e9f14`, and the save cell of an untouched draft, which holds no words
  since the product round).

The tmp store reads in milliseconds, so the check's saving shows only on Blob. A deployment of
the change should read `x-vercel-cache: HIT` on `/new` and on `/api/s/write.readDraftBase` after
the first request, no `Vercel-CDN-Cache-Control` header at the browser, and `/deck/gt-brand`'s
first byte without the 0.38 to 0.75 s read on the second document within a minute.

### On production (2026-12-17)

The first guard pass held: production `realtime.title.two-typers` was red twice at load 9, in
round 1 alone (a second word never showed live in the other browser while it was typed; no word
was lost). The same signature was red on the first realtime runs of `4f2074648` and `9f88747c6`.
The change touches no package code and the realtime Worker's bundle was unchanged; the draft's
writes on `/new` never raise the name prompt, so the prompt's place in the test is as before. On
Kevin's "Retry as is" the second pass promoted `24c3052e3` at 19:21:30Z as
`turboslide-caz7spqei` (smoke 61/61, walk 129 0 2 0, specs 9/9, check 1340 s at load 6;
production smoke 61/61; two-typers red once, in round 3, and green on the rerun).

Read on `https://www.turboslide.com` after the promote:

- `/new` is `x-vercel-cache: HIT` with its document's first byte at 44 to 151 ms.
- `/api/s/write.readDraftBase` answers `HIT`, or `STALE` past the minute (served at once while
  the CDN reads it again; the next request is `HIT` at age 2), in 18 to 39 ms. The browser sees
  `Cache-Control: public, max-age=10` and no `Vercel-CDN-Cache-Control`. One of fourteen browser
  loads met a miss and waited 2.7 s for the function.
- The editor on `/new` is ready (studio handle and settled stage) at 313 to 426 ms at 1440 in
  seven of eight loads (the eighth is the miss, 2.9 s), 324 to 402 ms at 730 and 351 to 442 ms at 390, against 629 to 864 ms warm
  and 3.1 to 3.7 s cold in `feel-after-prod-838ec74.md`. The identity lands after the mount and
  the editor adopts it (an anonymous label in every load); no console error.
- `/deck/gt-brand`'s first byte is 37 to 120 ms while the open deck answer holds, 0.83 s on the
  first request after it expired and 6.5 s on the first request after the promote, a cold
  function. `/deck/no-such-deck-xyz` and `/deck/bad%2Fid` answer 404.
