# Acceptance history

Moved from `AGENTS.md` on 2026-12-10. `AGENTS.md` "Acceptance" says what `pnpm check` runs; this
file holds each milestone's and round's lines beyond it and the runs that passed them.

The M4 lines beyond `pnpm check` are the skills and coverage vitest files
(`packages/agent/src/__tests__/{skills,coverage}.test.ts`), `apps/studio/e2e/agent-http.spec.ts`
and `node apps/cli/e2e/mcp-http.mjs` against a server on 4321 (the script starts one when nothing
answers and stops it), `turboslide judge bundle` and `scripts/judge-loop.mjs` (docs/judge-loop.md).

The M5 lines beyond `pnpm check` are in the M5 section of the milestone plan: the zero-escape
re-import with identical ids (`scripts/check.mjs` steps 8 and 12 now gate on zero escapes and
compare every slide), `asset dither --all-two-tone --from-recorded --verify-cells`, the liquid
metal `material capture` against `decks/gt-brand/assets/liquid-metal-diamond.recipe.json`, a site
capture with the `gt-site` recipe, `cargo test`, the native build with the parity test, the
native PPTX gate in the container, and the lint fixture index. `docs/archive/status/M4-M5-STATUS.md` records the
run with its numbers. `pnpm-workspace.yaml` lists `packages/native/npm/*` (the per-platform addon
packages `@turboslide/native` depends on optionally) so the frozen-lockfile install in the render
worker image resolves them.

All 18 M1 steps passed on the M1 tree (2026-09-10, 219 s on Kevin's machine with the Prototemplate
checkout present); `docs/archive/status/M1-STATUS.md` records every step with its measured numbers. All 19 steps
pass on the M2 tree (2026-09-10, 145.4 s on the same machine); `docs/archive/status/M2-STATUS.md` records them
with the rest of the M2 acceptance list. All 19 steps pass on the M3 tree (2026-09-10, 163.4 s on
the same machine) and the five other M3 lines pass against a server on 4321 started and stopped by
the verifier; `docs/archive/status/M3-STATUS.md` records them. On the M4 and M5 tree (2026-09-11, the same
machine, the render worker image building alongside) steps 1 to 18 passed in 265.6 s of step time,
step 19 failed once on two unformatted files of the fix round and passed alone after they were
formatted, and every M4, M5 and M6 item 1 line plus the directive's lines passed: the container
gate on the rebuilt image in 348 s, the Slides exporter (since removed) as a dry run in both
modes, the judge loop as written with its runner dropped at the preflight; `docs/archive/status/M4-M5-STATUS.md`
records them with the numbers. On the bare scaffold only steps 1 to 6 passed (install, route
generation, contracts generation, `tsc -b`, vitest, build plus the client bundle check).

The hosting round's lines beyond `pnpm check` (2026-09-11) are a preview deploy of the tree,
`node scripts/hosted-smoke.mjs <preview>` at 6 of 6, one synchronous export on it, and the
integrator's preview drives (`docs/archive/status/hosted-evidence/README.md`). On the hosting tree steps 1, 2 and
4 to 19 passed (271.9 s of step time; step 3 failed as written on the uncommitted generated files,
was verified by regeneration and diff, and passed alone after the paths were staged), the preview
`turboslide-8ueqvr3ej` answered the six rows and a one-slide flatten export in 7.46 s with
`perfect: true`; `docs/archive/status/HOSTED-STATUS.md` records them with the numbers, the production URL facts
and what Kevin must decide.

The editor depth round's lines beyond `pnpm check` (2026-09-11 to 12) are a preview deploy of the
tree, `node docs/archive/status/editor-depth-drive.mjs <preview>` (one Playwright page at 1440 by 900 through
the head and density, a deck from the GT template, the Insert menu's primitives, the freeform
switch, drag with guides, resize, align, palette and custom colors with the lint mark, typography,
a drag across columns, tooltips, the menu's Perfect export, the bundle round trip and present),
`node scripts/tooltip-audit.mjs --base <built client>` at zero misses, `turboslide export check` on
the exported files, `turboslide deck pull` and `deck push` against the preview, and eight writes
through `POST /api/actions` landing in the Blob store; `docs/archive/status/EDITOR-DEPTH-STATUS.md` records the
run with its numbers and `docs/archive/status/editor-depth-evidence/` holds the screenshots and tables. On that
tree steps 4 to 19 passed (step 3 fails as written on the uncommitted generated files and passes
by regeneration and diff; step 5 timed out twice on the material capture test while other
worktrees' servers loaded the machine and passed alone and on the rerun).

Round three's lines (`docs/archive/gslides-parity/SPEC-3.md` 16.1; `docs/archive/gslides-parity/BUILD-STATUS-3.md`):
`pnpm check` is 28 steps; step 26 runs the eight two browser specs of the round against the
runner's server on the memory channel with `TURBOSLIDE_AUTH_DB=.turboslide/auth.sqlite`,
`TURBOSLIDE_MAIL=capture`, `TURBOSLIDE_LOCAL_OPEN=1` and `TURBOSLIDE_AUTH_RATE_LIMIT=off`, step 27
runs `scripts/layout-shift-audit.mjs` against `vite preview --port 4344` of the production build
(started by the integrator or the verifier over `pnpm build`; the step skips with its reason when
nothing answers on 4344), and step 28 is `pnpm audit --prod --audit-level=high` with
`scripts/audit-allow.json`. Beyond `pnpm check`: `node apps/cli/e2e/share.mjs` (the CLI walk of the
64 actions on a temp deck, 19 steps), the merge 2 action walk over `POST /api/actions` (every GS3
id resolves; `.turboslide/int2-actions-walk.mjs`), `node scripts/hosted-smoke.mjs --base <preview>
--token-env TURBOSLIDE_TOKEN` with `VERCEL_OIDC_TOKEN` from `vercel env pull` in the environment
(19 rows; the development token expires within the hour, pull it again when every row answers
403 `TRUSTED_SOURCES_ENVIRONMENT_MISMATCH`), and the verifier's VERIFICATION-3 rows. On the merge 2
tree (2026-09-13, `BUILD-STATUS-3.md` "The tree at merge 2") steps 1, 2 and 4 to 18 passed in
parts (step 5 once the machine was quiet, step 6 after the sessions split and the overwrite
allowlist, step 18 after the chrome lint's hue exception), step 3 fails as written on the
uncommitted generated files and passes by regeneration, step 19 fails on the other workflow's
untracked documents alone, and the remaining steps are recorded step by step in
`docs/gslides-parity/build-3/integrator.md` section 15.

Round four's lines (`docs/archive/gslides-parity/SPEC-4.md` 6.1 and 0.46; `docs/archive/gslides-parity/BUILD-STATUS-4.md`):
`pnpm check` is 31 steps. Step 29 is the generated files check: `node scripts/build-brand.ts
--check` (the icon set, the twins and the card against `apps/studio/public/brand-manifest.json`
by bytes, rebuilt and compared, plus the facts of SPEC-4 6.4; it launches Chrome for Testing once
for the card compare when chromium-1217 is present and the fonts venv's python once for the
outlines, and prints why it skips either), then `node
packages/schema/scripts/build-definitions.mjs --check` (the shape table as one compact string and
`ids.ts`; the generator moved from `src/shapes/` at merge 2) and `node
packages/native/scripts/check-record.mjs` (the wasm module rebuilt when cargo, the wasm32 target
and wasm-bindgen are present and compared with `packages/native/BUILD-RECORD.json`; the Linux
addon by hash, a pending addon reported and not failed). Step 30 is `NITRO_PRESET=vercel pnpm
--filter @turboslide/studio build:deploy && node scripts/check-vercel-output.mjs` (the header rules
of SPEC-4 1.6 and the `/` redirect in `.vercel/output/config.json`, the static files of 0.13, every
picture under `apps/studio/public/brand/`, the prerendered `/home`, every `*.func`
directory against 250 MB); it runs on a machine linked to the Vercel project
(`.vercel/project.json`) once `brand-manifest.json` exists, or with `TURBOSLIDE_CHECK_VERCEL=1`,
and is skipped in CI. Step 31 is `node scripts/perf-budget.mjs --base http://localhost:4321
--profile local --write --runs 3 --json .turboslide/perf-budget.json` against the node-server
build the runner makes (`NITRO_PRESET=node-server pnpm --filter @turboslide/studio build:deploy`,
then `node apps/studio/.output/server/index.mjs` with `PORT=4321`, `TURBOSLIDE_STORE=tmp` and the
two fake secrets), never the dev server and never `vite preview`, with `--report` in CI until two
runs agree, followed by `node scripts/check-client-bundle.mjs apps/studio/dist --base
http://localhost:4321 --client apps/studio/.output/public` (the per route preload ceilings of
SPEC-4 3.12 read from the served heads of `/decks`, `/deck/gt-brand` and `/edit/gt-brand`; the
largest chunk ceiling of 600,000 bytes is asserted in step 6 too). The `TURBOSLIDE_CHECK_PERF`
opt in of days 0 to 5 is gone since merge 2. Step 18's `lint --chrome` list carries `/home` and
the Not found page (`/no-such-page`, a 404 the shell driver accepts when the document carries
`main[data-control="notfound"]`), both with `--states ''`. The site build (`docs/SITE.md`)
retired `home-page.spec.ts` and `scripts/build-home-assets.ts` with the landing they read; `/home`'s
rows are `e2e/core/home.spec.ts`'s. Every merge runs `node scripts/probes/new-write-probe.mjs --base
http://localhost:4321` (17 rows: the draft on `/new`, six writes saved, the address moved to
`/edit/<id>`, the room attached, the reopened page's first write, Move to trash and Delete
forever) against a dev server the integrator starts with `playwright.config.ts`'s environment on
the file store and stops afterwards. Beyond `pnpm check`: the per builder lines of SPEC-4 6.2, the
verifier's VERIFICATION-4 rows, `node scripts/hosted-smoke.mjs` on the preview with the round's
rows, and `NO_COLOR=1 node apps/cli/bin/turboslide.mjs --version` twice with identical output
(from B1's day 3). `scripts/tooltip-audit.mjs` walks `/home` in its default list; one page alone
is `--url <page>` (the `--only` of MILESTONES-4 B2's acceptance line is not a flag of the script).
`scripts/hosted-smoke.mjs` carries the round's rows: `/home`, the icon set, the card, the eight
twins and `/home` twice with `x-vercel-cache: HIT` on an https base, the thumbnail cache with and
without `r`, and with `--token-env` the `/api/agent` `instance` facts (the effects backend, the
runtime's glibc) and, with `--template-copy`, one deck created from the GT template and deleted
forever again. On the merge 1 tree (2026-09-14, `BUILD-STATUS-4.md` "Merge 1") steps 1, 2, 4, 5,
6 and 29 passed and the probe answered 17 of 17; the merge 2 run is recorded in
`BUILD-STATUS-4.md` "Merge 2".
