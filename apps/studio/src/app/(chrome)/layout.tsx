import '../../styles.css';

import type { ReactNode } from 'react';

// The routes that draw no slide (hardening HR-PC#7, PERF-16): the docs, the sign in and device
// pages and the sign in gallery. They load neither the theme's sheet nor the renderer's block CSS
// and skip Inter's preload: their chrome draws Katagami, and a picture of a slide they set in Inter
// loads its face through the unicode-range when it draws. The product site's four pages are the
// Pages Router's (src/pages/).

// a default export: the App Router requires one for a layout (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function ChromeLayout({ children }: { children: ReactNode }) {
  return children;
}
