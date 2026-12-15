import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { EmbedPage } from '../../../../page-parts/deck-page';
import { firstValues, validateDeckSearch } from '../../../../page-parts/deck-search';
import { loadDeckView } from '../../../../page-parts/deck-view';
import { settle } from '../../../../page-parts/page-load';

/**
 * The framed viewer for Prototemplate's /deck iframe (SPEC 3.4, 5.3): the same shell as
 * /deck/:deckId with the embed protocol on. The frame writes #NN, posts
 * { type: 'gt-deck-slide', n } to its parent on every move and applies { type: 'gt-theme', theme }
 * from the page around it (DeckFrame.tsx). ?p=<token> is the published embed (gslides-parity
 * SPEC-3 6.4): the token reaches `getDeck`, the answer carries noindex, and a revoked token is the
 * 410 page the proxy answers (server/published.ts; hotfix B request R1). The load is the viewer's
 * (page-parts/deck-view.ts). A missing or restricted deck falls to the root's Not found page: the
 * You need access form belongs to a top level document, not to a frame another page embeds. A
 * frame attaches a studio session only when its address carries `?agent=1`, as /deck does.
 */

type Params = Promise<{ deckId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function viewOf(params: Params, searchParams: SearchParams) {
  const [{ deckId }, raw] = await Promise.all([params, searchParams]);
  const search = validateDeckSearch(firstValues(raw));
  return {
    search,
    read: await settle(
      async () => (await loadDeckView(deckId, search.theme, search.p, false)) ?? notFound(),
    ),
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
  return {
    title: read.ok ? read.value.payload.deck.title : 'Turboslide',
    ...(search.p === undefined ? {} : { robots: { index: false } }),
  };
}

async function Embed({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { read } = await viewOf(params, searchParams);
  /* the frame has no page of its own for a refusal: the error boundary draws the product's page */
  if (!read.ok) throw Object.assign(new Error(read.refusal.message), read.refusal);
  return <EmbedPage payload={read.value.payload} rest={read.value.rest} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function EmbedRoute({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <RouteStyleScope>
      <Suspense fallback={null}>
        <Embed params={params} searchParams={searchParams} />
      </Suspense>
    </RouteStyleScope>
  );
}
