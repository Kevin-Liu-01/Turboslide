import '@turboslide/fonts/inter.css';
import '../components/site/fonts/katagami.css';
import '@turboslide/chrome/tokens.css';
/* the identity tokens after the chrome tokens they read (SPEC-4 0.8) */
import '@turboslide/chrome/brand.css';
import '../styles.css';
import '../components/site/site.css';

import type { AppProps } from 'next/app';

// The Pages Router's app (docs/REBUILD.md 4.3 item 18): it serves the four static site pages
// alone (pages/home.tsx, about.tsx, features.tsx, faq.tsx), so it carries the stylesheets every
// site page loads, in the old root's order (the faces, the chrome tokens, the identity tokens, the
// app sheet), then site.css, whose every selector names the site root `.ts-site`
// (components/site/site-css.test.ts). The site pages draw no slide, so the theme's sheet.css and stage.css
// and the renderer's block CSS stay out (HR-PC#7). The App Router's routes never load these files
// from here.

// a default export: the Pages Router requires one for the app (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function SiteApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
