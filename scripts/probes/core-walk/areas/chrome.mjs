// The chrome (docs/archive/rounds/RETURN.md section 4, section 5 `chrome.*` with the driver `probe --core`):
// the Slideshow split button read from pixels (one box, the divider, no notch), its hover, its
// click, the chevron's menu and its alignment, Enter, Space, ArrowDown and Tab, its ARIA, its
// collapse at 900 px; the nine seams read from a 1x screenshot in both appearances at 1440 and
// at 900; the toolbar dividers; the right cluster's gaps and heights; the comments glyph as a
// toggle. The pixel reads are the toolkit's port of audit-chrome.mjs (RETURN.md 4.4): a computed
// style can ask for a token the pixels never show (audit-chrome row 9), so these rows read the
// screenshot. The chrome feature is unparkable (RETURN.md rule 2): a red row here blocks the ship.
// The vector round (docs/archive/rounds/VECTOR.md section 3, 6.1) adds the `menus.*` rows, the chrome's too: the
// icons of the Insert and Format rows read from the menu bar and the right click menus with the
// switch on, and the one family rule over every menu and the toolbar dropdowns.

import { menuIds } from '../../menus.mjs';

export const NAME = 'chrome';
export const IDS = [
  'chrome.split.one-box',
  'chrome.split.hover-no-inversion',
  'chrome.split.click-show',
  'chrome.split.chevron-menu-aligned',
  'chrome.split.enter-chevron',
  'chrome.split.enter-label',
  'chrome.split.space-both',
  'chrome.split.arrow-down-label',
  'chrome.split.tab-order',
  'chrome.split.aria',
  'chrome.split.collapse-900',
  'chrome.separators.once',
  'chrome.separators.toolbar-dividers',
  'chrome.cluster.gaps-heights',
  'chrome.comments-glyph.toggle',
  /* the product round (docs/archive/rounds/PRODUCT.md 8.1) */
  'chrome.bottom-bar.removed',
  'chrome.menu.no-tooltip-with-submenu',
  'chrome.menu.escape-focus-stage',
  'chrome.presence.tooltip',
  'chrome.contrast.titanium-light',
  'chrome.disabled.token-both-appearances',
  'chrome.field.boundary-3-1',
  'chrome.hover.ground',
  'chrome.floating.edge-frame',
  'chrome.focus.one-ring-rule',
  'chrome.filmstrip.one-ring',
  'chrome.tooltip.none-on-focus-in-menus',
  'chrome.menu.plate-fits-labels',
  'chrome.menu.no-mnemonics-mac',
  'chrome.select.one-rule',
  'chrome.check.draws-check',
  'chrome.toolbar.bold-follows-selection',
  /* the vector round (docs/archive/rounds/VECTOR.md 3, 6.1): the icons on the visual rows, the chrome's rows */
  'menus.icons.insert-rows',
  'menus.icons.format-rows',
  'menus.icons.one-family',
];

const VIEWPORT = { width: 1440, height: 900 };

export async function run(t) {
  const { page } = t;
  const T = t.deck.titleSlide;
  await t.clickCard(T);
  await t.clearAll();

  /** The viewport boxes and computed edges of the right cluster's controls. */
  const cluster = async () =>
    t.rgbText(
      await page.evaluate(() => {
        const read = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return {
            x: r.x,
            y: r.y,
            w: r.width,
            h: r.height,
            right: r.right,
            radius: cs.borderRadius,
            background: cs.backgroundColor,
            color: cs.color,
            borderLeft: `${cs.borderLeftWidth} ${cs.borderLeftColor}`,
            border: `${cs.borderTopWidth} ${cs.borderTopColor}`,
            opacity: cs.opacity,
            visible:
              el.getClientRects().length > 0 && cs.visibility !== 'hidden' && cs.display !== 'none',
          };
        };
        return {
          viewport: window.innerWidth,
          row: read('.ts-title-row'),
          presence: read('[data-control="title.presence"]'),
          more: read('[data-control="presence.more"]'),
          /* the product round's two slots (docs/archive/rounds/PRODUCT.md 6.1, section 2 rank 25): Assist before the comments glyph, the side panel toggle after it */
          assistSlot: read('[data-control="title.assist.slot"]'),
          commentsSlot: read('[data-control="title.comments.slot"]'),
          comments: read('[data-control="title.comments"]'),
          panelSlot: read('[data-control="title.sidePanel.slot"]'),
          inboxSlot: read('[data-control="title.inbox.slot"]'),
          inbox: read('[data-control="title.inbox"]'),
          split: read('[data-control="present.split"]'),
          open: read('[data-control="present.open"]'),
          arrow: read('[data-control="present.arrow"]'),
          label: read('[data-control="present.open"] .pt-lb'),
          share: read('[data-control="share.open"]'),
          /* Sign In as text after Share for a visitor who can sign in (Round 1 push B3b#9) */
          signIn: read('[data-control="title.signIn"]'),
          theme: document.documentElement.getAttribute('data-theme'),
        };
      }),
    );
  const themeNow = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  /** Tools > Preferences > Appearance > light or dark through the product (the row itself is the view area's; under Tools > Preferences since Round 1, docs/NEXT.md 4.1.3 item 20). */
  const setChrome = async (appearance) => {
    if ((await themeNow()) === appearance) return true;
    const r = await t.reachRow(
      'tools',
      'tools.preferences',
      'tools.preferences.appearance',
      `tools.preferences.appearance.${appearance}`,
    );
    if (!r.present) return false;
    await t.menuPath(
      'tools',
      'tools.preferences',
      'tools.preferences.appearance',
      `tools.preferences.appearance.${appearance}`,
    );
    return (
      (await t.pollUntil(themeNow, (x) => x === appearance, 5000).catch(themeNow)) === appearance
    );
  };
  /** Both appearances, starting from the current one and coming back to it. */
  const eachAppearance = async (fn) => {
    const start = await themeNow();
    const other = start === 'dark' ? 'light' : 'dark';
    const out = {};
    out[start] = await fn(start);
    const switched = await setChrome(other);
    out[other] = switched
      ? await fn(other)
      : { error: `View > Appearance > ${other} not reachable` };
    await setChrome(start);
    return out;
  };

  await t.step(
    'chrome.split.one-box',
    'read the Slideshow control from a 1x screenshot, both appearances',
    'one 40 px ink pill whose halves draw no ground, no corner and no edge of their own; nothing marks the seam',
    async () => {
      await t.clearAll();
      const result = await eachAppearance(async (appearance) => {
        const c = await cluster();
        if (!c.split || !c.open || !c.arrow) return { error: 'no split button in the title row' };
        const img = await t.shotPixels();
        const seam = t.splitSeamFromShot(img, c.open, c.arrow);
        const words = (runs) => runs.map((r) => `${r.color}x${r.thickness}`).join(' ');
        const plain = [seam.mid, seam.top2, seam.top4].every((runs) => runs.length === 1);
        const clear = (half) => /^rgba\(0, 0, 0, 0\)$/.test(half.background);
        return {
          appearance,
          box: `${Math.round(c.split.w)}x${Math.round(c.split.h)} radius ${c.split.radius}`,
          halves: `${c.open.background}, ${c.arrow.background}`,
          seam: `mid ${words(seam.mid)}; 2 px down ${words(seam.top2)}; 4 px down ${words(seam.top4)}`,
          ok:
            Math.round(c.split.h) === 40 &&
            parseFloat(c.split.radius) >= 20 &&
            clear(c.open) &&
            clear(c.arrow) &&
            plain,
        };
      });
      const both = Object.values(result);
      return {
        ok: both.length === 2 && both.every((r) => r.ok === true),
        observed: both
          .map((r) =>
            r.error ? r.error : `${r.appearance}: box ${r.box}; halves ${r.halves}; ${r.seam}`,
          )
          .join(' | '),
      };
    },
  );

  await t.step(
    'chrome.split.hover-no-inversion',
    'hover the Slideshow half, then the chevron half',
    'the hovered half alone takes a tone and nothing inverts',
    async () => {
      await t.clearAll();
      const rest = await cluster();
      await page.mouse.move(rest.open.x + rest.open.w / 2, rest.open.y + rest.open.h / 2);
      await t.sleep(300);
      const overOpen = await cluster();
      await page.mouse.move(rest.arrow.x + rest.arrow.w / 2, rest.arrow.y + rest.arrow.h / 2);
      await t.sleep(300);
      const overArrow = await cluster();
      await page.mouse.move(rest.row.x + 20, rest.row.y + rest.row.h + 200);
      await t.sleep(200);
      const same = (a, b) => a.background === b.background && a.color === b.color;
      const toned = (before, after) =>
        after.background !== before.background &&
        after.color === before.color &&
        after.background !== rest.split.background;
      const ok =
        toned(rest.open, overOpen.open) &&
        same(overOpen.arrow, rest.arrow) &&
        overOpen.split.background === rest.split.background &&
        toned(rest.arrow, overArrow.arrow) &&
        same(overArrow.open, rest.open) &&
        overArrow.split.background === rest.split.background;
      return {
        ok,
        observed: `pill ${rest.split.background}; label half ${rest.open.background}/${rest.open.color} -> hovered ${overOpen.open.background}/${overOpen.open.color} (chevron then ${overOpen.arrow.background}); chevron half ${rest.arrow.background} -> hovered ${overArrow.arrow.background}/${overArrow.arrow.color} (label then ${overArrow.open.background})`,
      };
    },
  );

  const showOpen = () => t.has('[data-control="present.show"]');
  const leaveShow = async () => {
    await t.press('Escape');
    await page
      .locator('[data-control="present.show"]')
      .waitFor({ state: 'detached', timeout: 8000 })
      .catch(() => undefined);
    await t.sleep(300);
  };
  await t.step(
    'chrome.split.click-show',
    'click the Slideshow half, Escape',
    'the show opens from the current slide; Escape leaves',
    async () => {
      await t.clearAll();
      await t.clickControl('present.open');
      const open = await t.pollUntil(showOpen, (x) => x, 8000).catch(showOpen);
      const slide = await page.evaluate(
        () =>
          document
            .querySelector(
              '.ts-stagewrap.is-present .pt-slide:not(.is-leaving), .pt-viewer.is-present .pt-slide:not(.is-leaving)',
            )
            ?.getAttribute('data-slide-id') ?? null,
      );
      await leaveShow();
      const gone = !(await showOpen());
      return {
        ok: open && gone,
        observed: `show ${open} (slide ${slide ?? 'unread'}); left on Escape ${gone}`,
      };
    },
  );

  const menuFacts = () =>
    page.evaluate(() => {
      const menu = document.getElementById('ts-menu-slideshow');
      const arrow = document.querySelector('[data-control="present.arrow"]');
      const split = document.querySelector('[data-control="present.split"]');
      const r = menu?.getBoundingClientRect();
      return {
        open: menu !== null && menu.getClientRects().length > 0,
        right: r ? Math.round(r.right * 10) / 10 : null,
        left: r ? Math.round(r.left * 10) / 10 : null,
        controlRight: split ? Math.round(split.getBoundingClientRect().right * 10) / 10 : null,
        expanded: arrow?.getAttribute('aria-expanded') ?? null,
        controls: arrow?.getAttribute('aria-controls') ?? null,
        focus:
          document.activeElement?.getAttribute('data-control') ??
          document.activeElement?.tagName.toLowerCase() ??
          null,
        firstRowFocused: document.activeElement?.closest('#ts-menu-slideshow') !== null,
      };
    });
  await t.step(
    'chrome.split.chevron-menu-aligned',
    'click the chevron; read the menu; Escape',
    "the menu's right edge within 1 px of the control's, aria-expanded true and aria-controls naming the mounted menu; Escape closes, aria-controls leaves, focus returns",
    async () => {
      await t.clearAll();
      await t.clickControl('present.arrow');
      const open = await t.pollUntil(menuFacts, (f) => f.open, 5000).catch(menuFacts);
      await t.press('Escape');
      const closed = await t.pollUntil(menuFacts, (f) => !f.open, 5000).catch(menuFacts);
      const aligned =
        open.right !== null &&
        open.controlRight !== null &&
        Math.abs(open.right - open.controlRight) <= 1;
      return {
        ok:
          open.open &&
          aligned &&
          open.expanded === 'true' &&
          open.controls === 'ts-menu-slideshow' &&
          !closed.open &&
          closed.controls === null &&
          closed.focus === 'present.arrow',
        observed: `menu open ${open.open}, x ${open.left} to ${open.right} against the control's right ${open.controlRight} (aligned ${aligned}); aria-expanded ${open.expanded}, aria-controls ${open.controls}; after Escape open ${closed.open}, aria-controls ${closed.controls}, focus ${closed.focus}`,
      };
    },
  );

  /** Focuses a title row control without a click and presses a key, reading defaultPrevented from a window listener. */
  const keyOn = async (control, key) => {
    await page.evaluate((c) => {
      window.__b4Prevented = null;
      const el = document.querySelector(`[data-control="${c}"]`);
      el?.focus();
      window.addEventListener(
        'keydown',
        (e) => {
          if (e.key === (c ? e.key : e.key)) window.__b4Prevented = e.defaultPrevented;
        },
        { once: true },
      );
    }, control);
    await t.sleep(100);
    await page.keyboard.press(key);
    await t.sleep(400);
    return page.evaluate(() => window.__b4Prevented);
  };
  const selectTitle = async () => {
    const head = t.deck.head;
    const block = head ? await t.blockOfRun(head) : null;
    if (!block) return false;
    const info = await t.runInfo(head);
    const { facts } = await t.clickSelect(block, {
      x: info.rect.x + info.rect.w / 2,
      y: info.rect.y + info.rect.h / 2,
    });
    return facts.selected && !facts.editing;
  };

  await t.step(
    'chrome.split.enter-chevron',
    'nothing selected: focus the chevron, Enter; then with the title selected by one click',
    "the menu opens both times and the key's defaultPrevented reads false",
    async () => {
      await t.clearAll();
      const p1 = await keyOn('present.arrow', 'Enter');
      const m1 = await menuFacts();
      await t.press('Escape');
      await t.sleep(300);
      const selected = await selectTitle();
      const p2 = await keyOn('present.arrow', 'Enter');
      const m2 = await menuFacts();
      await t.press('Escape');
      await t.sleep(200);
      await t.clearAll();
      return {
        ok: m1.open && p1 === false && selected && m2.open && p2 === false,
        observed: `nothing selected: menu ${m1.open}, defaultPrevented ${p1}; title selected ${selected}: menu ${m2.open}, defaultPrevented ${p2}`,
      };
    },
  );
  await t.step(
    'chrome.split.enter-label',
    'focus the Slideshow half, Enter',
    'the show opens',
    async () => {
      await t.clearAll();
      const prevented = await keyOn('present.open', 'Enter');
      const open = await t.pollUntil(showOpen, (x) => x, 5000).catch(showOpen);
      if (open) await leaveShow();
      return { ok: open, observed: `show ${open}; defaultPrevented ${prevented}` };
    },
  );
  await t.step(
    'chrome.split.space-both',
    'Space on the chevron; Space on the label',
    'the menu opens; the show opens',
    async () => {
      await t.clearAll();
      await keyOn('present.arrow', 'Space');
      const menu = (await menuFacts()).open;
      await t.press('Escape');
      await t.sleep(300);
      await keyOn('present.open', 'Space');
      const show = await t.pollUntil(showOpen, (x) => x, 5000).catch(showOpen);
      if (show) await leaveShow();
      return { ok: menu && show, observed: `menu on Space ${menu}; show on Space ${show}` };
    },
  );
  await t.step(
    'chrome.split.arrow-down-label',
    'focus the Slideshow half, ArrowDown; Escape',
    'the menu opens with its first row focused; Escape returns focus to the Slideshow half',
    async () => {
      await t.clearAll();
      await keyOn('present.open', 'ArrowDown');
      const m = await menuFacts();
      await t.press('Escape');
      const after = await t.pollUntil(menuFacts, (f) => !f.open, 4000).catch(menuFacts);
      return {
        ok: m.open && m.firstRowFocused && !after.open && after.focus === 'present.open',
        observed: `menu ${m.open}, focus in the menu ${m.firstRowFocused} (${m.focus}); after Escape open ${after.open}, focus ${after.focus}`,
      };
    },
  );
  await t.step(
    'chrome.split.tab-order',
    'focus the Slideshow half, Tab, with nothing selected and with the title selected',
    'the chevron takes the focus both times and the canvas selection does not move',
    async () => {
      await t.clearAll();
      await page.evaluate(() => document.querySelector('[data-control="present.open"]')?.focus());
      await page.keyboard.press('Tab');
      await t.sleep(200);
      const f1 = await page.evaluate(
        () =>
          document.activeElement?.getAttribute('data-control') ??
          document.activeElement?.tagName.toLowerCase(),
      );
      const selected = await selectTitle();
      const chipBefore = await t.chip();
      await page.evaluate(() => document.querySelector('[data-control="present.open"]')?.focus());
      await page.keyboard.press('Tab');
      await t.sleep(200);
      const f2 = await page.evaluate(
        () =>
          document.activeElement?.getAttribute('data-control') ??
          document.activeElement?.tagName.toLowerCase(),
      );
      const chipAfter = await t.chip();
      await t.clearAll();
      return {
        ok:
          f1 === 'present.arrow' && selected && f2 === 'present.arrow' && chipAfter === chipBefore,
        observed: `nothing selected: Tab -> ${f1}; title selected ${selected} (chip "${chipBefore}"): Tab -> ${f2}, chip after "${chipAfter}"`,
      };
    },
  );
  await t.step(
    'chrome.split.aria',
    'read the wrapper and the chevron, closed and open',
    'a group labelled Slideshow; aria-haspopup menu, aria-expanded, aria-controls only while the menu is mounted',
    async () => {
      await t.clearAll();
      const read = () =>
        page.evaluate(() => {
          const split = document.querySelector('[data-control="present.split"]');
          const arrow = document.querySelector('[data-control="present.arrow"]');
          return {
            role: split?.getAttribute('role') ?? null,
            label: split?.getAttribute('aria-label') ?? null,
            haspopup: arrow?.getAttribute('aria-haspopup') ?? null,
            expanded: arrow?.getAttribute('aria-expanded') ?? null,
            controls: arrow?.getAttribute('aria-controls') ?? null,
            mounted: document.getElementById('ts-menu-slideshow') !== null,
          };
        });
      const closed = await read();
      await t.clickControl('present.arrow');
      await t.pollUntil(menuFacts, (f) => f.open, 5000).catch(() => undefined);
      const open = await read();
      await t.press('Escape');
      await t.sleep(300);
      return {
        ok:
          closed.role === 'group' &&
          closed.label === 'Slideshow' &&
          closed.haspopup === 'menu' &&
          closed.expanded === 'false' &&
          closed.controls === null &&
          !closed.mounted &&
          open.expanded === 'true' &&
          open.controls === 'ts-menu-slideshow' &&
          open.mounted,
        observed: `closed ${JSON.stringify(closed)}; open ${JSON.stringify(open)}`,
      };
    },
  );

  await t.step(
    'chrome.split.collapse-900',
    'the viewport at 900 px wide',
    'the word leaves and both halves stay in a 40 px pill, each 32 px wide or more',
    async () => {
      await t.clearAll();
      await page.setViewportSize({ width: 900, height: 900 });
      await t.sleep(700);
      const c = await cluster();
      await page.setViewportSize(VIEWPORT);
      await t.sleep(500);
      const labelGone = !c.label || !c.label.visible || c.label.w === 0;
      return {
        ok:
          c.viewport === 900 &&
          labelGone &&
          Math.round(c.split.h) === 40 &&
          c.open.w >= 32 &&
          c.arrow.w >= 32 &&
          c.share !== null &&
          c.split.right <= 900,
        observed: `viewport ${c.viewport}; word visible ${!labelGone}; split ${Math.round(c.split.w)}x${Math.round(c.split.h)} px (label half ${Math.round(c.open.w)}, chevron ${Math.round(c.arrow.w)}); Share ${Math.round(c.share?.w ?? 0)}`,
      };
    },
  );

  /** The seams read from a 1x screenshot at the current viewport, with the Comments panel open. */
  /** The Comments panel open for the right panel seam (the 900 px pass closes it). */
  const ensureCommentsPanel = async () => {
    if (await t.visible('panel.comments')) return true;
    await t.clickControl('title.comments');
    return t
      .pollUntil(
        () => t.visible('panel.comments'),
        (x) => x,
        5000,
      )
      .catch(() => t.visible('panel.comments'));
  };
  const readSeams = async (width) => {
    if (width !== VIEWPORT.width) await page.setViewportSize({ width, height: 900 });
    else await ensureCommentsPanel();
    await t.sleep(600);
    const pts = await t.boundaryPoints();
    const img = await t.shotPixels();
    const seams = t.seamsFromShot(img, pts);
    const out = {};
    for (const [name, seam] of Object.entries(seams)) {
      const thin = seam.runs.filter((r) => r.thickness >= 1 && r.thickness <= 4);
      const hairline = thin.filter((r) => (r.contrastToPrevious ?? 1) >= 1.2);
      out[name] = {
        thin: thin.map((r) => `${r.color}x${r.thickness}`).join(' ') || 'none',
        ok: hairline.length === 0,
      };
    }
    if (width !== VIEWPORT.width) await page.setViewportSize(VIEWPORT);
    await t.sleep(400);
    return { seams: out, present: Object.keys(seams) };
  };
  await t.step(
    'chrome.separators.once',
    'read where two surfaces meet from a 1x screenshot with the Comments panel open and the notes pane present, both appearances at 1440, and the horizontal meetings at 900',
    'no 1 to 4 px rule anywhere; the surfaces separate by tone and by space',
    async () => {
      await t.clearAll();
      await ensureCommentsPanel();
      if (!(await t.has('.pt-viewer.is-editor > .pt-main > .ts-notes-slot'))) {
        await t.menuPath('view', 'view.showSpeakerNotes').catch(() => undefined);
      }
      await t.sleep(400);
      const result = await eachAppearance(async (appearance) => {
        const wide = await readSeams(VIEWPORT.width);
        const narrow = await readSeams(900);
        const failures = [
          ...Object.entries(wide.seams)
            .filter(([, s]) => !s.ok)
            .map(([n, s]) => `1440 ${n}: ${s.thin}`),
          ...Object.entries(narrow.seams)
            .filter(([n, s]) => !s.ok && !/vertical|notes|filmstrip head/.test(n))
            .map(([n, s]) => `900 ${n}: ${s.thin}`),
        ];
        return {
          appearance,
          seams: wide.present.length,
          failures,
          wide: wide.seams,
        };
      });
      const both = Object.values(result);
      if (await t.visible('panel.comments.close')) await t.clickControl('panel.comments.close');
      return {
        ok:
          both.length === 2 &&
          both.every((r) => !r.error && r.seams >= 5 && r.failures.length === 0),
        observed: both
          .map((r) =>
            r.error
              ? r.error
              : `${r.appearance}: ${r.seams} meetings read; ${Object.entries(r.wide)
                  .map(([n, s]) => `${n} ${s.thin}`)
                  .join('; ')}; failing ${r.failures.join(' | ') || 'none'}`,
          )
          .join(' || '),
      };
    },
  );

  await t.step(
    'chrome.separators.toolbar-dividers',
    'read the gaps between the groups of tools',
    'nothing is drawn between two groups; they stand 8 px or more apart, wider than the tools of one group',
    async () => {
      await t.clearAll();
      const facts = await page.evaluate(() => {
        const seps = [...document.querySelectorAll('.ts-toolbar .ts-tb-sep')].filter(
          (el) => el.getClientRects().length > 0,
        );
        const gap = (a, b) =>
          a && b
            ? Math.round((b.getBoundingClientRect().left - a.getBoundingClientRect().right) * 10) /
              10
            : null;
        const tools = [...document.querySelectorAll('.ts-tb-head > *')].filter(
          (el) => el.getClientRects().length > 0,
        );
        return {
          seps: seps.map((el) => {
            const cs = getComputedStyle(el);
            return {
              background: cs.backgroundColor,
              border: `${cs.borderLeftWidth} ${cs.borderRightWidth}`,
              gap: gap(el.previousElementSibling, el.nextElementSibling),
            };
          }),
          inside: tools
            .slice(1)
            .map((el, i) =>
              el.matches('.ts-tb-sep') || tools[i].matches('.ts-tb-sep') ? null : gap(tools[i], el),
            )
            .filter((g) => g !== null),
        };
      });
      const widest = Math.max(0, ...facts.inside);
      const ok =
        facts.seps.length >= 1 &&
        facts.seps.every(
          (s) =>
            s.background === 'rgba(0, 0, 0, 0)' &&
            s.border === '0px 0px' &&
            (s.gap ?? 8) >= 8 &&
            (s.gap ?? widest + 1) > widest,
        );
      return {
        ok,
        observed: `${facts.seps.length} gaps between groups: ${facts.seps.map((s) => `${s.gap} px, ground ${s.background}, edges ${s.border}`).join('; ')}; inside a group ${[...new Set(facts.inside)].join(', ')} px`,
      };
    },
  );

  await t.step(
    'chrome.cluster.gaps-heights',
    "read the right end's controls",
    'one gap between them, every control 40 px tall, Share and Slideshow pills, no empty +N box, no inbox slot while the plate is parked',
    async () => {
      await t.clearAll();
      if (await t.visible('panel.comments.close')) await t.clickControl('panel.comments.close');
      const c = await cluster();
      const controls = [
        c.presence,
        c.assistSlot,
        c.commentsSlot,
        c.panelSlot,
        c.inboxSlot,
        c.split,
        c.share,
        c.signIn,
      ]
        .filter((x) => x && x.w > 0)
        .sort((a, b) => a.x - b.x);
      const gaps = [];
      for (let i = 1; i < controls.length; i += 1)
        gaps.push(Math.round((controls[i].x - controls[i - 1].right) * 10) / 10);
      const last = controls.at(-1);
      const inset = Math.round((c.viewport - last.right) * 10) / 10;
      const heights = {
        share: Math.round(c.share.h),
        split: Math.round(c.split.h),
        comments: c.comments ? Math.round(c.comments.h) : null,
      };
      const moreHidden =
        !c.more || c.more.w === 0 || Number(c.more.opacity) === 0 || !c.more.visible;
      const inboxCollapsed = !c.inbox && (!c.inboxSlot || c.inboxSlot.w === 0);
      const inboxParked = !(await t.advancedOn()) && !c.inbox;
      const pill = (x) => parseFloat(x.radius) >= x.h / 2;
      const ok =
        gaps.every((g) => g >= 0 && g <= 8 && Math.abs(g - gaps[0]) <= 1) &&
        inset >= 8 &&
        inset <= 16 &&
        Object.values(heights).every((h) => h === 40) &&
        pill(c.share) &&
        pill(c.split) &&
        moreHidden &&
        (!inboxParked || inboxCollapsed);
      return {
        ok,
        observed: `gaps ${gaps.join(', ')}; inset ${inset}; heights ${JSON.stringify(heights)}; corners share ${c.share.radius}, split ${c.split.radius}; +N box ${c.more ? `${Math.round(c.more.w)}x${Math.round(c.more.h)} opacity ${c.more.opacity}` : 'absent'} hidden ${moreHidden}; inbox plate ${c.inbox ? 'drawn' : 'parked'}, slot ${c.inboxSlot ? `${Math.round(c.inboxSlot.w)} px` : 'absent'}`,
      };
    },
  );

  await t.step(
    'chrome.comments-glyph.toggle',
    'click Show all comments, then again',
    'the panel opens with aria-pressed true; the second click closes it',
    async () => {
      await t.clearAll();
      if (await t.visible('panel.comments.close')) await t.clickControl('panel.comments.close');
      await t.clickControl('title.comments');
      const open = await t
        .pollUntil(
          () => t.visible('panel.comments'),
          (x) => x,
          5000,
        )
        .catch(() => false);
      const pressed = await t.attr('[data-control="title.comments"]', 'aria-pressed');
      await t.clickControl('title.comments');
      const closed = await t
        .pollUntil(
          () => t.visible('panel.comments'),
          (x) => !x,
          4000,
        )
        .catch(() => t.visible('panel.comments'));
      const pressedAfter = await t.attr('[data-control="title.comments"]', 'aria-pressed');
      if (closed !== false && (await t.visible('panel.comments.close')))
        await t.clickControl('panel.comments.close');
      return {
        ok: open && pressed === 'true' && closed === false && pressedAfter === 'false',
        observed: `open ${open} (aria-pressed ${pressed}); after the second click open ${closed} (aria-pressed ${pressedAfter})`,
      };
    },
  );
  await t.advancedBack('the chrome rows');
  await productRound(t);
}

/**
 * The product round's rows (docs/archive/rounds/PRODUCT.md section 3, 8.1 `chrome.*` with the driver
 * `probe --core`): the bottom bar gone and the side panel toggle in the title row, no tooltip
 * over an open submenu, Escape returning focus to the stage, the presence tooltip and the save
 * words, the titanium contrast on light chrome, the disabled token in both appearances, the field
 * boundaries at 3:1, the hover ground, the floating plates' frame, the one focus ring rule, the
 * filmstrip's one ring, no tooltip on focus inside a menu or a dialog, the menu plate fitting its
 * labels, no mnemonics on macOS, the select rule, the check glyph and the toolbar's Bold following
 * the selection. Every colour is read as drawn and composited against the element's own ground;
 * the contrasts are WCAG's. B1 owns the tokens and the chrome; a red row here blocks the ship.
 */
async function productRound(t) {
  const { page, BASE } = t;
  const T = t.deck.titleSlide;
  await t.clickCard(T);
  await t.clearAll();
  const themeNow = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const setChrome = async (appearance) => {
    if ((await themeNow()) === appearance) return true;
    const r = await t.reachRow(
      'tools',
      'tools.preferences',
      'tools.preferences.appearance',
      `tools.preferences.appearance.${appearance}`,
    );
    if (!r.present) return false;
    await t.menuPath(
      'tools',
      'tools.preferences',
      'tools.preferences.appearance',
      `tools.preferences.appearance.${appearance}`,
    );
    return (
      (await t.pollUntil(themeNow, (x) => x === appearance, 5000).catch(themeNow)) === appearance
    );
  };
  const eachAppearance = async (fn) => {
    const start = await themeNow();
    const other = start === 'dark' ? 'light' : 'dark';
    const out = {};
    out[start] = await fn(start);
    const switched = await setChrome(other);
    out[other] = switched
      ? await fn(other)
      : { error: `View > Appearance > ${other} not reachable` };
    await setChrome(start);
    return out;
  };
  /**
   * The colour and the effective ground of the first element matching a selector: the ground is
   * the first non transparent background from the element up, so the contrast is the one a
   * person reads. `prop` picks the colour read (color, border-color, outline-color).
   */
  const paint = async (selector, prop = 'color') =>
    t.rgbText(
      await page.evaluate(
        ([sel, p]) => {
          const el = document.querySelector(sel);
          if (!el || el.getClientRects().length === 0) return null;
          const cs = getComputedStyle(el);
          const fg =
            p === 'color'
              ? cs.color
              : p === 'border'
                ? cs.borderTopColor || cs.borderColor
                : p === 'outline'
                  ? cs.outlineColor
                  : cs.getPropertyValue(p);
          const clear = (c) =>
            !c || c === 'transparent' || /rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)/.test(c);
          let node = p === 'color' ? el : el.parentElement;
          let bg = null;
          for (; node; node = node.parentElement) {
            const b = getComputedStyle(node).backgroundColor;
            if (!clear(b)) {
              bg = b;
              break;
            }
          }
          return {
            fg,
            bg: bg ?? 'rgb(255, 255, 255)',
            own: cs.backgroundColor,
            width: cs.borderTopWidth,
            outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineOffset}`,
            radius: cs.borderRadius,
            appearance: cs.appearance,
            height: el.getBoundingClientRect().height,
          };
        },
        [selector, prop],
      ),
    );
  const contrast = (p) => (p ? t.contrastOf(p.fg, p.bg) : null);
  /**
   * A hovered control's ground: its own background, or the one plate its group draws under it
   * (`span.pt-hover-plate`, a child of the `[data-plated]` group; docs/REBUILD.md G6), since a
   * control in a plated group paints no ground of its own.
   */
  const hoverGround = async (selector) => {
    const own = await paint(selector, 'background-color');
    if (!own) return own;
    const plate = await page.evaluate((sel) => {
      const group = document.querySelector(sel)?.closest('[data-plated]');
      const shown = [...(group?.children ?? [])].find(
        (x) => x.classList.contains('pt-hover-plate') && Number(getComputedStyle(x).opacity) > 0.5,
      );
      return shown ? getComputedStyle(shown).backgroundColor : null;
    }, selector);
    return plate === null ? own : { ...own, own: t.rgbText(plate) };
  };
  /** A css colour composited over another with an alpha (rgba over rgb). */
  const composite = (fg, bg) => {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(fg ?? '');
    const b = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg ?? '');
    if (!m || !b) return fg;
    const a = m[4] === undefined ? 1 : Number(m[4]);
    const ch = (i) => Math.round(Number(m[i]) * a + Number(b[i]) * (1 - a));
    return `rgb(${ch(1)}, ${ch(2)}, ${ch(3)})`;
  };
  const contrastComposited = (p) => (p ? t.contrastOf(composite(p.fg, p.bg), p.bg) : null);
  const fmt = (n) => (n === null ? 'n/a' : String(n));

  await t.step(
    'chrome.bottom-bar.removed',
    'read the editor for a bottom bar, the side panel toggle and the stage height at 900',
    'no bottom bar; the side panel toggle sits in the title row; the stage takes 800 px or more of the 900',
    async () => {
      await t.clearAll();
      const facts = await page.evaluate(() => {
        const bar = document.querySelector('.ts-bottombar, [data-control="bottombar"]');
        const toggle = document.querySelector('[data-control="title.sidePanel"]');
        const row = document.querySelector('.ts-title-row');
        const main = document.querySelector('.pt-viewer.is-editor > .pt-main');
        return {
          bar: Boolean(bar && bar.getClientRects().length > 0),
          toggle: Boolean(toggle && toggle.getClientRects().length > 0 && row?.contains(toggle)),
          main: main ? Math.round(main.getBoundingClientRect().height) : null,
          viewport: window.innerHeight,
        };
      });
      return {
        ok: !facts.bar && facts.toggle && facts.viewport === 900 && facts.main >= 800,
        observed: `bottom bar drawn ${facts.bar}; side panel toggle in the title row ${facts.toggle}; stage ${facts.main} px of ${facts.viewport}`,
      };
    },
  );
  await t.step(
    'chrome.menu.no-tooltip-with-submenu',
    "open Insert > Table's grid; wait; read for a tooltip plate",
    'no tooltip plate is shown while the grid is open',
    async () => {
      await t.clearAll();
      await t.openMenu('insert');
      await t
        .hoverRow('insert.table', '[data-control="insert.table.plate"]')
        .catch(() => undefined);
      await t.sleep(900);
      const tip = await t.tooltipText();
      const grid = await t.has('[data-control="insert.table.plate"]');
      await t.closeMenus();
      return {
        ok: grid && tip === null,
        observed: `grid open ${grid}; tooltip ${tip ? `"${tip}"` : 'none'}`,
      };
    },
  );
  await t.step(
    'chrome.menu.escape-focus-stage',
    'open the Help menu with a click, press Escape, read the focus',
    'focus returns to the stage; the Menus key carries no ring',
    async () => {
      await t.clearAll();
      await t.openMenu('help');
      await t.press('Escape');
      await t.sleep(300);
      const facts = await page.evaluate(() => {
        const a = document.activeElement;
        const btn = document.querySelector('[data-control="toolbar.menus"]');
        const stage = document.querySelector('.ts-stagewrap, .pt-stagewrap, .pt-main');
        return {
          active: a
            ? `${a.tagName.toLowerCase()}${a.getAttribute('data-control') ? `[${a.getAttribute('data-control')}]` : ''}`
            : 'none',
          onStage: Boolean(a && stage && (stage.contains(a) || a === document.body)),
          buttonFocused: a === btn,
          ring: btn
            ? btn.matches(':focus-visible') ||
              (getComputedStyle(btn).outlineStyle !== 'none' &&
                parseFloat(getComputedStyle(btn).outlineWidth) > 0 &&
                btn.matches(':focus'))
            : false,
        };
      });
      return {
        ok: !facts.buttonFocused && !facts.ring && facts.onStage,
        observed: `active ${facts.active}; on the stage ${facts.onStage}; Help button focused ${facts.buttonFocused}, ring ${facts.ring}`,
      };
    },
  );
  await t.step(
    'chrome.presence.tooltip',
    'hover the presence slot; then open a fresh /new and read the save words',
    'the slot shows its tooltip; the fresh draft shows no save words before the first edit',
    async () => {
      await t.clearAll();
      const tip = await t.hoverControl('title.presence');
      await t.moveHuman({ x: 700, y: 500 }, { x: 720, y: 520 }, 3);
      await page.goto(`${BASE}/new`, { waitUntil: 'domcontentloaded' });
      await t.editorReady();
      await t.sleep(500);
      const words = await page.evaluate(() => {
        const el = document.querySelector('[data-control="deck.saveState"]');
        return el && el.getClientRects().length > 0 ? (el.textContent?.trim() ?? '') : null;
      });
      await t.reloadTo(`${BASE}/edit/${t.deck.id}#${T}`);
      await t.settled();
      await t.clickCard(T);
      return {
        ok: /Collaborators/.test(tip ?? '') && (words === null || words === ''),
        observed: `presence tooltip "${tip ?? 'none'}"; save words on a fresh /new ${words === null ? 'hidden' : `"${words}"`}`,
      };
    },
  );
  await t.step(
    'chrome.contrast.titanium-light',
    'light chrome: read the save words, a menu key, a filmstrip number and a panel label against their ground',
    'each composites at 4.5:1 or better',
    async () => {
      await t.clearAll();
      const wasDark = (await themeNow()) === 'dark';
      const light = await setChrome('light');
      if (!light) return { ok: false, observed: 'View > Appearance > Light is not reachable' };
      const reads = {};
      reads.saveWords = contrastComposited(await paint('[data-control="deck.saveState"]'));
      await t.openMenu('file');
      reads.menuKey = contrastComposited(await paint('#ts-menu-file .ts-menu-key'));
      await t.closeMenus();
      reads.filmstripNumber = contrastComposited(
        await paint('.ts-card:not(.is-current) .ts-card-n'),
      );
      await t.selectObject((await t.blockOfRun((await t.runs())[0])) ?? 'lead').catch(() => null);
      await t.tailControl('toolbar.formatOptions').catch(() => undefined);
      await t.waitControl('panel.formatOptions', 6000).catch(() => undefined);
      reads.panelLabel = contrastComposited(
        await paint(
          '[data-control="panel.formatOptions"] .ts-fo-field-label, [data-control="panel.formatOptions"] label',
        ),
      );
      if (await t.visible('panel.formatOptions.close'))
        await t.clickControl('panel.formatOptions.close');
      await t.clearAll();
      if (wasDark) await setChrome('dark');
      const values = Object.values(reads).filter((v) => v !== null);
      return {
        ok: values.length === 4 && values.every((v) => v >= 4.5),
        observed: Object.entries(reads)
          .map(([k, v]) => `${k} ${fmt(v)}`)
          .join('; '),
      };
    },
  );
  await t.step(
    'chrome.disabled.token-both-appearances',
    'read the disabled Redo in both appearances',
    "the glyph reads the --pt-disabled tone, never an enabled tool's ink",
    async () => {
      await t.clearAll();
      const token = () =>
        page
          .evaluate(() => {
            const probe = document.createElement('span');
            probe.style.color = 'var(--pt-disabled)';
            document.querySelector('.ts-title-row')?.appendChild(probe);
            const c = getComputedStyle(probe).color;
            probe.remove();
            return c;
          })
          .then(t.rgbText);
      const out = await eachAppearance(async () => {
        const disabled = await page.evaluate(() => {
          const el = document.querySelector('[data-control="toolbar.redo"]');
          return el
            ? el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('disabled')
            : null;
        });
        const fg = (await paint('[data-control="toolbar.redo"]'))?.fg ?? null;
        const ink = (await paint('[data-control="toolbar.menus"]'))?.fg ?? null;
        const want = await token();
        return { disabled, fg, ink, ok: disabled === true && fg === want && fg !== ink };
      });
      return {
        ok: ['light', 'dark'].every((a) => out[a]?.ok === true),
        observed: ['light', 'dark']
          .map(
            (a) =>
              `${a}: Redo disabled ${out[a]?.disabled ?? 'n/a'}, ${out[a]?.fg ?? out[a]?.error ?? 'not read'} (the Menus key ${out[a]?.ink ?? 'n/a'})`,
          )
          .join('; '),
      };
    },
  );
  await t.step(
    'chrome.field.boundary-3-1',
    "read the size field, the Share dialog's address field and the /decks search field, both appearances, then with more contrast asked for",
    'each field is a tone that differs from the surface it stands on and draws no edge; with prefers-contrast: more each has an edge at 3:1 or better',
    async () => {
      const FIELDS = {
        size: '.ts-tb-size',
        share: '[data-control="dialog.share.emails"]',
        search: '[data-control="home.search"]',
      };
      /* the element the tone or the edge is on: the field, or the box around a bare input */
      const read = async (selector) =>
        t.rgbText(
          await page.evaluate((sel) => {
            const clear = (c) => /rgba\(0, 0, 0, 0\)|\/ 0\)|transparent/.test(c);
            let el = document.querySelector(sel);
            if (!el || el.getClientRects().length === 0) return null;
            for (let i = 0; i < 3 && clear(getComputedStyle(el).backgroundColor); i += 1)
              el = el.parentElement;
            const cs = getComputedStyle(el);
            let under = el.parentElement;
            while (under && clear(getComputedStyle(under).backgroundColor))
              under = under.parentElement;
            const line = parseFloat(cs.outlineWidth) > 0 && cs.outlineStyle !== 'none';
            return {
              own: cs.backgroundColor,
              under: getComputedStyle(under ?? document.documentElement).backgroundColor,
              border: parseFloat(cs.borderTopWidth) > 0 ? cs.borderTopColor : null,
              edge: line
                ? cs.outlineColor
                : parseFloat(cs.borderTopWidth) > 0
                  ? cs.borderTopColor
                  : null,
            };
          }, selector),
        );
      const measure = async () => {
        const reads = {};
        await t.clearAll();
        await t.selectObject((await t.blockOfRun((await t.runs())[0])) ?? 'lead').catch(() => null);
        reads.size = await read(FIELDS.size);
        await t.clearAll();
        await t.clickControl('share.open');
        await t.waitControl('dialog.share', 8000);
        await t.sleep(500);
        /* a legacy deck's dialog draws a sentence and no field (Share.tsx `dialog.share.legacy`) */
        if (!(await t.has('[data-control="dialog.share.legacy"]')))
          reads.share = await read(FIELDS.share);
        await t.press('Escape');
        await t.waitGone('[data-control="dialog.share"]', 4000);
        return reads;
      };
      const out = await eachAppearance(measure);
      await page.emulateMedia({ contrast: 'more' });
      const more = await measure().catch((e) => ({ error: String(e) }));
      await page.emulateMedia({ contrast: null });
      await page.goto(`${BASE}/decks`, { waitUntil: 'domcontentloaded' });
      await page
        .waitForSelector('.ts-home-page[data-hydrated]', { timeout: 30_000 })
        .catch(() => undefined);
      const search = await read(FIELDS.search);
      await t.reloadTo(`${BASE}/edit/${t.deck.id}#${T}`);
      await t.settled();
      await t.clickCard(T);
      const tone = (r) => (r ? t.contrastOf(composite(r.own, r.under), r.under) : null);
      const plain = [
        ...Object.entries(out.light ?? {}).map(([k, r]) => [`light ${k}`, r]),
        ...Object.entries(out.dark ?? {}).map(([k, r]) => [`dark ${k}`, r]),
        ['/decks search', search],
      ];
      const asked = Object.entries(more).map(([k, r]) => [
        k,
        r?.edge ? t.contrastOf(r.edge, r.under) : null,
      ]);
      return {
        ok:
          plain.length >= 3 &&
          plain.every(([, r]) => r && r.border === null && tone(r) >= 1.04) &&
          asked.length >= 1 &&
          asked.every(([, c]) => c !== null && c >= 3),
        observed: `${plain.map(([k, r]) => `${k} ${fmt(tone(r))}${r?.border ? ` with an edge ${r.border}` : ''}`).join(', ')}; with more contrast ${asked.map(([k, c]) => `${k} ${fmt(c)}`).join(', ')}`,
      };
    },
  );
  await t.step(
    'chrome.hover.ground',
    'hover Undo, then the File title; read the grounds',
    'each stands on a tone of the room under the pointer, 1.1:1 or better against the band',
    async () => {
      await t.clearAll();
      /* a disabled Undo paints no hover ground (the product's rule for a disabled control); on a
         fresh session the shell button read is Print, the same .pt-ib */
      const undoDisabled = await page.evaluate(() => {
        const el = document.querySelector('[data-control="toolbar.undo"]');
        return el
          ? el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('disabled')
          : true;
      });
      const button = undoDisabled ? 'toolbar.print' : 'toolbar.undo';
      /* the ground is read against the bar under the button, not the button's own hovered
         background: paint() with a property other than color walks up from the parent (the extra
         reading of the product round read the plate against itself, 1:1) */
      const rest = await paint(`[data-control="${button}"]`, 'background-color');
      const undo = await t.rectOf(`[data-control="${button}"]`);
      await t.moveHuman({ x: undo.x - 30, y: undo.y + undo.h / 2 }, t.center(undo), 6);
      await t.sleep(300);
      const hovered = await hoverGround(`[data-control="${button}"]`);
      const undoGround = hovered
        ? t.contrastOf(composite(hovered.own, hovered.bg), hovered.bg)
        : null;
      const file = await t.rectOf('[data-control="toolbar.menus"]');
      await t.moveHuman(t.center(undo), t.center(file), 8);
      await t.sleep(300);
      const title = await hoverGround('[data-control="toolbar.menus"]');
      const titleGround = title ? t.contrastOf(composite(title.own, title.bg), title.bg) : null;
      await t.moveHuman(t.center(file), { x: 700, y: 500 }, 6);
      const clear = (c) => !c || c === 'transparent' || /rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)/.test(c);
      return {
        ok:
          hovered !== null &&
          !clear(hovered.own) &&
          undoGround !== null &&
          undoGround >= 1.1 &&
          titleGround !== null &&
          titleGround >= 1.1,
        observed: `${button === 'toolbar.print' ? 'Print (Undo disabled)' : 'Undo'} ground at rest ${rest?.own ?? 'n/a'}, hovered ${hovered?.own ?? 'n/a'} (${fmt(undoGround)} against ${hovered?.bg ?? 'n/a'}); Menus key hovered ${title?.own ?? 'n/a'} (${fmt(titleGround)})`,
      };
    },
  );
  await t.step(
    'chrome.floating.edge-frame',
    'open the File menu, a tooltip and the layout plate; read how each stands off the page',
    'the menu and the plate carry the one lift and no edge; the tooltip is ink at 4.5:1 or better against the band',
    async () => {
      const stand = async (selector) =>
        t.rgbText(
          await page.evaluate((sel) => {
            let el = document.querySelector(sel);
            while (
              el &&
              getComputedStyle(el).boxShadow === 'none' &&
              el.parentElement !== document.body
            )
              el = el.parentElement;
            const cs = el ? getComputedStyle(el) : null;
            return cs
              ? { shadow: cs.boxShadow, border: cs.borderTopWidth, ground: cs.backgroundColor }
              : null;
          }, selector),
        );
      await t.clearAll();
      await t.openMenu('file');
      const menu = await stand('#ts-menu-file');
      await t.closeMenus();
      await t.hoverControl('toolbar.undo');
      const tip = t.rgbText(
        await page.evaluate(() => {
          const el = document.querySelector('.pt-tip');
          const cs = el ? getComputedStyle(el) : null;
          return cs ? { ground: cs.backgroundColor, border: cs.borderTopWidth } : null;
        }),
      );
      const band = (await paint('[data-control="toolbar.undo"]', 'background-color'))?.bg ?? null;
      await t.moveHuman({ x: 300, y: 300 }, { x: 700, y: 500 }, 4);
      await t.tailControl('toolbar.layout');
      await t.waitControl('layout.apply.plate', 8000).catch(() => undefined);
      const plate = await stand('[data-control="layout.apply.plate"]');
      await t.press('Escape');
      await t.waitGone('[data-control="layout.apply.plate"]');
      const lifted = (x) => x !== null && x.border === '0px' && x.shadow !== 'none';
      const tipReads = tip ? t.contrastOf(tip.ground, band) : null;
      return {
        ok: lifted(menu) && lifted(plate) && tipReads !== null && tipReads >= 4.5,
        observed: `File menu shadow ${menu?.shadow ?? 'n/a'}, edge ${menu?.border ?? 'n/a'}; layout plate shadow ${plate?.shadow ?? 'n/a'}, edge ${plate?.border ?? 'n/a'}; tooltip ${tip?.ground ?? 'n/a'} at ${fmt(tipReads)} against ${band}`,
      };
    },
  );
  await t.step(
    'chrome.focus.one-ring-rule',
    "Tab to a toolbar button and to a dialog's X; read the rings",
    'both rings are 2 px of ink on the control itself',
    async () => {
      await t.clearAll();
      const ring = () =>
        page.evaluate(() => {
          const a = document.activeElement;
          if (!a) return null;
          const cs = getComputedStyle(a);
          return {
            control: a.getAttribute('data-control'),
            cls: a.className,
            width: cs.outlineWidth,
            style: cs.outlineStyle,
            offset: cs.outlineOffset,
            color: cs.outlineColor,
            visible: a.matches(':focus-visible'),
          };
        });
      const ink = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--pt-ink)';
        document.body.appendChild(probe);
        const c = getComputedStyle(probe).color;
        probe.remove();
        return c;
      });
      /* the toolbar: Tab from the Menus key lands on the toolbar's first control */
      await page.locator('[data-control="toolbar.menus"]').focus();
      let tb = null;
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press('Tab');
        const r = await ring();
        if (r?.control?.startsWith('toolbar.')) {
          tb = r;
          break;
        }
      }
      /* the dialog's X */
      await t.clearAll();
      await t.clickControl('share.open');
      await t.waitControl('dialog.share', 8000);
      let x = null;
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press('Tab');
        const r = await ring();
        if (r && /ts-dialog-x/.test(r.cls ?? '')) {
          x = r;
          break;
        }
      }
      await t.press('Escape');
      await t.waitGone('[data-control="dialog.share"]', 4000);
      const inset = (r) =>
        r !== null &&
        r.width === '2px' &&
        r.style === 'solid' &&
        r.offset === '-2px' &&
        r.color === ink;
      return {
        ok: inset(tb) && inset(x),
        observed: `toolbar ${tb ? `${tb.control}: ${tb.width} ${tb.style} offset ${tb.offset} ${tb.color}` : 'no toolbar button reached by Tab'}; dialog X ${x ? `${x.width} ${x.style} offset ${x.offset} ${x.color}` : 'not reached by Tab'}; ink ${ink}`,
      };
    },
  );
  await t.step(
    'chrome.filmstrip.one-ring',
    "read the current card's ground and edges",
    'the current slide stands on one accent plate; no card has a border, an outline or a shadow',
    async () => {
      await t.clearAll();
      await t.clickCard(T);
      await page.mouse.move(700, 500);
      await t.sleep(300);
      const facts = t.rgbText(
        await page.evaluate(() =>
          [...document.querySelectorAll('.ts-card')]
            .filter((el) => el.getClientRects().length > 0)
            .slice(0, 6)
            .map((card) => {
              const frame = card.querySelector('.ts-card-frame');
              const edges = [card, frame].flatMap((el) => {
                if (!el) return ['no frame'];
                const cs = getComputedStyle(el);
                return [
                  parseFloat(cs.borderTopWidth) > 0 ? `border ${cs.borderTopWidth}` : null,
                  cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
                    ? `outline ${cs.outlineWidth}`
                    : null,
                  cs.boxShadow !== 'none' ? 'shadow' : null,
                ].filter((x) => x !== null);
              });
              return {
                current: card.matches('.is-current'),
                ground: getComputedStyle(card).backgroundColor,
                edges,
              };
            }),
        ),
      );
      const current = facts.filter((c) => c.current);
      const others = facts.filter((c) => !c.current);
      return {
        ok:
          current.length === 1 &&
          current[0].ground !== 'rgba(0, 0, 0, 0)' &&
          others.every((c) => c.ground !== current[0].ground) &&
          facts.every((c) => c.edges.length === 0),
        observed: `current card on ${current[0]?.ground ?? 'n/a'}; the other ${others.length} on ${[...new Set(others.map((c) => c.ground))].join(', ') || 'n/a'}; edges ${facts.flatMap((c) => c.edges).join(', ') || 'none'}`,
      };
    },
  );
  await t.step(
    'chrome.tooltip.none-on-focus-in-menus',
    'open Share; wait; right click the title; wait; read for a tooltip plate each time',
    'no tooltip plate on open in the dialog or the object menu',
    async () => {
      await t.clearAll();
      await t.clickControl('share.open');
      await t.waitControl('dialog.share', 8000);
      await t.sleep(900);
      const inDialog = await t.tooltipText();
      await t.press('Escape');
      await t.waitGone('[data-control="dialog.share"]', 4000);
      const block = (await t.blockOfRun((await t.runs())[0])) ?? 'lead';
      await t.selectObject(block);
      const b = await t.boxOf(block);
      if (b) {
        const c = t.center(b.free);
        await t.rightClickAt(c.x, c.y);
      }
      await t.sleep(900);
      const inMenu = await t.tooltipText();
      await t.press('Escape');
      await t.clearAll();
      return {
        ok: inDialog === null && inMenu === null,
        observed: `in the Share dialog ${inDialog ? `"${inDialog}"` : 'none'}; over the object menu ${inMenu ? `"${inMenu}"` : 'none'}`,
      };
    },
  );
  await t.step(
    'chrome.menu.plate-fits-labels',
    'open each of the nine menus; read every row for a cut label',
    "no label of the nine menus is cut; File's Print settings and preview is whole",
    async () => {
      await t.clearAll();
      const menus = await menuIds(page);
      const cut = [];
      let print = null;
      for (const id of menus) {
        await t.openMenu(id);
        const rows = await page.evaluate(
          (menuId) =>
            [...document.querySelectorAll(`#ts-menu-${menuId} [data-control^="menu."]`)]
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => {
                const label = el.querySelector('.ts-menu-label, .pt-lb') ?? el;
                const cs = getComputedStyle(label);
                const clipped =
                  label.scrollWidth > label.clientWidth + 1 ||
                  (cs.textOverflow === 'ellipsis' && label.scrollWidth > label.clientWidth);
                return {
                  id: el.getAttribute('data-control'),
                  text: label.textContent?.trim().slice(0, 40) ?? '',
                  clipped,
                };
              }),
          id,
        );
        for (const r of rows) if (r.clipped) cut.push(`${r.id}`);
        const p = rows.find((r) => r.id === 'menu.file.printPreview');
        if (p) print = p;
        await t.press('Escape');
        await t.sleep(200);
      }
      return {
        ok: menus.length >= 8 && cut.length === 0 && print !== null && !print.clipped,
        observed: `${menus.length} menus; cut labels ${cut.join(', ') || 'none'}; Print settings and preview ${print ? (print.clipped ? 'cut' : 'whole') : 'not found'}`,
      };
    },
  );
  await t.step(
    'chrome.menu.no-mnemonics-mac',
    'open the File menu on this platform; read the access key marks',
    'on macOS no row underlines an access key',
    async () => {
      await t.clearAll();
      await t.openMenu('file');
      const facts = await page.evaluate(() => {
        const marks = [...document.querySelectorAll('#ts-menu-file .ts-menu-ak')];
        const underlined = marks.filter(
          (el) =>
            /underline/.test(getComputedStyle(el).textDecorationLine) &&
            el.getClientRects().length > 0,
        ).length;
        return { marks: marks.length, underlined };
      });
      await t.closeMenus();
      const mac = process.platform === 'darwin';
      return {
        ok: mac ? facts.underlined === 0 : null,
        observed: `platform ${process.platform}; access key marks ${facts.marks}, underlined ${facts.underlined}${mac ? '' : '; not driven: the row asserts the macOS drawing (PRODUCT.md 3.1.1)'}`,
      };
    },
  );
  await t.step(
    'chrome.select.one-rule',
    "read the Share dialog's dropdowns and the Comments filter",
    "40 px with the chrome's own chevron",
    async () => {
      await t.clearAll();
      await t.clickControl('share.open');
      await t.waitControl('dialog.share', 8000);
      await t.sleep(300);
      const shareSelects = await page.evaluate(() =>
        /* the shared dropdown's triggers (DROPDOWNS.md 3.2) */
        [...document.querySelectorAll('[data-control="dialog.share"] [role="combobox"]')]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => ({
            id: el.getAttribute('data-control'),
            h: Math.round(el.getBoundingClientRect().height),
            appearance: getComputedStyle(el).appearance,
          })),
      );
      /* a legacy deck's dialog draws a sentence and no dropdown (Share.tsx `dialog.share.legacy`) */
      const legacyDialog = await t.has('[data-control="dialog.share.legacy"]');
      await t.press('Escape');
      await t.waitGone('[data-control="dialog.share"]', 4000);
      if (await t.visible('panel.comments.close')) await t.clickControl('panel.comments.close');
      await t.clickControl('title.comments');
      await t.waitControl('panel.comments', 6000);
      await t.sleep(300);
      const filter = await paint('[data-control="panel.comments.filter"]');
      if (await t.visible('panel.comments.close')) await t.clickControl('panel.comments.close');
      const own = (a) => a === 'none' || a === '-webkit-none' || a === 'base-select';
      const filterOk =
        filter === null ? null : Math.round(filter.height) === 40 && own(filter.appearance);
      return {
        ok:
          (legacyDialog
            ? shareSelects.every((s) => s.h === 40 && own(s.appearance))
            : shareSelects.length >= 1 &&
              shareSelects.every((s) => s.h === 40 && own(s.appearance))) && filterOk !== false,
        observed: `Share dropdowns ${shareSelects.map((s) => `${s.id ?? 'dropdown'} ${s.h}px appearance ${s.appearance}`).join(', ') || (legacyDialog ? 'none (a legacy deck: the dialog draws a sentence)' : 'none')}; Comments filter ${filter ? `${Math.round(filter.height)}px appearance ${filter.appearance}` : 'absent (no comments, PRODUCT.md 3.2)'}`,
      };
    },
  );
  await t.step(
    'chrome.check.draws-check',
    'open Share, reach the Notify people box, read its checked drawing',
    'the checked box draws the check glyph (a corner turned 45 degrees, not a bar)',
    async () => {
      await t.clearAll();
      await t.clickControl('share.open');
      await t.waitControl('dialog.share', 8000);
      if (await t.visible('dialog.share.more')) {
        await t.clickControl('dialog.share.more');
        await t.sleep(300);
      }
      const facts = await page.evaluate(() => {
        const labels = [
          ...document.querySelectorAll('[data-control="dialog.share"] .ts-dialog-check'),
        ];
        const notify =
          labels.find((l) => /Notify people/.test(l.textContent ?? '')) ?? labels[0] ?? null;
        if (!notify) return null;
        const input = notify.querySelector('input[type="checkbox"]');
        const box = notify.querySelector('.ts-dialog-check-box');
        if (!box) return { found: true, box: false };
        const after = getComputedStyle(box, '::after');
        return {
          found: true,
          box: true,
          checked: input?.checked ?? null,
          w: parseFloat(after.width),
          h: parseFloat(after.height),
          transform: after.transform,
          content: after.content,
          border: `${after.borderRightWidth} ${after.borderBottomWidth}`,
        };
      });
      await t.press('Escape');
      await t.waitGone('[data-control="dialog.share"]', 4000);
      if (!facts) return { ok: false, observed: 'no check row in the Share dialog' };
      if (!facts.box) return { ok: false, observed: 'the check row draws no box' };
      const rotated =
        facts.transform !== 'none' && /matrix\(0\.7071|rotate\(45deg\)/.test(facts.transform);
      const corner = facts.w >= 4 && facts.w <= 6 && facts.h >= 8 && facts.h <= 10;
      return {
        ok: facts.checked === true && rotated && corner,
        observed: `checked ${facts.checked}; ::after ${facts.w} by ${facts.h} px, transform ${facts.transform}, borders ${facts.border}`,
      };
    },
  );
  await t.step(
    'chrome.toolbar.bold-follows-selection',
    'select a word in a text box, Cmd+B, read the Bold button; move the caret to plain text; read it again',
    'aria-pressed true on the bold word, false on plain text',
    async () => {
      await t.clearAll();
      /* the text area's slide while the deck holds it, else the title slide (the Round 1
         follow-up, lane D; verify-r1.md finding 13): the arrange area's filmstrip paste row
         removed that slide with its cleanup's Delete when no images area ran, and this row read
         "no filmstrip card" and nothing of the toolbar */
      const order = await t.slideOrder();
      const X = [t.deck.textSlide, T].find((id) => id && order.includes(id)) ?? T;
      await t.clickCard(X);
      const obj = await t.placeBlock(X, {
        id: 'bold-box',
        type: 'text',
        text: 'Alpha beta gamma delta',
        pos: { x: 160, y: 120, w: 700, h: 80 },
      });
      if (!obj) return { ok: false, observed: 'the text box was not placed' };
      const run = (await t.runsOfBlock('bold-box'))[0];
      await t.openRun(run);
      await t.selectWord(run, 1);
      await t.press('Meta+b');
      const pressed = () => t.attr('[data-control="toolbar.bold"]', 'aria-pressed');
      const onBold = await t.pollUntil(pressed, (v) => v === 'true', 2000).catch(pressed);
      /* the caret to the plain third word */
      const w = await t.wordRect(run, 3);
      await t.clickAt(w.x + w.w / 2, w.y + w.h / 2);
      await t.sleep(300);
      const onPlain = await t.pollUntil(pressed, (v) => v === 'false', 2000).catch(pressed);
      await t.press('Escape');
      const s = await t.settled();
      await t
        .invoke('block.remove', { baseRevision: s.revision, slideId: X, blockId: 'bold-box' })
        .catch(() => undefined);
      await t.settled();
      await t.clickCard(T);
      return {
        ok: onBold === 'true' && onPlain === 'false',
        observed: `on the bold word aria-pressed ${onBold}; on plain text ${onPlain}${X === t.deck.textSlide ? '' : ` (on the title slide: the text slide ${t.deck.textSlide ?? 'was never made'} is not in the deck)`}`,
      };
    },
  );
  // ---- the vector round (docs/archive/rounds/VECTOR.md section 3, 6.1): the icons on the visual rows, read
  // from the menu bar, the right click menus and the toolbar dropdowns with the switch on
  /**
   * The icon of every visible menu row under a root selector: the svg inside `.ts-menu-ic` with
   * its viewBox, size and joined path (`fill`/`stroke` of the first path tell a stroked glyph from
   * a filled one), and anything else drawn there (a sprite `use`, an `img`).
   */
  const iconsUnder = (root) =>
    page.evaluate(
      (sel) =>
        [...document.querySelectorAll(`${sel} [data-control^="menu."]`)]
          .filter(
            (el) =>
              el.getClientRects().length > 0 &&
              el.matches(
                '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], .ts-menu-item, [data-control^="menu."]',
              ),
          )
          .map((el) => {
            const ic = el.querySelector(
              ':scope > .ts-menu-ic, :scope > * > .ts-menu-ic, .ts-menu-ic',
            );
            const svg = ic?.querySelector('svg') ?? null;
            const path = svg?.querySelector('path') ?? null;
            return {
              id: el.getAttribute('data-control'),
              item: (el.getAttribute('data-control') ?? '').replace(/^menu\./, ''),
              submenu: el.getAttribute('aria-haspopup') !== null,
              slot: ic !== null,
              svg: svg !== null,
              viewBox: svg?.getAttribute('viewBox') ?? null,
              width: svg?.getAttribute('width') ?? null,
              height: svg?.getAttribute('height') ?? null,
              d: svg
                ? [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d') ?? '').join(' ')
                : '',
              fillAttr: path?.getAttribute('fill') ?? svg?.getAttribute('fill') ?? null,
              strokeAttr: path?.getAttribute('stroke') ?? svg?.getAttribute('stroke') ?? null,
              others: ic
                ? [...ic.querySelectorAll('use, img')].map((x) => x.tagName.toLowerCase())
                : [],
            };
          }),
      root,
    );
  const drawsGlyph = (icon) => Boolean(icon?.svg) && icon.d.trim() !== '';
  const oneFamily = (icon) =>
    icon.viewBox === '0 0 20 20' &&
    icon.width === '16' &&
    icon.height === '16' &&
    icon.others.length === 0;
  /**
   * Every row of a menubar menu with its icon, the submenus hovered one level down (and the
   * Insert > Shape container of the tree before the round two levels down), the menu closed after.
   */
  const readMenu = async (menuId, { select = null } = {}) => {
    const out = new Map();
    await t.clearAll();
    /* a selection kept for the rows it enables (the Image rows, whose Replace image submenu opens
       only on a picture) */
    if (select !== null) await t.selectObject(select);
    await t.openMenu(menuId);
    const root = `#ts-menu-${menuId}`;
    const take = (rows) => {
      for (const r of rows) if (!out.has(r.id)) out.set(r.id, r);
    };
    const top = await iconsUnder(root);
    take(top);
    for (const parent of top.filter((r) => r.submenu)) {
      await t.hoverRow(parent.item).catch(() => undefined);
      await page
        .locator(`${root} [data-control^="menu.${parent.item}."]`)
        .first()
        .waitFor({ timeout: 2000 })
        .catch(() => undefined);
      const children = (await iconsUnder(root)).filter((r) => r.item.startsWith(`${parent.item}.`));
      take(children);
      for (const inner of children.filter((r) => r.submenu)) {
        await t.hoverRow(inner.item).catch(() => undefined);
        await page
          .locator(`${root} [data-control^="menu.${inner.item}."]`)
          .first()
          .waitFor({ timeout: 2000 })
          .catch(() => undefined);
        take((await iconsUnder(root)).filter((r) => r.item.startsWith(`${inner.item}.`)));
      }
    }
    await t.closeMenus().catch(() => undefined);
    return out;
  };
  /** The rows of an object's right click menu with their icons, the submenus hovered one level down. */
  const readContext = async (blockId) => {
    const out = new Map();
    await t.clearAll();
    await t.selectObject(blockId);
    const b = await t.boxOf(blockId);
    if (!b) return out;
    await t.rightClickAt(b.free.x + b.free.w / 2, b.free.y + b.free.h / 2);
    /* the open menu, never a closed one's fading exit copy (packages/chrome/src/Layer.ts) */
    const root = '.ts-context-menu:not([data-exiting])';
    const top = await iconsUnder(root);
    for (const r of top) out.set(r.id, r);
    for (const parent of top.filter((r) => r.submenu)) {
      await t.hoverContextRow(parent.item).catch(() => undefined);
      await t.sleep(400);
      for (const r of (await iconsUnder(root)).filter((r) => r.item.startsWith(`${parent.item}.`)))
        if (!out.has(r.id)) out.set(r.id, r);
    }
    await t.press('Escape');
    await t.sleep(200);
    return out;
  };
  /** A toolbar dropdown's rows with their icons (the Image, Shape and Line buttons). */
  const readDropdown = async (control) => {
    await t.clearAll();
    /* the Image and Line buttons run their item on a click and open the dropdown from their arrow;
       the Shape button is one dropdown button (shapes.mjs named-rows) */
    const opener = (await t.visible(`${control}.arrow`)) ? `${control}.arrow` : control;
    if (!(await t.visible(opener))) return null;
    await t.clickControl(opener);
    await page
      .locator('[id^="ts-menu-toolbar"] [data-control^="menu."]')
      .first()
      .waitFor({ timeout: 4000 })
      .catch(() => undefined);
    const rows = await iconsUnder('[id^="ts-menu-toolbar"]');
    await t.press('Escape', 2);
    return rows;
  };
  const describeMissing = (ids, map) =>
    ids
      .filter((id) => !drawsGlyph(map.get(`menu.${id}`)))
      .map((id) => {
        const r = map.get(`menu.${id}`);
        return `${id} ${r ? (r.slot ? (r.svg ? 'an svg with no path' : 'an empty slot') : 'no icon slot') : 'not drawn'}`;
      });

  const INSERT_ICON_ROWS = [
    'insert.image',
    'insert.image.upload',
    'insert.image.byUrl',
    'insert.image.logo',
    'insert.image.fromThisPresentation',
    'insert.textBox',
    'insert.shape',
    'insert.shape.shapes.rectangle',
    'insert.shape.shapes.rounded',
    'insert.shape.shapes.ellipse',
    'insert.shape.gallery',
    'insert.shape.arrows',
    'insert.shape.callouts',
    'insert.shape.equation',
    'insert.table',
    'insert.chart',
    'insert.chart.bar',
    'insert.chart.column',
    'insert.chart.line',
    'insert.chart.pie',
    'insert.diagram',
    'insert.wordArt',
    'insert.line',
    'insert.line.line',
    'insert.line.arrow',
    'insert.line.rule',
    'insert.line.elbowConnector',
    'insert.line.curvedConnector',
    'insert.line.curve',
    'insert.line.polyline',
    'insert.line.scribble',
    'insert.specialCharacters',
    'insert.slideNumbers',
    'insert.icon',
    /* the Material row of VECTOR.md 3.2 is the Shader row since the features round's ship two
       (build/b1.md R1: insert.material renamed to insert.shader and unflagged), with the cube */
    'insert.shader',
    'insert.link',
    'insert.comment',
    'insert.newSlide',
  ];
  /* rows 3.2 names as unchanged that a build may not draw (a Google service row is omitted):
     judged only while drawn */
  const INSERT_OPTIONAL_ROWS = ['insert.audio', 'insert.video'];
  const FORMAT_MENU_ROWS = [
    'format.text.bold',
    'format.alignIndent.left',
    'format.alignIndent.center',
    'format.alignIndent.right',
    'format.alignIndent.justified',
    'format.image.cropImage',
    'format.image.maskImage',
    'format.image.replaceImage',
    'format.image.replaceImage.upload',
    'format.image.replaceImage.byUrl',
    'format.image.replaceImage.logo',
    'format.image.replaceImage.fromThisPresentation',
    'format.image.addCaption',
    'format.image.resetImage',
    'format.image.useOnEverySlide',
    'format.image.imageOptions',
    'format.bordersLines',
    'format.bordersLines.borderColor',
    'format.bordersLines.borderWeight',
    'format.bordersLines.borderDash',
    'format.bordersLines.lineStart',
    'format.bordersLines.lineEnd',
    'format.formatOptions',
  ];
  /* the context only rows (model.ts contextOnly): Text fitting (off the Format menu since Round 1,
     docs/NEXT.md 4.1.3 item 20), Drop shadow and Change shape on a shape's right click menu (the
     image list carries no Drop shadow row; the picture's shadow is the Format options section),
     Edit data and Chart type on a chart's */
  const SHAPE_CONTEXT_ROWS = ['format.textFitting', 'format.changeShape', 'format.dropShadow'];
  const CHART_CONTEXT_ROWS = ['format.editData', 'format.chartType'];

  const iconsOn = await t.setAdvanced(true);
  if (iconsOn) t.deck.advanced = true;
  await t.step(
    'menus.icons.insert-rows',
    'open the Insert menu with the switch on and read every row of docs/archive/rounds/VECTOR.md 3.2, the submenus hovered',
    'each row holds an svg with a non empty path in its .ts-menu-ic',
    async () => {
      const insert = await readMenu('insert');
      const missing = describeMissing(INSERT_ICON_ROWS, insert);
      const optional = INSERT_OPTIONAL_ROWS.filter((id) => insert.has(`menu.${id}`));
      const optionalMissing = describeMissing(optional, insert);
      return {
        ok: missing.length === 0 && optionalMissing.length === 0,
        observed: `${insert.size} rows read (switch on ${iconsOn}); ${INSERT_ICON_ROWS.length - missing.length} of ${INSERT_ICON_ROWS.length} named rows draw a glyph; missing: ${missing.join(', ') || 'none'}${optional.length > 0 ? `; drawn optional rows ${optional.join(', ')} missing ${optionalMissing.join(', ') || 'none'}` : ''}`,
      };
    },
  );
  const placedForIcons = await t
    .step(
      null,
      'setup: a rectangle, a chart and a picture on the title slide for the Format rows their selection enables',
      'block.insert through the window API',
      async () => {
        const shape = await t.placeBlock(T, {
          id: 'icons-shape',
          type: 'shape',
          shape: 'rectangle',
          fill: 'plate',
          stroke: 'ink',
          pos: { x: 120, y: 560, w: 240, h: 160 },
        });
        const chart = await t.placeBlock(T, {
          id: 'icons-chart',
          type: 'chart',
          kind: 'bar',
          categories: ['North', 'South', 'West'],
          series: [{ name: 'Bookings', values: [30, 45, 20] }],
          pos: { x: 420, y: 520, w: 520, h: 300 },
        });
        const picture = await t.placePicture(
          T,
          { x: 1000, y: 560, w: 240, h: 160 },
          'icons-picture',
        );
        return {
          ok: Boolean(shape && chart && picture),
          observed: `shape ${shape?.id ?? 'none'}, chart ${chart?.id ?? 'none'}, picture ${picture?.id ?? 'none'}`,
        };
      },
    )
    .then((r) => r.ok === true);
  await t.step(
    'menus.icons.format-rows',
    "open the Format menu with the picture selected and read every row of 3.3, the submenus hovered; the shape's right click menu for Text fitting and Change shape; the chart's for Edit data and Chart type",
    'each row draws an icon',
    async () => {
      await t.clearAll();
      if (placedForIcons) await t.selectObject('icons-picture');
      const format = await readMenu('format', { select: placedForIcons ? 'icons-picture' : null });
      const missing = describeMissing(FORMAT_MENU_ROWS, format);
      const shapeCtx = placedForIcons ? await readContext('icons-shape') : new Map();
      const chartCtx = placedForIcons ? await readContext('icons-chart') : new Map();
      const shapeMissing = describeMissing(SHAPE_CONTEXT_ROWS, shapeCtx);
      const chartMissing = describeMissing(CHART_CONTEXT_ROWS, chartCtx);
      return {
        ok:
          placedForIcons &&
          missing.length === 0 &&
          shapeMissing.length === 0 &&
          chartMissing.length === 0,
        observed: `Format menu: ${format.size} rows read, ${FORMAT_MENU_ROWS.length - missing.length} of ${FORMAT_MENU_ROWS.length} draw a glyph, missing ${missing.join(', ') || 'none'}; the shape's right click menu (${shapeCtx.size} rows): missing ${shapeMissing.join(', ') || 'none'}; the chart's (${chartCtx.size} rows): missing ${chartMissing.join(', ') || 'none'}`,
      };
    },
  );
  await t.step(
    'menus.icons.one-family',
    'open every menu of the bar (the submenus hovered) and the toolbar Image, Shape and Line dropdowns; read every icon under a row',
    'every icon is svg[viewBox="0 0 20 20"][width="16"][height="16"]; no use, no img, no other viewBox; the eight line kinds are distinct stroked paths',
    async () => {
      const menus = await menuIds(page);
      const all = new Map();
      for (const id of menus)
        for (const [k, v] of await readMenu(id)) if (!all.has(k)) all.set(k, v);
      const dropdowns = {};
      for (const control of ['toolbar.insertImage', 'toolbar.insertShape', 'toolbar.insertLine']) {
        const rows = await readDropdown(control);
        dropdowns[control] = rows === null ? 'no button' : `${rows.length} rows`;
        for (const r of rows ?? [])
          if (!all.has(`${control}:${r.id}`)) all.set(`${control}:${r.id}`, r);
      }
      const withIcon = [...all.values()].filter((r) => r.svg || r.others.length > 0);
      const offFamily = withIcon.filter((r) => !oneFamily(r));
      const lineKinds = [
        'line',
        'arrow',
        'rule',
        'elbowConnector',
        'curvedConnector',
        'curve',
        'polyline',
        'scribble',
      ].map((k) => all.get(`menu.insert.line.${k}`));
      const lineGlyphs = lineKinds.filter((r) => drawsGlyph(r));
      const stroked = lineGlyphs.filter(
        (r) => r.fillAttr === 'none' || (r.strokeAttr !== null && r.strokeAttr !== 'none'),
      );
      const distinctLines = new Set(lineGlyphs.map((r) => r.d)).size;
      const linesOk = lineGlyphs.length === 8 && distinctLines === 8 && stroked.length === 8;
      return {
        ok: withIcon.length > 0 && offFamily.length === 0 && linesOk,
        observed: `${menus.length} menus and ${Object.entries(dropdowns)
          .map(([k, v]) => `${k} ${v}`)
          .join(
            ', ',
          )}: ${all.size} rows, ${withIcon.length} with an icon, ${offFamily.length} off the family${
          offFamily.length > 0
            ? ` (${offFamily
                .slice(0, 6)
                .map(
                  (r) =>
                    `${r.id} viewBox ${r.viewBox} ${r.width}x${r.height}${r.others.length > 0 ? ` ${r.others.join('+')}` : ''}`,
                )
                .join('; ')})`
            : ''
        }; line kinds: ${lineGlyphs.length} glyphs, ${distinctLines} distinct, ${stroked.length} stroked`,
      };
    },
  );
  if (placedForIcons) {
    for (const id of ['icons-shape', 'icons-chart', 'icons-picture']) {
      const s = await t.settled();
      await t
        .invoke('block.remove', { baseRevision: s.revision, slideId: T, blockId: id })
        .catch(() => undefined);
    }
    await t.settled();
  }
  await t.advancedBack('the chrome rows of the product round and the vector round');
}
