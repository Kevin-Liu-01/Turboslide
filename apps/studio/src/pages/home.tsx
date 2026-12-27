import type { PageConfig } from 'next';

import { Chapters } from '../components/site/Chapters';
import { HERO_POSTER_EAGER } from '../components/site/first-paint';
import katagamiMonoWoff2 from '../components/site/fonts/katagami-mono-core.woff2';
import { Hero } from '../components/site/Hero';
import { HOME_META } from '../components/site/meta';
import { SitePage } from '../components/site/SitePage';
import { SPECULATION_RULES_JSON } from '../components/site/speculation-rules';
import { siteStaticProps } from '../components/site/static-props';
import { SECTION_ROOMS } from '../components/site/theme-shots';
import { ThemeShow } from '../components/site/ThemeShow';

/**
 * The landing, /home. The interface of Turboslide takes its colour from the slide on screen, and
 * this page does the same: it is one room, across the window, that changes to the colour of each
 * section's slide as that slide reaches the middle (components/site/rooms.ts). The h1 with its two
 * avatar stacks and the live editor; four chapters, each a live editor at work in the same deck
 * (agents beside you, charts and tables, editing together, the slideshow with the lights down);
 * the deck in the nine themes; the footer.
 *
 * A static page: `next build` prerenders it, it ships no React, and the site script attaches its
 * behaviours (components/site/SitePage.tsx). Its first screen sets Katagami Mono (the title's
 * "agents") beside Round, so it preloads that core too. The picture of the hero's editor in the
 * drawn appearance is made an eager load right after the hero's markup, so it paints with the
 * heading or in the frame after it (first-paint.ts). The Speculation Rules fetch the next pages
 * ahead (components/site/speculation-rules.ts). The page imports no editor module
 * (components/site/graph.test.ts).
 */
export const config: PageConfig = { unstable_runtimeJS: false };
export const getStaticProps = siteStaticProps;

// a default export: the Pages Router requires one for a page (AGENTS.md, framework exception)
export default function HomePage() {
  return (
    <SitePage
      page="home"
      meta={HOME_META}
      room={SECTION_ROOMS.northwind}
      fonts={[katagamiMonoWoff2]}
      top
    >
      <script
        type="speculationrules"
        dangerouslySetInnerHTML={{ __html: SPECULATION_RULES_JSON }}
      />
      <main id="main">
        <Hero />
        {/* the drawn poster's fetch starts here, during the parse (first-paint.ts) */}
        <script dangerouslySetInnerHTML={{ __html: HERO_POSTER_EAGER }} />
        <Chapters />
        <ThemeShow />
      </main>
    </SitePage>
  );
}
