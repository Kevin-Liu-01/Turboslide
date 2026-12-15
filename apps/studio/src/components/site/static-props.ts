import type { GetStaticProps } from 'next';

/**
 * The site pages' `getStaticProps` (docs/REBUILD.md 2.4 H1: /home static and cached at the CDN).
 * A page with no data function is served by `next start` as a bare file with no Cache-Control;
 * with one, `next build` prerenders it into the incremental cache and every answer carries the
 * static pages' `s-maxage=31536000`, the header /docs answers with (help.docs.prerendered). The
 * page and its markup are unchanged: the props are empty and no React is shipped.
 */
export const siteStaticProps: GetStaticProps = () => ({ props: {} });
