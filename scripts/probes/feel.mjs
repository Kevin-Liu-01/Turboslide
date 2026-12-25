#!/usr/bin/env node
// The feel harness of the rebuild (docs/REBUILD.md section 2.4 and section 6, lane 0). It measures
// every row of the bar (G1 to G10, E1 to E9, D1 to D5, P1 to P3, H1 to H3) on a running studio in
// Playwright Chromium at 1440 by 900, 730 by 900 and 390 by 844 (mobile emulation, touch and 4x
// CPU slowdown through CDP `Emulation.setCPUThrottlingRate`), and writes one JSON file and one
// markdown table per label. Lane 0 runs it on today's build for the before numbers; every later
// lane runs it again so each after has a before from the same harness.
//
//   node scripts/probes/feel.mjs --base http://localhost:4371 --label before-local --frames
//   node scripts/probes/feel.mjs --base https://www.turboslide.com --label before-prod --read-only
//   node scripts/probes/feel.mjs --base <origin> --rows G5,G10 --widths 1440
//   node scripts/probes/feel.mjs --base <origin> --shots docs/rebuild/before
//
// Flags: --base <origin> (required); --label <name> (the short commit by default); --widths
// 1440,730,390; --rows <ids> (every row by default; a row a base cannot run is recorded as not
// measured with its reason); --read-only (forced when the base is not localhost, 127.0.0.1 or
// [::1]: no writes, no typing, no deck creation, no deletes, only page loads, navigations, hovers,
// menu opens and keyboard walks that change nothing, and every interaction page aborts any request
// that is not GET, HEAD or OPTIONS); --frames (0.2x frame strips through CDP
// `Animation.setPlaybackRate` and `Page.startScreencast`, under .turboslide/feel/<label>/strips);
// --out <dir> (docs/rebuild); --runs <n> (1); --deck <id> (gt-brand); --chrome <path>; --shots
// <dir> (takes the shots of docs/REBUILD.md section 3 into <dir> and runs no row); --render <json>
// (writes the table of a run again from its JSON, after a rerun replaced entries; the JSON's
// `reruns` and `notes` are printed above the table).
//
// Outputs: <out>/feel-<label>.json (one entry per row, case, width and run, with the number or the
// boolean, its unit, the target, pass or fail, and the `uptime` line of the moment) and
// <out>/feel-<label>.md (one table). Frame strips, screenshots and other binary evidence go under
// .turboslide/feel/<label>/ (gitignored), never under docs/.
//
// The methods (REBUILD.md 2.4 and the lane 0 brief):
// - Input to next paint: Event Timing (`PerformanceObserver` `event` entries at `durationThreshold`
//   16, the interaction's longest entry by `interactionId`) plus a frame probe: the input's
//   `event.timeStamp`, the first animation frame after it, a task posted from that frame (it runs
//   once the frame is painted on the main thread) and the second animation frame. Event Timing
//   reports nothing under 16 ms after its 8 ms rounding, so an input it does not report is counted
//   as 8 ms, the rounded value it had. `pointermove` has no Event Timing entry, so a drag reads the
//   frame probe's painted time. p75 is the nearest rank over at least 10 repetitions.
// - Click to first drawn frame: a same document navigation is read in the page (a frame loop from
//   the click to the first frame where the destination's frame element exists, and the task after
//   that frame's paint); a document navigation is the new page's `first-contentful-paint` epoch
//   (`timeOrigin + startTime`) minus the click's epoch (`timeOrigin + event.timeStamp`, kept in
//   sessionStorage across the navigation). Cold is the first visit in a fresh context, warm the
//   second visit in the same context. The pointer rests on the link for HOVER_MS first on the two
//   desktop widths; 390 taps with no hover.
// - CLS: the less-is-more-web probe (`layout-shift` entries without `hadRecentInput`, summed) over
//   the load, then 3 s, then one scroll.
// - Bytes per route: CDP `Network` (the decoded `dataLength` of every response, `encodedDataLength`
//   beside it) over a cold load to the end of the CLS window, split into JS, CSS and fonts. A
//   script fetched for a later navigation (`isPrefetch`) is reported beside the route's own and
//   not held to G10's target. KB and MB are decimal (1,000 and 1,000,000 bytes), as
//   scripts/perf-budget.mjs reads its budgets.
// - Blank thumbnails: every 100 ms to 2.5 s after the navigation starts, the strip or filmstrip cards
//   in view are counted blank when an image inside is not decoded or when the card's pixels are a
//   single dark colour (one viewport screenshot per mark, decoded in a second page).
// - Looping motion: `document.getAnimations()` filtered to infinite iterations, sampled every
//   frame during a save.
// - Rows that are not browser timings: G2 greps the CSS, G9 runs the ui-smells scan, G6 and G8
//   report a structural fact and read "absent today" where the pattern does not exist.
//
// Rows that need writes (E1 first write, E2 drag, E5 reorder, E6 typing, E7 undo, E8 save, G7 and
// D4) run on the local server only, on two scratch decks each width makes through /new and
// removes through the product at the end (File > Move to trash, then Delete forever on
// /decks/trash, the way scripts/probes/new-write-probe.mjs does). The scratch ids are printed and
// recorded in the JSON.
//
// The machine is shared (AGENTS.md "Dev server rules"): the harness takes .turboslide/e2e.lock for
// the whole run (it waits while another run holds it) and drops it on exit, opens one page at a
// time, and starts no server. A deployment that answers with the Vercel Security Checkpoint stops
// that page with the reason recorded (the run of 2026-12-11 met it after ten minutes on
// production); the harness never tries to pass it. A preview behind Vercel Authentication is
// reached with VERCEL_OIDC_TOKEN in the environment, sent as the Trusted Sources header and
// never printed.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { openMenu } from './menus.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
// scripts/probes/feel.mjs sits two levels under the repository root
const ROOT = resolve(HERE, '..', '..');
if (!existsSync(resolve(ROOT, 'pnpm-workspace.yaml')))
  throw new Error('feel: cannot find the repository root');
const require = createRequire(resolve(ROOT, 'package.json'));
const { chromium } = require('playwright-core');

const CHROME_1217 =
  '/Users/kevinliu/Library/Caches/ms-playwright/chromium-1217/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
/** AGENTS.md "Chromium": the GPU flags per platform. */
const CHROME_FLAGS =
  process.platform === 'darwin'
    ? ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist']
    : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const TRUSTED_HEADERS = process.env.VERCEL_OIDC_TOKEN
  ? { 'x-vercel-trusted-oidc-idp-token': process.env.VERCEL_OIDC_TOKEN }
  : {};

/** The rest on a link before the click on the desktop widths: a pointer approaching and resting. */
const HOVER_MS = 300;
/** Repetitions of an input that can repeat (the brief: at least 10). */
const REPS = 12;
/**
 * The marks of the blank thumbnail check, in ms after the navigation starts: every 100 ms to 2.5 s.
 * A black card on a warm view lasts about 200 ms between 0.6 and 0.9 s, which marks at 0.5, 1 and
 * 2.5 s missed (lane 6; lane 2 read 3, then 0 and 0). A mark whose screenshot runs late is taken at
 * once, and its `at` records when.
 */
const BLANK_MARKS = Array.from({ length: 25 }, (_, i) => (i + 1) * 100);

const WIDTHS = {
  1440: { width: 1440, height: 900, dsf: 1, mobile: false, cpu: 1 },
  730: { width: 730, height: 900, dsf: 1, mobile: false, cpu: 1 },
  390: { width: 390, height: 844, dsf: 3, mobile: true, cpu: 4 },
};

const ROW_IDS = [
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  'G6',
  'G7',
  'G8',
  'G9',
  'G10',
  'E1',
  'E2',
  'E3',
  'E4',
  'E5',
  'E6',
  'E7',
  'E8',
  'E9',
  'D1',
  'D2',
  'D3',
  'D4',
  'D5',
  'P1',
  'P2',
  'P3',
  'H1',
  'H2',
  'H3',
];

// ---------------------------------------------------------------------------------------------
// Arguments

function parseArgs(argv) {
  const out = {
    base: null,
    label: null,
    widths: [1440, 730, 390],
    rows: null,
    readOnly: false,
    frames: false,
    out: 'docs/rebuild',
    runs: 1,
    deck: 'gt-brand',
    chrome: null,
    shots: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[++i];
      if (value === undefined) throw new Error(`feel: ${arg} needs a value`);
      return value;
    };
    if (arg === '--base') out.base = next();
    else if (arg === '--label') out.label = next();
    else if (arg === '--widths')
      out.widths = next()
        .split(',')
        .map((w) => Number(w.trim()));
    else if (arg === '--rows')
      out.rows = next()
        .split(',')
        .map((r) => r.trim().toUpperCase());
    else if (arg === '--read-only') out.readOnly = true;
    else if (arg === '--frames') out.frames = true;
    else if (arg === '--out') out.out = next();
    else if (arg === '--runs') out.runs = Number(next());
    else if (arg === '--deck') out.deck = next();
    else if (arg === '--chrome') out.chrome = next();
    else if (arg === '--shots') out.shots = next();
    else if (arg === '--render') out.render = next();
    else throw new Error(`feel: unknown argument ${arg}`);
  }
  if (out.render) {
    const written = JSON.parse(readFileSync(resolve(ROOT, out.render), 'utf8'));
    out.base = out.base ?? written.base;
    out.label = out.label ?? written.label;
    out.runs = written.runs ?? 1;
  }
  if (!out.base) throw new Error('feel: --base <origin> is required');
  out.base = out.base.replace(/\/$/, '');
  for (const w of out.widths)
    if (!(w in WIDTHS)) throw new Error(`feel: --widths takes 1440, 730 and 390, not ${w}`);
  if (out.rows !== null)
    for (const r of out.rows) if (!ROW_IDS.includes(r)) throw new Error(`feel: unknown row ${r}`);
  if (!Number.isInteger(out.runs) || out.runs < 1) throw new Error('feel: --runs takes a count');
  const host = new URL(out.base).hostname;
  out.local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  out.forcedReadOnly = !out.local && !out.readOnly;
  if (!out.local) out.readOnly = true;
  if (out.render)
    out.readOnly = JSON.parse(readFileSync(resolve(ROOT, out.render), 'utf8')).readOnly === true;
  if (out.label === null) {
    const sha = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
    out.label = (sha.stdout ?? '').trim() || 'unlabelled';
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const BASE = args.base;
const DECK = args.deck;
const OUT_DIR = resolve(ROOT, args.out);
const ASSETS = resolve(ROOT, '.turboslide', 'feel', args.label);
const wantsRow = (id) => args.rows === null || args.rows.includes(id);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const firstLine = (error) =>
  String(error instanceof Error ? error.message : error)
    .split('\n')[0]
    .slice(0, 300);

function uptimeNow() {
  try {
    const line = execFileSync('uptime', { encoding: 'utf8' }).trim();
    const match = /load averages?:\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(line);
    return { line, load1: match ? Number(match[1]) : null };
  } catch {
    return { line: null, load1: null };
  }
}

/** Nearest rank percentile. */
function pct(values, p) {
  const s = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (s.length === 0) return null;
  return s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)];
}
const round1 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : v);
/** CLS and fractions keep their digits, so a small failing number never reads as 0. */
const roundFor = (v, unit) =>
  typeof v !== 'number' || !Number.isFinite(v)
    ? v
    : unit === 'cls'
      ? v
      : unit === 'fraction'
        ? Math.round(v * 10000) / 10000
        : round1(v);
const clsText = (v) => (v === 0 ? '0' : v < 0.0001 ? v.toExponential(1) : v.toFixed(4));

// ---------------------------------------------------------------------------------------------
// The checkout's browser lock (AGENTS.md: Playwright runs never overlap on the shared machine)

const LOCK = resolve(ROOT, '.turboslide', 'e2e.lock');
let lockHeld = false;
async function takeLock() {
  mkdirSync(dirname(LOCK), { recursive: true });
  let waited = 0;
  for (;;) {
    try {
      mkdirSync(LOCK);
      lockHeld = true;
      console.log(`feel: took ${relative(ROOT, LOCK)}`);
      return;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (waited % 60_000 === 0) console.log(`feel: waiting for ${relative(ROOT, LOCK)}`);
    await sleep(5_000);
    waited += 5_000;
  }
}
function dropLock() {
  if (!lockHeld) return;
  lockHeld = false;
  try {
    rmdirSync(LOCK);
    console.log(`feel: dropped ${relative(ROOT, LOCK)}`);
  } catch {
    // already gone
  }
}
process.on('exit', dropLock);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    dropLock();
    process.exit(130);
  });

// ---------------------------------------------------------------------------------------------
// Routes, readiness and selectors (read from the live DOM of today's build, 2026-12-11)

/** The readiness predicates, run in the page through Playwright (CDP evaluation, not page eval). */
const READY = {
  editor: () =>
    Boolean(window.turboslide?.studio) &&
    Boolean(document.querySelector('.pt-viewer[data-settled]')),
  presenter: () =>
    Boolean(window.turboslide?.studio) &&
    Boolean(document.querySelector('.ts-presenter:not(.ts-skeleton)')),
  viewer: () => Boolean(document.querySelector('.pt-viewer[data-settled]')),
  decks: () =>
    location.pathname === '/decks' &&
    Boolean(document.querySelector('.ts-home-page[data-hydrated]:not(.ts-trash-page)')),
  trash: () =>
    location.pathname === '/decks/trash' &&
    Boolean(document.querySelector('.ts-trash-page[data-hydrated]')),
  home: () => document.readyState === 'complete' && Boolean(document.querySelector('main h1')),
};

/** The viewer's list thumbnails and the editor's filmstrip cards (the frame of each card). */
const VIEWER_CARDS = '.pt-sb .pt-tree .pt-orow .pt-thumb-frame';
const FILM_CARDS = '.ts-filmstrip .ts-card .ts-card-frame';

const ROUTES = {
  home: { path: '/home', ready: 'home', frame: 'main', js: 150_000 },
  decks: {
    path: '/decks',
    ready: 'decks',
    frame: '.ts-home-page:not(.ts-trash-page)',
    js: 400_000,
  },
  trash: { path: '/decks/trash', ready: 'trash', frame: '.ts-trash-page', js: 400_000 },
  deck: {
    path: `/deck/${DECK}`,
    ready: 'viewer',
    frame: '.pt-viewer',
    js: 900_000,
    cards: VIEWER_CARDS,
  },
  present: { path: `/present/${DECK}`, ready: 'presenter', frame: '.ts-presenter', js: 900_000 },
  new: { path: '/new', ready: 'editor', frame: '.ts-title-row', js: 1_600_000, cards: FILM_CARDS },
  edit: {
    path: `/edit/${DECK}`,
    ready: 'editor',
    frame: '.ts-title-row',
    js: 1_600_000,
    cards: FILM_CARDS,
    // never opened on a read only base: the editor of a real deck takes a lease on its slide
    localOnly: true,
  },
};
const JS_TARGET_TEXT = '/home 150 KB, /decks 400 KB, /deck and /present 900 KB, /edit 1.6 MB';

/** The first-appearance stamps the page keeps (frame elements and landmarks). */
const WATCH = [
  'main',
  'main h1',
  '.ts-title-row',
  '.ts-home-page',
  '.ts-trash-page',
  '.pt-viewer',
  '.pt-viewer[data-settled]',
  '.ts-presenter',
  '.ts-filmstrip .ts-card',
  '[data-hydrated]',
];

// ---------------------------------------------------------------------------------------------
// The page side: installed before any page script in every document of every context

const INIT = (cfg) => {
  if (window.__feel) return;
  const F = { et: [], cls: 0, shifts: [], lcp: null, stamps: {}, frames: [], cur: null, nav: null };
  window.__feel = F;
  const describe = (node) => {
    const parts = [];
    let el = node;
    for (let i = 0; i < 4 && el && el.nodeType === 1; i += 1) {
      const cls =
        typeof el.className === 'string' && el.className.trim()
          ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
          : '';
      parts.unshift(el.tagName.toLowerCase() + cls);
      el = el.parentElement;
    }
    return parts.join(' > ');
  };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        F.et.push({ n: e.name, t: e.startTime, d: e.duration, id: e.interactionId || 0 });
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch {
    F.noEventTiming = true;
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) F.cls += e.value;
        F.shifts.push({
          t: Math.round(e.startTime),
          v: e.value,
          input: e.hadRecentInput,
          src: (e.sources || []).slice(0, 3).map((s) => (s.node ? describe(s.node) : '(detached)')),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    F.noLayoutShift = true;
  }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        F.lcp = {
          t: e.startTime,
          size: e.size,
          el: e.element ? describe(e.element) : null,
          tag: e.element ? e.element.tagName : null,
          inH1: Boolean(e.element && e.element.closest && e.element.closest('h1')),
          text: e.element ? (e.element.textContent || '').trim().slice(0, 80) : null,
          url: e.url || null,
        };
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    F.noLcp = true;
  }
  const stamp = () => {
    const t = performance.now();
    for (const s of cfg.watch) if (!(s in F.stamps) && document.querySelector(s)) F.stamps[s] = t;
    try {
      if (!('studio' in F.stamps) && window.turboslide && window.turboslide.studio)
        F.stamps.studio = t;
    } catch {
      // the handle is not there yet
    }
  };
  const start = () => {
    try {
      new MutationObserver(stamp).observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'data-settled', 'data-hydrated'],
      });
    } catch {
      // no document element yet
    }
  };
  if (document.documentElement) start();
  else document.addEventListener('DOMContentLoaded', start);
  // the first 4 s of frames: the readable and pressable facts of /home (H3), every frame
  const visible = (el) => {
    if (!el) return false;
    const rects = el.getClientRects();
    if (rects.length === 0) return false;
    let node = el;
    while (node && node.nodeType === 1) {
      const st = getComputedStyle(node);
      if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) < 0.99)
        return false;
      node = node.parentElement;
    }
    return true;
  };
  const pressable = (el) => {
    if (!visible(el)) return false;
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true;
    const hit = document.elementFromPoint(x, y);
    return Boolean(hit && (hit === el || el.contains(hit)));
  };
  const t0 = performance.now();
  const frame = (ts) => {
    stamp();
    const t = performance.now();
    if (t - t0 < 4000) {
      if (cfg.frames) {
        const h1 = document.querySelector('main h1');
        const links = [
          ...document.querySelectorAll('main a[href="/new"], main a[href="/deck/gt-brand"]'),
        ];
        F.frames.push({
          ts,
          t,
          h1: Boolean(h1),
          h1Visible: visible(h1),
          links: links.length,
          linksPressable: links.length > 0 && links.every(pressable),
        });
      }
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);
  // the click's epoch, kept across a document navigation
  addEventListener(
    'pointerdown',
    (e) => {
      F.lastDown = { ts: e.timeStamp, epoch: performance.timeOrigin + e.timeStamp };
    },
    { capture: true },
  );
  addEventListener(
    'click',
    (e) => {
      const epoch = performance.timeOrigin + e.timeStamp;
      F.lastClick = { ts: e.timeStamp, epoch };
      try {
        sessionStorage.setItem(
          '__feelClick',
          JSON.stringify({
            epoch,
            downEpoch: F.lastDown ? F.lastDown.epoch : null,
            from: location.pathname,
          }),
        );
      } catch {
        // storage refused
      }
    },
    { capture: true },
  );
  const safe = (fn) => {
    try {
      return Boolean(fn && fn());
    } catch {
      return false;
    }
  };
  const viewTransition = () =>
    document
      .getAnimations()
      .some(
        (a) =>
          a.effect &&
          a.effect.pseudoElement &&
          a.effect.pseudoElement.startsWith('::view-transition'),
      );
  // one input: the event's time stamp, the first frame after it (state read there), the task after
  // that frame's paint (state read there), the second frame; then frames until the state holds
  // the state as painted in a frame: a ResizeObserver's first notification for an element it
  // starts observing inside an animation frame callback is delivered in that frame's rendering
  // update after style and layout, after every animation frame callback, so the predicate read
  // there is the state the frame paints
  const roProbe = () => {
    if (F.roProbe && F.roProbe.isConnected) return F.roProbe;
    const d = document.createElement('div');
    d.setAttribute('aria-hidden', 'true');
    d.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
    document.documentElement.appendChild(d);
    F.roProbe = d;
    return d;
  };
  F.armInput = (type, filter, maxFrames) => {
    const budget = maxFrames || 240;
    const rec = {
      type,
      ts: null,
      r1: null,
      paint: null,
      r2: null,
      r2ts: null,
      shown1: null,
      shownPaint: null,
      hitFrame: null,
      hitPaint: null,
      frames: 0,
      done: false,
    };
    F.cur = rec;
    const pred = () => safe(F.pred);
    const probe = roProbe();
    const onEvent = (e) => {
      if (rec.ts !== null) return;
      if (filter && filter.detail !== undefined && e.detail !== filter.detail) return;
      /* a chord's modifiers fire their own keydowns first, so a shortcut row arms on its key's
         code: Meta+z timed the Meta keydown, a frame or more before the z the app acts on */
      if (filter && filter.code !== undefined && e.code !== filter.code) return;
      rec.ts = e.timeStamp;
      removeEventListener(type, onEvent, true);
      let frames = 0;
      const finish = () => setTimeout(() => (rec.done = true), 0);
      const loop = () =>
        requestAnimationFrame(() => {
          frames += 1;
          const n = frames;
          rec.frames = n;
          if (n === 1) {
            rec.r1 = performance.now();
            rec.shown1 = pred();
            const channel = new MessageChannel();
            channel.port1.onmessage = () => {
              rec.paint = performance.now();
            };
            channel.port2.postMessage(0);
            requestAnimationFrame((t2) => {
              rec.r2 = performance.now();
              rec.r2ts = t2;
            });
          }
          const ro = new ResizeObserver(() => {
            ro.disconnect();
            const ok = pred();
            if (n === 1) rec.shownPaint = ok;
            if (ok && rec.hitFrame === null) {
              rec.hitFrame = n;
              const channel = new MessageChannel();
              channel.port1.onmessage = () => {
                rec.hitPaint = performance.now();
              };
              channel.port2.postMessage(0);
            }
            if (rec.hitFrame === null && n < budget) loop();
            else finish();
          });
          ro.observe(probe);
        });
      loop();
    };
    addEventListener(type, onEvent, true);
    // settled when the state has been painted and the second frame has run
    const settle = () => {
      if (rec.hitFrame !== null && rec.hitPaint !== null && rec.r2 !== null) rec.done = true;
      else if (!rec.done) setTimeout(settle, 16);
    };
    setTimeout(settle, 16);
    return true;
  };
  // a navigation from a click: frames until the destination's frame element is drawn
  F.armNav = () => {
    const rec = {
      clickTs: null,
      downTs: null,
      hitTs: null,
      hitNow: null,
      paintNow: null,
      nextTs: null,
      frames: 0,
      vt: null,
      samples: [],
      done: false,
    };
    F.nav = rec;
    const sample = F.navSample;
    const onDown = (e) => {
      if (rec.downTs === null) rec.downTs = e.timeStamp;
    };
    const onClick = (e) => {
      if (rec.clickTs !== null) return;
      rec.clickTs = e.timeStamp;
      removeEventListener('click', onClick, true);
      const loop = () =>
        requestAnimationFrame((ts) => {
          rec.frames += 1;
          if (sample) {
            try {
              rec.samples.push({ ts, t: performance.now(), ...sample() });
            } catch {
              // a sample that throws is skipped
            }
          }
          if (rec.hitTs === null && safe(F.navPred)) {
            rec.hitTs = ts;
            rec.hitNow = performance.now();
            rec.vt = viewTransition();
            const channel = new MessageChannel();
            channel.port1.onmessage = () => {
              rec.paintNow = performance.now();
            };
            channel.port2.postMessage(0);
            requestAnimationFrame((t2) => {
              rec.nextTs = t2;
              if (!sample) rec.done = true;
            });
          }
          const keep = sample ? rec.frames < (F.navSampleFrames || 90) : rec.hitTs === null;
          if (keep && rec.frames < 3000) loop();
          else if (rec.hitTs !== null) setTimeout(() => (rec.done = true), 50);
        });
      loop();
    };
    addEventListener('pointerdown', onDown, { capture: true, once: true });
    addEventListener('click', onClick, true);
    return true;
  };
  // infinite animations running now
  F.loops = () =>
    document
      .getAnimations()
      .filter((a) => {
        try {
          const timing =
            a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
          return timing && timing.iterations === Infinity && a.playState === 'running';
        } catch {
          return false;
        }
      })
      .map((a) => ({
        name: a.animationName || a.id || a.constructor.name,
        target: a.effect && a.effect.target ? describe(a.effect.target) : null,
      }));
};

// ---------------------------------------------------------------------------------------------
// The browser and the contexts

function chromePath() {
  const candidates = [args.chrome, process.env.TURBOSLIDE_CHROME, CHROME_1217].filter(Boolean);
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  return chromium.executablePath();
}

let browser = null;
let DESKTOP_UA = null;
let MOBILE_UA = null;
const cdpOf = new WeakMap();

async function launch() {
  browser = await chromium.launch({
    executablePath: chromePath(),
    headless: true,
    args: CHROME_FLAGS,
  });
  const probe = await browser.newContext();
  const page = await probe.newPage();
  const agent = await page.evaluate(() => navigator.userAgent);
  await probe.close();
  // the person's agent string (scripts/perf-budget.mjs: isbot classes HeadlessChrome as a bot and
  // the stream renderer then holds the whole answer)
  DESKTOP_UA = agent.replace(/HeadlessChrome/g, 'Chrome');
  const major = /Chrome\/(\d+)/.exec(DESKTOP_UA)?.[1] ?? '147';
  MOBILE_UA = `Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Mobile Safari/537.36`;
}

async function newContext(width, options = {}) {
  const { frames = false, ...extra } = options;
  const w = WIDTHS[width];
  const context = await browser.newContext({
    viewport: { width: w.width, height: w.height },
    deviceScaleFactor: w.dsf,
    isMobile: w.mobile,
    hasTouch: w.mobile,
    userAgent: w.mobile ? MOBILE_UA : DESKTOP_UA,
    ...(Object.keys(TRUSTED_HEADERS).length > 0 ? { extraHTTPHeaders: TRUSTED_HEADERS } : {}),
    ...extra,
  });
  await context.addInitScript(INIT, { watch: WATCH, frames: frames === true });
  return context;
}

async function newPage(context, width) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (WIDTHS[width].cpu > 1)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: WIDTHS[width].cpu });
  cdpOf.set(page, cdp);
  return page;
}

const readyTimeout = (width) => (width === 390 ? 180_000 : 120_000);

/**
 * A deployment may answer a browser with the Vercel Security Checkpoint ("Failed to verify your
 * browser"). The probe names it and stops that page; it never tries to pass the challenge.
 */
const CHECKPOINT_TEXT = 'Vercel Security Checkpoint';
const CHECKPOINT_ERROR =
  'the deployment answered with the Vercel Security Checkpoint ("Failed to verify your browser"); the probe does not try to pass it';
async function checkpointShown(page) {
  return page
    .evaluate(
      (t) =>
        (document.title || '').includes(t) ||
        (document.body ? document.body.innerText.slice(0, 2000) : '').includes(t),
      CHECKPOINT_TEXT,
    )
    .catch(() => false);
}
function noteCheckpoint(page, width) {
  let path = null;
  try {
    path = new URL(page.url()).pathname;
  } catch {
    path = null;
  }
  results.checkpoint = [
    ...(results.checkpoint ?? []),
    { at: new Date().toISOString(), width, path },
  ];
}

async function waitReady(page, kind, width) {
  const ready = page.waitForFunction(READY[kind], null, { timeout: readyTimeout(width) });
  let stop = false;
  const watch = (async () => {
    while (!stop) {
      await sleep(1_000);
      if (stop) return;
      if (await checkpointShown(page)) {
        noteCheckpoint(page, width);
        throw new Error(CHECKPOINT_ERROR);
      }
    }
  })();
  try {
    await Promise.race([ready, watch]);
  } finally {
    stop = true;
    ready.catch(() => undefined);
    watch.catch(() => undefined);
  }
}

/** On a read only base every interaction page aborts any request that could write. */
async function guardWrites(page, blocked) {
  if (!args.readOnly) return;
  await page.route('**/*', (route) => {
    const request = route.request();
    const method = request.method();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue();
    blocked.push(`${method} ${request.url().replace(BASE, '')}`);
    return route.abort('blockedbyclient');
  });
}

/** Dismisses the name prompt that covers the toolbar on a first write (AGENTS.md dev traps). */
async function dismissPrompts(page) {
  for (let i = 0; i < 3; i += 1) {
    const open = await page
      .evaluate(() => {
        const d = document.querySelector('[data-control="dialog.namePrompt"]');
        return Boolean(d && d.getClientRects().length > 0);
      })
      .catch(() => false);
    if (!open) return;
    await page.keyboard.press('Escape');
    await sleep(400);
  }
}

async function openPage(context, width, path, kind) {
  const page = await newPage(context, width);
  await page.goto(BASE + path, { waitUntil: 'commit', timeout: 120_000 });
  await waitReady(page, kind, width);
  await sleep(800);
  if (kind === 'editor') await dismissPrompts(page);
  return page;
}

// ---------------------------------------------------------------------------------------------
// Results

const results = {
  label: args.label,
  base: BASE,
  readOnly: args.readOnly,
  forcedReadOnly: args.forcedReadOnly,
  commit:
    spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout?.trim() ?? null,
  startedAt: new Date().toISOString(),
  finishedAt: null,
  widths: args.widths,
  runs: args.runs,
  deck: DECK,
  chrome: null,
  userAgent: { desktop: null, mobile: null },
  units: { KB: 1000, MB: 1_000_000 },
  methods: {
    inputToPaint:
      'Event Timing interaction p75 (unreported inputs counted as 8 ms, below the 16 ms floor after 8 ms rounding); frame probe beside it',
    pointermove: 'frame probe: event.timeStamp to the task after the first frame is painted',
    navigation:
      'same document: click event to the task after the first painted frame holding the destination frame; document: new page FCP epoch minus click epoch',
    cls: 'layout-shift without hadRecentInput, summed over load + 3 s + one scroll',
    bytes: 'CDP Network decoded dataLength over a cold load to the end of the CLS window',
    blank:
      'cards in view whose image is not decoded or whose pixels are one dark colour, at 0.5, 1 and 2.5 s',
  },
  scratch: [],
  strips: [],
  entries: [],
};

/**
 * Records one entry. `target` is a number, a boolean or null; `op` is '<=', '>=' or '=='; `pass` is
 * computed unless given; a status other than measured carries pass null unless given.
 */
function record(row, width, run, fields) {
  if (!wantsRow(row)) return;
  const up = fields.uptime ?? uptimeNow();
  const { value = null, unit = null, target = null, op = '<=', status = 'measured' } = fields;
  let pass = fields.pass;
  if (pass === undefined) {
    if (status !== 'measured' && status !== 'absent today') pass = null;
    else if (target === null) pass = null;
    else if (value === null || value === undefined) pass = false;
    else if (op === '<=') pass = value <= target;
    else if (op === '>=') pass = value >= target;
    else pass = value === target;
  }
  const entry = {
    row,
    case: fields.case ?? null,
    width,
    run,
    status,
    value: roundFor(value, unit),
    unit,
    target,
    op,
    targetText: fields.targetText ?? null,
    pass,
    note: fields.note ?? null,
    uptime: up.line,
    load1: up.load1,
    at: new Date().toISOString(),
    details: fields.details ?? null,
  };
  results.entries.push(entry);
  const shown =
    value === null || value === undefined
      ? status
      : typeof value === 'boolean'
        ? value
          ? 'yes'
          : 'no'
        : unit === 'cls'
          ? `${clsText(value)} cls`
          : `${roundFor(value, unit)} ${unit ?? ''}`.trim();
  console.log(
    `${pass === true ? 'pass' : pass === false ? 'FAIL' : '    '} ${row.padEnd(4)} ${String(width).padEnd(4)} ${(fields.case ?? '').padEnd(34)} ${shown}${target !== null ? `  target ${op} ${target}` : ''}  load ${up.load1 ?? '?'}`,
  );
  return entry;
}

const notMeasured = (row, width, run, kase, reason, extra = {}) =>
  record(row, width, run, { case: kase, status: 'not measured', note: reason, ...extra });

const inputTarget = (width) => (width === 390 ? 50 : 16);
const INPUT_TARGET_TEXT = 'p75 <= 16 ms at 1440 and 730, <= 50 ms at 390 (G1)';

// ---------------------------------------------------------------------------------------------
// Memo per width and run

const memo = new Map();
async function once(key, fn) {
  if (!memo.has(key)) memo.set(key, fn());
  return memo.get(key);
}
/** The Event Timing samples of every input this width and run, for G1. */
const inputSamples = new Map();
function addSamples(width, run, source, samples) {
  const key = `${width}:${run}`;
  if (!inputSamples.has(key)) inputSamples.set(key, []);
  for (const s of samples) inputSamples.get(key).push({ source, ...s });
}

// ---------------------------------------------------------------------------------------------
// The input probe

/** Reads the armed input's record and its Event Timing entries. */
async function readInput(page) {
  return page.evaluate(() => {
    const F = window.__feel;
    const r = F.cur;
    if (!r || r.ts === null) return null;
    const self = F.et.filter((e) => Math.abs(e.t - r.ts) < 1 && e.n === r.type);
    const ids = new Set(self.map((e) => e.id).filter((id) => id > 0));
    const related = F.et.filter(
      (e) =>
        (ids.size > 0 && ids.has(e.id)) ||
        (ids.size === 0 && e.id > 0 && e.t >= r.ts - 1 && e.t <= r.ts + 800),
    );
    const selfDur = self.length > 0 ? Math.max(...self.map((e) => e.d)) : null;
    const interDur = related.length > 0 ? Math.max(...related.map((e) => e.d)) : null;
    const reported = selfDur !== null || interDur !== null;
    const et = Math.max(selfDur ?? 8, interDur ?? 8);
    return {
      et,
      etReported: reported,
      etSelf: selfDur,
      etInteraction: interDur,
      etNames: [...new Set(related.concat(self).map((e) => e.n))],
      paint: r.paint === null ? null : r.paint - r.ts,
      r1: r.r1 === null ? null : r.r1 - r.ts,
      r2: r.r2 === null ? null : r.r2 - r.ts,
      shown1: r.shown1,
      shown: r.shownPaint,
      hitFrame: r.hitFrame,
      hitPaint: r.hitPaint === null ? null : r.hitPaint - r.ts,
    };
  });
}

/**
 * Runs one armed input: installs the state predicate, arms the event type, acts, waits for the
 * frame probe, runs `after` (the pointer up of a press), waits for Event Timing, reads.
 */
async function oneInput(page, { type, filter, installPred, predArg, act, after, maxFrames }) {
  await page.evaluate(installPred, predArg ?? null);
  await page.evaluate(
    ([t, f, m]) => window.__feel.armInput(t, f, m),
    [type, filter ?? null, maxFrames ?? 240],
  );
  await act();
  await page
    .waitForFunction(() => window.__feel.cur && window.__feel.cur.done === true, null, {
      timeout: 20_000,
    })
    .catch(() => undefined);
  if (after) await after();
  await sleep(180);
  return readInput(page);
}

function summarize(samples) {
  const ok = samples.filter(Boolean);
  return {
    n: ok.length,
    etP75: pct(
      ok.map((s) => s.et),
      75,
    ),
    etReported: ok.filter((s) => s.etReported).length,
    paintP75: pct(
      ok.map((s) => s.paint),
      75,
    ),
    r2P75: pct(
      ok.map((s) => s.r2),
      75,
    ),
    shownInNextFrame: ok.filter((s) => s.shown === true).length,
    hitPaintP75: pct(
      ok.map((s) => s.hitPaint),
      75,
    ),
    samples: ok.map((s) => ({
      et: s.et,
      etReported: s.etReported,
      paint: round1(s.paint),
      r2: round1(s.r2),
      shown: s.shown,
      hitFrame: s.hitFrame,
      hitPaint: round1(s.hitPaint),
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Cold loads: CLS, paints, bytes, blank cards, the first frames of /home

/**
 * A script the page fetched for a later navigation, not for itself: Chromium's prefetch type or
 * priority, or a Low priority request sent after the load event (Next's chunks for the links in
 * view; lane 3 measured 2,337 KB of the editor's chunks behind /decks' 1,174 KB). G10 holds the
 * route's own scripts to the section 3 target and reports these beside it.
 */
function isPrefetch(r, loadEpochMs) {
  if (r.sentType === 'Prefetch' || r.priority === 'VeryLow') return true;
  return loadEpochMs !== null && r.priority === 'Low' && r.sentMs >= loadEpochMs;
}

function trackNetwork(cdp) {
  const requests = new Map();
  const sent = new Map();
  const nonGet = [];
  cdp.on('Network.requestWillBeSent', (e) => {
    const method = e.request.method;
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS')
      nonGet.push(`${method} ${e.request.url.replace(BASE, '').split('?')[0]}`);
    sent.set(e.requestId, {
      sentMs: e.wallTime * 1000,
      sentType: e.type ?? null,
      priority: e.request.initialPriority ?? null,
    });
  });
  cdp.on('Network.responseReceived', (e) => {
    requests.set(e.requestId, {
      url: e.response.url,
      type: e.type,
      mime: e.response.mimeType,
      status: e.response.status,
      frameId: e.frameId ?? null,
      fromCache: Boolean(e.response.fromDiskCache || e.response.fromPrefetchCache),
      sentMs: 0,
      sentType: null,
      priority: null,
      ...sent.get(e.requestId),
      decoded: 0,
      encoded: 0,
    });
  });
  cdp.on('Network.dataReceived', (e) => {
    const r = requests.get(e.requestId);
    if (r) r.decoded += e.dataLength;
  });
  cdp.on('Network.loadingFinished', (e) => {
    const r = requests.get(e.requestId);
    if (r) r.encoded = e.encodedDataLength;
  });
  return {
    /** The bytes by kind; `loadEpochMs` is the load event in epoch ms, or null when unread. */
    summary(mainFrameId, loadEpochMs = null) {
      const sum = {
        js: 0,
        jsEncoded: 0,
        jsCount: 0,
        prefetchJs: 0,
        prefetchJsEncoded: 0,
        prefetchJsFiles: 0,
        css: 0,
        cssEncoded: 0,
        font: 0,
        fontEncoded: 0,
        image: 0,
        document: 0,
        other: 0,
        speculativeJs: 0,
        speculativeJsEncoded: 0,
        speculativeJsFiles: 0,
      };
      const scripts = [];
      const seen = new Set();
      for (const r of requests.values()) {
        const mime = r.mime ?? '';
        const isJs = r.type === 'Script' || /javascript|ecmascript/.test(mime);
        if (mainFrameId && r.frameId !== mainFrameId) {
          if (isJs) {
            sum.speculativeJs += r.decoded;
            sum.speculativeJsEncoded += r.encoded;
            sum.speculativeJsFiles += 1;
          }
          continue;
        }
        if (seen.has(r.url)) continue;
        seen.add(r.url);
        if (isJs && isPrefetch(r, loadEpochMs)) {
          sum.prefetchJs += r.decoded;
          sum.prefetchJsEncoded += r.encoded;
          sum.prefetchJsFiles += 1;
        } else if (isJs) {
          sum.js += r.decoded;
          sum.jsEncoded += r.encoded;
          sum.jsCount += 1;
          scripts.push({ url: r.url.replace(BASE, ''), decoded: r.decoded, encoded: r.encoded });
        } else if (r.type === 'Stylesheet' || mime === 'text/css') {
          sum.css += r.decoded;
          sum.cssEncoded += r.encoded;
        } else if (r.type === 'Font' || mime.startsWith('font/')) {
          sum.font += r.decoded;
          sum.fontEncoded += r.encoded;
        } else if (r.type === 'Image') sum.image += r.decoded;
        else if (r.type === 'Document') sum.document += r.decoded;
        else sum.other += r.decoded;
      }
      scripts.sort((a, b) => b.decoded - a.decoded);
      return { ...sum, scripts: scripts.slice(0, 12), nonGet: [...new Set(nonGet)] };
    },
  };
}

/** The cards in view with their visible part, their image states and their ids. */
const COLLECT_CARDS = (sel) => {
  const vw = innerWidth;
  const vh = innerHeight;
  const out = [];
  for (const card of document.querySelectorAll(sel)) {
    const r = card.getBoundingClientRect();
    let x0 = Math.max(0, r.left);
    let y0 = Math.max(0, r.top);
    let x1 = Math.min(vw, r.right);
    let y1 = Math.min(vh, r.bottom);
    let p = card.parentElement;
    while (p && p !== document.body) {
      const st = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(st.overflow + st.overflowX + st.overflowY)) {
        const pr = p.getBoundingClientRect();
        x0 = Math.max(x0, pr.left);
        y0 = Math.max(y0, pr.top);
        x1 = Math.min(x1, pr.right);
        y1 = Math.min(y1, pr.bottom);
      }
      p = p.parentElement;
    }
    const w = x1 - x0;
    const h = y1 - y0;
    if (w <= 8 || h <= 8 || w * h < 0.9 * r.width * r.height) continue;
    const hit = document.elementFromPoint(x0 + w / 2, y0 + h / 2);
    if (!hit || !(card.contains(hit) || hit.contains(card))) continue;
    const st = getComputedStyle(card);
    if (st.visibility === 'hidden' || Number(st.opacity) < 0.05) continue;
    const imgs = [...card.querySelectorAll('img')];
    const row = card.closest('[data-id]');
    out.push({
      id: row ? row.getAttribute('data-id') : null,
      clip: { x: x0, y: y0, w, h },
      imgs: imgs.length,
      notDecoded: imgs.filter((i) => !i.complete || i.naturalWidth === 0).length,
    });
  }
  return out;
};

async function cardSnapshots(page, cdp, sel, t0) {
  const snaps = [];
  for (const mark of BLANK_MARKS) {
    const wait = t0 + mark - Date.now();
    if (wait > 0) await sleep(wait);
    const at = Date.now() - t0;
    const cards = await page.evaluate(COLLECT_CARDS, sel).catch(() => null);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' }).catch(() => null);
    snaps.push({ mark, at, cards, png: shot ? shot.data : null });
  }
  return snaps;
}

/** Decodes the screenshots in a plain page and reads each card's pixels. */
async function analyzeSnapshots(snaps, cssWidth) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const out = [];
  try {
    for (const snap of snaps) {
      if (!snap.cards || !snap.png) {
        out.push({ mark: snap.mark, at: snap.at, cards: null, blank: null });
        continue;
      }
      const stats = await page.evaluate(
        async ({ b64, clips, cssWidth }) => {
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const k = bmp.width / cssWidth;
          const canvas = new OffscreenCanvas(bmp.width, bmp.height);
          const g = canvas.getContext('2d');
          g.drawImage(bmp, 0, 0);
          return clips.map((c) => {
            const x = Math.max(0, Math.round((c.x + 2) * k));
            const y = Math.max(0, Math.round((c.y + 2) * k));
            const w = Math.max(1, Math.min(bmp.width - x, Math.round((c.w - 4) * k)));
            const h = Math.max(1, Math.min(bmp.height - y, Math.round((c.h - 4) * k)));
            const data = g.getImageData(x, y, w, h).data;
            let sum = 0;
            let sq = 0;
            let n = 0;
            const step = Math.max(1, Math.floor((w * h) / 40000));
            for (let i = 0; i < data.length; i += 4 * step) {
              const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
              sum += l;
              sq += l * l;
              n += 1;
            }
            const mean = sum / n;
            const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
            return { mean: Math.round(mean * 10) / 10, sd: Math.round(sd * 10) / 10 };
          });
        },
        { b64: snap.png, clips: snap.cards.map((c) => c.clip), cssWidth },
      );
      const cards = snap.cards.map((c, i) => {
        const s = stats[i];
        const uniform = s.sd < 3;
        const dark = s.mean < 40;
        return {
          id: c.id,
          imgs: c.imgs,
          notDecoded: c.notDecoded,
          mean: s.mean,
          sd: s.sd,
          uniform,
          blank: c.notDecoded > 0 || (uniform && dark),
        };
      });
      out.push({
        mark: snap.mark,
        at: snap.at,
        inView: cards.length,
        blank: cards.filter((c) => c.blank).length,
        notDecoded: cards.filter((c) => c.notDecoded > 0).length,
        uniformDark: cards.filter((c) => c.uniform && c.mean < 40).length,
        uniformAny: cards.filter((c) => c.uniform).length,
        blankIds: cards.filter((c) => c.blank).map((c) => c.id),
      });
    }
  } finally {
    await context.close();
  }
  return out;
}

const COLLECT_LOAD = () => {
  const F = window.__feel;
  const paint = Object.fromEntries(
    performance.getEntriesByType('paint').map((p) => [p.name, p.startTime]),
  );
  const fcp = paint['first-contentful-paint'] ?? null;
  const nav = performance.getEntriesByType('navigation')[0];
  const scripts = performance
    .getEntriesByType('resource')
    .filter((r) => r.initiatorType === 'script' || /\.m?js(\?|$)/.test(r.name));
  const beforeFcp = fcp === null ? [] : scripts.filter((r) => r.responseEnd <= fcp);
  const blocking = scripts.filter((r) => r.renderBlockingStatus === 'blocking');
  const inline = [...document.scripts].filter(
    (s) => !s.src && (!s.type || s.type === 'module' || s.type === 'text/javascript'),
  );
  const text = document.body ? document.body.innerText : '';
  const hint = [...document.querySelectorAll('[data-control="snackbar"] .ts-snackbar-text')]
    .map((e) => (e.textContent || '').trim())
    .filter(Boolean);
  return {
    url: location.pathname,
    fcp,
    lcp: F.lcp,
    cls: F.cls,
    shifts: F.shifts.slice(0, 20),
    stamps: F.stamps,
    frames: F.frames,
    ttfb: nav ? nav.responseStart : null,
    domContentLoaded: nav ? nav.domContentLoadedEventEnd : null,
    loadEvent: nav ? nav.loadEventEnd : null,
    jsResourceTiming: [
      ...new Map(scripts.map((r) => [r.name, r.decodedBodySize || 0])).values(),
    ].reduce((a, b) => a + b, 0),
    jsBeforeFcp: beforeFcp.reduce((a, r) => a + (r.decodedBodySize || 0), 0),
    jsBeforeFcpFiles: beforeFcp.map((r) => r.name.replace(location.origin, '')),
    jsRenderBlocking: blocking.reduce((a, r) => a + (r.decodedBodySize || 0), 0),
    inlineScriptBytes: inline.reduce((a, s) => a + (s.textContent || '').length, 0),
    inlineScripts: inline.length,
    loops: F.loops(),
    elements: document.querySelectorAll('*').length,
    h1: [...document.querySelectorAll('h1')].map((h) => (h.textContent || '').trim().slice(0, 60)),
    hintLine: hint,
    hasArrowHint: /Arrow keys move/.test(text),
    hasNoPresentations: /No presentations yet/.test(text),
    eventTiming: !F.noEventTiming,
  };
};

async function oneScroll(page, width) {
  const w = WIDTHS[width];
  await page.mouse.move(Math.round(w.width / 2), Math.round(w.height / 2)).catch(() => undefined);
  await page.mouse.wheel(0, Math.round(w.height * 0.8)).catch(() => undefined);
  await page
    .evaluate(() => window.scrollBy(0, Math.round(innerHeight * 0.8)))
    .catch(() => undefined);
}

async function loadProbe(key, width, run) {
  return once(`load:${key}:${width}:${run}`, async () => {
    const route = ROUTES[key];
    const context = await newContext(width, { frames: key === 'home' });
    const page = await newPage(context, width);
    const cdp = cdpOf.get(page);
    const net = trackNetwork(cdp);
    await cdp.send('Network.enable');
    const mainFrameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id;
    const up = uptimeNow();
    const t0 = Date.now();
    let error = null;
    let response = null;
    try {
      response = await page.goto(BASE + route.path, { waitUntil: 'commit', timeout: 120_000 });
    } catch (e) {
      error = `goto: ${firstLine(e)}`;
    }
    const snapsPromise =
      route.cards && error === null
        ? cardSnapshots(page, cdp, route.cards, t0)
        : Promise.resolve(null);
    if (error === null) {
      try {
        await waitReady(page, route.ready, width);
      } catch (e) {
        error = `ready: ${firstLine(e)}`;
      }
    }
    const readyWall = Date.now() - t0;
    const snaps = await snapsPromise;
    await page.waitForLoadState('load', { timeout: 60_000 }).catch(() => undefined);
    await sleep(3_000);
    await oneScroll(page, width);
    await sleep(1_000);
    const facts = await page.evaluate(COLLECT_LOAD).catch((e) => ({ error: firstLine(e) }));
    const loadEpochMs = await page
      .evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        return nav && nav.loadEventStart > 0 ? performance.timeOrigin + nav.loadEventStart : null;
      })
      .catch(() => null);
    const bytes = net.summary(mainFrameId, loadEpochMs);
    if (bytes.nonGet.length > 0)
      results.loadRequestsNotGet = [
        ...(results.loadRequestsNotGet ?? []),
        { route: route.path, width, requests: bytes.nonGet },
      ];
    const headers = response ? response.headers() : {};
    let blank = null;
    if (snaps) {
      blank = await analyzeSnapshots(snaps, WIDTHS[width].width);
      const last = snaps.at(-1);
      if (last && last.png) {
        const dir = join(ASSETS, 'shots');
        mkdirSync(dir, { recursive: true });
        writeFileSync(
          join(dir, `cards-${key}-${width}-run${run}-${last.mark}ms.png`),
          Buffer.from(last.png, 'base64'),
        );
      }
    }
    await context.close();
    const ready = (() => {
      const s = facts.stamps ?? {};
      if (route.ready === 'editor' || route.ready === 'presenter')
        return s.studio !== undefined &&
          s[route.ready === 'editor' ? '.pt-viewer[data-settled]' : '.ts-presenter'] !== undefined
          ? Math.max(
              s.studio,
              s[route.ready === 'editor' ? '.pt-viewer[data-settled]' : '.ts-presenter'],
            )
          : null;
      if (route.ready === 'viewer') return s['.pt-viewer[data-settled]'] ?? null;
      if (route.ready === 'decks' || route.ready === 'trash') return s['[data-hydrated]'] ?? null;
      return s['main h1'] ?? null;
    })();
    return {
      key,
      path: route.path,
      width,
      run,
      uptime: up,
      error,
      status: response ? response.status() : null,
      cache: headers['x-vercel-cache'] ?? null,
      cacheControl: headers['cache-control'] ?? null,
      readyWall,
      ready,
      ...facts,
      bytes,
      blank,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Links: click to first drawn frame, cold and warm

/**
 * The links of the four surfaces that a read only visitor can follow, plus the two that need a
 * deck of one's own (local). `from` and `to` are ROUTES keys or paths; `sel` the link.
 */
function linkList(scratch) {
  const list = [
    { id: 'home->new', from: 'home', sel: '[data-control="site.hero.new"]', to: ROUTES.new },
    {
      id: 'home->decks',
      from: 'home',
      sel: '[data-control="site.foot.product.your-presentations"]',
      to: ROUTES.decks,
    },
    { id: 'decks->new', from: 'decks', sel: '[data-control="home.blank"]', to: ROUTES.new },
    { id: 'decks->trash', from: 'decks', sel: '[data-control="home.trash"]', to: ROUTES.trash },
    { id: 'trash->decks', from: 'trash', sel: '[data-control="appbar.home"]', to: ROUTES.decks },
  ];
  if (scratch) {
    list.push({
      id: 'decks->edit',
      from: 'decks',
      sel: `[data-control="home.open.${scratch.a}"]`,
      to: { path: `/edit/${scratch.a}`, ready: 'editor', frame: '.ts-title-row' },
      storage: true,
    });
    list.push({
      id: 'edit->decks',
      from: { path: `/edit/${scratch.a}`, ready: 'editor' },
      sel: '[data-control="title.home"]',
      to: ROUTES.decks,
      storage: true,
    });
  } else {
    list.push({
      id: 'edit->decks',
      from: 'new',
      sel: '[data-control="title.home"]',
      to: ROUTES.decks,
      via: 'from /new',
    });
  }
  return list;
}

const routeOf = (r) => (typeof r === 'string' ? ROUTES[r] : r);

async function clickToFrame(page, width, link, opts = {}) {
  const to = routeOf(link.to);
  /* a cover beside the middle one comes forward on its first tap, so it is brought there first */
  const dock = page.locator(link.sel.replace('home.open.', 'home.dock.'));
  if (link.sel.includes('home.open.') && (await dock.isVisible().catch(() => false))) {
    if ((await dock.getAttribute('aria-current')) !== 'true') {
      await dock.click();
      await sleep(700);
    }
  }
  const token = await page.evaluate(() => {
    window.__feelToken = Math.random();
    try {
      sessionStorage.removeItem('__feelClick');
    } catch {
      // storage refused
    }
    return window.__feelToken;
  });
  await page.evaluate(
    ({ path, frame, sample }) => {
      const F = window.__feel;
      F.navPred = () => {
        if (!location.pathname.startsWith(path)) return false;
        const el = document.querySelector(frame);
        return Boolean(el && el.getClientRects().length > 0);
      };
      F.navSample = sample
        ? () => {
            const marks = [...document.querySelectorAll('svg.ts-mark, .ts-skeleton-mark')].filter(
              (m) =>
                m.closest(
                  '[data-control="appbar.home"], [data-control="title.home"], .ts-title-row',
                ),
            );
            const m = marks[0] ?? null;
            const r = m ? m.getBoundingClientRect() : null;
            const link = m ? m.closest('a') : null;
            return {
              path: location.pathname,
              mark: m ? (m.tagName === 'svg' ? 'svg' : 'skeleton') : 'none',
              rect: r
                ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
                : null,
              vt: link
                ? getComputedStyle(link).viewTransitionName
                : m
                  ? getComputedStyle(m).viewTransitionName
                  : null,
            };
          }
        : null;
      F.navSampleFrames = 120;
      F.armNav();
    },
    { path: to.path, frame: to.frame, sample: opts.sample === true },
  );
  const locator = page.locator(link.sel).first();
  await locator.waitFor({ state: 'visible', timeout: 30_000 });
  if (WIDTHS[width].mobile) await locator.tap();
  else {
    await locator.hover();
    await sleep(HOVER_MS);
    await locator.click();
  }
  await page.waitForFunction(READY[to.ready], null, { timeout: readyTimeout(width) });
  const same = await page.evaluate((t) => window.__feelToken === t, token).catch(() => false);
  if (same) {
    await page
      .waitForFunction(() => window.__feel.nav && window.__feel.nav.done, null, { timeout: 15_000 })
      .catch(() => undefined);
    const nav = await page.evaluate(() => window.__feel.nav);
    const stamps = await page.evaluate(() => window.__feel.stamps);
    const readyStamp =
      to.ready === 'editor'
        ? stamps.studio !== undefined && stamps['.pt-viewer[data-settled]'] !== undefined
          ? Math.max(stamps.studio, stamps['.pt-viewer[data-settled]'])
          : null
        : null;
    return {
      how: 'same document',
      ms: nav.paintNow !== null && nav.clickTs !== null ? nav.paintNow - nav.clickTs : null,
      nextFrameMs: nav.nextTs !== null && nav.clickTs !== null ? nav.nextTs - nav.clickTs : null,
      fromPointerdown:
        nav.paintNow !== null && nav.downTs !== null ? nav.paintNow - nav.downTs : null,
      frames: nav.frames,
      viewTransition: nav.vt,
      readyMs:
        readyStamp !== null && nav.clickTs !== null && readyStamp > nav.clickTs
          ? readyStamp - nav.clickTs
          : null,
      samples: nav.samples,
    };
  }
  const doc = await page.evaluate((frameSel) => {
    let click = null;
    try {
      click = JSON.parse(sessionStorage.getItem('__feelClick') || 'null');
    } catch {
      // storage refused
    }
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    const nav = performance.getEntriesByType('navigation')[0];
    const F = window.__feel;
    const frameAt = F && F.stamps ? F.stamps[frameSel] : undefined;
    return {
      click,
      fcpEpoch: fcp ? performance.timeOrigin + fcp.startTime : null,
      frameEpoch: frameAt !== undefined ? performance.timeOrigin + frameAt : null,
      activationStart: nav && 'activationStart' in nav ? nav.activationStart : null,
      navType: nav ? nav.type : null,
    };
  }, to.frame);
  return {
    how: 'document navigation',
    ms: doc.click && doc.fcpEpoch !== null ? doc.fcpEpoch - doc.click.epoch : null,
    frameMs: doc.click && doc.frameEpoch !== null ? doc.frameEpoch - doc.click.epoch : null,
    fromPointerdown:
      doc.click && doc.click.downEpoch && doc.fcpEpoch !== null
        ? doc.fcpEpoch - doc.click.downEpoch
        : null,
    prerendered: typeof doc.activationStart === 'number' && doc.activationStart > 0,
    activationStart: doc.activationStart,
  };
}

async function linkProbe(link, width, run, scratch) {
  return once(`link:${link.id}:${width}:${run}`, async () => {
    const from = routeOf(link.from);
    const context = await newContext(width, link.storage ? { storageState: scratch.storage } : {});
    const out = {
      id: link.id,
      via: link.via ?? null,
      cold: null,
      warm: null,
      error: null,
      uptime: uptimeNow(),
    };
    try {
      for (const visit of ['cold', 'warm']) {
        const page = await newPage(context, width);
        await page.goto(BASE + from.path, { waitUntil: 'commit', timeout: 120_000 });
        await waitReady(page, from.ready, width);
        await sleep(1_000);
        if (from.ready === 'editor') await dismissPrompts(page);
        out[visit] = await clickToFrame(page, width, link);
        await page.close();
      }
    } catch (e) {
      out.error = firstLine(e);
    } finally {
      await context.close();
    }
    return out;
  });
}

// ---------------------------------------------------------------------------------------------
// Scratch decks (local only): two per width, made through /new and removed through the product

const STATE = () => {
  const s = window.turboslide.studio.describe().state;
  return {
    revision: s.revision,
    pending: s.sync?.pending ?? s.pending ?? 0,
    serverRevision: s.serverRevision ?? null,
    deckId: s.deckId ?? null,
  };
};

async function settledState(page, timeout = 30_000) {
  const until = Date.now() + timeout;
  for (;;) {
    const s = await page.evaluate(STATE);
    if (s.pending === 0) return s;
    if (Date.now() > until) return s;
    await sleep(150);
  }
}

async function invokeWrite(page, action, input) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const s = await settledState(page);
    try {
      return await page.evaluate(
        ([a, i]) => window.turboslide.studio.invoke(a, i),
        [action, { ...input, baseRevision: s.revision }],
      );
    } catch (e) {
      if (attempt === 1) throw e;
      await sleep(500);
    }
  }
  return null;
}

async function makeScratch(width) {
  return once(`scratch:${width}`, async () => {
    const context = await newContext(width);
    const made = { width, a: null, b: null, storage: null, firstWrite: null, error: null };
    try {
      const page = await newPage(context, width);
      await page.goto(BASE + '/new', { waitUntil: 'commit', timeout: 120_000 });
      // the first write, sent from the page in the frame the editor is ready, timed from the
      // navigation start: ready, then the server's acknowledgement (revision 1, nothing pending)
      made.firstWrite = await page.evaluate(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        const deadline = performance.now() + 170_000;
        const ready = () =>
          Boolean(window.turboslide?.studio) &&
          Boolean(document.querySelector('.pt-viewer[data-settled]'));
        while (!ready()) {
          if (performance.now() > deadline) return { error: 'the editor never became ready' };
          await frame();
        }
        const readyAt = performance.now();
        const studio = window.turboslide.studio;
        const info = await studio.invoke('deck.info', {});
        const sentAt = performance.now();
        await studio.invoke('slide.new', { layout: 'title', baseRevision: info.revision ?? 0 });
        const invokedAt = performance.now();
        for (;;) {
          const s = studio.describe().state;
          const pending = s.sync?.pending ?? s.pending ?? 0;
          if (s.revision >= 1 && pending === 0) break;
          if (performance.now() > deadline) return { readyAt, sentAt, error: 'no acknowledgement' };
          await new Promise((r) => setTimeout(r, 4));
        }
        return {
          readyAt,
          sentAt,
          invokedAt,
          ackAt: performance.now(),
          deckId: studio.describe().state.deckId ?? null,
        };
      });
      await page.waitForURL(/\/edit\//, { timeout: 60_000 }).catch(() => undefined);
      made.a =
        made.firstWrite.deckId ??
        decodeURIComponent(new URL(page.url()).pathname.split('/')[2] ?? '');
      await dismissPrompts(page);
      // two more slides: four in all, for the reorder and the slide delete
      await invokeWrite(page, 'slide.new', { layout: 'title' });
      await invokeWrite(page, 'slide.new', { layout: 'title' });
      await settledState(page);
      await page.close();
      const second = await newPage(context, width);
      await second.goto(BASE + '/new', { waitUntil: 'commit', timeout: 120_000 });
      await waitReady(second, 'editor', width);
      await invokeWrite(second, 'slide.new', { layout: 'title' });
      await second.waitForURL(/\/edit\//, { timeout: 60_000 }).catch(() => undefined);
      const sb = await settledState(second);
      made.b = sb.deckId ?? decodeURIComponent(new URL(second.url()).pathname.split('/')[2] ?? '');
      await second.close();
      made.storage = await context.storageState();
      console.log(`feel: scratch decks at ${width}: ${made.a}, ${made.b}`);
    } catch (e) {
      made.error = firstLine(e);
      console.log(`feel: scratch decks at ${width} failed: ${made.error}`);
    } finally {
      await context.close();
    }
    results.scratch.push({ width, a: made.a, b: made.b, error: made.error, cleaned: null });
    return made;
  });
}

async function removeScratch(scratch) {
  const row = results.scratch.find((s) => s.width === scratch.width);
  const W = 1440;
  const context = await newContext(W, scratch.storage ? { storageState: scratch.storage } : {});
  const cleaned = {};
  try {
    for (const id of [scratch.a, scratch.b].filter(Boolean)) {
      cleaned[id] = false;
      const page = await newPage(context, W);
      try {
        await page.goto(`${BASE}/edit/${id}`, { waitUntil: 'commit', timeout: 120_000 });
        await waitReady(page, 'editor', W);
        await dismissPrompts(page);
        await settledState(page);
        await openMenu(page, 'file');
        await page.locator('[data-control="menu.file.moveToTrash"]').click();
        await page.waitForURL(/\/decks$/, { timeout: 30_000 });
        await page.goto(`${BASE}/decks/trash`, { waitUntil: 'commit', timeout: 120_000 });
        await waitReady(page, 'trash', W);
        const card = page.locator(`[data-control="trash.card.${id}"]`);
        await card.waitFor({ timeout: 30_000 });
        await page.locator(`[data-control="trash.delete.${id}"]`).click();
        await page.locator('[data-control="trash.confirm.ok"]').click();
        await card.waitFor({ state: 'detached', timeout: 30_000 });
        cleaned[id] = true;
      } catch (e) {
        // the window API path, as scripts/probes/new-write-probe.mjs falls back to it
        try {
          await page.goto(`${BASE}/edit/${id}`, { waitUntil: 'commit', timeout: 120_000 });
          await waitReady(page, 'editor', W);
          const trashed = await invokeWrite(page, 'deck.trash', { id }).then(
            () => 'trashed',
            (x) => `trash refused: ${firstLine(x)}`,
          );
          const removed = await invokeWrite(page, 'deck.remove', { id, confirm: true }).then(
            () => 'removed',
            (x) => `remove refused: ${firstLine(x)}`,
          );
          cleaned[id] = `window API (${trashed}, ${removed}) after: ${firstLine(e)}`;
        } catch (e2) {
          cleaned[id] = `failed: ${firstLine(e2)}`;
        }
      } finally {
        await page.close().catch(() => undefined);
      }
    }
  } finally {
    await context.close();
  }
  if (row) row.cleaned = cleaned;
  console.log(`feel: scratch cleanup at ${scratch.width}: ${JSON.stringify(cleaned)}`);
}

// ---------------------------------------------------------------------------------------------
// Frame strips (--frames): 0.2x playback, screencast frames on disk with an index page

async function strip(page, name, width, body, tailMs = 2_000) {
  if (!args.frames) return body();
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => {
    frames.push({ data: f.data, ts: f.metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => undefined);
  });
  await cdp.send('Animation.enable').catch(() => undefined);
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0.2 }).catch(() => undefined);
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 70,
    maxWidth: 960,
    maxHeight: 960,
    everyNthFrame: 1,
  });
  let result;
  try {
    result = await body();
    await sleep(tailMs);
  } finally {
    await cdp.send('Page.stopScreencast').catch(() => undefined);
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 1 }).catch(() => undefined);
    await cdp.detach().catch(() => undefined);
    const dir = join(ASSETS, 'strips', `${name}-${width}`);
    mkdirSync(dir, { recursive: true });
    // a strip folder holds one run's frames: an earlier run's frames under the same label go
    for (const old of readdirSync(dir)) if (old.endsWith('.jpg')) rmSync(join(dir, old));
    const t0 = frames[0]?.ts ?? 0;
    const rows = frames.map((f, i) => {
      const file = `${String(i).padStart(3, '0')}-${Math.round((f.ts - t0) * 1000)}ms.jpg`;
      writeFileSync(join(dir, file), Buffer.from(f.data, 'base64'));
      return file;
    });
    writeFileSync(
      join(dir, 'index.html'),
      `<!doctype html><meta charset="utf-8"><title>${name} ${width}</title><style>body{font:12px system-ui;background:#222;color:#ddd}figure{display:inline-block;margin:4px}img{width:320px;display:block}</style><p>${name} at ${width}, 0.2x playback, ${rows.length} frames; the label is the screencast time from the first frame (5x the real time).</p>${rows.map((f) => `<figure><img src="${f}"><figcaption>${f}</figcaption></figure>`).join('')}`,
    );
    results.strips.push({ name, width, dir: relative(ROOT, dir), frames: rows.length });
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// The rows

/** G2: the CSS of the product, read for ease-in and for durations that are not motion tokens. */
function cssMotionAudit() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      if (name.name === 'node_modules' || name.name === 'dist' || name.name.startsWith('.'))
        continue;
      const p = join(dir, name.name);
      if (name.isDirectory()) walk(p);
      else if (name.name.endsWith('.css')) files.push(p);
    }
  };
  for (const root of ['apps/studio/src', 'packages']) walk(resolve(ROOT, root));
  const MOTION =
    /^(transition|transition-duration|transition-delay|transition-timing-function|animation|animation-duration|animation-delay|animation-timing-function)$/;
  let easeIn = 0;
  let easeInOut = 0;
  let easeInVar = 0;
  let durations = 0;
  let zeroDurations = 0;
  const byFile = {};
  for (const file of files) {
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rel = relative(ROOT, file);
    const decl = /([-a-zA-Z]+)\s*:\s*([^;{}]+)/g;
    let m;
    while ((m = decl.exec(css)) !== null) {
      const prop = m[1].trim().toLowerCase();
      const value = m[2];
      const isMotion = MOTION.test(prop);
      const isToken = prop.startsWith('--');
      if (!isMotion && !isToken) continue;
      const ei = (value.match(/\bease-in\b(?!-out)/g) ?? []).length;
      const eio = (value.match(/\bease-in-out\b/g) ?? []).length;
      const eiv = (value.match(/var\(\s*--pt-ease-in\s*[,)]/g) ?? []).length;
      if (isMotion || (isToken && ei > 0)) {
        easeIn += ei;
        easeInOut += isMotion ? eio : 0;
      }
      easeInVar += isMotion ? eiv : 0;
      if (!isMotion) {
        if (ei > 0) byFile[rel] = (byFile[rel] ?? 0) + ei;
        continue;
      }
      const stripped = value.replace(/var\([^()]*(\([^()]*\))?[^()]*\)/g, ' ');
      const times = stripped.match(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g) ?? [];
      for (const t of times) {
        if (Number.parseFloat(t) === 0) zeroDurations += 1;
        else {
          durations += 1;
          byFile[rel] = (byFile[rel] ?? 0) + 1;
        }
      }
      if (ei + eio + eiv > 0) byFile[rel] = (byFile[rel] ?? 0) + ei + eio + eiv;
    }
  }
  const top = Object.entries(byFile)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([f, n]) => `${f}: ${n}`);
  return { files: files.length, easeIn, easeInOut, easeInVar, durations, zeroDurations, top };
}

function rowG2(run) {
  const audit = cssMotionAudit();
  record('G2', 'all', run, {
    case: 'ease-in (literal and var(--pt-ease-in))',
    value: audit.easeIn + audit.easeInVar,
    unit: 'count',
    target: 0,
    targetText: 'nothing uses ease-in',
    details: audit,
  });
  record('G2', 'all', run, {
    case: 'durations outside the motion tokens',
    value: audit.durations,
    unit: 'count',
    target: 0,
    targetText: 'every transition and animation reads a motion token',
    note: `nonzero literal times in transition and animation declarations of ${audit.files} CSS files; ${audit.zeroDurations} zero durations and ${audit.easeInOut} ease-in-out beside them; CSS in TSX not read`,
    details: audit,
  });
}

function rowG9(run) {
  const script = join(process.env.HOME ?? '', '.claude/skills/ui-smells/scripts/scan.sh');
  if (!existsSync(script)) {
    notMeasured('G9', 'all', run, 'scan.sh apps/studio copy', `no ${script}`);
    return;
  }
  const out = spawnSync('bash', [script, 'apps/studio', 'copy'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const text = `${out.stdout ?? ''}`;
  const hits = /(\d+) hits\s*$/.exec(text.trim());
  const lines = text
    .split('\n')
    .filter((l) => /:\d+:/.test(l))
    .slice(0, 30);
  record('G9', 'all', run, {
    case: 'scan.sh apps/studio copy',
    value: hits ? Number(hits[1]) : null,
    unit: 'hits',
    target: 0,
    targetText: 'ui-smells copy scan reads 0 hits',
    details: { hits: lines },
  });
  // the copy tests the row names: the site's words and the theme's copy lists
  const vitest = resolve(ROOT, 'node_modules/.bin/vitest');
  for (const [dir, test] of [
    ['apps/studio', 'src/components/site/copy.test.ts'],
    ['packages/theme', 'src/copy.test.ts'],
  ]) {
    if (!existsSync(resolve(ROOT, dir, test)) || !existsSync(vitest)) {
      notMeasured('G9', 'all', run, `${dir}/${test}`, 'no test file or no vitest');
      continue;
    }
    const res = spawnSync(vitest, ['run', test], {
      cwd: resolve(ROOT, dir),
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', CI: '1' },
    });
    const outText = `${res.stdout ?? ''}${res.stderr ?? ''}`;
    const tests = /Tests\s+(.+)/.exec(outText)?.[1]?.trim() ?? null;
    record('G9', 'all', run, {
      case: `${dir}/${test}`,
      value: res.status === 0,
      unit: 'bool',
      target: true,
      op: '==',
      note: tests,
    });
  }
}

async function rowLoads(width, run) {
  const keys = Object.keys(ROUTES).filter((k) => !(ROUTES[k].localOnly && args.readOnly));
  const loads = {};
  for (const key of keys) {
    loads[key] = await loadProbe(key, width, run);
  }
  if (args.readOnly) loads.edit = null;
  // G5: CLS 0 on every route
  for (const key of Object.keys(ROUTES)) {
    const l = loads[key];
    if (!l) {
      notMeasured(
        'G5',
        width,
        run,
        ROUTES[key].path,
        'read only base: the editor of a real deck is not opened',
      );
      continue;
    }
    record('G5', width, run, {
      case: l.path,
      value: l.error && l.cls === undefined ? null : l.cls,
      unit: 'cls',
      target: 0,
      op: '==',
      targetText: 'CLS 0 over load + 3 s + one scroll',
      uptime: l.uptime,
      note: l.error ?? null,
      details: { shifts: l.shifts, status: l.status },
    });
  }
  // G10: decoded JS per route
  for (const key of Object.keys(ROUTES)) {
    const l = loads[key];
    if (!l) {
      notMeasured(
        'G10',
        width,
        run,
        ROUTES[key].path,
        'read only base: the editor of a real deck is not opened',
      );
      continue;
    }
    record('G10', width, run, {
      case: l.path,
      value: l.bytes.js,
      unit: 'bytes',
      target: ROUTES[key].js,
      targetText: JS_TARGET_TEXT,
      uptime: l.uptime,
      note: l.error ?? null,
      details: {
        jsEncoded: l.bytes.jsEncoded,
        jsFiles: l.bytes.jsCount,
        prefetchJs: l.bytes.prefetchJs,
        prefetchJsEncoded: l.bytes.prefetchJsEncoded,
        prefetchJsFiles: l.bytes.prefetchJsFiles,
        jsResourceTiming: l.jsResourceTiming,
        speculativeJs: l.bytes.speculativeJs,
        speculativeJsEncoded: l.bytes.speculativeJsEncoded,
        speculativeJsFiles: l.bytes.speculativeJsFiles,
        css: l.bytes.css,
        cssEncoded: l.bytes.cssEncoded,
        fonts: l.bytes.font,
        fontsEncoded: l.bytes.fontEncoded,
        images: l.bytes.image,
        largestScripts: l.bytes.scripts,
      },
    });
  }
  return loads;
}

async function rowE1(width, run, loads, scratch) {
  for (const key of ['new', 'edit']) {
    const l = loads[key];
    if (!l) {
      notMeasured(
        'E1',
        width,
        run,
        `first drawn frame ${ROUTES[key].path}`,
        'read only base: the editor of a real deck is not opened',
      );
      continue;
    }
    record('E1', width, run, {
      case: `first drawn frame ${l.path} (FCP, cold)`,
      value: l.fcp,
      unit: 'ms',
      target: 200,
      targetText: 'first drawn frame <= 200 ms cold locally',
      uptime: l.uptime,
      note: args.local ? null : 'the target names the local build',
      details: {
        ttfb: l.ttfb,
        lcp: l.lcp?.t ?? null,
        ready: l.ready,
        titleRowAt: l.stamps?.['.ts-title-row'] ?? null,
      },
    });
    record('E1', width, run, {
      case: `editor ready ${l.path} (studio handle and settled stage, cold)`,
      value: l.ready,
      unit: 'ms',
      target: null,
      note: 'the measure behind the 1,267 ms of 2026-09-14; reported, the target is on the accepted write',
      uptime: l.uptime,
    });
  }
  if (args.readOnly) {
    notMeasured(
      'E1',
      width,
      run,
      'first write accepted (cold, /new)',
      'read only base: a first write creates a deck',
    );
  } else if (!scratch || !scratch.firstWrite || scratch.firstWrite.error) {
    notMeasured(
      'E1',
      width,
      run,
      'first write accepted (cold, /new)',
      scratch?.error ?? scratch?.firstWrite?.error ?? 'no scratch deck',
    );
  } else {
    const fw = scratch.firstWrite;
    record('E1', width, run, {
      case: 'first write accepted (cold, /new)',
      value: fw.ackAt,
      unit: 'ms',
      target: 600,
      targetText: 'first write accepted <= 600 ms cold (the check names production at 1440)',
      note: 'navigation start to the acknowledgement of a slide.new sent in the frame the editor was ready',
      details: fw,
    });
  }
}

async function rowP1(width, run, loads) {
  const l = loads.deck;
  if (!l || !l.blank) {
    notMeasured('P1', width, run, 'blank strip cards', l?.error ?? 'no snapshots');
    return;
  }
  const worst = Math.max(...l.blank.map((b) => b.blank ?? 0));
  const inView = Math.max(...l.blank.map((b) => b.inView ?? 0));
  record('P1', width, run, {
    case: 'blank strip cards every 100 ms to 2.5 s (worst mark)',
    value: inView === 0 ? null : worst,
    status: inView === 0 ? 'not measured' : 'measured',
    unit: 'cards',
    target: 0,
    targetText: 'no black card in the strip at any moment',
    uptime: l.uptime,
    note: inView === 0 ? 'no strip card in view at this width' : null,
    details: {
      marks: l.blank,
      screenshot: relative(ROOT, join(ASSETS, 'shots', `cards-deck-${width}-run${run}-2500ms.png`)),
    },
  });
}

async function rowE5Blank(width, run, loads) {
  const l = args.readOnly ? loads.new : loads.edit;
  if (!l || !l.blank) {
    notMeasured('E5', width, run, 'blank filmstrip cards (cold)', l?.error ?? 'no snapshots');
    return;
  }
  const worst = Math.max(...l.blank.map((b) => b.blank ?? 0));
  const inView = Math.max(...l.blank.map((b) => b.inView ?? 0));
  record('E5', width, run, {
    case: `blank filmstrip cards in a cold ${l.path} (worst mark)`,
    value: inView === 0 ? null : worst,
    status: inView === 0 ? 'not measured' : 'measured',
    unit: 'cards',
    target: 0,
    targetText: 'no blank card in any frame of a cold load',
    uptime: l.uptime,
    note:
      inView === 0
        ? 'no filmstrip card in view at this width'
        : args.readOnly
          ? '/new has one slide on a read only base'
          : null,
    details: { marks: l.blank },
  });
}

async function rowH(width, run, loads, links) {
  const l = loads.home;
  if (wantsRow('H1')) {
    if (!l || l.error) notMeasured('H1', width, run, 'lcp element', l?.error ?? 'no load');
    else {
      record('H1', width, run, {
        case: 'LCP element is the heading',
        value: Boolean(l.lcp && (l.lcp.tag === 'H1' || l.lcp.inH1)),
        unit: 'bool',
        target: true,
        op: '==',
        targetText: 'the heading is the LCP',
        uptime: l.uptime,
        details: { lcp: l.lcp },
      });
      record('H1', width, run, {
        case: 'LCP time',
        value: l.lcp?.t ?? null,
        unit: 'ms',
        target: null,
        uptime: l.uptime,
        note: 'reported',
      });
      record('H1', width, run, {
        case: 'JS before first paint (external scripts fetched before FCP)',
        value: l.jsBeforeFcp,
        unit: 'bytes',
        target: 0,
        targetText: 'JS before first paint 0 bytes',
        uptime: l.uptime,
        note: `${l.inlineScripts} inline scripts of ${l.inlineScriptBytes} characters beside them (the theme stamp among them); render-blocking external JS ${l.jsRenderBlocking} bytes`,
        details: { files: l.jsBeforeFcpFiles, fcp: l.fcp },
      });
      if (!args.local)
        record('H1', width, run, {
          case: 'cached at the CDN (x-vercel-cache)',
          value: l.cache,
          unit: 'header',
          target: 'HIT',
          op: '==',
          uptime: l.uptime,
          details: { cacheControl: l.cacheControl },
        });
    }
  }
  if (wantsRow('H2')) {
    const link = links['home->new'];
    if (!link || link.error || !link.warm)
      notMeasured('H2', width, run, 'home->new warm', link?.error ?? 'no run');
    else
      record('H2', width, run, {
        case: `home->new warm (${link.warm.how}${link.warm.prerendered ? ', prerendered' : ''})`,
        value: link.warm.ms,
        unit: 'ms',
        target: 50,
        targetText: 'home to new <= 50 ms warm',
        uptime: link.uptime,
        details: link,
      });
  }
  if (wantsRow('H3')) {
    if (!l || l.error || !l.frames || l.frames.length === 0)
      notMeasured(
        'H3',
        width,
        run,
        'heading and buttons in the first frame',
        l?.error ?? 'no frames',
      );
    else {
      // the frame painted at FCP is the last frame that began at or before it
      const fcp = l.fcp ?? 0;
      const painted = l.frames.filter((f) => f.ts <= fcp + 0.5);
      const first = painted.at(-1) ?? l.frames[0];
      const readable = l.frames.find((f) => f.h1Visible && f.linksPressable);
      record('H3', width, run, {
        case: 'heading and buttons readable and pressable in the first painted frame',
        value: Boolean(first && first.h1Visible && first.linksPressable),
        unit: 'bool',
        target: true,
        op: '==',
        uptime: l.uptime,
        details: {
          fcp,
          firstFrame: first,
          firstReadableAt: readable ? readable.t : null,
          readableAfterFcpMs: readable ? Math.max(0, readable.t - fcp) : null,
          frames: l.frames.length,
        },
      });
    }
  }
}

async function rowLinks(width, run, scratch) {
  const links = {};
  for (const link of linkList(scratch)) {
    links[link.id] = await linkProbe(link, width, run, scratch);
  }
  if (wantsRow('G3')) {
    let worst = null;
    for (const [id, l] of Object.entries(links)) {
      if (l.error || !l.warm || typeof l.warm.ms !== 'number') {
        notMeasured(
          'G3',
          width,
          run,
          `${id} warm`,
          l.error ??
            (l.warm ? 'the click stamp or the destination first paint was not read' : 'no run'),
          { details: { cold: l.cold, warm: l.warm } },
        );
        continue;
      }
      record('G3', width, run, {
        case: `${id}${l.via ? ` (${l.via})` : ''} warm, ${l.warm.how}`,
        value: l.warm.ms,
        unit: 'ms',
        target: 50,
        targetText: 'click to first drawn frame <= 50 ms warm on every link',
        uptime: l.uptime,
        details: { cold: l.cold, warm: l.warm },
      });
      record('G3', width, run, {
        case: `${id}${l.via ? ` (${l.via})` : ''} cold, ${l.cold?.how ?? '?'}`,
        value: l.cold?.ms ?? null,
        unit: 'ms',
        target: null,
        uptime: l.uptime,
        note: 'reported; the target is warm',
      });
      if (typeof l.warm.ms === 'number')
        worst = worst === null ? l.warm.ms : Math.max(worst, l.warm.ms);
    }
    record('G3', width, run, {
      case: 'worst warm link',
      value: worst,
      unit: 'ms',
      target: 50,
      targetText: 'click to first drawn frame <= 50 ms warm on every link',
    });
  }
  const one = (row, id, label, target, text, reasonIfMissing) => {
    const l = links[id];
    if (!l) return notMeasured(row, width, run, label, reasonIfMissing);
    if (l.error || !l.warm || typeof l.warm.ms !== 'number')
      return notMeasured(
        row,
        width,
        run,
        label,
        l.error ??
          (l.warm ? 'the click stamp or the destination first paint was not read' : 'no run'),
        { details: { cold: l.cold, warm: l.warm } },
      );
    record(row, width, run, {
      case: `${label}, ${l.warm.how}${l.via ? ` (${l.via})` : ''}`,
      value: l.warm.ms,
      unit: 'ms',
      target,
      targetText: text,
      uptime: l.uptime,
      details: { cold: l.cold, warm: l.warm },
    });
  };
  if (wantsRow('D3'))
    one(
      'D3',
      'decks->edit',
      'decks->edit warm',
      50,
      'click to drawn editor <= 50 ms warm',
      'read only base: a visitor has no deck of their own on /decks, and making one is a write',
    );
  if (wantsRow('D5'))
    one('D5', 'edit->decks', 'edit->decks warm', 50, 'edit to decks <= 50 ms', 'no run');
  return links;
}

/** G4: the mark through /decks to /edit (or to /new on a read only base), frame by frame. */
async function rowG4(width, run, scratch) {
  const link = scratch
    ? linkList(scratch).find((l) => l.id === 'decks->edit')
    : linkList(null).find((l) => l.id === 'decks->new');
  const context = await newContext(width, link.storage ? { storageState: scratch.storage } : {});
  const up = uptimeNow();
  try {
    const page = await newPage(context, width);
    await page.goto(BASE + ROUTES.decks.path, { waitUntil: 'commit', timeout: 120_000 });
    await waitReady(page, 'decks', width);
    await sleep(1_000);
    // a first visit warms the destination, as G3's warm visit does
    await clickToFrame(page, width, link);
    await page.goto(BASE + ROUTES.decks.path, { waitUntil: 'commit', timeout: 120_000 });
    await waitReady(page, 'decks', width);
    await sleep(1_000);
    const nav = await strip(page, `G4-${link.id}`, width, () =>
      clickToFrame(page, width, link, { sample: true }),
    );
    const samples = nav.samples ?? [];
    const kinds = [...new Set(samples.map((s) => s.mark))];
    const missing = samples.filter((s) => s.mark !== 'svg').length;
    const rects = [...new Set(samples.filter((s) => s.rect).map((s) => s.rect.join(',')))];
    record('G4', width, run, {
      case: `${link.id}: the mark drawn and still in every frame`,
      value: samples.length > 0 && missing === 0 && rects.length === 1,
      unit: 'bool',
      target: true,
      op: '==',
      targetText: 'the mark stays still from /decks to /edit',
      uptime: up,
      note: `${samples.length} frames sampled, ${missing} without the drawn mark (${kinds.join(', ')}); ${rects.length} distinct mark boxes (x,y,w,h: ${rects.join(' then ')}); view-transition-name ${[...new Set(samples.map((s) => s.vt))].join(', ')}${nav.how === 'document navigation' ? '; a document navigation, the frames after it are not sampled' : ''}`,
      details: { how: nav.how, samples: samples.slice(0, 120) },
    });
  } catch (e) {
    notMeasured('G4', width, run, `${link.id}: the mark drawn in every frame`, firstLine(e), {
      uptime: up,
    });
  } finally {
    await context.close();
  }
}

/** E2 select (pointerdown shows the ring, handles and chip), E3 menus, E9 slideshow, G6, G8, E4 on /new. */
async function rowsOnNew(width, run) {
  const want = ['E2', 'E3', 'E4', 'E9', 'G6', 'G8', 'G1'].some(wantsRow);
  if (!want) return;
  const context = await newContext(width);
  const blocked = [];
  try {
    const page = await openPage(context, width, '/new', 'editor');
    await guardWrites(page, blocked);
    // E4 first, before any input moves the page
    if (wantsRow('E4')) await e4Layout(page, width, run);
    if (wantsRow('E2') || wantsRow('G1')) await e2Select(page, width, run);
    if (wantsRow('E3') || wantsRow('G1') || wantsRow('G8')) await e3Menus(page, width, run);
    if (wantsRow('G8')) await g8Walk(page, width, run);
    if (wantsRow('G6')) await g6Plates(page, width, run, 'editor toolbar and menu bar');
    if (wantsRow('E9') || wantsRow('G1')) await e9Slideshow(page, width, run);
  } catch (e) {
    console.log(`feel: /new rows at ${width} stopped: ${firstLine(e)}`);
    for (const row of ['E2', 'E3', 'E4', 'E9', 'G6', 'G8'])
      if (
        wantsRow(row) &&
        !results.entries.some((x) => x.row === row && x.width === width && x.run === run)
      )
        notMeasured(row, width, run, 'on /new', firstLine(e));
  } finally {
    await context.close();
  }
  if (blocked.length > 0)
    results.blockedWrites = [...(results.blockedWrites ?? []), { width, page: '/new', blocked }];
}

const STAGE_HEADING = '.ts-stagewrap.ts-editor .pt-slide [data-block="heading"]';

async function clearSelection(page) {
  await page.keyboard.press('Escape');
  await sleep(80);
  await page.keyboard.press('Escape');
  await sleep(150);
}

async function e2Select(page, width, run) {
  const box = await page.locator(STAGE_HEADING).first().boundingBox();
  if (!box) {
    notMeasured('E2', width, run, 'pointerdown selects in that frame', 'no heading on the stage');
    return;
  }
  const x = box.x + Math.min(40, box.width / 2);
  const y = box.y + box.height / 2;
  const samples = [];
  await clearSelection(page);
  for (let i = 0; i < REPS; i += 1) {
    await page.mouse.move(x, y);
    const s = await oneInput(page, {
      type: 'pointerdown',
      maxFrames: 90,
      installPred: () => {
        window.__feel.pred = () =>
          Boolean(document.querySelector('.ts-select.is-selected')) &&
          document.querySelectorAll('.ts-handle').length >= 8 &&
          Boolean(document.querySelector('.ts-select-chip'));
      },
      act: () => page.mouse.down(),
      after: () => page.mouse.up(),
    });
    samples.push(s);
    await clearSelection(page);
  }
  const sum = summarize(samples);
  addSamples(width, run, 'E2 pointerdown on an object', samples.filter(Boolean));
  record('E2', width, run, {
    case: 'pointerdown shows the ring, eight squares and the chip in the next frame',
    value: sum.n === 0 ? null : sum.shownInNextFrame / sum.n,
    unit: 'fraction',
    target: 1,
    op: '==',
    targetText: 'every pointerdown selects in that frame',
    note: `${sum.shownInNextFrame} of ${sum.n}; frames until shown p75 painted ${round1(sum.hitPaintP75)} ms`,
    details: sum,
  });
  record('E2', width, run, {
    case: 'pointerdown input to paint (Event Timing p75)',
    value: sum.etP75,
    unit: 'ms',
    target: inputTarget(width),
    targetText: INPUT_TARGET_TEXT,
    note: `${sum.etReported} of ${sum.n} inputs over the 16 ms reporting floor; frame probe p75 painted ${round1(sum.paintP75)} ms, second frame ${round1(sum.r2P75)} ms`,
  });
}

async function e3Menus(page, width, run) {
  /* the Menus key opens the panel with File open in the same press; the other names are then in
     the panel, so Edit's box is read once with it open */
  const key = page.locator('[data-control="toolbar.menus"]');
  if (page.viewportSize().width < 720 || !(await key.isVisible().catch(() => false))) {
    notMeasured('E3', width, run, 'menus', 'a phone opens its menus as rows of one menu');
    return;
  }
  const fb = await key.boundingBox();
  await openMenu(page, 'file');
  await sleep(400);
  const eb = await page.locator('[data-control="menubar.edit"]').boundingBox();
  await page.keyboard.press('Escape');
  await sleep(400);
  const openPred = () => {
    window.__feel.pred = () => {
      const m = document.getElementById('ts-menu-file');
      return Boolean(m && m.getClientRects().length > 0);
    };
  };
  const downSamples = [];
  const clickSamples = [];
  await clearSelection(page);
  for (let i = 0; i < REPS; i += 1) {
    await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
    let downShown = null;
    const s = await oneInput(page, {
      type: 'pointerdown',
      installPred: openPred,
      maxFrames: 20,
      act: () => page.mouse.down(),
      after: async () => {
        downShown = await page.evaluate(() => window.__feel.cur && window.__feel.cur.shownPaint);
        await page.mouse.up();
      },
    });
    downSamples.push(s ? { ...s, downShown } : s);
    // the click's own frame: the open menu after the press is released
    await page.keyboard.press('Escape');
    await sleep(200);
    await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
    const c = await oneInput(page, {
      type: 'click',
      installPred: openPred,
      act: async () => {
        await page.mouse.down();
        await page.mouse.up();
      },
    });
    clickSamples.push(c);
    await page.keyboard.press('Escape');
    await sleep(250);
  }
  // hover switch: File open, the pointer moves to Edit
  const hover = [];
  for (let i = 0; i < 6; i += 1) {
    await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await sleep(250);
    const h = await oneInput(page, {
      type: 'pointerover',
      installPred: () => {
        window.__feel.pred = () => {
          const m = document.getElementById('ts-menu-edit');
          return Boolean(m && m.getClientRects().length > 0);
        };
      },
      act: () => page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2, { steps: 1 }),
    });
    hover.push(h);
    await page.keyboard.press('Escape');
    await sleep(250);
  }
  const down = summarize(downSamples);
  const click = summarize(clickSamples);
  const hv = summarize(hover);
  addSamples(width, run, 'E3 open a menu', clickSamples.filter(Boolean));
  const opensOnDown = downSamples.filter((s) => s && s.downShown === true).length;
  record('E3', width, run, {
    case: 'the menu opens on pointerdown (next frame, before the release)',
    value: down.n === 0 ? null : opensOnDown / down.n,
    unit: 'fraction',
    target: 1,
    op: '==',
    note: `${opensOnDown} of ${down.n}`,
    details: down,
  });
  record('E3', width, run, {
    case: 'click opens the menu: input to paint (Event Timing p75)',
    value: click.etP75,
    unit: 'ms',
    target: inputTarget(width),
    targetText: INPUT_TARGET_TEXT,
    note: `${click.shownInNextFrame} of ${click.n} open in the next frame; ${click.etReported} over the reporting floor; frame probe p75 ${round1(click.paintP75)} ms`,
    details: click,
  });
  record('E3', width, run, {
    case: 'moving to another name switches menus in the next frame',
    value: hv.n === 0 ? null : hv.shownInNextFrame / hv.n,
    unit: 'fraction',
    target: 1,
    op: '==',
    note: `${hv.shownInNextFrame} of ${hv.n}; painted p75 ${round1(hv.hitPaintP75)} ms after pointerover`,
    details: hv,
  });
  if (args.frames)
    await strip(page, 'E3-menu', width, async () => {
      await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
      await page.mouse.down();
      await page.mouse.up();
      await sleep(900);
      await page.mouse.move(eb.x + eb.width / 2, eb.y + eb.height / 2, { steps: 4 });
      await sleep(900);
      await page.keyboard.press('Escape');
    });
}

/** G8: the keyboard walk of every menu of the bar and of the toolbar's dropdowns, with no mouse. */
async function g8Walk(page, width, run) {
  const key = page.locator('[data-control="toolbar.menus"]');
  if (page.viewportSize().width < 720 || !(await key.isVisible().catch(() => false))) {
    notMeasured(
      'G8',
      width,
      run,
      'menus keyboard walk',
      'a phone opens its menus as rows of one menu',
    );
    return;
  }
  await clearSelection(page);
  /* the pointer E3 left over a name would open that name's rows under the keyboard's walk */
  await page.mouse.move(2, page.viewportSize().height - 2);
  /* the walk of the names: Enter on the Menus key opens the panel, Left from the first row goes
     back to the names, the arrows walk them and Enter opens one */
  const toNames = async (id) => {
    await key.focus();
    await page.keyboard.press('Enter');
    await sleep(250);
    await page.evaluate(
      (menuId) => document.querySelector(`[data-control="menubar.${menuId}"]`)?.focus(),
      id,
    );
  };
  await toNames('file');
  const menus = [];
  const active = () =>
    page.evaluate(() => {
      const a = document.activeElement;
      return a
        ? {
            control: a.getAttribute('data-control'),
            item: a.getAttribute('data-menu-item'),
            role: a.getAttribute('role'),
          }
        : null;
    });
  const titles = await page.evaluate(() =>
    [...document.querySelectorAll('.ts-menubar-title')].map((b) => b.getAttribute('data-menu')),
  );
  let maxOpen = 0;
  for (let m = 0; m < titles.length; m += 1) {
    const at = await active();
    if (!at || !(at.control ?? '').startsWith('menubar.')) {
      menus.push({ id: titles[m], error: `focus left the bar (${JSON.stringify(at)})` });
      break;
    }
    const id = at.control.slice('menubar.'.length);
    /* the panel shows a name's rows beside it as the focus stands there; Right goes into them */
    await page.keyboard.press('ArrowRight');
    await sleep(300);
    const info = await page.evaluate((menuId) => {
      const root = document.getElementById(`ts-menu-${menuId}`);
      if (!root) return null;
      const rows = [...root.querySelectorAll('[data-menu-item]')].filter(
        (r) => r.getClientRects().length > 0 && r.closest('[role="menu"]') === root,
      );
      const enabled = rows.filter((r) => r.getAttribute('aria-disabled') !== 'true');
      const menuEl = root;
      return {
        rows: rows.length,
        enabled: enabled.map((r) => r.getAttribute('data-menu-item')),
        topLayer: Boolean(
          menuEl &&
          (menuEl.matches(':popover-open') ||
            menuEl.closest(':popover-open') ||
            menuEl.matches(':modal')),
        ),
        openMenus: document.querySelectorAll('[role="menu"]').length,
      };
    }, id);
    if (!info) {
      menus.push({ id, error: 'Right did not reach the rows' });
      break;
    }
    maxOpen = Math.max(maxOpen, info.openMenus);
    const reached = new Set();
    const first = await active();
    if (first?.item) reached.add(first.item);
    for (let k = 0; k < info.enabled.length + 1; k += 1) {
      await page.keyboard.press('ArrowDown');
      const a = await active();
      if (a?.item) reached.add(a.item);
    }
    await page.keyboard.press('Home');
    const home = await active();
    await page.keyboard.press('End');
    const end = await active();
    // Escape: the menu closes and focus is on the trigger in the frame after the key
    const esc = await oneInput(page, {
      type: 'keydown',
      installPred: (menuId) => {
        window.__feel.pred = () =>
          !document.getElementById(`ts-menu-${menuId}`) &&
          document.activeElement === document.querySelector('[data-control="toolbar.menus"]');
      },
      predArg: id,
      act: () => page.keyboard.press('Escape'),
    });
    const afterEsc = await active();
    const stillOpen = await page.evaluate(
      (menuId) => Boolean(document.getElementById(`ts-menu-${menuId}`)),
      id,
    );
    menus.push({
      id,
      rows: info.rows,
      enabled: info.enabled.length,
      reached: info.enabled.filter((r) => reached.has(r)).length,
      homeFirst: info.enabled.length === 0 ? null : home?.item === info.enabled[0],
      endLast: info.enabled.length === 0 ? null : end?.item === info.enabled.at(-1),
      focusAtEnd: end,
      topLayer: info.topLayer,
      escapeReturnsFocusNextFrame: esc ? esc.shown === true : false,
      escapeFrames: esc ? esc.hitFrame : null,
      escapePaintMs: esc ? round1(esc.hitPaint) : null,
      focusAfterEscape: afterEsc,
      openAfterEscape: stillOpen,
    });
    if (stillOpen) {
      await page.keyboard.press('Escape');
      await sleep(150);
    }
    if (m === titles.length - 1) break;
    await toNames(id);
    await page.keyboard.press('ArrowDown');
    await sleep(120);
  }
  // the toolbar's dropdowns: Enter or ArrowDown opens, Escape returns focus to the trigger
  const dropdowns = [];
  const triggers = await page.evaluate(() =>
    [...document.querySelectorAll('.ts-toolbar [aria-haspopup]')]
      .filter(
        (b) =>
          b.getClientRects().length > 0 &&
          !b.disabled &&
          b.getAttribute('aria-disabled') !== 'true',
      )
      .map((b) => b.getAttribute('data-control'))
      .filter(Boolean),
  );
  const openPopups = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role="menu"], [role="listbox"]')]
        .filter((m) => m.getClientRects().length > 0 && getComputedStyle(m).visibility !== 'hidden')
        .map((m) => {
          if (!m.dataset.feelPopup) m.dataset.feelPopup = String(Math.random()).slice(2, 10);
          return {
            key: m.dataset.feelPopup,
            role: m.getAttribute('role'),
            top: Boolean(
              m.matches(':popover-open') || m.closest(':popover-open') || m.matches(':modal'),
            ),
          };
        }),
    );
  for (const control of triggers) {
    const base = new Set((await openPopups()).map((p) => p.key));
    await page.evaluate((c) => document.querySelector(`[data-control="${c}"]`)?.focus(), control);
    await page.keyboard.press('ArrowDown');
    await sleep(250);
    let fresh = (await openPopups()).filter((p) => !base.has(p.key));
    let key = 'ArrowDown';
    if (fresh.length === 0) {
      await page.evaluate((c) => document.querySelector(`[data-control="${c}"]`)?.focus(), control);
      await page.keyboard.press('Enter');
      await sleep(250);
      fresh = (await openPopups()).filter((p) => !base.has(p.key));
      key = 'Enter';
    }
    const opened = fresh.length > 0;
    const topLayer = opened && fresh.every((p) => p.top);
    const focusIn = await active();
    if (opened) {
      await page.keyboard.press('Escape');
      await sleep(150);
    }
    const back = await page.evaluate(
      (c) => document.activeElement === document.querySelector(`[data-control="${c}"]`),
      control,
    );
    const stillOpen = (await openPopups()).some((p) => !base.has(p.key));
    if (stillOpen) await page.keyboard.press('Escape');
    dropdowns.push({
      control,
      opened,
      key,
      roles: fresh.map((p) => p.role),
      topLayer,
      focusInside: focusIn,
      focusBack: opened ? back : null,
      closedByEscape: opened ? !stillOpen : null,
    });
  }
  const walked = menus.filter((m) => !m.error);
  const everyRow = walked.length > 0 && walked.every((m) => m.reached === m.enabled);
  const allTop = walked.length > 0 && walked.every((m) => m.topLayer);
  const escOk = walked.length > 0 && walked.every((m) => m.escapeReturnsFocusNextFrame);
  const homeEnd =
    walked.length > 0 && walked.filter((m) => m.enabled > 0).every((m) => m.homeFirst && m.endLast);
  const ddOk = dropdowns.every((d) => d.opened && d.focusBack && d.closedByEscape);
  record('G8', width, run, {
    case: 'menu bar: every enabled row reached by the arrows',
    value: everyRow,
    unit: 'bool',
    target: true,
    op: '==',
    note: `${walked.length} of ${titles.length} menus walked; rows reached ${walked.reduce((a, m) => a + m.reached, 0)} of ${walked.reduce((a, m) => a + m.enabled, 0)} enabled; submenu rows not walked; type ahead not driven (a letter that is a row's access key runs the row)`,
    details: { menus },
  });
  record('G8', width, run, {
    case: 'menus in the top layer',
    value: allTop,
    unit: 'bool',
    target: true,
    op: '==',
    details: { menus: menus.map((m) => ({ id: m.id, topLayer: m.topLayer })) },
  });
  const escMisses = walked.filter((m) => !m.escapeReturnsFocusNextFrame);
  record('G8', width, run, {
    case: 'Escape closes and returns focus to the trigger in the next frame',
    value: escOk,
    unit: 'bool',
    target: true,
    op: '==',
    note: escMisses.length
      ? escMisses
          .map(
            (m) =>
              `${m.id}: ${m.escapeFrames === null ? 'not within 240 frames' : `frame ${m.escapeFrames}`}, focus then on ${m.focusAfterEscape?.control ?? m.focusAfterEscape?.item ?? m.focusAfterEscape?.role ?? 'body'}${m.openAfterEscape ? ', menu still open' : ''}`,
          )
          .join('; ')
      : null,
    details: {
      menus: walked.map((m) => ({
        id: m.id,
        escapeFrames: m.escapeFrames,
        escapePaintMs: m.escapePaintMs,
        focusAfterEscape: m.focusAfterEscape,
        focusAtEnd: m.focusAtEnd,
        openAfterEscape: m.openAfterEscape,
      })),
    },
  });
  record('G8', width, run, {
    case: 'Home and End move to the first and last rows',
    value: homeEnd,
    unit: 'bool',
    target: true,
    op: '==',
    note:
      walked
        .filter((m) => m.enabled === 0)
        .map((m) => `${m.id} has no enabled row`)
        .join('; ') || null,
  });
  record('G8', width, run, {
    case: 'one menu open at a time',
    value: maxOpen <= 1,
    unit: 'bool',
    target: true,
    op: '==',
    note: `at most ${maxOpen} [role=menu] open during the walk`,
  });
  record('G8', width, run, {
    case: 'toolbar dropdowns: the keyboard opens them and Escape returns focus',
    value: dropdowns.length === 0 ? null : ddOk,
    status: dropdowns.length === 0 ? 'not measured' : 'measured',
    unit: 'bool',
    target: true,
    op: '==',
    note: `${dropdowns.filter((d) => d.opened && d.focusBack).length} of ${dropdowns.length} triggers`,
    details: { dropdowns },
  });
}

/**
 * G6: a shared hover plate per control group. After each hover, an element of the group that is
 * not the hovered control, has the control's box (3 px) and draws something is a plate
 * candidate; the same candidate under two different controls is a shared plate.
 */
async function hoverGroup(page, group) {
  const controls = await page.evaluate((sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (el.getClientRects().length === 0 || el.disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || r.right > innerWidth || r.bottom > innerHeight) continue;
      out.push({
        control: el.getAttribute('data-control') ?? el.className.slice(0, 40),
        x: r.x + r.width / 2,
        y: r.y + r.height / 2,
      });
      if (out.length === 5) break;
    }
    return out;
  }, group.sel);
  if (controls.length < 2)
    return { group: group.name, controls: controls.length, shared: null, ownHover: null };
  const seen = [];
  let ownHover = 0;
  await page.mouse.move(2, 2);
  await sleep(150);
  for (const c of controls) {
    const before = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      const b = el ? (el.closest('button, a, [role="menuitem"], [role="option"]') ?? el) : null;
      return b ? getComputedStyle(b).backgroundColor : null;
    }, c);
    await page.mouse.move(c.x, c.y, { steps: 2 });
    await sleep(260);
    const found = await page.evaluate(
      ({ x, y, container }) => {
        const hit = document.elementFromPoint(x, y);
        const target = hit
          ? (hit.closest('button, a, [role="menuitem"], [role="option"]') ?? hit)
          : null;
        if (!target) return { candidates: [], bg: null };
        const tr = target.getBoundingClientRect();
        const root = target.closest(container) ?? document.body;
        const draws = (el) => {
          const st = getComputedStyle(el);
          if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0)
            return false;
          const bg = st.backgroundColor;
          /* parseFloat, not Number: the fourth field of `rgba(7, 7, 7, 0.06)` is " 0.06)" */
          const alpha = bg.startsWith('rgba')
            ? parseFloat(bg.split(',')[3])
            : bg === 'transparent'
              ? 0
              : 1;
          return alpha > 0 || st.boxShadow !== 'none' || st.backgroundImage !== 'none';
        };
        const near = (r) =>
          Math.abs(r.x - tr.x) <= 3 &&
          Math.abs(r.y - tr.y) <= 3 &&
          Math.abs(r.width - tr.width) <= 6 &&
          Math.abs(r.height - tr.height) <= 6;
        /* the box a ground draws: a plate that spans its group and is cut to one control by
           `clip-path: inset(t r b l round r)` (packages/chrome/src/hover-plate.ts insetOf) draws
           the box inside the insets, which getBoundingClientRect does not apply */
        const visibleRect = (el) => {
          const r = el.getBoundingClientRect();
          const clip = /^inset\(([^)]*)\)$/.exec(getComputedStyle(el).clipPath);
          if (!clip) return r;
          const px = clip[1]
            .split(' round ')[0]
            .trim()
            .split(/\s+/)
            .map((v) => (v.endsWith('%') ? Number.NaN : parseFloat(v)));
          if (px.some((v) => Number.isNaN(v))) return r;
          const [t, rt = t, b = t, l = rt] = px;
          return { x: r.x + l, y: r.y + t, width: r.width - l - rt, height: r.height - t - b };
        };
        const candidates = [];
        for (const el of root.querySelectorAll('*')) {
          if (el === target || el.contains(target) || target.contains(el)) continue;
          const r = visibleRect(el);
          if (!near(r) || !draws(el)) continue;
          if (!el.dataset.feelPlate) el.dataset.feelPlate = String(Math.random()).slice(2, 10);
          candidates.push(el.dataset.feelPlate);
        }
        return { candidates, bg: getComputedStyle(target).backgroundColor };
      },
      { x: c.x, y: c.y, container: group.container },
    );
    if (found.bg !== null && found.bg !== before) ownHover += 1;
    seen.push({ control: c.control, candidates: found.candidates });
  }
  const counts = new Map();
  for (const s of seen)
    for (const id of new Set(s.candidates)) counts.set(id, (counts.get(id) ?? 0) + 1);
  const shared = [...counts.values()].some((n) => n >= 2);
  await page.mouse.move(2, 2);
  return { group: group.name, controls: controls.length, shared, ownHover, seen };
}

async function g6Plates(page, width, run, where) {
  if (WIDTHS[width].mobile) {
    record('G6', width, run, {
      case: `${where}: no plate on touch`,
      status: 'not measured',
      note: 'touch has no hover; the touch half of the check needs a plate to exist, and the desktop widths read whether one does',
    });
    return;
  }
  const groups =
    where === 'viewer toolbar'
      ? [{ name: 'viewer toolbar', sel: '.pt-toolbar button', container: '.pt-toolbar' }]
      : where === 'decks keys'
        ? [
            {
              name: '/decks view and sort keys',
              sel: '[data-control="home.view.grid"], [data-control="home.view.list"], [data-control="home.sort"]',
              container: '.ts-recent-tools',
            },
          ]
        : [
            {
              name: 'editor toolbar',
              sel: '.ts-toolbar button[data-control^="toolbar."]',
              container: '.ts-toolbar',
            },
          ];
  for (const group of groups) {
    const out =
      args.frames && group.name === 'editor toolbar'
        ? await strip(page, 'G6-toolbar-hover', width, () => hoverGroup(page, group))
        : await hoverGroup(page, group);
    if (out.shared === null) {
      record('G6', width, run, {
        case: `${group.name}: one shared hover plate`,
        status: 'not measured',
        note: `${out.controls} controls in view`,
      });
      continue;
    }
    record('G6', width, run, {
      case: `${group.name}: one shared hover plate`,
      value: out.shared,
      status: out.shared ? 'measured' : 'absent today',
      unit: 'bool',
      target: true,
      op: '==',
      note: out.shared
        ? null
        : `no element follows the pointer across ${out.controls} controls; ${out.ownHover} of them tint their own ground on hover`,
      details: out,
    });
  }
  if (where === 'editor toolbar and menu bar') {
    // menu rows: File opened from the keyboard, the pointer walks its first rows
    await page.locator('[data-control="toolbar.menus"]').focus();
    await page.keyboard.press('Enter');
    await sleep(300);
    const out = await hoverGroup(page, {
      name: 'menu rows',
      sel: '#ts-menu-file [data-menu-item]',
      container: '#ts-menu-file',
    });
    await page.keyboard.press('Escape');
    await sleep(150);
    if (out.shared === null)
      record('G6', width, run, {
        case: 'menu rows: one shared hover plate',
        status: 'not measured',
        note: `${out.controls} rows in view`,
      });
    else
      record('G6', width, run, {
        case: 'menu rows: one shared hover plate',
        value: out.shared,
        status: out.shared ? 'measured' : 'absent today',
        unit: 'bool',
        target: true,
        op: '==',
        note: out.shared
          ? null
          : `${out.ownHover} of ${out.controls} rows tint their own ground on hover`,
        details: out,
      });
  }
}

async function e4Layout(page, width, run) {
  const facts = await page.evaluate(() => {
    const doc = document.documentElement;
    const tb = document.querySelector('.ts-toolbar');
    const controls = tb
      ? [...tb.querySelectorAll('button, [role="button"], input')].filter(
          (b) => b.getClientRects().length > 0,
        )
      : [];
    /* the tools for the deck stand in the band and the tools for the slide in their own row */
    const inBand = document.querySelector('.ts-title-row')?.getBoundingClientRect().bottom ?? 0;
    const tops = [
      ...new Set(
        controls
          .map((b) => b.getBoundingClientRect().top)
          .filter((top) => top >= inBand)
          .map((top) => Math.round(top / 4)),
      ),
    ];
    const film = document.querySelector('.ts-film') ?? document.querySelector('.ts-filmstrip');
    const fr = film ? film.getBoundingClientRect() : null;
    const stage = document.querySelector('.pt-stagewrap');
    const sr = stage ? stage.getBoundingClientRect() : null;
    const more = tb
      ? [...tb.querySelectorAll('[data-control]')]
          .filter(
            (b) =>
              /more|overflow/i.test(b.getAttribute('data-control')) &&
              b.getClientRects().length > 0,
          )
          .map((b) => b.getAttribute('data-control'))
      : [];
    const outside = controls.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.right > innerWidth + 1 || r.left < -1;
    }).length;
    return {
      pageOverflowX: doc.scrollWidth > doc.clientWidth + 1,
      pageScrollWidth: doc.scrollWidth,
      toolbarScrollsSideways: tb ? tb.scrollWidth > tb.clientWidth + 1 : null,
      toolbarRows: tops.length,
      toolbarControlsOutside: outside,
      moreKey: more,
      filmstrip: fr
        ? {
            x: Math.round(fr.x),
            y: Math.round(fr.y),
            w: Math.round(fr.width),
            h: Math.round(fr.height),
            horizontal: film.scrollWidth > film.clientWidth + 1 || fr.width > fr.height,
          }
        : null,
      stage: sr
        ? {
            x: Math.round(sr.x),
            y: Math.round(sr.y),
            w: Math.round(sr.width),
            h: Math.round(sr.height),
          }
        : null,
      viewport: { w: innerWidth, h: innerHeight },
    };
  });
  const dir = join(ASSETS, 'shots');
  mkdirSync(dir, { recursive: true });
  const shot = join(dir, `E4-new-${width}-run${run}.png`);
  await page.screenshot({ path: shot }).catch(() => undefined);
  const noOverflow =
    !facts.pageOverflowX &&
    facts.toolbarScrollsSideways === false &&
    facts.toolbarControlsOutside === 0;
  const oneRow = facts.toolbarRows <= 1;
  let ok = noOverflow && oneRow;
  let note = `toolbar rows ${facts.toolbarRows}, controls past the edge ${facts.toolbarControlsOutside}, page overflow ${facts.pageOverflowX}, toolbar scrolls sideways ${facts.toolbarScrollsSideways}, More key ${facts.moreKey.join(' ') || 'none'}`;
  if (width === 390) {
    const horizontal = Boolean(facts.filmstrip && facts.filmstrip.horizontal);
    ok = ok && horizontal;
    note += `; filmstrip ${facts.filmstrip ? (horizontal ? 'horizontal' : 'vertical') : 'absent'} at ${JSON.stringify(facts.filmstrip)}, stage ${JSON.stringify(facts.stage)}`;
  }
  record('E4', width, run, {
    case:
      width === 390
        ? 'phone layout: no overflow, a horizontal filmstrip'
        : 'toolbar fits: no wrap, no sideways scroll',
    value: ok,
    unit: 'bool',
    target: true,
    op: '==',
    note,
    details: { ...facts, screenshot: relative(ROOT, shot) },
  });
}

async function e9Slideshow(page, width, run) {
  const present = page.locator('[data-control="present.open"]').first();
  if (!(await present.isVisible().catch(() => false))) {
    notMeasured(
      'E9',
      width,
      run,
      'slideshow from the editor',
      'no visible Slideshow key at this width',
    );
    return;
  }
  const samples = [];
  for (let i = 0; i < 10; i += 1) {
    await clearSelection(page);
    const s = await oneInput(page, {
      type: 'click',
      installPred: () => {
        window.__feel.pred = () =>
          Boolean(document.querySelector('.ts-slideshow')) &&
          Boolean(document.querySelector('.pt-viewer.is-present'));
      },
      act: () => (WIDTHS[width].mobile ? present.tap() : present.click()),
    });
    const full = await page.evaluate(() => document.fullscreenElement !== null).catch(() => null);
    samples.push(s ? { ...s, fullscreen: full } : s);
    await page.keyboard.press('Escape');
    await page
      .waitForFunction(() => !document.querySelector('.ts-slideshow'), null, { timeout: 10_000 })
      .catch(() => undefined);
    await sleep(300);
  }
  const sum = summarize(samples);
  addSamples(width, run, 'E9 Slideshow', samples.filter(Boolean));
  record('E9', width, run, {
    case: 'click to the first slideshow frame (painted, p75)',
    value: sum.hitPaintP75,
    unit: 'ms',
    target: 50,
    targetText: 'click to first slideshow frame <= 50 ms',
    note: `${sum.shownInNextFrame} of ${sum.n} drawn in the click's next frame; full screen entered ${samples.filter((s) => s && s.fullscreen).length} of ${sum.n} (headless may refuse it); Event Timing p75 ${sum.etP75} ms`,
    details: sum,
  });
  if (args.frames)
    await strip(page, 'E9-slideshow', width, async () => {
      await (WIDTHS[width].mobile ? present.tap() : present.click());
      await sleep(900);
      await page.keyboard.press('Escape');
    });
}

/** P2 and P3 on the viewer. */
async function rowsOnViewer(width, run) {
  if (!['P2', 'P3', 'G6', 'G1'].some(wantsRow)) return;
  const context = await newContext(width);
  const blocked = [];
  try {
    const page = await openPage(context, width, ROUTES.deck.path, 'viewer');
    await guardWrites(page, blocked);
    if (wantsRow('P3')) {
      const facts = await page.evaluate(() => {
        const toast = [...document.querySelectorAll('.ts-snackbar.is-on .ts-snackbar-text')].map(
          (t) => (t.textContent || '').trim(),
        );
        const help = document.querySelector('[data-control="view.help"]');
        const bar = document.querySelector('.pt-toolbar');
        const colours = new Set();
        /* Chromium reports a colour declared in oklch as lab(), which no rgba pattern reads (lane
           6: the Present key's vermilion counted 0), so each fill is drawn on a 1x1 canvas and
           read back as sRGB bytes */
        const pixel = document.createElement('canvas').getContext('2d', {
          willReadFrequently: true,
        });
        const rgbaOf = (value) => {
          if (!pixel) return null;
          pixel.clearRect(0, 0, 1, 1);
          pixel.fillStyle = '#000';
          pixel.fillStyle = value;
          pixel.fillRect(0, 0, 1, 1);
          return [...pixel.getImageData(0, 0, 1, 1).data];
        };
        if (bar)
          for (const el of bar.querySelectorAll('button, a')) {
            if (el.getClientRects().length === 0) continue;
            const bg = getComputedStyle(el).backgroundColor;
            const rgba = rgbaOf(bg);
            if (!rgba || rgba[3] < 128) continue;
            const [r, g, b] = rgba;
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            if (max - min > 60) colours.add(bg);
          }
        return {
          hint: toast,
          helpKey: Boolean(help && help.getClientRects().length > 0),
          accents: [...colours],
        };
      });
      record('P3', width, run, {
        case: 'the hint line is gone',
        value: facts.hint.length === 0,
        unit: 'bool',
        target: true,
        op: '==',
        note: facts.hint.length ? `shown: "${facts.hint.join(' | ')}"` : null,
        details: facts,
      });
      record('P3', width, run, {
        case: 'filled accents on the viewer bar',
        value: facts.accents.length,
        unit: 'count',
        target: null,
        note: `reported (section 3 names two accents on one bar); help key ${facts.helpKey ? 'present' : 'absent'}`,
        details: facts,
      });
    }
    if (wantsRow('G6') || wantsRow('P3')) await g6Plates(page, width, run, 'viewer toolbar');
    if (wantsRow('P2') || wantsRow('G1')) {
      await page.evaluate(
        () =>
          document.activeElement && document.activeElement.blur && document.activeElement.blur(),
      );
      const samples = [];
      for (let i = 0; i < REPS; i += 1) {
        const before = await page.evaluate(() => {
          const on = document.querySelector(
            '.ts-stagewrap .pt-slide[data-slide-id]:not(.is-leaving)',
          );
          return on ? on.getAttribute('data-slide-id') : location.hash;
        });
        const s = await oneInput(page, {
          type: 'keydown',
          installPred: (b) => {
            window.__feel.pred = () => {
              const on = document.querySelector(
                '.ts-stagewrap .pt-slide[data-slide-id]:not(.is-leaving)',
              );
              const now = on ? on.getAttribute('data-slide-id') : location.hash;
              return now !== b;
            };
          },
          predArg: before,
          act: () => page.keyboard.press('ArrowRight'),
        });
        samples.push(s);
        await sleep(250);
      }
      const sum = summarize(samples);
      addSamples(width, run, 'P2 slide change', samples.filter(Boolean));
      record('P2', width, run, {
        case: 'slide change (ArrowRight): input to paint, Event Timing p75',
        value: sum.etP75,
        unit: 'ms',
        target: 16,
        targetText: 'slide change <= 16 ms (14 ms on 2026-09-14)',
        note: `${sum.shownInNextFrame} of ${sum.n} drawn in the next frame; frame probe p75 ${round1(sum.paintP75)} ms`,
        details: sum,
      });
      // present from the viewer: click to the first present frame
      const present = page.locator('[data-control="view.present"]').first();
      if (await present.isVisible().catch(() => false)) {
        const ps = [];
        for (let i = 0; i < 10; i += 1) {
          const s = await oneInput(page, {
            type: 'click',
            installPred: () => {
              window.__feel.pred = () => Boolean(document.querySelector('.pt-viewer.is-present'));
            },
            act: () => (WIDTHS[width].mobile ? present.tap() : present.click()),
          });
          ps.push(s);
          await page.keyboard.press('Escape');
          await page
            .waitForFunction(() => !document.querySelector('.pt-viewer.is-present'), null, {
              timeout: 10_000,
            })
            .catch(() => undefined);
          await sleep(300);
        }
        const p = summarize(ps);
        record('P2', width, run, {
          case: 'Present from the viewer: click to the first present frame (painted, p75)',
          value: p.hitPaintP75,
          unit: 'ms',
          target: 50,
          targetText: "present enters in the click's task",
          note: `${p.shownInNextFrame} of ${p.n} in the next frame`,
          details: p,
        });
      } else
        notMeasured(
          'P2',
          width,
          run,
          'Present from the viewer',
          'no visible Present key at this width',
        );
    }
  } catch (e) {
    for (const row of ['P2', 'P3'])
      if (
        wantsRow(row) &&
        !results.entries.some((x) => x.row === row && x.width === width && x.run === run)
      )
        notMeasured(row, width, run, 'on the viewer', firstLine(e));
  } finally {
    await context.close();
  }
  if (blocked.length > 0)
    results.blockedWrites = [
      ...(results.blockedWrites ?? []),
      { width, page: ROUTES.deck.path, blocked },
    ];
}

/** D1, D2 and the read only part of D4 on /decks; G6 on its keys. */
async function rowsOnDecks(width, run, loads) {
  if (!['D1', 'D2', 'D4', 'G6'].some(wantsRow)) return;
  const context = await newContext(width);
  const blocked = [];
  try {
    const page = await openPage(context, width, ROUTES.decks.path, 'decks');
    await guardWrites(page, blocked);
    if (wantsRow('D2')) {
      const facts = await page.evaluate(() => {
        const vis = (el) => el && el.getClientRects().length > 0;
        const starts = [
          ...document.querySelectorAll(
            'main a, main button, .ts-home-page a, .ts-home-page button',
          ),
        ]
          .filter(vis)
          .filter(
            (el) =>
              /^(new presentation|blank presentation)$/i.test((el.textContent || '').trim()) ||
              ['home.blank', 'home.empty.new'].includes(el.getAttribute('data-control')),
          )
          .map((el) => el.getAttribute('data-control') ?? (el.textContent || '').trim());
        const empty = Boolean(document.querySelector('[data-control="home.empty"]'));
        const switches = ['home.view.grid', 'home.view.list', 'home.sort'].filter((c) =>
          vis(document.querySelector(`[data-control="${c}"]`)),
        );
        return {
          starts: [...new Set(starts)],
          empty,
          switches,
          emptyText: (
            document.querySelector('[data-control="home.empty"]')?.textContent || ''
          ).trim(),
        };
      });
      const dir = join(ASSETS, 'shots');
      mkdirSync(dir, { recursive: true });
      const shot = join(dir, `D2-decks-empty-${width}-run${run}.png`);
      await page.screenshot({ path: shot }).catch(() => undefined);
      if (!facts.empty)
        notMeasured(
          'D2',
          width,
          run,
          'one way to start on an empty list',
          'the list is not empty for this visitor',
        );
      else {
        record('D2', width, run, {
          case: 'ways to start a presentation on an empty list',
          value: facts.starts.length,
          unit: 'count',
          target: 1,
          op: '==',
          note: `${facts.starts.join(', ')}; the empty state reads "${facts.emptyText}"`,
          details: { ...facts, screenshot: relative(ROOT, shot) },
        });
        record('D2', width, run, {
          case: 'no view switch or sort while the list is empty',
          value: facts.switches.length === 0,
          unit: 'bool',
          target: true,
          op: '==',
          note: facts.switches.length ? `shown: ${facts.switches.join(', ')}` : null,
        });
      }
    }
    if (wantsRow('D4')) {
      await page.evaluate(() => document.activeElement?.blur?.());
      await page.keyboard.press('/');
      await sleep(250);
      const focused = await page.evaluate(
        () =>
          document.activeElement?.getAttribute('data-control') ??
          document.activeElement?.tagName ??
          null,
      );
      const typed = await page.evaluate(() =>
        document.activeElement && 'value' in document.activeElement
          ? document.activeElement.value
          : null,
      );
      record('D4', width, run, {
        case: '/ focuses search',
        value: focused === 'home.search' || (focused ?? '').startsWith('home.search'),
        unit: 'bool',
        target: true,
        op: '==',
        note: `focus on ${focused}${typed ? `, field reads "${typed}"` : ''}`,
      });
      await page.keyboard.press('Escape');
      if (typed)
        await page.evaluate(() => {
          const a = document.activeElement;
          if (a && 'value' in a) a.value = '';
        });
    }
    if (wantsRow('G6')) await g6Plates(page, width, run, 'decks keys');
    if (wantsRow('D1')) {
      const l = loads.decks;
      if (l) {
        record('D1', width, run, {
          case: 'CLS of /decks',
          value: l.cls,
          unit: 'cls',
          target: 0,
          op: '==',
          uptime: l.uptime,
        });
        if (!args.local)
          record('D1', width, run, {
            case: 'the document from the CDN (x-vercel-cache)',
            value: l.cache,
            unit: 'header',
            target: 'HIT',
            op: '==',
            uptime: l.uptime,
            details: { cacheControl: l.cacheControl },
          });
      }
      // the server's HTML with scripts off: the app bar, the search, the start band, the list frame
      const ctx = await newContext(width, { javaScriptEnabled: false });
      const p = await ctx.newPage();
      await p.goto(BASE + ROUTES.decks.path, { waitUntil: 'load', timeout: 120_000 });
      const shell = await p.evaluate(() => ({
        appBar: Boolean(document.querySelector('.ts-appbar')),
        search: Boolean(document.querySelector('[data-control="home.search"]')),
        startBand: Boolean(document.querySelector('[data-control="home.new"]')),
        listFrame: Boolean(document.querySelector('.ts-recent')),
        cards: document.querySelectorAll('[data-control^="home.open."]').length,
      }));
      await ctx.close();
      record('D1', width, run, {
        case: 'static shell in the server HTML (app bar, search, start band, list frame)',
        value: shell.appBar && shell.search && shell.startBand && shell.listFrame,
        unit: 'bool',
        target: true,
        op: '==',
        note: args.local
          ? 'local: no CDN to read; the shell is read from the server HTML with scripts off'
          : null,
        details: shell,
      });
    }
  } catch (e) {
    for (const row of ['D1', 'D2', 'D4'])
      if (
        wantsRow(row) &&
        !results.entries.some((x) => x.row === row && x.width === width && x.run === run)
      )
        notMeasured(row, width, run, 'on /decks', firstLine(e));
  } finally {
    await context.close();
  }
  if (blocked.length > 0)
    results.blockedWrites = [...(results.blockedWrites ?? []), { width, page: '/decks', blocked }];
}

// ---------------------------------------------------------------------------------------------
// Local rows on the scratch decks

const modKey = async (page) =>
  (await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform))) ? 'Meta' : 'Control';

async function headingText(page) {
  return page.evaluate(
    (sel) => (document.querySelector(sel)?.textContent ?? '').trim(),
    STAGE_HEADING,
  );
}

async function rowsOnScratch(width, run, scratch) {
  const rows = ['E2', 'E5', 'E6', 'E7', 'E8', 'G7', 'D4', 'G1'];
  if (!rows.some(wantsRow)) return;
  if (!scratch || scratch.error || !scratch.a) {
    for (const row of rows.filter((r) => r !== 'G1'))
      notMeasured(row, width, run, 'writes on a scratch deck', scratch?.error ?? 'no scratch deck');
    return;
  }
  const context = await newContext(width, { storageState: scratch.storage });
  // each step stands alone: a step that throws records its rows as not measured and the next
  // step runs on a fresh page
  const step = async (label, stepRows, fn) => {
    if (!stepRows.some(wantsRow)) return;
    const mark = results.entries.length;
    try {
      await fn();
    } catch (e) {
      console.log(`feel: ${label} at ${width} stopped: ${firstLine(e)}`);
      for (const row of stepRows.filter((r) => r !== 'G1'))
        if (wantsRow(row) && !results.entries.slice(mark).some((x) => x.row === row))
          notMeasured(row, width, run, label, firstLine(e));
    }
  };
  const onDeck = async (fn) => {
    const page = await openPage(context, width, `/edit/${scratch.a}`, 'editor');
    try {
      await fn(page);
    } finally {
      await page.close().catch(() => undefined);
    }
  };
  try {
    // E2 drag, E6 typing, E7 undo and redo, E8 the save word, on deck A
    let mod = 'Meta';
    await step('drag', ['E2'], () =>
      onDeck(async (page) => {
        mod = await modKey(page);
        await e2Drag(page, width, run);
      }),
    );
    // undo and redo walk back the typing on the same page (the undo history is the page's)
    await step('typing, undo and redo', ['E6', 'E7', 'G1'], () =>
      onDeck(async (page) => {
        await e6Type(page, width, run);
        await e7Undo(page, width, run, mod);
      }),
    );
    await step('the save word during a write', ['E8'], () =>
      onDeck((page) => e8Save(page, width, run)),
    );
    await step('reorder', ['E5'], () => onDeck((page) => e5Reorder(page, width, run)));
    await step('delete in the editor with Undo', ['G7', 'E7'], () =>
      onDeck((page) => g7Editor(page, width, run)),
    );
    await step('move a deck to the trash with Undo', ['G7'], () =>
      g7Deck(context, width, run, scratch),
    );
    await step('keys on /decks', ['D4', 'G1'], () => d4Keys(context, width, run, scratch));
  } finally {
    await context.close();
  }
}

/** The filmstrip cards a person can see at this width (the filmstrip is hidden at some widths). */
async function visibleFilmCards(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.ts-filmstrip .ts-card:not(.is-empty)')]
      .filter((c) => {
        const r = c.getBoundingClientRect();
        if (
          r.width < 20 ||
          r.height < 12 ||
          r.right <= 0 ||
          r.bottom <= 0 ||
          r.left >= innerWidth ||
          r.top >= innerHeight
        )
          return false;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return Boolean(hit && (c.contains(hit) || hit.contains(c)));
      })
      .map((c) => c.getAttribute('data-id')),
  );
}

async function e2Drag(page, width, run) {
  await clearSelection(page);
  const el = page.locator(STAGE_HEADING).first();
  const box = await el.boundingBox();
  if (!box)
    return notMeasured(
      'E2',
      width,
      run,
      'drag: input to paint per pointermove',
      'no heading on the stage',
    );
  const x0 = box.x + Math.min(40, box.width / 2);
  const y0 = box.y + box.height / 2;
  await page.mouse.click(x0, y0);
  await sleep(300);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x0 + 4, y0 + 2, { steps: 1 });
  await sleep(120);
  const ring0 = await page.evaluate(() => {
    const r = document.querySelector('.ts-select.is-selected')?.getBoundingClientRect();
    return r ? { x: r.x, y: r.y } : null;
  });
  const samples = [];
  let px = x0 + 4;
  for (let i = 0; i < 20; i += 1) {
    px += 8;
    const s = await oneInput(page, {
      type: 'pointermove',
      installPred: ({ ring, dx }) => {
        window.__feel.pred = () => {
          const r = document.querySelector('.ts-select.is-selected')?.getBoundingClientRect();
          return Boolean(r && ring && Math.abs(r.x - ring.x - dx) <= 8);
        };
      },
      predArg: { ring: ring0, dx: px - (x0 + 4) },
      act: () => page.mouse.move(px, y0 + 2, { steps: 1 }),
    });
    samples.push(s);
  }
  const before = await page.evaluate(() => window.turboslide.studio.describe().state.revision);
  await page.mouse.up();
  await sleep(1_500);
  const after = await settledState(page);
  const sum = summarize(samples);
  record('E2', width, run, {
    case: 'drag: input to paint per pointermove (frame probe p75)',
    value: sum.paintP75,
    unit: 'ms',
    target: inputTarget(width),
    targetText: 'per pointermove p75 <= 16 ms at 1440 (Event Timing has no pointermove entry)',
    note: `${sum.shownInNextFrame} of ${sum.n} moves drawn within 8 px of the pointer in the next frame; second frame p75 ${round1(sum.r2P75)} ms; release wrote ${after.revision - before} revision(s)`,
    details: { ...sum, ring0, writes: after.revision - before },
  });
  await clearSelection(page);
}

async function e6Type(page, width, run) {
  await clearSelection(page);
  const el = page.locator(STAGE_HEADING).first();
  const box = await el.boundingBox();
  if (!box) return notMeasured('E6', width, run, 'typing', 'no heading on the stage');
  const x = box.x + Math.min(30, box.width / 2);
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  // the caret in the second click's frame: armed on the mousedown whose detail is 2
  const caret = await oneInput(page, {
    type: 'mousedown',
    filter: { detail: 2 },
    installPred: () => {
      window.__feel.pred = () => {
        const a = document.activeElement;
        const sel = getSelection();
        return Boolean(
          a && a.isContentEditable && sel && sel.rangeCount > 0 && a.closest('.ts-stagewrap'),
        );
      };
    },
    act: () => page.mouse.dblclick(x, y),
  });
  const editing = await page.evaluate(() =>
    Boolean(document.activeElement && document.activeElement.isContentEditable),
  );
  if (!editing) {
    notMeasured(
      'E6',
      width,
      run,
      'a typed letter in the next frame',
      'the double click opened no text session',
    );
    return;
  }
  const start = await page.evaluate(() => document.activeElement.textContent ?? '');
  const letters = 'feelharness';
  const samples = [];
  let expected = start;
  for (let i = 0; i < REPS; i += 1) {
    const ch = letters[i % letters.length];
    expected += ch;
    const s = await oneInput(page, {
      type: 'keydown',
      installPred: (want) => {
        window.__feel.pred = () => (document.activeElement?.textContent ?? '') === want;
      },
      predArg: expected,
      act: () => page.keyboard.press(ch),
    });
    samples.push(s);
    await sleep(120);
  }
  const sum = summarize(samples);
  addSamples(width, run, 'E6 typing', samples.filter(Boolean));
  if (wantsRow('E6')) {
    record('E6', width, run, {
      case: "the caret in the second click's next frame",
      value: caret ? caret.shown === true : null,
      unit: 'bool',
      target: true,
      op: '==',
      note: caret
        ? `caret drawn ${round1(caret.hitPaint)} ms after the second press (frame ${caret.hitFrame})`
        : 'no sample',
      details: caret,
    });
    record('E6', width, run, {
      case: 'keypress input to paint (Event Timing p75)',
      value: sum.etP75,
      unit: 'ms',
      target: inputTarget(width),
      targetText: INPUT_TARGET_TEXT,
      note: `${sum.shownInNextFrame} of ${sum.n} letters on screen in the next frame; ${sum.etReported} over the reporting floor; frame probe p75 ${round1(sum.paintP75)} ms`,
      details: sum,
    });
  }
  await page.keyboard.press('Escape');
  await sleep(100);
  await page.keyboard.press('Escape');
  await sleep(700);
  await settledState(page);
}

async function e7Undo(page, width, run, mod) {
  await clearSelection(page);
  await sleep(500);
  const samples = [];
  let keyMod = mod;
  for (let i = 0; i < REPS; i += 1) {
    const before = await headingText(page);
    const combo = i % 2 === 0 ? `${keyMod}+z` : `${keyMod}+Shift+z`;
    const s = await oneInput(page, {
      type: 'keydown',
      /* the z's keydown, not the Meta or Shift before it (Shift+z reports the key `Z`) */
      filter: { code: 'KeyZ' },
      installPred: ({ sel, b }) => {
        window.__feel.pred = () => (document.querySelector(sel)?.textContent ?? '').trim() !== b;
      },
      predArg: { sel: STAGE_HEADING, b: before },
      act: () => page.keyboard.press(combo),
    });
    if (i === 0 && s && s.hitFrame === null && keyMod === 'Meta') {
      // the page reads another platform: the same press with Control
      keyMod = 'Control';
      i -= 1;
      continue;
    }
    samples.push(s);
    await sleep(300);
  }
  await settledState(page);
  const sum = summarize(samples);
  addSamples(width, run, 'E7 undo and redo', samples.filter(Boolean));
  if (wantsRow('E7'))
    record('E7', width, run, {
      case: `undo and redo (${keyMod}+Z, ${keyMod}+Shift+Z): input to paint, Event Timing p75`,
      value: sum.etP75,
      unit: 'ms',
      target: inputTarget(width),
      targetText: INPUT_TARGET_TEXT,
      note: `${sum.shownInNextFrame} of ${sum.n} results in the next frame; ${sum.samples.filter((s) => s.hitFrame === null).length} showed no change; frame probe p75 ${round1(sum.paintP75)} ms`,
      details: sum,
    });
}

async function e8Save(page, width, run) {
  await clearSelection(page);
  const el = page.locator(STAGE_HEADING).first();
  const box = await el.boundingBox();
  if (!box)
    return notMeasured('E8', width, run, 'looping motion during a save', 'no heading on the stage');
  await page.evaluate(() => {
    const F = window.__feel;
    F.saveLog = { maxLoops: 0, loops: [], words: [], states: [], frames: 0, on: true };
    const tick = () => {
      if (!F.saveLog.on) return;
      F.saveLog.frames += 1;
      const loops = F.loops();
      if (loops.length > F.saveLog.maxLoops) {
        F.saveLog.maxLoops = loops.length;
        F.saveLog.loops = loops;
      }
      const save = document.querySelector('[data-control="deck.saveState"]');
      const word = save ? (save.textContent || '').trim() : null;
      const state = save ? save.getAttribute('data-state') : null;
      if (F.saveLog.words.at(-1) !== word) F.saveLog.words.push(word);
      if (F.saveLog.states.at(-1) !== state) F.saveLog.states.push(state);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const body = async () => {
    await page.mouse.dblclick(box.x + Math.min(30, box.width / 2), box.y + box.height / 2);
    await sleep(200);
    await page.keyboard.type(' saved', { delay: 60 });
    await page.keyboard.press('Escape');
    await sleep(100);
    await page.keyboard.press('Escape');
    await settledState(page);
    await sleep(2_500);
  };
  if (args.frames) await strip(page, 'E8-write', width, body, 1_000);
  else await body();
  const log = await page.evaluate(() => {
    window.__feel.saveLog.on = false;
    return window.__feel.saveLog;
  });
  record('E8', width, run, {
    case: 'looping animations during a save',
    value: log.maxLoops,
    unit: 'count',
    target: 0,
    targetText: 'a write shows no looping motion',
    note: `save states seen: ${log.states.join(' > ')}; words: ${log.words.map((w) => `"${w}"`).join(' > ')}; ${log.frames} frames sampled; an export was not driven`,
    details: log,
  });
}

async function e5Reorder(page, width, run) {
  const cards = page.locator('.ts-filmstrip .ts-card:not(.is-empty)');
  const n = (await visibleFilmCards(page)).length;
  if (n < 3) {
    notMeasured(
      'E5',
      width,
      run,
      'reorder: the other cards make room while dragging',
      n === 0 ? 'the filmstrip is not shown at this width' : `${n} cards in view`,
    );
    notMeasured(
      'E5',
      width,
      run,
      'reorder: the drop is one write',
      n === 0 ? 'the filmstrip is not shown at this width' : `${n} cards in view`,
    );
    return;
  }
  const a = await cards.nth(0).boundingBox();
  const b = await cards.nth(1).boundingBox();
  const c = await cards.nth(2).boundingBox();
  if (!a || !b || !c)
    return notMeasured('E5', width, run, 'reorder: the others make room', 'no card boxes');
  /* the strip is a column at 1440 and a row at 390 (the filmstrip runs sideways under the stage on
     a phone), so the probe drags and reads along the strip's own axis: a card that makes room
     moves along it, and a reading across it measured nothing on the row */
  const row = b.x > a.x + a.width / 2 && Math.abs(b.y - a.y) < a.height / 2;
  const axis = row ? 'left' : 'top';
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('.ts-filmstrip .ts-card:not(.is-empty)')].map((e) =>
      e.getAttribute('data-id'),
    ),
  );
  const before = await settledState(page);
  await page.evaluate(
    ({ list, axis }) => {
      const F = window.__feel;
      const start = Object.fromEntries(
        list.map((id) => [
          id,
          document
            .querySelector(`.ts-filmstrip .ts-card[data-id="${id}"]`)
            ?.getBoundingClientRect()[axis] ?? null,
        ]),
      );
      F.reorder = { moved: {}, frames: 0, on: true };
      const tick = () => {
        if (!F.reorder.on) return;
        F.reorder.frames += 1;
        for (const id of list.slice(1)) {
          const r = document
            .querySelector(`.ts-filmstrip .ts-card[data-id="${id}"]`)
            ?.getBoundingClientRect();
          if (r && start[id] !== null && Math.abs(r[axis] - start[id]) >= 4)
            F.reorder.moved[id] = Math.round(r[axis] - start[id]);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { list: ids, axis },
  );
  /* past the third card's middle along the strip, so the drop lands after it, and inside the
     viewport: at 390 the row's third card runs to x 452, and a release off the page ends the drag
     with dragend and no drop (lane 4's trace), where a finger cannot release either */
  const view = page.viewportSize() ?? { width: Infinity, height: Infinity };
  const tx = Math.round(Math.min(row ? c.x + c.width * 0.85 : c.x + c.width / 2, view.width - 8));
  const ty = Math.round(
    Math.min(row ? c.y + c.height / 2 : c.y + c.height * 0.85, view.height - 8),
  );
  const body = async () => {
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 15; i += 1) {
      await page.mouse.move(
        a.x + a.width / 2 + ((tx - a.x - a.width / 2) * i) / 15,
        a.y + a.height / 2 + ((ty - a.y - a.height / 2) * i) / 15,
      );
      await sleep(40);
    }
    const during = await page.evaluate(() => ({ ...window.__feel.reorder.moved }));
    await page.mouse.up();
    return during;
  };
  const during = args.frames ? await strip(page, 'E5-reorder', width, body, 1_500) : await body();
  let after = await settledState(page);
  for (let i = 0; i < 25 && after.revision === before.revision; i += 1) {
    await sleep(200);
    after = await settledState(page);
  }
  const idsAfter = await page.evaluate(() =>
    [...document.querySelectorAll('.ts-filmstrip .ts-card:not(.is-empty)')].map((e) =>
      e.getAttribute('data-id'),
    ),
  );
  await page.evaluate(() => (window.__feel.reorder.on = false));
  const madeRoom = Object.keys(during ?? {}).length > 0;
  record('E5', width, run, {
    case: 'reorder: the other cards make room while dragging',
    value: madeRoom,
    unit: 'bool',
    target: true,
    op: '==',
    note: `the strip is a ${row ? 'row' : 'column'}; released at ${tx},${ty}; moved along it during the drag: ${JSON.stringify(during)}; order ${ids.join(',')} became ${idsAfter.join(',')}`,
  });
  record('E5', width, run, {
    case: 'reorder: the drop is one write',
    value: after.revision - before.revision,
    unit: 'writes',
    target: 1,
    op: '==',
    note:
      idsAfter.join(',') === ids.join(',')
        ? 'the order did not change: the drag did not drop'
        : null,
  });
}

async function snackbar(page) {
  return page.evaluate(() => {
    const s = document.querySelector('[data-control="snackbar"]');
    const action = document.querySelector('[data-control="snackbar.action"]');
    return {
      on: Boolean(s && s.classList.contains('is-on')),
      text: s ? (s.textContent || '').trim() : null,
      action: action ? (action.textContent || '').trim() : null,
    };
  });
}

async function g7Editor(page, width, run) {
  const statusRegions = await page.evaluate(
    () => document.querySelectorAll('[role="status"]').length,
  );
  // a slide: the second card selected, Delete
  const cards = page.locator('.ts-filmstrip .ts-card:not(.is-empty)');
  const n = (await visibleFilmCards(page)).length;
  if (n >= 2) {
    const ids = await page.evaluate(() =>
      [...document.querySelectorAll('.ts-filmstrip .ts-card:not(.is-empty)')].map((e) =>
        e.getAttribute('data-id'),
      ),
    );
    await cards.nth(1).click();
    await sleep(300);
    await page.keyboard.press('Delete');
    await sleep(700);
    const snack = await snackbar(page);
    const gone = await page.evaluate(
      (id) => !document.querySelector(`.ts-filmstrip .ts-card[data-id="${id}"]`),
      ids[1],
    );
    let restored = false;
    if (snack.on && /undo/i.test(snack.action ?? '')) {
      await page.locator('[data-control="snackbar.action"]').click();
      await sleep(900);
      const now = await page.evaluate(() =>
        [...document.querySelectorAll('.ts-filmstrip .ts-card:not(.is-empty)')].map((e) =>
          e.getAttribute('data-id'),
        ),
      );
      restored = now[1] === ids[1];
    }
    record('G7', width, run, {
      case: 'delete a slide: Undo offered and restores it in place',
      value: gone && snack.on && /undo/i.test(snack.action ?? '') && restored,
      unit: 'bool',
      target: true,
      op: '==',
      note: `deleted ${gone}; snackbar "${snack.text ?? ''}" with action ${snack.action ?? 'none'}; restored in place ${restored}; ${statusRegions} role=status regions on the editor`,
    });
    if (wantsRow('E7'))
      record('E7', width, run, {
        case: 'deleting a slide offers Undo in the toast',
        value: snack.on && /undo/i.test(snack.action ?? ''),
        unit: 'bool',
        target: true,
        op: '==',
        note: `"${snack.text ?? ''}"`,
      });
    if (!restored) {
      const mod = await modKey(page);
      if (gone) await page.keyboard.press(`${mod}+z`);
      await sleep(600);
    }
    await settledState(page);
  } else {
    const why = n === 0 ? 'the filmstrip is not shown at this width' : `${n} cards in view`;
    notMeasured('G7', width, run, 'delete a slide: Undo offered and restores it in place', why);
    if (wantsRow('E7'))
      notMeasured('E7', width, run, 'deleting a slide offers Undo in the toast', why);
  }
  // an object: the lead block selected on the stage, Delete
  await clearSelection(page);
  const lead = page.locator('.ts-stagewrap.ts-editor .pt-slide [data-block]').first();
  const lb = await lead.boundingBox();
  if (lb) {
    const blockId = await lead.getAttribute('data-block');
    const count0 = await page.evaluate(
      () => document.querySelectorAll('.ts-stagewrap.ts-editor .pt-slide [data-block]').length,
    );
    await page.mouse.click(lb.x + Math.min(30, lb.width / 2), lb.y + lb.height / 2);
    await sleep(300);
    await page.keyboard.press('Delete');
    await sleep(700);
    const snack = await snackbar(page);
    const count1 = await page.evaluate(
      () => document.querySelectorAll('.ts-stagewrap.ts-editor .pt-slide [data-block]').length,
    );
    let restored = false;
    if (snack.on && /undo/i.test(snack.action ?? '')) {
      await page.locator('[data-control="snackbar.action"]').click();
      await sleep(900);
      restored =
        (await page.evaluate(
          () => document.querySelectorAll('.ts-stagewrap.ts-editor .pt-slide [data-block]').length,
        )) === count0;
    } else if (count1 < count0) {
      const mod = await modKey(page);
      await page.keyboard.press(`${mod}+z`);
      await sleep(700);
    }
    record('G7', width, run, {
      case: 'delete an object: Undo offered and restores it in place',
      value: count1 < count0 && snack.on && /undo/i.test(snack.action ?? '') && restored,
      unit: 'bool',
      target: true,
      op: '==',
      note: `${blockId}: blocks ${count0} to ${count1}; snackbar ${snack.on ? `"${snack.text}" with action ${snack.action ?? 'none'}` : 'not shown'}; restored ${restored}`,
    });
    if (wantsRow('E7'))
      record('E7', width, run, {
        case: 'deleting an object offers Undo in the toast',
        value: snack.on && /undo/i.test(snack.action ?? ''),
        unit: 'bool',
        target: true,
        op: '==',
        note: snack.on ? `"${snack.text}"` : 'no snackbar',
      });
    await settledState(page);
  } else notMeasured('G7', width, run, 'delete an object', 'no block on the stage');
}

async function g7Deck(context, width, run, scratch) {
  const page = await openPage(context, width, ROUTES.decks.path, 'decks');
  try {
    const more = page.locator(`[data-control="home.more.${scratch.b}"]`);
    if ((await more.count()) === 0)
      return notMeasured(
        'G7',
        width,
        run,
        'delete a deck',
        'the scratch deck has no card on /decks',
      );
    await more.click();
    await page.locator('[data-menu-item="home.card.trash"]').click();
    await sleep(800);
    const snack = await snackbar(page);
    const hidden = (await page.locator(`[data-control="home.open.${scratch.b}"]`).count()) === 0;
    let restored = false;
    if (snack.on && /undo/i.test(snack.action ?? '')) {
      await page.locator('[data-control="snackbar.action"]').click();
      await page
        .locator(`[data-control="home.open.${scratch.b}"]`)
        .waitFor({ timeout: 15_000 })
        .catch(() => undefined);
      restored = (await page.locator(`[data-control="home.open.${scratch.b}"]`).count()) > 0;
    }
    record('G7', width, run, {
      case: 'move a deck to the trash: Undo offered and restores it',
      value: hidden && snack.on && /undo/i.test(snack.action ?? '') && restored,
      unit: 'bool',
      target: true,
      op: '==',
      note: `card hidden ${hidden}; snackbar "${snack.text ?? ''}" with action ${snack.action ?? 'none'}; restored ${restored}`,
    });
  } finally {
    await page.close();
  }
}

async function d4Keys(context, width, run, scratch) {
  const page = await openPage(context, width, ROUTES.decks.path, 'decks');
  try {
    const cardSel = '[data-control^="home.open."]';
    const count = await page.locator(cardSel).count();
    // the arrows walk the cards
    if (wantsRow('D4')) {
      await page.evaluate((s) => document.querySelector(s)?.focus(), cardSel);
      const first = await page.evaluate(() => document.activeElement?.getAttribute('data-control'));
      await page.keyboard.press('ArrowRight');
      await sleep(200);
      const right = await page.evaluate(() => document.activeElement?.getAttribute('data-control'));
      await page.evaluate((s) => document.querySelector(s)?.focus(), cardSel);
      await page.keyboard.press('ArrowDown');
      await sleep(200);
      const down = await page.evaluate(() => document.activeElement?.getAttribute('data-control'));
      record('D4', width, run, {
        case: 'arrow keys walk the cards',
        value:
          count >= 2 &&
          (((right ?? '').startsWith('home.open.') && right !== first) ||
            ((down ?? '').startsWith('home.open.') && down !== first)),
        unit: 'bool',
        target: true,
        op: '==',
        note: `${count} cards; from ${first}: ArrowRight to ${right}, ArrowDown to ${down}`,
      });
    }
    // search filters in the keystroke's frame
    await page.evaluate(() => document.activeElement?.blur?.());
    const search = page.locator('[data-control="home.search"]');
    await search.focus();
    const text = 'Untitledzz';
    const samples = [];
    let typed = '';
    for (let i = 0; i < text.length; i += 1) {
      typed += text[i];
      const s = await oneInput(page, {
        type: 'keydown',
        installPred: (want) => {
          window.__feel.pred = () => {
            const field = document.querySelector('[data-control="home.search"]');
            const input = field && 'value' in field ? field : field?.querySelector('input');
            if (!input || input.value !== want) return false;
            const titles = [...document.querySelectorAll('[data-control^="home.title."]')]
              .filter((t) => t.getClientRects().length > 0)
              .map((t) => (t.textContent || '').toLowerCase());
            return titles.every((t) => t.includes(want.toLowerCase()));
          };
        },
        predArg: typed,
        act: () => page.keyboard.press(text[i]),
      });
      samples.push(s);
      await sleep(150);
    }
    const sum = summarize(samples);
    addSamples(width, run, 'D4 search', samples.filter(Boolean));
    if (wantsRow('D4'))
      record('D4', width, run, {
        case: 'search filters the list: input to paint, Event Timing p75',
        value: sum.etP75,
        unit: 'ms',
        target: inputTarget(width),
        targetText: 'search input to paint <= 16 ms',
        note: `${sum.shownInNextFrame} of ${sum.n} keystrokes filtered the list in the next frame (frames until filtered p75 painted ${round1(sum.hitPaintP75)} ms); ${sum.etReported} over the reporting floor`,
        details: sum,
      });
    await page.keyboard.press(`${await modKey(page)}+a`);
    await page.keyboard.press('Backspace');
    await sleep(400);
    if (!wantsRow('D4')) return;
    // Delete on a focused card moves it to the trash with Undo (deck B)
    const b = page.locator(`[data-control="home.open.${scratch.b}"]`);
    if ((await b.count()) > 0) {
      await b.focus();
      await page.keyboard.press('Delete');
      await sleep(800);
      const snack = await snackbar(page);
      const hidden = (await b.count()) === 0;
      let restored = false;
      if (snack.on && /undo/i.test(snack.action ?? '')) {
        await page.locator('[data-control="snackbar.action"]').click();
        await b.waitFor({ timeout: 15_000 }).catch(() => undefined);
        restored = (await b.count()) > 0;
      }
      record('D4', width, run, {
        case: 'Delete on a focused card moves it to the trash with Undo',
        value: hidden && snack.on && restored,
        unit: 'bool',
        target: true,
        op: '==',
        note: `card hidden ${hidden}; snackbar ${snack.on ? `"${snack.text}"` : 'not shown'}; restored ${restored}`,
      });
    }
    // Enter on a focused card opens it
    const a = page.locator(`[data-control="home.open.${scratch.a}"]`);
    if ((await a.count()) > 0) {
      await a.focus();
      await page.keyboard.press('Enter');
      const opened = await page.waitForURL(/\/edit\//, { timeout: 30_000 }).then(
        () => true,
        () => false,
      );
      record('D4', width, run, {
        case: 'Enter on a focused card opens it',
        value: opened,
        unit: 'bool',
        target: true,
        op: '==',
      });
    }
  } finally {
    await page.close();
  }
}

function rowG1(width, run) {
  const samples = inputSamples.get(`${width}:${run}`) ?? [];
  if (samples.length === 0)
    return notMeasured('G1', width, run, 'every input', 'no input ran at this width');
  const et = pct(
    samples.map((s) => s.et),
    75,
  );
  const shown = samples.filter((s) => s.shown === true).length;
  const bySource = {};
  for (const s of samples) {
    bySource[s.source] ??= [];
    bySource[s.source].push(s);
  }
  record('G1', width, run, {
    case: 'every input: Event Timing p75',
    value: et,
    unit: 'ms',
    target: inputTarget(width),
    targetText: INPUT_TARGET_TEXT,
    note: `${samples.length} inputs from ${Object.keys(bySource).length} rows; ${samples.filter((s) => s.etReported).length} over the 16 ms reporting floor`,
    details: Object.fromEntries(
      Object.entries(bySource).map(([k, v]) => [
        k,
        {
          n: v.length,
          etP75: pct(
            v.map((s) => s.et),
            75,
          ),
          shown: v.filter((s) => s.shown).length,
        },
      ]),
    ),
  });
  record('G1', width, run, {
    case: 'every input: the next frame shows the new state',
    value: shown / samples.length,
    unit: 'fraction',
    target: 1,
    op: '==',
    note: `${shown} of ${samples.length}`,
  });
}

/** P1 and H3 strips: a cold load at 0.2x. */
async function loadStrips(width) {
  if (!args.frames) return;
  for (const [key, name] of [
    ['deck', 'P1-deck-cold'],
    ['home', 'H3-home-cold'],
  ]) {
    const context = await newContext(width);
    try {
      const page = await newPage(context, width);
      await strip(
        page,
        name,
        width,
        async () => {
          await page.goto(BASE + ROUTES[key].path, { waitUntil: 'commit', timeout: 120_000 });
          await page
            .waitForFunction(READY[ROUTES[key].ready], null, { timeout: readyTimeout(width) })
            .catch(() => undefined);
        },
        3_000,
      );
    } catch (e) {
      console.log(`feel: strip ${name} at ${width}: ${firstLine(e)}`);
    } finally {
      await context.close();
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The section 3 shots (--shots <dir>)

async function takeShots(dir) {
  const target = resolve(ROOT, dir);
  mkdirSync(target, { recursive: true });
  const routes = [
    ['home', '/home'],
    ['decks', '/decks'],
    ['deck-gt-brand', `/deck/${DECK}`],
    ['new', '/new'],
  ];
  const made = [];
  const skipped = [];
  for (const width of args.widths) {
    for (const [slug, path] of routes) {
      const w = WIDTHS[width];
      const context = await browser.newContext({
        viewport: { width: w.width, height: w.height },
        deviceScaleFactor: 1,
        isMobile: w.mobile,
        hasTouch: w.mobile,
        userAgent: w.mobile ? MOBILE_UA : DESKTOP_UA,
        ...(Object.keys(TRUSTED_HEADERS).length > 0 ? { extraHTTPHeaders: TRUSTED_HEADERS } : {}),
      });
      const page = await context.newPage();
      const t0 = Date.now();
      await page.goto(BASE + path, { waitUntil: 'load', timeout: 120_000 }).catch(() => undefined);
      const loadMs = Date.now() - t0;
      await sleep(2_500);
      const file = join(target, `${slug}-${width}.png`);
      if (await checkpointShown(page)) {
        await context.close();
        skipped.push({ route: path, width, reason: CHECKPOINT_ERROR, uptime: uptimeNow().line });
        console.log(`feel: no shot of ${path} at ${width}: ${CHECKPOINT_ERROR}`);
        continue;
      }
      await page.screenshot({ path: file });
      await context.close();
      made.push({ file: relative(ROOT, file), loadMs, uptime: uptimeNow().line });
      console.log(`feel: shot ${relative(ROOT, file)} (load ${loadMs} ms)`);
    }
  }
  // lossless recompression; a palette is used only past the 6 MB budget of the brief
  let sharp = null;
  try {
    sharp = createRequire(resolve(ROOT, 'packages/effects/package.json'))('sharp');
  } catch {
    sharp = null;
  }
  let total = 0;
  for (const m of made) {
    const abs = resolve(ROOT, m.file);
    if (sharp) {
      // effort or quality would switch sharp to a palette, so the first pass names neither
      const buf = await sharp(abs).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      if (buf.length < readFileSync(abs).length) writeFileSync(abs, buf);
    }
    m.bytes = readFileSync(abs).length;
    total += m.bytes;
  }
  if (sharp && total > 6_000_000) {
    total = 0;
    for (const m of made) {
      const abs = resolve(ROOT, m.file);
      const buf = await sharp(abs)
        .png({ palette: true, quality: 95, compressionLevel: 9, effort: 10 })
        .toBuffer();
      writeFileSync(abs, buf);
      m.bytes = buf.length;
      m.palette = true;
      total += m.bytes;
    }
  }
  writeFileSync(
    join(target, 'shots.json'),
    `${JSON.stringify({ base: BASE, takenAt: new Date().toISOString(), method: 'waitUntil load, then 2.5 s, viewport screenshot at device scale 1; 390 with mobile emulation and touch, no CPU throttle', chrome: browser.version(), totalBytes: total, shots: made, skipped }, null, 2)}\n`,
  );
  console.log(
    `feel: ${made.length} shots, ${(total / 1e6).toFixed(2)} MB in ${relative(ROOT, target)}`,
  );
}

// ---------------------------------------------------------------------------------------------
// The table

function cell(v, unit) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string') return v;
  if (unit === 'bytes')
    return `${(v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} KB`;
  if (unit === 'ms') return `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })} ms`;
  if (unit === 'fraction') return `${Math.round(v * 1000) / 10} %`;
  if (unit === 'cls') return clsText(v);
  return `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}${unit && unit !== 'count' && unit !== 'header' ? ` ${unit}` : ''}`;
}

function targetCell(e) {
  if (e.target === null) return '';
  const t =
    typeof e.target === 'number' && e.unit === 'bytes'
      ? `${(e.target / 1000).toLocaleString('en-US')} KB`
      : typeof e.target === 'number' && e.unit === 'ms'
        ? `${e.target} ms`
        : typeof e.target === 'number' && e.unit === 'fraction'
          ? `${e.target * 100} %`
          : typeof e.target === 'boolean'
            ? e.target
              ? 'yes'
              : 'no'
            : String(e.target);
  return e.op === '==' ? t : `${e.op === '<=' ? '≤' : '≥'} ${t}`;
}

function writeTable() {
  const order = (row) => ROW_IDS.indexOf(row);
  const entries = [...results.entries].sort(
    (a, b) =>
      order(a.row) - order(b.row) ||
      a.run - b.run ||
      String(a.case).localeCompare(String(b.case)) ||
      String(b.width).localeCompare(String(a.width), 'en', { numeric: true }),
  );
  const esc = (s) =>
    String(s ?? '')
      .replace(/\|/g, '\\|')
      .replace(/\n/g, ' ');
  const lines = [
    `# Feel: ${args.label}`,
    '',
    `Base ${BASE}${args.readOnly ? ' (read only)' : ''}, commit \`${results.commit?.slice(0, 9) ?? '?'}\`, ${results.startedAt} to ${results.finishedAt}, ${results.chrome}. Written by \`scripts/probes/feel.mjs\`; the rows and checks are docs/REBUILD.md 2.4. Load is the 1 minute load average from \`uptime\` when the entry was recorded (the Mac is shared). Input to paint is Event Timing p75 with an unreported input counted as 8 ms; KB is 1,000 bytes. A status other than measured has no pass.`,
    ...(results.reruns && results.reruns.length > 0
      ? [
          '',
          `Rerun entries (marked "rerun" in the note) replace the first run's entries for: ${results.reruns.map((r) => `${r.rows.join(', ')} at ${r.widths.join(', ')} (${r.at}, ${r.reason})`).join('; ')}.`,
        ]
      : []),
    ...(Array.isArray(results.notes) ? results.notes.flatMap((n) => ['', n]) : []),
    ...(results.checkpoint && results.checkpoint.length > 0
      ? [
          '',
          `The deployment answered the probe's browser with the Vercel Security Checkpoint ${results.checkpoint.length} time${results.checkpoint.length === 1 ? '' : 's'} (first ${results.checkpoint[0].at} on ${results.checkpoint[0].path} at ${results.checkpoint[0].width}); the rows on those pages are not measured.`,
        ]
      : []),
    '',
    '| Row | Case | Width | Value | Target | Pass | Load | Status and note |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const e of entries) {
    const pass = e.pass === true ? 'pass' : e.pass === false ? '**fail**' : '';
    const status = e.status === 'measured' ? '' : e.status;
    const note = [status, e.note].filter(Boolean).join(': ');
    lines.push(
      `| ${e.row} | ${esc(e.case)}${args.runs > 1 ? ` (run ${e.run})` : ''} | ${e.width} | ${esc(cell(e.value, e.unit))} | ${esc(targetCell(e))} | ${pass} | ${e.load1 ?? ''} | ${esc(note)} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function writeOutputs() {
  results.finishedAt = new Date().toISOString();
  mkdirSync(OUT_DIR, { recursive: true });
  const json = join(OUT_DIR, `feel-${args.label}.json`);
  const md = join(OUT_DIR, `feel-${args.label}.md`);
  writeFileSync(json, `${JSON.stringify(results, null, 2)}\n`);
  writeFileSync(md, writeTable());
  console.log(`feel: wrote ${relative(ROOT, json)} and ${relative(ROOT, md)}`);
}

// ---------------------------------------------------------------------------------------------
// Main

async function main() {
  await takeLock();
  await launch();
  results.chrome = `Chrome ${browser.version()} (${chromePath() === CHROME_1217 ? 'chromium-1217' : chromePath()})`;
  results.userAgent = { desktop: DESKTOP_UA, mobile: MOBILE_UA };
  if (args.forcedReadOnly) console.log('feel: the base is not local, so the run is read only');
  if (args.shots) {
    await takeShots(args.shots);
    return;
  }
  const writes = !args.readOnly;
  const needsScratch =
    writes &&
    ['E1', 'E2', 'E5', 'E6', 'E7', 'E8', 'G7', 'D4', 'D3', 'D5', 'G3', 'G4', 'G1'].some(wantsRow);
  for (let run = 1; run <= args.runs; run += 1) {
    if (wantsRow('G2')) rowG2(run);
    if (wantsRow('G9')) rowG9(run);
    for (const width of args.widths) {
      console.log(`feel: width ${width}, run ${run}`);
      let scratch = null;
      try {
        if (needsScratch) scratch = await makeScratch(width);
        const usable = scratch && !scratch.error && scratch.a ? scratch : null;
        let loads = {};
        if (['G5', 'G10', 'E1', 'E5', 'P1', 'H1', 'H3', 'D1', 'G9'].some(wantsRow))
          loads = await rowLoads(width, run);
        if (wantsRow('E1')) await rowE1(width, run, loads, scratch);
        if (wantsRow('P1')) await rowP1(width, run, loads);
        if (wantsRow('E5')) await rowE5Blank(width, run, loads);
        if (wantsRow('G9') && loads.deck)
          record('G9', width, run, {
            case: 'the viewer hint line ("Arrow keys move. Press ? for every shortcut.")',
            value: !loads.deck.hasArrowHint,
            unit: 'bool',
            target: true,
            op: '==',
            note: loads.deck.hasArrowHint ? 'present' : 'gone',
          });
        if (wantsRow('G9') && loads.decks)
          record('G9', width, run, {
            case: 'the empty /decks line ("No presentations yet")',
            value: !loads.decks.hasNoPresentations,
            unit: 'bool',
            target: true,
            op: '==',
            note: loads.decks.hasNoPresentations ? 'present' : 'gone',
          });
        let links = {};
        if (['G3', 'D3', 'D5', 'H2'].some(wantsRow)) links = await rowLinks(width, run, usable);
        if (['H1', 'H2', 'H3'].some(wantsRow)) await rowH(width, run, loads, links);
        if (wantsRow('G4')) await rowG4(width, run, usable);
        await rowsOnNew(width, run);
        await rowsOnViewer(width, run);
        await rowsOnDecks(width, run, loads);
        if (writes) await rowsOnScratch(width, run, usable);
        else
          for (const [row, what] of [
            ['E2', 'drag'],
            ['E5', 'reorder'],
            ['E6', 'typing'],
            ['E7', 'undo and redo'],
            ['E8', 'the save word during a write'],
            ['G7', 'delete with Undo'],
            ['D4', 'search, arrows, Enter and Delete on cards'],
          ])
            if (wantsRow(row))
              notMeasured(row, width, run, what, 'read only base: needs a write or typing');
        if (wantsRow('G1')) rowG1(width, run);
        if (run === 1) await loadStrips(width);
      } catch (e) {
        console.log(`feel: width ${width} stopped: ${firstLine(e)}`);
        results.errors = [...(results.errors ?? []), { width, run, error: firstLine(e) }];
      } finally {
        if (scratch && (scratch.a || scratch.b))
          await removeScratch(scratch).catch((e) =>
            console.log(`feel: cleanup failed: ${firstLine(e)}`),
          );
        memo.delete(`scratch:${width}`);
      }
    }
  }
}

if (args.render) {
  Object.assign(results, JSON.parse(readFileSync(resolve(ROOT, args.render), 'utf8')));
  mkdirSync(OUT_DIR, { recursive: true });
  const md = join(OUT_DIR, `feel-${args.label}.md`);
  writeFileSync(md, writeTable());
  console.log(`feel: rendered ${relative(ROOT, md)}`);
  process.exit(0);
}

try {
  await main();
} finally {
  if (!args.shots) writeOutputs();
  if (browser) await browser.close().catch(() => undefined);
  dropLock();
}
