import { SITE } from '@turboslide/theme/brand/site';

import { InlineCode } from './InlineCode';
import { JsonLd } from './JsonLd';
import { ABOUT_META } from './meta';
import { PageHead } from './PageHead';
import { ABOUT_BLOCKS, ABOUT_FIGURE, ABOUT_HEAD, ABOUT_ISSUE, PAGES } from './pages-copy';
import { SiteBlock } from './SiteBlock';
import { SiteIcon } from './SiteIcon';
import { SiteLink } from './SiteLink';
import { KEVIN, softwareData, webPageData } from './structured-data';
import { ThemePicture } from './ThemePicture';

import heroDarkPhone from './pictures/hero-358-dark.webp';
import heroLightPhone from './pictures/hero-358-light.webp';
import heroDark from './pictures/hero-1280-dark.webp';
import heroLight from './pictures/hero-1280-light.webp';
import viewerDarkPhone from './pictures/viewer-390-dark.webp';
import viewerLightPhone from './pictures/viewer-390-light.webp';

/**
 * The editor with both agents at work (the picture /home shows until its live editor is ready),
 * and the viewer on a phone over its corner. Both are captures of the real product
 * (scripts/site/capture.mjs). On a phone they stack.
 */
function AboutFigure() {
  const { editor, viewer } = ABOUT_FIGURE;
  return (
    <div className="site-about-shots" role="group" aria-label={PAGES.aboutShotsName}>
      <figure className="site-about-editor">
        <ThemePicture
          light={{ wide: heroLight.src, phone: heroLightPhone.src }}
          dark={{ wide: heroDark.src, phone: heroDarkPhone.src }}
          wideSize={[2560, 1280]}
          phoneSize={[716, 1120]}
          alt={editor.alt}
          priority
        />
      </figure>
      <figure className="site-about-phone">
        {/* the phone's capture at every width: the box is a phone's at every width */}
        <ThemePicture
          light={{ wide: viewerLightPhone.src, phone: viewerLightPhone.src }}
          dark={{ wide: viewerDarkPhone.src, phone: viewerDarkPhone.src }}
          wideSize={[780, 1120]}
          phoneSize={[780, 1120]}
          alt={viewer.alt}
        />
      </figure>
    </div>
  );
}

/**
 * /about: the head over the editor and the viewer, then what Turboslide is, why every command is
 * an action, whose the presentations are, the source and its license, who makes it, and how to
 * reach the project (GitHub issues, with Open an Issue).
 */
export function AboutPage() {
  const origin = SITE.origin();
  return (
    <main id="main">
      <JsonLd
        data={webPageData(origin, ABOUT_META, 'AboutPage', {
          about: softwareData(origin),
          publisher: KEVIN,
        })}
      />
      <div className="site-wrap">
        <PageHead copy={ABOUT_HEAD}>
          <AboutFigure />
        </PageHead>
      </div>
      {ABOUT_BLOCKS.map((block) => (
        <SiteBlock key={block.id} id={block.id} heading={block.heading} keys={block.keys}>
          {block.body.map((paragraph) => (
            <p key={paragraph} className="site-block-text">
              <InlineCode text={paragraph} />
            </p>
          ))}
          {block.points === undefined ? null : (
            <ul className="site-feats">
              {block.points.map((point) => (
                <li key={point.name}>
                  <h3 className="site-feat-name">{point.name}</h3>
                  <p>
                    <InlineCode text={point.sentence} />
                  </p>
                </li>
              ))}
            </ul>
          )}
          {block.links === undefined ? null : (
            <ul className="site-more">
              {block.links.map((link) => (
                <li key={link.href}>
                  <SiteLink
                    href={link.href}
                    external={link.external}
                    control={`site.about.${block.id}.${link.label.toLowerCase().replace(/\W+/g, '-')}`}
                    className="pt-ib is-soft"
                  >
                    {link.label}
                  </SiteLink>
                </li>
              ))}
            </ul>
          )}
          {block.id === 'contact' ? (
            <p className="site-more">
              <SiteLink
                href={ABOUT_ISSUE.href}
                external
                control="site.about.issue"
                className="pt-ib is-solid"
              >
                <SiteIcon name="chat-bubble-left-right" />
                {ABOUT_ISSUE.label}
              </SiteLink>
            </p>
          ) : null}
        </SiteBlock>
      ))}
    </main>
  );
}
