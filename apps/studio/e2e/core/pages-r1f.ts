import { expect, test } from '@playwright/test';
import type { Browser, BrowserContext, Page } from '@playwright/test';

import {
  Scratch,
  addSlide,
  clickCard,
  ctl,
  ensureShader,
  extraHTTPHeaders,
  menuPath,
  newDeck,
  openEditor,
  selectBlock,
  teardownAll,
  title,
  waitEditor,
} from './lib';
import { isCoreId } from './matrix';

// Lane C's rows of the Round 1 follow-up (the pages and the words the production verification of
// Round 1 found): the editor's Sign in dialog sized to its content, the animated pattern's chip
// noun, the refused page's words for an address that names no presentation, the /deck view's
// first visit with no hint and nothing over the book's title, and the trash page's ruled rows.
// core/decks.spec.ts calls `pagesR1f()` once and spreads its ids into its coverage list, so the
// rows live in this one module. A row's test is declared only once its row is in the matrix, so
// each commit of the lane enters its row and its test together. Each test opens its own contexts;
// every deck it makes is torn down through the product at the end.

type Person = { context: BrowserContext; page: Page; scratch: Scratch };
const people: Person[] = [];

async function contextAt(
  browser: Browser,
  width: number,
  height: number,
  theme: 'light' | 'dark' = 'light',
): Promise<Person> {
  const context = await browser.newContext({
    extraHTTPHeaders,
    viewport: { width, height },
    colorScheme: theme,
  });
  await context.addInitScript((t) => {
    try {
      localStorage.setItem('gt-theme', t);
      localStorage.setItem('ts-chrome-appearance', t);
    } catch {
      // a context without storage reads the scheme alone
    }
  }, theme);
  const page = await context.newPage();
  const person = { context, page, scratch: new Scratch() };
  people.push(person);
  return person;
}

type Rect = { x: number; y: number; right: number; bottom: number; w: number; h: number };

/**
 * The open sign in window's band (polish two, P2-A#4: the auth plate's window): the distance from
 * the bottom of the last thing the plate draws (a button, a field, a line of text) to the window's
 * bottom edge. The body's own bottom padding is 20 px and the frame 1 px, so a window sized to its
 * content reads 21; there is no action row.
 */
async function signInBand(page: Page) {
  return page.evaluate(() => {
    const d = document.querySelector('[data-control="dialog.signIn"]');
    if (!d) return null;
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    };
    const drawn = [
      ...d.querySelectorAll('.ts-auth-plate button, .ts-auth-plate input, .ts-auth-plate p'),
    ].filter((el) => el.getClientRects().length > 0);
    const last = Math.max(...drawn.map((el) => el.getBoundingClientRect().bottom));
    return {
      dialog: rect(d),
      actions: d.querySelector('.ts-dialog-actions') !== null,
      state: d.querySelector('[data-auth-plate]')?.getAttribute('data-auth-plate') ?? null,
      last,
      band: Math.round(d.getBoundingClientRect().bottom - last),
      controls: [...d.querySelectorAll('[data-control]')].map(
        (el) => el.getAttribute('data-control') ?? '',
      ),
    };
  });
}

/** Declares the lane's rows; returns their ids for the spec file's coverage list. */
export function pagesR1f(): string[] {
  const declared: string[] = [];
  const row = (id: string, body: Parameters<typeof test>[2]) => {
    if (!isCoreId(id)) return;
    declared.push(id);
    test(title(id), body);
  };
  test.afterAll(async () => {
    test.setTimeout(300_000);
    const failures: string[] = [];
    for (const person of people.splice(0)) {
      try {
        await person.page.setViewportSize({ width: 1440, height: 900 });
        await teardownAll(person.page, person.scratch);
      } catch (error) {
        failures.push(
          error instanceof Error ? (error.message.split('\n')[0] ?? error.message) : String(error),
        );
      } finally {
        await person.context.close().catch(() => undefined);
      }
    }
    expect(failures, 'every deck of the lane C rows is torn down').toEqual([]);
  });

  /* item 1: the dialog's fixed 400 by 320 box drew Continue with Google over an empty band of
     about 150 px where Google is the only method (production); restated in polish two, P2-A#1
     and P2-A#4 (docs/POLISH-2.md 6.6): the window of the auth plate is as tall as its content,
     with no action row and no error line on the methods */
  row('accounts.sign-in-fits', async ({ browser }) => {
    test.setTimeout(240_000);
    const readings: string[] = [];
    for (const width of [1440, 390]) {
      const { page } = await contextAt(browser, width, width < 720 ? 844 : 900);
      await page.goto('/new');
      await waitEditor(page);
      await page.waitForTimeout(600);
      if (width < 720) {
        await ctl(page, 'title.more').click();
        const menu = page.locator('#ts-menu-title-more');
        await menu.waitFor({ timeout: 5000 });
        const entry = menu.locator('[data-menu-item*="signIn"]').first();
        if ((await entry.count()) === 0) {
          readings.push(`${width}: More lists no Sign in; the deployment offers no method`);
          await page.keyboard.press('Escape');
          continue;
        }
        await entry.click();
      } else {
        if ((await ctl(page, 'title.signIn').count()) === 0) {
          readings.push(`${width}: no Sign In in the title row; the deployment offers no method`);
          continue;
        }
        await ctl(page, 'title.signIn').click();
      }
      await ctl(page, 'dialog.signIn').waitFor({ timeout: 10_000 });
      await page.waitForTimeout(300);
      const facts = await signInBand(page);
      readings.push(`${width}: ${JSON.stringify(facts)}`);
      expect(facts, 'the window is open').not.toBeNull();
      /* polish two, P2-A#4 (docs/POLISH-2.md 6.6): at most the 24 px padding under the last box,
         no action row, and no error line on the methods (it is reserved only where a code answers) */
      expect(
        facts!.band,
        `at most 24 px under the last box at ${width} (${facts!.band} px)`,
      ).toBeLessThanOrEqual(25);
      expect(facts!.actions, 'no action row').toBe(false);
      expect(facts!.dialog.right, 'the window is inside the viewport').toBeLessThanOrEqual(width);
      expect(facts!.state ?? '', 'the methods').toMatch(/^methods\./);
      expect(facts!.controls, 'no error line on the methods').not.toContain('dialog.signIn.error');
      await page.keyboard.press('Escape');
    }
    test.info().annotations.push({ type: 'sign in dialog', description: readings.join(' | ') });
  });

  /* item 2: the chip read "Shader" while Insert reads "Animated pattern" */
  row('shaders.insert.chip-noun', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, scratch } = await contextAt(browser, 1440, 900);
    await newDeck(page, scratch, 'Chip noun');
    const slideId = await addSlide(page);
    const shader = await ensureShader(page, slideId);
    /* the pattern's slide: ensureShader leaves the editor there; the card click holds it */
    await clickCard(page, slideId);
    await page.keyboard.press('Escape');
    await selectBlock(page, shader.id);
    const chip = await page.evaluate(
      () => document.querySelector('.ts-overlay .ts-select-chip')?.textContent?.trim() ?? null,
    );
    test.info().annotations.push({ type: 'chip', description: `${shader.how}; chip "${chip}"` });
    expect(chip, 'the chip names the block as Insert does').toBe('Animated pattern');
  });

  /* item 3: /edit/Not_A_Slug drew "deckId must be a slug." under "This presentation could not
     be opened" with Reload */
  row('decks.refused.address-words', async ({ browser }) => {
    test.setTimeout(180_000);
    const readings: string[] = [];
    for (const [width, path] of [
      [1440, '/edit/Not_A_Slug'],
      [1440, '/deck/Not_A_Slug'],
      [390, '/edit/Not_A_Slug'],
    ] as const) {
      const { page } = await contextAt(browser, width, width < 720 ? 844 : 900);
      await page.goto(path);
      await page.locator('[data-control="refused"]').waitFor({ timeout: 30_000 });
      const facts = await page.evaluate(() => ({
        h1: document.querySelector('[data-control="refused"] h1')?.textContent ?? null,
        sentence: document.querySelector('[data-control="refused"] .ts-page-sentence')?.textContent,
        text: document.querySelector('main')?.textContent ?? '',
        reload: document.querySelectorAll('[data-control="refused.reload"]').length,
        decks: document.querySelector('[data-control="refused.decks"]')?.getAttribute('href'),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      readings.push(`${width} ${path}: ${JSON.stringify({ ...facts, text: undefined })}`);
      expect(facts.h1, `the heading at ${path}`).toBe('This address is not a presentation');
      expect(facts.sentence ?? '', 'the product sentence').toMatch(
        /^A presentation’s address ends in lower case letters, digits and hyphens\./,
      );
      expect(facts.text, 'no store words on the page').not.toMatch(/deckId|slug/i);
      expect(facts.reload, 'no Reload: the same address refuses the same way').toBe(0);
      expect(facts.decks, 'Your Presentations is the way back').toBe('/decks');
      expect(facts.overflow, 'nothing crosses the viewport').toBeLessThanOrEqual(0);
    }
    test.info().annotations.push({ type: 'refused page', description: readings.join(' | ') });
  });

  /* item 4: on a phone the first visit hint hung over the book's title. The rebuild removed the
     hint (docs/REBUILD.md P3; the toolbar's Help key names every key), so a first visit draws no
     hint and nothing covers the title */
  row('view.book.hint-clear', async ({ browser }) => {
    test.setTimeout(240_000);
    const readings: string[] = [];
    for (const theme of ['light', 'dark'] as const)
      for (const width of [1440, 1280, 390]) {
        /* a fresh context is a first visit */
        const { page } = await contextAt(browser, width, width < 720 ? 844 : 900, theme);
        await page.goto('/deck/gt-brand?mode=book');
        await expect(page.locator('.pt-viewer:not(.ts-skeleton)')).toHaveAttribute(
          'data-settled',
          '',
          { timeout: 60_000 },
        );
        await page.locator('.pt-book-head h1').waitFor({ timeout: 60_000 });
        /* the removed hint showed on the shell's boot and held 5 s, so the page is read every
           100 ms for 6 s from the settled frame. A notice is the snackbar or the viewer's toast;
           a cover is a floating plate on screen over the title's box, or another element that
           answers the hit test at the title's centre or at its first line's ends */
        type Facts = { hint: string | null; cover: string | null; h1: Rect | null };
        const read = (): Promise<Facts> =>
          page.evaluate(() => {
            const h1 = document.querySelector('.pt-book-head h1');
            const r = h1?.getBoundingClientRect() ?? null;
            const h1Box =
              r === null
                ? null
                : { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
            const name = (el: Element) =>
              [el.tagName.toLowerCase(), ...String(el.className).trim().split(/\s+/)]
                .filter(Boolean)
                .join('.');
            const notice = document.querySelector('.ts-snackbar.is-on, .pt-toast.is-on');
            let cover: string | null = null;
            if (h1 && r) {
              for (const plate of document.querySelectorAll('.pt-float.is-on')) {
                const p = plate.getBoundingClientRect();
                const meets =
                  p.width > 0 && p.x < r.right && r.x < p.right && p.y < r.bottom && r.y < p.bottom;
                if (meets) cover = name(plate);
              }
              const line = Math.min(r.height, 24) / 2;
              for (const [x, y] of [
                [r.x + r.width / 2, r.y + r.height / 2],
                [r.x + 4, r.y + line],
                [r.right - 4, r.y + line],
              ] as const) {
                if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
                const hit = document.elementFromPoint(x, y);
                if (hit && hit !== h1 && !h1.contains(hit) && !hit.contains(h1)) cover = name(hit);
              }
            }
            return { hint: notice ? name(notice) : null, cover, h1: h1Box };
          });
        let facts: Facts = await read();
        const t0 = Date.now();
        while (Date.now() - t0 < 6_000 && facts.hint === null && facts.cover === null) {
          await page.waitForTimeout(100);
          facts = await read();
        }
        readings.push(`${theme} ${width}: ${JSON.stringify(facts)}`);
        expect(facts.h1, `the book's title draws (${theme} ${width})`).not.toBeNull();
        expect(facts.hint, `no hint on the first visit (${theme} ${width})`).toBeNull();
        expect(facts.cover, `nothing covers the title (${theme} ${width})`).toBeNull();
      }
    test.info().annotations.push({ type: 'hint and title', description: readings.join(' | ') });
  });

  /* item 5: /decks draws ruled rows, and the trash one click away drew boxed cards with framed
     Restore and Delete forever */
  row('decks.trash.ruled-rows', async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, scratch } = await contextAt(browser, 1440, 900);
    const deck = await newDeck(page, scratch, 'Ruled trash row');
    await openEditor(page, deck);
    await page.keyboard.press('Escape');
    await menuPath(page, 'file', 'file.moveToTrash');
    await page.waitForURL(/\/decks/, { timeout: 20_000 });
    const readings: string[] = [];
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width < 720 ? 844 : 900 });
      await page.goto('/decks/trash');
      await page.waitForSelector('.ts-trash-page[data-hydrated]', { timeout: 30_000 });
      await ctl(page, `trash.card.${deck}`).waitFor({ timeout: 30_000 });
      const facts = await page.evaluate((id) => {
        const row = document.querySelector(`[data-control="trash.card.${id}"]`);
        /* the sides that draw a line: a frame is a line on the top, the left or the right (the
           ruled row's own line is its bottom, read as the rule) */
        const frame = (el: Element | null, sides = ['Top', 'Right', 'Bottom', 'Left']) => {
          if (!el) return null;
          const s = getComputedStyle(el);
          return sides
            .map((side) => {
              const w = s.getPropertyValue(`border-${side.toLowerCase()}-width`);
              const c = s.getPropertyValue(`border-${side.toLowerCase()}-color`);
              return parseFloat(w) > 0 && !/rgba\([^)]*,\s*0\)|transparent/.test(c) ? side : '';
            })
            .filter(Boolean);
        };
        const button = (control: string) => {
          const el = document.querySelector(`[data-control="${control}"]`);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { h: Math.round(r.height), right: r.right, framed: frame(el) };
        };
        const thumb = row?.querySelector('.ts-row-thumb')?.getBoundingClientRect();
        /* the title's room: the label beside the thumbnail, whatever the title's length */
        const titleText = row?.querySelector('.ts-row-label')?.getBoundingClientRect();
        return {
          tag: row?.tagName ?? null,
          inRows: Boolean(row?.closest('table.ts-rows')),
          cards: document.querySelectorAll('.ts-trash-page .ts-hm-card').length,
          rails: Boolean(document.querySelector('.ts-trash-page .ts-rails')),
          rowFrame: frame(row, ['Top', 'Right', 'Left']),
          rule:
            row === null
              ? null
              : `${Math.max(
                  parseFloat(getComputedStyle(row).borderBottomWidth),
                  parseFloat(getComputedStyle(row.querySelector('td') ?? row).borderBottomWidth),
                )}px`,
          thumb: thumb ? [Math.round(thumb.width), Math.round(thumb.height)] : null,
          titleWidth: titleText ? Math.round(titleText.width) : null,
          restore: button(`trash.restore.${id}`),
          remove: button(`trash.delete.${id}`),
          back: button('trash.back'),
          empty: button('trash.empty'),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      }, deck);
      readings.push(`${width}: ${JSON.stringify(facts)}`);
      expect(facts.inRows, `the deck is a ruled row of the rows table at ${width}`).toBe(true);
      expect(facts.cards, 'no boxed card').toBe(0);
      expect(facts.rails, 'the page draws no rails').toBe(false);
      expect(facts.tag, 'a table row').toBe('TR');
      expect(facts.rule, 'the row owns its 1 px rule').toBe('1px');
      expect(facts.rowFrame, 'the row draws no frame').toEqual([]);
      expect(facts.thumb, 'the 64 by 36 framed thumbnail').toEqual([64, 36]);
      for (const [name, b] of [
        ['Restore', facts.restore],
        ['Delete forever', facts.remove],
        ['Recent presentations', facts.back],
        ['Empty trash', facts.empty],
      ] as const) {
        expect(b, `${name} is drawn`).not.toBeNull();
        expect(b!.framed, `${name} is a text button without a frame at ${width}`).toEqual([]);
        expect(b!.right, `${name} is inside the viewport at ${width}`).toBeLessThanOrEqual(width);
      }
      expect(facts.restore!.h, 'Restore is 32 px').toBe(32);
      expect(facts.remove!.h, 'Delete forever is 32 px').toBe(32);
      expect(facts.titleWidth ?? 0, 'the title keeps room to read').toBeGreaterThanOrEqual(96);
      expect(facts.overflow, 'nothing crosses the viewport').toBeLessThanOrEqual(0);
    }
    test.info().annotations.push({ type: 'trash rows', description: readings.join(' | ') });
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  return declared;
}
