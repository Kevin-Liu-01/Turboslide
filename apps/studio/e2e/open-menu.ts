import type { Page } from '@playwright/test';

/** Whether the menus' names are on screen: the panel is open, or Customize keeps them in a row. */
const standing = (page: Page) =>
  page.locator('[data-control^="menubar."]:visible').first().isVisible();

/** Opens the panel that holds every menu, unless the names are already there. */
export async function openMenus(page: Page, timeout = 15_000): Promise<void> {
  if (await standing(page)) return;
  await page.locator('[data-control="toolbar.menus"]').first().click({ timeout });
  await page.locator('[data-control^="menubar."]:visible').first().waitFor({ timeout });
}

/**
 * Opens one of the editor's menus the way a person does (docs/redesign/WASH.md 6): the Menus key
 * opens the panel that holds them all, then the menu's name. With Customize > Menus on a row the
 * names stand in the band and the key is gone, so the name is pressed alone.
 */
export async function openMenu(page: Page, menuId: string, timeout = 15_000): Promise<void> {
  await openMenus(page, timeout);
  const name = page.locator(`[data-control="menubar.${menuId}"]`).first();
  await name.waitFor({ timeout });
  if ((await name.getAttribute('aria-expanded')) !== 'true') await name.click({ timeout });
}

/** The ids of the menus a person can open here, in order; the panel is closed again after. */
export async function menuIds(page: Page): Promise<string[]> {
  const row = await standing(page);
  await openMenus(page);
  const ids = await page.evaluate(() =>
    [...document.querySelectorAll('[data-control^="menubar."]')]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => (el.getAttribute('data-control') ?? '').replace('menubar.', '')),
  );
  if (!row) await page.keyboard.press('Escape');
  return ids;
}
