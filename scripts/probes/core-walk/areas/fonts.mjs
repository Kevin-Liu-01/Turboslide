// The font catalog, the probe's rows (docs/archive/rounds/PRODUCT.md 4.2, 8.1 `fonts.*` with the driver
// `probe --core`): the Font dropdown on the text tail with its search field, the brand and used
// groups and the catalog by category, a face applied to a run and undone, the search, the Format
// > Text > Font row, More fonts with a licence line per family, the face after a reload and in
// the show, and font.list on the window API and over HTTP. The network budget row and the two
// export rows are core/brand.spec.ts and core/export.spec.ts.
//
// The dropdown and its ids are B5a's (PRODUCT.md 7.1: `toolbar.font`, `toolbar.font.search`,
// `toolbar.font.group.<brand|used|sans|serif|display|mono>`, `toolbar.font.row.<id>`,
// `toolbar.font.more`, `dialog.moreFonts`, `dialog.moreFonts.row.<id>`,
// `dialog.moreFonts.licence.<id>`, `format.text.font`). Today the control is drawn disabled on
// purpose ("The GT theme sets Inter", toolbar-tails.ts 173 to 181), so the rows read not driven
// while it is (8.1: a control drawn disabled on purpose is not driven, never broken).

export const NAME = 'fonts';
export const IDS = [
  'fonts.dropdown.opens',
  'fonts.dropdown.apply-selection',
  'fonts.dropdown.search',
  'fonts.format-menu.row',
  'fonts.more-fonts.licence',
  'fonts.face.reload-and-show',
  'fonts.agent.font-list',
  /* the features round, ship one (docs/archive/rounds/FEATURES.md 3.1, 3.2, 3.5): the v4.1 licence link, the
     fallback face in the stack, the display features gated on Inter, Geist and the six families,
     the P1 category search and the table taking a family; driven by `featuresRound` below */
  'fonts.links.licence-v4-1',
  'fonts.fallback.in-stack',
  'fonts.display-features.inter-only',
  'fonts.catalog.geist',
  'fonts.catalog.six-families',
  'fonts.picker.search-category',
  'fonts.table.takes-family',
  /* the field fonts hotfix (docs/gslides-parity/features/build/field-fonts.md): the cover's
     title and subtitle and a statement's big line take a face of their own; driven by
     `fieldFace` below */
  'fonts.field.own-face',
];

/** The 26 families of SPEC-5-amendments A5 (`packages/schema/src/fonts.ts` on the branch). */
export const FONT_IDS = [
  'inter',
  'roboto',
  'open-sans',
  'lato',
  'montserrat',
  'poppins',
  'source-sans-3',
  'source-serif-4',
  'merriweather',
  'playfair-display',
  'lora',
  'pt-serif',
  'libre-baskerville',
  'eb-garamond',
  'nunito',
  'raleway',
  'work-sans',
  'dm-sans',
  'space-grotesk',
  'oswald',
  'bebas-neue',
  'roboto-mono',
  'jetbrains-mono',
  'ibm-plex-sans',
  'ibm-plex-mono',
  'fira-code',
];
/** The eight families of the features round (docs/archive/rounds/FEATURES.md 3.2), on top of the product round's 26. */
export const FEATURES_FONT_IDS = [
  'geist',
  'geist-mono',
  'instrument-sans',
  'manrope',
  'bricolage-grotesque',
  'schibsted-grotesk',
  'newsreader',
  'fraunces',
];
/** The brand deck's own face (`packages/schema/src/fonts.ts`), added with the 81-slide deck. */
const BRAND_FONT_IDS = ['katagami-text'];
/** The catalog the rows count: 35 families since the brand deck's face. */
export const CATALOG_IDS = [...FONT_IDS, ...FEATURES_FONT_IDS, ...BRAND_FONT_IDS];
const LANE = 'B5a';

/** The path of a request to the fonts route (a face file or a face stylesheet), else null. */
export function facePath(url) {
  try {
    const { pathname } = new URL(url);
    return pathname.startsWith('/fonts/') ? pathname : null;
  } catch {
    return null;
  }
}

/** The catalog id a face file's path names (`/fonts/<version>/<id>/<file>`), else null. */
export function facePathId(pathname) {
  const parts = pathname.split('/');
  return parts.length === 5 && parts[1] === 'fonts' && parts[2] !== 'faces' ? parts[3] : null;
}

/**
 * The faces of one family in `document.fonts`, counted by FontFace status, from the list the page
 * answers (`{ family, status }` per face; a family may carry its quotes). A face whose file never
 * arrived reads `error`, one no text has asked for `unloaded`, one still on the wire `loading`.
 */
export function faceStatuses(faces, family) {
  const counts = { loaded: 0, loading: 0, unloaded: 0, error: 0 };
  for (const face of faces) {
    if (face.family.replace(/["']/g, '') !== family) continue;
    counts[face.status] = (counts[face.status] ?? 0) + 1;
  }
  return counts;
}

/**
 * The rows' reading of a picked family's face: whether one loaded, how long after the pick it was
 * read, the family's faces by status, and the fonts route's failed answers during the step. The
 * guard's first walks of 2026-12-08 and 9 read only "a Geist face loaded false", while the face
 * files answered 404 on a fresh instance (server/fonts.ts); these words name that case. The
 * family's own files (`id`, the catalog id) come first, before the files of the dropdown's other
 * rows, which draw each family in its face; a request the browser aborts after an error status
 * for the same path is the status alone.
 */
export function faceReading(family, counts, ms, failed = [], id = family.toLowerCase()) {
  const states = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([status, n]) => `${n} ${status}`);
  const isStatus = (f) => /^\d+$/.test(f.status);
  const answered = new Set(failed.filter(isStatus).map((f) => f.path));
  const kept = failed.filter((f) => isStatus(f) || !answered.has(f.path));
  const own = (f) => facePathId(f.path) === id;
  const ordered = [...kept.filter(own), ...kept.filter((f) => !own(f))];
  const answers = [...new Set(ordered.map((f) => `${f.status} for ${f.path}`))];
  const routeNote =
    answers.length === 0
      ? ''
      : `; the fonts route answered ${answers.slice(0, 3).join(', ')}${answers.length > 3 ? ` and ${answers.length - 3} more` : ''}`;
  return `a ${family} face loaded ${counts.loaded > 0} ${ms} ms after the pick (${family} faces: ${states.join(', ') || 'none'}${routeNote})`;
}

export async function run(t) {
  const { page, BASE } = t;
  const F = await t
    .setup('a slide for the font rows', 'slide.new through the window API', async () => {
      const id = await t.setupSlide(t.deck.brandSlide ?? t.deck.titleSlide, 'blank');
      t.deck.fontSlide = id;
      return { ok: Boolean(id), observed: `slide ${id}` };
    })
    .then(() => t.deck.fontSlide);
  await t.clickCard(F);
  await t.clearAll();
  const BOX = await t
    .setup('a text box for the font rows', 'block.insert through the window API', async () => {
      const obj = await t.placeBlock(F, {
        id: 'font-box',
        type: 'text',
        text: 'Renewal terms for the quarter',
        pos: { x: 160, y: 200, w: 900, h: 140 },
      });
      return { ok: Boolean(obj), observed: obj ? obj.id : 'none' };
    })
    .then(() => 'font-box');

  /** The Font control's state on the tail with the box selected: absent, disabled or live. */
  const fontControl = async () => {
    await t.clearAll();
    await t.selectObject(BOX);
    let control = 'toolbar.font';
    if (!(await t.visible(control))) {
      /* the control may sit in More when the tail folded */
      if (await t.visible('toolbar.more')) {
        await t.clickControl('toolbar.more');
        await t.sleep(300);
        if (await t.visible('toolbar.more.toolbar.font')) control = 'toolbar.more.toolbar.font';
        else {
          await t.press('Escape');
          return { state: 'absent' };
        }
      } else return { state: 'absent' };
    }
    const facts = await page.evaluate((c) => {
      const el = document.querySelector(`[data-control="${c}"]`);
      return {
        disabled:
          el?.getAttribute('aria-disabled') === 'true' || el?.hasAttribute('disabled') || false,
        tag: el?.tagName.toLowerCase() ?? null,
        text: el?.textContent?.trim() ?? '',
        chevron: Boolean(el?.querySelector('svg, .ts-tb-chevron, [class*="arrow"]')),
      };
    }, control);
    return { state: facts.disabled ? 'disabled' : 'live', control, ...facts };
  };
  /** Opens the dropdown; answers the state when it cannot. */
  const openDropdown = async () => {
    const f = await fontControl();
    if (f.state !== 'live') return f;
    await t.clickControl(f.control);
    const shown = await t
      .pollUntil(
        () => t.visible('toolbar.font.search'),
        (x) => x,
        6000,
      )
      .catch(() => false);
    /* the list draws once the catalog rows are in (FontPicker.tsx `toolbar.font.list` with
       data-rows; `toolbar.font.loading` while they are not); the first smoke read the plate
       before its rows */
    if (shown)
      await page
        .locator('[data-control="toolbar.font.list"][data-rows]')
        .first()
        .waitFor({ timeout: 10_000 })
        .catch(() => undefined);
    /* a plate whose list reads the dispatcher's NotImplementedError has no catalog wired on this
       build (font.list); the rows read not built rather than failed */
    const loading = shown ? await t.textOf('toolbar.font.loading') : null;
    if (loading !== null && t.notImplemented(new Error(loading))) {
      await t.press('Escape');
      return { ...f, state: 'catalog', open: false, loading };
    }
    return { ...f, open: shown };
  };
  const notLive = (f) =>
    f.state === 'catalog'
      ? t.notBuilt('font.list', LANE, `the dropdown opened and its list reads "${f.loading}"`)
      : f.state === 'absent'
        ? t.notBuilt('toolbar.font', LANE, 'no Font control on the text tail')
        : f.state === 'disabled'
          ? t.notBuilt(
              'toolbar.font',
              LANE,
              `the control is drawn disabled on purpose (toolbar-tails.ts 173 to 181, "${f.text}"); a disabled control is not driven, never broken (PRODUCT.md 8.1)`,
            )
          : {
              ok: false,
              observed: `the Font control is live but its dropdown did not open (toolbar.font.search absent)`,
            };
  const familyOfBox = () =>
    page.evaluate((id) => {
      const el = document.querySelector(
        `.ts-stagewrap.ts-editor .pt-slide [data-block="${id}"] [data-run], .ts-stagewrap.ts-editor .pt-slide [data-block="${id}"]`,
      );
      return el ? getComputedStyle(el).fontFamily : null;
    }, BOX);
  const storedFamily = async () => (await t.blockOf(F, BOX))?.block?.typography?.family ?? null;

  await t.step(
    'fonts.dropdown.opens',
    'select the text box, open the Font dropdown, read its groups and rows',
    'the search field, the kit faces under Brand, the used families, the catalog by category, each label in its face',
    async () => {
      const f = await openDropdown();
      if (f.state !== 'live' || !f.open) return notLive(f);
      const facts = await page.evaluate(() => {
        const groups = ['brand', 'used', 'sans', 'serif', 'display', 'mono'].filter((g) =>
          document.querySelector(`[data-control="toolbar.font.group.${g}"]`),
        );
        const rows = [...document.querySelectorAll('[data-control^="toolbar.font.row."]')].map(
          (el) => {
            const id = el.getAttribute('data-control').replace('toolbar.font.row.', '');
            const family = getComputedStyle(el).fontFamily.toLowerCase();
            const label = el.textContent?.trim() ?? '';
            const word = label.split(/\s+/)[0]?.toLowerCase() ?? '';
            return {
              id,
              label,
              inFace: family.includes(word) || family.includes(id.split('-')[0]),
            };
          },
        );
        return {
          groups,
          rows: rows.length,
          notInFace: rows.filter((r) => !r.inFace).map((r) => r.id),
          more: Boolean(document.querySelector('[data-control="toolbar.font.more"]')),
        };
      });
      await t.press('Escape');
      await t.clearAll();
      return {
        ok:
          facts.groups.includes('brand') &&
          facts.groups.includes('sans') &&
          facts.groups.includes('serif') &&
          facts.rows >= 26 &&
          facts.notInFace.length === 0 &&
          facts.more,
        observed: `groups ${facts.groups.join(', ')}; ${facts.rows} rows; labels not drawn in their face ${facts.notInFace.join(', ') || 'none'}; More fonts ${facts.more}`,
      };
    },
  );

  await t.step(
    'fonts.dropdown.apply-selection',
    'pick Roboto in the dropdown; Cmd+Z',
    "the run's typography.family is roboto and it draws in Roboto; Cmd+Z takes it back",
    async () => {
      const f = await openDropdown();
      if (f.state !== 'live' || !f.open) return notLive(f);
      const before = await familyOfBox();
      const storedBefore = await storedFamily();
      const revBefore = (await t.state()).revision;
      if (!(await t.visible('toolbar.font.row.roboto'))) {
        await t.press('Escape');
        return { ok: false, observed: 'no toolbar.font.row.roboto in the open dropdown' };
      }
      await t.clickControl('toolbar.font.row.roboto');
      const stored = await t
        .pollUntil(storedFamily, (x) => x === 'roboto', 8000)
        .catch(storedFamily);
      const drawn = await t
        .pollUntil(familyOfBox, (x) => /roboto/i.test(x ?? ''), 8000)
        .catch(familyOfBox);
      await t.settled();
      /* the family read comes from the optimistic document; the revision moves with the ack */
      const revAfter = await t
        .pollUntil(
          async () => (await t.state()).revision,
          (r) => r !== revBefore,
          8000,
        )
        .catch(async () => (await t.state()).revision);
      await t.clearAll();
      await t.press('Meta+z');
      const undone = await t
        .pollUntil(storedFamily, (x) => x === storedBefore, 8000)
        .catch(storedFamily);
      await t.settled();
      return {
        ok:
          stored === 'roboto' &&
          /roboto/i.test(drawn ?? '') &&
          revAfter === revBefore + 1 &&
          undone === storedBefore,
        observed: `family ${storedBefore ?? 'none'} -> ${stored}; drawn ${before} -> ${drawn}; revision ${revBefore} -> ${revAfter}; after Cmd+Z ${undone ?? 'none'}`,
      };
    },
  );

  await t.step(
    'fonts.dropdown.search',
    'type mer into the search field',
    'Merriweather alone is listed',
    async () => {
      const f = await openDropdown();
      if (f.state !== 'live' || !f.open) return notLive(f);
      await t.clickControl('toolbar.font.search');
      await t.typeHuman('mer');
      await t.sleep(400);
      const rows = await page.evaluate(() =>
        [...document.querySelectorAll('[data-control^="toolbar.font.row."]')]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => el.getAttribute('data-control').replace('toolbar.font.row.', '')),
      );
      await t.press('Escape');
      await t.clearAll();
      return {
        ok: rows.length === 1 && rows[0] === 'merriweather',
        observed: `rows ${rows.join(', ') || 'none'}`,
      };
    },
  );

  await t.step(
    'fonts.format-menu.row',
    'Format > Text > Font with the box selected',
    'the same dropdown opens',
    async () => {
      await t.clearAll();
      await t.selectObject(BOX);
      const r = await t.reachRow('format', 'format.text', 'format.text.font');
      if (!r.present) {
        await t.advancedBack('Format > Text > Font');
        return t.notBuilt('format.text.font', LANE, 'no Font row under Format > Text');
      }
      await t.menuPath('format', 'format.text', 'format.text.font');
      const open = await t
        .pollUntil(
          () => t.visible('toolbar.font.search'),
          (x) => x,
          6000,
        )
        .catch(() => false);
      await t.press('Escape');
      await t.advancedBack('Format > Text > Font');
      return {
        ok: open,
        observed: `${r.switched ? 'with the switch on; ' : ''}dropdown open ${open}`,
      };
    },
  );

  await t.step(
    'fonts.more-fonts.licence',
    'More fonts at the foot of the dropdown',
    'the dialog lists every family of the catalog (35 with the brand deck face) with a licence line and a link each',
    async () => {
      const f = await openDropdown();
      if (f.state !== 'live' || !f.open) return notLive(f);
      if (!(await t.visible('toolbar.font.more'))) {
        await t.press('Escape');
        return { ok: false, observed: 'no More fonts row at the foot of the dropdown' };
      }
      await t.clickControl('toolbar.font.more');
      await t.waitControl('dialog.moreFonts', 8000);
      const facts = await page.evaluate((ids) => {
        const rows = ids.filter((id) =>
          document.querySelector(`[data-control="dialog.moreFonts.row.${id}"]`),
        );
        const licences = ids.map((id) => {
          const el = document.querySelector(`[data-control="dialog.moreFonts.licence.${id}"]`);
          const text = el?.textContent ?? '';
          return {
            id,
            ok:
              /SIL Open Font License 1\.1|Apache License 2\.0/.test(text) &&
              Boolean(
                el?.querySelector('a[href]') || el?.closest('a[href]') || el?.matches('a[href]'),
              ),
          };
        });
        return {
          rows: rows.length,
          licencesOk: licences.filter((l) => l.ok).length,
          missing: licences.filter((l) => !l.ok).map((l) => l.id),
        };
      }, CATALOG_IDS);
      await t.press('Escape');
      await t.waitGone('[data-control="dialog.moreFonts"]', 4000);
      await t.clearAll();
      return {
        ok: facts.rows === CATALOG_IDS.length && facts.licencesOk === CATALOG_IDS.length,
        observed: `${facts.rows} of ${CATALOG_IDS.length} rows; ${facts.licencesOk} licence lines with a link; missing ${facts.missing.join(', ') || 'none'}`,
      };
    },
  );

  await t.step(
    'fonts.face.reload-and-show',
    'apply Roboto, reload the editor, read the box, enter the show and read it there',
    'the face survives the reload and draws in the show',
    async () => {
      const f = await openDropdown();
      if (f.state !== 'live' || !f.open) return notLive(f);
      if (!(await t.visible('toolbar.font.row.roboto'))) {
        await t.press('Escape');
        return { ok: false, observed: 'no toolbar.font.row.roboto in the open dropdown' };
      }
      await t.clickControl('toolbar.font.row.roboto');
      await t.pollUntil(storedFamily, (x) => x === 'roboto', 8000).catch(() => undefined);
      await t.settled();
      await t.reloadTo(`${BASE}/edit/${t.deck.id}#${F}`);
      await t.settled();
      await t.clickCard(F);
      const afterReload = await t
        .pollUntil(familyOfBox, (x) => /roboto/i.test(x ?? ''), 8000)
        .catch(familyOfBox);
      await t.clickControl('present.open');
      const inShow = await t
        .pollUntil(
          () => t.has('[data-control="present.show"]'),
          (x) => x,
          10_000,
        )
        .catch(() => false);
      await t.sleep(500);
      const inShowFamily = await page.evaluate((id) => {
        const el = document.querySelector(
          `.ts-stagewrap.is-present .pt-slide:not(.is-leaving) [data-block="${id}"]`,
        );
        return el ? getComputedStyle(el.querySelector('[data-run]') ?? el).fontFamily : null;
      }, BOX);
      await t.press('Escape');
      await t.waitGone('[data-control="present.show"]', 8000);
      /* the box back to the theme's face for the rows after */
      const s = await t.settled();
      await t
        .invoke('block.set', {
          baseRevision: s.revision,
          slideId: F,
          blockId: BOX,
          path: '/typography/family',
        })
        .catch(() => undefined);
      await t.settled();
      return {
        ok: /roboto/i.test(afterReload ?? '') && inShow && /roboto/i.test(inShowFamily ?? ''),
        observed: `after the reload ${afterReload}; show entered ${inShow}, family ${inShowFamily}`,
      };
    },
  );

  await t.step(
    'fonts.agent.font-list',
    'font.list on the window API, then over HTTP with the bearer',
    'every family of the catalog (35 with the brand deck face) with a licence each way',
    async () => {
      const actions = await t.windowActions();
      if (!actions.has('font.list'))
        return t.notBuilt('font.list', LANE, 'the window API lists no font.list action');
      const rowsOf = (answer) => {
        const list = answer?.fonts ?? answer?.items ?? answer?.rows ?? answer;
        return Array.isArray(list) ? list : [];
      };
      const got = await t.invoke('font.list', {}).catch((e) => ({ error: String(e), raw: e }));
      if (got?.raw && t.notImplemented(got.raw))
        return t.notBuilt(
          'font.list',
          LANE,
          `the window transport answers ${String(got.error).split('\n')[0]}`,
        );
      const rows = rowsOf(got);
      const licences = rows.filter(
        (r) => typeof r.licence === 'string' || typeof r.license === 'string',
      ).length;
      const http = await t.httpAction('font.list', {});
      const httpRows = http.noBearer ? null : rowsOf(http.body);
      return {
        ok:
          rows.length === CATALOG_IDS.length &&
          licences === CATALOG_IDS.length &&
          httpRows !== null &&
          httpRows.length === CATALOG_IDS.length,
        observed: `window API: ${rows.length} rows, ${licences} with a licence${got?.error ? ` (${got.error})` : ''}; HTTP ${http.noBearer ? 'not driven: no bearer for this origin' : `${http.status}, ${httpRows?.length ?? 'no'} rows`}`,
      };
    },
  );
  await featuresRound(t, { F, BOX, openDropdown, notLive, familyOfBox, storedFamily });
  await fieldFace(t, { notLive });
}

/**
 * The features round, ship one (docs/archive/rounds/FEATURES.md 3.1 items 2, 3 and 5, 3.2, 3.5; the rows
 * `fonts.links.licence-v4-1` to `fonts.table.takes-family`): the v4.1 licence link in More fonts,
 * 'Inter Fallback' second in the sheet's stack, the display features on Inter alone, Geist and
 * Geist Mono and the six families in the dropdown, the P1 search over the category and a table
 * taking a family. The dropdown is the product round's (B1 owns the picker's tree, B2 the files);
 * a dropdown that is not live reads the product round's not built sentence, and the deck's title
 * heading is the heading the display rows read.
 */
async function featuresRound(t, h) {
  const { page } = t;
  const { F, BOX } = h;
  const ROW = 'B2';
  await t.clickCard(F);
  await t.clearAll();
  /** The rows of the open dropdown grouped by their group container, with the visible ones. */
  const dropdownRows = () =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-control^="toolbar.font.row."]')];
      return rows.map((el) => ({
        id: el.getAttribute('data-control').replace('toolbar.font.row.', ''),
        visible: el.getClientRects().length > 0,
        group:
          el
            .closest('[data-control^="toolbar.font.group."]')
            ?.getAttribute('data-control')
            ?.replace('toolbar.font.group.', '') ?? null,
      }));
    });
  /** When pickRow last clicked a row (ms since the epoch); the face rows time their reading from it. */
  let lastPickAt = 0;
  /** Picks a family in the open dropdown for the selected block; answers whether the row was there. */
  const pickRow = async (id) => {
    if (!(await t.visible(`toolbar.font.row.${id}`))) {
      await t.clickControl('toolbar.font.search').catch(() => undefined);
      await t.typeHuman(id.split('-')[0]);
      await t.sleep(400);
    }
    if (!(await t.visible(`toolbar.font.row.${id}`))) {
      await t.press('Escape');
      return false;
    }
    lastPickAt = Date.now();
    await t.clickControl(`toolbar.font.row.${id}`);
    await t.settled();
    return true;
  };
  /** The family's faces in document.fonts by status (faceStatuses). */
  const facesOf = (family) =>
    page
      .evaluate(() => [...document.fonts].map((f) => ({ family: f.family, status: f.status })))
      .then((faces) => faceStatuses(faces, family));
  /**
   * Polls the family's faces for one loaded face for up to 8 s; answers whether one loaded and the
   * reading of faceReading, timed from `since` (the click on the row), with the fonts route's
   * failed answers `watch` collected.
   */
  const faceLoad = async (family, since, watch) => {
    const counts = await t
      .pollUntil(
        () => facesOf(family),
        (x) => x.loaded > 0,
        8000,
      )
      .catch(() => facesOf(family));
    const ms = Date.now() - since;
    watch.stop();
    return { loaded: counts.loaded > 0, reading: faceReading(family, counts, ms, watch.failed) };
  };
  /** Collects the fonts route's answers of 400 and over, and its failed requests, until `stop`. */
  const watchFaceFiles = () => {
    const failed = [];
    const onResponse = (response) => {
      const path = facePath(response.url());
      if (path !== null && response.status() >= 400)
        failed.push({ status: String(response.status()), path });
    };
    const onFailed = (request) => {
      const path = facePath(request.url());
      if (path !== null) failed.push({ status: request.failure()?.errorText ?? 'failed', path });
    };
    page.on('response', onResponse);
    page.on('requestfailed', onFailed);
    return {
      failed,
      stop: () => {
        page.off('response', onResponse);
        page.off('requestfailed', onFailed);
      },
    };
  };
  const featuresOf = (selector) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).fontFeatureSettings : null;
    }, selector);
  /** The title slide's heading run and its block. */
  const heading = async () => {
    await t.clickCard(t.deck.titleSlide);
    await t.clearAll();
    const run = await page.evaluate(
      () =>
        [
          ...document.querySelectorAll(
            '.ts-stagewrap.ts-editor .pt-slide:not(.is-leaving) [data-run]',
          ),
        ]
          .map((el) => el.getAttribute('data-run') ?? '')
          .find((r) => /heading/.test(r)) ?? null,
    );
    const block = run ? await t.blockOfRun(run) : null;
    return {
      run,
      block,
      selector: run ? `.ts-stagewrap.ts-editor .pt-slide [data-run="${run}"]` : null,
    };
  };
  /** The dropdown opened on a block selected as an object; answers the dropdown facts. */
  const openOn = async (id) => {
    await t.clearAll();
    await t.selectObject(id);
    let control = 'toolbar.font';
    if (!(await t.visible(control))) {
      if (await t.visible('toolbar.more')) {
        await t.clickControl('toolbar.more');
        await t.sleep(300);
        control = 'toolbar.more.toolbar.font';
      }
    }
    if (!(await t.visible(control))) return { state: 'absent', control };
    const disabled = await page.evaluate((c) => {
      const el = document.querySelector(`[data-control="${c}"]`);
      return el?.getAttribute('aria-disabled') === 'true' || el?.hasAttribute('disabled') || false;
    }, control);
    if (disabled) return { state: 'disabled', control, text: await t.textOf(control) };
    await t.clickControl(control);
    const shown = await t
      .pollUntil(
        () => t.visible('toolbar.font.search'),
        (x) => x,
        6000,
      )
      .catch(() => false);
    if (shown)
      await page
        .locator('[data-control="toolbar.font.list"][data-rows]')
        .first()
        .waitFor({ timeout: 10_000 })
        .catch(() => undefined);
    return { state: 'live', control, open: shown };
  };

  await t.step(
    'fonts.links.licence-v4-1',
    "More fonts; read the Inter licence link's href and every href of the dialog",
    'the href is https://github.com/rsms/inter/blob/v4.1/LICENSE.txt and no href names v4.001',
    async () => {
      const f = await h.openDropdown();
      if (f.state !== 'live' || !f.open) return h.notLive(f);
      if (!(await t.visible('toolbar.font.more'))) {
        await t.press('Escape');
        return { ok: false, observed: 'no More fonts row at the foot of the dropdown' };
      }
      await t.clickControl('toolbar.font.more');
      await t.waitControl('dialog.moreFonts', 8000);
      const facts = await page.evaluate(() => {
        const dialog =
          document.querySelector('[data-control="dialog.moreFonts"]')?.closest('[role="dialog"]') ??
          document.querySelector('[data-control="dialog.moreFonts"]');
        const inter = document.querySelector('[data-control="dialog.moreFonts.licence.inter"]');
        const link =
          inter?.querySelector('a[href]') ??
          inter?.closest('a[href]') ??
          (inter?.matches('a[href]') ? inter : null);
        const hrefs = [...(dialog?.querySelectorAll('a[href]') ?? [])].map(
          (a) => a.getAttribute('href') ?? '',
        );
        return {
          inter: link?.getAttribute('href') ?? null,
          hrefs,
          stale: hrefs.filter((x) => /v4\.001/.test(x)),
        };
      });
      await t.press('Escape');
      await t.waitGone('[data-control="dialog.moreFonts"]', 4000);
      await t.clearAll();
      const want = 'https://github.com/rsms/inter/blob/v4.1/LICENSE.txt';
      return {
        ok: facts.inter === want && facts.stale.length === 0,
        observed: `the Inter licence href ${facts.inter ?? 'none'} (wanted ${want}); ${facts.hrefs.length} hrefs in the dialog, naming v4.001: ${facts.stale.join(', ') || 'none'}${facts.inter === want ? '' : ` (FEATURES.md 3.1 item 2, ${ROW}; the one line of font-picker-model.ts lands in B1's commit)`}`,
      };
    },
  );

  await t.step(
    'fonts.fallback.in-stack',
    "read the sheet root's computed font-family and document.fonts",
    "the stack lists 'Inter Fallback' second and document.fonts lists the face",
    async () => {
      const facts = await page.evaluate(() => {
        const sheet = document.querySelector('.ts-stagewrap.ts-editor .pt-slide:not(.is-leaving)');
        const root = sheet?.closest('.ts-sheet') ?? sheet;
        const family = root ? getComputedStyle(root).fontFamily : null;
        const stack = family
          ? family.split(',').map((x) => x.trim().replace(/^["']|["']$/g, ''))
          : [];
        const faces = [...document.fonts].map((f) => f.family.replace(/["']/g, ''));
        return {
          family,
          stack,
          fallbackFace: faces.includes('Inter Fallback'),
          faces: [...new Set(faces)].slice(0, 12),
        };
      });
      return {
        ok: facts.stack[1] === 'Inter Fallback' && facts.fallbackFace,
        observed: `computed font-family "${facts.family}" (second "${facts.stack[1] ?? 'none'}"); document.fonts lists Inter Fallback ${facts.fallbackFace} (faces ${facts.faces.join(', ')})${facts.stack[1] === 'Inter Fallback' ? '' : ` (FEATURES.md 3.1 item 3, ${ROW})`}`,
      };
    },
  );

  await t.step(
    'fonts.display-features.inter-only',
    'the title heading to Playfair Display through the window API, then back to Inter; the deck to the General Translation theme and back; the kit display face to Fraunces',
    'the heading computes font-feature-settings normal on Playfair Display; on Inter "cv11", "ss01" in the General Translation theme and normal in every other theme (the deck from /new is Simple); normal on every heading with the kit on Fraunces',
    async () => {
      /* the family is written through the window API (block.set /typography/family, a setup
         write): the row measures the renderer's gate on the face (FEATURES.md 3.1 item 5), not
         the picker, and the title heading's Font control is drawn disabled on purpose */
      const head = await heading();
      if (!head.block) {
        await t.clickCard(F);
        return { ok: false, observed: 'no heading run on the title slide' };
      }
      const setFamily = async (value) => {
        const s = await t.settled();
        try {
          await t.invoke('block.set', {
            baseRevision: s.revision,
            slideId: t.deck.titleSlide,
            blockId: head.block,
            path: '/typography/family',
            ...(value === undefined ? {} : { value }),
          });
          await t.settled();
          return true;
        } catch (error) {
          return String(error).split('\n')[0].slice(0, 120);
        }
      };
      try {
        const before = await featuresOf(head.selector);
        const wrote = await setFamily('playfair-display');
        const onPlayfair = await t
          .pollUntil(
            () => featuresOf(head.selector),
            (x) => x === 'normal',
            8000,
          )
          .catch(() => featuresOf(head.selector));
        const back = await setFamily(undefined);
        /* the design round (docs/DESIGN.md 4.2, 7.2): Inter draws General Translation's alternates
           in that theme alone; the deck from /new is Simple, so Inter reads normal there, and the
           theme is set to General Translation for the alternates, then put back */
        const info = await t.invoke('deck.info', {}).catch(() => ({}));
        const theme = typeof info.theme === 'string' ? info.theme : 'simple';
        const onInterHere = await t
          .pollUntil(
            () => featuresOf(head.selector),
            (x) => x === 'normal' || (/cv11/.test(x ?? '') && /ss01/.test(x ?? '')),
            8000,
          )
          .catch(() => featuresOf(head.selector));
        const themeSet = async (value) => {
          const s = await t.settled();
          await t
            .invoke('deck.set', { path: '/theme', value, baseRevision: s.revision })
            .catch(() => undefined);
          await t.settled();
        };
        if (theme !== 'general-translation') await themeSet('general-translation');
        const onInter = await t
          .pollUntil(
            () => featuresOf(head.selector),
            (x) => /cv11/.test(x ?? '') && /ss01/.test(x ?? ''),
            8000,
          )
          .catch(() => featuresOf(head.selector));
        if (theme !== 'general-translation') await themeSet(theme);
        const interElsewhere =
          theme === 'general-translation' ? 'normal' : (onInterHere ?? 'unread');
        /* the kit half: brand.set /fonts/display fraunces (a setup write), read, and restored */
        const actions = await t.windowActions();
        let kit = 'brand.set is not on the window transport';
        let onFraunces = null;
        if (actions.has('brand.set')) {
          const s = await t.settled();
          try {
            await t.invoke('brand.set', {
              path: '/fonts/display',
              value: 'fraunces',
              baseRevision: s.revision,
            });
            await t.settled();
            onFraunces = await t
              .pollUntil(
                () => featuresOf(head.selector),
                (x) => x === 'normal',
                8000,
              )
              .catch(() => featuresOf(head.selector));
            kit = `brand.set /fonts/display fraunces wrote; the heading computes "${onFraunces}"`;
            const s2 = await t.settled();
            await t
              .invoke('brand.set', { path: '/fonts/display', baseRevision: s2.revision })
              .catch(() => undefined);
            await t.settled();
          } catch (error) {
            kit = `brand.set /fonts/display fraunces refused: ${String(error).split('\n')[0].slice(0, 120)}`;
          }
        }
        return {
          ok:
            wrote === true &&
            onPlayfair === 'normal' &&
            back === true &&
            interElsewhere === 'normal' &&
            /cv11/.test(onInter ?? '') &&
            /ss01/.test(onInter ?? '') &&
            onFraunces === 'normal',
          observed: `before "${before}"; Playfair Display ${wrote === true ? 'written' : `refused: ${wrote}`}: "${onPlayfair}"; back to Inter ${back === true ? 'written' : `refused: ${back}`}: "${interElsewhere}" in ${theme}, "${onInter}" in general-translation; the kit: ${kit}${onPlayfair === 'normal' ? '' : ` (FEATURES.md 3.1 item 5, ${ROW})`}`,
        };
      } finally {
        await t.clickCard(F);
        await t.clearAll();
      }
    },
  );

  await t.step(
    'fonts.catalog.geist',
    'open the dropdown; read the Geist rows; pick Geist on the text box',
    'Geist under Sans serif and Geist Mono under Monospace; the box computes Geist and one Geist face loads',
    async () => {
      await t.clickCard(F);
      const f = await h.openDropdown();
      if (f.state !== 'live' || !f.open) return h.notLive(f);
      const rows = await dropdownRows();
      const geist = rows.find((r) => r.id === 'geist');
      const mono = rows.find((r) => r.id === 'geist-mono');
      if (!geist && !mono) {
        await t.press('Escape');
        await t.clearAll();
        return t.notBuilt(
          'toolbar.font.row.geist',
          ROW,
          `the dropdown lists ${rows.length} rows and no Geist (FEATURES.md 3.2)`,
        );
      }
      const watch = watchFaceFiles();
      const picked = await pickRow('geist');
      const stored = await t
        .pollUntil(h.storedFamily, (x) => x === 'geist', 8000)
        .catch(h.storedFamily);
      const drawn = await t
        .pollUntil(h.familyOfBox, (x) => /geist/i.test(x ?? ''), 8000)
        .catch(h.familyOfBox);
      const face = await faceLoad('Geist', picked ? lastPickAt : Date.now(), watch);
      await t.clearAll();
      const s = await t.settled();
      await t
        .invoke('block.set', {
          baseRevision: s.revision,
          slideId: F,
          blockId: BOX,
          path: '/typography/family',
        })
        .catch(() => undefined);
      await t.settled();
      return {
        ok:
          geist?.group === 'sans' &&
          mono?.group === 'mono' &&
          picked &&
          stored === 'geist' &&
          /geist/i.test(drawn ?? '') &&
          face.loaded,
        observed: `Geist in group ${geist?.group ?? 'absent'}, Geist Mono in group ${mono?.group ?? 'absent'}; picked ${picked}: family ${stored}, drawn ${drawn}, ${face.reading}; the PDF half is fonts.export.pdf-face's deck`,
      };
    },
  );

  await t.step(
    'fonts.catalog.six-families',
    'read the six rows and their groups; Fraunces on the title heading',
    "Instrument Sans, Manrope, Schibsted Grotesk and Bricolage Grotesque under Sans serif, Newsreader and Fraunces under Serif (Google's categories, the catalog's rule); the heading computes Fraunces and it loads",
    async () => {
      await t.clickCard(F);
      const f = await h.openDropdown();
      if (f.state !== 'live' || !f.open) return h.notLive(f);
      const rows = await dropdownRows();
      const want = {
        'instrument-sans': 'sans',
        manrope: 'sans',
        'schibsted-grotesk': 'sans',
        /* Google's METADATA.pb categories at the pinned commit, the catalog's rule since the product
           round (build/b2.md 1.6, R3): Bricolage Grotesque is sans and Fraunces serif, not the
           Display group docs/archive/rounds/FEATURES.md 3.2 wrote them under */
        'bricolage-grotesque': 'sans',
        fraunces: 'serif',
        newsreader: 'serif',
      };
      const found = Object.entries(want).map(([id, group]) => {
        const row = rows.find((r) => r.id === id);
        return { id, group: row?.group ?? null, ok: row?.group === group };
      });
      await t.press('Escape');
      await t.clearAll();
      if (found.every((x) => x.group === null))
        return t.notBuilt(
          'toolbar.font.row.fraunces',
          ROW,
          `none of the six families is a row of the dropdown (${rows.length} rows; FEATURES.md 3.2)`,
        );
      const head = await heading();
      let drawn = null;
      let face = { loaded: false, reading: 'a Fraunces face loaded false (no heading run)' };
      let picked = false;
      if (head.block) {
        const g = await openOn(head.block);
        const watch = watchFaceFiles();
        if (g.open) picked = await pickRow('fraunces');
        drawn = await t
          .pollUntil(
            () =>
              page.evaluate((sel) => {
                const el = document.querySelector(sel);
                return el ? getComputedStyle(el).fontFamily : null;
              }, head.selector),
            (x) => /fraunces/i.test(x ?? ''),
            8000,
          )
          .catch(() => null);
        face = await faceLoad('Fraunces', picked ? lastPickAt : Date.now(), watch);
        await t.clearAll();
        const s = await t.settled();
        await t
          .invoke('block.set', {
            baseRevision: s.revision,
            slideId: t.deck.titleSlide,
            blockId: head.block,
            path: '/typography/family',
          })
          .catch(() => undefined);
        await t.settled();
      }
      await t.clickCard(F);
      return {
        ok: found.every((x) => x.ok) && picked && /fraunces/i.test(drawn ?? '') && face.loaded,
        observed: `${found.map((x) => `${x.id} in ${x.group ?? 'no row'}`).join(', ')}; Fraunces on the heading: picked ${picked}, drawn ${drawn ?? 'unread'}, ${face.reading}`,
      };
    },
  );

  await t.step(
    'fonts.picker.search-category',
    'type mono in the search; then serif',
    'mono lists the monospace families; serif lists the serifs',
    async () => {
      await t.clickCard(F);
      const MONO = ['roboto-mono', 'jetbrains-mono', 'ibm-plex-mono', 'fira-code'];
      const SERIF = [
        'source-serif-4',
        'merriweather',
        'playfair-display',
        'lora',
        'pt-serif',
        'libre-baskerville',
        'eb-garamond',
      ];
      const search = async (query) => {
        const f = await h.openDropdown();
        if (f.state !== 'live' || !f.open) return null;
        await t.clickControl('toolbar.font.search');
        await t.typeHuman(query);
        await t.sleep(500);
        const rows = (await dropdownRows()).filter((r) => r.visible).map((r) => r.id);
        await t.press('Escape');
        await t.clearAll();
        return rows;
      };
      const mono = await search('mono');
      if (mono === null) return h.notLive(await h.openDropdown());
      const serif = await search('serif');
      const monoOk =
        MONO.every((id) => mono.includes(id)) && mono.every((id) => /mono|code/.test(id));
      const serifOk = SERIF.every((id) => (serif ?? []).includes(id));
      return {
        ok: monoOk && serifOk,
        observed: `"mono" lists ${mono.join(', ') || 'nothing'}; "serif" lists ${(serif ?? []).join(', ') || 'nothing'} (the seven serifs all listed ${serifOk})${serifOk ? '' : ' (FEATURES.md 3.5, B1, P1: the search over the category label)'}`,
      };
    },
  );

  await t.step(
    'fonts.table.takes-family',
    'a table placed through the window API; select it; pick Roboto; read the cells; the Editable text export',
    'typography.family is written on the table, every cell computes Roboto and the PowerPoint names it in the cells',
    async () => {
      await t.clickCard(F);
      await t.clearAll();
      const T = 'font-table';
      const placed = await t.placeBlock(F, {
        id: T,
        type: 'table',
        columns: [{}, {}],
        rows: [{ cells: ['North', 'South'], header: true }, { cells: ['12', '7'] }],
        pos: { x: 160, y: 460, w: 600, h: 160 },
      });
      if (!placed) return { ok: false, observed: 'the table could not be placed' };
      const f = await openOn(T);
      if (f.state !== 'live' || !f.open) {
        await t.clearAll();
        return f.state === 'disabled'
          ? t.notBuilt(
              'toolbar.font',
              'B1',
              `the Font control on a selected table is drawn disabled ("${f.text}"); takesFamily is P1 (FEATURES.md 3.5)`,
            )
          : h.notLive({ ...f, state: f.state });
      }
      const picked = await pickRow('roboto');
      const stored = await t
        .pollUntil(
          async () => (await t.blockOf(F, T))?.block?.typography?.family ?? null,
          (x) => x === 'roboto',
          8000,
        )
        .catch(async () => (await t.blockOf(F, T))?.block?.typography?.family ?? null);
      const cells = await page.evaluate(
        (id) =>
          [
            ...document.querySelectorAll(
              `.ts-stagewrap.ts-editor .pt-slide [data-block="${id}"] [data-run]`,
            ),
          ].map((el) => getComputedStyle(el).fontFamily),
        T,
      );
      const everyCell = cells.length > 0 && cells.every((c) => /roboto/i.test(c));
      await t.clearAll();
      const pptx = await t.exportPptx({ mode: 'native' });
      let named = null;
      if (pptx.bytes) {
        let entries = t.zipEntries(pptx.bytes);
        const inner =
          [...entries.keys()].find((n) => /\(light, editable\)\.pptx$/.test(n)) ??
          [...entries.keys()].find((n) => /\.pptx$/.test(n));
        if (inner !== undefined) entries = t.zipEntries(entries.get(inner)(true));
        named = [...entries.keys()]
          .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
          .some((n) => {
            const xml = entries.get(n)();
            const table = xml.indexOf('<a:tbl>');
            return table >= 0 && /typeface="Roboto"/.test(xml.slice(table));
          });
      }
      return {
        ok: picked && stored === 'roboto' && everyCell && named === true,
        observed: `picked ${picked}: typography.family ${stored ?? 'absent'}; cells ${cells.map((c) => c.split(',')[0]).join(' | ') || 'none'} (all Roboto ${everyCell}); the Editable text export ${pptx.noBearer ? 'not driven: no bearer for this origin' : `${pptx.status}, a table cell naming Roboto ${named}`}`,
      };
    },
  );
}

/**
 * The field fonts hotfix (docs/gslides-parity/features/build/field-fonts.md; the row
 * `fonts.field.own-face`): on a title slide the walk makes (`slide.new` with the Title layout,
 * a fixed kind whose heading and lead are fields and not blocks; the walk's own cover may be a
 * canvas) with a sentence typed into each field (an empty field exports no run, so the export
 * halves would name nothing), the title takes Fraunces from the Font dropdown, Cmd+Z takes the
 * kit's face back and Cmd+Shift+Z returns it, the subtitle takes Manrope from Format > Text >
 * Font, a statement slide's big line takes Geist from the dropdown, a reload and the show draw
 * the faces, and the PDF and the Editable text PowerPoint name the three, each read from the
 * export route in one request. The field's record lives on the slide
 * (`slide.typography.<field>.family`, read through slide.get), never on a block.
 */
async function fieldFace(t, h) {
  const { page, BASE } = t;
  const LANE = 'hotfix';
  /** Types a sentence into a field's run (a double click opens the session, Escape ends it). */
  const typeField = async (run, text) => {
    const on = await t.openRun(run).catch(() => false);
    if (!on) return false;
    await t.press('Meta+a');
    await t.typeHuman(text);
    await t.sleep(200);
    await t.press('Escape');
    await t.settled();
    return true;
  };
  /** The computed family of a field's element on the editor's stage. */
  const familyOfField = (id) =>
    page.evaluate((blockId) => {
      const el = document.querySelector(
        `.ts-stagewrap.ts-editor .pt-slide:not(.is-leaving) [data-block="${blockId}"]`,
      );
      return el ? getComputedStyle(el).fontFamily : null;
    }, id);
  /** The family a field carries on the slide record, or null. */
  const storedField = async (slideId, field) => {
    const got = await t.invoke('slide.get', { slideId }).catch(() => null);
    const slide = got?.slide ?? got;
    return slide?.typography?.[field]?.family ?? null;
  };
  /** Selects a field as an object: the walk's click on its box, then a plain click on the element when the handles did not come. */
  const selectField = async (id) => {
    await t.clearAll();
    const picked = await t.selectObject(id);
    if (picked) return true;
    const b = await t.boxOf(id);
    if (!b) return false;
    await t.clickAt(b.inner.x + Math.min(24, b.inner.w / 2), b.inner.y + b.inner.h / 2);
    await t.sleep(300);
    return (await t.visible('toolbar.font')) || (await t.visible('toolbar.more'));
  };
  /** The Font control's state with the field selected: absent, disabled or live (the control may sit in More). */
  const fontOnField = async () => {
    let control = 'toolbar.font';
    if (!(await t.visible(control))) {
      if (await t.visible('toolbar.more')) {
        await t.clickControl('toolbar.more');
        await t.sleep(300);
        control = 'toolbar.more.toolbar.font';
      }
    }
    if (!(await t.visible(control))) return { state: 'absent', control };
    const facts = await page.evaluate((c) => {
      const el = document.querySelector(`[data-control="${c}"]`);
      return {
        disabled:
          el?.getAttribute('aria-disabled') === 'true' || el?.hasAttribute('disabled') || false,
        text: el?.textContent?.trim() ?? '',
      };
    }, control);
    return { state: facts.disabled ? 'disabled' : 'live', control, ...facts };
  };
  /** Opens the dropdown on the selected field and picks a family; answers what stood in the way. */
  const pickOnField = async (id) => {
    const f = await fontOnField();
    if (f.state !== 'live')
      return { ok: false, why: `the Font control is ${f.state}${f.text ? ` ("${f.text}")` : ''}` };
    await t.clickControl(f.control);
    const open = await t
      .pollUntil(
        () => t.visible('toolbar.font.search'),
        (x) => x,
        6000,
      )
      .catch(() => false);
    if (!open) return { ok: false, why: 'the dropdown did not open' };
    await page
      .locator('[data-control="toolbar.font.list"][data-rows]')
      .first()
      .waitFor({ timeout: 10_000 })
      .catch(() => undefined);
    if (!(await t.visible(`toolbar.font.row.${id}`))) {
      await t.clickControl('toolbar.font.search').catch(() => undefined);
      await t.typeHuman(id.split('-')[0]);
      await t.sleep(400);
    }
    if (!(await t.visible(`toolbar.font.row.${id}`))) {
      await t.press('Escape');
      return { ok: false, why: `no toolbar.font.row.${id} in the open dropdown` };
    }
    await t.clickControl(`toolbar.font.row.${id}`);
    await t.settled();
    return { ok: true, label: f.text };
  };

  await t.step(
    'fonts.field.own-face',
    'select the cover title and pick Fraunces in the Font dropdown; Cmd+Z and Cmd+Shift+Z; the subtitle through Format > Text > Font, Manrope; a statement slide, its big line, Geist; a reload; the show; the PDF and the Editable text PowerPoint from the export route',
    'each field stores its family on the slide and draws in it, Cmd+Z takes the kit face back, the faces survive the reload and draw in the show, and both exports name the three',
    async () => {
      const parts = [];
      const fail = (why) => ({ ok: false, observed: [...parts, why].join('; ') });
      /* a title slide of the walk's own, its two fields written */
      const T = await t.setupSlide(t.deck.titleSlide, 'title').catch(() => null);
      if (!T) return fail('no title slide could be made (slide.new with the Title layout)');
      await t.clickCard(T);
      const typedHeading = await typeField('heading/text', 'Renewal terms');
      const typedLead = await typeField('lead/text', 'For the quarter ahead');
      parts.push(`title slide ${T}: heading typed ${typedHeading}, lead typed ${typedLead}`);
      /* the title: the dropdown */
      if (!(await selectField('heading'))) return fail('the cover title could not be selected');
      const before = await fontOnField();
      if (before.state === 'disabled')
        return t.notBuilt(
          'toolbar.font',
          LANE,
          `the Font control on the cover's title is drawn disabled ("${before.text}"); the field fonts hotfix is not on this build`,
        );
      const revBefore = (await t.state()).revision;
      const title = await pickOnField('fraunces');
      if (!title.ok) return fail(`title: ${title.why}`);
      const titleStored = await t
        .pollUntil(
          () => storedField(T, 'heading'),
          (x) => x === 'fraunces',
          8000,
        )
        .catch(() => storedField(T, 'heading'));
      const titleDrawn = await t
        .pollUntil(
          () => familyOfField('heading'),
          (x) => /fraunces/i.test(x ?? ''),
          8000,
        )
        .catch(() => familyOfField('heading'));
      const revAfter = await t
        .pollUntil(
          async () => (await t.state()).revision,
          (r) => r !== revBefore,
          8000,
        )
        .catch(async () => (await t.state()).revision);
      parts.push(
        `title: label "${title.label}" -> stored ${titleStored ?? 'none'}, drawn ${titleDrawn}, revision ${revBefore} -> ${revAfter}`,
      );
      /* Cmd+Z takes the kit's face back, Cmd+Shift+Z returns it */
      await t.clearAll();
      await t.press('Meta+z');
      const undone = await t
        .pollUntil(
          () => storedField(T, 'heading'),
          (x) => x === null,
          8000,
        )
        .catch(() => storedField(T, 'heading'));
      const undoneDrawn = await familyOfField('heading');
      await t.press('Meta+Shift+z');
      const redone = await t
        .pollUntil(
          () => storedField(T, 'heading'),
          (x) => x === 'fraunces',
          8000,
        )
        .catch(() => storedField(T, 'heading'));
      await t.settled();
      parts.push(
        `Cmd+Z stored ${undone ?? 'none'} drawn ${undoneDrawn}; Cmd+Shift+Z stored ${redone ?? 'none'}`,
      );
      /* the subtitle: Format > Text > Font */
      if (!(await selectField('lead'))) return fail('the subtitle could not be selected');
      const r = await t.reachRow('format', 'format.text', 'format.text.font');
      if (!r.present) {
        await t.advancedBack('Format > Text > Font');
        return fail('no Font row under Format > Text');
      }
      await t.menuPath('format', 'format.text', 'format.text.font');
      const open = await t
        .pollUntil(
          () => t.visible('toolbar.font.search'),
          (x) => x,
          6000,
        )
        .catch(() => false);
      let leadStored = null;
      let leadDrawn = null;
      if (open) {
        await page
          .locator('[data-control="toolbar.font.list"][data-rows]')
          .first()
          .waitFor({ timeout: 10_000 })
          .catch(() => undefined);
        if (!(await t.visible('toolbar.font.row.manrope'))) {
          await t.clickControl('toolbar.font.search').catch(() => undefined);
          await t.typeHuman('manrope');
          await t.sleep(400);
        }
        if (await t.visible('toolbar.font.row.manrope')) {
          await t.clickControl('toolbar.font.row.manrope');
          await t.settled();
          leadStored = await t
            .pollUntil(
              () => storedField(T, 'lead'),
              (x) => x === 'manrope',
              8000,
            )
            .catch(() => storedField(T, 'lead'));
          leadDrawn = await t
            .pollUntil(
              () => familyOfField('lead'),
              (x) => /manrope/i.test(x ?? ''),
              8000,
            )
            .catch(() => familyOfField('lead'));
        } else await t.press('Escape');
      }
      await t.advancedBack('Format > Text > Font');
      parts.push(
        `subtitle: Format > Text > Font opened ${open}${r.switched ? ' (with the switch on)' : ''} -> stored ${leadStored ?? 'none'}, drawn ${leadDrawn}`,
      );
      /* a statement slide's big line: the dropdown */
      const S = await t.setupSlide(T, 'statement').catch(() => null);
      let bigStored = null;
      let bigDrawn = null;
      if (S) {
        await t.clickCard(S);
        const typedBig = await typeField('big/text', 'Every product in every language');
        parts.push(`statement ${S}: big line typed ${typedBig}`);
        if (await selectField('big')) {
          const big = await pickOnField('geist');
          if (big.ok) {
            bigStored = await t
              .pollUntil(
                () => storedField(S, 'big'),
                (x) => x === 'geist',
                8000,
              )
              .catch(() => storedField(S, 'big'));
            bigDrawn = await t
              .pollUntil(
                () => familyOfField('big'),
                (x) => /geist/i.test(x ?? ''),
                8000,
              )
              .catch(() => familyOfField('big'));
          } else parts.push(`statement: ${big.why}`);
        } else parts.push('statement: the big line could not be selected');
      }
      parts.push(`statement ${S ?? 'not made'}: stored ${bigStored ?? 'none'}, drawn ${bigDrawn}`);
      /* the reload and the show, read on the cover */
      await t.reloadTo(`${BASE}/edit/${t.deck.id}#${T}`);
      await t.settled();
      await t.clickCard(T);
      const afterReload = await t
        .pollUntil(
          () => familyOfField('heading'),
          (x) => /fraunces/i.test(x ?? ''),
          8000,
        )
        .catch(() => familyOfField('heading'));
      const leadAfterReload = await familyOfField('lead');
      await t.clickControl('present.open');
      const inShow = await t
        .pollUntil(
          () => t.has('[data-control="present.show"]'),
          (x) => x,
          10_000,
        )
        .catch(() => false);
      await t.sleep(500);
      const showFamilies = await page.evaluate(() => {
        const read = (id) => {
          const el = document.querySelector(
            `.ts-stagewrap.is-present .pt-slide:not(.is-leaving) [data-block="${id}"]`,
          );
          return el ? getComputedStyle(el).fontFamily : null;
        };
        return { heading: read('heading'), lead: read('lead') };
      });
      await t.press('Escape');
      await t.waitGone('[data-control="present.show"]', 8000);
      parts.push(
        `reload: title ${afterReload}, subtitle ${leadAfterReload}; show entered ${inShow}: title ${showFamilies.heading}, subtitle ${showFamilies.lead}`,
      );
      /* the exports, one request each */
      await t.clearAll();
      const pptx = await t.exportPptx({ mode: 'native' });
      let named = null;
      if (pptx.bytes) {
        let entries = t.zipEntries(pptx.bytes);
        const inner =
          [...entries.keys()].find((n) => /\(light, editable\)\.pptx$/.test(n)) ??
          [...entries.keys()].find((n) => /\.pptx$/.test(n));
        if (inner !== undefined) entries = t.zipEntries(entries.get(inner)(true));
        const xml = [...entries.keys()]
          .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
          .map((n) => entries.get(n)())
          .join('\n');
        named = ['Fraunces', 'Manrope', 'Geist'].filter((face) =>
          new RegExp(`<a:latin typeface="${face}"`).test(xml),
        );
      }
      const pdf = await t.exportPptx({ format: 'pdf', mode: undefined });
      let embedded = null;
      if (pdf.bytes) {
        const names = [
          ...pdf.bytes
            .toString('latin1')
            .matchAll(/\/(?:BaseFont|FontName)\s*\/([A-Za-z0-9+_-]+)/g),
        ].map((m) => m[1]);
        embedded = ['Fraunces', 'Manrope', 'Geist'].filter((face) =>
          names.some((n) => n.includes(face)),
        );
      }
      parts.push(
        `Editable text PowerPoint ${pptx.noBearer ? 'not driven: no bearer for this origin' : `${pptx.status}, typefaces named ${named?.join(', ') || 'none'}`}; PDF ${pdf.noBearer ? 'not driven: no bearer' : `${pdf.status}, faces embedded ${embedded?.join(', ') || 'none'}`}`,
      );
      const exportsOk =
        pptx.noBearer || pdf.noBearer ? null : named?.length === 3 && embedded?.length === 3;
      const drivenOk =
        titleStored === 'fraunces' &&
        /fraunces/i.test(titleDrawn ?? '') &&
        revAfter === revBefore + 1 &&
        undone === null &&
        !/fraunces/i.test(undoneDrawn ?? '') &&
        redone === 'fraunces' &&
        leadStored === 'manrope' &&
        /manrope/i.test(leadDrawn ?? '') &&
        bigStored === 'geist' &&
        /geist/i.test(bigDrawn ?? '') &&
        /fraunces/i.test(afterReload ?? '') &&
        /manrope/i.test(leadAfterReload ?? '') &&
        inShow &&
        /fraunces/i.test(showFamilies.heading ?? '') &&
        /manrope/i.test(showFamilies.lead ?? '');
      /* the two export halves read the export route with the bearer, which a preview has none
         of (the bearer lives on production alone): with every driven half right the row is not
         driven there, with the reason, and a driven half wrong fails it. The ship's run of record
         read the driven halves right and the exports "no bearer" twice and called the row failed
         (the polish fix round 3, B6) */
      if (exportsOk === null && drivenOk)
        return {
          ok: null,
          observed: `the PDF and Editable text PowerPoint halves need the bearer (no bearer for this origin); the driven halves read right: ${parts.join('; ')}`,
        };
      return { ok: drivenOk && exportsOk === true, observed: parts.join('; ') };
    },
  );
}
