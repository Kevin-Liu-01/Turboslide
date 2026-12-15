import type { Metadata } from 'next';

import { HOME } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { GalleryPage } from '../../../../page-parts/templates-page';
import { withPageScope } from '../../../../server/next/page-scope';
import { listTemplateGalleryFn } from '../../../../server/templates';

/**
 * The template gallery, /decks/templates (docs/archive/rounds/PRODUCT.md 4.3;
 * page-parts/templates-page.tsx carries the page and its record). The server part reads the
 * gallery whole, since the covers render on the server at a few kilobytes each and which menus a
 * card carries depends on the caller (`gallery.manage`).
 */
export const metadata: Metadata = { title: `${HOME.gallery}, Turboslide` };

/* a blocking route on purpose (docs/rebuild/lane-1.md, G3): the `(slides)` layout holds the one
   boundary, so a navigation keeps the page it leaves until /decks/templates has rendered instead of
   committing an empty fallback and waiting out React's 300 ms reveal; `false` tells Next's
   instant navigation check so (next/dist/docs/app/guides/instant-navigation.md), whose dev error
   otherwise opens the overlay on every visit */
export const instant = false;

async function Gallery() {
  const gallery = await withPageScope(() => listTemplateGalleryFn());
  return <GalleryPage gallery={gallery} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception); the
// group's layout holds the boundary it streams behind
export default function GalleryRoute() {
  return (
    <RouteStyleScope>
      <Gallery />
    </RouteStyleScope>
  );
}
