/**
 * The pages the Pages Router serves with no framework script (docs/REBUILD.md 4.3 item 18;
 * `src/pages/`): the product site. A link to one from an App Router page is a plain anchor, a
 * document load, because the App Router has no route for it to navigate to.
 */
export const STATIC_PAGE_PATHS: readonly string[] = ['/home', '/about', '/features', '/faq'];

/** Whether an address (a path, with or without a query or a hash) is one of the static pages. */
export function isStaticPagePath(href: string): boolean {
  const path = /^[^?#]*/.exec(href)?.[0] ?? href;
  return STATIC_PAGE_PATHS.includes(path);
}
