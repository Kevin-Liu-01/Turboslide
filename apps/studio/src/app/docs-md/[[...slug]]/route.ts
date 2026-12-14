import { SITE } from '@turboslide/theme/brand/site';

import { slugsOfTwin } from '../../../docs/paths';
import { CONTRACTS_CACHE_CONTROL } from '../../../server/contracts';
import { route } from '../../../server/next/route';

/**
 * A docs page's markdown twin, /docs/<path>.md and /docs/index.md for /docs (docs/POLISH-2.md 5.7,
 * C27): the page's title, its description and its body with every component in its markdown
 * form, as text/markdown with a canonical Link header naming the page. A Next folder cannot end a
 * catch all with `.md`, so next.config.ts rewrites /docs/:path*.md to /docs-md/:path* and this
 * handler reads the page's path from the slug (docs/REBUILD.md 4.2).
 */
export const GET = route<{ slug?: string[] }>(async (_request, params) => {
  const { source } = await import('../../../docs/source');
  const { pageMarkdown } = await import('../../../docs/llms');
  // the page's path without `.md`: the rewrite of /docs/:path*.md to /docs-md/:path* in
  // next.config.ts feeds the slug
  const splat = (params.slug ?? []).join('/');
  const slugs = slugsOfTwin(splat.endsWith('.md') ? splat : `${splat}.md`);
  const page = slugs === null ? undefined : source.getPage(slugs);
  if (page === undefined)
    return new Response('No documentation page is at this address.\n', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  return new Response(await pageMarkdown(page), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      link: `<${SITE.origin()}${page.url}>; rel="canonical"`,
      'cache-control': CONTRACTS_CACHE_CONTROL,
    },
  });
});

export const maxDuration = 300;
