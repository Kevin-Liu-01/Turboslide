import type { Metadata } from 'next';

import { SITE } from '@turboslide/theme/brand/site';

import { deckCardMeta } from './deck-card';
import type { DeckCardPicture } from './deck-card';

// The site card (SPEC-4 1.6; R02 4.1) as Next's metadata objects. Next merges a page's
// `openGraph` and `twitter` over the root layout's as whole objects, not tag by tag as the old
// router kept the deepest route's tag of each name, so a page that sets its own card spreads these
// first and keeps the site name, type, locale and the site's picture where it names none.

/**
 * The Search Console token of the https://www.turboslide.com/ property, read from the head of the
 * page `/` lands on; every route carries it (app/layout.tsx and pages/_document.tsx), because `/`
 * answers a 307 to /new.
 */
export const GOOGLE_SITE_VERIFICATION = 'mvNROFtoLu1hm048arKrTbsx_md-cJS2mZL8L2sQjQ4';

/* the card's absolute address: TURBOSLIDE_PUBLIC_ORIGIN when the deployment sets it, else
   production */
const CARD = `${SITE.origin()}${SITE.card.path}`;

export const SITE_OPEN_GRAPH = {
  siteName: SITE.name,
  type: 'website',
  locale: 'en_US',
  title: SITE.name,
  description: SITE.description,
  images: [
    {
      url: CARD,
      type: SITE.card.type,
      width: SITE.card.width,
      height: SITE.card.height,
      alt: SITE.imageAlt,
    },
  ],
} satisfies NonNullable<Metadata['openGraph']>;

export const SITE_TWITTER = {
  card: 'summary_large_image',
  title: SITE.name,
  description: SITE.description,
  images: [{ url: CARD, alt: SITE.imageAlt }],
} satisfies NonNullable<Metadata['twitter']>;

/**
 * The card a shared deck unfurls as (page-parts/deck-card.ts `deckCardMeta`, docs/NEXT.md 4.1.3 item
 * 12): the deck's title, its address and one sentence, and the first slide's picture when a
 * stranger holding the link may read the deck; the site's picture otherwise. `robots` adds the
 * noindex of a published player's address (SPEC-3 6.4).
 */
export function deckMetadata(
  deck: { id: string; title: string; slides: number; picture?: DeckCardPicture | null },
  robots: boolean,
): Metadata {
  const tags = deckCardMeta(deck);
  const property = (key: string) => tags.find((tag) => tag.property === key)?.content;
  const image = property('og:image');
  const alt = property('og:image:alt') ?? SITE.imageAlt;
  return {
    title: tags.find((tag) => tag.title !== undefined)?.title ?? 'Turboslide',
    openGraph: {
      ...SITE_OPEN_GRAPH,
      title: deck.title,
      description: property('og:description') ?? SITE.description,
      ...(property('og:url') === undefined ? {} : { url: property('og:url') }),
      ...(image === undefined
        ? {}
        : {
            images: [
              {
                url: image,
                type: property('og:image:type') ?? 'image/png',
                width: Number(property('og:image:width')),
                height: Number(property('og:image:height')),
                alt,
              },
            ],
          }),
    },
    twitter: {
      ...SITE_TWITTER,
      title: deck.title,
      description: property('og:description') ?? SITE.description,
      ...(image === undefined ? {} : { images: [{ url: image, alt }] }),
    },
    ...(robots ? { robots: { index: false } } : {}),
  };
}
