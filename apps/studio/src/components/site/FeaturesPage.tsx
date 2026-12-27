import { SITE } from '@turboslide/theme/brand/site';

import { CodePanel } from './CodePanel';
import { InlineCode } from './InlineCode';
import { JsonLd } from './JsonLd';
import { FEATURES_META } from './meta';
import { PageHead } from './PageHead';
import { FEATURES_HEAD, FEATURES_SHOTS, FEATURE_COUNTS, FEATURE_GROUPS, PAGES } from './pages-copy';
import { ProductCrop } from './ProductCrop';
import { ShotFigure } from './ShotFigure';
import { SiteBlock } from './SiteBlock';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';
import { softwareData, webPageData } from './structured-data';

/**
 * /features: the head with the product three ways, each over the link to its block, and the counts
 * read from facts.ts, then a block per group (make, present,
 * share, export, agents, run it yourself), each with the product or its commands and one sentence
 * per feature, whose name links to its chapter of the documentation. Each group has a room of its
 * own, so the page changes colour from one to the next.
 */
export function FeaturesPage() {
  const origin = SITE.origin();
  return (
    <main id="main">
      <JsonLd
        data={webPageData(origin, FEATURES_META, 'WebPage', {
          about: softwareData(
            origin,
            FEATURE_GROUPS.flatMap((group) => group.features.map((feature) => feature.name)),
          ),
        })}
      />
      <div className="site-wrap">
        <PageHead copy={FEATURES_HEAD}>
          <div className="site-shots" role="group" aria-label={PAGES.shotsName}>
            {FEATURES_SHOTS.map((shot, i) => (
              <div key={shot.id} className="site-shot" data-kind={shot.kind}>
                <ShotFigure shot={shot} control="site.features.shot" priority={i === 0} />
              </div>
            ))}
          </div>
          <dl className="site-counts" aria-label={PAGES.countsName}>
            {FEATURE_COUNTS.map((count) => (
              <div key={count.id}>
                <dt>{count.label}</dt>
                <dd>
                  <SiteLink href={count.href} control={`site.features.count.${count.id}`}>
                    {count.value}
                  </SiteLink>
                </dd>
              </div>
            ))}
          </dl>
        </PageHead>
      </div>
      {FEATURE_GROUPS.map((group) => (
        <SiteBlock
          key={group.id}
          id={group.id}
          heading={group.heading}
          keys={group.keys}
          room={group.room}
        >
          {group.figure.kind === 'crop' ? (
            <ProductCrop name={group.figure.name} alt={group.figure.alt} />
          ) : (
            <CodePanel lines={group.figure.lines} />
          )}
          <ul className="site-feats">
            {group.features.map((feature) => (
              <li key={feature.name}>
                <h3 className="site-feat-name">
                  <SiteLink
                    href={feature.href}
                    control={`site.features.${group.id}.${feature.name.toLowerCase().replace(/\W+/g, '-')}`}
                  >
                    {feature.name}
                  </SiteLink>
                </h3>
                <p>
                  <InlineCode text={feature.sentence} />
                </p>
              </li>
            ))}
          </ul>
          <p className="site-more">
            <SiteLink
              href={group.docs.href}
              control={`site.features.${group.id}.docs`}
              className="pt-ib is-soft"
            >
              <SiteIcon name="book-open" />
              {group.docs.label}
            </SiteLink>
          </p>
        </SiteBlock>
      ))}
    </main>
  );
}
