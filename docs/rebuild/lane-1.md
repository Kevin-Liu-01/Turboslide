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
