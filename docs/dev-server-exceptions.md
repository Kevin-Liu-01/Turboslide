# Dev server exceptions

Moved from `AGENTS.md` on 2026-12-10. Each round below wrote an exception to the dev server
rules in `AGENTS.md`; an exception binds only its own round, and every other rule there still
holds.

- The written exception for the Google Slides parity round two (`docs/archive/gslides-parity/SPEC-2.md`
  0.43, `docs/archive/gslides-parity/MILESTONES-2.md`): a builder whose row names a port runs their own
  server as `TURBOSLIDE_STORE=tmp node_modules/.bin/vite dev --port <port>` from `apps/studio`,
  always with the tmp store so no spec writes `decks/`, stops it before returning, and never
  touches 4321, 3005 or another builder's port. Playwright runs against that server with
  `PLAYWRIGHT_BASE_URL=http://localhost:<port>` (`playwright.config.ts` reads it as `baseURL` and
  defines no `webServer` when it is set). Playwright runs never overlap on the shared machine:
  take `.turboslide/e2e.lock` with `mkdir .turboslide/e2e.lock` before `playwright test`, `rmdir`
  it after, and wait while it exists. `scripts/check.mjs` keeps 4321.

- The written exception for the Google Slides parity round three (`docs/archive/gslides-parity/SPEC-3.md`,
  `docs/archive/gslides-parity/MILESTONES-3.md`): the round two form stands with two additions. The
  channel is fixed to `memory` so no spec needs a service, and a tmp store refuses to mint an
  export token without `TURBOSLIDE_DOWNLOAD_SECRET` (SPEC-3 8.10, `apps/studio/src/server/tokens.ts`),
  so every builder's server that exports sets it to an obviously fake value of 16 bytes or more.
  From `apps/studio`:

  `TURBOSLIDE_STORE=tmp TURBOSLIDE_REALTIME=memory TURBOSLIDE_DOWNLOAD_SECRET=<16 or more fake bytes> node_modules/.bin/vite dev --port <port>`

  | Port | Who                                               | Notes                                                                                                                        |
  | ---- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
  | 4321 | the integrator, the verifier, `scripts/check.mjs` | the file store; started and stopped by them alone                                                                            |
  | 4331 | B2 (realtime, store, the edit route)              | `realtime.spec.ts`                                                                                                           |
  | 4332 | B3 (identity and accounts)                        | plus `TURBOSLIDE_AUTH_DB=.turboslide/auth-b3.sqlite` and `TURBOSLIDE_MAIL=capture`; `accounts.spec.ts`, `agent-http.spec.ts` |
  | 4333 | B4 (security and the check chain)                 | `security.spec.ts`, `window-api.spec.ts`                                                                                     |
  | 4334 | B5 (dithers, layout shift, route fixes)           | `dither.spec.ts`                                                                                                             |
  | 4335 | B6 (the chrome)                                   | `presence`, `comments`, `share` and `versions-by-author` specs, `scripts/tooltip-audit.mjs`, `lint --chrome`                 |
  | 4336 | the verifier                                      | the parity audit and the rows of VERIFICATION-3                                                                              |
  | 4344 | B5's `vite preview` of a production build         | `scripts/layout-shift-audit.mjs` (SPEC-3 9.4)                                                                                |

- The `vite build` exception (round three, row B5 only): the layout shift audit runs against
  `vite preview` of a production build on 4344, so B5 may run `node_modules/.bin/vite build` inside
  `apps/studio` for that row alone. Nobody else builds; the integrator builds everything else.

- The written exception for the Google Slides parity round four (`docs/archive/gslides-parity/SPEC-4.md`,
  `docs/archive/gslides-parity/MILESTONES-4.md`): the round three form stands with one more variable.
  Round three's identity runtime refuses every request without `TURBOSLIDE_SESSION_SECRET`
  (`apps/studio/src/server/auth/secret.ts`; a tmp store has no state folder to mint it from and
  the server answers 500 on every route), so a builder's server sets both secrets to obviously
  fake values of 16 bytes or more, the way `playwright.config.ts` does for its own server. Nobody
  builds this round either: `pnpm build`, `vite build` and the node-server and Vercel builds are
  `scripts/check.mjs`'s and the integrator's. From `apps/studio`:

  `TURBOSLIDE_STORE=tmp TURBOSLIDE_REALTIME=memory TURBOSLIDE_SESSION_SECRET=<fake> TURBOSLIDE_DOWNLOAD_SECRET=<fake> node_modules/.bin/vite dev --port <port> --strictPort`

  | Port | Who                                               | Notes                                                                                                                                                                                                                                  |
  | ---- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | 4321 | the integrator, the verifier, `scripts/check.mjs` | the file store; the `/new` boot probe at every merge; check step 31 builds and serves the node-server output here and fails when something already answers                                                                             |
  | 4341 | B1 (brand assets, tokens, chrome mark)            | the tile and chrome checks, the selection screenshots                                                                                                                                                                                  |
  | 4342 | B2 (the `/home` route)                            | `home-page.spec.ts`, `lint --chrome --url .../home`, `tooltip-audit.mjs --only /home`                                                                                                                                                  |
  | 4343 | B3 (routes and transitions)                       | the `home`, `editor`, `present`, `landing` and `viewer` specs; `perf-budget.mjs --only routes,transitions --runs 1 --report` as a smoke                                                                                                |
  | 4344 | B4 (editor actions and render)                    | the `filmstrip`, `viewer`, `window-api` and `undo` specs; the same number as round three's preview port, so B4's server is down before `pnpm check` reaches step 27, which treats anything answering on 4344 as the production preview |
  | 4345 | unassigned (B5 runs no server)                    |                                                                                                                                                                                                                                        |
  | 4346 | the verifier                                      | the parity audit, the perf budget's rows on a preview or production, `vite preview` of an existing `apps/studio/dist` for a local comparison                                                                                           |

  The dev server measures nothing: every number of SPEC-4 section 4 comes from the node-server
  build (check step 31) or a preview deployment, and a builder's run on a dev server is a smoke.

- The written exception for the focus round (`docs/FOCUS.md`, the binding specification;
  `docs/gslides-parity/focus/build/integrator.md` and `BUILD-STATUS.md` the record): the round
  four form stands, with the two secrets at 32 characters or more (`apps/studio/src/server/auth/
secret.ts` refuses a shorter session secret and the server answers 500 on every route). From
  `apps/studio`:

  `TURBOSLIDE_STORE=tmp TURBOSLIDE_REALTIME=memory TURBOSLIDE_LOCAL_OPEN=1 TURBOSLIDE_SESSION_SECRET=<32 or more fake characters> TURBOSLIDE_DOWNLOAD_SECRET=<32 or more fake characters> node_modules/.bin/vite dev --port <port> --strictPort`

  | Port | Who                                                                               | Notes                                                                                                                                                                                                                                       |
  | ---- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | 4321 | the integrator, the verifier, `scripts/check.mjs`                                 | the file store; the `/new` boot probe and `new-write-probe.mjs` at every merge; the check starts the dev server for steps 17, 18, 20, 21 and 26, stops it before step 31 serves its node-server build here, and starts it again for step 32 |
  | 4361 | b1 (the surface: the menu model, the toolbar, the palette, the right click menus) | the surface probe as a smoke                                                                                                                                                                                                                |
  | 4362 | b2 (text and slides)                                                              | the text and filmstrip smokes                                                                                                                                                                                                               |
  | 4363 | b3 (objects: shapes, lines, pictures, arrange)                                    | the objects smokes, `scripts/canvas-fidelity.mjs` under the lock                                                                                                                                                                            |
  | 4364 | b4 (the drivers)                                                                  | the probe's `--core` mode and `apps/studio/e2e/core/*.spec.ts` while they are written                                                                                                                                                       |
  | 4365 | b5 (documents: README, `docs/readme/**`, the /home copy)                          | the README pictures as a smoke                                                                                                                                                                                                              |
  | 4366 | b6 (access, sharing and collaboration)                                            | `roles`, `comments`, `share` and `security` specs, in shadow and in enforce mode (`TURBOSLIDE_AUTHORIZE=enforce` on the server)                                                                                                             |
  | 4367 | the integrator                                                                    | the merge smokes and `node scripts/probes/core-gate.mjs --base http://localhost:4367` beside 4321                                                                                                                                           |
  | 4368 | unassigned                                                                        | spare                                                                                                                                                                                                                                       |
  | 4369 | b7 (the server: the write path, the head read on the blob tier)                   | `new-write-probe.mjs`, the draft picture probe                                                                                                                                                                                              |

- The written exception for the design round (`docs/DESIGN.md`, the binding specification; its
  lanes' notes under `docs/gslides-parity/design-round/`): the focus round's form stands, with the
  identity database, the captured mail, the overlay folder and the local open switch per lane, on
  `vite.no-watch.config.ts` for any row run or picture. From `apps/studio`:

  `TURBOSLIDE_STORE=tmp TURBOSLIDE_OVERLAY_DIR=.turboslide/<key>-overlay TURBOSLIDE_REALTIME=memory TURBOSLIDE_LOCAL_OPEN=1 TURBOSLIDE_AUTH_DB=.turboslide/auth-<key>.sqlite TURBOSLIDE_MAIL=capture TURBOSLIDE_AUTH_RATE_LIMIT=off TURBOSLIDE_SESSION_SECRET=<32 or more fake characters> TURBOSLIDE_DOWNLOAD_SECRET=<32 or more fake characters> node_modules/.bin/vite dev --port <port> --strictPort`

  | Port | Who                                                           | Notes                                                                                       |
  | ---- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
  | 4661 | D1 (the foundation: tokens, layers, placement, colour, fonts) | its rows of `core/chrome.spec.ts` and `core/export.spec.ts`, the pictures of `d1/`          |
  | 4662 | D2 (the editor's surfaces)                                    | the `chrome.layers.*`, `chrome.radius.*` and `chrome.scroll.*` rows                         |
  | 4663 | D3 (the themes)                                               | `core/brand.spec.ts`, `e2e/agent-http.spec.ts`'s theme rows                                 |
  | 4664 | D4 (the landing)                                              | `core/home.spec.ts`                                                                         |
  | 4665 | D5 (the other pages)                                          | `core/decks.spec.ts`, `core/present.spec.ts`, the share spec's sign in rows                 |
  | 4670 | the lane holding `.turboslide/build.lock`                     | `PORT=4670 node apps/studio/.output/server/index.mjs` for readings on the node-server build |
  | 4671 | D1's second server                                            | a second origin when a D1 reading needs one                                                 |

  The switch of the round: one `MenuSetting`, `advancedTools`, off by default and remembered per
  browser under `ts-editor-settings`; one row, Tools > Advanced tools (`tools.advancedTools`, a
  check row after Check slides); one flag, `advanced: true`, on a `MenuItem`, a `ToolbarControl`,
  the object form of a `ContextEntry`, a `PaletteEntry` and a Format options section; one
  predicate, `isPresent`, which also hides every Later stub while the switch is off. Hidden, never
  disabled, never deleted: a parked row leaves the menu bar, the toolbar, the right click menus,
  Search the menus, the shortcuts dialog and the bottom bar's view buttons; its block still
  renders; its actions stay on the CLI, MCP, HTTP and window transports and the skills document
  them as advanced. A driver flips the switch through the product (`menu.tools.advancedTools`) and
  reads it from `describe().state.settings.advancedTools` or `.pt-viewer[data-advanced-tools]`.
  The rule for bringing a feature back is docs/FOCUS.md section 8: its rows join the matrix, pass
  on a preview and on production, and only then lose the flag; a feature returns whole or not at all.

  The test matrix (docs/FOCUS.md section 6): `docs/gslides-parity/focus/core-matrix.json`, 390
  rows with stable ids `area.feature.interaction`, read in place by `scripts/probes/core-matrix.mjs`
  (validated on load; `parkedFeaturesOf` and `shipVerdict` compute rule 4 of section 1 and the
  exit rule of 6.2). Two drivers: `node scripts/probes/editor-walk-probe.mjs --core --base
<origin>` (its own walk over the parity walk's helpers, `scripts/probes/core-walk/`, one module
  per area, the scratch deck from `/new` trashed and deleted forever at the end) and the seven
  `apps/studio/e2e/core/<area>.spec.ts` (created and torn down through the product, one context per
  file, a second person a second context, no fixture and no disk). `node scripts/probes/core-gate.mjs
--base <origin> [--out <dir>] [--parked docs/gslides-parity/focus/ship-<commit>.json]` runs both,
  merges every row by id, writes `core-matrix.md` and `core-gate.json` (with the `results` map by
  id), asserts `retries` zero and
  exits 1 on any failed, not driven or no step row outside the committed parked list; against a
  localhost base it takes `.turboslide/e2e.lock` itself for the whole run, so a caller never holds
  the lock while it runs; against a deployment it needs no lock and sends `VERCEL_OIDC_TOKEN` as
  `x-vercel-trusted-oidc-idp-token`. Check step 32 is the gate against the runner's server. A row
  the orchestrator's ruling (3) marks manual (`manual: <the obstacle>` in the matrix, a step in
  `docs/gslides-parity/focus/manual-checklist.md`) is recorded not driven with its reason, is never
  counted as passed, parks no feature and fails no ship; a failed manual row fails like any other.
  A not driven row is never reported as passed, anywhere. The README carried a section "What
  works today" rendered from the matrix until 2026-11-12, when the short README replaced it and
  its renderer left step 19. The evidence the gate, the probes, the layout shift
  audit and the audit scripts write under `docs/gslides-parity/focus/verification/` (the JSON and
  the generated layout shift reports) and the audits' JSON under `focus/audit-*/` and
  `return/audit-*/` are in `.prettierignore` as written, the rule the earlier rounds' evidence
  folders carry, so a regenerated file never fails step 19; the hand written notes beside them
  stay under the formatter. The acceptance of a ship (6.2): every core row of every
  feature not in the committed parked list passes on the preview built from the ship's commit and
  on production after the alias moves, in the last run of each origin, with the run ledger in the
  ship note and `retries` zero; a row that passes only on a rerun with no code change is flaky and
  fails the ship. `scripts/tooltip-audit.mjs` runs in two passes, the default view and `--advanced`.

  The second cycle of the round (2026-09-16; `docs/gslides-parity/focus/build/BUILD-STATUS.md`
  "Cycle 2"): the click model of `docs/gslides-parity/focus/AMENDMENTS.md` A1 is the canvas rule
  (one click selects an object with the ring, the handles and the chip and places no caret; a
  pointer down anywhere inside a selected object drags it, the whole selection when several are
  selected; a double click on a text object opens the session with the caret at the point; a
  printable key on a selected text object starts the session over the whole text; Enter starts it
  with the caret at the end; Escape returns to the object and a second Escape clears the
  selection), so a spec that types into a run enters by a double click, never a single click.
  Insert > Shape, Insert > Line and Format > Borders & lines are parked whole at the first ship
  under the orchestrator's ruling (1) (FOCUS.md section 4); the ship's parked list is
  `parkedFeatures: ["shapes", "lines"]` (`docs/gslides-parity/focus/verification/parked-cycle2.json`
  until the ship names its commit), the walk drives their rows with the switch on as the evidence
  for the return, and the two features return whole under FOCUS.md section 8. A dev server a lane
  measures against runs on `apps/studio/vite.no-watch.config.ts` (`-c`, the watcher blind to the
  repository, HMR on) so another lane's save cannot remount the page mid run, and no lane edits a
  source file while any Playwright or probe run is on the checkout's servers. Two preview only
  arrangements of the drivers step around Vercel Authentication and never around the product (the
  card Download's bytes fetched with the OIDC header, the hero row's speculation rules removed
  before the click); production and localhost run both rows as written. The store's second cycle
  rules (a deadline on every Blob call, the listing joined with the instance's mirrors, a
  `version.restore` record as an external checkpoint, `readEditorDeck` at the head, the proven
  record and sidecar reads, no cached null on the blob tier) are `docs/hosting.md` "Reads"; the
  third cycle's (every call cancelled underneath at its deadline, 10 s for a read, 20 s for a
  document put and 90 s for a twin put, the hosted collection's head poll at 1 s and one at a
  time, a version record read through the store's head before its public URL, the presence
  roster and the comments index shared across instances through records on the store) are the
  same section and `packages/store/src/presence-store.ts`.
