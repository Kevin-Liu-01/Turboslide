import type { PageConfig } from 'next';

import { FeaturesPage } from '../components/site/FeaturesPage';
import { FEATURES_META } from '../components/site/meta';
import { SitePage } from '../components/site/SitePage';
import { siteStaticProps } from '../components/site/static-props';
import { SECTION_ROOMS } from '../components/site/theme-shots';

/**
 * /features (the pages step): every capability Turboslide has today, in six groups
 * (components/site/FeaturesPage.tsx). A static page as /home is (components/site/SitePage.tsx):
 * prerendered by `next build`, no React shipped, its behaviours attached by the site script, its
 * structured data in the page.
 */
export const config: PageConfig = { unstable_runtimeJS: false };
export const getStaticProps = siteStaticProps;

// a default export: the Pages Router requires one for a page (AGENTS.md, framework exception)
export default function FeaturesRoute() {
  return (
    <SitePage page="features" meta={FEATURES_META} room={SECTION_ROOMS.northwind}>
      <FeaturesPage />
    </SitePage>
  );
}
