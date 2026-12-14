import { clean } from './search';
import type { SearchIndex, SearchRow } from './search';
import { pagesInOrder } from './source';

/**
 * The search index (docs/POLISH-2.md 5.5): one row per heading section of every page, from the
 * page's `structuredData` (fumadocs' remark-structure, over the MDX alone), so no row carries the
 * page header's words (its title row, Copy Page). The opening section takes the page's
 * description before its own text. Rows follow the sidebar's order. Served prerendered as
 * /docs/search.json (app/docs/search.json/route.ts).
 */
export async function searchIndex(): Promise<SearchIndex> {
  const rows: SearchRow[] = [];
  for (const page of pagesInOrder()) {
    const data = await page.data.structuredData();
    const title = page.data.title;
    const opening = data.contents
      .filter((content) => content.heading === undefined)
      .map((content) => content.content);
    rows.push({
      u: page.url,
      t: title,
      h: title,
      a: '',
      x: clean([page.data.description ?? '', ...opening].join(' ')),
    });
    for (const heading of data.headings)
      rows.push({
        u: page.url,
        t: title,
        h: clean(heading.content),
        a: heading.id,
        x: clean(
          data.contents
            .filter((content) => content.heading === heading.id)
            .map((content) => content.content)
            .join(' '),
        ),
      });
  }
  return { rows };
}
