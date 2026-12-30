// The importer's units (text markup, the css ledger, ids, sections) and its mapping of slide
// fragments; a smoke test over the real Prototemplate deck runs when the checkout is present.
// The deck is read at pinned commits of the checkout's repository, never at its working tree: the
// deck moves on (d0f6c7e9 of 2026-10-05 removed two mood slides) while decks/gt-brand, the seed
// deck production serves, stays the import of 2026-09-13.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { Assets } from '../assets.ts';
import { keyMatches, rulesMatching, valueFor } from '../composite.ts';
import { leftover, readStyleSheet, take } from '../css.ts';
import { parseHtmlFragment, find, findAll, hasClass } from '../dom.ts';
import { BlockIdAllocator, slideIdFromFile, slugify } from '../ids.ts';
import type { Asset } from '@turboslide/schema/assets';
import { carryDeckAssets, importDeck } from '../import-deck.ts';
import { mapSlide } from '../map.ts';
import { parseSections } from '../sections.ts';
import { textOfElement } from '../text.ts';
import type { ContentSlide, OpenerSlide, Slide } from '@turboslide/schema/deck';
import { slideTitle } from '@turboslide/schema/deck';
import { importResidual } from '@turboslide/schema/ext';

const CHECKOUT =
  process.env.TURBOSLIDE_PROTOTEMPLATE_DECK ?? '/Users/kevinliu/repos/Prototemplate/deck';

/**
 * The Prototemplate commit decks/fixture/brand-2026-09 was imported from: the last commit to touch the deck
 * before the import of 2026-09-13 (docs/gslides-parity/round1/build/b4.md). Its import gives
 * gt-brand's slide ids, sections and import-ids.json exactly; the parent of d0f6c7e9 does not
 * (95 slides against gt-brand's 85).
 */
const GT_BRAND_SOURCE = '9cbc9c88';

/** The deck of 2026-10-01 with the seven speed mark slides: the parent of d0f6c7e9. */
const SPEED_MARKS_SOURCE = '96903117';

function git(args: string[], cwd = CHECKOUT): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

/** True when the checkout is a git repository that holds the commit. */
function holds(commit: string): boolean {
  try {
    git(['cat-file', '-e', `${commit}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

const hasDeck = existsSync(join(CHECKOUT, 'parts/head.html')) && holds(GT_BRAND_SOURCE);
const hasSpeedMarks = hasDeck && holds(SPEED_MARKS_SOURCE);

/** The folders `deckAt` wrote, by commit: the temporary folder and the deck inside it. */
const extracted = new Map<string, { dir: string; deck: string }>();

/** The deck folder at a commit, written once per run into a temporary folder by `git archive`. */
function deckAt(commit: string): string {
  const known = extracted.get(commit);
  if (known !== undefined) return known.deck;
  const top = git(['rev-parse', '--show-toplevel']);
  const prefix = git(['rev-parse', '--show-prefix']);
  const dir = mkdtempSync(join(tmpdir(), `turboslide-prototemplate-${commit}-`));
  const tar = join(dir, 'deck.tar');
  // from the repository's root, where the deck's path names it
  git(['archive', '--format=tar', `--output=${tar}`, commit, '--', prefix], top);
  execFileSync('tar', ['-xf', tar, '-C', dir]);
  rmSync(tar);
  const deck = join(dir, prefix);
  extracted.set(commit, { dir, deck });
  return deck;
}

afterAll(() => {
  for (const { dir } of extracted.values()) rmSync(dir, { recursive: true, force: true });
  extracted.clear();
});

function element(html: string, test: (el: { tagName: string }) => boolean = () => true) {
  const fragment = parseHtmlFragment(html);
  const el = find(fragment, (e) => test(e));
  if (!el) throw new Error('no element');
  return el;
}

describe('text markup from inline html', () => {
  it('writes the four rules and escapes literals', () => {
    const p = element(
      '<p>Engineers use <span class="gt-word"><svg></svg><span class="sr">GT</span></span> and <b>gt-next</b>. See <a href="https://x.com">x</a>. A literal GT and a * star.</p>',
    );
    expect(textOfElement(p)).toBe(
      'Engineers use GT and *gt-next*. See [x](https://x.com). A literal \\GT and a \\* star.',
    );
  });

  it('keeps no-break spans with word joiners and drops inline icons', () => {
    const b = element(
      '<b><svg class="ic"><use href="#i-cube"/></svg><span style="white-space:nowrap">gt-next</span>, <span class="nb">Per-character</span></b>',
    );
    expect(textOfElement(b)).toBe('gt-⁠next, Per-⁠character');
  });

  it('keeps breaks only when asked', () => {
    const span = element('<span>#2f5ce0 on light<br>#86a8ff on dark</span>');
    expect(textOfElement(span, { breaks: true })).toBe('#2f5ce0 on light\n#86a8ff on dark');
    expect(textOfElement(span)).toBe('#2f5ce0 on light #86a8ff on dark');
  });
});

describe('the scoped rule matcher (M5)', () => {
  it('matches descendant and child selectors with classes, tags and last-child', () => {
    const fragment = parseHtmlFragment(
      '<div class="fixed"><div class="row"><svg class="ic info"></svg><div><div class="name">A</div><p>B</p></div></div><div class="row">C</div></div>',
    );
    const rows = findAll(fragment, (e) => hasClass(e, 'row'));
    const [first, last] = rows;
    if (!first || !last) throw new Error('no rows');
    expect(keyMatches('SCOPE .fixed > div', first)).toBe(true);
    expect(keyMatches('SCOPE .fixed > div:last-child', first)).toBe(false);
    expect(keyMatches('SCOPE .fixed > div:last-child', last)).toBe(true);
    const name = find(fragment, (e) => hasClass(e, 'name'));
    if (!name) throw new Error('no name');
    expect(keyMatches('SCOPE .fixed .name', name)).toBe(true);
    expect(keyMatches('SCOPE .fixed > .name', name)).toBe(false);
    expect(keyMatches('SCOPE .fixed p', name)).toBe(false);
    expect(keyMatches('SCOPE .plain > span:has(> .ic)', name)).toBe(false);
    const icon = find(fragment, (e) => hasClass(e, 'ic'));
    if (!icon) throw new Error('no icon');
    expect(keyMatches('SCOPE .fixed .ic', icon)).toBe(true);
    expect(keyMatches('SCOPE svg', icon)).toBe(true);
    expect(keyMatches('.s83 .fixed .ic', icon)).toBe(false);
  });

  it('reads the last matching declaration and lists the matching rules in sheet order', () => {
    const sheet = readStyleSheet(
      '.s83 .fixed p { font-size: 20px; } .s83 .fixed .name { font-size: 44px; } .s83 p { color: red; }',
      's83',
    );
    const fragment = parseHtmlFragment('<div class="fixed"><p class="name">A</p></div>');
    const p = find(fragment, (e) => e.tagName === 'p');
    if (!p) throw new Error('no p');
    expect(rulesMatching(sheet, p).map((r) => r.selector)).toEqual([
      '.s83 .fixed p',
      '.s83 .fixed .name',
      '.s83 p',
    ]);
    expect(valueFor(sheet, p, 'font-size')).toBe('44px');
    expect(valueFor(sheet, p, 'color')).toBe('red');
    expect(valueFor(sheet, p, 'margin')).toBeUndefined();
  });
});

describe('css ledger', () => {
  it('takes declarations and reports the rest under the rewritten scope', () => {
    const sheet = readStyleSheet(
      '.s09 .rules > div { padding: 13px 0; font-size: 19px; } .s09 .ex { --key: 190px; } /* note */',
      's09',
    );
    expect(take(sheet, 'SCOPE .ex', '--key')).toBe('190px');
    expect(take(sheet, 'SCOPE .rules > div', 'padding')).toBe('13px 0');
    const rest = leftover(sheet, '.ts-x-voice');
    expect(rest.css).toBe('.ts-x-voice .rules > div { font-size: 19px; }');
    expect(rest.rules).toEqual(['.s09 .rules > div { font-size }']);
  });
});

describe('ids and sections', () => {
  it('slugs slide ids from file names and section ids from names', () => {
    expect(slideIdFromFile('05-why.html')).toBe('why');
    expect(slideIdFromFile('60-opener-prototemplate.html')).toBe('opener-prototemplate');
    expect(slugify('Prototemplate and Glyphfield')).toBe('prototemplate-and-glyphfield');
  });

  it('allocates block ids in document order and honors the sidecar', () => {
    const next: Record<string, string> = {};
    const ids = new BlockIdAllocator(
      '05-why.html',
      { '05-why.html#/slots/right/0': 'table' },
      next,
    );
    expect(ids.allocate('heading', '/slots/left/0')).toBe('h');
    expect(ids.allocate('paragraph', '/slots/left/1')).toBe('p1');
    expect(ids.allocate('paragraph', '/slots/left/2')).toBe('p2');
    expect(ids.allocate('rows', '/slots/right/0')).toBe('table');
    expect(next['05-why.html#/slots/left/0']).toBe('h');
  });

  it('continues a stem after a remembered id, so a re-import equals a fresh import (M5)', () => {
    const remembered = {
      '83-fixed-points.html#/slots/head/0': 'h',
      '83-fixed-points.html#/slots/head/1': 'p1',
    };
    const again = new BlockIdAllocator('83-fixed-points.html', remembered, {});
    expect(again.allocate('heading', '/slots/head/0')).toBe('h');
    expect(again.allocate('paragraph', '/slots/head/1')).toBe('p1');
    expect(again.allocate('heading', '/slots/body/0')).toBe('h2');
    expect(again.allocate('paragraph', '/slots/body/1')).toBe('p2');
    const fresh = new BlockIdAllocator('83-fixed-points.html', {}, {});
    expect(
      ['heading', 'paragraph', 'heading', 'paragraph'].map((type, i) =>
        fresh.allocate(type as 'heading', `/slots/x/${i}`),
      ),
    ).toEqual(['h', 'p1', 'h2', 'p2']);
  });

  it('reads SECTIONS from tail.html', () => {
    const sections = parseSections(
      "var x; var SECTIONS = [[1, 'Brand'], [16, 'Design system'], [79, 'Status and plan']]; more",
    );
    expect(sections).toEqual([
      { start: 1, name: 'Brand', id: 'brand' },
      { start: 16, name: 'Design system', id: 'design-system' },
      { start: 79, name: 'Status and plan', id: 'status-and-plan' },
    ]);
  });
});

describe('mapSlide', () => {
  const section = { start: 1, name: 'Brand', id: 'brand' };
  const assets = () => new Assets(hasDeck ? deckAt(GT_BRAND_SOURCE) : tmpdir());

  it('maps a two-column slide with a ruled table', () => {
    const html = `<!-- why -->
    <section class="slide"><div class="in">
      <div class="cols wide-right">
        <div class="stack">
          <h2>Why the redesign</h2>
          <p>Three reasons drove the redesign.</p>
        </div>
        <div class="rows">
          <div><b><svg class="ic" aria-hidden="true"><use href="#i-rocket-launch"/></svg>Launch readiness</b><span>The site is the first contact point.</span></div>
        </div>
      </div>
    </div></section>`;
    const { slide, row } = mapSlide({
      file: '05-why.html',
      n: 5,
      html,
      section,
      assets: assets(),
      previousIds: {},
      nextIds: {},
    });
    expect(slide.kind).toBe('content');
    const content = slide as ContentSlide;
    expect(content.layout).toEqual({ type: 'cols', ratio: '4/8' });
    expect(content.slots.left?.map((b) => b.type)).toEqual(['heading', 'paragraph']);
    expect(content.slots.right?.[0]).toMatchObject({
      id: 'rows',
      type: 'rows',
      key: 240,
      items: [
        {
          key: 'Launch readiness',
          icon: { name: 'rocket-launch' },
          value: 'The site is the first contact point.',
        },
      ],
    });
    expect(row.html).toBeNull();
    expect(row.rulesLeftOver).toEqual([]);
  });

  // the opener is the Prototemplate deck's file, so without that checkout (CI) the case skips
  it.skipIf(!hasDeck)('maps an opener and drops its known style block', () => {
    const html = readFileSync(join(deckAt(GT_BRAND_SOURCE), 'slides/01-opener-brand.html'), 'utf8');
    const { slide, row } = mapSlide({
      file: '01-opener-brand.html',
      n: 1,
      html,
      section,
      assets: assets(),
      previousIds: {},
      nextIds: {},
    });
    const opener = slide as OpenerSlide;
    expect(opener.kind).toBe('opener');
    expect(opener.sectionId).toBe('brand');
    expect(opener.picture).toEqual({ asset: 'opener-brand', fit: 'cover' });
    expect(opener.plate.side).toBe('lower-left');
    expect(opener.plate.blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'credit']);
    expect(row.rulesLeftOver).toEqual([]);
    expect(row.rulesConsumed).toBeGreaterThan(20);
  });

  it('falls back to an html escape with a reason and scoped css', () => {
    const html = `<section class="slide s99"><style>.s99 .two { display: grid; }</style><div class="in">
      <div class="lay"><div class="head"><h2>Fixed points</h2></div><div class="two"><table><tr><td>Fixed</td></tr></table></div></div>
    </div></section>`;
    const { slide, row } = mapSlide({
      file: '83-fixed-points.html',
      n: 83,
      html,
      section,
      assets: assets(),
      previousIds: {},
      nextIds: {},
    });
    expect(row.html?.reason).toContain('no block for <table>');
    const content = slide as ContentSlide;
    const block = content.slots.main?.[0];
    expect(block?.type).toBe('html');
    if (block?.type === 'html') {
      expect(block.css).toContain('.ts-x-fixed-points-html .two { display: grid; }');
      expect(block.html).toContain('<td>Fixed</td>');
    }
  });

  it('maps a scoped grid, a figure without an image, an h3, a text div and a standalone icon (M5)', () => {
    const html = `<section class="slide s83"><style>
      .s83 .lay { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 36px; }
      .s83 .two { display: grid; grid-template-columns: 1fr 1fr; gap: 72px; align-items: start; }
      .s83 h3 { font-size: 26px; margin: 0 0 12px; }
      .s83 .fixed { border: 1px solid var(--hair); background: var(--plate); }
      .s83 .fixed > div { display: grid; grid-template-columns: 28px 1fr; gap: 18px; align-items: start; padding: 16px 24px; }
      .s83 .fixed .ic { width: 28px; height: 28px; margin-top: 10px; }
      .s83 .fixed .name { font-size: 44px; line-height: 1.1; }
      .s83 .fixed .names span { white-space: nowrap; }
      .s83 figure { margin: 0; display: grid; gap: 8px; }
      .s83 figcaption { font-size: 16px; line-height: 1.45; color: var(--ink-2); }
      .s83 .proof img { display: block; width: 100%; height: auto; border: 1px solid var(--hair); background: var(--plate); }
    </style><div class="in"><div class="lay">
      <div class="head"><h2>Fixed points</h2><p>Two fixed points.</p></div>
      <div class="two">
        <div>
          <h3>Fixed</h3>
          <div class="fixed">
            <div><svg class="ic info" aria-hidden="true"><use href="#i-lock-closed"/></svg><div><div class="name">General Translation</div><p>The legal name does not change.</p></div></div>
            <div><svg class="ic info" aria-hidden="true"><use href="#i-lock-closed"/></svg><div><div class="names"><span>gt</span>, <span>gt-next</span></div><p>The names do not change.</p></div></div>
          </div>
        </div>
        <figure class="proof">
          <svg class="dia bench" viewBox="0 0 627 160" aria-label="The mark on one baseline"><line class="hair" x1="0" y1="128.5" x2="627" y2="128.5"/></svg>
          <div class="panel term"><svg width="25" height="16" aria-hidden="true"><use href="#gt-mark"/></svg><span>npx gt translate</span></div>
          <figcaption>The first test as it is run.</figcaption>
        </figure>
      </div>
    </div></div></section>`;
    const { slide, row } = mapSlide({
      file: '83-fixed-points.html',
      n: 83,
      html,
      section,
      assets: assets(),
      previousIds: {},
      nextIds: {},
    });
    expect(row.html).toBeNull();
    const content = slide as ContentSlide;
    expect(content.layout).toEqual({ type: 'split', gap: 36, body: { align: 'start' } });
    // the lay's children after the head stay one body block whose gap is the lay gap
    const body = content.slots.body ?? [];
    expect(body.map((b) => b.type)).toEqual(['composite']);
    const two = body[0];
    if (two?.type !== 'composite') throw new Error('no composite');
    expect(two).toMatchObject({ tracks: '1fr 1fr', gap: 72, align: 'start' });
    expect(two.cells).toHaveLength(2);
    const left = two.cells[0]?.blocks[0];
    if (left?.type !== 'composite') throw new Error('no left stack');
    expect(left).toMatchObject({ tracks: '1fr', gap: 0 });
    const [h3, fixed] = left.cells.map((c) => c.blocks[0]);
    expect(h3).toMatchObject({ type: 'heading', level: 'h2', text: 'Fixed' });
    expect(importResidual(h3?.ext)?.style).toBe('font-size:26px;margin:0 0 12px');
    if (fixed?.type !== 'composite') throw new Error('no fixed plate');
    expect(importResidual(fixed.ext)?.classes).toEqual(['fixed']);
    const firstRow = fixed.cells[0]?.blocks[0];
    if (firstRow?.type !== 'composite') throw new Error('no plate row');
    expect(firstRow).toMatchObject({ tracks: '28px 1fr', gap: 18, align: 'start' });
    const lock = firstRow.cells[0]?.blocks[0];
    expect(lock).toMatchObject({
      type: 'dia',
      fit: { viewBox: [0, 0, 24, 24] },
      data: { icons: [{ name: 'lock-closed', size: 24, color: 'info' }] },
    });
    // only the classes a residual rule names survive: `.fixed .ic`, not the tone
    expect(importResidual(lock?.ext)?.classes).toEqual(['ic']);
    const name = firstRow.cells[1]?.blocks[0];
    if (name?.type !== 'composite') throw new Error('no name stack');
    expect(name.cells[0]?.blocks[0]).toMatchObject({
      type: 'heading',
      level: 'h2',
      text: 'General Translation',
      marginBottom: 0,
    });
    expect(importResidual(name.cells[0]?.blocks[0]?.ext)?.style).toBe('text-wrap:wrap');
    const secondRow = fixed.cells[1]?.blocks[0];
    if (secondRow?.type !== 'composite') throw new Error('no second row');
    const names = secondRow.cells[1]?.blocks[0];
    if (names?.type !== 'composite') throw new Error('no names stack');
    // the nowrap rule reaches the text as word joiners and is consumed
    expect(names.cells[0]?.blocks[0]).toMatchObject({
      type: 'paragraph',
      text: 'gt, gt-\u2060next',
    });
    const figure = two.cells[1]?.blocks[0];
    if (figure?.type !== 'composite') throw new Error('no figure');
    expect(figure).toMatchObject({
      tracks: '1fr',
      gap: 8,
      caption: 'The first test as it is run.',
      captionSize: 16,
    });
    expect(figure.cells.map((c) => c.blocks[0]?.type)).toEqual(['dia', 'panel']);
    expect(figure.cells[0]?.blocks[0]).toMatchObject({ fit: 'slot' });
    // the grid, figure, figcaption and h3 rules were consumed; the plate's own rules stay residual
    expect(row.rulesLeftOver).toEqual([
      '.s83 .fixed { border, background }',
      '.s83 .fixed > div { padding }',
      '.s83 .fixed .ic { width, height, margin-top }',
      '.s83 .fixed .name { font-size, line-height }',
      '.s83 .proof img { display, width, height, border, background }',
    ]);
    expect(row.unhandled).toEqual(['<h3> mapped to an h2 heading with its rule inline']);
  });

  it('keeps residual rules under the slide scope and the classes they name', () => {
    const html = `<section class="slide s09"><style>.s09 .rules > div { padding: 13px 0; }</style><div class="in">
      <div class="cols"><div class="stack"><h2>Writing style</h2>
        <div class="rows narrow tight rules" style="--key:150px"><div><b>Sentence</b><span>Short.</span></div></div></div>
        <div class="rows"><div><b>Key</b><span>Value.</span></div></div></div>
    </div></section>`;
    const { slide, row } = mapSlide({
      file: '12-voice.html',
      n: 12,
      html,
      section,
      assets: assets(),
      previousIds: {},
      nextIds: {},
    });
    expect(importResidual(slide.ext)?.css).toBe('.ts-x-voice .rules > div { padding: 13px 0; }');
    const rows = (slide as ContentSlide).slots.left?.[1];
    expect(importResidual(rows?.ext)?.classes).toEqual(['rules']);
    expect(rows).toMatchObject({ key: 150, tight: true });
    expect(row.rulesLeftOver).toEqual(['.s09 .rules > div { padding }']);
  });
});

describe('carryDeckAssets', () => {
  const twins = { light: 'assets/a-light.png', dark: 'assets/a-dark.png' };
  const base = {
    id: 'a',
    role: 'opener',
    alt: 'a',
    twins,
    source: { kind: 'capture', url: 'https://x.dev' },
  } as unknown as Asset;
  const metrics = {
    litFraction: 0.1,
    plateClear: { plate: [137, 500, 740, 271], nearestLitPx: 10, litUnder: 0, litInBand: 0 },
  } as unknown as Asset['metrics'];

  it('keeps the deck-added assets and the measured metrics of unchanged twins', () => {
    const added = { ...base, id: 'liquid-metal-diamond' };
    const out = carryDeckAssets(
      { a: { ...base, metrics, sourceFile: 'assets/a.source.jpg' }, 'liquid-metal-diamond': added },
      { a: base },
    );
    expect(out['liquid-metal-diamond']).toEqual(added);
    expect(out.a?.metrics).toEqual(metrics);
    expect(out.a?.sourceFile).toBe('assets/a.source.jpg');
  });

  it('drops the old metrics when the twins changed and takes the import when there is no previous deck', () => {
    const other = { ...base, twins: { light: 'assets/b-light.png', dark: 'assets/b-dark.png' } };
    expect(carryDeckAssets({ a: { ...base, metrics } }, { a: other }).a?.metrics).toBeUndefined();
    expect(carryDeckAssets(undefined, { a: base })).toEqual({ a: base });
  });

  it('keeps the 400 px copy of unchanged twins and drops it when the twins changed (HR-PC#6)', () => {
    const neutral = { ...base, twins: { neutral: 'assets/a.jpg' } } as unknown as Asset;
    const thumb = { file: 'assets/a.1a2b3c4d-w400.webp', size: [400, 225] } as Asset['thumb'];
    expect(carryDeckAssets({ a: { ...neutral, thumb } }, { a: neutral }).a?.thumb).toEqual(thumb);
    const moved = { ...neutral, twins: { neutral: 'assets/a2.jpg' } } as unknown as Asset;
    expect(carryDeckAssets({ a: { ...neutral, thumb } }, { a: moved }).a?.thumb).toBeUndefined();
  });
});

describe('importDeck on a one-slide deck', () => {
  const from = mkdtempSync(join(tmpdir(), 'turboslide-source-'));
  const out = mkdtempSync(join(tmpdir(), 'turboslide-import-'));
  afterAll(() => {
    rmSync(from, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  });

  it('stores the h2 of an html escape as the slide title', () => {
    // An escape slide has no typed heading; the importer writes the title its markup derives so
    // the sidebar, the sheet labels and the filter never show a placeholder (SPEC 4.2; tail:90-94).
    mkdirSync(join(from, 'parts'));
    mkdirSync(join(from, 'slides'));
    writeFileSync(join(from, 'parts/head.html'), '<style>:root { --paper: #ffffff; }</style>');
    writeFileSync(join(from, 'parts/tail.html'), "var SECTIONS = [[1, 'Status and plan']];");
    writeFileSync(
      join(from, 'slides/83-fixed-points.html'),
      `<section class="slide s83"><style>.s83 .two { display: grid; }</style><div class="in">
      <div class="lay"><div class="head"><h2>Fixed <b>points</b> &amp; limits</h2></div><div class="two"><table><tr><td>Fixed</td></tr></table></div></div>
    </div></section>`,
    );
    const report = importDeck({
      from,
      into: 'one',
      decksDir: out,
      skipAssets: true,
      now: () => '2026-09-10T00:00:00.000Z',
    });
    expect(report.slides).toBe(1);
    expect(report.htmlBlocks).toBe(1);
    const slide = JSON.parse(readFileSync(join(out, 'one/slides/fixed-points.json'), 'utf8')) as {
      title?: string;
      slots: { main: { type: string }[] };
    };
    expect(slide.slots.main[0]?.type).toBe('html');
    expect(slide.title).toBe('Fixed points & limits');
  });

  it('keeps the revision and the timestamps when a re-import changes nothing', () => {
    // M1 wart: every `pnpm check` re-imported over the committed deck and bumped the revision
    // although every file came out byte-identical. A write that changes nothing is not a write.
    const manifestPath = join(out, 'one/deck.json');
    const before = readFileSync(manifestPath, 'utf8');
    const again = importDeck({
      from,
      into: 'one',
      decksDir: out,
      skipAssets: true,
      now: () => '2026-09-11T00:00:00.000Z',
    });
    expect(again.slides).toBe(1);
    expect(readFileSync(manifestPath, 'utf8')).toBe(before);
    expect(JSON.parse(before)).toMatchObject({
      revision: 1,
      updatedAt: '2026-09-10T00:00:00.000Z',
    });
    expect(again.importedAt).toBe('2026-09-10T00:00:00.000Z');
    // A changed source bumps the revision once more.
    writeFileSync(
      join(from, 'slides/83-fixed-points.html'),
      `<section class="slide s83"><div class="in"><div class="lay"><div class="head"><h2>Fixed points</h2></div></div></div></section>`,
    );
    const changed = importDeck({
      from,
      into: 'one',
      decksDir: out,
      skipAssets: true,
      now: () => '2026-09-11T00:00:00.000Z',
    });
    expect(changed.htmlBlocks).toBe(0);
    expect(JSON.parse(readFileSync(manifestPath, 'utf8'))).toMatchObject({
      revision: 2,
      createdAt: '2026-09-10T00:00:00.000Z',
      updatedAt: '2026-09-11T00:00:00.000Z',
    });
  });
});

/** The speed mark slides of the Prototemplate deck of 2026-10-01 (slides 17 to 23). */
const SPEED_MARK_SLIDES = [
  'speed-monogram',
  'speed-lockup',
  'speed-plate',
  'speed-double-cut',
  'speed-livery',
  'speed-dithered',
  'speed-ascii',
];

describe.skipIf(!hasDeck)('the Prototemplate deck gt-brand came from', () => {
  const out = mkdtempSync(join(tmpdir(), 'turboslide-import-'));
  afterAll(() => rmSync(out, { recursive: true, force: true }));
  const seed = join(
    import.meta.dirname,
    '..',
    '..',
    '..',
    '..',
    'decks',
    'fixture',
    'brand-2026-09',
  );

  it(`imports ${GT_BRAND_SOURCE} as gt-brand: 85 slides in 8 sections with no html block, its ids and sections`, () => {
    const report = importDeck({
      from: deckAt(GT_BRAND_SOURCE),
      into: 'gt-brand',
      decksDir: out,
      skipAssets: true,
      now: () => '2026-09-10T00:00:00.000Z',
    });
    expect(report.slides).toBe(85);
    expect(report.sections).toBe(8);
    // M5: the composite block retired the four escapes of M1 (slides 25, 67, 83 and 84)
    expect(report.htmlBlocks).toBe(0);
    expect(report.warnings).toEqual([]);
    // The four former escapes derive their title from their typed h2.
    const titles = Object.fromEntries(
      ['diagrams', 'presenter-compare', 'fixed-points', 'goals'].map((id) => [
        id,
        slideTitle(
          JSON.parse(readFileSync(join(out, `gt-brand/slides/${id}.json`), 'utf8')) as Slide,
        ),
      ]),
    );
    expect(titles).toEqual({
      diagrams: 'Diagrams',
      'presenter-compare': 'Compare and the presenter',
      'fixed-points': 'Fixed points',
      goals: 'Success criteria',
    });
    type Sections = { sections: { id: string; slideIds: string[] }[] };
    const deck = JSON.parse(readFileSync(join(out, 'gt-brand/deck.json'), 'utf8')) as Sections & {
      assets: Record<string, unknown>;
    };
    expect(deck.sections.flatMap((s) => s.slideIds).length).toBe(85);
    expect(Object.keys(deck.assets).length).toBeGreaterThan(100);
    expect(existsSync(join(out, 'gt-brand/slides/content-rule.json'))).toBe(true);
    expect(existsSync(join(out, 'gt-brand/import-report.json'))).toBe(true);
    // the frozen sample deck is this import: the same slides in the same sections, the same ids
    const committed = JSON.parse(readFileSync(join(seed, 'deck.json'), 'utf8')) as Sections;
    expect(deck.sections.map((s) => [s.id, s.slideIds])).toEqual(
      committed.sections.map((s) => [s.id, s.slideIds]),
    );
    expect(readFileSync(join(out, 'gt-brand/import-ids.json'), 'utf8')).toBe(
      readFileSync(join(seed, 'import-ids.json'), 'utf8'),
    );
  });

  it('keeps ids stable on a second import', () => {
    const first = JSON.parse(readFileSync(join(out, 'gt-brand/import-ids.json'), 'utf8')) as Record<
      string,
      string
    >;
    importDeck({
      from: deckAt(GT_BRAND_SOURCE),
      into: 'gt-brand',
      decksDir: out,
      skipAssets: true,
      now: () => '2026-09-10T00:00:01.000Z',
    });
    const second = JSON.parse(
      readFileSync(join(out, 'gt-brand/import-ids.json'), 'utf8'),
    ) as Record<string, string>;
    expect(second).toEqual(first);
  });
});

describe.skipIf(!hasSpeedMarks)('the Prototemplate deck of 2026-10-01', () => {
  const out = mkdtempSync(join(tmpdir(), 'turboslide-import-'));
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it(`imports ${SPEED_MARKS_SOURCE}: 95 slides with the seven speed mark slides as html blocks`, () => {
    const report = importDeck({
      from: deckAt(SPEED_MARKS_SOURCE),
      into: 'speed-marks',
      decksDir: out,
      skipAssets: true,
      now: () => '2026-10-01T00:00:00.000Z',
    });
    expect(report.slides).toBe(95);
    expect(report.sections).toBe(8);
    // the speed mark slides' inline <svg> has no typed block yet
    // (docs/gslides-parity/round1/build/b4.md request 6), so they are the html blocks
    expect(report.htmlBlocks).toBe(7);
    expect(report.rows.filter((r) => r.html).map((r) => r.id)).toEqual(SPEED_MARK_SLIDES);
    expect(report.warnings).toEqual([]);
  });
});

// The dom helpers are exercised above; this keeps the import explicit for the type checker.
void hasClass;
