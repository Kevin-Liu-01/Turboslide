import type { Metadata } from 'next';
import { Suspense } from 'react';

import { HOME } from '@turboslide/chrome/menus/page-words';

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

async function Gallery() {
  const gallery = await withPageScope(() => listTemplateGalleryFn());
  return <GalleryPage gallery={gallery} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function GalleryRoute() {
  return (
    <Suspense fallback={null}>
      <Gallery />
    </Suspense>
  );
}
