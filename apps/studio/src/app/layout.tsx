import '@turboslide/fonts/inter.css';
import '../components/site/fonts/katagami.css';
import '@turboslide/chrome/tokens.css';
/* the identity tokens after the chrome tokens they read (SPEC-4 0.8) */
import '@turboslide/chrome/brand.css';
/* the chrome's named view transitions, held still (docs/REBUILD.md 2.4 G4) */
import '../view-transitions.css';

import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { SITE } from '@turboslide/theme/brand/site';

import katagamiTextWoff2 from '../components/site/fonts/katagami-text-core.woff2';
import { JsonLd } from '../components/site/JsonLd';
import { siteData } from '../components/site/structured-data';
import {
  APPEARANCE_BOOT_SCRIPT,
  REVEAL_BOOT_SCRIPT,
  SHELL_BOOT_SCRIPT,
  THEME_COLOR_BOOT_SCRIPT,
  ZOD_JITLESS_BOOT_SCRIPT,
} from '../page-parts/boot-scripts';
import { ANALYTICS_BOOT_SCRIPT } from '../page-parts/analytics';
import { preloadFont } from '../page-parts/font-preload';
import {
  GOOGLE_SITE_VERIFICATION,
  SITE_OPEN_GRAPH,
  SITE_TWITTER,
} from '../page-parts/site-metadata';
import { RootEffects } from '../page-parts/root-effects';

// The document shell (SPEC 3.4): the theme boot script runs in the head before first paint
// (gt-theme then gt-deck-theme; since the product round a first visit with neither key follows
// the operating system's prefers-color-scheme, docs/archive/rounds/PRODUCT.md 3.1.1, and the
// stored choice wins afterwards); the chrome tokens (--pt-), the identity tokens (--ts-,
// gslides-parity SPEC-4 0.8) and the interface face (Katagami) load once for every route. The
// sheet theme (.ts-sheet), the stage rules and the renderer's block CSS load in the `(slides)`
// group's layout, for the routes that draw a slide (HR-PC#7, PERF-16); the `(chrome)` group's
// routes draw none. The head carries the icon set, the manifest and the site card of SPEC-4 1.6
// (research-4 report 02 section 4.1) from packages/theme/brand/site.ts.

export const metadata: Metadata = {
  title: 'Turboslide',
  description: SITE.description,
  applicationName: SITE.name,
  appleWebApp: { title: SITE.name },
  verification: { google: GOOGLE_SITE_VERIFICATION },
  openGraph: SITE_OPEN_GRAPH,
  twitter: SITE_TWITTER,
  /* the icon set of SPEC-4 0.13 (R02 4.1): the ICO first with its sizes, the SVG tile second, the
     touch icon and the manifest; every one a static file the CDN answers */
  icons: {
    icon: [
      { url: SITE.icons.favicon, sizes: '32x32' },
      { url: SITE.icons.svg, type: 'image/svg+xml' },
    ],
    apple: SITE.icons.touch,
  },
  manifest: SITE.icons.manifest,
};

/** One inline script of the head, admitted by its hash (page-parts/boot-scripts.ts). */
function BootScript({ text }: { text: string }) {
  return <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: text }} />;
}

// a default export: the App Router requires one for a layout (AGENTS.md, framework exception)
export default function RootLayout({ children }: { children: ReactNode }) {
  /* every route draws its chrome in Katagami Text (Kevin, 2026-11-01: "make the whole turboslide
     in katagami text") and preloads its core file; the slide routes add Inter's Latin subset in
     their group's layout, and the routes whose first screen sets Katagami Mono or Round add those */
  preloadFont(katagamiTextWoff2);
  return (
    // the boot script stamps data-theme before hydration, so the attribute is expected to differ
    // from the server's markup
    <html lang="en" suppressHydrationWarning>
      <head>
        <BootScript text={ZOD_JITLESS_BOOT_SCRIPT} />
        {/* before React's runtime: a streamed part is revealed on the next frame (boot-scripts.ts) */}
        <BootScript text={REVEAL_BOOT_SCRIPT} />
        <BootScript text={APPEARANCE_BOOT_SCRIPT} />
        {/* the saved shell geometry stamped before first paint (SPEC-3 9.2 D1, D4), beside the theme */}
        <BootScript text={SHELL_BOOT_SCRIPT} />
        {/* one value, kept equal to --pt-paper by the next script and the toggle (SPEC-4 1.6) */}
        <meta name="theme-color" content={SITE.themeColor.dark} />
        <BootScript text={THEME_COLOR_BOOT_SCRIPT} />
        {/* Google Analytics on the measured pages of production alone (page-parts/analytics.ts) */}
        <BootScript text={ANALYTICS_BOOT_SCRIPT} />
        <JsonLd data={siteData(SITE.origin())} />
      </head>
      <body>
        {children}
        {/* the effects read the address, which a dynamic route's shell does not know; they draw
            nothing, so the boundary's fallback is the same empty markup */}
        <Suspense fallback={null}>
          <RootEffects />
        </Suspense>
      </body>
    </html>
  );
}
