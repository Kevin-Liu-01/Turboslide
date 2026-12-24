// The toolkit of the core walk (docs/FOCUS.md 6.1; the drivers lane of the focus round). The walk
// probe in --core mode hands this module its page helpers and this module adds the three things
// 6.1 asks for: a `step()` that carries a matrix row id as its tag and writes it as `id` in the
// JSON row, a `setup()` whose failure turns every later tagged step of its section into a not
// driven row with the reason "setup failed: <step>", and the per row aggregation (a row with
// several checks passes only when every check passes). Nothing here judges the run; the runner
// (index.mjs) reads the aggregated results through `shipVerdict` over `probeRows()`.
//
// Every helper that drives the product is the probe's own, bound to the one page of the walk so
// an area module reads `t.press('Escape')` instead of `press(page, 'Escape')`. The extra helpers
// at the end (the context menu, the snackbar, the sheet points, the insert tools, the object
// selection, the window API setup writes) are shared by the area modules under ./areas/. The
// return round (docs/archive/rounds/RETURN.md 4.4, section 5) added the pixel reader of audit-chrome.mjs (the PNG
// decoder, the runs along a column or a row, the nine seams and the split button's seam), the
// Advanced tools switch helpers (a parked row is reached with the switch on and the switch is put
// back), the appearance reads and the screenshot as bytes. The product round (docs/archive/rounds/PRODUCT.md
// section 8) added the not built reading (a row of a control a lane has not landed is not driven
// with the control's id, never failed and never passed), the agent surface calls (the actions
// API with the deployment's bearer read from ~/.config/turboslide/hosts.json or TURBOSLIDE_TOKEN,
// never printed; none on localhost, whose surface is open to the checkout holder), the tooltip
// read, the sheet's custom properties and a zip reader for the export rows. The objects round
// (docs/archive/rounds/OBJECTS.md 2.6, 6.1) added the frame capture (`frameFacts`, `captureDrag` and the sheet
// and handle drags over it: a drag in steps with the object's own box on the sheet and the ring's
// box read after every step, in sheet px) and the pure frame comparison exported at the end
// (`compareFrame`, `boxCorners`, `cornersDistance`, `readoutsOf`), which the gestures area's
// rows read at the tenth step of a 12 step drag. The polish round (docs/archive/rounds/POLISH.md 5.1) added the
// pixel and box reads (`pixelAt`, `sampleBox`, `boxesOf`, `boxIntersects`, `boxInside`,
// `boxGap`), so a row is judged from what the frame draws.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { inflateRawSync, inflateSync } from 'node:zlib';

import { chooseOption } from '../../../apps/studio/e2e/choose-option.ts';
import { parseColor as drawnColor } from '../../../apps/studio/e2e/core/drawn-color.ts';

/** Thrown by `setup()` on a failed setup step; `section()` turns it into the not driven cascade. */
export class SetupFailed extends Error {
  constructor(stepName) {
    super(`setup failed: ${stepName}`);
    this.stepName = stepName;
  }
}

/**
 * The open right click menu. A closed menu leaves an inert copy of itself with its classes while
 * its exit fades (`data-exiting`, packages/chrome/src/Layer.ts); the copy is never the open menu.
 */
const CONTEXT_MENU = '.ts-context-menu:not([data-exiting])';

/** The probe helpers whose first argument is the page. */
const PAGE_FIRST = [
  'typeHuman',
  'press',
  'moveHuman',
  'drag',
  'clickAt',
  'dblclickAt',
  'invoke',
  'state',
  'editorReady',
  'settled',
  'waitRevision',
  'activeSlide',
  'gotoSlide',
  'slideJson',
  'objectsOf',
  'blockOf',
  'slideOrder',
  'kOf',
  'rectOf',
  'readout',
  'chip',
  'editing',
  'activeDesc',
  'staleWords',
  'runInfo',
  'wordRect',
  'selectionText',
  'wrapFactsOf',
  'caretFacts',
  'placementOf',
  'runs',
  'boxOf',
  'handleRect',
  'handleControls',
  'ctl',
  'openMenu',
  'hoverRow',
  'clickRow',
  'clickControl',
  'has',
  'closeMenus',
  'clearAll',
];

/**
 * Builds the toolkit over the probe's helpers (`lib`), the page and the run's report sink.
 * `report` is `{ rows, results, consoleErrors, shots }` owned by the runner.
 */
export function createToolkit({ page, context, browser, BASE, headers, lib, report, options }) {
  const t = { page, context, browser, BASE, headers, options, consoleErrors: report.consoleErrors };
  for (const [name, fn] of Object.entries(lib)) {
    t[name] = PAGE_FIRST.includes(name) ? (...args) => fn(page, ...args) : fn;
  }
  const { sleep, rand } = lib;
  /* an error notice stays until it is dismissed or replaced (docs/REBUILD.md G7), where the old
     toast left after its hold: a row that starts from a clear editor closes one an earlier row
     left, through its Dismiss, so the row's own notice is the one it reads */
  const dismissStandingError = async () => {
    const dismissed = await page.evaluate(() => {
      const x = document.querySelector(
        '[data-control="snackbar"][data-tone="error"] [data-control="snackbar.dismiss"]',
      );
      if (!(x instanceof HTMLElement)) return false;
      x.click();
      return true;
    });
    if (dismissed) await sleep(150);
  };
  const clearAllBase = t.clearAll;
  t.clearAll = async (...args) => {
    await clearAllBase(...args);
    await dismissStandingError();
  };
  /* the first Share on a browser with no display name asks for one once (docs/archive/rounds/PRODUCT.md section
     2 rank 4; build/b1.md R5): a click on share.open passes the prompt with Skip, so every share
     row reads the dialog it asked for */
  const clickControlBase = t.clickControl;
  t.clickControl = async (control, ...rest) => {
    const out = await clickControlBase(control, ...rest);
    if (control === 'share.open') {
      const skip = page.locator('[data-control="dialog.namePrompt.skip"]').first();
      const there = await skip
        .waitFor({ timeout: 1500 })
        .then(() => true)
        .catch(() => false);
      if (there) {
        await skip.click({ timeout: 2000 }).catch(() => undefined);
        await sleep(300);
      }
    }
    return out;
  };
  /**
   * A window API call bounded in time (VERIFICATION.md pass 2 F-stall, F-asset-add-intermittent):
   * `page.evaluate` has no timeout, and an `asset.add` that never answered on the enforce preview
   * held the walk for nine and a half minutes. A call that has not answered within `ms` throws,
   * so the step fails with the action's name and the walk goes on; the call itself keeps running
   * in the page and its late answer is not read.
   */
  t.INVOKE_TIMEOUT_MS = Number(process.env.TURBOSLIDE_WALK_INVOKE_TIMEOUT_MS) || 60_000;
  /**
   * A second page of the walk's own context (a viewer read beside the editor), announced to the
   * walk's popup handler first so it is kept and not closed as a popup (index.mjs); the caller
   * closes it. The walk's one page rule stands: the page is read and closed inside one step.
   */
  t.newPage = async () => {
    options?.expectPage?.();
    return context.newPage();
  };
  /**
   * Chooses an option of the shared dropdown `control` the way a person does, through the one e2e
   * helper (apps/studio/e2e/choose-option.ts; docs/DROPDOWNS.md 5.3): a click on the trigger, a
   * click on the row whose data-value is `choice` (or whose label is `choice.label`), the list
   * closed. On the editor it then waits for the deck to settle and returns the state; on a page
   * with no window API (/print, /decks) it returns null.
   */
  t.chooseOption = async (control, choice) => {
    await chooseOption(page, control, choice);
    const editor = await page.evaluate(() => Boolean(window.turboslide?.studio)).catch(() => false);
    return editor ? t.settled() : null;
  };
  /** The section running (`{ name, ids, driven }`) and the step running, for the stall record. */
  let current = null;
  let activeStep = null;
  /**
   * The driver's own test of the stall cascade, never set in a run that counts:
   * `TURBOSLIDE_WALK_FAKE_STALL=<action>[@<area>]` makes the first matching window API call hang
   * to its bound, the way the enforce preview's ops route did (C2-F24), so the not driven cascade,
   * the fresh deck and the `decks.save.acknowledged` row can be driven on a dev server in minutes
   * (with `TURBOSLIDE_WALK_INVOKE_TIMEOUT_MS` shortening the bound). The run's JSON records it.
   */
  t.fakeStall = process.env.TURBOSLIDE_WALK_FAKE_STALL ?? null;
  let fakeStalled = false;
  /**
   * Every window API call of the walk that did not answer within its bound, in order: the
   * action, the bound, the time, the deck, the area and the step it served (VERIFICATION.md
   * C2-F24, the stall). The runner reads the list after each area to give the next area a fresh
   * deck, and at the end to judge `decks.save.acknowledged`, the product row the stall fails.
   */
  t.stalls = [];
  /**
   * The prompts the walk closed on its own (docs/archive/rounds/PEOPLE.md 6.1): the name prompt of the first
   * edit, recorded once with the deck, the area and the step it interrupted, so the people row
   * that claims it fires can read the record after the decks area typed the walk's title.
   */
  t.prompts = { namePrompt: null };
  t.invoke = (action, input = {}, ms = t.INVOKE_TIMEOUT_MS) => {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => {
        t.stalls.push({
          action,
          ms,
          at: new Date().toISOString(),
          deck: t.deck?.id ?? null,
          area: current?.name ?? null,
          step: activeStep,
        });
        reject(new Error(`window API ${action} did not answer within ${ms / 1000} s`));
      }, ms);
    });
    const [fakeAction, fakeArea] = t.fakeStall?.split('@') ?? [];
    let call;
    if (
      !fakeStalled &&
      fakeAction !== undefined &&
      action === fakeAction &&
      (!fakeArea || current?.name === fakeArea)
    ) {
      fakeStalled = true;
      console.log(
        `       fake stall: ${action} in ${current?.name ?? 'no area'} hangs to its bound (TURBOSLIDE_WALK_FAKE_STALL)`,
      );
      call = new Promise(() => undefined);
    } else call = lib.invoke(page, action, input);
    return Promise.race([call, late]).finally(() => clearTimeout(timer));
  };

  // ---------------------------------------------------------------------------------------------
  // the table: tagged steps, setup steps, sections

  const record = (id, name, expected, observed, ok, ms) => {
    const row = {
      n: report.rows.length + 1,
      ...(id === null ? {} : { id }),
      step: name,
      expected,
      observed: String(observed),
      ok,
      ...(ms === undefined ? {} : { ms }),
    };
    report.rows.push(row);
    if (id !== null) {
      const entry = report.results.get(id) ?? { steps: [], failed: 0, notDriven: 0, passed: 0 };
      entry.steps.push(row.n);
      if (ok === true) entry.passed += 1;
      else if (ok === false) {
        entry.failed += 1;
        entry.reason ??= `${name}: ${row.observed}`;
      } else {
        entry.notDriven += 1;
        entry.reason ??= row.observed.replace(/^not driven: /, '');
      }
      report.results.set(id, entry);
      current?.driven.add(id);
    }
    const tag = ok === true ? 'ok  ' : ok === false ? 'FAIL' : 'n/d ';
    console.log(
      `${tag} ${String(row.n).padStart(3)} ${id === null ? '' : `[${id}] `}${name}\n       expected: ${expected}\n       observed: ${row.observed}`,
    );
    return row;
  };
  /**
   * A tagged step proves the matrix row `id` (null for a setup observation recorded without the
   * cascade). `fn` returns `{ ok, observed }`; ok null means the step could not be driven and
   * `observed` is the reason. An exception is a failed row, never the end of the walk.
   */
  t.step = async (id, name, expected, fn) => {
    if (id !== null && !report.isProbeId(id))
      throw new RangeError(`${name}: ${id} is not a probe --core row of the matrix`);
    const started = Date.now();
    activeStep = name;
    try {
      await t.dismissPrompts();
      const r = await fn();
      const observed =
        r.ok === null ? `not driven: ${r.observed ?? 'no reason given'}` : (r.observed ?? '');
      const row = record(id, name, expected, observed, r.ok, Date.now() - started);
      if (r.ok === false) await t.recover(row, false);
      return r;
    } catch (error) {
      const row = record(
        id,
        name,
        expected,
        `error: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
        false,
        Date.now() - started,
      );
      await t.recover(row, true);
      return { ok: false, observed: 'error', error };
    } finally {
      activeStep = null;
    }
  };
  /** Records a row from a reading the runner made outside a step (the stall row at the end). */
  t.recordRow = (id, name, expected, observed, ok) => record(id, name, expected, observed, ok);
  /**
   * After a failed step, the page is put back where the next row expects it (VERIFICATION.md
   * F7: a `menuPath` that timed out on a submenu left the Format menu open, no later step closed
   * it, and every row after it read an empty page). A menu or a right click menu the step left
   * open is closed with Escape; a step that threw also closes a dialog or a text session it
   * left open, since its own flow never reached the point where it would have. A judged failure
   * (`ok: false`) keeps its selection: the step closed what it opened and a later check of the
   * same row may still need the object. With `--shots` the failed state is captured first.
   */
  t.recover = async (row, threw) => {
    await t.shot(`${String(row.n).padStart(3, '0')}-${row.id ?? 'setup'}-failed`);
    const state = await t.surfaceClear({ dialogs: threw, session: threw });
    if (state.menus > 0 || state.dialogs > 0 || state.popovers > 0)
      console.log(
        `       recover: still open after the sweep: menus ${state.menus}, dialogs ${state.dialogs}, popovers ${state.popovers}`,
      );
    await t.recoverSave(row);
  };
  /**
   * The save state after a failed step (the cycle 2 walk of 22:01Z: five Format menu rows and
   * the layout runs failed in a row while the title row read "Couldn't save, retrying" and a
   * reject card "A change was not applied: /sections/0/slideIds/1: No slide file for blank-1"
   * stood over the stage; VERIFICATION.md pass 2's F-text-state read the same stretch). The save
   * words and the card's sentence are printed under the failed row; the card is dismissed; and
   * when the save is still stuck after 5 s the editor is loaded again at its address, so the rows
   * after the failed one judge their own interaction and not the refused write, which the ledger
   * then names as the mechanism of the failed row.
   */
  t.recoverSave = async (row) => {
    const read = () =>
      page
        .evaluate(() => {
          const words =
            document.querySelector('[data-control="deck.saveState"]')?.textContent?.trim() ?? null;
          const card = document.querySelector(
            '[data-control^="conflict."], .ts-conflict, .ts-reject-card',
          );
          const root =
            card?.closest('[role="dialog"], [role="alert"], .ts-conflict, .ts-chrome') ?? card;
          return { words, reject: root?.textContent?.trim().slice(0, 240) ?? null };
        })
        .catch(() => ({ words: null, reject: null }));
    let facts = await read();
    if (facts.reject === null && !/Couldn't save|retrying|Not saved/.test(facts.words ?? ''))
      return;
    console.log(
      `       recover: save words "${facts.words ?? 'none'}"; reject card ${facts.reject ? `"${facts.reject}"` : 'none'}`,
    );
    if (facts.reject !== null) {
      /* the card's Dismiss is `conflict.discard` (EditorRoot.tsx, `controller.dismissReject`) */
      const dismiss = page
        .locator('[data-control="conflict.discard"], button:has-text("Dismiss")')
        .first();
      if ((await dismiss.count()) > 0)
        await dismiss.click({ timeout: 2000 }).catch(() => undefined);
      await sleep(300);
    }
    const until = Date.now() + 5000;
    while (Date.now() < until && /Couldn't save|retrying/.test((await read()).words ?? ''))
      await sleep(500);
    facts = await read();
    if (/Couldn't save|retrying/.test(facts.words ?? '')) {
      const address = page.url();
      console.log(
        `       recover: the save is stuck ("${facts.words}"); loading ${address.replace(BASE, '')} again`,
      );
      await t.reloadTo(address).catch(() => undefined);
      await t.settled();
      row.observed = `${row.observed}; the save was stuck after this step ("${facts.words}"${facts.reject ? `, reject card "${facts.reject.slice(0, 120)}"` : ''}) and the editor was loaded again`;
    }
  };
  /**
   * The two prompts the product raises on its own over a long session, closed before a step so
   * they never take the step's keys or its drag: the anonymous principal's name prompt ("How
   * should others see you?", `dialog.namePrompt`; the cycle 2 walk of 21:38Z lost its paste and
   * its 200 percent readout drag to it) is closed by its X, and the recovered writes plate
   * ("N unsaved changes from this browser", `sync.persisted`, drawn after a reload with a pending
   * write) is applied, since the writes are this walk's own. Both are printed to the log.
   */
  t.dismissPrompts = async () => {
    const seen = await page
      .evaluate(() => {
        const visible = (sel) => {
          const el = document.querySelector(sel);
          return el !== null && el.getClientRects().length > 0;
        };
        return {
          namePrompt: visible('[data-control="dialog.namePrompt"]'),
          persisted: visible('[data-control="sync.persisted"]'),
        };
      })
      .catch(() => ({ namePrompt: false, persisted: false }));
    if (seen.namePrompt) {
      /* the dismissal must not move the stage: on the cycle 2 merge gate the prompt closed
         inside the first title row, the focused filmstrip card (the slide the slides area had
         just added) took the key and the title battery ran on that slide (21 rows), so the
         active slide is read before and put back after (the integrator, for b4) */
      const before = await t.activeSlide().catch(() => null);
      const close = page.locator('[data-control="dialog.namePrompt.close"]').first();
      const skip = page.locator('[data-control="dialog.namePrompt.skip"]').first();
      if ((await close.count()) > 0) await close.click({ timeout: 2000 }).catch(() => undefined);
      else if ((await skip.count()) > 0) await skip.click({ timeout: 2000 }).catch(() => undefined);
      else await t.press('Escape').catch(() => undefined);
      await sleep(200);
      /* the prompt fired on the first edit (SPEC-3 0.18): recorded for the people row
         `people.own-chip-follows-name` (docs/archive/rounds/PEOPLE.md 6.1), which reads it after the walk's
         title was typed in the decks area and never sees the prompt itself */
      t.prompts.namePrompt ??= {
        at: new Date().toISOString(),
        deck: t.deck?.id ?? null,
        area: current?.name ?? null,
        step: activeStep,
      };
      console.log('       prompt: the name prompt was closed before the step');
      const after = await t.activeSlide().catch(() => null);
      if (before !== null && after !== before) {
        console.log(`       prompt: the stage moved to ${after}; back to ${before}`);
        await t.clickCard(before).catch(() => undefined);
        await sleep(200);
      }
    }
    if (seen.persisted) {
      const words = await t.textOf('sync.persisted');
      await page
        .locator('[data-control="sync.persisted.apply"]')
        .first()
        .click({ timeout: 2000 })
        .catch(() => undefined);
      await sleep(300);
      console.log(`       prompt: "${words}" was applied before the step`);
    }
    return seen;
  };
  /**
   * What the chrome has open over the stage: menubar menus and right click menus, modal dialogs,
   * pickers and popovers, the Format options panel, and whether a text session is live.
   */
  t.surfaceState = () =>
    page
      .evaluate(() => {
        const visible = (el) => el.getClientRects().length > 0;
        return {
          menus: [
            ...document.querySelectorAll('[id^="ts-menu-"], .ts-context-menu:not([data-exiting])'),
          ].filter(visible).length,
          dialogs: [...document.querySelectorAll('.ts-dialog-scrim [role="dialog"]')].filter(
            visible,
          ).length,
          popovers: [
            ...document.querySelectorAll(
              '.ts-picker, [data-control$=".plate"], .ts-popover, [data-control="run.link.href"]',
            ),
          ].filter(visible).length,
          panel: document.querySelector('[data-control="panel.formatOptions"]') !== null,
          editing: document.querySelector('.ts-stagewrap.ts-editor[data-editing]') !== null,
        };
      })
      .catch(() => ({ menus: 0, dialogs: 0, popovers: 0, panel: false, editing: false }));
  /**
   * Puts the chrome back to the bare stage the next row expects (VERIFICATION.md pass 2
   * F-text-state: fourteen text rows failed in a row after a submenu miss, their double clicks
   * and right clicks landing on what the failed row left open). Menus, pickers and popovers are
   * closed with Escape; a menu that survives three Escapes is closed by a click on the workspace
   * outside the sheet; a modal dialog is closed by its Done or close control when asked, since a
   * dialog whose focus fell to the body ignores Escape (b3 R19, b4 FR1); a text session is ended
   * with Escape when asked. Returns the state after the sweep.
   */
  t.surfaceClear = async ({ dialogs = false, session = false } = {}) => {
    let state = await t.surfaceState();
    for (let i = 0; i < 3 && (state.menus > 0 || state.popovers > 0); i += 1) {
      await t.press('Escape').catch(() => undefined);
      await sleep(150);
      state = await t.surfaceState();
    }
    if (state.menus > 0) {
      const stage = await t.rectOf('.ts-stagewrap');
      if (stage) await page.mouse.click(stage.x + 8, stage.y + stage.h - 8).catch(() => undefined);
      await sleep(200);
      state = await t.surfaceState();
    }
    if (dialogs && state.dialogs > 0) {
      for (let i = 0; i < 3 && state.dialogs > 0; i += 1) {
        const closer = page
          .locator(
            '.ts-dialog-scrim [role="dialog"] [data-control$=".done"], .ts-dialog-scrim [role="dialog"] [data-control$=".close"], .ts-dialog-scrim [role="dialog"] [data-control$=".cancel"]',
          )
          .last();
        if ((await closer.count()) > 0)
          await closer.click({ timeout: 2000 }).catch(() => undefined);
        else await t.press('Escape').catch(() => undefined);
        await sleep(200);
        state = await t.surfaceState();
      }
    }
    if (session && state.editing) {
      await t.press('Escape').catch(() => undefined);
      await sleep(150);
      state = await t.surfaceState();
    }
    return state;
  };
  /** A setup step: untagged; a failure ends the section and cascades (6.1). Returns fn's result. */
  t.setup = async (name, expected, fn) => {
    const r = await t.step(null, `setup: ${name}`, expected, fn);
    if (r.ok !== true) throw new SetupFailed(name);
    return r;
  };
  /** Records a row the walk could not drive, with the reason. */
  t.skipRow = (id, name, expected, why) => record(id, name, expected, `not driven: ${why}`, null);
  /**
   * Runs an area's steps; `ids` are the rows the area declares. A `SetupFailed` inside marks every
   * declared row not yet recorded as not driven with "setup failed: <step>"; another exception is
   * recorded as a failed untagged row and the remaining rows are not driven with its message.
   */
  t.section = async (name, ids, fn) => {
    current = { name, ids, driven: new Set() };
    console.log(`\n==== ${name} (${ids.length} rows)`);
    try {
      await fn();
    } catch (error) {
      const reason =
        error instanceof SetupFailed
          ? error.message
          : `the ${name} section stopped: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
      if (!(error instanceof SetupFailed))
        record(
          null,
          `the ${name} section ran to completion`,
          'no exception outside a step',
          reason,
          false,
        );
      for (const id of ids)
        if (!current.driven.has(id))
          record(id, `${name}: ${id}`, 'driven', `not driven: ${reason}`, null);
    } finally {
      current = null;
    }
  };
  t.shot = async (name) => {
    if (!report.shots) return;
    await page.screenshot({ path: `${report.shots}/${name}.png` }).catch(() => undefined);
  };

  // ---------------------------------------------------------------------------------------------
  // reading the product

  /** The text of a control, or null. */
  t.textOf = (control) =>
    page.evaluate(
      (c) => document.querySelector(`[data-control="${c}"]`)?.textContent?.trim() ?? null,
      control,
    );
  /** The value of an input control, or null. */
  t.valueOf = (control) =>
    page.evaluate((c) => {
      const el = document.querySelector(`[data-control="${c}"]`);
      if (!el) return null;
      return 'value' in el ? String(el.value) : (el.textContent?.trim() ?? null);
    }, control);
  /** True while the control is in the DOM and visible. */
  t.visible = (control) => t.has(`[data-control="${control}"]`);
  t.waitControl = (control, timeout = 8000) =>
    page.locator(`[data-control="${control}"]`).first().waitFor({ timeout });
  t.waitGone = async (selector, timeout = 8000) => {
    await page
      .locator(selector)
      .first()
      .waitFor({ state: 'hidden', timeout })
      .catch(() => undefined);
    return !(await t.has(selector));
  };
  t.attr = (selector, name) =>
    page.evaluate(([s, n]) => document.querySelector(s)?.getAttribute(n) ?? null, [selector, name]);
  t.count = (selector) => page.locator(selector).count();
  t.docTitle = () => page.title();
  /**
   * A real reload of an editor address: the page leaves the document first (about:blank), so a
   * change of the hash alone is never a same document navigation the app handles without a load.
   */
  t.reloadTo = async (url) => {
    await page.goto('about:blank');
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await t.editorReady();
  };
  /** The sheet footer's counter, "NN / NN", as `{ n, total }` or null. */
  t.counter = () =>
    page.evaluate(() => {
      const el = document.querySelector(
        '.ts-stagewrap .counter, [data-control="view.count"], .counter',
      );
      const text = el?.getAttribute('aria-label') ?? el?.textContent ?? '';
      const m = /(\d+)\s*(?:\/|of)\s*(\d+)/.exec(text);
      return m ? { n: Number(m[1]), total: Number(m[2]), text: text.trim() } : null;
    });
  /**
   * Turns the deck's slide numbers on through `brand.set` when the stage draws none. A deck from
   * /new is Simple, which draws no counter (docs/DESIGN.md 7.2; before the design round, Blank's
   * kit turned it off, docs/NEXT.md 4.1.3 item 23), and the rows that read the counter need one.
   * Answers what it found and what it did.
   */
  t.counterOn = async () => {
    const drawn = await page.evaluate(() => {
      const el = document.querySelector('.ts-stagewrap.ts-editor .counter');
      return el !== null && el.getClientRects().length > 0 && (el.textContent ?? '').trim() !== '';
    });
    if (drawn) return 'the stage draws the counter already';
    const s = await t.settled();
    await t.invoke('brand.set', { path: '/counter/show', value: true, baseRevision: s.revision });
    await t.settled();
    const c = await t.pollUntil(t.counter, (x) => x !== null, 5000).catch(() => null);
    return c === null ? 'turned on; no counter drawn within 5 s' : `turned on; reads "${c.text}"`;
  };
  t.saveWords = () => t.textOf('deck.saveState');
  t.deckName = async () =>
    (await t.invoke('deck.info')).title ?? (await t.invoke('deck.info')).name;
  t.url = () => page.url().replace(BASE, '');
  t.hash = () => page.evaluate(() => location.hash);
  /** The snackbar text (outside the overlay), or null. */
  t.snackbar = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll('[data-control="snackbar"], .ts-snackbar')]
          .filter((el) => el.closest('.ts-overlay') === null && el.textContent?.trim())
          .map((el) => el.textContent?.trim() ?? '')
          .join(' | ') || null,
    );
  /** Polls the snackbar for up to `ms`; the first non empty text. */
  t.snackbarWithin = (ms = 4000) => t.pollUntil(t.snackbar, (s) => s !== null, ms, 150);
  /** The visible menu rows of a menu root selector, by row id. */
  t.rowsUnder = (rootSelector) =>
    page.evaluate(
      (root) =>
        [...document.querySelectorAll(`${root} [data-control^="menu."]`)]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => ({
            id: el.getAttribute('data-control').replace(/^menu\./, ''),
            label: el.textContent?.trim() ?? '',
            disabled: el.getAttribute('aria-disabled') === 'true',
            checked: el.getAttribute('aria-checked'),
          })),
      rootSelector,
    );
  /** The rows of an open menubar menu. */
  t.menuRows = (menuId) => t.rowsUnder(`#ts-menu-${menuId}`);
  /** The rows of the open right click menu. */
  t.contextRows = () => t.rowsUnder(CONTEXT_MENU);
  /** Right clicks at a point and waits for the context menu. */
  t.rightClickAt = async (x, y) => {
    await t.moveHuman({ x: x - 30, y: y - 20 }, { x, y }, 6);
    await sleep(rand(40, 90));
    await page.mouse.click(x, y, { button: 'right' });
    await page
      .locator(CONTEXT_MENU)
      .first()
      .waitFor({ timeout: 6000 })
      .catch(() => undefined);
    await sleep(rand(200, 350));
    return t.has(CONTEXT_MENU);
  };
  /** Clicks a row of the open right click menu. */
  t.clickContextRow = async (rowId) => {
    const row = page.locator(`.ts-context-menu [data-control="menu.${rowId}"]`).first();
    const r = await row.boundingBox();
    if (!r) throw new Error(`no context row ${rowId}`);
    await t.clickAt(r.x + r.width / 2, r.y + r.height / 2);
  };
  /** Hovers a row of the open right click menu so its submenu opens. */
  t.hoverContextRow = async (rowId, waitFor) => {
    const row = page.locator(`.ts-context-menu [data-control="menu.${rowId}"]`).first();
    const r = await row.boundingBox();
    if (!r) throw new Error(`no context row ${rowId}`);
    await t.moveHuman(
      { x: r.x - 20, y: r.y + r.height / 2 },
      { x: r.x + r.width / 2, y: r.y + r.height / 2 },
      6,
    );
    await sleep(rand(300, 450));
    if (waitFor) await page.locator(waitFor).first().waitFor({ timeout: 6000 });
  };
  /**
   * Opens a menubar menu, hovers the parents and clicks the last row; closes the menus after. A
   * submenu that has not opened 6 s after the hover is hovered once more from the row's own left
   * edge (a person moves the pointer again); the row fails when the second hover shows nothing.
   */
  t.menuPath = async (menuId, ...rowIds) => {
    await t.surfaceClear();
    await t.openMenu(menuId);
    for (let i = 0; i < rowIds.length - 1; i += 1) {
      const child = `[data-control="menu.${rowIds[i + 1]}"], [data-control="${rowIds[i + 1]}"]`;
      try {
        await t.hoverRow(rowIds[i], child);
      } catch (error) {
        if (!/Timeout/.test(String(error))) throw error;
        const r = await page.locator(`[data-control="menu.${rowIds[i]}"]`).first().boundingBox();
        if (!r) throw error;
        await t.moveHuman(
          { x: r.x + 6, y: r.y + r.height / 2 },
          { x: r.x + r.width / 2, y: r.y + r.height / 2 },
          6,
        );
        await sleep(rand(300, 450));
        try {
          await page.locator(child).first().waitFor({ timeout: 6000 });
        } catch (second) {
          /* a click on a submenu row opens it too (Menu.tsx `activate`): the third and last
             try a person makes when the hover shows nothing */
          await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
          await sleep(rand(300, 450));
          await page
            .locator(child)
            .first()
            .waitFor({ timeout: 4000 })
            .catch(() => {
              throw second;
            });
        }
      }
    }
    // the last element is a menu row, or a plate cell a dynamic submenu draws (the layout tiles
    // `layout.apply.<id>`, the preset cells) named by its own control
    const last = rowIds[rowIds.length - 1];
    if (await t.has(`[data-control="menu.${last}"]`)) await t.clickRow(last);
    else await t.clickControl(last);
    await sleep(rand(250, 400));
  };
  /** Clicks a toolbar tail control, through the More menu when the tail folded it away. */
  t.tailControl = async (control) => {
    /* the panel opens by itself on a wide window, where its button would close it */
    if (control === 'toolbar.formatOptions' && (await t.visible('panel.formatOptions')))
      return control;
    if (await t.visible(control)) {
      await t.clickControl(control);
      return control;
    }
    await t.clickControl('toolbar.more');
    await page.locator('#ts-menu-toolbar-more').waitFor({ timeout: 5000 });
    await t.clickControl(`toolbar.more.${control}`);
    return `toolbar.more.${control}`;
  };
  /**
   * Clicks a layout tile of the open plate (`layout.<purpose>.<layout>`), opening the GT layouts
   * disclosure row first when the tile sits behind it (docs/archive/rounds/PRODUCT.md 3.4, section 2 rank 24: the
   * ten GT layouts are a collapsed group under Google's eleven, remembered per browser).
   */
  t.pickLayout = async (control) => {
    if (!(await t.visible(control))) {
      const gt = `${control.replace(/\.[^.]+$/, '')}.gt`;
      const row = page.locator(`[data-control="${gt}"]`).first();
      if ((await row.count()) > 0 && (await row.getAttribute('aria-expanded')) !== 'true') {
        await t.clickControl(gt);
        await page
          .locator(`[data-control="${control}"]`)
          .first()
          .waitFor({ timeout: 4000 })
          .catch(() => undefined);
      }
    }
    await t.clickControl(control);
  };

  // ---------------------------------------------------------------------------------------------
  // the sheet and the objects

  const SHEET = '.ts-stagewrap.ts-editor .pt-slide:not(.is-leaving)';
  t.SHEET = SHEET;
  t.sheetRect = () => t.rectOf(SHEET);
  /** A sheet point (1600 by 900 sheet px) as a viewport point. */
  t.sheetPoint = async (sx, sy) => {
    const sheet = await t.sheetRect();
    if (!sheet) throw new Error('no sheet on the stage');
    const kk = sheet.w / 1600;
    return { x: sheet.x + sx * kk, y: sheet.y + sy * kk };
  };
  /**
   * The first object of a slide that was not there before, or null after `timeout`. `before` is
   * best `t.allBlockIds` read before the write: on a layout slide an insert or a paste converts the
   * slide and its placeholders gain a pos, so a list of positioned objects alone answers a
   * placeholder for the new object (verify-r1.md finding 13: the paste row took the heading).
   */
  t.newObjectAfter = async (slideId, before, timeout = 20_000) => {
    const objs = await t.pollUntil(
      () => t.objectsOf(slideId),
      (o) => o.some((x) => !before.includes(x.id)),
      timeout,
    );
    return objs.find((x) => !before.includes(x.id)) ?? null;
  };
  t.objectIds = async (slideId) => (await t.objectsOf(slideId)).map((o) => o.id);
  /**
   * Every block id of a slide, with or without a `pos` (b3 C2-R1): a paste onto a slide that is
   * not a canvas yet converts it in the same write, so the layout's placeholders gain a `pos` and
   * a count of positioned objects alone reads "0 -> 3" for one pasted copy; the block ids tell the
   * copy (the one new id) from the placeholders (their ids were there before).
   */
  t.allBlockIds = async (slideId) => {
    const slide = await t.slideJson(slideId);
    const ids = [];
    const walk = (node) => {
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (node && typeof node === 'object') {
        if (typeof node.id === 'string' && typeof node.type === 'string') ids.push(node.id);
        for (const v of Object.values(node)) walk(v);
      }
    };
    walk(slide);
    return [...new Set(ids)];
  };
  /**
   * The revision once it has stopped moving (b3 C2-R4, then C3-R4 for the memory tier): the
   * revision read after the last op has settled, then a read every second until `quietReads`
   * more reads agree with it, a quiet window of 3 s by default, within `ms`. A row that judges
   * "no write" is then not counting the previous row's write landing over the channel. Two reads
   * a second apart were not enough: on the memory and redis tiers the tab's revision follows the
   * checkpoint, which the room's checkpointer writes 2 s after the last op
   * (`apps/studio/src/server/checkpoint.ts` `CHECKPOINT_IDLE_MS`), so the two reads agreed before
   * the previous row's redo had landed as a revision and `images.crop.menu-escape` read that
   * checkpoint as the crop's write (VERIFICATION.md C2-F21, "revision 141 -> 142"); the blob tier
   * moves the revision on the ack and loses nothing by the longer wait. A read that moves starts
   * the window again.
   */
  t.stableRevision = async (ms = 15_000, quietReads = 3) => {
    const until = Date.now() + ms;
    let last = (await t.settled()).revision;
    let agreed = 0;
    while (Date.now() < until) {
      await sleep(1000);
      const now = (await t.state()).revision;
      if (now === last) {
        agreed += 1;
        if (agreed >= quietReads) return now;
      } else {
        last = now;
        agreed = 0;
      }
    }
    return last;
  };
  /**
   * Arms a tool through the Insert menu rows given (the last row may be a plate cell), then clicks
   * the sheet at a sheet point, or drags between two. Never throws: `{ obj, error, route }`.
   */
  t.insertByTool = async (slideId, rows, at, dragTo = null, { text = 'Text' } = {}) => {
    /* every block id, positioned or not: an insert converts a layout slide and its placeholders
       gain a pos in the same write (`t.allBlockIds`), which is not the new object */
    const before = await t.allBlockIds(slideId);
    let route = 'menu';
    try {
      await t.openMenu('insert');
      for (let i = 0; i < rows.length - 1; i += 1) {
        const next = rows[i + 1];
        await t.hoverRow(rows[i], `[data-control="menu.${next}"], [data-control="${next}"]`);
      }
      const last = rows[rows.length - 1];
      if (await t.has(`[data-control="menu.${last}"]`)) await t.clickRow(last);
      else {
        await t.clickControl(last);
        route = 'plate';
      }
      await sleep(400);
      const p = await t.sheetPoint(at.x, at.y);
      if (dragTo) {
        const q = await t.sheetPoint(dragTo.x, dragTo.y);
        await t.drag(p, q);
      } else await t.clickAt(p.x, p.y);
      const obj = await t.newObjectAfter(slideId, before);
      await sleep(300);
      if (obj && obj.type === 'text' && text !== null && (await t.editing())) {
        await t.typeHuman(text);
        await sleep(300);
      }
      return { obj, error: obj ? null : 'no new object within 20 s', route };
    } catch (error) {
      await t.closeMenus().catch(() => undefined);
      return {
        obj: null,
        error: error instanceof Error ? error.message.split('\n')[0] : String(error),
        route,
      };
    }
  };
  /**
   * The facts of the selection overlay for an object, the reading A1 rule 1 asks for: the move
   * handle and the eight resize handles of the object, the rotation handle, the ring, the chip,
   * whether a text session is live and whether the focus sits in an editable (a caret).
   */
  t.selectionFacts = async (id) => {
    const ctrls = await t.handleControls();
    const dirs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].filter((d) =>
      ctrls.includes(`handle.${id}.resize.${d}`),
    );
    const facts = await page.evaluate(() => {
      const a = document.activeElement;
      const editable =
        a instanceof HTMLElement &&
        (a.isContentEditable || a.getAttribute('contenteditable') === 'true');
      const sel = window.getSelection();
      const caretInRun =
        editable &&
        sel !== null &&
        sel.rangeCount > 0 &&
        a.contains(sel.getRangeAt(0).startContainer) &&
        a.closest('.ts-stagewrap.ts-editor .pt-slide') !== null;
      return {
        ring: document.querySelector('.ts-overlay .ts-select') !== null,
        chip: document.querySelector('.ts-overlay .ts-select-chip')?.textContent ?? null,
        editing: document.querySelector('.ts-stagewrap.ts-editor[data-editing]') !== null,
        caret: caretInRun,
      };
    });
    return {
      ...facts,
      move: ctrls.includes(`handle.${id}.move`),
      resize: dirs.length,
      rotate: ctrls.some((c) => c === `handle.${id}.rotate` || /\.rotate$/.test(c)),
      handles: ctrls,
      selected: ctrls.includes(`handle.${id}.move`),
    };
  };
  /** A short sentence of the selection facts for an observed column. */
  t.describeSelection = (f) =>
    `move handle ${f.move}; resize handles ${f.resize}; rotate ${f.rotate}; ring ${f.ring}; chip ${f.chip === null ? 'none' : `"${f.chip}"`}; session ${f.editing}; caret ${f.caret}`;
  /** The block id of a run on the stage (a placeholder's block or the text box's), or null. */
  t.blockOfRun = (run) =>
    page.evaluate((r) => {
      const el = document.querySelector(`.ts-stagewrap.ts-editor .pt-slide [data-run="${r}"]`);
      const block = el?.closest('[data-block]');
      return (
        block?.getAttribute('data-block') ??
        el?.getAttribute('data-block') ??
        el?.closest('.free')?.querySelector('[data-block]')?.getAttribute('data-block') ??
        null
      );
    }, run);
  /**
   * The one click of A1 rule 1 on an object, at the centre of its box (its text, for a text box or
   * a placeholder): the click alone, then the selection facts read 250 ms later. Nothing is
   * corrected here; the rows that assert the rule read `facts` and judge it.
   */
  t.clickSelect = async (id, point = null) => {
    let c = point;
    if (!c) {
      const b = await t.boxOf(id);
      if (!b) throw new Error(`no object ${id} on the stage`);
      c = b.inner.w > 4 && b.inner.h > 4 ? t.center(b.inner) : t.center(b.free);
    }
    await t.clickAt(c.x, c.y);
    await sleep(250);
    return { point: c, facts: await t.selectionFacts(id) };
  };
  /**
   * The drag of A1 rule 2: a pointer down at a point inside the object (its centre by default,
   * never the border or a handle), a move by `dx`, `dy` sheet px and the release, with the
   * existing move gesture's pace. Answers the object's stored position before and after and the
   * selection facts read at the far point.
   */
  t.dragInside = async (slideId, id, dx, dy, point = null) => {
    const before = (await t.blockOf(slideId, id))?.pos ?? null;
    let from = point;
    if (!from) {
      const b = await t.boxOf(id);
      if (!b) throw new Error(`no object ${id} on the stage`);
      from = b.inner.w > 4 && b.inner.h > 4 ? t.center(b.inner) : t.center(b.free);
    }
    const k = await t.kOf();
    const to = { x: from.x + dx * k, y: from.y + dy * k };
    const during = await t.drag(from, to, {
      steps: 16,
      during: async () => ({
        editing: await t.editing(),
        selection: await t.selectionText(),
        readout: await t.readout(),
      }),
    });
    await t.settled();
    const after = await t
      .pollUntil(
        async () => (await t.blockOf(slideId, id))?.pos ?? null,
        (p) => p && before && (p.x !== before.x || p.y !== before.y),
        6000,
      )
      .catch(() => null);
    return {
      before,
      after: after ?? (await t.blockOf(slideId, id))?.pos ?? null,
      during,
      from,
      to,
    };
  };
  /** Selects an object by clicking its drawing; returns the overlay's handle controls, or null. */
  t.selectObject = async (id) => {
    let b = await t.boxOf(id);
    if (!b) return null;
    let c = b.inner.w > 4 && b.inner.h > 4 ? t.center(b.inner) : t.center(b.free);
    await t.clickAt(c.x, c.y);
    let ctrls = await t.handleControls();
    const mine = () =>
      ctrls.includes(`handle.${id}.move`) || ctrls.some((x) => x.endsWith('.move'));
    if (!mine()) {
      c = t.center(b.free);
      await t.clickAt(c.x, c.y);
      ctrls = await t.handleControls();
    }
    if (!ctrls.includes(`handle.${id}.move`)) {
      await t.press('Escape');
      await sleep(200);
      ctrls = await t.handleControls();
    }
    if (!ctrls.includes(`handle.${id}.move`)) {
      b = await t.boxOf(id);
      if (!b) return null;
      c = { x: b.free.x + 4, y: b.free.y + 4 };
      await t.clickAt(c.x, c.y);
      await sleep(200);
      ctrls = await t.handleControls();
      if (!ctrls.includes(`handle.${id}.move`)) {
        await t.press('Escape');
        await sleep(200);
        ctrls = await t.handleControls();
      }
    }
    // a click that landed in the text opened a session: Escape ends it and keeps the block
    // selected, which is what a block level row (a chord, a tail button) needs
    if (mine() && (await t.editing())) {
      await t.press('Escape');
      await sleep(200);
      ctrls = await t.handleControls();
    }
    return mine() ? ctrls : null;
  };
  /**
   * Removes an object the walk made (a pasted or inserted copy) and nothing else (the Round 1
   * follow-up, lane D; verify-r1.md finding 13: the paste row read the text slide's heading as its
   * copy and its Delete removed the heading; the filmstrip paste row's Delete removed the slide).
   * Delete is pressed only while the object's own move handle is on the overlay and the focus is
   * not on the filmstrip, because Delete with the filmstrip focused removes the current slide
   * (after a paste there the copy is drawn selected and the card keeps the focus) and with another
   * object selected removes that one; otherwise the object goes through `block.remove` on the
   * window API. Answers how it went, for the observed line.
   */
  t.removeOwnObject = async (slideId, id) => {
    const slides = (await t.slideOrder()).length;
    await t.selectObject(id).catch(() => null);
    /* the focus as well as the handles: a paste with the filmstrip focused draws the copy
       selected while the card keeps the focus, and Delete there removes the slide */
    let filmstripFocused = false;
    try {
      filmstripFocused = await page.evaluate(() =>
        Boolean(document.activeElement?.closest?.('[data-control^="filmstrip."]')),
      );
    } catch {
      filmstripFocused = false;
    }
    if (!filmstripFocused && (await t.handleControls()).includes(`handle.${id}.move`)) {
      await t.press('Delete');
      await t.settled();
      const left = await t.pollUntil(
        () => t.blockOf(slideId, id),
        (b) => b === null,
        6000,
      );
      const now = (await t.slideOrder()).length;
      if (now !== slides)
        return `deleted with Delete, and the deck went ${slides} -> ${now} slides`;
      if (left === null) return 'deleted with Delete';
    }
    try {
      const s = await t.settled();
      await t.invoke('block.remove', { baseRevision: s.revision, slideId, blockId: id });
      await t.settled();
      return 'removed through block.remove (its handles were not on the overlay)';
    } catch (error) {
      return `not removed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`;
    }
  };
  /** The overlay control of a handle: the object's own, else the one handle of that kind. */
  t.findHandle = async (id, suffix) => {
    const ctrls = await t.handleControls();
    return (
      ctrls.find((c) => c === `handle.${id}.${suffix}`) ??
      ctrls.find((c) => c.endsWith(`.${suffix}`)) ??
      null
    );
  };
  /** The eight resize directions the overlay shows for an object. */
  t.resizeDirs = async (id) => {
    const ctrls = await t.handleControls();
    return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].filter((d) =>
      ctrls.includes(`handle.${id}.resize.${d}`),
    );
  };
  /** The frame edge strip of the selected object, a point a third of the way along the top edge. */
  t.frameGrip = async (id) => {
    const edge = await t.rectOf('.ts-overlay .ts-frame-edge[data-side="n"]');
    if (edge) return { x: edge.x + edge.w * 0.3, y: edge.y + edge.h / 2 };
    const h = await t.handleRect(await t.findHandle(id, 'move'));
    return h ? t.center(h) : null;
  };
  /** Shift clicks a point. */
  t.shiftClickAt = async (x, y) => {
    await t.moveHuman({ x: x - 40, y: y - 25 }, { x, y }, 6);
    await page.keyboard.down('Shift');
    await page.mouse.click(x, y);
    await page.keyboard.up('Shift');
    await sleep(rand(200, 320));
  };
  /** Cmd clicks a point. */
  t.metaClickAt = async (x, y) => {
    await t.moveHuman({ x: x - 40, y: y - 25 }, { x, y }, 6);
    await page.keyboard.down('Meta');
    await page.mouse.click(x, y);
    await page.keyboard.up('Meta');
    await sleep(rand(200, 320));
  };
  /** The viewport centre of a filmstrip card, scrolled into view first. */
  t.cardCenter = async (slideId) => {
    await page
      .locator(`[data-control="filmstrip.slide.${slideId}"]`)
      .first()
      .scrollIntoViewIfNeeded({ timeout: 4000 })
      .catch(() => undefined);
    await sleep(120);
    const r = await t.rectOf(`[data-control="filmstrip.slide.${slideId}"]`);
    return r ? t.center(r) : null;
  };
  /**
   * A viewport point on the bare sheet: the first of the candidate sheet points whose element is
   * the sheet itself or a descendant that is neither a block nor a run (a placeholder's box takes
   * a click as a text session, which is not the canvas focus the rows want).
   */
  t.emptySheetPoint = async () => {
    const candidates = [
      [1560, 870],
      [1560, 60],
      [40, 870],
      [40, 60],
      [800, 880],
      [1500, 450],
    ];
    for (const [sx, sy] of candidates) {
      const p = await t.sheetPoint(sx, sy);
      const bare = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x, y);
          if (!el) return false;
          const sheet = el.closest('.pt-slide');
          if (!sheet) return false;
          return !el.closest('[data-block], [data-run], .free, .ts-overlay, [data-control]');
        },
        [p.x, p.y],
      );
      if (bare) return p;
    }
    return t.sheetPoint(1560, 870);
  };
  /**
   * Clicks a filmstrip card (a plain click) and checks the editor moved to that slide; a card
   * that shifted under the pointer while the filmstrip re-laid itself (the gate walk of 22:16Z:
   * the text area's click on the title card right after the slides area's New slide landed on
   * slide 4, and the whole title battery ran on a blank slide) is clicked again, twice at most.
   */
  t.clickCard = async (slideId) => {
    let c = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      c = await t.cardCenter(slideId);
      if (!c) throw new Error(`no filmstrip card ${slideId}`);
      await t.clickAt(c.x, c.y);
      const landed = await t.pollUntil(t.activeSlide, (id) => id === slideId, 3000);
      if (landed === slideId) return c;
      console.log(
        `       clickCard: the click landed on ${landed}, not ${slideId}; clicking again`,
      );
      await sleep(400);
    }
    return c;
  };
  /** The filmstrip's facts per card: id, selected, current, skipped, focused. */
  t.cards = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-control^="filmstrip.slide."]')].map((el) => ({
        id:
          el.getAttribute('data-id') ??
          el.getAttribute('data-control').replace('filmstrip.slide.', ''),
        selected: el.getAttribute('aria-selected') === 'true',
        current: el.getAttribute('aria-current') === 'true',
        skipped: el.hasAttribute('data-skip'),
        focused: document.activeElement === el || el.contains(document.activeElement),
        number: el.textContent?.match(/\d+/)?.[0] ?? null,
      })),
    );
  /** Drags a filmstrip card so it lands above (`above`) or below another card. */
  t.dragCard = async (fromId, toId, where = 'above') => {
    await t.cardCenter(toId);
    await t.cardCenter(fromId);
    const a = await t.rectOf(`[data-control="filmstrip.slide.${fromId}"]`);
    const b = await t.rectOf(`[data-control="filmstrip.slide.${toId}"]`);
    if (!a || !b) throw new Error('no filmstrip cards to drag');
    const from = t.center(a);
    const to = { x: b.x + b.w / 2, y: where === 'above' ? b.y + 6 : b.y + b.h - 6 };
    await t.moveHuman({ x: from.x - 30, y: from.y }, from, 6);
    await page.mouse.down();
    await sleep(150);
    await t.moveHuman(from, { x: from.x + 4, y: from.y - 10 }, 4);
    await t.moveHuman({ x: from.x + 4, y: from.y - 10 }, to, 16);
    await sleep(300);
    await page.mouse.up();
    await sleep(300);
  };

  // ---------------------------------------------------------------------------------------------
  // setup writes through the window API (never a driven step; the matrix's `setup` convention)

  /** Removes slides through the window API until `n` remain, keeping the first `n` of the order; a setup write. */
  t.trimTo = async (n, keep = []) => {
    let order = await t.slideOrder();
    while (order.length > n) {
      const victim = [...order].reverse().find((id) => !keep.includes(id));
      if (!victim) break;
      const s = await t.state();
      await t.invoke('slide.remove', { baseRevision: s.revision, slideId: victim });
      order = await t.pollUntil(t.slideOrder, (o) => !o.includes(victim), 15_000);
      await t.settled();
    }
    return order;
  };
  /** Adds a slide after the current one through the window API; returns its id. */
  t.setupSlide = async (after = null, layout = 'split') => {
    const before = await t.slideOrder();
    const s = await t.state();
    await t.invoke('slide.new', {
      baseRevision: s.revision,
      ...(after ? { after } : {}),
      layout,
    });
    const order = await t.pollUntil(t.slideOrder, (o) => o.length === before.length + 1, 20_000);
    const id = order.find((x) => !before.includes(x)) ?? null;
    await t.settled();
    return id;
  };
  /** Places a block on a slide through the window API; returns the object or null. */
  t.placeBlock = async (slideId, block, slot = 'main') => {
    const before = await t.allBlockIds(slideId);
    const s = await t.state();
    await t.invoke('block.insert', { baseRevision: s.revision, slideId, slot, block });
    const obj = await t.newObjectAfter(slideId, before);
    await t.settled();
    return obj;
  };
  /** Writes a block field through the window API (the inspector's write); one retry on a stale base. */
  t.setBlock = async (slideId, blockId, path, value) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const s = await t.state();
      try {
        await t.invoke('block.set', { baseRevision: s.revision, slideId, blockId, path, value });
        await t.waitRevision(s.revision + 1, 15_000);
        await t.settled();
        return;
      } catch (error) {
        if (attempt === 1 || !/stale|conflict|revision/i.test(String(error))) throw error;
        await t.settled();
      }
    }
  };
  /** A small two colour PNG drawn in the page, as a data URL. */
  t.pngDataUrl = (w = 96, h = 64, a = '#1b1b1b', b = '#e8e8e8') =>
    page.evaluate(
      ([pw, ph, ca, cb]) => {
        const c = document.createElement('canvas');
        c.width = pw;
        c.height = ph;
        const g = c.getContext('2d');
        g.fillStyle = ca;
        g.fillRect(0, 0, pw, ph);
        g.fillStyle = cb;
        g.fillRect(pw / 8, ph / 5, (pw * 3) / 4, (ph * 3) / 5);
        return c.toDataURL('image/png');
      },
      [w, h, a, b],
    );
  /** Places a picture through the window API (asset.add then block.insert), the dialog's own writes. */
  t.placePicture = async (slideId, pos, id = `shot-core-${Date.now().toString(36)}`) => {
    const png = await t.pngDataUrl(96, 64);
    const s = await t.state();
    /* the asset id is passed (b7's cycle 3 C3-R3): with a data URL and no id every picture is
       `assets/capture.png` and a second one with other bytes is refused */
    const asset = await t.invoke('asset.add', {
      id: `${id}-asset`,
      url: png,
      role: 'capture',
      alt: 'core walk picture',
      baseRevision: s.revision,
    });
    await t.settled();
    const s2 = await t.state();
    const before = await t.allBlockIds(slideId);
    await t.invoke('block.insert', {
      slideId,
      slot: 'main',
      block: { id, type: 'shot', asset: asset.id, pos },
      baseRevision: Math.max(s2.revision, asset.revision ?? 0),
    });
    const obj = await t.newObjectAfter(slideId, before, 20_000);
    await t.settled();
    return obj;
  };

  // ---------------------------------------------------------------------------------------------
  // the scratch deck: its ground paint and a fresh one after a stall

  /**
   * The paint of a fresh draft's stage (VERIFICATION.md C2-F26: one /new load of the enforce
   * preview drew a dithered texture over the whole stage at many times its scale, the sheet's
   * frame, guides and mark under it, and the title read "covered by html" to the first click).
   * Three readings, so the race is named when it recurs whatever element carries it: every
   * canvas of the document with its bitmap against its box (the ramp canvas `canvas.dither`
   * draws one cell per two layout px and the CSS scales the bitmap to the box, so a bitmap drawn
   * before the box had its size is stretched: `perCell` is the layout px one cell covers, 2 when
   * drawn right); every painted element (canvas, img, video, svg, an inline background) outside
   * the filmstrip whose box runs past the sheet's on any side by more than 5 percent while
   * covering more than half the stage (`covers`); and what `elementFromPoint` meets at the centre
   * of the first run and at the sheet's centre (`hit`, `sheetHit`), which has to be inside the
   * sheet.
   */
  t.groundPaintFacts = () =>
    page.evaluate(() => {
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const stage = document.querySelector('.ts-stagewrap.ts-editor');
      const sheet = stage?.querySelector('.pt-slide:not(.is-leaving)') ?? null;
      const filmstrip = document.querySelector('.ts-filmstrip, aside.pt-sb');
      const stageRect = stage ? box(stage) : null;
      const sheetRect = sheet ? box(sheet) : null;
      const canvases = [...document.querySelectorAll('canvas')]
        .filter((c) => c.clientWidth > 0 && c.clientHeight > 0 && !filmstrip?.contains(c))
        .map((c) => ({
          cls: c.className || 'canvas',
          w: c.width,
          h: c.height,
          layoutW: c.clientWidth,
          layoutH: c.clientHeight,
          drawn: c.dataset.drawn ?? null,
          perCell: c.width > 0 ? Math.round((c.clientWidth / c.width) * 100) / 100 : null,
        }));
      const covers = [];
      if (stageRect && sheetRect) {
        const stageArea = stageRect.w * stageRect.h;
        const slack = { x: sheetRect.w * 0.05, y: sheetRect.h * 0.05 };
        for (const el of document.querySelectorAll(
          'canvas, img, video, svg, [style*="background"]',
        )) {
          if (filmstrip?.contains(el)) continue;
          const r = box(el);
          if (r.w === 0 || r.h === 0) continue;
          const ix = Math.max(
            0,
            Math.min(r.x + r.w, stageRect.x + stageRect.w) - Math.max(r.x, stageRect.x),
          );
          const iy = Math.max(
            0,
            Math.min(r.y + r.h, stageRect.y + stageRect.h) - Math.max(r.y, stageRect.y),
          );
          const past =
            r.x < sheetRect.x - slack.x ||
            r.y < sheetRect.y - slack.y ||
            r.x + r.w > sheetRect.x + sheetRect.w + slack.x ||
            r.y + r.h > sheetRect.y + sheetRect.h + slack.y;
          if (ix * iy > stageArea / 2 && past)
            covers.push({
              tag: el.tagName.toLowerCase(),
              cls: (typeof el.className === 'string' ? el.className : (el.className?.baseVal ?? ''))
                .split(' ')
                .filter(Boolean)
                .slice(0, 3)
                .join('.'),
              w: Math.round(r.w),
              h: Math.round(r.h),
              attrs: [...el.attributes]
                .filter((a) => /^data-/.test(a.name))
                .map((a) => `${a.name}=${a.value.slice(0, 24)}`)
                .slice(0, 4)
                .join(' '),
            });
        }
      }
      const hitAt = (x, y, within) => {
        const el = document.elementFromPoint(x, y);
        return {
          tag: el?.tagName.toLowerCase() ?? null,
          cls: typeof el?.className === 'string' ? el.className.split(' ')[0] || null : null,
          inside: el && within ? within.contains(el) || el.contains(within) : false,
        };
      };
      const run = sheet?.querySelector('[data-run]') ?? null;
      let hit = null;
      if (run) {
        const rr = run.getBoundingClientRect();
        hit = hitAt(rr.x + rr.width / 2, rr.y + rr.height / 2, run);
      }
      const sheetHit = sheetRect
        ? hitAt(sheetRect.x + sheetRect.w / 2, sheetRect.y + sheetRect.h * 0.8, sheet)
        : null;
      const round = (r) => (r ? { w: Math.round(r.w), h: Math.round(r.h) } : null);
      return { stage: round(stageRect), sheet: round(sheetRect), canvases, covers, hit, sheetHit };
    });
  /** The ground paint facts as one sentence for a row's observed column. */
  t.describeGroundPaint = (f) => {
    const where = (h, what) =>
      h
        ? `${h.tag ?? 'nothing'}${h.cls ? `.${h.cls}` : ''} (inside ${what} ${h.inside})`
        : `no ${what}`;
    return `${f.canvases.length} canvas(es)${
      f.canvases.length > 0
        ? `: ${f.canvases
            .map(
              (c) =>
                `${c.cls} ${c.w}x${c.h} bitmap in ${c.layoutW}x${c.layoutH} layout px (${c.perCell ?? 'no'} px per cell${c.drawn ? `, drawn ${c.drawn}` : ''})`,
            )
            .join('; ')}`
        : ''
    }; covers past the sheet ${
      f.covers.length > 0
        ? f.covers
            .map(
              (c) =>
                `${c.tag}${c.cls ? `.${c.cls}` : ''} ${c.w}x${c.h}${c.attrs ? ` ${c.attrs}` : ''}`,
            )
            .join(', ')
        : 'none'
    }; sheet ${f.sheet ? `${f.sheet.w}x${f.sheet.h}` : 'none'} in a stage of ${
      f.stage ? `${f.stage.w}x${f.stage.h}` : 'none'
    }; at the title centre ${where(f.hit, 'the run')}; at the sheet ${where(f.sheetHit, 'the sheet')}`;
  };
  /** True when a canvas is stretched past a factor 1.5 of its drawn scale (2 layout px per cell). */
  t.oversizedCanvases = (f) => f.canvases.filter((c) => c.perCell !== null && c.perCell > 3);
  /** The paint is right: no stretched canvas, nothing past the sheet, the pointer meets the run and the sheet. */
  t.groundPaintOk = (f) =>
    t.oversizedCanvases(f).length === 0 &&
    f.covers.length === 0 &&
    (f.hit?.inside ?? false) &&
    (f.sheetHit?.inside ?? false);

  /**
   * A fresh scratch deck for the areas after a stall (VERIFICATION.md C2-F24): the deck whose
   * writes stopped being acknowledged is retired (the finally block trashes and removes it and
   * reads its 404), /new is loaded, the title is typed through the product (the first write that
   * creates the deck) and one more slide is added the way the decks area left the first deck, so
   * the next area starts on a deck the server answers for instead of timing out its own setups
   * one after another. Recorded as a setup row (the cascade of the area that stalled is already
   * written); returns false when no deck could be made, which ends the walk.
   */
  t.freshDeck = async (why) => {
    const TITLE = 'Pipeline review: Acme, Q3 2026';
    const previous = t.deck.id || null;
    const r = await t.step(
      null,
      `setup: a fresh deck after the stall (${why})`,
      'a new deck from /new with its title written, at /edit, with a second slide',
      async () => {
        const stuck = await page
          .evaluate(() => {
            const words =
              document.querySelector('[data-control="deck.saveState"]')?.textContent?.trim() ??
              null;
            const s = window.turboslide?.studio?.describe?.().state;
            return {
              words,
              pending: s?.sync?.pending ?? s?.pending ?? null,
              revision: s?.revision ?? null,
              serverRevision: s?.serverRevision ?? null,
            };
          })
          .catch(() => ({ words: null, pending: null, revision: null, serverRevision: null }));
        if (previous) t.deck.retired.push(previous);
        const keep = new Set(['id', 'titleSlide', 'head', 'body', 'build', 'retired']);
        for (const key of Object.keys(t.deck)) if (!keep.has(key)) delete t.deck[key];
        await page.goto(`${BASE}/new`, { waitUntil: 'domcontentloaded' });
        await t.editorReady();
        const info = await t.invoke('deck.info');
        const s = await t.state();
        const allRuns = await t.runs();
        const head = allRuns.find((x) => /heading/.test(x)) ?? allRuns[0] ?? null;
        t.deck.id = info.id;
        t.deck.titleSlide = s.slideId;
        t.deck.head = head;
        t.deck.body = allRuns.find((x) => x !== head) ?? null;
        const paint = await t.groundPaintFacts();
        if (!head)
          return {
            ok: false,
            observed: `${info.id}: no run to type the title into; ${t.describeGroundPaint(paint)}`,
          };
        if (await t.visible('dialog.namePrompt')) {
          t.prompts.namePrompt ??= {
            at: new Date().toISOString(),
            deck: info.id,
            area: current?.name ?? null,
            step: activeStep,
          };
          await t.clickControl('dialog.namePrompt.close').catch(() => undefined);
        }
        const on = await t.openRun(head);
        await t.typeHuman(TITLE);
        await t.sleep(300);
        await t.press('Escape');
        await t.waitRevision(1, 30_000);
        const s1 = await t.settled();
        await page.waitForURL(/\/edit\//, { timeout: 30_000 }).catch(() => undefined);
        if (await t.visible('dialog.namePrompt')) {
          t.prompts.namePrompt ??= {
            at: new Date().toISOString(),
            deck: info.id,
            area: current?.name ?? null,
            step: activeStep,
          };
          await t.clickControl('dialog.namePrompt.close').catch(() => undefined);
        }
        const second = await t.setupSlide(t.deck.titleSlide);
        t.deck.secondSlide = second;
        await t.clickCard(t.deck.titleSlide);
        return {
          ok: on && /\/edit\//.test(page.url()) && s1.revision >= 1 && Boolean(second),
          observed: `retired ${previous ?? 'none'} (its title row read "${stuck.words ?? 'unknown'}", pending ${stuck.pending ?? 'unknown'}, revision ${stuck.revision ?? '?'} against the server's ${stuck.serverRevision ?? '?'}); ${info.id} at ${t.url()}, revision ${s1.revision}, second slide ${second ?? 'none'}; ${t.describeGroundPaint(paint)}`,
        };
      },
    );
    return r.ok === true;
  };

  // ---------------------------------------------------------------------------------------------
  // text runs

  /**
   * Double clicks the middle of a run and returns whether the session opened (the text battery
   * enters every session by double click, A1 rule 3). Something covering the run is swept once;
   * a run still covered throws with the cover's name.
   */
  t.openRun = async (run) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const info = await t.runInfo(run);
      if (!info) throw new Error(`no run ${run} on the stage`);
      const x = info.rect.x + info.rect.w / 2;
      const y = info.rect.y + info.rect.h / 2;
      const met = await t.coverAt(x, y);
      if (met.run !== run && !(await t.editing())) {
        if (attempt === 0) {
          await t.surfaceClear();
          continue;
        }
        throw new Error(`run ${run} is covered by ${met.cover ?? met.run}`);
      }
      await t.dblclickAt(x, y);
      return t.editing();
    }
    return false;
  };
  /**
   * What the pointer meets at a viewport point: the run it belongs to, else a short name of the
   * element covering it (a menu, a dialog scrim, a picker, the overlay), so a double click or a
   * right click that never reached the run fails by name (F-text-state read `"text"` as the
   * selected word: a Format menu row under the pointer).
   */
  t.coverAt = (x, y) =>
    page.evaluate(
      ([px, py]) => {
        const el = document.elementFromPoint(px, py);
        if (!el) return { run: null, cover: 'nothing' };
        const run = el.closest('[data-run]')?.getAttribute('data-run') ?? null;
        if (run) return { run, cover: null };
        const name =
          el.closest('[data-control]')?.getAttribute('data-control') ??
          el.closest('[id^="ts-menu-"]')?.id ??
          (el.closest('.ts-dialog-scrim') ? 'dialog scrim' : null) ??
          (el.closest('.ts-overlay') ? 'the overlay' : null) ??
          (el.closest('.ts-picker') ? 'a picker' : null) ??
          `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}`;
        return { run: null, cover: name };
      },
      [x, y],
    );
  /**
   * Double clicks the nth word of a run so it is selected (inside an open session, A1 rule 3);
   * returns the selection text. When something covers the word the chrome is swept once and
   * the double click retried; a word still covered throws with the cover's name.
   */
  t.selectWord = async (run, index) => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const w = await t.wordRect(run, index);
      if (!w) throw new Error(`no word ${index} in ${run}`);
      const x = w.x + w.w / 2;
      const y = w.y + w.h / 2;
      const met = await t.coverAt(x, y);
      if (met.run !== run) {
        if (attempt === 0) {
          await t.surfaceClear();
          continue;
        }
        throw new Error(`word ${index} of ${run} is covered by ${met.cover ?? met.run}`);
      }
      await t.dblclickAt(x, y);
      await sleep(200);
      return t.selectionText();
    }
    return '';
  };
  /** The inner HTML of a run on the stage. */
  t.runHtml = (run) =>
    page.evaluate(
      (r) =>
        document.querySelector(`.ts-stagewrap.ts-editor .pt-slide [data-run="${r}"]`)?.innerHTML ??
        '',
      run,
    );
  /** The runs of a block on the stage (the `data-run` ids inside its box). */
  t.runsOfBlock = (blockId) =>
    page.evaluate((id) => {
      const inner = document.querySelector(
        `.ts-stagewrap.ts-editor .pt-slide [data-block="${id}"]`,
      );
      const box = inner?.closest('.free') ?? inner;
      if (!box) return [];
      const own = box.matches('[data-run]') ? [box.getAttribute('data-run')] : [];
      return [
        ...own,
        ...[...box.querySelectorAll('[data-run]')].map((el) => el.getAttribute('data-run')),
      ];
    }, blockId);
  /** The stored JSON of a block, as a string, for a contains check. */
  t.blockJson = async (slideId, blockId) =>
    JSON.stringify((await t.blockOf(slideId, blockId))?.block ?? null);
  /** The computed style facts of the first element matching a selector. */
  t.styleOf = (selector, props) =>
    page.evaluate(
      ([s, list]) => {
        const el = document.querySelector(s);
        if (!el) return null;
        const cs = getComputedStyle(el);
        const out = {};
        for (const p of list) out[p] = cs.getPropertyValue(p);
        return out;
      },
      [selector, props],
    );
  /** The bounding box of the first element matching a selector, as `{ x, y, w, h }`, or null. */
  t.boxRect = t.rectOf;

  // ---------------------------------------------------------------------------------------------
  // the Advanced tools switch (docs/FOCUS.md 3.1; docs/archive/rounds/RETURN.md section 5): a returning row is
  // driven with the switch off once its flag is gone and with the switch on while it is parked

  /** Whether Tools > Advanced tools is on, read from the shell's settings. */
  t.advancedOn = async () => (await t.state()).settings?.advancedTools === true;
  /** Flips Tools > Advanced tools to `on` through the product; answers whether it reads so after. */
  t.setAdvanced = async (on) => {
    if ((await t.advancedOn()) === on) return true;
    await t.surfaceClear();
    await t.menuPath('tools', 'tools.advancedTools');
    const got = await t.pollUntil(t.advancedOn, (x) => x === on, 8000).catch(() => null);
    if (got === on) return true;
    /* the window API's settings can lag the row (the first chrome run read the switch on for 5 s
       after the row turned it off while the title row already drew the default view): the menu
       row's own aria-checked settles it */
    await t.surfaceClear();
    try {
      await t.openMenu('tools');
      const checked = await t.attr('[data-control="menu.tools.advancedTools"]', 'aria-checked');
      if (checked === 'true' || checked === 'false') return (checked === 'true') === on;
    } catch {
      /* the menu did not open; the state read stands */
    } finally {
      await t.closeMenus().catch(() => undefined);
    }
    return (await t.advancedOn()) === on;
  };
  /** Whether a menubar row is drawn (its parents hovered), the menu closed after. */
  t.menuRowPresent = async (menuId, ...rowIds) => {
    await t.surfaceClear();
    try {
      await t.openMenu(menuId);
      for (let i = 0; i < rowIds.length - 1; i += 1) {
        const child = `[data-control="menu.${rowIds[i + 1]}"], [data-control="${rowIds[i + 1]}"]`;
        if (!(await t.has(`[data-control="menu.${rowIds[i]}"]`))) return false;
        await t.hoverRow(rowIds[i], child).catch(() => undefined);
      }
      const last = rowIds[rowIds.length - 1];
      return (
        (await t.has(`[data-control="menu.${last}"]`)) || (await t.has(`[data-control="${last}"]`))
      );
    } catch {
      return false;
    } finally {
      await t.closeMenus().catch(() => undefined);
    }
  };
  /**
   * Reaches a menubar row for a returning feature (docs/archive/rounds/RETURN.md section 5): the row is looked
   * for in the default view first; when it is absent the switch is turned on (the row is still
   * parked on this build) and looked for again. Answers `{ present, switched }`; `t.deck.advanced`
   * remembers that the walk turned the switch on so an area's end can turn it off again.
   */
  t.reachRow = async (menuId, ...rowIds) => {
    if (await t.menuRowPresent(menuId, ...rowIds)) return { present: true, switched: false };
    const on = await t.setAdvanced(true);
    if (on) t.deck.advanced = true;
    const present = await t.menuRowPresent(menuId, ...rowIds);
    return { present, switched: on };
  };
  /** A setup step that reaches a row (`reachRow`) and records the route; a row still absent fails the setup. */
  t.reachSetup = (label, menuId, ...rowIds) =>
    t.setup(
      `${label} in the menu, or the switch on for the parked rows`,
      `${rowIds[rowIds.length - 1]} is reachable`,
      async () => {
        const r = await t.reachRow(menuId, ...rowIds);
        return {
          ok: r.present,
          observed: r.switched
            ? `${rowIds[rowIds.length - 1]} is parked on this build; Tools > Advanced tools turned on; the row drawn ${r.present}`
            : `${rowIds[rowIds.length - 1]} is in the default view (${r.present})`,
        };
      },
    );
  /** Turns the switch off again when this walk turned it on, as an untagged setup observation. */
  t.advancedBack = async (why) => {
    if (!t.deck.advanced) return;
    await t.step(
      null,
      `setup: Tools > Advanced tools off again after ${why}`,
      'the default view is back',
      async () => {
        const off = await t.setAdvanced(false);
        if (off) t.deck.advanced = false;
        return { ok: off, observed: `advanced tools off ${off}` };
      },
    );
  };

  // ---------------------------------------------------------------------------------------------
  // the appearance (docs/archive/rounds/RETURN.md 2.13, the light appearance rows of section 5)

  /** The chrome's theme (`data-theme` on the root) and the deck's appearance from deck.info. */
  t.appearance = async () => {
    const theme = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    const s = await t.state().catch(() => null);
    const info = await t.invoke('deck.info').catch(() => null);
    return {
      theme,
      deck: info?.defaults?.appearance ?? info?.appearance ?? s?.theme ?? null,
      state: s?.theme ?? null,
    };
  };
  /** The painted ground under the sheet: the first non transparent background from the sheet up. */
  t.sheetGround = () =>
    page.evaluate(() => {
      const sheet = document.querySelector('.ts-stagewrap.ts-editor .pt-slide:not(.is-leaving)');
      for (let node = sheet; node; node = node.parentElement) {
        const bg = getComputedStyle(node).backgroundColor;
        if (bg && bg !== 'transparent' && !/^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)$/.test(bg))
          return bg;
      }
      return null;
    });
  /**
   * What a page answered with every room tone in it (`oklch()`, `oklab()`; docs/redesign/WASH.md 2)
   * written as `rgba()`, so a row reads one form.
   */
  t.rgbText = rgbText;
  /** The WCAG contrast of two css colours; null when one cannot be read. */
  t.contrastOf = (a, b) => {
    const parse = (c) => {
      const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(rgbText(c ?? ''));
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const pa = parse(a);
    const pb = parse(b);
    return pa && pb ? Number(contrast(pa, pb).toFixed(2)) : null;
  };
  /**
   * Slide > Change theme through the product: the Themes panel's GT tile for the appearance
   * (`themes.gt.light`, `themes.gt.dark`; ThemesPanel.tsx), the row reached with the switch when
   * parked. Answers the appearance read after the pick.
   */
  t.pickAppearance = async (appearance) => {
    await t.surfaceClear({ dialogs: true });
    if (!(await t.visible('panel.themes'))) {
      const r = await t.reachRow('slide', 'slide.changeTheme');
      if (!r.present) throw new Error('Slide > Change theme is not reachable');
      await t.menuPath('slide', 'slide.changeTheme');
      await t.waitControl('panel.themes', 8000);
    }
    /* the editor's own view: the state's theme or the chrome's data-theme; deck.info can hold
       the written appearance while the sheet still draws the other (the gate run read deck
       light, state dark, ground dark on the table slide) */
    const took = (a) => a.state === appearance || a.theme === appearance;
    let got = null;
    let tries = 0;
    /* two tries: the second documents run saw the tile's click leave the deck as it was on the
       chart and diagram slides while the table slide's took at once */
    for (; tries < 2 && !(got && took(got)); tries += 1) {
      await t.clickControl(`themes.gt.${appearance}`);
      await t.settled();
      got = await t.pollUntil(t.appearance, took, tries === 0 ? 4000 : 8000).catch(t.appearance);
    }
    got = { ...got, tries };
    /* the sheet's own paint follows the state a moment later (the charts area read a dark ground
       right after the light tile on the first run); the ground is polled to the appearance */
    const lumOf = (c) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c ?? '');
      return m ? (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 : null;
    };
    await t
      .pollUntil(
        t.sheetGround,
        (g) => {
          const l = lumOf(g);
          return l !== null && (appearance === 'light' ? l > 180 : l < 80);
        },
        6000,
      )
      .catch(() => undefined);
    return got;
  };
  /** Closes the Themes panel when it is open. */
  t.closeThemes = async () => {
    if (await t.visible('panel.themes.close')) await t.clickControl('panel.themes.close');
    else if (await t.visible('panel.themes')) await t.press('Escape');
    await sleep(200);
  };

  // ---------------------------------------------------------------------------------------------
  // the pixel reading (docs/archive/rounds/RETURN.md 4.4): a screenshot's bytes and the seams read from them

  /** A 1x screenshot of the page as a PNG buffer, decoded (`{ width, height, pixel(x, y) }`). */
  t.shotPixels = async (clip) => {
    const buf = await page.screenshot({ ...(clip ? { clip } : {}), scale: 'css' });
    return decodePng(buf);
  };
  /**
   * A 2x screenshot of a viewport clip, decoded: the device scale is raised to 2 through CDP for
   * the shot and cleared after (the walk's context is 1x), so a 1 px ring reads as two device
   * pixels (PRODUCT.md section 5: "read back at 2x before the row is called broken"). The pixel
   * coordinates of the answer are viewport px times 2.
   */
  t.shotPixels2x = async (clip) => {
    const cdp = await context.newCDPSession(page);
    try {
      const size = page.viewportSize() ?? { width: 1440, height: 900 };
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: size.width,
        height: size.height,
        deviceScaleFactor: 2,
        mobile: false,
      });
      await sleep(250);
      const buf = await page.screenshot({ ...(clip ? { clip } : {}), scale: 'device' });
      return decodePng(buf);
    } finally {
      await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => undefined);
      await cdp.detach().catch(() => undefined);
      await sleep(250);
    }
  };
  /** The boundary points of the nine seams (audit-chrome.mjs `boundaryPoints`). */
  t.boundaryPoints = () => boundaryPoints(page);
  t.seamsFromShot = seamsFromShot;
  t.splitSeamFromShot = splitSeamFromShot;
  t.runsAlongRow = runsAlongRow;
  t.runsAlongColumn = runsAlongColumn;
  t.contrastRgb = contrast;
  t.hexOf = hex;
  // the polish round (docs/archive/rounds/POLISH.md 5.1): every row is written so a screenshot judges it. Two
  // reads join the frame capture: a pixel of a shot at a viewport point (`pixelAt`) and the boxes
  // of every element a selector matches (`boxesOf`), so a row reads "the ring's bottom edge is
  // within 1 px of the last rule" or "the chip's box intersects no handle's box" from what is
  // drawn, never from a class name alone. The pure halves are exported at the end of this file.
  /**
   * The colour under a viewport point in a 1x shot of the page: `{ rgb, hex }`, or null outside
   * the shot. `img` is a decoded shot (`t.shotPixels()`); without one a fresh full page shot is
   * taken, so a row that reads several points takes one shot and passes it in.
   */
  t.pixelAt = async (x, y, img = null) => pixelAt(img ?? (await t.shotPixels()), x, y);
  /**
   * The colours inside a viewport box of a shot, sampled every `step` px inside an `inset`: the
   * mean, the distinct colours with their counts and the share of the dominant one, so a row reads
   * "the plate behind the picture is the slide's ground" or "the band paints the amber token".
   */
  t.sampleBox = async (box, options = {}, img = null) =>
    sampleBox(img ?? (await t.shotPixels()), box, options);
  /**
   * The viewport boxes of every drawn element a selector matches, with its text and its control
   * id: `[{ x, y, w, h, text, control, index }]`. `sheet: true` answers sheet px (1600 by 900)
   * instead of viewport px; `root` narrows the query to one element's subtree.
   */
  t.boxesOf = (selector, { root = null, sheet = false, limit = 200 } = {}) =>
    page.evaluate(
      ([sel, rootSel, inSheet, max, sheetSel]) => {
        const scope = rootSel ? document.querySelector(rootSel) : document;
        if (!scope) return [];
        const sheetEl = inSheet ? document.querySelector(sheetSel) : null;
        const sr = sheetEl ? sheetEl.getBoundingClientRect() : null;
        const k = sr ? sr.width / 1600 : 1;
        const r1 = (n) => Math.round(n * 10) / 10;
        return [...scope.querySelectorAll(sel)]
          .filter((el) => el.getClientRects().length > 0)
          .slice(0, max)
          .map((el, index) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return {
              index,
              x: r1(sr ? (r.x - sr.x) / k : r.x),
              y: r1(sr ? (r.y - sr.y) / k : r.y),
              w: r1(r.width / k),
              h: r1(r.height / k),
              text: (el.textContent ?? '').trim().slice(0, 120),
              control: el.getAttribute('data-control'),
              hidden: cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0',
            };
          });
      },
      [selector, root, sheet, limit, SHEET],
    );
  /** The first box of `boxesOf`, or null. */
  t.boxOfSel = async (selector, options = {}) => (await t.boxesOf(selector, options))[0] ?? null;
  t.pixelAtOf = pixelAt;
  t.sampleBoxOf = sampleBox;
  t.boxIntersects = boxIntersects;
  t.boxInside = boxInside;
  t.boxGap = boxGap;

  // ---------------------------------------------------------------------------------------------
  // the product round (docs/archive/rounds/PRODUCT.md section 8): the not built reading, the agent surface, the
  // tooltips, the sheet's tokens and the zip reader

  /**
   * A row of a control a lane has not landed on this build (PRODUCT.md 8.1: "a row of a control
   * that does not exist is not driven"): the step answers not driven, naming the control's id and
   * the lane that owns it (7.1), so the ledger reads what is missing and never a false failure.
   */
  t.notBuilt = (control, lane, more = '') => ({
    ok: null,
    observed: `not on this build: ${control} (docs/archive/rounds/PRODUCT.md 7.1, ${lane})${more ? `; ${more}` : ''}`,
  });
  /** True when the control is drawn on the page now. */
  t.onBuild = (control) => t.visible(control);
  /**
   * The ids the window transport answers (`describe().actions`), so a row that drives a new
   * action (`brand.set`, `font.list`, `assist.propose`, `deck.tailor`) reads not built while the
   * action is absent from the table instead of failing on an unknown action.
   */
  t.windowActions = async () => {
    const list = await page
      .evaluate(() => {
        const d = window.turboslide?.studio?.describe?.();
        const actions = d?.actions ?? [];
        return actions.map((a) => (typeof a === 'string' ? a : a.id));
      })
      .catch(() => []);
    return new Set(list);
  };
  /**
   * The headers of a call to the agent surface (`POST /api/actions/<id>?deck=<id>`): the preview
   * header, and on a deployment the bearer from TURBOSLIDE_TOKEN or the origin's row of
   * ~/.config/turboslide/hosts.json (the agent bearer the ship notes name; read, never printed).
   * A localhost server's surface is open to the checkout holder (TURBOSLIDE_LOCAL_OPEN=1), so no
   * bearer is sent there. Answers null when a deployment run has no bearer to send.
   */
  t.agentHeaders = (author = null) => {
    const out = { ...(headers ?? {}), 'content-type': 'application/json' };
    if (author) out['x-turboslide-author'] = author;
    const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE);
    if (local) return out;
    let token = process.env.TURBOSLIDE_TOKEN ?? '';
    if (token === '') {
      const file = `${homedir()}/.config/turboslide/hosts.json`;
      if (existsSync(file)) {
        try {
          const hosts = JSON.parse(readFileSync(file, 'utf8')).hosts ?? {};
          const row = hosts[BASE] ?? hosts[BASE.replace(/\/$/, '')] ?? null;
          if (row && typeof row.token === 'string') token = row.token;
        } catch {
          token = '';
        }
      }
    }
    if (token === '') return null;
    out.authorization = `Bearer ${token}`;
    return out;
  };
  /**
   * One action over HTTP with the bearer (the agent's route of the assist and brand rows); answers
   * `{ status, body }`, or `{ status: 0, body: null, noBearer: true }` when a deployment run holds
   * no bearer, which the row records as not driven with that reason.
   */
  t.httpAction = async (action, input = {}, { author = null, deck = t.deck?.id } = {}) => {
    const h = t.agentHeaders(author);
    if (h === null) return { status: 0, body: null, noBearer: true };
    /* an error notice standing before the write is never the write's own: a background job's
       (the shader frame capturer's last miss) arrives after the row's clearAll and stays (G7),
       and the row would read it in place of the outside write's notice */
    await dismissStandingError();
    const res = await page.request.post(
      `${BASE}/api/actions/${action}?deck=${encodeURIComponent(deck ?? '')}`,
      { headers: h, data: input, timeout: 60_000, maxRedirects: 0 },
    );
    let body = null;
    const text = await res.text().catch(() => '');
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { text: text.slice(0, 300) };
    }
    return { status: res.status(), body };
  };
  /** Hovers a control from the left and waits for its tooltip; answers the tooltip's text or null. */
  t.hoverControl = async (control, ms = 600) => {
    const r = await t.rectOf(`[data-control="${control}"]`);
    if (!r) return null;
    /* the pointer leaves the last anchor first: the tooltip manager shows one plate and re-arms
       on a fresh enter, so a hover that slides from one swatch to the next read no plate (the
       first product round smoke, the six role tooltips) */
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    const away = { x: Math.round(size.width / 2), y: Math.round(size.height * 0.55) };
    await page.mouse.move(away.x, away.y);
    await sleep(450);
    await t.moveHuman({ x: r.x - 30, y: r.y + r.h / 2 }, t.center(r), 6);
    await sleep(ms);
    const stepped = await t.tooltipText();
    if (stepped !== null) return stepped;
    /* a swatch whose centre is a colour input showed no plate to the stepped move on the brand
       panel while Playwright's own hover showed it (the product round's probe): the browser's
       hover is the second try a person makes */
    await page
      .locator(`[data-control=${control}]`)
      .first()
      .hover({ timeout: 4000 })
      .catch(() => undefined);
    await sleep(ms);
    return t.tooltipText();
  };
  /**
   * True for the answer of an action whose handler has not landed: the studio's dispatcher answers
   * NotImplementedError 501 for an id the table declares without a handler (AGENTS.md, the agent
   * surface), which a row reads as not built rather than failed.
   */
  t.notImplemented = (error) =>
    /NotImplementedError|lands in P1|not implemented/i.test(
      error instanceof Error ? error.message : JSON.stringify(error ?? ''),
    );
  /**
   * The tooltip a person reads when the one plate (`div.pt-tip`, Tooltip.tsx) is shown, else
   * null: the plate draws the name and the key, and the sentence is the anchor's accessible
   * description (docs/REBUILD.md section 9 decision 5), so the hovered or focused anchor's
   * `aria-description` follows the plate's words.
   */
  t.tooltipText = () =>
    page.evaluate(() => {
      const tip = document.querySelector('.pt-tip');
      if (!tip || tip.getClientRects().length === 0) return null;
      const cs = getComputedStyle(tip);
      if (cs.visibility === 'hidden' || cs.opacity === '0' || cs.display === 'none') return null;
      const plate = tip.textContent?.trim() ?? null;
      if (!plate) return plate;
      const under = [...document.querySelectorAll(':hover')].pop() ?? document.activeElement;
      const sentence = under
        ?.closest('[aria-description]')
        ?.getAttribute('aria-description')
        ?.trim();
      return sentence ? `${plate} ${sentence}` : plate;
    });
  /** True while a tooltip plate is drawn. */
  t.tooltipShown = async () => (await t.tooltipText()) !== null;
  /** A custom property of the first element matching a selector, trimmed, or null. */
  t.cssVar = (selector, name) =>
    page.evaluate(
      ([s, n]) => {
        const el = document.querySelector(s);
        return el ? getComputedStyle(el).getPropertyValue(n).trim() || null : null;
      },
      [selector, name],
    );
  /** A token of the editor's sheet root (`--blue`, `--ink`, `--paper`), or null. */
  t.sheetVar = (name) =>
    t.cssVar(
      '.ts-stagewrap.ts-editor .ts-sheet, .ts-stagewrap.ts-editor .pt-slide:not(.is-leaving)',
      name,
    );
  /**
   * The entries of a zip (a PPTX, or the export's bundle) by name, each a function reading its
   * text, or its bytes with `raw` true (lib.ts zipEntries); the bundle's inner .pptx is read by
   * passing those bytes back in.
   */
  t.zipEntries = (bytes) => {
    const out = new Map();
    const eocd = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) return out;
    const count = bytes.readUInt16LE(eocd + 10);
    let offset = bytes.readUInt32LE(eocd + 16);
    for (let i = 0; i < count; i += 1) {
      if (bytes.readUInt32LE(offset) !== 0x02014b50) break;
      const method = bytes.readUInt16LE(offset + 10);
      const compressed = bytes.readUInt32LE(offset + 20);
      const nameLength = bytes.readUInt16LE(offset + 28);
      const extraLength = bytes.readUInt16LE(offset + 30);
      const commentLength = bytes.readUInt16LE(offset + 32);
      const local = bytes.readUInt32LE(offset + 42);
      const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');
      out.set(name, (raw = false) => {
        const localName = bytes.readUInt16LE(local + 26);
        const localExtra = bytes.readUInt16LE(local + 28);
        const start = local + 30 + localName + localExtra;
        const data = bytes.subarray(start, start + compressed);
        const inflated = method === 8 ? inflateRawSync(data) : data;
        return raw ? inflated : inflated.toString('utf8');
      });
      offset += 46 + nameLength + extraLength + commentLength;
    }
    return out;
  };
  /**
   * The Editable text PowerPoint of the walk's deck, fetched from the export route in one request
   * (`POST /api/export/<id>?sync=1` with the export.run input; the route takes the bearer where
   * the deployment sets one). Answers `{ status, bytes }`, or `{ status: 0, noBearer: true }`.
   */
  t.exportPptx = async (input = {}) => {
    const h = t.agentHeaders();
    if (h === null) return { status: 0, bytes: null, noBearer: true };
    const res = await page.request.post(`${BASE}/api/export/${t.deck.id}?sync=1`, {
      headers: h,
      data: { format: 'pptx', mode: 'native', ...input },
      timeout: 240_000,
      maxRedirects: 0,
    });
    return { status: res.status(), bytes: res.status() === 200 ? await res.body() : null };
  };

  // ---------------------------------------------------------------------------------------------
  // the objects round (docs/archive/rounds/OBJECTS.md 2.6, 6.1 `gestures.*`; B4): the frame capture. A drag in
  // steps with the facts of the sheet and the overlay read after every step: the object's own box
  // on the sheet (the `.free` wrapper, its layout box and angle, the inner element, the svg's
  // drawn attributes, the text's font and line count, the picture and its crop frame, the table's
  // cells, the chart's bars, a line's ends), the ring's box (turned, when the overlay turns it),
  // the cell and range rings, the marquee, the readout and the chip, every box in sheet px. The
  // shape of the specification agent's `captureDrag` and `frameFacts` (the scratchpad's
  // `objects/lib.mjs`), whose frames are under docs/gslides-parity/objects/audit/.

  /**
   * The facts of one frame for the block `id` (null for the sheet alone): every box in sheet px
   * (client px over k), rounded to a tenth. `blocks` carries the bounding box of every `.free`
   * wrapper on the sheet by id, so a row reads a second object (a connector's shape) from the
   * same frame.
   */
  t.frameFacts = (id = null, { lines = [] } = {}) =>
    page.evaluate(
      ([sel, blockId, lineIds]) => {
        const sheet = document.querySelector(sel);
        if (!sheet) return null;
        const sr = sheet.getBoundingClientRect();
        const k = sr.width / 1600;
        const r1 = (n) => Math.round(n * 10) / 10;
        const toSheet = (r) =>
          r
            ? {
                x: r1((r.x - sr.x) / k),
                y: r1((r.y - sr.y) / k),
                w: r1(r.width / k),
                h: r1(r.height / k),
              }
            : null;
        const box = (el) => (el ? toSheet(el.getBoundingClientRect()) : null);
        const angleOf = (el) => {
          const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform);
          if (!m) return 0;
          const [a, b] = m[1].split(',').map((v) => parseFloat(v));
          return r1((Math.atan2(b, a) * 180) / Math.PI);
        };
        const cornersOf = (cx, cy, w, h, deg) => {
          const rad = (deg * Math.PI) / 180;
          const c = Math.cos(rad);
          const s = Math.sin(rad);
          return [
            [-w / 2, -h / 2],
            [w / 2, -h / 2],
            [w / 2, h / 2],
            [-w / 2, h / 2],
          ].map(([x, y]) => ({ x: r1(cx + x * c - y * s), y: r1(cy + x * s + y * c) }));
        };
        const free = blockId ? sheet.querySelector(`.free[data-free="${blockId}"]`) : null;
        const inner = blockId ? sheet.querySelector(`[data-block="${blockId}"]`) : null;
        let freeLayout = null;
        if (free) {
          /* the wrapper's own layout box and angle (the sheet lays out at 1600 px and scales
             by k): its bounding box is the axis aligned bounds of a turned object, the layout
             box with the angle gives the corners the ring should sit on */
          /* the inline left and top are against the layer's origin: the content layer sits at
             137,129 under `.freeform` and at 0,0 under `.freeform-sheet` (slide.ts renderFreeform,
             insideContent), so the layer's own offset from the sheet is added (build/b1.md) */
          const layer = free.parentElement;
          const lr = layer ? layer.getBoundingClientRect() : sr;
          const left = (lr.x - sr.x) / k + (parseFloat(free.style.left) || 0);
          const top = (lr.y - sr.y) / k + (parseFloat(free.style.top) || 0);
          const w = free.offsetWidth;
          const h = free.offsetHeight;
          const angle = angleOf(free);
          freeLayout = {
            x: r1(left),
            y: r1(top),
            w: r1(w),
            h: r1(h),
            angle,
            corners: cornersOf(left + w / 2, top + h / 2, w, h, angle),
          };
        }
        const svg = inner
          ? inner.tagName.toLowerCase() === 'svg'
            ? inner
            : inner.querySelector('svg')
          : null;
        let shape = null;
        if (svg) {
          const el = svg.querySelector('rect, ellipse, path, line, polyline, circle');
          const cs = el ? getComputedStyle(el) : null;
          shape = {
            tag: el?.tagName.toLowerCase() ?? null,
            attrW: svg.getAttribute('width'),
            attrH: svg.getAttribute('height'),
            viewBox: svg.getAttribute('viewBox'),
            box: box(svg),
            dataShape:
              inner.getAttribute('data-shape') ??
              inner.closest('[data-shape]')?.getAttribute('data-shape') ??
              null,
            el: el
              ? {
                  width: el.getAttribute('width'),
                  height: el.getAttribute('height'),
                  rx: el.getAttribute('rx'),
                  d: el.getAttribute('d') ?? null,
                  fill: cs.fill,
                  stroke: cs.stroke,
                  strokeWidth: cs.strokeWidth,
                  bbox: box(el),
                }
              : null,
            bars: [...svg.querySelectorAll('.series rect')].slice(0, 4).map((r) => ({
              width: Number(r.getAttribute('width')),
              height: Number(r.getAttribute('height')),
              box: box(r),
            })),
          };
        }
        /* a line's ends: the first path of the block's svg, its start and end points in sheet px
           (a connector's end sits on its shape's site, docs/archive/rounds/OBJECTS.md 2.3 item 4) */
        const endsOf = (root) => {
          const s = root
            ? root.tagName.toLowerCase() === 'svg'
              ? root
              : root.querySelector('svg')
            : null;
          const el = s ? s.querySelector('path, line, polyline') : null;
          if (
            !el ||
            typeof el.getTotalLength !== 'function' ||
            typeof el.getPointAtLength !== 'function'
          )
            return null;
          try {
            const m = el.getScreenCTM();
            const at = (len) => {
              const p = el.getPointAtLength(len);
              const q = m ? { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f } : p;
              return { x: r1((q.x - sr.x) / k), y: r1((q.y - sr.y) / k) };
            };
            const total = el.getTotalLength();
            return { start: at(0), end: at(total), length: r1(total / k) };
          } catch {
            return null;
          }
        };
        const line = endsOf(inner);
        const lines = {};
        for (const other of lineIds ?? [])
          lines[other] = endsOf(sheet.querySelector(`[data-block="${other}"]`));
        const run = inner
          ? (inner.querySelector('[data-run]') ?? (inner.matches('[data-run]') ? inner : null))
          : null;
        const para = run ? (run.querySelector('.para') ?? run) : null;
        let text = null;
        if (para) {
          const range = document.createRange();
          range.selectNodeContents(para);
          const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          text = {
            /* a computed length inside the sheet is a layout px, which is a sheet px (the stage
               scales the 1600 px sheet by a transform), so no division by k: the word art rows
               read 176 px drawn for a stored 176 (docs/archive/rounds/OBJECTS.md 4.1) */
            fontSize: r1(parseFloat(getComputedStyle(para).fontSize)),
            lines: lines.size,
            box: box(para),
            runBox: box(run),
            sample: (para.textContent ?? '').slice(0, 30),
          };
        }
        const img = inner ? inner.querySelector('img') : null;
        const frameEl = inner ? inner.querySelector('.shot-crop') : null;
        const picture = img
          ? {
              box: box(img),
              frame: box(frameEl),
              trim: frameEl?.getAttribute('data-trim') ?? null,
              natural: [img.naturalWidth, img.naturalHeight],
              objectFit: getComputedStyle(img).objectFit,
            }
          : null;
        const table =
          inner && inner.classList.contains('table')
            ? inner
            : (inner?.querySelector('.table') ?? null);
        let cells = null;
        if (table)
          cells = {
            box: box(table),
            rows: [...table.querySelectorAll('.tr')].map((tr) =>
              [...tr.querySelectorAll('.td')].map(box),
            ),
            rowBoxes: [...table.querySelectorAll('.tr')].map(box),
            cols: getComputedStyle(table).getPropertyValue('--table-cols').trim(),
          };
        const ringEl = [...document.querySelectorAll('.ts-overlay .ts-select.is-selected')].find(
          (el) => !el.classList.contains('is-extra') && !el.classList.contains('is-cells'),
        );
        const ring = box(ringEl ?? null);
        let ringTurn = null;
        const turn = ringEl?.closest('.ts-turn[data-rotated]') ?? null;
        if (turn && ringEl) {
          /* the overlay turns the ring about its centre (Overlay.tsx `turnStyle`): the centre is
             the bounding box's centre, the half extents the ring's own layout size */
          const tb = turn.getBoundingClientRect();
          const cx = (tb.x + tb.width / 2 - sr.x) / k;
          const cy = (tb.y + tb.height / 2 - sr.y) / k;
          const w = ringEl.offsetWidth / k;
          const h = ringEl.offsetHeight / k;
          const angle = angleOf(turn);
          ringTurn = { angle, w: r1(w), h: r1(h), corners: cornersOf(cx, cy, w, h, angle) };
        }
        const readoutEl = document.querySelector('.ts-overlay .ts-readout, .ts-readout');
        const chipEl = document.querySelector('.ts-overlay .ts-select-chip');
        const blocks = {};
        for (const el of sheet.querySelectorAll('.free[data-free]'))
          blocks[el.getAttribute('data-free')] = box(el);
        return {
          k: Math.round(k * 10000) / 10000,
          free: box(free),
          freeLayout,
          inner: box(inner),
          innerTag: inner?.tagName.toLowerCase() ?? null,
          shape,
          line,
          lines,
          text,
          picture,
          cells,
          ring,
          ringTurn,
          /* a group's ring on the members' union (Overlay.tsx .ts-group), beside the anchor's own */
          groupRing: box(document.querySelector('.ts-overlay .ts-group')),
          cellRing: box(document.querySelector('.ts-overlay .ts-cell-ring')),
          rangeRing: box(
            document.querySelector(
              '.ts-overlay .ts-select.is-cells, .ts-stagewrap .ts-select.is-cells',
            ),
          ),
          marquee: box(document.querySelector('.ts-overlay .ts-marquee')),
          readout: readoutEl?.textContent ?? null,
          readoutBox: box(readoutEl),
          chip: chipEl?.textContent ?? null,
          editing: document.querySelector('.ts-stagewrap.ts-editor[data-editing]') !== null,
          frees: Object.keys(blocks),
          blocks,
        };
      },
      [SHEET, id, lines],
    );
  /** A screenshot of the stage (the sheet with its plate) under the run's shots folder, when one is set. */
  t.stageShot = async (name) => {
    if (!report.shots) return null;
    const wrap = (await t.rectOf('.ts-stagewrap.ts-editor')) ?? (await t.sheetRect());
    if (!wrap) return null;
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    const clip = {
      x: Math.max(0, wrap.x - 8),
      y: Math.max(0, wrap.y - 8),
      width: Math.min(size.width, wrap.w + 16),
      height: Math.min(size.height, wrap.h + 16),
    };
    const file = `${report.shots}/${name}.png`;
    await page.screenshot({ path: file, clip }).catch(() => undefined);
    return file;
  };
  /**
   * A drag in `steps` steps with the facts after every step (docs/archive/rounds/OBJECTS.md 2.2's script): the
   * pointer arrives at `from` in 6 steps, `before` runs, the frame `before` is read, the keys are
   * held, the pointer presses and the frame `down` is read after `settle` ms, then each step's
   * frame `step<n>` after `settle` ms, and the release is read at `up+0` (no wait), `up+40`,
   * `up+120` and `up+400`. `shots` names the stage screenshots per frame under the run's shots
   * folder (`<shots>-NN-<tag>.png`); none without it. `idOf(facts)` names the block to read once
   * it exists (a draw makes its block during the drag): with no `id`, each frame is read for the
   * sheet first and again for the block `idOf` answers. Answers `{ frames, from, to }`, each
   * frame `{ tag, i, t, facts }`.
   */
  t.captureDrag = async (
    from,
    to,
    {
      id = null,
      steps = 12,
      settle = 60,
      keys = [],
      shots = null,
      before = null,
      idOf = null,
      lines = [],
    } = {},
  ) => {
    const frames = [];
    const read = async (tag, i, shot = true) => {
      let facts = await t.frameFacts(id, { lines });
      if (id === null && idOf !== null && facts) {
        const found = idOf(facts);
        if (found) facts = await t.frameFacts(found, { lines });
      }
      const file =
        shot && shots ? await t.stageShot(`${shots}-${String(i).padStart(2, '0')}-${tag}`) : null;
      frames.push({ tag, i, t: Date.now(), facts, shot: file ? file.split('/').pop() : null });
      return facts;
    };
    await t.moveHuman({ x: from.x - 30, y: from.y - 20 }, from, 6);
    await sleep(rand(60, 120));
    if (before) await before();
    await read('before', 0);
    for (const key of keys) await page.keyboard.down(key);
    await page.mouse.down();
    await sleep(settle);
    await read('down', 1);
    for (let i = 1; i <= steps; i += 1) {
      const f = i / steps;
      await page.mouse.move(from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f);
      await sleep(settle);
      await read(`step${i}`, i + 1);
    }
    await page.mouse.up();
    for (const key of keys) await page.keyboard.up(key);
    await read('up+0', steps + 2, false);
    await sleep(40);
    await read('up+40', steps + 3);
    await sleep(80);
    await read('up+120', steps + 4);
    await sleep(280);
    await read('up+400', steps + 5);
    return { frames, from, to };
  };
  /** A captured drag from a sheet point by a sheet delta. */
  t.captureSheetDrag = async (from, delta, options = {}) => {
    const p = await t.sheetPoint(from.x, from.y);
    const k = await t.kOf();
    return t.captureDrag(p, { x: p.x + delta.x * k, y: p.y + delta.y * k }, options);
  };
  /** A captured drag from a handle's centre by a sheet delta; null when the handle is not drawn. */
  t.captureHandleDrag = async (control, delta, options = {}) => {
    const h = await t.handleRect(control);
    if (!h) return null;
    const k = await t.kOf();
    const p = t.center(h);
    return t.captureDrag(p, { x: p.x + delta.x * k, y: p.y + delta.y * k }, options);
  };
  /** The facts of the frame tagged `tag` in a capture, or null. */
  t.frameAt = (capture, tag) => capture?.frames?.find((f) => f.tag === tag)?.facts ?? null;
  /** The last gesture's frame record from the window API (`describe().state.gesture`, docs/archive/rounds/OBJECTS.md 2.4), or null on a build without it. */
  t.gestureState = () =>
    page
      .evaluate(() => window.turboslide?.studio?.describe?.()?.state?.gesture ?? null)
      .catch(() => null);
  t.compareFrame = compareFrame;
  t.boxCorners = boxCorners;
  t.cornersDistance = cornersDistance;
  t.readoutsOf = readoutsOf;
  /** One line of a frame's facts for an observed column. */
  t.describeFrame = (facts, outset = 0) => {
    if (!facts) return 'no frame';
    const c = compareFrame(facts.free, facts.ring, { outset });
    return `object ${t.posStr(facts.free)} ring ${t.posStr(facts.ring)} (${c.ok ? 'equal' : `off by ${c.dx}/${c.dy}/${c.dw}/${c.dh}`}); readout ${facts.readout === null ? 'none' : `"${facts.readout}"`}`;
  };
  return t;
}

// -----------------------------------------------------------------------------------------------
// the objects round (docs/archive/rounds/OBJECTS.md 2.6, 6.4): the frame comparison, pure, pinned by
// toolkit.test.mjs. A frame passes when the object's own box on the sheet equals the ring's box
// within the tolerance once the ring's outset is removed (text-ring.ts: a text block's ring sits
// 10 sheet px outside its box on every side; every other ring sits on the box).

const tenth = (n) => Math.round(n * 10) / 10;

/**
 * The object's box against the ring's, the outset removed: `{ ok, dx, dy, dw, dh }` with the
 * differences in sheet px (object minus ring), or `ok` false with a reason when a box is missing.
 */
export function compareFrame(object, ring, { outset = 0, tolerance = 1 } = {}) {
  if (!object || !ring)
    return {
      ok: false,
      dx: null,
      dy: null,
      dw: null,
      dh: null,
      reason: object ? 'no ring' : 'no object',
    };
  const inner = {
    x: ring.x + outset,
    y: ring.y + outset,
    w: ring.w - 2 * outset,
    h: ring.h - 2 * outset,
  };
  const dx = tenth(object.x - inner.x);
  const dy = tenth(object.y - inner.y);
  const dw = tenth(object.w - inner.w);
  const dh = tenth(object.h - inner.h);
  const ok = [dx, dy, dw, dh].every((d) => Math.abs(d) <= tolerance);
  return { ok, dx, dy, dw, dh };
}

/** The four corners of a box `{ x, y, w, h }` turned by `angle` degrees about its centre. */
export function boxCorners(box, angle = 0) {
  const rad = (angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return [
    [-box.w / 2, -box.h / 2],
    [box.w / 2, -box.h / 2],
    [box.w / 2, box.h / 2],
    [-box.w / 2, box.h / 2],
  ].map(([x, y]) => ({ x: tenth(cx + x * c - y * s), y: tenth(cy + x * s + y * c) }));
}

/**
 * The largest distance from a corner of `a` to its nearest corner of `b` (and back), so two
 * corner lists in any order compare; Infinity when a list is empty or missing.
 */
export function cornersDistance(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || b.length === 0)
    return Number.POSITIVE_INFINITY;
  const nearest = (p, list) => Math.min(...list.map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  return tenth(Math.max(...a.map((p) => nearest(p, b)), ...b.map((p) => nearest(p, a))));
}

/**
 * The readouts of a capture's step frames against a pattern: `steps` lists each step's text,
 * `every` is true when every step matched, `afterRelease` is the readout at `up+400` (null when
 * the readout left, as it should). A capture without step frames answers `every` false.
 */
export function readoutsOf(capture, pattern) {
  const frames = capture?.frames ?? [];
  const steps = frames.filter((f) => /^step\d+$/.test(f.tag)).map((f) => f.facts?.readout ?? null);
  const last = frames.find((f) => f.tag === 'up+400');
  return {
    steps,
    every: steps.length > 0 && steps.every((s) => s !== null && pattern.test(s)),
    afterRelease: last ? (last.facts?.readout ?? null) : undefined,
  };
}

// -----------------------------------------------------------------------------------------------
// the pixel reader, ported from docs/gslides-parity/return/audit-chrome/audit-chrome.mjs (the
// return round, docs/archive/rounds/RETURN.md 4.4): `chrome.split.one-box` and `chrome.separators.once` pass
// only when read from pixels, because audit-chrome row 9 found the computed style asking for one
// token while the pixels showed ink on ink.

/** Decodes an 8 bit non interlaced PNG (zlib alone) into `{ width, height, pixel(x, y) }`. */
export function decodePng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i += 1) if (buf[i] !== sig[i]) throw new Error('not a PNG');
  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  let bitDepth = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced PNG');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8) throw new Error(`bit depth ${bitDepth}`);
  const channels = { 2: 3, 6: 4, 0: 1, 4: 2 }[colorType];
  if (!channels) throw new Error(`color type ${colorType}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(height * stride);
  let p = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[p];
    p += 1;
    const line = raw.subarray(p, p + stride);
    p += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i += 1) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      switch (filter) {
        case 0:
          break;
        case 1:
          v += a;
          break;
        case 2:
          v += b;
          break;
        case 3:
          v += (a + b) >> 1;
          break;
        case 4: {
          const pp = a + b - c;
          const pa = Math.abs(pp - a);
          const pb = Math.abs(pp - b);
          const pc = Math.abs(pp - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          break;
        }
        default:
          throw new Error(`filter ${filter}`);
      }
      cur[i] = v & 255;
    }
  }
  const pixel = (x, y) => {
    const i = y * stride + x * channels;
    return channels >= 3 ? [out[i], out[i + 1], out[i + 2]] : [out[i], out[i], out[i]];
  };
  return { width, height, pixel };
}
export const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const lum = ([r, g, b]) => {
  const f = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const TONE = /okl(?:ch|ab)\([^)]*\)/g;

/** A value of any shape with the `oklch()` and `oklab()` colours in its strings as `rgba()`. */
export function rgbText(value) {
  if (typeof value === 'string')
    return value.replace(TONE, (css) => {
      const c = drawnColor(css);
      return c === null ? css : `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})`;
    });
  if (Array.isArray(value)) return value.map(rgbText);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rgbText(v)]));
  return value;
}

/** The WCAG contrast of two rgb triples. */
export const contrast = (a, b) => {
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
const differs = (a, b, tol = 8) => a.some((v, i) => Math.abs(v - b[i]) > tol);
/**
 * The colour segments along a list of pixels: each segment is a run of pixels within tolerance of
 * its first pixel, with its start, its thickness in pixels, its colour and its contrast against the
 * segment before it. A 1 px hairline between two grounds reads as a segment of thickness 1; two
 * hairlines drawn by two rows read as thickness 2 (or two adjacent thin segments); a missing line
 * reads as one long segment.
 */
export function segmentsAlong(img, points, key) {
  const out = [];
  if (points.length === 0) return out;
  const inside = ([x, y]) => x >= 0 && y >= 0 && x < img.width && y < img.height;
  const pts = points.filter(inside);
  if (pts.length === 0) return out;
  let start = 0;
  let color = img.pixel(...pts[0]);
  for (let i = 1; i <= pts.length; i += 1) {
    const c = i < pts.length ? img.pixel(...pts[i]) : null;
    if (c === null || differs(c, color)) {
      const prev = out.at(-1);
      const seg = {
        [key]: pts[start][key === 'y' ? 1 : 0],
        thickness: i - start,
        color: hex(color),
      };
      if (prev) seg.contrastToPrevious = Number(contrast(color, prev.rgb).toFixed(2));
      seg.rgb = color;
      out.push(seg);
      if (c) {
        start = i;
        color = c;
      }
    }
  }
  return out.map(({ rgb, ...s }) => s);
}
export function runsAlongColumn(img, x, y0, y1) {
  const pts = [];
  for (let y = Math.max(0, y0); y <= y1; y += 1) pts.push([x, y]);
  return segmentsAlong(img, pts, 'y');
}
export function runsAlongRow(img, y, x0, x1) {
  const pts = [];
  for (let x = Math.max(0, x0); x <= x1; x += 1) pts.push([x, y]);
  return segmentsAlong(img, pts, 'x');
}
/**
 * The thin runs of a seam scan: the segments of 1 to 4 px thickness between two grounds, which
 * are the drawn lines (a ground reads as a long segment). A seam that holds one thin run of
 * thickness 1 is drawn once; two thin runs or one of thickness 2 is a doubled line; none is a
 * missing line.
 */
export function thinRuns(runs, max = 4) {
  return runs.filter((r) => r.thickness >= 1 && r.thickness <= max);
}

// -----------------------------------------------------------------------------------------------
// the polish round (docs/archive/rounds/POLISH.md 5.1): the pixel and box reads, pure, pinned by toolkit.test.mjs

/** The colour of a decoded shot at a point, `{ rgb, hex }`, or null outside it. */
export function pixelAt(img, x, y) {
  const px = Math.round(x);
  const py = Math.round(y);
  if (!img || px < 0 || py < 0 || px >= img.width || py >= img.height) return null;
  const rgb = img.pixel(px, py);
  return { rgb, hex: hex(rgb) };
}

/**
 * The colours inside a box of a decoded shot, sampled every `step` px inside an `inset`:
 * `{ count, mean, distinct, dominant: { hex, share } }`; `count` 0 for a box outside the shot.
 * `tolerance` groups colours within that distance per channel as one.
 */
export function sampleBox(img, box, { inset = 0, step = 2, tolerance = 6 } = {}) {
  const out = { count: 0, mean: [0, 0, 0], distinct: 0, dominant: null, colors: [] };
  if (!img || !box) return out;
  const x0 = Math.max(0, Math.ceil(box.x + inset));
  const y0 = Math.max(0, Math.ceil(box.y + inset));
  const x1 = Math.min(img.width - 1, Math.floor(box.x + box.w - inset - 1));
  const y1 = Math.min(img.height - 1, Math.floor(box.y + box.h - inset - 1));
  const groups = [];
  const sum = [0, 0, 0];
  for (let y = y0; y <= y1; y += step)
    for (let x = x0; x <= x1; x += step) {
      const rgb = img.pixel(x, y);
      out.count += 1;
      for (let i = 0; i < 3; i += 1) sum[i] += rgb[i];
      const group = groups.find((g) => g.rgb.every((v, i) => Math.abs(v - rgb[i]) <= tolerance));
      if (group) group.count += 1;
      else groups.push({ rgb, count: 1 });
    }
  if (out.count === 0) return out;
  out.mean = sum.map((v) => Math.round(v / out.count));
  groups.sort((a, b) => b.count - a.count);
  out.distinct = groups.length;
  out.colors = groups.slice(0, 6).map((g) => ({ hex: hex(g.rgb), count: g.count }));
  out.dominant = {
    hex: hex(groups[0].rgb),
    share: Math.round((groups[0].count / out.count) * 1000) / 1000,
  };
  return out;
}

/** True when two boxes overlap by more than `tolerance` px on both axes. */
export function boxIntersects(a, b, tolerance = 0) {
  if (!a || !b) return false;
  return (
    a.x + a.w - tolerance > b.x &&
    b.x + b.w - tolerance > a.x &&
    a.y + a.h - tolerance > b.y &&
    b.y + b.h - tolerance > a.y
  );
}

/** True when `inner` sits inside `outer` on every side within `tolerance` px. */
export function boxInside(inner, outer, tolerance = 0) {
  if (!inner || !outer) return false;
  return (
    inner.x >= outer.x - tolerance &&
    inner.y >= outer.y - tolerance &&
    inner.x + inner.w <= outer.x + outer.w + tolerance &&
    inner.y + inner.h <= outer.y + outer.h + tolerance
  );
}

/** The gap between two boxes on each axis (negative when they overlap on that axis). */
export function boxGap(a, b) {
  if (!a || !b) return null;
  const dx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  return { dx: Math.round(dx * 10) / 10, dy: Math.round(dy * 10) / 10 };
}

/** The boundary points: an x on each horizontal seam where nothing but the rows sits (audit-chrome.mjs). */
export const boundaryPoints = (page) =>
  page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const rect = (s) => q(s)?.getBoundingClientRect() ?? null;
    const title = rect('.ts-title-row');
    const menubar = rect('.ts-menubar');
    const toolbar = rect('.ts-toolbar');
    const sb = rect('.pt-viewer.is-editor > .pt-sb');
    /* the head anywhere under the filmstrip column: the product round's overlay filmstrip
       wraps it (docs/archive/rounds/PRODUCT.md section 2 rank 25) */
    const sbHead = rect('.pt-viewer.is-editor > .pt-sb .pt-sb-head');
    const notesSlot = rect('.pt-viewer.is-editor > .pt-main > .ts-notes-slot');
    const notes = rect('.pt-viewer.is-editor > .pt-main > .ts-notes-slot > .ts-notes');
    const bottom = rect('.ts-bottombar');
    const rpanel = rect('.pt-viewer.is-editor > .ts-rpanel');
    const main = rect('.pt-viewer.is-editor > .pt-main');
    /* an x where the point above and below the seam is the row itself (no control) */
    const clearX = (y, candidates, accept) => {
      for (const x of candidates) {
        const a = document.elementFromPoint(x, y - 3);
        const b = document.elementFromPoint(x, y + 3);
        if (a && b && accept(a) && accept(b)) return x;
      }
      return candidates[0];
    };
    const isRowish = (el) =>
      /ts-title-row|ts-title-l|ts-title-r|ts-menubar|ts-toolbar|ts-tb-tail|ts-tb-spring|ts-tb-head|pt-stagewrap|ts-stage|pt-stage|ts-notes|ts-bottombar|pt-sb|ts-film|pt-viewer|pt-main|ts-notes-slot/.test(
        typeof el.className === 'string' ? el.className : '',
      );
    const xs = [];
    for (let x = 300; x < Math.min(1400, window.innerWidth - 40); x += 20) xs.push(x);
    const box = (r) => (r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null);
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      title: box(title),
      menubar: box(menubar),
      toolbar: box(toolbar),
      sb: box(sb),
      sbHead: box(sbHead),
      notesSlot: box(notesSlot),
      notes: box(notes),
      bottom: box(bottom),
      rpanel: box(rpanel),
      main: box(main),
      titleMenubar: title
        ? { y: Math.round(title.bottom), x: clearX(Math.round(title.bottom), xs, isRowish) }
        : null,
      menubarToolbar: menubar
        ? { y: Math.round(menubar.bottom), x: clearX(Math.round(menubar.bottom), xs, isRowish) }
        : null,
      toolbarSheet: toolbar
        ? {
            y: Math.round(toolbar.bottom),
            x: clearX(
              Math.round(toolbar.bottom),
              xs.filter((x) => (sb ? x > sb.right + 10 : true)),
              isRowish,
            ),
          }
        : null,
      toolbarFilmstrip:
        toolbar && sb
          ? { y: Math.round(toolbar.bottom), x: Math.round(sb.x + sb.width / 2) }
          : null,
      filmstripHead: sbHead
        ? { y: Math.round(sbHead.bottom), x: Math.round(sbHead.x + sbHead.width / 2) }
        : null,
      notesDivider: notesSlot
        ? { y: Math.round(notesSlot.top), x: Math.round(notesSlot.x + notesSlot.width * 0.25) }
        : null,
      notesBottom: bottom
        ? { y: Math.round(bottom.top), x: Math.round((main?.x ?? 300) + 80) }
        : null,
      /* an x inside the filmstrip's gutter first: at 900 px the cards fill the column and the
         centre point crossed a card's number (the first chrome run read a jumble of six colours) */
      filmstripBottom:
        bottom && sb
          ? {
              y: Math.round(bottom.top),
              x: clearX(
                Math.round(bottom.top),
                [
                  Math.round(sb.x + 4),
                  Math.round(sb.x + 10),
                  Math.round(sb.x + sb.width / 2),
                  Math.round(sb.right - 6),
                ],
                isRowish,
              ),
            }
          : null,
      filmstripEdge: sb ? { x: Math.round(sb.right), y: Math.round(sb.y + sb.height / 2) } : null,
      filmstripEdgeUpper: sb ? { x: Math.round(sb.right), y: Math.round(sb.y + 30) } : null,
      rpanelEdge:
        rpanel && rpanel.width > 0
          ? { x: Math.round(rpanel.x), y: Math.round(rpanel.y + rpanel.height / 2) }
          : null,
    };
  });

/**
 * The nine seams of docs/archive/rounds/RETURN.md 4.4 in the order the row reads them: the two seams along the
 * bottom bar left with the bar in the product round (docs/archive/rounds/PRODUCT.md section 2 rank 25; b1 R6).
 */
export const SEAM_NAMES = Object.freeze([
  'title -> menu bar',
  'menu bar -> toolbar',
  'toolbar -> sheet',
  'toolbar -> filmstrip',
  'filmstrip head -> cards',
  'stage -> notes pane',
  'filmstrip -> sheet (vertical)',
  'filmstrip -> sheet, upper (vertical)',
  'sheet -> right panel (vertical)',
]);

/** Reads the lines at every seam from the whole editor screenshot (1x). */
export const seamsFromShot = (img, pts, scale = 1) => {
  const out = {};
  const col = (name, p, span = 6) => {
    if (!p) return;
    out[name] = {
      at: p,
      runs: runsAlongColumn(
        img,
        Math.round(p.x * scale),
        Math.round((p.y - span) * scale),
        Math.round((p.y + span) * scale),
      ).map((r) => ({ ...r, y: r.y / scale, thickness: r.thickness / scale })),
    };
  };
  const rowScan = (name, p, span = 6) => {
    if (!p) return;
    out[name] = {
      at: p,
      runs: runsAlongRow(
        img,
        Math.round(p.y * scale),
        Math.round((p.x - span) * scale),
        Math.round((p.x + span) * scale),
      ).map((r) => ({ ...r, x: r.x / scale, thickness: r.thickness / scale })),
    };
  };
  col('title -> menu bar', pts.titleMenubar);
  col('menu bar -> toolbar', pts.menubarToolbar);
  col('toolbar -> sheet', pts.toolbarSheet);
  col('toolbar -> filmstrip', pts.toolbarFilmstrip);
  col('filmstrip head -> cards', pts.filmstripHead);
  col('stage -> notes pane', pts.notesDivider);
  rowScan('filmstrip -> sheet (vertical)', pts.filmstripEdge);
  rowScan('filmstrip -> sheet, upper (vertical)', pts.filmstripEdgeUpper);
  rowScan('sheet -> right panel (vertical)', pts.rpanelEdge);
  return out;
};

/**
 * The split button's own seam, read from a 1x screenshot: the divider between the halves at mid
 * height, and the pixels 1, 2 and 4 px under the top edge, where a corner on each half would
 * leave a notch of paper (audit-chrome row 9). The reads span 6 px either side of the seam and
 * never reach the box's outer corners, which the caller reads from the computed style (6 px from
 * the design round, docs/DESIGN.md 3.1 and 11; 8 px before it). `presentRect` and `arrowRect` are
 * the halves' viewport boxes, `cropOrigin` the screenshot's origin in viewport px
 * (`{ x: 0, y: 0 }` for the whole page).
 */
export const splitSeamFromShot = (img, presentRect, arrowRect, cropOrigin = { x: 0, y: 0 }) => {
  const x0 = Math.round(presentRect.x + presentRect.w - 6 - cropOrigin.x);
  const x1 = Math.round(arrowRect.x + 6 - cropOrigin.x);
  const at = (dy) => Math.round(presentRect.y + dy - cropOrigin.y);
  return {
    mid: runsAlongRow(img, at(presentRect.h / 2), x0, x1),
    top1: runsAlongRow(img, at(1), x0, x1),
    top2: runsAlongRow(img, at(2), x0, x1),
    top4: runsAlongRow(img, at(4), x0, x1),
  };
};
