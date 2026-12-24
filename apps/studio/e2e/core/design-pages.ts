import { loadavg } from 'node:os';

import { chromium, expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';

import {
  Scratch,
  ctl,
  invoke,
  menuPath,
  newDeck,
  settled,
  slideOrder,
  state,
  teardownAll,
  title,
  waitEditor,
} from './lib';
import { isCoreId } from './matrix';
import { plateFaults, readPlate } from './auth-plate';

// Lane D5's rows of the design round (docs/DESIGN.md 9, 10.5, 11): the pages other than the editor
// and the landing. The spec files call one function each and spread its ids into their coverage
// list, the shape of chrome-foundation.ts; a row registers once its id is in the matrix.
//
// The scrollbar readings need the bars drawn: Playwright's Chromium runs with `--hide-scrollbars`,
// so these rows launch one Chromium of their own without that switch (research-scroll 2) and read
// a bar's width as `offsetWidth - clientWidth` less the borders: the shared bar of tokens.css is
// 8 px, the platform's classic bar 15 px, a hidden one 0. Each row opens its own contexts on that
// browser and tears down the decks it makes through the product.

type Appearance = 'light' | 'dark';
type Person = { context: BrowserContext; page: Page; scratch: Scratch };

const APPEARANCES: readonly Appearance[] = ['light', 'dark'];
/** The width of the shared scrollbar's gutter (DESIGN.md 6.2, `--pt-scroll-w`). */
const SHARED_BAR = 0;
/** How long a page's pictures may take to load before the row reads them. A cold
    `/api/render` thumbnail is one headless Chromium job, and one took 16.6 s and 21.3 s by curl
    at a load of 180 (VERIFICATION.md, design round pass 3, finding 4), so the wait covers several
    of them in a row. */
const PICTURES_WAIT = 180_000;
/** The time the pictures of a page must load in, a verdict only at a load of `QUIET_LOAD` or
    less. */
const PICTURES_BOUND = 30_000;
/** The one minute load at or under which a timing is a verdict (docs/DESIGN.md 10.0, Load). */
const QUIET_LOAD = 24;

let bars: Browser | null = null;
const people: Person[] = [];

/** The one Chromium of these rows that draws scrollbars. */
async function barsBrowser(): Promise<Browser> {
  bars ??= await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  return bars;
}

/** A context on the bars browser at a size and an appearance, stored as the theme button stores it. */
async function personAt(
  baseURL: string | undefined,
  width: number,
  height: number,
  appearance: Appearance,
): Promise<Person> {
  const browser = await barsBrowser();
  const context = await browser.newContext({
    baseURL,
    viewport: { width, height },
    colorScheme: appearance,
    acceptDownloads: true,
  });
  /* the appearance a document of this context boots in: the cookie below names it, so a later
     switch (appearanceOf) reaches every page the context opens after it */
  await context.addInitScript(() => {
    const want = /(?:^|; )d5-appearance=(light|dark)/.exec(document.cookie)?.[1];
    try {
      if (want) localStorage.setItem('gt-theme', want);
    } catch {
      /* a storage that refuses keeps the system's appearance, which is the same here */
    }
  });
  await context.addCookies([{ name: 'd5-appearance', value: appearance, url: originOf(baseURL) }]);
  const page = await context.newPage();
  const person = { context, page, scratch: new Scratch() };
  people.push(person);
  return person;
}

function originOf(baseURL: string | undefined): string {
  return new URL(baseURL ?? process.env['PLAYWRIGHT_BASE_URL'] ?? 'http://localhost:4321').origin;
}

/** Moves a context to the other appearance: the stored key (through the cookie) and the system. */
async function appearanceOf(
  person: Person,
  baseURL: string | undefined,
  appearance: Appearance,
): Promise<void> {
  await person.context.addCookies([
    { name: 'd5-appearance', value: appearance, url: originOf(baseURL) },
  ]);
  await person.page.emulateMedia({ colorScheme: appearance });
}

export type BarReading = {
  /** the bar's width: offsetWidth less clientWidth less the side borders, in px */
  bar: number;
  /** the content is taller than the box */
  scrolls: boolean;
  overflowY: string;
  scrollbarWidth: string;
};

/** The vertical bar of the first element a selector matches, or null when none matches. */
export async function barOf(page: Page, selector: string): Promise<BarReading | null> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      bar:
        el.offsetWidth -
        el.clientWidth -
        parseFloat(cs.borderLeftWidth || '0') -
        parseFloat(cs.borderRightWidth || '0'),
      scrolls: el.scrollHeight > el.clientHeight + 1,
      overflowY: cs.overflowY,
      scrollbarWidth: cs.scrollbarWidth,
    };
  }, selector);
}

/** The document's vertical bar: the window's width less the root's client width. */
export async function documentBar(page: Page): Promise<BarReading> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    return {
      bar: window.innerWidth - root.clientWidth,
      scrolls: root.scrollHeight > root.clientHeight + 1,
      overflowY: cs.overflowY,
      scrollbarWidth: cs.scrollbarWidth,
    };
  });
}

/** The computed numerals of every element a selector matches (at most `limit`). */
export async function numeralsOf(page: Page, selector: string, limit = 6): Promise<string[]> {
  return page.evaluate(
    ([sel, max]) =>
      [...document.querySelectorAll<HTMLElement>(sel as string)]
        .slice(0, max as number)
        .map((el) => getComputedStyle(el).fontVariantNumeric),
    [selector, limit] as const,
  );
}

/** The top left corner's radius of the first element a selector matches, or '' when none. */
export async function radiusOf(page: Page, selector: string): Promise<string> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    return el ? getComputedStyle(el).borderTopLeftRadius : '';
  }, selector);
}

/**
 * Whether the element a selector matches paints first at its own centre: `elementsFromPoint` at
 * the centre of its box returns it or one of its descendants first, and the elements of `under`
 * (when given) after it.
 */
export async function paintsOnTop(
  page: Page,
  selector: string,
  under?: string,
): Promise<{ top: boolean; under: boolean; first: string }> {
  return page.evaluate(
    ([sel, below]) => {
      const el = document.querySelector<HTMLElement>(sel as string);
      if (!el) return { top: false, under: false, first: 'absent' };
      const box = el.getBoundingClientRect();
      const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const first = stack[0];
      const name = (node: Element | undefined) =>
        node
          ? `${node.tagName.toLowerCase()}${node.getAttribute('data-control') ? `[${node.getAttribute('data-control')}]` : ''}${node.className && typeof node.className === 'string' ? `.${node.className.split(' ')[0]}` : ''}`
          : 'none';
      const top = first !== undefined && (first === el || el.contains(first));
      let beneath = true;
      if (below) {
        const other = document.querySelector(below as string);
        const at = other ? stack.findIndex((node) => node === other || other.contains(node)) : -1;
        const mine = stack.findIndex((node) => node === el || el.contains(node));
        beneath = other !== null && at > mine;
      }
      return { top, under: beneath, first: name(first) };
    },
    [selector, under ?? ''] as const,
  );
}

/** Registers the shared teardown of these rows once per spec file. */
function teardownHook(label: string): void {
  test.afterAll(async () => {
    test.setTimeout(300_000);
    const failures: string[] = [];
    for (const person of people.splice(0)) {
      try {
        if (person.scratch.ids.size > 0) await teardownAll(person.page, person.scratch);
      } catch (error) {
        failures.push(
          error instanceof Error ? (error.message.split('\n')[0] ?? error.message) : String(error),
        );
      } finally {
        await person.context.close().catch(() => undefined);
      }
    }
    if (bars) {
      await bars.close().catch(() => undefined);
      bars = null;
    }
    expect(failures, `every deck of the ${label} rows is torn down`).toEqual([]);
  });
}

function rowsOf(label: string) {
  const declared: string[] = [];
  let hooked = false;
  const row = (id: string, body: Parameters<typeof test>[2]) => {
    if (!isCoreId(id)) return;
    if (!hooked) {
      teardownHook(label);
      hooked = true;
    }
    declared.push(id);
    test(title(id), body);
  };
  return { declared, row };
}

/** A deck of eight slides with a forty line note on the first, made through /new by `person`. */
async function presenterDeck(person: Person): Promise<{ deckId: string; slides: string[] }> {
  const { page } = person;
  const deckId = await newDeck(page, person.scratch, 'Presenter surfaces');
  /* setup writes through the window API: seven more slides and the long note */
  while ((await slideOrder(page)).length < 8) {
    const order = await slideOrder(page);
    const s = await state(page);
    await invoke(page, 'slide.new', {
      layout: 'split',
      after: order[order.length - 1],
      baseRevision: s.revision,
    });
    await settled(page);
  }
  const slides = await slideOrder(page);
  const note = Array.from(
    { length: 40 },
    (_, i) => `Line ${i + 1} of the speaker notes for the opening slide.`,
  ).join('\n');
  const s = await state(page);
  await invoke(page, 'slide.update', {
    slideId: slides[0],
    baseRevision: s.revision,
    mutations: [{ op: 'slide.set', slideId: slides[0], path: '/notes', value: note }],
  });
  await settled(page);
  return { deckId, slides };
}

/** Shows the show's bar: a pointer move over the show, as a presenter does. */
async function wakeBar(page: Page): Promise<void> {
  await page.mouse.move(700, 450);
  await page.mouse.move(720, 470);
  await page.waitForTimeout(300);
}

/**
 * Lane D5's rows in core/present.spec.ts: the presenter view's numbers and scrollbars, and the
 * show's shortcuts card and toolbar menus over the show (DESIGN.md 9, `present.presenter.surfaces`).
 */
export function designPresent(): string[] {
  const { declared, row } = rowsOf('D5 present');

  row('present.presenter.surfaces', async ({ baseURL }) => {
    test.setTimeout(900_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page, context } = person;
    const { deckId, slides } = await presenterDeck(person);
    const facts: string[] = [];
    const failures: string[] = [];
    const check = (ok: boolean, sentence: string) => {
      if (!ok) failures.push(sentence);
    };

    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);

      /* the presenter view in a 600 px tall window, where the slide list of eight slides scrolls */
      const presenter = await context.newPage();
      await presenter.setViewportSize({ width: 1440, height: 600 });
      await presenter.emulateMedia({ colorScheme: appearance });
      await presenter.goto(`/present/${deckId}`);
      await presenter.locator('[data-control="presenter"]').waitFor({ timeout: 120_000 });
      await expect(presenter.locator('html')).toHaveAttribute('data-theme', appearance);
      const timer = await numeralsOf(presenter, '[data-control="presenter.elapsed"]');
      const counter = await numeralsOf(presenter, '[data-control="presenter.counter"]');
      const clock = await numeralsOf(presenter, '[data-control="presenter.clock"]');
      check(
        timer.length === 1 && timer.every((v) => v.includes('tabular-nums')),
        `${appearance}: the timer computes ${timer.join(', ') || 'nothing'}`,
      );
      check(
        counter.length === 1 && counter.every((v) => v.includes('tabular-nums')),
        `${appearance}: the counter computes ${counter.join(', ') || 'nothing'}`,
      );
      const notes = await barOf(presenter, '.ts-presenter-notes');
      check(
        notes !== null && notes.scrolls && notes.bar === SHARED_BAR,
        `${appearance}: the notes scroll ${notes?.scrolls} with a ${notes?.bar} px bar`,
      );
      await ctl(presenter, 'presenter.counter').click();
      const list = presenter.locator('[data-control="present.list"]');
      await list.waitFor({ timeout: 10_000 });
      const listBar = await barOf(presenter, '[data-control="present.list"]');
      const listCorner = await radiusOf(presenter, '[data-control="present.list"]');
      check(
        listBar !== null && listBar.scrolls && listBar.bar === SHARED_BAR,
        `${appearance}: the slide list scrolls ${listBar?.scrolls} with a ${listBar?.bar} px bar`,
      );
      facts.push(
        `${appearance} presenter: timer ${timer.join('/')}, counter ${counter.join('/')}, clock ${clock.join('/')}; notes bar ${notes?.bar} px (scrolls ${notes?.scrolls}); slide list bar ${listBar?.bar} px (scrolls ${listBar?.scrolls}), corner ${listCorner}`,
      );
      await presenter.keyboard.press('Escape');
      await presenter.close();

      /* the show from the editor: its slide list and Options menu over the show, the shortcuts card */
      await page.bringToFront();
      await page.goto(`/edit/${deckId}`);
      await page.locator('[data-control="present.open"]').waitFor({ timeout: 120_000 });
      await settled(page);
      await ctl(page, 'present.open').click();
      const show = page.locator('[data-control="present.show"]');
      await expect(show).toBeAttached({ timeout: 20_000 });
      await page
        .waitForFunction(() => document.fullscreenElement !== null, null, { timeout: 800 })
        .catch(() => undefined);
      await page.waitForTimeout(300);

      await wakeBar(page);
      await ctl(page, 'present.counter').click();
      await page.locator('[data-control="present.list"]').waitFor({ timeout: 10_000 });
      const showList = await paintsOnTop(page, '[data-control="present.list"]');
      const showListLayer = await page
        .locator('[data-control="present.list"]')
        .getAttribute('data-layer');
      check(
        showList.top,
        `${appearance}: the show's slide list is under ${showList.first} at its centre`,
      );
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);

      await wakeBar(page);
      await ctl(page, 'present.options').click();
      const options = page.locator('#ts-slideshow-options');
      await options.waitFor({ timeout: 10_000 });
      const menu = await paintsOnTop(page, '#ts-slideshow-options');
      const menuCorner = await radiusOf(page, '#ts-slideshow-options');
      check(menu.top, `${appearance}: the Options menu is under ${menu.first} at its centre`);
      await ctl(page, 'menu.present.options.more').hover();
      await ctl(page, 'menu.present.options.more.shortcuts').click({ timeout: 10_000 });
      const card = page.locator('[data-control="present.shortcuts"]');
      await card.waitFor({ timeout: 10_000 });
      const cardCorner = await radiusOf(page, '[data-control="present.shortcuts"]');
      const cardTop = await paintsOnTop(page, '[data-control="present.shortcuts"]');
      const cardLayer = await page
        .locator('.ts-present-scrim')
        .getAttribute('data-layer')
        .catch(() => null);
      check(
        Number.parseFloat(cardCorner) >= 16,
        `${appearance}: the shortcuts card's corner is ${cardCorner}`,
      );
      check(
        cardTop.top,
        `${appearance}: the shortcuts card is under ${cardTop.first} at its centre`,
      );
      facts.push(
        `${appearance} show: slide list on top ${showList.top} (layer ${showListLayer ?? 'none'}); Options menu on top ${menu.top}, corner ${menuCorner}; shortcuts card corner ${cardCorner}, on top ${cardTop.top} (layer ${cardLayer ?? 'none'})`,
      );
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      if ((await show.count()) > 0) await page.keyboard.press('Escape');
      await expect(show).toHaveCount(0, { timeout: 10_000 });
    }

    test.info().annotations.push({
      type: 'surfaces',
      description: `${slides.length} slides; ${facts.join('; ')}`,
    });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  return declared;
}

/** The three pages of DR-D5#1 and the selectors each page's readings wait for. */
const DECK_PAGES = [
  { path: '/decks', name: '/decks', ready: '.ts-home-page[data-hydrated]' },
  { path: '/decks/trash', name: '/decks/trash', ready: '.ts-home-page[data-hydrated]' },
  {
    path: '/decks/templates',
    name: '/decks/templates',
    ready: '[data-control="templates.page"][data-hydrated]',
  },
] as const;

/** The two widths every page row reads at. */
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

export type Corner = {
  what: string;
  radius: string;
  count: number;
  /** half the element's height or more */
  pill: boolean;
};

/**
 * The top left radius of every element a selector matches that draws a box (a border, a
 * background or an outline at rest is not required: a control's radius is read whether or not it
 * is drawn), grouped by radius, with the selector named `what`.
 */
export async function cornersOf(page: Page, what: string, selector: string): Promise<Corner[]> {
  const radii = await page.evaluate(
    (sel) =>
      [...document.querySelectorAll<HTMLElement>(sel)]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => {
          const radius = getComputedStyle(el).borderTopLeftRadius;
          return { radius, pill: Number.parseFloat(radius) >= el.offsetHeight / 2 - 1 };
        }),
    selector,
  );
  const by = new Map<string, Corner>();
  for (const { radius, pill } of radii) {
    const known = by.get(`${radius} ${pill}`);
    if (known) known.count += 1;
    else by.set(`${radius} ${pill}`, { what, radius, count: 1, pill });
  }
  return [...by.values()];
}

/**
 * The elements outside a slide whose computed font-feature-settings name cv11 or ss01: every
 * element of the body but those inside a sheet, a stage, a slide or an svg.
 */
export async function alternatesOutsideSlides(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      if (el.closest('.ts-sheet, .ts-stage, .slide, .pt-slide, svg')) continue;
      const features = getComputedStyle(el).fontFeatureSettings;
      if (/cv11|ss01/.test(features) && el.getClientRects().length > 0)
        out.push(
          `${el.tagName.toLowerCase()}.${(typeof el.className === 'string' ? el.className : '').split(' ')[0] ?? ''} ${features}`,
        );
    }
    return [...new Set(out)].slice(0, 12);
  });
}

/** Title Case as the brand writes it on a button: every word capitalised but the small words. */
export function isTitleCase(label: string): boolean {
  const small = new Set([
    'a',
    'an',
    'and',
    'as',
    'at',
    'by',
    'for',
    'in',
    'of',
    'on',
    'or',
    'the',
    'to',
    'with',
  ]);
  const words = label
    .replace(/[^A-Za-z0-9' -]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && /[A-Za-z]/.test(w));
  return words.every((word, at) => {
    if (at > 0 && small.has(word.toLowerCase())) return true;
    return /^[A-Z0-9]/.test(word);
  });
}

/** A deck made through /new by `person`; with `trash`, moved to the trash with File > Move to
    trash (through the action route when that write has no stamp after 30 s) and returned once
    the store holds its trash stamp. */
async function listedDeck(person: Person, name: string, trash = false): Promise<string> {
  const { page } = person;
  const id = await newDeck(page, person.scratch, name);
  if (trash) {
    /* File > Move to trash, the product's path (core/decks.spec.ts trashFromEditor) */
    await page.keyboard.press('Escape');
    await menuPath(page, 'file', 'file.moveToTrash');
    await page.waitForURL(/\/decks/, { timeout: 20_000 });
    /* the editor goes to /decks before the trash write answers (EditorShell, POLISH.md item 81),
       and a document navigation while it is in flight loses it; on a loaded dev server the write
       also went unanswered for minutes while POST /api/actions/deck.trash answered in 27 ms
       (d5.md, finishing round 2). A row reading the trash needs the deck there: the setup waits
       for the store's trash stamp and, after 30 s without one, moves the deck through the action
       route and says so in an annotation. */
    const intervals = [500, 1000, 2000];
    const stamp = async (): Promise<string> =>
      page.request
        .post(`/api/actions/deck.info?deck=${encodeURIComponent(id)}`, { data: {} })
        .then(async (res) =>
          res.ok() ? (((await res.json()) as { trashedAt?: string }).trashedAt ?? '') : '',
        )
        .catch(() => '');
    const stamped = await expect
      .poll(stamp, { timeout: 30_000, intervals })
      .not.toBe('')
      .then(() => true)
      .catch(() => false);
    if (!stamped) {
      const started = Date.now();
      const revision = await page.request
        .post(`/api/actions/deck.info?deck=${encodeURIComponent(id)}`, { data: {} })
        .then(async (res) => ((await res.json()) as { revision?: number }).revision);
      const answer = await page.request.post(
        `/api/actions/deck.trash?deck=${encodeURIComponent(id)}`,
        { data: { id, baseRevision: revision } },
      );
      test.info().annotations.push({
        type: 'trash',
        description: `File > Move to trash of ${id}: no trash stamp after 30 s; POST /api/actions/deck.trash answered ${answer.status()} in ${Date.now() - started} ms (load ${(loadavg()[0] ?? 0).toFixed(1)})`,
      });
      await expect
        .poll(stamp, { message: `the trash stamp of ${id}`, timeout: 60_000, intervals })
        .not.toBe('');
    }
  }
  return id;
}

/** The deck every base serves to anyone: the General Translation brand deck. */
const VIEW_DECK = 'gt-brand';

/**
 * Lane D5's rows in core/decks.spec.ts: the deck view's scrollbars and numbers
 * (`view.deck.surfaces`); the pages' rows of DR-D5#1 and #2 join them.
 */
export function designDecks(): string[] {
  const { declared, row } = rowsOf('D5 decks');

  row('view.deck.surfaces', async ({ baseURL }) => {
    test.setTimeout(600_000);
    const facts: string[] = [];
    const failures: string[] = [];
    for (const appearance of APPEARANCES) {
      const { page } = await personAt(baseURL, 1440, 900, appearance);
      for (const mode of ['slide', 'grid', 'book'] as const) {
        const region =
          mode === 'slide' ? '.pt-sb .pt-tree' : mode === 'grid' ? '.pt-grid' : '.pt-book';
        const numbers =
          mode === 'slide' ? '.pt-orow-n' : mode === 'grid' ? '.pt-grid .pt-thumb .n' : '.pt-pn b';
        await page.goto(`/deck/${VIEW_DECK}?mode=${mode}`);
        await page.locator(region).waitFor({ timeout: 120_000 });
        await page.locator(numbers).first().waitFor({ timeout: 60_000 });
        await expect(page.locator('html')).toHaveAttribute('data-theme', appearance);
        const bar = await barOf(page, region);
        const figures = await numeralsOf(page, numbers);
        const name = mode === 'slide' ? 'the sidebar' : `the ${mode} view`;
        if (!(bar !== null && bar.scrolls && bar.bar === SHARED_BAR))
          failures.push(
            `${appearance}: ${name} scrolls ${bar?.scrolls} with a ${bar?.bar} px bar (${bar?.overflowY}, scrollbar-width ${bar?.scrollbarWidth})`,
          );
        if (figures.length === 0 || !figures.every((v) => v.includes('tabular-nums')))
          failures.push(
            `${appearance}: ${name}'s slide numbers compute ${figures.join(', ') || 'nothing'}`,
          );
        facts.push(
          `${appearance} ${name}: bar ${bar?.bar} px (scrolls ${bar?.scrolls}); numbers ${[...new Set(figures)].join('/')}`,
        );
      }
    }
    test.info().annotations.push({ type: 'surfaces', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  /* DR-D5#1: the presentations list, the trash and the templates gallery on the ladder of
     DESIGN.md 3.1, in tabular figures, in Inter's defaults, on the shared bar, every picture loaded */
  row('decks.pages.radius', async ({ baseURL }) => {
    test.setTimeout(900_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page } = person;
    const listed = await listedDeck(person, 'Design round pages');
    await listedDeck(person, 'Design round pages, trashed', true);
    const facts: string[] = [];
    const failures: string[] = [];
    /* docs/redesign/WASH.md 3: a control is a pill, a plate or a window 16 px or more, a picture
       10 px or more */
    const want = (corners: Corner[], step: 'pill' | 'plate' | 'round', where: string) => {
      for (const c of corners) {
        facts.push(`${where} ${c.what} ${c.radius} x${c.count}`);
        const px = Number.parseFloat(c.radius);
        const ok = c.pill || (step === 'plate' ? px >= 16 : step === 'round' ? px >= 8 : false);
        if (!ok) failures.push(`${where}: ${c.what} computes ${c.radius} (${c.count}), no ${step}`);
      }
    };
    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);
      for (const size of WIDTHS) {
        await page.setViewportSize(size);
        const where = `${appearance} ${size.width}`;
        /* /decks: the list view with the listed deck's row */
        await page.goto('/decks');
        await page.locator('.ts-home-page[data-hydrated]').waitFor({ timeout: 120_000 });
        await page.locator('[data-control="home.search"]').waitFor({ timeout: 120_000 });
        await page.locator(`[data-control="home.card.${listed}"]`).waitFor({ timeout: 60_000 });
        want(
          await cornersOf(page, 'search field', 'label:has([data-control="home.search"])'),
          'pill',
          `${where} /decks`,
        );
        want(await cornersOf(page, 'view switch', '.ts-views'), 'pill', `${where} /decks`);
        want(
          await cornersOf(page, 'sort select', '[data-control="home.sort"]'),
          'pill',
          `${where} /decks`,
        );
        want(
          await cornersOf(page, 'buttons', '.ts-decks-page .pt-ib:not(.ts-views .pt-ib)'),
          'pill',
          `${where} /decks`,
        );
        want(await cornersOf(page, 'thumbnails', '.ts-hm-card-thumb'), 'round', `${where} /decks`);
        await ctl(page, `home.more.${listed}`).click();
        await page.locator('.ts-menu').first().waitFor({ timeout: 10_000 });
        want(await cornersOf(page, 'card menu', '.ts-menu'), 'plate', `${where} /decks`);
        await page.keyboard.press('Escape');
        /* the grid view's cards */
        await ctl(page, 'home.view.grid').click();
        await page.locator('.ts-cards .ts-hm-card').first().waitFor({ timeout: 20_000 });
        await ctl(page, 'home.view.list').click();
        /* the trash: its buttons, its rows and the Delete forever dialog */
        await page.goto('/decks/trash');
        await page.locator('.ts-home-page[data-hydrated]').waitFor({ timeout: 120_000 });
        /* a trashed deck's row (the head row is hidden under 720 px) */
        await expect(
          page.locator('.ts-trash .ts-trash-row, .ts-trash .ts-hm-card').first(),
          `${where} trash: the trashed deck's row`,
        ).toBeVisible({ timeout: 60_000 });
        want(await cornersOf(page, 'buttons', '.ts-trash .pt-ib'), 'pill', `${where} trash`);
        const forever = page.locator('.ts-trash .ts-trash-delete:not(:disabled)').first();
        if ((await forever.count()) > 0) {
          await forever.click();
          /* Delete forever's confirm is an alertdialog (ConfirmDialog) */
          await page.locator('[role="alertdialog"]').first().waitFor({ timeout: 10_000 });
          want(await cornersOf(page, 'dialog', '[role="alertdialog"]'), 'plate', `${where} trash`);
          await page.keyboard.press('Escape');
        }
        /* the templates gallery: its cards, covers, buttons and the default mark */
        await page.goto('/decks/templates');
        await page
          .locator('[data-control="templates.page"][data-hydrated]')
          .waitFor({ timeout: 60_000 });
        want(await cornersOf(page, 'covers', '.ts-gallery-cover'), 'round', `${where} templates`);
        want(
          await cornersOf(page, 'buttons', '[data-control="templates.page"] .pt-ib'),
          'pill',
          `${where} templates`,
        );
        want(
          await cornersOf(page, 'default mark', '.ts-gallery-default'),
          'pill',
          `${where} templates`,
        );
      }
    }
    test.info().annotations.push({ type: 'corners', description: facts.join('; ') });
    expect(failures, failures.join('; ')).toEqual([]);
  });

  row('decks.pages.numerals', async ({ baseURL }) => {
    test.setTimeout(600_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page } = person;
    const listed = await listedDeck(person, 'Design round numerals');
    await listedDeck(person, 'Design round numerals, trashed', true);
    const facts: string[] = [];
    const failures: string[] = [];
    const tabular = async (where: string, selector: string) => {
      const figures = await numeralsOf(page, selector, 20);
      facts.push(`${where}: ${figures.length} cells, ${[...new Set(figures)].join('/') || 'none'}`);
      if (figures.length === 0 || !figures.every((v) => v.includes('tabular-nums')))
        failures.push(`${where} computes ${[...new Set(figures)].join(', ') || 'nothing'}`);
    };
    await page.goto('/decks');
    await page.locator('.ts-home-page[data-hydrated]').waitFor({ timeout: 120_000 });
    await page.locator(`[data-control="home.card.${listed}"]`).waitFor({ timeout: 120_000 });
    /* the covers are the default view */
    await ctl(page, 'home.view.list').click();
    await page.locator('.ts-rows .ts-row-when').first().waitFor({ timeout: 20_000 });
    await tabular('/decks list times', '.ts-rows .ts-row-when');
    await tabular('/decks list slide counts', '.ts-rows .ts-row-count');
    await ctl(page, 'home.view.grid').click();
    await page.locator('.ts-cards .ts-hm-card-when').first().waitFor({ timeout: 20_000 });
    await tabular('/decks grid times', '.ts-cards .ts-hm-card-when');
    await ctl(page, 'home.view.list').click();
    await page.goto('/decks/trash');
    await page.locator('.ts-home-page[data-hydrated]').waitFor({ timeout: 120_000 });
    await page.locator('.ts-trash .ts-rows td').first().waitFor({ timeout: 60_000 });
    await tabular(
      'trash dates and counts',
      '.ts-trash .ts-rows td:not(:first-child):not(:last-child)',
    );
    test.info().annotations.push({ type: 'numerals', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  row('decks.pages.default-glyphs', async ({ baseURL }) => {
    test.setTimeout(600_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page } = person;
    await listedDeck(person, 'Design round glyphs');
    const facts: string[] = [];
    const failures: string[] = [];
    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);
      for (const each of DECK_PAGES) {
        await page.goto(each.path);
        await page.locator(each.ready).first().waitFor({ timeout: 120_000 });
        await page.waitForTimeout(500);
        const found = await alternatesOutsideSlides(page);
        facts.push(`${appearance} ${each.name}: ${found.length === 0 ? 'none' : found.join(', ')}`);
        if (found.length > 0) failures.push(`${appearance} ${each.name}: ${found.join(', ')}`);
      }
    }
    test.info().annotations.push({ type: 'glyphs', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  row('decks.pages.scrollbar', async ({ baseURL }) => {
    test.setTimeout(600_000);
    /* a 400 px tall window, where each document scrolls */
    const person = await personAt(baseURL, 1440, 400, 'light');
    const { page } = person;
    await listedDeck(person, 'Design round bars');
    await page.setViewportSize({ width: 1440, height: 400 });
    const facts: string[] = [];
    const failures: string[] = [];
    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);
      for (const each of DECK_PAGES) {
        await page.goto(each.path);
        await page.locator(each.ready).first().waitFor({ timeout: 120_000 });
        const bar = await documentBar(page);
        facts.push(`${appearance} ${each.name}: ${bar.bar} px (scrolls ${bar.scrolls})`);
        /* a trash of one or two decks fits the window: the page has nothing to scroll there */
        if (!((bar.scrolls || each.path === '/decks/trash') && bar.bar === SHARED_BAR))
          failures.push(
            `${appearance} ${each.name}: the document scrolls ${bar.scrolls} with a ${bar.bar} px bar`,
          );
      }
    }
    test.info().annotations.push({ type: 'bars', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  row('decks.pages.pictures-load', async ({ baseURL }) => {
    /* the light pass may wait PICTURES_WAIT on each page while the first thumbnails render */
    test.setTimeout(900_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page } = person;
    const deckId = await listedDeck(person, 'Design round pictures');
    const trashedId = await listedDeck(person, 'Design round pictures, trashed', true);
    /* the listing row of the deck this check made, on each page: its thumbnail is read once the
       listing drew it, since a listing that arrives after hydration (the trash's) or a card drawn
       as its plate before the listing confirms it holds no picture yet */
    const own: Record<string, string> = {
      '/decks': `home.card.${deckId}`,
      '/decks/trash': `trash.card.${trashedId}`,
    };
    const answers: { url: string; status: number }[] = [];
    page.on('response', (response) => {
      if (response.request().resourceType() === 'image')
        answers.push({ url: response.url().slice(0, 120), status: response.status() });
    });
    const facts: string[] = [];
    const failures: string[] = [];
    /* each template card names its theme once the build has the theme library (DR-D3#1): the
       name theme.list gives the theme template.list stores for that template, or any name of the
       library when the stored id is not a library id (the legacy gt-ink-paper) */
    const answer = async (action: string): Promise<Record<string, unknown> | null> =>
      page.request
        .post(`/api/actions/${action}`, { data: {} })
        .then(async (res) => (res.ok() ? ((await res.json()) as Record<string, unknown>) : null))
        .catch(() => null);
    const listed = await answer('theme.list');
    const library = new Map(
      ((listed?.['themes'] ?? []) as { id: string; name: string }[]).map((t) => [t.id, t.name]),
    );
    const stored = new Map(
      (
        ((await answer('template.list'))?.['templates'] ?? []) as { id: string; theme: string }[]
      ).map((t) => [t.id, t.theme]),
    );
    if (library.size === 0)
      facts.push('no theme library on this build (theme.list, DR-D3#1): theme names not read');
    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);
      for (const each of DECK_PAGES) {
        answers.length = 0;
        await page.goto(each.path);
        await page.locator(each.ready).first().waitFor({ timeout: 120_000 });
        const mine = own[each.path] ?? null;
        const drawn =
          mine === null ||
          (await page
            .locator(`[data-control="${mine}"]`)
            .first()
            .waitFor({ timeout: 120_000 })
            .then(() => true)
            .catch(() => false));
        /* every picture in the document, scrolled into view so a lazy one is requested */
        await page.evaluate(async () => {
          for (const img of document.querySelectorAll('img')) {
            img.scrollIntoView({ block: 'center' });
            await new Promise((resolve) => setTimeout(resolve, 50));
          }
          window.scrollTo(0, 0);
        });
        /* every picture complete (decoded or failed) and the capture of the deck this check made
           drawn and complete; the time runs from the end of the scroll. The capture is read by its
           picture, not by the thumbnail's data-loaded, which the trash's row did not carry in
           either appearance while its picture was decoded (d5.md, finishing round 2) */
        const started = Date.now();
        const loadedIn = await page
          .waitForFunction(
            (control) =>
              [...document.querySelectorAll('img')].every((img) => img.complete) &&
              (control === null ||
                document.querySelector<HTMLImageElement>(
                  `[data-control="${control}"] .ts-hm-card-thumb[data-thumb="capture"] img`,
                )?.complete === true),
            drawn ? mine : null,
            { timeout: PICTURES_WAIT, polling: 250 },
          )
          .then(() => Date.now() - started)
          .catch(() => null);
        const load = loadavg()[0] ?? 0;
        /* the thumbnail of the deck this check made: `capture` with a decoded picture, or `plate`
           after a failed ask */
        const thumb =
          mine === null || !drawn
            ? null
            : await page.evaluate((control) => {
                const box = document.querySelector(`[data-control="${control}"] .ts-hm-card-thumb`);
                const img = box?.querySelector('img');
                return {
                  kind: box?.getAttribute('data-thumb') ?? 'none',
                  width: img?.naturalWidth ?? 0,
                };
              }, mine);
        const pictures = await page.evaluate(() =>
          [...document.querySelectorAll('img')].map((img) => ({
            src: (img.currentSrc || img.src).slice(0, 120),
            width: img.naturalWidth,
            complete: img.complete,
            hidden: img.getClientRects().length === 0,
          })),
        );
        const loading = pictures.filter((p) => !p.complete && p.src !== '');
        const broken = pictures.filter((p) => p.complete && p.width === 0 && p.src !== '');
        const refused = answers.filter((a) => a.status !== 200 && a.status !== 304);
        const cards =
          library.size > 0 && each.path === '/decks/templates'
            ? await page.evaluate(() =>
                [...document.querySelectorAll<HTMLElement>('.ts-gallery-card')].map((card) => ({
                  id: card.dataset['template'] ?? '',
                  theme: card.querySelector('.ts-gallery-theme')?.textContent?.trim() ?? '',
                })),
              )
            : [];
        const names = [...library.values()];
        const time =
          loadedIn === null
            ? `not loaded within ${PICTURES_WAIT / 1000} s`
            : `loaded in ${(loadedIn / 1000).toFixed(1)} s`;
        const mineFact =
          mine === null
            ? ''
            : thumb === null
              ? `, no listing row for the deck this check made`
              : `, the deck this check made ${thumb.kind} ${thumb.width} px wide`;
        facts.push(
          `${appearance} ${each.name}: ${pictures.length} pictures ${time} (load ${load.toFixed(1)})${mineFact}, ${broken.length} not decoded, ${answers.length} answers, ${refused.length} not 200${cards.length > 0 ? `; themes ${cards.map((c) => `${c.id} ${c.theme || 'none'}`).join(', ')}` : ''}`,
        );
        if (mine !== null && thumb === null)
          failures.push(
            `${appearance} ${each.name}: the listing drew no row for the deck this check made within 120 s`,
          );
        else if (thumb !== null && !(thumb.kind === 'capture' && thumb.width > 0))
          failures.push(
            `${appearance} ${each.name}: the deck this check made draws its ${thumb.kind} with a picture ${thumb.width} px wide, not a decoded capture`,
          );
        if (loading.length > 0)
          failures.push(
            `${appearance} ${each.name}: still loading after ${PICTURES_WAIT / 1000} s at load ${load.toFixed(1)}: ${loading.map((p) => p.src).join(', ')}`,
          );
        if (broken.length > 0)
          failures.push(
            `${appearance} ${each.name}: not decoded ${broken.map((b) => b.src).join(', ')}`,
          );
        /* the 30 s bound is a verdict on a quiet machine only (docs/DESIGN.md 10.0, Load) */
        if (loadedIn !== null && loadedIn > PICTURES_BOUND && load <= QUIET_LOAD)
          failures.push(
            `${appearance} ${each.name}: pictures loaded in ${(loadedIn / 1000).toFixed(1)} s at load ${load.toFixed(1)}, over the ${PICTURES_BOUND / 1000} s bound`,
          );
        if (refused.length > 0)
          failures.push(
            `${appearance} ${each.name}: ${refused.map((r) => `${r.status} ${r.url}`).join(', ')}`,
          );
        for (const card of cards) {
          const want = library.get(stored.get(card.id) ?? '');
          if (card.theme === '')
            failures.push(
              `${appearance} ${each.name}: a template card names no theme (${card.id})`,
            );
          else if (want !== undefined ? card.theme !== want : !names.includes(card.theme))
            failures.push(
              `${appearance} ${each.name}: ${card.id} names "${card.theme}", the library names ${want ?? names.join(', ')}`,
            );
        }
      }
    }
    test.info().annotations.push({ type: 'pictures', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  /* DR-D5#2: You need access, the refused page and Not found */
  row('decks.pages.access-plates', async ({ baseURL }) => {
    test.setTimeout(600_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page } = person;
    const plates = [
      {
        name: 'You need access',
        path: '/edit/design-round-no-such-deck',
        root: '[data-control="access.page"]',
        words: '.ts-access-title, .ts-access-sentence',
      },
      {
        name: 'the refused page',
        path: '/edit/Not_A_Slug',
        root: '[data-control="refused"], .ts-refused',
        words: '.ts-page-title, .ts-page-sentence',
      },
      {
        name: 'Not found',
        path: '/design-round-no-such-page',
        root: '.ts-notfound',
        words: '.ts-page-title, .ts-page-sentence, h1, p',
      },
    ];
    const facts: string[] = [];
    const failures: string[] = [];
    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);
      for (const plate of plates) {
        await page.goto(plate.path);
        await page.locator(plate.root).first().waitFor({ timeout: 120_000 });
        const buttons = await page.evaluate((root) => {
          const scope = document.querySelector(root);
          /* the product's buttons, and the site's on Not found (NotFoundPage.tsx, since 2026-11-01) */
          return [...(scope?.querySelectorAll<HTMLElement>('.pt-ib, .site-btn') ?? [])]
            .filter((el) => el.getClientRects().length > 0)
            .map((el) => ({
              label: (el.textContent ?? '').trim(),
              radius: getComputedStyle(el).borderTopLeftRadius,
              height: el.offsetHeight,
            }));
        }, plate.root);
        const words = await page.evaluate(
          (sel) =>
            [...document.querySelectorAll<HTMLElement>(sel)]
              .filter((el) => !el.closest('.ts-sheet, svg'))
              .map((el) => getComputedStyle(el).fontFeatureSettings),
          plate.words,
        );
        facts.push(
          `${appearance} ${plate.name}: ${buttons.map((b) => `"${b.label}" ${b.radius}`).join(', ') || 'no button'}; words ${[...new Set(words)].join('/') || 'none'}`,
        );
        if (buttons.length === 0) failures.push(`${appearance} ${plate.name}: no button`);
        for (const b of buttons) {
          if (Number.parseFloat(b.radius) < b.height / 2 - 1)
            failures.push(`${appearance} ${plate.name}: "${b.label}" computes ${b.radius}`);
          if (!isTitleCase(b.label))
            failures.push(`${appearance} ${plate.name}: "${b.label}" is not Title Case`);
        }
        if (words.length === 0 || words.some((w) => /cv11|ss01/.test(w)))
          failures.push(
            `${appearance} ${plate.name}: the message computes ${[...new Set(words)].join(', ') || 'nothing'}`,
          );
      }
    }
    test.info().annotations.push({ type: 'plates', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  return declared;
}

/**
 * Lane D5's row in core/share.spec.ts (DR-D5#2b, `accounts.signin.one-dialog`), restated in polish
 * two, P2-A#4 (docs/POLISH-2.md 6.6): Sign In on /home, /decks and You need access is a link to
 * /signin with the page to return to, and the editor's Sign In opens one window; both draw the one
 * plate. In the window the row reads what a person sees (auth-plate.ts `plateFaults`): the lead and
 * every control at the 24 px inset, every label at 4.5:1 or more enabled, disabled (Continue with
 * Google busy while the browser leaves, accounts.google.com answered by nothing) and after typing,
 * the ring 2 px of ink, the window at most its 28 px padding under its last box.
 */
export function designSignIn(): string[] {
  const { declared, row } = rowsOf('D5 sign in');

  row('accounts.signin.one-dialog', async ({ baseURL }) => {
    test.setTimeout(900_000);
    const person = await personAt(baseURL, 1440, 900, 'light');
    const { page, context } = person;
    const facts: string[] = [];
    const failures: string[] = [];
    const missing = `/edit/no-such-deck-one-dialog-${Date.now()}`;
    const links = [
      {
        path: '/home',
        control: 'home.nav.signIn',
        ready: '[data-control="home.nav.signIn"]',
        next: '/home',
      },
      {
        path: '/decks',
        control: 'home.signIn',
        ready: '.ts-home-page[data-hydrated]',
        next: '/decks',
      },
      {
        path: missing,
        control: 'access.signin.link',
        ready: '[data-control="access.page"]',
        next: missing,
      },
    ];
    for (const appearance of APPEARANCES) {
      await appearanceOf(person, baseURL, appearance);
      for (const link of links) {
        const where = `${appearance} ${link.path === missing ? 'You need access' : link.path}`;
        await page.goto(link.path);
        await page.locator(link.ready).first().waitFor({ timeout: 120_000 });
        const el = page.locator(`[data-control="${link.control}"]`).first();
        await el.waitFor({ timeout: 120_000 });
        const read = await el.evaluate((a) => ({ tag: a.tagName, href: a.getAttribute('href') }));
        const want = `/signin?next=${encodeURIComponent(link.next)}`;
        facts.push(`${where}: ${read.tag} ${read.href}`);
        if (read.tag !== 'A' || read.href !== want)
          failures.push(`${where}: Sign In is ${read.tag} ${read.href}, not a link to ${want}`);
      }
      /* the link's page draws the plate */
      await page.goto(`/signin?next=${encodeURIComponent('/home')}`);
      const plate = await page
        .locator('[data-auth-plate]')
        .getAttribute('data-auth-plate', { timeout: 120_000 });
      facts.push(`${appearance} /signin: ${plate}`);
      if (plate === null) failures.push(`${appearance} /signin: no plate`);
      /* the editor: one window with the plate, read on open, after typing and busy */
      await page.goto('/new');
      await waitEditor(page);
      await page.locator('[data-control="title.signIn"]').click();
      await page
        .locator('[data-control="dialog.signIn"] [data-auth-plate]')
        .waitFor({ timeout: 30_000 });
      await page.waitForTimeout(400);
      const windows = await page.locator('[data-control="dialog.signIn"]').count();
      if (windows !== 1) failures.push(`${appearance} the editor: ${windows} windows`);
      const onOpen = await readPlate(page);
      failures.push(...plateFaults(onOpen, `${appearance} the editor on open`));
      const email = page.locator('[data-control="dialog.signIn.email"]');
      if ((await email.count()) > 0) await email.fill('ada@example.com');
      await page.waitForTimeout(400);
      const typed = await readPlate(page);
      failures.push(...plateFaults(typed, `${appearance} the editor typed`));
      await context.route('https://accounts.google.com/**', (route) => route.abort('aborted'));
      try {
        await page.locator('[data-control="dialog.signIn.google"]').click();
        await page
          .locator('[data-control="dialog.signIn.google"]:disabled')
          .waitFor({ timeout: 30_000 });
        await page.waitForTimeout(400);
        const busy = await readPlate(page);
        failures.push(...plateFaults(busy, `${appearance} the editor busy`));
        facts.push(
          `${appearance} the editor: ${onOpen.state}, ${onOpen.boxes.length} boxes, focus ${onOpen.focused?.control}; typed ${typed.boxes
            .filter((b) => b.kind === 'button')
            .map((b) => `"${b.text}"`)
            .join(
              ' ',
            )}; busy ${busy.state}, ${busy.boxes.filter((b) => b.disabled).length} disabled`,
        );
      } finally {
        await context.unroute('https://accounts.google.com/**');
      }
      await page.goto('about:blank');
    }
    test.info().annotations.push({ type: 'sign in', description: facts.join('; ') });
    expect(failures, facts.join('; ')).toEqual([]);
  });

  return declared;
}
