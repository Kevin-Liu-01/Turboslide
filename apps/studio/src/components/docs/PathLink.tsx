import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * A link to a page the App Router draws, through Next's `Link`, so a move between docs pages
 * keeps the docs layout mounted and swaps the page alone (docs/REBUILD.md 4.3 item 12). A plain
 * module, no `'use client'`: the server's article and the browser's navigation both draw it, and
 * `Link` is the client component. `aria-current` is the caller's to set (the navigation marks its
 * current page), so a docs page never marks its parents.
 */
export function PathLink({
  to,
  className,
  children,
  onClick,
  'aria-current': current,
  'data-control': control,
}: {
  /** the address, with its anchor where it names one */
  to: string;
  className?: string;
  children?: ReactNode;
  onClick?: () => void;
  'aria-current'?: 'page';
  'data-control'?: string;
}) {
  return (
    <Link
      href={to}
      {...(className === undefined ? {} : { className })}
      {...(onClick === undefined ? {} : { onClick })}
      {...(current === undefined ? {} : { 'aria-current': current })}
      {...(control === undefined ? {} : { 'data-control': control })}
    >
      {children}
    </Link>
  );
}
