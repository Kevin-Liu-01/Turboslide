'use client';

import { useMemo } from 'react';

import { REFUSALS } from '@turboslide/chrome/menus/strings';
import type { ShellMode } from '@turboslide/chrome/shell-data';

import { DeckViewer } from '../components/DeckViewer';
import { refusalSentence } from '../editor/refusal';
import type { DeckPayload, GetDeckInput } from '../server/decks';
import { isNoLongerPublished, validateDeckSearch } from './deck-search';
import { DeckStrip } from './deck-strip';
import { useDeckId, useSearch } from './navigation';
import type { LoadRefusal } from './page-load';
import { RouteRefused } from './refused-page';
import { REFUSED_PAGE, isAddressRefusal } from './refused-words';
import { useSearchWriter } from './search-writer';

import './deck-page.css';

/** The viewer's search params, read in the browser so a mode change writes them in place. */
function useDeckSearch() {
  const params = useSearch();
  return useMemo(() => validateDeckSearch(Object.fromEntries(params)), [params]);
}

/**
 * The viewer page's client part (formerly `DeckPage` of routes/deck.$deckId.tsx): the shell over
 * the first slide's payload, the mode written into the address in place, and the deck strip.
 */
export function DeckPage({ payload, rest }: { payload: DeckPayload; rest: GetDeckInput | null }) {
  const search = useDeckSearch();
  const writeSearch = useSearchWriter();
  const onModeChange = (mode: ShellMode) => {
    writeSearch({ mode: mode === 'slide' ? undefined : mode });
  };
  /* the viewer's root (deck-page.css): every rule of the restyle names it, so /embed, which
     renders the same DeckViewer, and the editor, which shares the shell's components, draw as
     before; the strip is its last child, after the shell it reads */
  return (
    <div className="ts-deckview">
      <DeckViewer
        payload={payload}
        rest={rest}
        mode={search.mode}
        theme={search.theme}
        present={search.present === 1}
        agent={search.agent === 1}
        onModeChange={onModeChange}
      />
      <DeckStrip deck={payload.deck} />
    </div>
  );
}

/** The framed viewer's client part (/embed): the same shell with the embed protocol on. */
export function EmbedPage({ payload, rest }: { payload: DeckPayload; rest: GetDeckInput | null }) {
  const search = useDeckSearch();
  return (
    <DeckViewer
      payload={payload}
      rest={rest}
      mode={search.mode}
      theme={search.theme}
      agent={search.agent === 1}
      embed
    />
  );
}

/**
 * The load's refusal: the unpublished player, or the plain error. The sentence is
 * `refusalSentence`'s (editor/refusal.ts; the focus round, cycle 3 fix round, VERIFICATION
 * C3-F3): a store error reaches here with the store's own words, and the page shows the product's.
 */
export function DeckRefused({ refusal }: { refusal: LoadRefusal }) {
  const deckId = useDeckId();
  const gone = isNoLongerPublished(refusal);
  /* an address whose id is not a slug names no presentation: the product's refused page says so
     with Your Presentations, where this page showed the store's sentence alone (the Round 1
     follow-up, lane C item 3) */
  if (!gone && isAddressRefusal(refusal, deckId))
    return (
      <RouteRefused
        error={refusal}
        loaderHeading={REFUSED_PAGE.notOpened}
        renderHeading={REFUSED_PAGE.notOpened}
      />
    );
  return (
    <main className="ts-home ts-access-page">
      <h1>{gone ? REFUSALS.noLongerPublished : 'This presentation didn’t open'}</h1>
      {gone ? null : <p>{refusalSentence(refusal)}</p>}
    </main>
  );
}
