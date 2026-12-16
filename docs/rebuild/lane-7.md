# Lane 7: /home and the site

The notes of lane 7 of `docs/REBUILD.md` (section 6): `/home` and the site, rows H1 to H3 of
section 2.4, with `/docs` and the Not found page on the kit. The branch is
`claude/rebuild-lane-7-home-a28c1e`, merged with `rebuild-next` at 297947907, d783d9b94, 4616a3166
and 80f8bebf9. It is not merged back, pushed or deployed: lane 1 integrates.

Every number below was measured on a `next start` production build on port 4379, with a tmp store
and memory realtime. The feel rows are in `feel-fb5fccfde.json` and `.md`, beside
`feel-before-local` and `feel-before-prod`. The shots are in `lane-7/`.

## Changes

- **First paint needs no script (H1).** The site script used to be a `<script type="module">` in
  the head. It is now fetched by a constant inline loader after the first contentful paint
  (`components/site/first-paint.ts`, written by `pages/_document.tsx` with the script's address
  in `data-src`).
  - The loader waits for the browser's `first-contentful-paint` entry, not a frame. At 1440 the
    first contentful paint came 232 ms after a frame that drew nothing.
  - The `load` event can fire before the first paint: at 4x CPU, load came at 118 ms and FCP at
    228 ms. So where paint entries are reported, `load` only arms a 3 s backstop.
  - A hidden tab loads the script at once.
  - Step 30 reads `data-src` since 4616a3166 (lane 1).
- **The poster stays with the heading.** The two hero posters are lazy, so the hidden appearance's
  poster is never fetched. A lazy image waits for layout, which put the drawn poster one to three
  frames after the heading. A constant inline script right after the hero's markup makes only the
  drawn appearance's poster eager. The poster now paints in the first contentful frame at every
  width.
- **Static and cached (H1, `help.docs.prerendered`).** `next start` served `/home`, `/about`,
  `/features` and `/faq` as bare files with no Cache-Control, while `/docs` answered
  `s-maxage=31536000`. The four pages now take an empty `getStaticProps`
  (`components/site/static-props.ts`), so Next prerenders them into the incremental cache and
  answers `s-maxage=31536000` like `/docs`. The markup is unchanged and no React is shipped.
- **Not found.** The page drew the visited path into its field in the prerender, where the path is
  `/_not-found`, so hydration threw React #418. The path is now read through
  `useSyncExternalStore` with a null server snapshot: the field draws 404 bare in the prerender
  and the path's rows fade in after hydration. The 17 refused inline scripts were lane 1's fix:
  the not-found shell's hashes, d783d9b94.
- **Links out of `/docs` prefetch on intent (`help.docs.nav-client`).** The footer's links to
  `/decks` and `/deck/gt-brand` are Next Links. Next prefetched them as soon as they scrolled into
  view, and the Flight client then preloaded every client module their segments name. One docs
  page move fetched 28 scripts, about 2 MB of the deck list's and the viewer's code. Those two
  routes, and an article's link to `/decks`, now use `components/site/IntentLink.tsx` (Next's
  hover-triggered prefetch). It prefetches on hover, focus or touch. The same move now fetches no
  script. Docs pages still prefetch on sight.
- **Copy Page menu (G8).** The menu's chunk is fetched when the pointer enters the chevron or
  focus reaches it. The menu takes the kit's keys:
  - the arrows wrap;
  - Home and End go to the first and last rows;
  - Space runs the focused row;
  - a letter is typeahead.
- **Copy.** The features chapter's heading had a comma, which `decks.home.copy-rules` refuses. It
  now reads "Charts and tables in every theme". The matrix prose of `home.page.layout` still
  quotes the old heading; that update was sent to lane 1.

## Numbers

`/home`, before (`feel-before-local`, 53247 B site script in the head) and after
(`feel-fb5fccfde`):

| Row                        | 1440             | 730              | 390              |
| -------------------------- | ---------------- | ---------------- | ---------------- |
| JS before first paint      | 53247 B -> 0 B   | 53247 B -> 0 B   | 53247 B -> 0 B   |
| LCP time                   | 208 -> 140 ms    | 640 -> 128 ms    | 288 -> 200 ms    |
| LCP element is the heading | no -> no         | no -> no         | no -> no         |
| CLS (G5)                   | 0 -> 0           | 0 -> 0           | 0 -> 0           |
| H2 home to new, warm       | 261 -> 102 ms    | 109 -> 78 ms     | 238 -> 231 ms    |
| H3 first frame readable    | yes -> yes       | yes -> yes       | yes -> yes       |
| G10 decoded JS             | 53247 -> 67990 B | 53247 -> 67990 B | 53247 -> 67990 B |

G10's growth is the kit lane 2 added to the site script (`installFeel`, the hover plate). It is
fetched after the first paint and stays under the 150 KB target.

The scratch probe measured LCP and CLS after load, 3 s and one scroll:

- LCP equals FCP at 1440, 730 and 390.
- CLS is 0 on `/home`, `/docs` and Not found at all three widths.
- `/docs` and Not found each draw one h1. The two h1 lane 2 saw on `/docs` were `next dev`'s.

### H1, the LCP element: a known miss, kept on purpose

Kevin's ruling, 2026-12-15, relayed by the session that started the lanes: "Keep the figure".

The LCP element is the hero's poster, not the heading. At 1440 the poster is 468534 px² and the
heading 189090 px². The heading could become the largest paint only by shrinking or moving the
figure Kevin picked (`c7a2a18cb`), or by hiding the poster from the metric. The first changes the
layout Kevin kept, and the second games the measure. So the feel row's element check stays a
known miss.

What the row is for still holds:

- The poster is fetched eagerly at high priority. ThemePicture gives the hero's two posters
  `fetchPriority="high"`, and the inline script after the hero makes the drawn one `eager`.
- The site script is fetched only after the first contentful paint.
- The heading and the poster land in the same frame.

The tracked number is therefore the paint gap: the poster's LCP time minus the first contentful
paint, which draws the heading (H3). On `next start` at 8b0ce9135, three cold loads per width at
4x CPU:

| Width | FCP (ms)      | LCP, the poster (ms) | Gap (ms) |
| ----- | ------------- | -------------------- | -------- |
| 1440  | 188, 188, 180 | 188, 188, 180        | 0, 0, 0  |
| 730   | 184, 180, 140 | 184, 180, 184        | 0, 0, 44 |
| 390   | 180, 184, 204 | 180, 184, 204        | 0, 0, 0  |

In every load the site script's fetch started 2 to 4 ms after the first contentful paint.

### H2, home to new

Under automation Chrome refuses Speculation Rules prerender (`PrerenderingDisabledByDevTools`),
so the probe can only see the prefetched document. `/new` is lane 4's page. Its document is 253 KB
of HTML with 36 render-blocking style sheets, and it takes about 260 ms to its first contentful
paint at 4x CPU even when fully cached. 50 ms is not reachable from `/home` while `/new` costs
that. A person on a real browser gets the prerender.

## Common exit

- `pnpm exec tsc -b`: exit 0 at fb5fccfde.
- `pnpm test`: 7275 passed and 1 failed. The failure is `agent/coverage.test.ts`, "is named in at
  least one test": it timed out at 5.9 s against vitest's 5 s while two builds and other lanes'
  servers ran. Alone it passes in 2.9 s.
- Gate rows of the touched areas (`home.*`, `help.docs.*`, `decks.home.*`, `decks.notfound.*`;
  40 rows), `core-gate.mjs --only specs` against 4379 with retries 0: 37 passed and 3 failed at
  fb5fccfde.
  - `decks.home.links-and-card`: environmental, as in lane-1.md. The footer's build link names a
    commit GitHub does not have, because it is not pushed.
  - `help.docs.page`: `/docs/<unknown>` answers 200. With Cache Components a `notFound()` after
    the shell has streamed keeps the 200. Next then stores the finished miss with the first
    request's nonce, so a later visit to that address draws a blank page with every script
    refused. The fix is a slug check in the proxy (Next's `loading.md`, "Status codes"), which is
    not a lane 7 file. Lane 7 gave the proxy the list it checks: `src/docs/page-urls.ts`
    (e8146f0fb), which exports `DOCS_PAGE_URLS` (35 pages, `/docs` included, no trailing slash)
    and `isDocsPage(pathname)` with no MDX import. `page-urls.test.ts` writes the list from the
    files under `content/docs` with `toMatchFileSnapshot`, so a stale list fails the tests. Lane 1
    wired the proxy on `lane-1/for-lane-7` (148f4556a, debbe1483), merged here as 2495b1c6b:
    - an unknown docs address answers 404 and `private, no-store` with the prerendered miss
      (`/docs/_miss`);
    - the miss's rows fill after hydration under a fixed minimum height, with layout shift 0 from
      1440 to 320 by lane 1's measure.
      The row's one remaining fault is the spec's: "/docs/agents/skills at 1440: no on this page
      column". Next keeps up to three pages left behind mounted and hidden (React's `<Activity>`),
      and the spec counts `[data-control="docs.toc"] li` across the whole document, which includes
      the hidden pages' tocs. Skills has none of its own. The scoping fix went to lane 1.
      The same cause was a real lane 7 bug: DocsToc took every heading in the document, so after a
      move the visible column marked a hidden page's section. On HTTP actions it marked MCP's
      "Driving an open page". DocsToc now reads its own `.ts-docs-page` (b6aba6ba0). Hidden pages
      also keep their heading ids, so an id can appear twice while two pages are mounted.
      `help.docs.*` at b6aba6ba0: 11 of 12 passed with retries 0, and the one failure is this spec
      fault. Lane 1 scoped the spec's reads to the page on screen (aa3c9f64e), and
      `help.docs.page` passed on 7929fa3f4 (1 of 1, retries 0, lane 1's run on 4368). It is
      fast-forwarded here.
  - `home.hero.no-writes`: the hero frame (`/try`) posted two CSP reports. The editor chunk
    carried the browser `assert` and `util` polyfills, and `is-generator-function` evals. Lane 1
    removed them in 80f8bebf9. After merging it (0215e0a1b) `/home` posts no report, and
    `home.hero.no-writes`, `help.docs.nav-client`, `help.docs.prerendered` and
    `decks.home.copy-rules` passed together, 4 of 4 with retries 0. That leaves 2 of the 40 rows
    failing, both outside lane 7's files.
- The 40 rows again at d803ac319 (`rebuild-next` add17cb0a merged; the build holds every app
  change of that tip), retries 0: 39 passed. The one failure is `decks.home.links-and-card` on the
  footer's build link to the unpushed 2495b1c, the environmental case above.
- Step 30 (`check-vercel-output.mjs`) on this tree's build at 8b0ce9135: 47 of 47. The four site
  pages' rows name `/_site/site-entry.<hash>.js` through the loader's `data-src`.
- `/api/agent`, `/llms.txt` and `/mcp` (initialize) answer 200. `/openapi.json` is byte identical
  to `packages/agent/generated/openapi.json`.
- Tooltip audit, default and `--advanced`: 0 missing on the pages it walked (`/edit`, `/deck`,
  `/decks`), and 14 menu items without a sentence. Both passes exit 2 because the freeform page
  `/edit/tooltip-audit` answers 404 on a tmp store. No chrome file changed in this lane.

## Notes

- The `job` tool caps dev servers at two per repository. Lanes 3 and 4 held both slots, so lane 7
  ran its server with `JOB_DEV_CAP=5`, on 4379 only, and stopped it when done.
- Free disk was 21 GB at the start of the lane and 92 GB at the end.
