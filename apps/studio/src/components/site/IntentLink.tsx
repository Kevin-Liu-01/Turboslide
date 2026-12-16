'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';

/**
 * Next's `Link` that prefetches on intent, not on sight (Next's prefetching.md, "Hover-triggered
 * prefetch"): no prefetch until the pointer enters, a touch lands or the keyboard focuses it, then
 * Next's default. A link out of /docs into the product (/decks, a published /deck) uses it, because
 * a prefetch of one of those routes names their client modules and the browser then fetches about
 * 2 MB of the deck list's and the viewer's scripts for a footer link scrolled past
 * (help.docs.nav-client measured 28 scripts on one docs page move).
 */
export function IntentLink({
  href,
  children,
  onMouseEnter,
  onFocus,
  onTouchStart,
  ...rest
}: {
  href: string;
  children: ReactNode;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'children'>) {
  const [intent, setIntent] = useState(false);
  return (
    <Link
      href={href}
      prefetch={intent ? null : false}
      onMouseEnter={(event) => {
        setIntent(true);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        setIntent(true);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        setIntent(true);
        onTouchStart?.(event);
      }}
      {...rest}
    >
      {children}
    </Link>
  );
}
