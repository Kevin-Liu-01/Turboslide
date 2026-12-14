/**
 * The docs miss's ranking (docs/POLISH-2.md 5.2), with no import of the content, so the server
 * (source.ts `closestPages`) and the browser (components/docs/DocsMiss.tsx, over the page tree the
 * layout hands it) rank the same way.
 */

/** What the ranking reads of a page: its slugs and its title. */
export type Named = { slugs: readonly string[]; title: string };

/** Levenshtein distance between two short strings. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const kept = row[j] ?? 0;
      row[j] = Math.min(
        (row[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      previous = kept;
    }
  }
  return row[b.length] ?? 0;
}

/**
 * The `count` pages whose address or title is closest to a path that names no page: the distance
 * of the missed path's last segment to each page's last slug and to its title, the smaller of the
 * two, ties in the order given (the sidebar's).
 */
export function closest<T>(
  path: string,
  pages: readonly T[],
  read: (page: T) => Named,
  count = 3,
): T[] {
  const words = path
    .toLowerCase()
    .replace(/^\/?docs\/?/, '')
    .split('/')
    .filter((part) => part !== '');
  const last = words[words.length - 1] ?? '';
  const scored = pages.map((page, order) => {
    const { slugs, title: written } = read(page);
    const slug = (slugs[slugs.length - 1] ?? 'index').toLowerCase();
    const title = written.toLowerCase();
    const prefix = slugs.length > 0 && words[0] === slugs[0] ? -1 : 0;
    const score =
      Math.min(distance(last, slug), distance(last, title), title.includes(last) ? 1 : 99) + prefix;
    return { page, score, order };
  });
  scored.sort((a, b) => a.score - b.score || a.order - b.order);
  return scored.slice(0, count).map((entry) => entry.page);
}

/** The slugs of a docs address: `/docs/editor/slides` is `editor`, `slides`; `/docs` none. */
export function slugsOfUrl(url: string): string[] {
  return url
    .replace(/^\/docs\/?/, '')
    .split('/')
    .filter((part) => part !== '');
}
