/**
 * The style elements of a page that Next keeps mounted after a client navigation
 * (docs/rebuild/lane-1.md "Step 32"). With `cacheComponents` the App Router keeps the last three
 * routes of each level of the tree inside a hidden React `<Activity>`
 * (next/dist/client/components/bfcache-state-manager.js `MAX_BF_CACHE_ENTRIES`), and the
 * `<style>` elements of a hidden subtree still apply to the whole document. A slide's theme and
 * kit stylesheet is scoped to its theme and not to its deck (packages/render/src/theme-css.ts
 * `THEME_CSS_SCOPE`), so a deck left in that cache drew its kit's colours on the next deck of the
 * same theme, or its theme's base values over the next deck's kit. Main's router unmounted the
 * page it left. A page turns its styles off while it is hidden and on again when it is shown
 * (components/RouteStyleScope.tsx).
 */

/** The members of a DOM element the walk uses, so a test can pass plain objects. */
export type StyleNode = {
  readonly tagName: string;
  readonly nextElementSibling: StyleNode | null;
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
  querySelectorAll: (selectors: 'style') => Iterable<StyleNode>;
};

/** A media query no device matches: the sheet stays parsed and applies to nothing. */
const OFF = 'not all';
/** The media a style element carried before its page hid it, empty when it carried none. */
const HELD = 'data-ts-held-media';

/** The style elements of the sibling nodes between two markers, and inside them. */
export function stylesBetween(start: StyleNode, end: StyleNode): StyleNode[] {
  const out: StyleNode[] = [];
  for (
    let node = start.nextElementSibling;
    node !== null && node !== end;
    node = node.nextElementSibling
  ) {
    if (node.tagName === 'STYLE') out.push(node);
    for (const style of node.querySelectorAll('style')) out.push(style);
  }
  return out;
}

/** Turns the styles off, keeping each one's own media; a style already held stays as it is. */
export function holdStyles(styles: Iterable<StyleNode>): void {
  for (const style of styles) {
    if (style.getAttribute(HELD) !== null) continue;
    style.setAttribute(HELD, style.getAttribute('media') ?? '');
    style.setAttribute('media', OFF);
  }
}

/** Gives each held style its own media back; a style that was never held is left alone. */
export function releaseStyles(styles: Iterable<StyleNode>): void {
  for (const style of styles) {
    const held = style.getAttribute(HELD);
    if (held === null) continue;
    if (held === '') style.removeAttribute('media');
    else style.setAttribute('media', held);
    style.removeAttribute(HELD);
  }
}
