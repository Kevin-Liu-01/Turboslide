import Link from 'next/link';
import type { AnchorHTMLAttributes, ReactNode } from 'react';

import { IntentLink } from './IntentLink';

/**
 * The links of the site pages and /docs (docs/SITE.md A.1). An address the App Router draws
 * (/decks, /docs and its pages, a published /deck) is Next's `Link`, so from /docs the move is a
 * same document transition with the destination's shell prefetched; the site pages (/home,
 * /features, /faq, /about) are static Pages Router documents that ship no script
 * (page-parts/static-pages.ts), so a link to one is an anchor, as is `/new`, a document
 * navigation on purpose (an editor route whose graph these pages must not carry, and the
 * Speculation Rules candidate of /home). A docs page prefetches when it is seen; /decks and a
 * published deck prefetch on intent (IntentLink.tsx), since their prefetch fetches the product's
 * scripts. An in page anchor is an anchor; an external address
 * opens in a new tab with `rel="noopener"`. A text link's words are its name, so it carries no
 * tooltip.
 */
export type SiteLinkProps = {
  href: string;
  external?: boolean;
  children: ReactNode;
  className?: string;
  /** the `data-control` id, for the audits and the specs */
  control: string;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'children'>;

const DOCS_PAGE = /^\/docs(?:\/[\w/-]+)?(?:#[\w-]+)?$/;
const PUBLISHED_DECK = /^\/deck\/[^/?#]+$/;

/** Whether the App Router draws an address, so the link may move within the document. */
function appRouted(href: string): boolean {
  return href === '/decks' || DOCS_PAGE.test(href) || PUBLISHED_DECK.test(href);
}

export function SiteLink({
  href,
  external = false,
  children,
  className,
  control,
  ...rest
}: SiteLinkProps) {
  const common = { className, 'data-control': control, ...rest };
  if (external)
    return (
      <a href={href} target="_blank" rel="noopener" {...common}>
        {children}
      </a>
    );
  if (!appRouted(href))
    return (
      <a href={href} {...common}>
        {children}
      </a>
    );
  if (!DOCS_PAGE.test(href))
    return (
      <IntentLink href={href} {...common}>
        {children}
      </IntentLink>
    );
  return (
    <Link href={href} {...common}>
      {children}
    </Link>
  );
}
