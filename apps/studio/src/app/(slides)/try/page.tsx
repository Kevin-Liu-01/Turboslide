import type { Metadata } from 'next';
import { Suspense } from 'react';

import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { TryClient } from '../../../page-parts/try-page';

/**
 * The landing's live editor, /try (docs/SITE.md D1, C.5): the editor on a presentation that lives
 * in the tab, with Claude Code and Codex working in it, drawn inside /home's frame (the page
 * frames it from the same origin; server/headers.ts answers SAMEORIGIN here alone) or opened
 * alone. Everything happens in the tab, so the server sends the document and no data, and the
 * editor mounts after hydration (page-parts/try-page.tsx). `?still=1` holds the agents at their
 * first pose for the poster's capture. Not indexed.
 */
export const metadata: Metadata = {
  title: 'Turboslide editor',
  robots: { index: false },
};

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function TryRoute() {
  return (
    <RouteStyleScope>
      <Suspense fallback={null}>
        <TryClient />
      </Suspense>
    </RouteStyleScope>
  );
}
