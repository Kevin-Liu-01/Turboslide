import { SITE } from '@turboslide/theme/brand/site';

import { ShotFigure } from './ShotFigure';
import { InlineCode } from './InlineCode';
import { JsonLd } from './JsonLd';
import { PageHead } from './PageHead';
import { FAQ_HEAD, FAQ_SHOT_FOR, FAQ_SHOTS, PAGES, QUESTIONS } from './pages-copy';
import type { FaqShotId } from './pages-copy';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';
import { faqData } from './structured-data';

/** The shot the column holds before any answer opens: the sharing dialog. */
const FIRST_SHOT: FaqShotId = 'share';
const FAQ_SHOT_IDS = Object.keys(FAQ_SHOTS) as FaqShotId[];

/**
 * /faq: the head, then every question as a native `<details>` (the summary is the button a
 * keyboard and a screen reader reach, and the answer is in the page for search and find), each
 * answer with the chapters that say more. Beside the list stands the part of the product the
 * answer opened last is about (FAQ_SHOT_FOR; the sharing dialog first). The FAQPage structured
 * data carries the same questions and answers. An address that names a question (`/faq#privacy`)
 * opens its answer. The page is static: the server draws every shot with all but the first hidden,
 * and faq-shots.ts switches them and opens the named answer.
 */
export function FaqPage() {
  return (
    <main id="main">
      <JsonLd data={faqData(SITE.origin(), QUESTIONS)} />
      <div className="site-faq-page site-wrap">
        <PageHead copy={FAQ_HEAD} />
        <section aria-label={PAGES.questionsName}>
          <div className="site-faq">
            {QUESTIONS.map((entry) => (
              <details
                key={entry.id}
                id={entry.id}
                className="site-faq-item"
                data-shot={FAQ_SHOT_FOR[entry.id]}
              >
                <summary>
                  {entry.question}
                  <SiteIcon name="chevron-down" size={20} />
                </summary>
                <div className="site-faq-a">
                  {entry.answer.map((paragraph) => (
                    <p key={paragraph}>
                      <InlineCode text={paragraph} />
                    </p>
                  ))}
                  <ul className="site-more">
                    {entry.links.map((link) => (
                      <li key={link.href}>
                        <SiteLink
                          href={link.href}
                          external={link.href.startsWith('https://')}
                          control={`site.faq.${entry.id}.link`}
                          className="pt-ib is-soft"
                        >
                          {link.label}
                        </SiteLink>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ))}
          </div>
        </section>
        <aside className="site-faq-aside" aria-label={PAGES.shotName}>
          {FAQ_SHOT_IDS.map((shot) => (
            <div key={shot} data-faq-shot={shot} hidden={shot !== FIRST_SHOT}>
              <ShotFigure shot={FAQ_SHOTS[shot]} control="site.faq.shot" />
            </div>
          ))}
        </aside>
      </div>
    </main>
  );
}
