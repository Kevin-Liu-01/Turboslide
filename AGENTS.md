# AGENTS.md

Rules for anyone, human or agent, working in this repository. The specification is authoritative
where this file is silent; see "Where the specification lives" at the end.

## What this repository is

Turboslide is a block document with a validator and a grammar linter, and everything else is a
client of that one library (SPEC 1). The slides are the GT brand deck, unchanged; the theme is
`gt-ink-paper` (SPEC 2.1). Since 2026-09-11 the document also carries the freeform layout, the
primitive blocks and the palette and typography fields of `docs/freeform.md`, a recorded deviation
from SPEC 1 and 6.4 (the deviations list below). The chrome is the Prototemplate viewer shell
ported as source (SPEC 2.2).
The repo is a pnpm workspace (SPEC 3). The studio runs on Next.js 16.5 with Turbopack since the
rebuild (`docs/REBUILD.md`, which replaced SPEC 3's TanStack Start). Package ownership, file lists
and acceptance commands per milestone are in the milestone plan; the M1 acceptance is `pnpm check`.

## Code rules

- TypeScript strict, ESM everywhere, Node 24. Every package has its own `tsconfig.json` that
  extends `tooling/tsconfig/node.json` or `react.json` by relative path and lists its workspace
  dependencies under `references`; the root `tsconfig.json` references every package so
  `pnpm exec tsc -b` checks the whole tree.
- Dependency versions come from the catalog in `pnpm-workspace.yaml` (`"catalog:"`), which pins
  the exact versions of SPEC 3.2. Never write `latest` or a range. Workspace packages depend on
  each other with `workspace:*`, in the one-way direction of SPEC 3.3 item 3.
- Single quotes, two-space indent, semicolons, 100 columns (`pnpm format`). No `any`. Types, not
  interfaces, except where a library requires interface merging (say so in a comment). No default
  exports except where a framework requires one (Next's pages, layouts and `next.config.ts`,
  the Vitest, Playwright and tsdown configs, `eslint.config.js`). No barrel files: packages export TypeScript source through explicit
  subpath `exports` (`"./validate": "./src/validate.ts"`), one line per module (SPEC 3.3 item 2).
- Every package under `packages/` except `viewer`, `chrome` and (later) `native` is framework
  free: no React, no Vite, no `createServerFn`. `createServerFn` appears only under
  `apps/studio/src/server/` (SPEC 3.3 items 1 and 4). Headless Chromium never runs inside the web
  app (SPEC 3.3 item 7).
- Erasable TypeScript syntax only (`erasableSyntaxOnly` in `tsconfig.base.json`): the CLI and the
  contracts generator run their source directly through Node's type stripping, so no `enum`,
  namespaces or parameter properties, and relative imports inside those packages carry the `.ts`
  extension.
- Plain CSS: one `tokens.css` and one small CSS file per component, no Tailwind (SPEC 3.3 item 6).
  Since round four `packages/chrome/src/brand.css` carries the eleven `--ts-` identity tokens
  (gslides-parity SPEC-4 1.8) and `tokens.css` keeps every `--pt-` name and value (the one
  addition is the `--pt-select` block, recorded under the round four seams below). The design
  round (`docs/DESIGN.md` 2 to 6) adds the stacking layers (`--ts-layer-*`), the radius ladder
  (`--pt-radius-sm`, `--pt-radius`, `--pt-radius-lg`), the plate ring and classes (`--pt-ring`,
  `.pt-float`, `.pt-window`, `.pt-kbd`), the numerals token (`--pt-numerals`, `.pt-num`) and the
  one scrollbar every scroller draws; their numbers are `packages/theme/src/scale.ts`, pinned by
  `scale.test.ts`. A floating surface enters its layer through `packages/chrome/src/Layer.ts`
  (`useLayer`) and is placed by `packages/chrome/src/place.ts`; no file writes a z-index of 5 or
  more, a drop shadow, a scrollbar rule or `tabular-nums` of its own (the brand lint's
  `css/z-index`, `css/no-shadow`, `css/scrollbar` and `css/numerals`, which fail `pnpm check`
  since DR-D1#5, as do `css/chrome-alternates` and a corner off the ladder). From DR-D1#2 the colour
  declarations of `tokens.css` sit between `/* colors:generated:start */` and
  `/* colors:generated:end */` and are written by `node scripts/build-colors.ts` from
  `packages/theme/src/palette.ts`; edit the palette and regenerate, never the block by hand.
- Every control, toolbar button, menu item, handle and chip carries the Tooltip primitive
  (`packages/chrome/src/Tooltip.tsx`, `data-tip`). The plate shows its name and its key, read from
  the shortcut registry (`packages/chrome/src/menus/keys.ts`) where the control has a chord; the
  one sentence on what it does is the anchor's accessible description (`aria-description`), not
  drawn (docs/REBUILD.md section 9 decision 5). A native `title` alone does not count.
  `node scripts/tooltip-audit.mjs --base <origin>` walks the built client's pages and their menus,
  exits 1 on a miss and lists a control without the sentence (`--strict` fails on one). Icons are Heroicons 20
  solid from the theme sprite (`@turboslide/chrome/icons` over `sprite-ids.json`), never inline
  paths; a palette color is a theme token by name or one of the four semantic hues
  (`packages/schema/src/color.ts`), and a custom hex is a `color/off-palette` finding.
- Comments and docs in plain technical English, sentence case, no em dashes, no metaphors. Where a
  rule comes from the grammar or the spec, cite the section (`SPEC 5.1`, `DECK-GRAMMAR.md:22`,
  `head:11-176`).

## The agent surface

Every editor or agent write goes through one action of `packages/schema/src/actions.ts` and one
dispatcher (`@turboslide/agent/dispatch`); the store applies it through `applyWrite` (SPEC 7.1).
From M4 the studio hosts that table for agents (MILESTONES M4 item 1):

- `POST /api/actions/<id>?deck=<slug>` runs an action whose transports include `http`; `GET` on the
  same path returns its contract. The request rules live in `packages/agent/src/http/` (framework
  free, unit tested) and the studio route is an adapter: one JSON object as the input, 1 MB body cap
  (25 MB for asset uploads), `x-turboslide-author: agent:<runId>` (or `?author=`), `?force=1` (or
  `x-turboslide-force: 1`) to write past another author's lease, and one error body
  `{ error: { name, status, message, code?, pointer?, currentRevision?, current?, holder? } }`.
  An unknown field is 400 with `code: unknown_field` and the pointer to the extra key.
- `GET /api/agent` is the generated manifest (`packages/agent/generated/manifest.json`, with the
  execution rules) plus the instance facts: what has a handler here, what waits for a later
  milestone, whether a token is required, the attached studio pages. `/openapi.json`, `/llms.txt`
  and `/llms-full.txt` serve the committed generated files.
- `/mcp` is the MCP server over the SDK's streamable HTTP transport (`packages/mcp/src/http.ts`).
  One session binds one deck (`?deck=`) and one author at initialize; `deck_goto_slide` is listed
  while a studio page (`/edit` or `/deck`) is attached to that deck and runs in that page through
  `window.turboslide.studio` (`apps/studio/src/server/sessions.ts`, `components/useStudioSession.ts`).
- Authentication (SPEC 11): with `TURBOSLIDE_TOKEN` set every request to `/api/actions`,
  `/api/agent` and `/mcp` carries `Authorization: Bearer <token>`; without it the surface serves
  localhost only (X-Forwarded-Host, then Host) and answers 401 elsewhere. Server functions
  (`/api/s/<name>`) run the CSRF check of `apps/studio/src/server/next/route.ts`, which leaves
  the agent routes a bearer-token surface. `/api/export` and `/api/render` require the token only
  when it is set, because the editor's page reaches them without a header (the render route's
  thumbnail variant `?w=` stays open for the sidebar's `<img>` tags), and so do the two bundle
  routes (`docs/deck-transfer.md`). `TURBOSLIDE_TOKEN` is set on the production and preview
  environments of the `turboslide` project since 2026-09-11 (`docs/hosting.md` section 6 records
  the decision); the editor reaches its export and its bundle download through server functions
  and short-lived tickets, so the page never holds the token, and `turboslide deck push` and
  `deck pull` read it from `~/.config/turboslide/hosts.json`. Hosted, every POST to `/api/export`
  runs synchronously (`docs/hosting-chromium.md` section 4).
- Leases (SPEC 6.7) are enforced for agent authors from M4: a write by `agent:*` to a slide another
  author holds is 409 with the holder and the current document unless `force` is set; a human's
  write warns and goes through (`packages/store/src/lease.ts` `leasePolicyFor`). The editor takes
  a ten minute lease on the slide it edits.
- External writes reach an open editor over the store's watch channel within a second: the
  version records since the editor's revision are applied forward through the reducer and the
  banner names the revision and the author (`apps/studio/src/editor/controller.tsx`
  `adoptExternal`; it sat in `routes/edit.$deckId.tsx` until round four's merge 1 split the editor).

Adding an action: the parity chain below, then register its handler in the CLI
(`apps/cli/src/commands/mcp.ts` or `store-actions.ts`), in the studio's dispatcher
(`apps/studio/src/server/actions.ts`; the asset and material actions come from
`@turboslide/materials/actions` `registerAssetActions`, `judge.bundle` and `build.run` run the CLI
as a child process, renders and exports go through the render worker) and, for a window action,
in the editor's `on(...)` table (the freeform round's `block.align`, `block.distribute`,
`block.order` and `slide.setLayout` are there, running the schema's arithmetic and committing one
write; `deck.pack`, `deck.unpack`, `deck.push` and `deck.pull` are `cli` only because they take
paths on the caller's machine, and their hosted surface is the two bundle routes of
`docs/deck-transfer.md`). A window action whose handler needs Node (sharp, the capture
browser: `asset.add`, `asset.dither`, `material.capture`, `material.list`) is listed in
`apps/studio/src/server/agent-actions.ts` `SERVER_SIDE_WINDOW_ACTIONS`; the editor registers it
through `runDeckAction`, which validates the input with the action's schema and runs the same
deck dispatcher, and the write comes back over the watch channel. Export from the editor is
`export.run` through `apps/studio/src/server/download.ts` (the worker job, polled once a second,
signed one-time download URLs); PPTX is the one export target (docs/pptx.md; the Google Slides
exporter was removed on 2026-09-11 at Kevin's direction), and `export.check` is the CLI-only
read-back of a file. Name a new action in a test (the coverage test scans every `*.test.ts`,
`*.spec.ts` and `e2e/*.mjs` for the id, the MCP tool or the CLI command) and it appears in the four
skill tables through `pnpm generate:contracts`.

## The judge loop

`docs/judge-loop.md` is the procedure (SPEC 7.6). `turboslide judge bundle --out <dir>` packages
the evidence (renders in both themes, sheets with cell maps and the lint overlay, `lint.json` with
the gate, the document, the outline, the numerals per slide, the six lens instructions);
`scripts/judge-loop.mjs` runs the judges by lens, the skeptics, the fixers (only with `--fix`) and
the gate, through the Claude Agent SDK when installed, else the `claude` CLI in headless mode, else
with the judges skipped (`--runner none`), and writes `findings.json` (every entry with `slideId`
and `source`: `lint`, `judge:<lens>` or `skeptic`) and `gate.json` with a verdict. The loop writes
to a deck only under `--fix`, as `agent:judge-loop-<stamp>`, under a lease per slide.

## Parity chains

The theme has one source of truth and two copies that must agree (SPEC 5.1):

`Prototemplate/deck/parts/head.html` (lines 11 to 176 and 249 to 258) is ported once to
`packages/theme/src/gt-ink-paper/sheet.css` and `stage.css` under the `.ts-sheet` root class, and
the same values exist as data in `packages/theme/src/tokens.ts`. A vitest parses `sheet.css` and
asserts that the two agree. A change to a token, a size or a grid constant is made in `sheet.css`
and `tokens.ts` together; the test fails otherwise. `packages/theme/assets/sprite.svg` is the
sprite copied out of `head.html` (67 Heroicons plus `gt-mark` after the editor depth round added
the three text alignment glyphs; the ids are in `sprite-ids.json`) and `sprite.ts` is generated
from it. Since 2026-11-12 `gt-mark` is the GT logo, the refined globe, `LOGO.d` of Prototemplate
`src/lib/logo.ts` (bd177e93; sha256 4cd01651, held by `scripts/logo-pin.test.mjs`), on its
square box `24.3 24.3 207.4 207.4`; a box written for the 1213 by 771 monogram it replaced draws
the logo at its smaller side, at the box's left
(`packages/render/src/blocks/context.ts` `markSvg`, `block-css.ts` `.mark-block`).

A UI capability change walks the chain in this order (SPEC 7.5): schema and migration, mutation,
inspector control with label and `data-control`, action table entry, `pnpm generate:contracts`,
skill reference, docs, tests. The chrome is diffable against its source: every file under
`packages/chrome/src` records its Prototemplate origin and commit in `PORTED_FROM.json`, and the
`--pt-` tokens keep their names (SPEC 2.2).

## Dev server rules

These come from a measured incident (tanstack report section 6.3: a console-forwarding loop wrote
a 10.7 GB log in eleven minutes) and from the parallel-builder setup.

- The studio dev server runs on port 4321, always: `pnpm dev` is `next dev --port 4321`. No other
  port, no second server on one checkout.
- Only the agent whose task needs the studio starts it, and it stops it when done. Everyone else
  works without a server.
- `logging.browserToTerminal` stays `false` in `apps/studio/next.config.ts`: Next forwards a
  page's console warnings to the dev server's terminal by default. Never redirect the dev
  server's output to an unbounded file; `scripts/check.mjs` and `playwright.config.ts` cap or
  discard it.
- One browser page at a time: the machine is shared. Playwright runs with one worker.
- The dev server is never a build step. Anything the product needs in production is a server
  route or a server function, not a dev server hook.

- A round whose specification wrote an exception to these rules (Google Slides parity rounds
  two to four, the focus round and the design round) follows it as written in
  `docs/dev-server-exceptions.md`. An exception binds only its own round.

## Hosting

The studio is deployed to Vercel from `apps/studio` (the project `turboslide` in Kevin's team,
root directory `apps/studio`, `apps/studio/vercel.json`: framework `nextjs`, `pnpm run build`,
`pnpm install --frozen-lockfile`). Production deploys
come from the push to `main` and land on `turboslide.vercel.app`; a preview is `vercel deploy --yes
--archive=tgz` from the linked repository root (the root `.vercelignore` keeps the working tree's
derived folders out of the upload), and only the integrator and the verifier run it. `.vercel/`
and `.env.local` are written by the CLI on `link` and `env pull` and never committed.

`docs/hosting.md` is the reference. One selection per process (`@turboslide/store/select`):
`file` in a checkout, `tmp` inside a function without a Blob token (edits live for the instance and
the editor says so in a banner), `blob` with `BLOB_READ_WRITE_TOKEN` (the overlay under `/tmp`
mirrors the Vercel Blob store `turboslide-decks`). The function carries `decks/templates`,
`decks/gt-brand` without its assets and the renderer's runtime files at their repository paths
(`outputFileTracingIncludes` in `apps/studio/next.config.ts`), materialized on first use by
`apps/studio/src/server/root.ts`, which answers every path helper from the selection. Renders and exports run inside the function on `chrome-headless-shell` (the
recorded deviation below; `docs/hosting-chromium.md`), every POST to `/api/export` is synchronous
there, and verify never runs there. `node scripts/hosted-smoke.mjs <url>` probes a deployment (six
rows, exit 1 on a failure; a preview needs `VERCEL_OIDC_TOKEN` from `vercel env pull` in the
environment); `docs/archive/status/HOSTED-STATUS.md` records the round.

Round three adds the tiers of SPEC-3 2.5 behind environment switches. The realtime channel
(`@turboslide/realtime/select`, `selectRealtime(env)`) is `memory` on a checkout and in the tests,
`do` when `TURBOSLIDE_ROOM_HOST` names the realtime Worker, and `blob` hosted without it
(`BlobStore.write` per batch, a one second head poll, the presence roster and the comments index
shared across instances through records on the store since the focus round's third cycle while
live cursors stay per instance, and the title row says so). Identity is the sealed anonymous cookie `__Host-ts_id` (`apps/studio/src/server/auth/session.ts`)
under `TURBOSLIDE_SESSION_SECRET`; a hosted deployment without it derives the secret from
`TURBOSLIDE_TOKEN` and warns once. Accounts are better-auth over `node:sqlite` when
`TURBOSLIDE_AUTH_DB` is set and D1 when `TURBOSLIDE_ACCOUNTS=d1` is set, else anonymous only; mail is
captured with `TURBOSLIDE_MAIL=capture` on every preview. Documents move to a private Blob store
(`turboslide-private`) while assets stay on the public one (`turboslide-decks`), through
`turboslide admin migrate-storage`, one maintenance window per environment: a write freeze, a
parallel copy, a verify and a switch, with a rollback before `delete` on production (SPEC-3 8.9,
11.5; HR-K1#4b, `docs/hosting.md` 10).
`authorize()` runs in shadow mode (`TURBOSLIDE_AUTHORIZE=shadow`, the default; `enforce` after the
week SPEC-3 R3 and R5 name). `TURBOSLIDE_DOWNLOAD_SECRET` (16 bytes or more) is required on every
hosted environment and on a tmp store. `docs/hosting.md` (B2's this round) carries the
environment table and the runbook.

The account boundary of round three (the orchestrator's rule, above SPEC-3 where they differ):
no agent installs a Vercel Marketplace product, creates a paid resource, changes DNS, registers a
sending domain or signs up for any service. Resend is implemented and tested against fakes and
local backends (the memory and blob channels, the file and blob stores, `node:sqlite`,
`TURBOSLIDE_MAIL=capture`, the in memory and blob rate limit backends), and `docs/hosting.md`
names the exact steps and variables Kevin sets to turn each one on. Previews and production run on the degraded tiers this round
(multiplayer over the blob channel, anonymous identity with the name prompt, magic link disabled
with the row saying why) and the verifier measures them as they are. A second Blob store
(private) may be created through the vercel CLI if SPEC-3 11.4 needs it, because Blob is part of
the project's storage and not a Marketplace install; the storage migration runs on the preview
store first and on production only after the verifier has proved the freeze, the switch and the
rollback (HR-K1#4b). The WAF rules ship as `firewall/rules.json` and are applied in log mode only,
through the Vercel API from the ship step, if the plan accepts them; a refusal is recorded and
never worked around. `TURBOSLIDE_AUTHORIZE` ships in shadow mode on production (SPEC-3 R8) so no
existing deck link breaks. At merge 2 the preview and production environments of the Vercel
project hold `TURBOSLIDE_TOKEN` and `BLOB_READ_WRITE_TOKEN` only; the merge 2 preview carried
`TURBOSLIDE_MAIL=capture`, `TURBOSLIDE_AUTHORIZE=shadow`, `TURBOSLIDE_SESSION_SECRET` and
`TURBOSLIDE_DOWNLOAD_SECRET` as per deployment variables (`vercel deploy -e`, values generated
and never printed), and the ship step sets the two secrets on the project's production
environment with Kevin before the deploy (a blob store refuses to mint an export token without
`TURBOSLIDE_DOWNLOAD_SECRET`).

## Installs and dependencies

- `pnpm install` runs once, by the scaffolder or the integrator. Never run `pnpm install` while
  another builder may be installing. If a package needs a dependency, add it to that package's
  `package.json` (and to the catalog if it is new) and tell the integrator in the report; do not
  install it.
- `pnpm-workspace.yaml` carries `allowBuilds` because pnpm 11 refuses unlisted build scripts. A
  new dependency with an install script needs an entry there, decided explicitly.
- `pnpm check` starts with `pnpm install --frozen-lockfile`, so the lockfile is always committed
  and current.

- Round three catalog entries (SPEC-3 0.20, 0.23, 0.25, 0.27, 2.5, 8.10; merge 1): `better-auth`
  (1.7.31 since 2026-12-24), `kysely` 0.29.5, `dompurify` (3.5.2, with the pinned `jsdom` and
  `@types/jsdom` 30.0.0), `resend` 6.28.0, `ulid` 3.0.2; `sharp` bumped to 0.35.4 (GHSA-rgj7-g3m4-5g8c). A
  builder names a package and its version in `docs/gslides-parity/build-3/<key>.md`; the
  integrator adds it to the catalog and to the consuming package's `package.json` and installs
  once. `ulid` is in the catalog and attached to no package yet.
- `pnpm-workspace.yaml` carries an `overrides` block since round three: `pptxgenjs>image-size` is
  removed (`-`) because pptxgenjs never loads it (its Node path requires the module name `sizeof`)
  and no image-size release fixes its two advisories; `pnpm audit --prod --audit-level=high` is
  clean with it (check step 28 of SPEC-3 16.1).
- The per checkout agent token lives at `.turboslide/token` (SPEC-3 7.7), gitignored with the rest
  of `.turboslide/`. Never print it, and never print `TURBOSLIDE_TOKEN`, a cookie value or a key.
- Round four catalog entry (SPEC-4 0.31; day 0): `@vercel/functions` 3.9.7, attached to
  `apps/studio` for `waitUntil` (SPEC-4 names no version; the newest release on 2026-09-14 was
  pinned). Two workspace edges joined the graph: `@turboslide/theme` depends on
  `@turboslide/effects` (`brand.ts` imports `bayer8`) and `@turboslide/chrome` on
  `@turboslide/theme` (`TurboslideMark.tsx` imports the geometry module); both point down the one
  way direction. A builder names a package and its version in
  `docs/gslides-parity/build-4/<key>.md` and the integrator installs once.
- Polish two catalog entries (`docs/POLISH-2.md` 5.1; P2-D#1): `fumadocs-core` 16.16.2 and
  `fumadocs-mdx` 15.4.6, pinned exactly and attached to `apps/studio` for `/docs` (the MDX pages
  under `apps/studio/content/docs`, compiled at build, headless: no fumadocs-ui, Tailwind or
  Pagefind).

## Ownership and git

- Builders own disjoint packages and create or edit only the paths their task assigns. The
  scaffold placeholders (`src/index.ts` in every package) are meant to be replaced by their owner.
- Never `git add -A`. Run git commands only when the task lists them. Commits in this repository
  use the repo-local identity (`git config --local user.email`).
- Nothing is claimed done until the acceptance commands exit 0 and the report files named in the
  milestone plan exist. A claim about a deck names the revision.

- Round three: ownership is the "Owns" lists of `docs/archive/gslides-parity/MILESTONES-3.md`; a change
  needed in another builder's file is a request in `docs/gslides-parity/build-3/<key>.md` and the
  integrator makes it or reassigns it. `pnpm generate:contracts` is run by B1 and the integrator
  only; `pnpm install`, `pnpm build` and `vite build` are the integrator's (the one exception is
  the B5 row under the dev server rules). Nothing is committed until the ship step.
- Round four: ownership is the "Owns" lists of `docs/archive/gslides-parity/MILESTONES-4.md` with the day 0
  amendments of `docs/gslides-parity/build-4/integrator.md` section 3; a request goes in
  `docs/gslides-parity/build-4/<key>.md` and the integrator makes it. From merge 1
  `apps/studio/src/editor/controller.tsx` is B4's, and `editor/EditorRoot.tsx`,
  `editor/shell-bridge.tsx`, `routes/-edit-search.ts` and the route files are B3's. From merge 2
  (b2.md R8, b3.md R10): B2 owns `apps/studio/src/routes/home.tsx` and `home.css`,
  `apps/studio/src/components/home/**` (the nine bands, `HomeLink.tsx`, `HomeEditor.tsx`,
  `Shot.tsx`, `SpriteIcon.tsx`, `copy.ts`, `facts.ts`, the generated `facts-data.ts`, `shots.ts`
  and `shots.json`, the three tests), `apps/studio/e2e/home-page.spec.ts`,
  `scripts/build-home-assets.ts` and `apps/studio/public/home/**` (generated, never edited by
  hand; `facts-data.ts` is a checked copy of ten values of `packages/theme/brand/facts.json` with
  its sha256, and `build-home-assets.ts --check` and `facts.test.ts` fail when the facts file moves
  on); B3 owns `apps/studio/src/routes/-recent.ts`, `-recent.test.ts`, `-link-slot.tsx`,
  `-access-page.tsx` and `apps/studio/src/components/PresenterPage.tsx` beside the route files.
  Nothing is committed until the ship step; the untracked `packages/native/wasm/` files of a local
  build are never committed before B4 replaces them with CI's outputs and `BUILD-RECORD.json`.

## Acceptance

`pnpm check` runs `scripts/check.mjs`: the M1 acceptance chain from the milestone plan followed by
the M2 format gate (`pnpm format:check`, step 19), the two steps of the Google Slides parity round
(20 and 21) and the three of round two (22 to 24, gslides-parity SPEC-2 11.1: the fixture deck
exported in both modes with the flatten report perfect, `turboslide fonts build --check`, and the
conversion fidelity gate `scripts/canvas-fidelity.mjs` over the GT deck and the two templates at
0.5 percent), in order, stopping at the first failure; step 25 is the container verification of
SPEC-2 11.3, run when a Docker daemon answers and skipped otherwise. `node scripts/check.mjs
--list` prints the steps; `--only 4,5` and `--from 6` run parts of it. The runner skips the two
steps that read the Prototemplate checkout when `/Users/kevinliu/repos/Prototemplate/deck` (or
`TURBOSLIDE_PROTOTEMPLATE_DECK`) is missing, which is the case in CI, skips step 23 without the
fonts venv (`.turboslide/venv`) and step 25 without Docker, and starts and stops the dev server for
the steps that need it with `TURBOSLIDE_EXPORT_BATCH=3`, the batch size `export-batch.spec.ts`
drives. Step 21's spec list carries the round two specs (`canvas.spec.ts`, `objects.spec.ts`,
`text-styles.spec.ts`, `tables.spec.ts`, `charts.spec.ts`, `hygiene.spec.ts`,
`export-batch.spec.ts`). `docs/archive/gslides-parity/BUILD-STATUS-2.md` records the merge 2 run.

Each milestone's and round's lines beyond `pnpm check`, with the runs that passed them, are in
`docs/acceptance-history.md`.

Type checking: `pnpm --filter @turboslide/studio exec next typegen` must run before `tsc -b`
because `next-env.d.ts` and the route types under `apps/studio/.next/types` are generated and
git-ignored (check step 2). `tsc -b` writes declaration
output to `<package>/dist/types` (project references need it); run `pnpm typecheck` once after a
clone so editors resolve cross-package imports.

Tests: root `pnpm test` runs vitest with every folder under `packages/` and `apps/cli` as a
project. A package that needs jsdom (`viewer`, `chrome`) adds its own `vitest.config.ts` and the
`jsdom` dependency. Browser tests live in `apps/studio/e2e` and run through the root
`playwright.config.ts` (`pnpm exec playwright test apps/studio/e2e/<spec>`), which reuses a
running 4321 server or starts one.

## Chromium

Rendering uses the full Chrome for Testing binary, never the headless shell (SPEC 3.2, 5.3), with
`--use-gl=angle --use-angle=metal --ignore-gpu-blocklist` on macOS and
`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` on Linux.

Measured on 2026-09-10 while scaffolding: `playwright-core` 1.62.1 installs Chromium revision
1234 (Chrome for Testing 151.0.7922.34), not the `chromium-1217` build (147.0.7727.15) that the
spec names and that the deck's `shoot-slide.mjs` hard-codes at
`/Users/kevinliu/Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`.
The pixel comparison against `shoot-slide.mjs` (`scripts/compare-to-shoot.mjs`) is only meaningful
on the same build, so `@turboslide/headless` resolves the executable in this order:
`TURBOSLIDE_CHROME` if set, then that `chromium-1217` path if it exists, then
`chromium.executablePath()` from `playwright-core`. CI installs with
`pnpm exec playwright-core install --with-deps chromium` and records the renderer string in every
`RenderRecord` (SPEC 4.2).

## Contracts between builders that the scripts assume

The outputs, seams and models the scripts and builders rely on (render and import JSON, slide
numbering, contract generation, the agent API, deck bundles, the canvas model and each round's
seams) are in `docs/builder-contracts.md`. Read the entries for a package before changing what it
writes or reads.

## Deviations from the spec, recorded

The deviations recorded from M1 to round four (2026-09-10 to 2026-09-14) are in `docs/archive/deviations.md`. A later deviation is recorded in its round's specification.

- The interface faces (Kevin, 2026-10-31: "also use more katagami everywhere"; 2026-11-01: "make
  the whole turboslide in katagami text"): SPEC 2.2 and DECK-GRAMMAR.md:24 set the chrome in
  Inter. Every route's chrome now draws Katagami Text and Katagami Mono through `--pt-text`, `--pt-display` and `--pt-mono`, set once in
  `packages/chrome/src/brand.css` while `tokens.css` keeps its values; the slides keep their
  theme's faces under `.ts-sheet`, and the brand lint's `css/inter-only` holds both halves
  (`docs/brand.md` section 10, "The interface faces").

## License

The repository license is SPEC open question 14 and is Kevin's decision. MIT (`LICENSE`,
copyright 2026 Kevin Liu) is the provisional choice, matching Glyphfield. If the repository stays
public under MIT, the GT deck and its licensed photographs move to a private `decks/` overlay
(SPEC 11).

## Where the specification lives

The specification is `docs/spec/SPEC.md`, the milestone plan `docs/spec/MILESTONES.md`, and the
three experiment reports are under `docs/spec/experiments/`. They were written on 2026-09-10 in a
session scratchpad that was cleared the same day and were recovered from that session's transcript
(`docs/spec/README.md` records the provenance and what was not recoverable: the three candidate
designs and the M1 evidence directory). The recovered text is as written, so it still names the
scratchpad paths and cites private material; whether `docs/spec/` stays in this public repository
or moves to a private overlay is Kevin's decision (SPEC 11, open question 14). A SPEC citation in
code (`SPEC 5.1`) is checked against `docs/spec/SPEC.md`.

## The rounds since 2026-09-19

Each round after the focus round has its own specification and keeps its evidence under `docs/gslides-parity/<round>/`. The binding documents are `docs/FOCUS.md` (the core set, the matrix and the ship gate of section 6.2), `docs/REALTIME.md` with `docs/CLOUDFLARE.md` (the realtime round) and `docs/NEXT.md` (the next program). A closed round's specification is a record. The last push of Round 1 moved the closed specifications to `docs/archive/rounds/` (`docs/NEXT.md` 5.2 item 4). In Round 1 the lanes and the files each lane owns are `docs/NEXT.md` 4.1.6, and a lane writes its requests in `docs/gslides-parity/round1/build/<key>.md`. The index of every document is `docs/README.md`.

`docs/README.md` "Rounds by date" lists each round's specification, dates and evidence folder.
