import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import interItalicWoff2 from '@turboslide/fonts/assets/InterVariable-Italic-latin.woff2';

import { EditorSkeleton } from '../../../../components/EditorSkeleton';
import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { EditPage } from '../../../../page-parts/edit-page';
import { loadEditorDeck } from '../../../../page-parts/editor-load';
import { settle } from '../../../../page-parts/page-load';
import { RouteRefused } from '../../../../page-parts/refused-page';
import { REFUSED_PAGE } from '../../../../page-parts/refused-words';

/**
 * The editor route, /edit/:deckId (SPEC 3.4, 6; MILESTONES M3; gslides-parity SPEC 6.1). The page
 * reads the deck (`readEditorDeck`) inside a `<Suspense>` whose fallback is the editor skeleton,
 * so the prerendered shell paints the editor's fixed boxes at once (SPEC-3 9.2 E1) and the editor
 * streams in behind it with its payload, with no `readEditorDeck` round trip after its JavaScript
 * arrives (SPEC-4 0.34; PP 3.5 items 1 and 2, the old route's `ssr: 'data-only'`). The editor is
 * EditorRoot (../editor/EditorRoot.tsx) through page-parts/edit-page.tsx, the client part. The
 * route is `noindex`, because the document's payload is in the HTML. The version log leaves the
 * payload (server/write.ts `readEditorDeck`: the newest 50 entries without their mutations and
 * the count; the Version history panel loads the rest). A refused read draws the product's page in
 * place of the editor, and an error while the editor stands draws it from ./error.tsx.
 *
 * A deck the caller may not read and a missing one both answer null, and the page then answers
 * the You need access page (./not-found.tsx; VERIFICATION-3 finding 53, the round four ruling 3).
 * A document request gets that answer with status 404 from the proxy before any shell
 * (docs/REBUILD.md 4.3 item 20).
 *
 * The deck is read once per request: the title and the page share one `cache()`d read
 * (page-parts/editor-load.ts). The page
 * reads no search param, so a change of `?mode` and the others (written in place by the client
 * part) never reads the deck again (VERIFICATION C3-F3, which the old route closed with
 * `shouldReload: false`).
 */

type Params = Promise<{ deckId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { deckId } = await params;
  const read = await settle(() => loadEditorDeck(deckId));
  const payload = read.ok ? read.value : null;
  return {
    title: payload ? `${payload.document.deck.title}, editor, Turboslide` : 'Turboslide',
    robots: { index: false },
  };
}

async function Editor({ params }: { params: Params }) {
  const { deckId } = await params;
  const read = await settle(() => loadEditorDeck(deckId));
  /* the store refused the read (the 429 of C3-F2, a deck id that is not a slug): the product's
     page with the store's words turned into the product's, which an error boundary would not
     see in production (page-parts/page-load.ts) */
  if (!read.ok)
    return (
      <RouteRefused
        error={read.refusal}
        loaderHeading={REFUSED_PAGE.notOpened}
        renderHeading={REFUSED_PAGE.editorStopped}
      />
    );
  if (read.value === null) notFound();
  return <EditPage payload={read.value} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function EditRoute({ params }: { params: Params }) {
  return (
    <RouteStyleScope>
      {/* the Inter italic, prefetched on the editor alone where Cmd+I is likely (docs/archive/
          rounds/FEATURES.md 3.1, row `fonts.preload.italic-on-edit-only`; audit-fonts 12): a
          prefetch warms the cache at low priority without the warning a preload draws on every
          editor load whose deck draws no italic within seconds */}
      <link
        rel="prefetch"
        href={interItalicWoff2}
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      <Suspense fallback={<EditorSkeleton />}>
        <Editor params={params} />
      </Suspense>
    </RouteStyleScope>
  );
}
