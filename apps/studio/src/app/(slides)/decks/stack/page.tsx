import type { Metadata } from 'next';

import { RouteStyleScope } from '../../../../components/RouteStyleScope';
import { HomePage } from '../../../../page-parts/decks-page';
import { readHome } from '../../../../server/next/home-facts';
import type { HomeSearchParams } from '../../../../server/next/home-facts';

/**
 * The deck list as piles that fan out their slides, /decks/stack (docs/redesign/WASH.md 6): the
 * same page as /decks over the same facts, with its shape fixed by the address.
 */
export const metadata: Metadata = { title: 'Stack, Turboslide' };

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
export default function StackRoute({ searchParams }: { searchParams: HomeSearchParams }) {
  return (
    <RouteStyleScope>
      <HomePage facts={readHome(searchParams)} stack />
    </RouteStyleScope>
  );
}
