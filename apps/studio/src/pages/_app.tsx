import '@turboslide/fonts/inter.css';
import '../components/site/fonts/katagami.css';
import '@turboslide/chrome/tokens.css';
import '@turboslide/chrome/kit.css';
/* the identity tokens after the chrome tokens they read */
import '@turboslide/chrome/brand.css';
import '../styles.css';
import '../components/site/site.css';

import type { AppProps } from 'next/app';

// The Pages Router's app: it serves the four static site pages alone (pages/home.tsx, about.tsx,
// features.tsx, faq.tsx), so it carries the stylesheets every site page loads (the faces, the
// chrome tokens, the kit, the identity tokens, the app sheet), then site.css, whose every selector
// names the site root `.ts-site` (components/site/site-css.test.ts). The site pages draw no slide,
// so the theme's sheet.css and stage.css and the renderer's block CSS stay out. The App Router's
// routes never load these files from here.

// a default export: the Pages Router requires one for the app (AGENTS.md, framework exception)
export default function SiteApp({ Component, pageProps }: AppProps) {
  return <Component {...pageProps} />;
}
