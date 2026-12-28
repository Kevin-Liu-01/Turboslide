import { serverCloneMarkup } from './Thumb';

/**
 * Where the strip's card starts, counted from the first one shown (Filmstrip.css, PhoneEditor.css):
 * down a column beside the stage, or along the phone's row. No strip stands between the two widths.
 */
const COLUMN = { first: 83, step: 97, from: 901 } as const;
const ROW = { first: 8, step: 142, to: 719 } as const;

function inView(index: number): string {
  const [height, width] = [COLUMN, ROW].map((strip) => strip.first + index * strip.step + 1);
  return `(min-width: ${COLUMN.from}px) and (min-height: ${height}px), (max-width: ${ROW.to}px) and (min-width: ${width}px)`;
}

const attribute = (tag: string, name: string): string | undefined =>
  new RegExp(`\\s${name}="([^"]+)"`, 'i').exec(tag)?.[1]?.replaceAll('&amp;', '&');

export type FirstPicture = { href: string; srcSet?: string; sizes?: string; media: string };

/** The pictures of the strip's first cards, each with the windows whose first screen shows it. */
export function firstPictures(cards: ReadonlyArray<{ html?: string }>): FirstPicture[] {
  const found = new Map<string, FirstPicture>();
  cards.forEach(({ html }, index) => {
    for (const [tag] of serverCloneMarkup(html ?? '').matchAll(/<img\b[^>]*>/gi)) {
      const href = attribute(tag, 'src');
      if (href === undefined || href.startsWith('data:') || found.has(href)) continue;
      const [srcSet, sizes] = [attribute(tag, 'srcset'), attribute(tag, 'sizes')];
      found.set(href, {
        href,
        ...(srcSet === undefined ? {} : { srcSet }),
        ...(sizes === undefined ? {} : { sizes }),
        media: inView(index),
      });
    }
  });
  return [...found.values()];
}

/**
 * Asks for the pictures of the cards the first screen shows with the document. A card's own picture
 * is lazy, so the browser asks for it once the page is laid out, about when it first paints, and the
 * card showed without it. The priority is the stage picture's: at a lower one the browser held the
 * request back, and 8 of 20 loads still painted first. A card out of view waits as before.
 */
export function FirstPictures({ cards }: { cards: ReadonlyArray<{ html?: string }> }) {
  return firstPictures(cards).map(({ href, srcSet, sizes, media }) => (
    <link
      key={href}
      rel="preload"
      as="image"
      href={href}
      imageSrcSet={srcSet}
      imageSizes={sizes}
      media={media}
      fetchPriority="high"
    />
  ));
}
