'use client';

import type { ReactNode } from 'react';

import { onBodyClick, onBodyKeyDown, watchTables } from './static-body';

/** The body's tables watched while the body is in the page (the page remounts per address). */
const watchBody = (node: HTMLDivElement | null): (() => void) | undefined =>
  node === null ? undefined : watchTables(node);

/**
 * The article's body element (hardening HR-PC#5, PERF-11): the page's server components draw the
 * body inside it (mdx.tsx), and this element runs its controls from two handlers, Copy and the
 * tabs (static-body.ts), and makes a table that scrolls a region Tab reaches (`watchTables`).
 */
export function DocsBody({ children }: { children: ReactNode }) {
  return (
    <div
      className="ts-docs-body-text"
      ref={watchBody}
      onClick={(event) => onBodyClick(event.nativeEvent)}
      onKeyDown={(event) => onBodyKeyDown(event.nativeEvent)}
    >
      {children}
    </div>
  );
}
