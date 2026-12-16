import type { Metadata } from 'next';
import { Suspense } from 'react';
import { preload } from 'react-dom';

import { isPictureKind } from '@turboslide/viewer/model';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { AccessPage } from '../../../../page-parts/access-page';
import { deckCardPicture } from '../../../../page-parts/deck-card';
import katagamiMonoWoff2 from '../../../../components/site/fonts/katagami-mono-core.woff2';
import { DeckPage, DeckRefused } from '../../../../page-parts/deck-page';
import { firstValues, validateDeckSearch } from '../../../../page-parts/deck-search';
import type { DeckSearch } from '../../../../page-parts/deck-search';
import { loadDeckView } from '../../../../page-parts/deck-view';
import { preloadFont } from '../../../../page-parts/font-preload';
import { settle } from '../../../../page-parts/page-load';
import { deckMetadata } from '../../../../page-parts/site-metadata';

/**
 * The viewer, /deck/:deckId (SPEC 3.4, 6.1): slide, grid, book and present modes; the theme; the
 * keys; #NN and #s/<slideId> hashes; the sidebar tree, the toolbar, the hover preview layer. The
 * search params of page-parts/deck-search.ts carry the view state, so links reproduce a view. The
 * load is page-parts/deck-view.ts (the first slide in the document, the rest fetched after
 * hydration through the CDN cacheable GET); it reads `?theme` and `?p`, so those two render the
 * page again on the server and a mode change, written in place, does not.
 *
 * ?p=<token> is the published player (gslides-parity SPEC-3 6.4): the token reaches `getDeck` so
 * the record decides the read, the page carries the robots meta and every answer reached through
 * the token carries `X-Robots-Tag: noindex` (VERIFICATION-3 finding 48), and a revoked token is
 * answered 410 with "This presentation is no longer published" before any shell; the proxy runs
 * that gate and sets the header (server/published.ts; docs/REBUILD.md 4.3 item 19). A missing or
 * restricted deck is the You need access page (VERIFICATION-3 finding 53), drawn by the viewer's
 * own streamed part so the HTML carries it, with status 404 from the proxy on a document request
 * (4.3 item 20; docs/rebuild/lane-1.md).
 *
 * The page attaches a studio session only when the address carries `?agent=1`
 * (components/useStudioSession.ts `agentSessionRequested`; docs/archive/rounds/SYNC.md 3.10), so
 * a seller's show or a colleague's view costs no function request after its load. The page
 * follows no stream (VERIFICATION.md, the sync round's pass 1, F10): the document is the load's
 * revision and a seller's later edit reaches this page on a reload.
 */

type Params = Promise<{ deckId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function viewOf(params: Params, searchParams: SearchParams) {
  const [{ deckId }, raw] = await Promise.all([params, searchParams]);
  const search: DeckSearch = validateDeckSearch(firstValues(raw));
  return {
    deckId,
    search,
    read: await settle(() => loadDeckView(deckId, search.theme, search.p, true)),
  };
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { search, read } = await viewOf(params, searchParams);
  if (!read.ok) return search.p === undefined ? {} : { robots: { index: false } };
  /* the You need access page is never indexed, as Next marks a `notFound()` page */
  if (read.value === null) return { robots: { index: false } };
  const { payload } = read.value;
  return deckMetadata(
    {
      id: payload.deck.id,
      title: payload.deck.title,
      slides: payload.deck.slides.length,
      picture: deckCardPicture(payload, search.p),
    },
    search.p !== undefined,
  );
}

async function Viewer({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { deckId, read } = await viewOf(params, searchParams);
  if (!read.ok) return <DeckRefused refusal={read.refusal} />;
  /* a missing or unreadable deck: the page itself, in the HTML the proxy answers 404 with */
  if (read.value === null) return <AccessPage deckId={deckId} />;
  /* the first slide's stage-wide picture is the page's largest paint: the request leaves with the
     streamed part's first bytes at high priority (docs/rebuild/lane-6.md P1) */
  const { payload } = read.value;
  const first = payload.deck.slides[0];
  const picture = first && isPictureKind(first.kind) ? first.picture : undefined;
  const backdrop = picture && (payload.theme === 'dark' ? picture.dark : picture.light);
  if (backdrop) preload(backdrop, { as: 'image', fetchPriority: 'high' });
  return <DeckPage payload={payload} rest={read.value.rest} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function DeckRoute({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  /* the viewer's slide numbers and strip set Katagami Mono on the first screen (Kevin, 2026-10-30) */
  preloadFont(katagamiMonoWoff2);
  return (
    <RouteStyleScope>
      <Suspense fallback={null}>
        <Viewer params={params} searchParams={searchParams} />
      </Suspense>
    </RouteStyleScope>
  );
}
