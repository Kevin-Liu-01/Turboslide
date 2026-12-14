'use client';

import Link from 'next/link';

import type { LinkComponent, LinkSlotProps } from '@turboslide/chrome/editor-shell';

import { isStaticPagePath } from '../page-parts/static-pages';

/**
 * The router's `Link` as the chrome's `linkComponent` slot (gslides-parity SPEC-4 0.16, 1.10;
 * packages/chrome/src/editor-shell.ts LinkSlotProps): the title row's mark (TitleRow.tsx
 * TitleHomeLink) and the app bar lockup (AppBarBrand.tsx) render this instead of a plain anchor,
 * so a click is a same document transition, the chrome stays router free, and the `edit->decks`
 * transition of SPEC-4 4.2 stops being a document load. The slot's `to` is the `href`; its
 * `preload: 'intent'` is Next's default for a link in the viewport, so it is dropped. The four
 * static pages under `pages/` (static-pages.ts) are plain anchors: the App Router does not serve
 * them, and a document load is what those pages want. The slot passes the anchor attributes through (`data-control`, the
 * `aria-label`, the Tooltip primitive's handlers), as the seam says.
 */
export const RouterLinkSlot: LinkComponent = function RouterLinkSlot({
  to,
  preload: _preload,
  ...props
}: LinkSlotProps) {
  return isStaticPagePath(to) ? <a href={to} {...props} /> : <Link href={to} {...props} />;
};
