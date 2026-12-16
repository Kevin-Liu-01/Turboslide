import type { Metadata } from 'next';

import { HOME } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { GalleryPage } from '../../../../page-parts/templates-page';
import { withPageScope } from '../../../../server/next/page-scope';
import { listTemplateGalleryFn } from '../../../../server/templates';
import type { TemplateGallery } from '../../../../server/templates';

/**
 * The template gallery, /decks/templates (docs/archive/rounds/PRODUCT.md 4.3;
 * page-parts/templates-page.tsx carries the page and its record). The server part reads the
 * gallery whole, since the covers render on the server at a few kilobytes each and which menus a
 * card carries depends on the caller (`gallery.manage`), and the page streams it behind its static
 * shell.
 */
export const metadata: Metadata = { title: `${HOME.gallery}, Turboslide` };

/* the page reads no request, so its bar and heading are the route's static shell (docs/REBUILD.md
   D1, docs/rebuild/lane-5.md); the gallery, whose menus depend on the caller
   (`gallery.manage`), streams under the gallery's own boundary */
async function readGallery(): Promise<TemplateGallery> {
  return withPageScope(() => listTemplateGalleryFn());
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function GalleryRoute() {
  return (
    <RouteStyleScope>
      <GalleryPage gallery={readGallery()} />
    </RouteStyleScope>
  );
}
