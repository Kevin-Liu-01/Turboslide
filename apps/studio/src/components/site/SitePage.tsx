import Head from 'next/head';
import type { ReactNode } from 'react';
import { useRef } from 'react';

import { useMountEffect } from '../useMountEffect';
import { attachFaq } from './faq-shots';
import { siteHead } from './meta';
import type { PageMeta } from './meta';
import { SiteBar } from './SiteBar';
import { SiteFooter } from './SiteFooter';

export type SitePageName = 'home' | 'features' | 'faq' | 'about';

/**
 * A site page's document body and head (docs/REBUILD.md 4.3 item 18; docs/SITE.md D13): the root
 * `.ts-site` with `data-page`, the bar, the page and the footer, and in the head the page's title,
 * description, Open Graph lines and canonical address at the public origin (meta.ts siteHead), with the
 * faces its first screen sets beyond Katagami Text, which pages/_document.tsx preloads for every
 * site page.
 *
 * A built page ships no React (`unstable_runtimeJS: false`), so the site script
 * (components/site/site-entry.ts) attaches every behaviour to this markup and stamps
 * `data-hydrated`. `next dev` always hydrates a Pages Router page and loads no site script
 * (pages/_document.tsx), so there the components attach themselves on mount as they do on /docs
 * and Not found, and this root adds what only the site script does otherwise: /faq's answers and
 * shots, then `data-hydrated`.
 */
export function SitePage({
  page,
  meta,
  fonts = [],
  top = false,
  head,
  children,
}: {
  page: SitePageName;
  meta: PageMeta;
  /** the woff2 addresses the page's first screen sets beyond Katagami Text */
  fonts?: readonly string[];
  /** the footer's Back to top link, on the long page */
  top?: boolean;
  /** more head elements */
  head?: ReactNode;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  useMountEffect(() => {
    const node = root.current;
    if (node === null) return undefined;
    const stop = attachFaq(node);
    node.setAttribute('data-hydrated', '');
    return stop;
  });
  const tags = siteHead(meta);
  return (
    <>
      <Head>
        <title>{tags.title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        {tags.meta.map((tag) => (
          <meta key={'name' in tag ? tag.name : tag.property} {...tag} />
        ))}
        <link rel="canonical" href={tags.canonical} />
        {fonts.map((href) => (
          <link
            key={href}
            rel="preload"
            href={href}
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
          />
        ))}
        {head}
      </Head>
      <div ref={root} id="top" className="ts-site" data-page={page}>
        <SiteBar />
        {children}
        <SiteFooter top={top} />
      </div>
    </>
  );
}
