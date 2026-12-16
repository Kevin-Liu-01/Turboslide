import type { PageConfig } from 'next';

import { Chapters } from '../components/site/Chapters';
import { HERO_POSTER_EAGER } from '../components/site/first-paint';
import katagamiMonoWoff2 from '../components/site/fonts/katagami-mono-core.woff2';
import katagamiRoundWoff2 from '../components/site/fonts/katagami-round-core.woff2';
import { Hero } from '../components/site/Hero';
import { HOME_META } from '../components/site/meta';
import fieldTone from '../components/site/pictures/lighthouse-tone.webp';
import { SitePage } from '../components/site/SitePage';
import { SPECULATION_RULES_JSON } from '../components/site/speculation-rules';
import { siteStaticProps } from '../components/site/static-props';

/**
 * The landing, /home, in the Workbench layout Kevin picked on 2026-10-14 (docs/SITE.md): the bar
 * with the T in a box; screen 01, the h1 with its two avatar stacks inside the editor's selection
 * ring with Claude Code's caret (Kevin, 2026-11-12: "Build S"), the lead with New Presentation and
 * Open the Example Deck, and the live editor in its frame; then four sections, each a heading and
 * a sentence beside a live editor that plays one chapter in the hero's deck (agents editing beside
 * you, the features, editing together, the slideshow; Kevin, 2026-11-03: "the hero's presentation
 * is used to show a bunch of things", then "just make it sectioned off like before"); the footer.
 *
 * A static page (docs/SITE.md D13; docs/REBUILD.md 4.3 item 18): `next build` prerenders it, it
 * ships no React, and the site script attaches its behaviours (components/site/SitePage.tsx). Its
 * first screen sets Katagami Mono (the field) and Round (the title's "people"), so it preloads both
 * cores beside the Text core, and the hero field's tone picture (13 KB) at low priority, so the
 * field prints itself as soon as the script attaches it (SiteField.tsx). The poster of the hero's
 * editor in the drawn appearance is made an eager load right after the hero's markup, so it paints
 * with the heading or in the frame after it (first-paint.ts). The Speculation Rules of
 * SPEC-4 0.42 fetch the next pages ahead (components/site/speculation-rules.ts). The page imports
 * no editor module (components/site/graph.test.ts).
 */
export const config: PageConfig = { unstable_runtimeJS: false };
export const getStaticProps = siteStaticProps;

// a default export: the Pages Router requires one for a page (AGENTS.md, framework exception)
export default function HomePage() {
  return (
    <SitePage
      page="home"
      meta={HOME_META}
      fonts={[katagamiMonoWoff2, katagamiRoundWoff2]}
      top
      head={<link rel="preload" href={fieldTone.src} as="image" fetchPriority="low" />}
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
      </main>
    </SitePage>
  );
}
