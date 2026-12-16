'use client';

import Link from 'next/link';
import type { ComponentProps } from 'react';

import type { LinkComponent, LinkSlotProps } from '@turboslide/chrome/editor-shell';

import { isStaticPagePath } from '../page-parts/static-pages';

type ProductLinkProps = Omit<ComponentProps<typeof Link>, 'href' | 'prefetch'> & { href: string };

/**
 * The product's link (docs/REBUILD.md section 6, lane 3; section 8 "prefetch"). The default
 * `prefetch` fetches the destination's App Shell once when a link to it enters the viewport
 * (Partial Prefetching), and Next moves a hovered link to the front of its prefetch queue, which
 * is what every product route's shell needs to draw on the click. The four static pages under
 * `pages/` (static-pages.ts) are plain anchors: the App Router does not serve them, and a document
 * load is what those pages want.
 *
 * There is no `kind: 'navigation'` prefetch on hover, which REBUILD section 6 names: no page here
 * defers content with `navigation()` or `prefetch()` from `next/cache`, so that stage holds
 * nothing past the shell, and one still in flight at the click held the navigation (lane 5's D3:
 * 170 ms at 1440 against 145 ms with the shell alone; docs/rebuild/lane-3.md).
 */
export function ProductLink({ href, replace, scroll, onNavigate, ...props }: ProductLinkProps) {
  if (isStaticPagePath(href)) return <a href={href} {...props} />;
  return <Link href={href} replace={replace} scroll={scroll} onNavigate={onNavigate} {...props} />;
}

/**
 * The router's link as the chrome's `linkComponent` slot (gslides-parity SPEC-4 0.16, 1.10;
 * packages/chrome/src/editor-shell.ts LinkSlotProps): the title row's mark (TitleRow.tsx
 * TitleHomeLink) and the app bar lockup (AppBarBrand.tsx) render this instead of a plain anchor,
 * so a click is a same document transition and the chrome stays router free. The slot's `to` is
 * the `href`; its `preload: 'intent'` is Next's hover priority, so it is dropped. The slot passes
 * the anchor attributes through (`data-control`, the `aria-label`, the Tooltip primitive's
 * handlers).
 */
export const RouterLinkSlot: LinkComponent = function RouterLinkSlot({
  to,
  preload: _preload,
  ...props
}: LinkSlotProps) {
  return <ProductLink href={to} {...props} />;
};
