'use client';

import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { holdStyles, releaseStyles, stylesBetween } from './route-styles';

/**
 * A page of the slides group between two inert markers. While Next keeps the page mounted and
 * hidden after a client navigation, its `<style>` elements are off, so a deck's theme and kit
 * stylesheet never reaches the deck shown after it (components/route-styles.ts). React runs a
 * layout effect's cleanup when an `<Activity>` hides its subtree and the effect again when it
 * shows it, both inside the commit, so the change lands before the next frame is painted. A
 * boundary's streamed content takes its fallback's place between the markers. A portal's styles
 * (an open dialog's layout tiles) live outside them and close with the dialog.
 */
export function RouteStyleScope({ children }: { children: ReactNode }) {
  const start = useRef<HTMLTemplateElement>(null);
  const end = useRef<HTMLTemplateElement>(null);
  useLayoutEffect(() => {
    const first = start.current;
    const last = end.current;
    if (first === null || last === null) return;
    releaseStyles(stylesBetween(first, last));
    return () => holdStyles(stylesBetween(first, last));
  }, []);
  return (
    <>
      <template ref={start} />
      {children}
      <template ref={end} />
    </>
  );
}
