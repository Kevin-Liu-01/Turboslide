import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';

import { PresenterSkeleton } from '../../../../components/PresenterSkeleton';
import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { firstValues } from '../../../../page-parts/deck-search';
import { loadEditorDeck } from '../../../../page-parts/editor-load';
import { settle } from '../../../../page-parts/page-load';
import { PresentPage } from '../../../../page-parts/present-page';
import { validatePresentSearch } from '../../../../page-parts/present-search';
import { RouteRefused } from '../../../../page-parts/refused-page';
import { REFUSED_PAGE } from '../../../../page-parts/refused-words';

// Presenter view, /present/:deckId (gslides-parity SPEC 9.3; MILESTONES B6 item 3;
// docs/spec/SPEC.md 6.10): the second window of a show. The page reads the document itself (the
// editor's read, page-parts/editor-load.ts, so the speaker notes and the skip flags are here,
// which the audience payload of /deck leaves out on purpose) and hands it to
// components/PresenterPage.tsx, which renders the unskipped slides once for the console's live
// frames and syncs with the slideshow window. `?screen=1`, the address docs/spec/SPEC.md 6.10
// gave the audience form, redirects to /deck/:id?present=1, which stays the shareable present
// link; the proxy answers it before any shell, and the page repeats it for a client navigation.
//
// The prerendered shell is the console's skeleton (SPEC-3 9.2 P1), so the popup paints the
// console's grid at first byte and the console streams in over it with no `readEditorDeck` round
// trip (SPEC-4 0.34, 0.36, the old route's `ssr: 'data-only'`). A missing or restricted deck is
// the You need access page (./not-found.tsx; VERIFICATION-3 finding 53, the round four ruling 3).
//
// `?agent=1` (docs/archive/rounds/SYNC.md 3.10): the console attaches a studio session only when
// its address carries the flag, as /deck does, so a presenter's own window costs no function
// request after its load; the audience window follows the console over the BroadcastChannel
// either way.

type Params = Promise<{ deckId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { deckId } = await params;
  const read = await settle(() => loadEditorDeck(deckId));
  const payload = read.ok ? read.value : null;
  return {
    title: payload
      ? `${payload.document.deck.title}, Presenter view, Turboslide`
      : 'Presenter view, Turboslide',
    // a presenter window is never indexed (SPEC 7.9 item 5 lists the route as new)
    robots: { index: false },
  };
}

async function Presenter({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ deckId }, raw] = await Promise.all([params, searchParams]);
  const search = validatePresentSearch(firstValues(raw));
  if (search.screen === 1)
    redirect(
      `/deck/${encodeURIComponent(deckId)}?present=1${search.agent === 1 ? '&agent=1' : ''}`,
    );
  const read = await settle(() => loadEditorDeck(deckId));
  if (!read.ok)
    return (
      <RouteRefused
        error={read.refusal}
        loaderHeading={REFUSED_PAGE.notOpened}
        renderHeading={REFUSED_PAGE.notOpened}
      />
    );
  if (read.value === null) notFound();
  return <PresentPage payload={read.value} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function PresentRoute({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <RouteStyleScope>
      <Suspense fallback={<PresenterSkeleton />}>
        <Presenter params={params} searchParams={searchParams} />
      </Suspense>
    </RouteStyleScope>
  );
}
