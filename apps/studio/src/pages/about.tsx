import type { PageConfig } from 'next';

import { AboutPage } from '../components/site/AboutPage';
import { ABOUT_META } from '../components/site/meta';
import { SitePage } from '../components/site/SitePage';
import { siteStaticProps } from '../components/site/static-props';
import { themeRoom } from '../components/site/theme-shots';

/**
 * /about (the pages step): what Turboslide is, why it is agent native, its principles, the source,
 * the maker and how to reach the project (components/site/AboutPage.tsx). A static page as /home is
 * (components/site/SitePage.tsx): prerendered by `next build`, no React shipped, its behaviours
 * attached by the site script, its structured data in the page.
 */
export const config: PageConfig = { unstable_runtimeJS: false };
export const getStaticProps = siteStaticProps;

// a default export: the Pages Router requires one for a page (AGENTS.md, framework exception)
export default function AboutRoute() {
  return (
    <SitePage page="about" meta={ABOUT_META} room={themeRoom('mint')}>
      <AboutPage />
    </SitePage>
  );
}
