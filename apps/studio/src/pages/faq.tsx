import type { PageConfig } from 'next';

import { FaqPage } from '../components/site/FaqPage';
import { FAQ_META } from '../components/site/meta';
import { SitePage } from '../components/site/SitePage';
import { siteStaticProps } from '../components/site/static-props';
import { themeRoom } from '../components/site/theme-shots';

/**
 * /faq (the pages step): the questions and answers, with the shot of the product each answer is
 * about (components/site/FaqPage.tsx). A static page as /home is (components/site/SitePage.tsx):
 * prerendered by `next build`, no React shipped, its behaviours attached by the site script, its
 * structured data in the page.
 */
export const config: PageConfig = { unstable_runtimeJS: false };
export const getStaticProps = siteStaticProps;

// a default export: the Pages Router requires one for a page (AGENTS.md, framework exception)
export default function FaqRoute() {
  return (
    <SitePage page="faq" meta={FAQ_META} room={themeRoom('signal')}>
      <FaqPage />
    </SitePage>
  );
}
