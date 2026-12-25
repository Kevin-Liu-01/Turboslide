import type { Metadata } from 'next';

import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { LINK_BOOT_SCRIPT } from '../../../page-parts/link-boot';
import { OpenPage } from '../../../page-parts/open-page';
import { roomOrigin } from '../../../server/headers';

/**
 * The page a share link opens in (docs/SPEED.md "Decks shared by link"). A browser's navigation to
 * `/s/<token>` is redirected here with the token in the fragment (server/next/page-paths.ts), so
 * the document is one for every link and the CDN keeps it (server/page-copy.ts `openDocument`). Its
 * first script asks for the deck's first slide (page-parts/link-boot.ts), and its client part opens
 * the deck and becomes the editor at `/edit/<id>` (page-parts/open-page.tsx).
 */

export const metadata: Metadata = { title: 'Turboslide', robots: { index: false } };

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function OpenRoute() {
  return (
    <RouteStyleScope>
      <script
        data-room={roomOrigin() ?? undefined}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: LINK_BOOT_SCRIPT }}
      />
      <OpenPage />
    </RouteStyleScope>
  );
}
