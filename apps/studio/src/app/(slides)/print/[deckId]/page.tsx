import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { firstValues } from '../../../../page-parts/deck-search';
import { settle } from '../../../../page-parts/page-load';
import { readPrintDeck } from '../../../../page-parts/print-load';
import { PrintPage } from '../../../../page-parts/print-page';
import { validatePrintSearch } from '../../../../page-parts/print-search';
import { RouteRefused } from '../../../../page-parts/refused-page';
import { REFUSED_PAGE } from '../../../../page-parts/refused-words';

/**
 * Print settings and preview, /print/:deckId (gslides-parity SPEC 6.8): the deck one sheet per
 * page with Google's toolbar (page-parts/print-page.tsx). The read is page-parts/print-load.ts;
 * it depends on `?theme` alone, so the layout and the skipped toggle change nothing on the
 * server. A missing or restricted deck is the You need access page (./not-found.tsx;
 * VERIFICATION-3 finding 53, applied to print at round four merge 2), a refusal that stands is
 * the product's page with Reload (docs/archive/rounds/POLISH.md item 83). `noindex`.
 */

type Params = Promise<{ deckId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function printOf(params: Params, searchParams: SearchParams) {
  const [{ deckId }, raw] = await Promise.all([params, searchParams]);
  const { theme } = validatePrintSearch(firstValues(raw));
  return { deckId, read: await settle(() => readPrintDeck(deckId, theme)) };
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const { read } = await printOf(params, searchParams);
  const payload = read.ok ? read.value : null;
  return {
    title: payload ? `${payload.deck.title}, print, Turboslide` : 'Print, Turboslide',
    robots: { index: false },
  };
}

async function Print({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const { deckId, read } = await printOf(params, searchParams);
  if (!read.ok)
    return (
      <RouteRefused
        error={read.refusal}
        loaderHeading={REFUSED_PAGE.notOpened}
        renderHeading={REFUSED_PAGE.notOpened}
      />
    );
  if (read.value === null) notFound();
  return <PrintPage payload={read.value} deckId={deckId} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function PrintRoute({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <RouteStyleScope>
      <Suspense fallback={null}>
        <Print params={params} searchParams={searchParams} />
      </Suspense>
    </RouteStyleScope>
  );
}
