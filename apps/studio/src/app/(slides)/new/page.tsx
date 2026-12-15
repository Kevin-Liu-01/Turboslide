import type { Metadata } from 'next';
import { Suspense } from 'react';

/* the page title's words without the rest of the strings file (hardening HR-PC#2) */
import { TITLE_ROW } from '@turboslide/chrome/menus/page-words';

import { EditorSkeleton } from '../../../components/EditorSkeleton';
import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { NewPage } from '../../../page-parts/new-page';
import { withPageScope } from '../../../server/next/page-scope';
import { readDraftDeckFn } from '../../../server/write';
import type { EditorDeck } from '../../../server/write';

/**
 * The fresh presentation, /new (gslides-parity SPEC 6.1; MILESTONES B5 item 1): the editor on a
 * draft built from the blank template, titled "Untitled presentation", one Title slide with empty
 * heading and lead, the theme starter pictures as assets, under a draft id the store has not
 * seen. Nothing is written by a visit: `readDraftDeck` reads the template, and the first write
 * from the editor creates the deck through `createStoredDeck` (server/write.ts) and applies the
 * edit against revision 0; the client part (page-parts/new-page.tsx) then moves the address to
 * /edit/<id> while the editor keeps its state. A reload of /new before any write shows a fresh
 * draft again; two tabs on /new create two decks. The route is `noindex`.
 *
 * The prerendered shell is the skeleton of a one slide draft (docs/archive/rounds/PRODUCT.md 3.5:
 * one filmstrip frame, the paper plate), so first paint carries the editor's rows and columns
 * (SPEC-3 9.2 E1) and the draft streams in behind it with no round trip after the JavaScript
 * lands (SPEC-4 0.34, the old route's `ssr: 'data-only'`). The page reads no search param, so a
 * Mode or View change never reads another draft (VERIFICATION-3 finding 51). A `/new` document
 * Chrome prerenders from /home's speculation rules (SPEC-4 0.42) renders, and the editor's
 * session attach and the room stream wait for `prerenderingchange` (editor/EditorRoot.tsx,
 * editor/shell-bridge.tsx).
 */

/* the same words the editor keeps in the tab after hydration (editor/EditorRoot.tsx, `, editor,
   Turboslide`), so the tab title does not change once the page is interactive
   (docs/rebuild/lane-1.md) */
export const metadata: Metadata = {
  title: `${TITLE_ROW.untitled}, editor, Turboslide`,
  robots: { index: false },
};

async function Draft() {
  const payload = await withPageScope(
    async () => JSON.parse(await readDraftDeckFn()) as EditorDeck,
  );
  return <NewPage payload={payload} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function NewRoute() {
  return (
    <RouteStyleScope>
      <Suspense fallback={<EditorSkeleton frames={1} />}>
        <Draft />
      </Suspense>
    </RouteStyleScope>
  );
}
