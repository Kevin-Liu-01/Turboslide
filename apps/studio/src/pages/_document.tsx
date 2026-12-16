import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Head, Html, Main, NextScript } from 'next/document';

import { SITE } from '@turboslide/theme/brand/site';

import katagamiTextWoff2 from '../components/site/fonts/katagami-text-core.woff2';
import { SITE_SCRIPT_LOADER } from '../components/site/first-paint';
import { JsonLd } from '../components/site/JsonLd';
import { siteData } from '../components/site/structured-data';
import { ANALYTICS_BOOT_SCRIPT } from '../page-parts/analytics';
import { APPEARANCE_BOOT_SCRIPT, THEME_COLOR_BOOT_SCRIPT } from '../page-parts/boot-scripts';
import { GOOGLE_SITE_VERIFICATION } from '../page-parts/site-metadata';

// The site pages' document (docs/REBUILD.md 4.3 item 18): the head app/layout.tsx gives every App
// Router route, less what a site page never uses (the zod and shell boot scripts: the site script
// holds no schema and the pages draw no editor frame), plus the site script's loader at the end of
// the body, which fetches it after the first paint (components/site/first-paint.ts). A built site page is
// prerendered and ships no React, so its inline scripts carry no nonce; the policy admits them by
// their hashes (server/csp-hashes.ts). The page's own title, description, Open Graph lines,
// canonical address and extra preloads come from components/site/SitePage.tsx through next/head;
// this file holds the tags no page changes, so nothing here is written twice.

/** The site card's absolute address (SPEC-4 1.6; R02 4.1). */
const CARD = `${SITE.origin()}${SITE.card.path}`;

/**
 * The address of the site script that scripts/build-site-script.mjs wrote for this build (the
 * package's `build` runs it before `next build`). A dev server loads none: there React hydrates
 * the page and its components attach themselves (SitePage.tsx).
 */
function siteScript(): string | null {
  if (process.env.NODE_ENV !== 'production') return null;
  try {
    const manifest: unknown = JSON.parse(
      readFileSync(join(process.cwd(), 'public/_site/manifest.json'), 'utf8'),
    );
    const script =
      typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'script') : null;
    return typeof script === 'string' ? script : null;
  } catch {
    return null;
  }
}

/** One inline script of the head, admitted by its hash. */
function BootScript({ text }: { text: string }) {
  return <script dangerouslySetInnerHTML={{ __html: text }} />;
}

// a default export: the Pages Router requires one for the document (AGENTS.md, framework exception)
export default function SiteDocument() {
  const script = siteScript();
  return (
    <Html lang="en">
      <Head>
        <BootScript text={APPEARANCE_BOOT_SCRIPT} />
        {/* one value, kept equal to --pt-paper by the next script and the toggle (SPEC-4 1.6) */}
        <meta name="theme-color" content={SITE.themeColor.dark} />
        <BootScript text={THEME_COLOR_BOOT_SCRIPT} />
        {/* Google Analytics on the measured pages of production alone (page-parts/analytics.ts) */}
        <BootScript text={ANALYTICS_BOOT_SCRIPT} />
        <meta name="application-name" content={SITE.name} />
        <meta name="apple-mobile-web-app-title" content={SITE.name} />
        <meta name="google-site-verification" content={GOOGLE_SITE_VERIFICATION} />
        <meta property="og:site_name" content={SITE.name} />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="en_US" />
        <meta property="og:image" content={CARD} />
        <meta property="og:image:type" content={SITE.card.type} />
        <meta property="og:image:width" content={String(SITE.card.width)} />
        <meta property="og:image:height" content={String(SITE.card.height)} />
        <meta property="og:image:alt" content={SITE.imageAlt} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={SITE.name} />
        <meta name="twitter:description" content={SITE.description} />
        <meta name="twitter:image" content={CARD} />
        <meta name="twitter:image:alt" content={SITE.imageAlt} />
        {/* the icon set of SPEC-4 0.13 (R02 4.1): the ICO first with its sizes, the SVG tile
            second, the touch icon and the manifest */}
        <link rel="icon" href={SITE.icons.favicon} sizes="32x32" />
        <link rel="icon" href={SITE.icons.svg} type="image/svg+xml" />
        <link rel="apple-touch-icon" href={SITE.icons.touch} />
        <link rel="manifest" href={SITE.icons.manifest} />
        {/* every site page draws its chrome in Katagami Text (Kevin, 2026-11-01) */}
        <link
          rel="preload"
          href={katagamiTextWoff2}
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <JsonLd data={siteData(SITE.origin())} />
      </Head>
      <body>
        <Main />
        <NextScript />
        {/* the site script, fetched after the first paint (first-paint.ts) */}
        {script === null ? null : (
          <script data-src={script} dangerouslySetInnerHTML={{ __html: SITE_SCRIPT_LOADER }} />
        )}
      </body>
    </Html>
  );
}
