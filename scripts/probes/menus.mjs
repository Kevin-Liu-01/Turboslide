/**
 * Opening the editor's menus from a probe (docs/redesign/WASH.md 6). The menus are one panel
 * behind the band's Menus key, so a `menubar.<id>` name is on the page only while that panel is
 * open, or while Customize > Menus keeps the names in a row. Every probe opens menus through here;
 * apps/studio/e2e/open-menu.ts is the same rule for the Playwright specs.
 */

const NAMES = '[data-control^="menubar."]:visible';

/** The default press: the control's own click. A walk passes its pointer's press instead. */
const press = (page, control, timeout) =>
  page.locator(`[data-control="${control}"]`).first().click({ timeout });

const standing = (page) =>
  page
    .locator(NAMES)
    .first()
    .isVisible()
    .catch(() => false);

/** Whether this page has menus at all: the names, or the key that opens them. */
export async function hasMenus(page) {
  return (
    (await standing(page)) ||
    (await page
      .locator('[data-control="toolbar.menus"]:visible')
      .first()
      .isVisible()
      .catch(() => false))
  );
}

/** Puts the menus' names on screen. */
export async function openMenus(page, { click = press, timeout = 15_000 } = {}) {
  if (await standing(page)) return;
  await click(page, 'toolbar.menus', timeout);
  await page.locator(NAMES).first().waitFor({ timeout });
}

/** Opens one menu, by its id. */
export async function openMenu(page, id, { click = press, timeout = 15_000 } = {}) {
  await openMenus(page, { click, timeout });
  const name = page.locator(`[data-control="menubar.${id}"]`).first();
  await name.waitFor({ timeout });
  if ((await name.getAttribute('aria-expanded')) !== 'true')
    await click(page, `menubar.${id}`, timeout);
}

/** The ids of the menus a person can open here, in order; an opened panel is closed after. */
export async function menuIds(page) {
  if (!(await hasMenus(page))) return [];
  const row = await standing(page);
  await openMenus(page);
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('[data-control^="menubar."]')]
      .filter((el) => el.tagName === 'BUTTON' && el.getClientRects().length > 0)
      .map((el) => el.getAttribute('data-control').slice('menubar.'.length)),
  );
  if (!row) await page.keyboard.press('Escape');
  return ids;
}
