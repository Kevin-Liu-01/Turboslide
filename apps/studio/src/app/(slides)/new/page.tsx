import type { Metadata } from 'next';
import { preload } from 'react-dom';

/* the page title's words without the rest of the strings file (hardening HR-PC#2) */
import { TITLE_ROW } from '@turboslide/chrome/menus/page-words';

import { RouteStyleScope } from '../../../components/RouteStyleScope';
import { NewPage } from '../../../page-parts/new-page';
import { DRAFT_BASE_ADDRESS } from '../../../rpc/write';

/**
 * The fresh presentation, /new (gslides-parity SPEC 6.1; MILESTONES B5 item 1): the editor on a
 * draft built from the blank template, titled "Untitled presentation", one Title slide with empty
 * heading and lead, the theme starter pictures as assets, under a draft id the store has not
 * seen. Nothing is written by a visit: the first write from the editor creates the deck through
 * `createStoredDeck` (server/write.ts) and applies the edit against revision 0; the client part
 * (page-parts/new-page.tsx) then moves the address to /edit/<id> while the editor keeps its
 * state. A reload of /new before any write shows a fresh draft again; two tabs on /new create two
 * decks. The route is `noindex`.
 *
 * The document is the same for every visit (docs/rebuild/lane-1.md, "The fresh presentation from
 * the cache"), so the CDN serves it whole and no function runs before the editor can mount: it is
 * the skeleton of a one slide draft (docs/archive/rounds/PRODUCT.md 3.5: one filmstrip frame, the
 * paper plate), so first paint carries the editor's rows and columns (SPEC-3 9.2 E1), and a
 * preload of the draft's shared part (`readDraftBase`, kept by the CDN), which leaves with the
 * document's first bytes so the answer is in the browser when the JavaScript lands. The browser
 * names the draft and reads its own identity (page-parts/new-page.tsx). When the draft streamed
 * inside the document, the function that read it held the document's end, and with it the
 * editor, for 0.45 to 0.58 s warm and about 3 s cold on production (feel-after-prod-838ec74.md).
 * The page reads no search param, so a Mode or View change never reads another draft
 * (VERIFICATION-3 finding 51). A `/new` document Chrome prerenders from /home's speculation rules
 * (SPEC-4 0.42) renders, and the editor's session attach and the room stream wait for
 * `prerenderingchange` (editor/EditorRoot.tsx, editor/shell-bridge.tsx).
 */

/* the same words the editor keeps in the tab after hydration (editor/EditorRoot.tsx, `, editor,
   Turboslide`), so the tab title does not change once the page is interactive
   (docs/rebuild/lane-1.md) */
export const metadata: Metadata = {
  title: `${TITLE_ROW.untitled}, editor, Turboslide`,
  robots: { index: false },
};

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function NewRoute() {
  /* the request rpc/write.ts `readDraftBase` sends: the same address, mode and credentials, so the
     browser answers it from this preload while the answer is fresh in its cache (ten seconds,
     server/draft-base-cdn.ts) */
  preload(DRAFT_BASE_ADDRESS, { as: 'fetch', crossOrigin: 'anonymous' });
  return (
    <RouteStyleScope>
      <NewPage />
    </RouteStyleScope>
  );
}
