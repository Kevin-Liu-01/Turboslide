'use client';

import { AccessPage } from '../../../../page-parts/access-page';
import { useDeckId } from '../../../../page-parts/navigation';

// The You need access page for a deck the caller may not read or that does not exist (./page.tsx).
// eslint-disable-next-line no-restricted-syntax
export default function PresentMissing() {
  const deckId = useDeckId();
  return <AccessPage deckId={deckId} />;
}
