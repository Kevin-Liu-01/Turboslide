'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps, FocusEvent, PointerEvent } from 'react';

import type { LinkComponent, LinkSlotProps } from '@turboslide/chrome/editor-shell';

import { isStaticPagePath } from '../page-parts/static-pages';

/** How long one intent prefetch of an address counts as fresh (Next's dynamic stale time). */
const INTENT_FRESH_MS = 30_000;
const intentAt = new Map<string, number>();

/** True once per address per `INTENT_FRESH_MS`, so a pointer moving over a row asks once. */
function claimIntent(href: string, now: number): boolean {
  const last = intentAt.get(href);
  if (last !== undefined && now - last < INTENT_FRESH_MS) return false;
  intentAt.set(href, now);
  return true;
}

type ProductLinkProps = Omit<ComponentProps<typeof Link>, 'href' | 'prefetch'> & { href: string };

/**
 * The product's link (docs/REBUILD.md section 6, lane 3; section 8 "prefetch"). The default
 * `prefetch` fetches the destination's App Shell when the link enters the viewport (Partial
 * Prefetching), which is what every product route's shell needs to draw on the click. Hover with
 * a mouse, keyboard focus and the pointer going down add `router.prefetch(href, { kind:
 * 'navigation' })`, the per-link stage with the content below `navigation()`; that one is a
 * server render per user and link, so it never runs on viewport entry (REBUILD section 8).
 */
export function ProductLink({
  href,
  onPointerEnter,
  onPointerDown,
  onFocus,
  ...props
}: ProductLinkProps) {
  const router = useRouter();
  const intent = () => {
    if (claimIntent(href, performance.now())) router.prefetch(href, { kind: 'navigation' });
  };
  return (
    <Link
      href={href}
      {...props}
      onPointerEnter={(event: PointerEvent<HTMLAnchorElement>) => {
        if (event.pointerType === 'mouse') intent();
        onPointerEnter?.(event);
      }}
      onPointerDown={(event: PointerEvent<HTMLAnchorElement>) => {
        intent();
        onPointerDown?.(event);
      }}
      onFocus={(event: FocusEvent<HTMLAnchorElement>) => {
        intent();
        onFocus?.(event);
      }}
    />
  );
}

/**
 * The router's link as the chrome's `linkComponent` slot (gslides-parity SPEC-4 0.16, 1.10;
 * packages/chrome/src/editor-shell.ts LinkSlotProps): the title row's mark (TitleRow.tsx
 * TitleHomeLink) and the app bar lockup (AppBarBrand.tsx) render this instead of a plain anchor,
 * so a click is a same document transition and the chrome stays router free. The slot's `to` is
 * the `href`; its `preload: 'intent'` is what `ProductLink` does on hover, so it is dropped. The
 * four static pages under `pages/` (static-pages.ts) are plain anchors: the App Router does not
 * serve them, and a document load is what those pages want. The slot passes the anchor
 * attributes through (`data-control`, the `aria-label`, the Tooltip primitive's handlers).
 */
export const RouterLinkSlot: LinkComponent = function RouterLinkSlot({
  to,
  preload: _preload,
  ...props
}: LinkSlotProps) {
  return isStaticPagePath(to) ? <a href={to} {...props} /> : <ProductLink href={to} {...props} />;
};
