'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { parseAuthor } from '@turboslide/schema/mutations';

import { EditorSkeleton } from '../components/EditorSkeleton';
import { useMountEffect } from '../components/useMountEffect';
import { EditorRoot } from '../editor/EditorRoot';
import { DECK_CREATED_EVENT, readDraftBase, readOwnIdentity } from '../rpc/write';
import type { DeckCreatedDetail, DraftBase, EditorDeck, EditorIdentity } from '../server/write';
import { useEditSearch, useEditSearchWriter } from './edit-page';
import { draftPayload } from './new-draft';
import { replaceAddress } from './search-writer';

/** The author of a browser session when ?author= is absent (editor/EditorRoot.tsx DEFAULT_AUTHOR). */
const DEFAULT_AUTHOR = 'studio';

/** The address of the saved deck, keeping the search and hash the draft carried. */
function editAddress(deckId: string): string {
  return `/edit/${encodeURIComponent(deckId)}${window.location.search}${window.location.hash}`;
}

/**
 * The fresh presentation's client part (app/(slides)/new/page.tsx; docs/rebuild/lane-1.md, "The
 * fresh presentation from the cache"). The document is the same for every visit, so the CDN
 * serves it whole and no function stands between a visit and the editor: the skeleton paints
 * with the document, the part every visitor shares arrives from the CDN on the request the
 * document preloaded at its first byte (`readDraftBase`), the browser names and stamps the draft
 * (new-draft.ts `draftPayload`), and the editor mounts. The caller's own identity is read apart
 * (`readOwnIdentity`) and the editor takes it when it lands (editor/controller.tsx
 * `adoptIdentity`): the own chip, the account menu and the name prompt read the person from then
 * on. A failed read of the shared part is the route's error page.
 */
export function NewPage() {
  const [base, setBase] = useState<DraftBase | null>(null);
  const [identity, setIdentity] = useState<EditorIdentity | undefined>(undefined);
  const [failure, setFailure] = useState<Error | null>(null);
  useMountEffect(() => {
    let live = true;
    readDraftBase().then(
      (answer) => {
        if (live) setBase(answer);
      },
      (error: unknown) => {
        if (live) setFailure(error instanceof Error ? error : new Error(String(error)));
      },
    );
    /* a refused identity read leaves the draft on the page's default author, as an editor with
       no identity in its payload draws it; the first write still saves under the cookie's
       principal, which the server reads itself */
    readOwnIdentity().then(
      (answer) => {
        if (live) setIdentity(answer);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  });
  /* one draft per mounted page: the id and the stamps are made once, when the shared part lands */
  const draft = useMemo(() => (base === null ? null : draftPayload(base)), [base]);
  const payload = useMemo(
    () => (draft === null || identity === undefined ? draft : { ...draft, identity }),
    [draft, identity],
  );
  if (failure !== null) throw failure;
  if (payload === null) return <EditorSkeleton frames={1} />;
  return <NewEditor payload={payload} />;
}

/**
 * The editor on the draft. When the draft's first write creates the deck (`DECK_CREATED_EVENT`),
 * the address moves to /edit/<id> through `history.replaceState`, which Next keeps in step with
 * `usePathname` without rendering another route: the same `EditorRoot` and the same
 * `createEditHistory()` stay mounted, so the first commit's entry stays in the history and Cmd+Z
 * restores the empty heading (gslides-parity SPEC-2 8.6, 0.29; VERIFICATION finding 4). A later
 * search change writes onto the pinned address (edit-page.tsx `useEditSearchWriter` reads the
 * pathname), so the old router's hash guard and its re-pin are gone with it (hotfix 2 cause A4).
 */
function NewEditor({ payload }: { payload: EditorDeck }) {
  const router = useRouter();
  const search = useEditSearch();
  const onSearch = useEditSearchWriter();
  const author = useMemo(() => parseAuthor(search.author ?? DEFAULT_AUTHOR), [search.author]);

  useMountEffect(() => {
    const onCreated = (event: Event) => {
      const detail = (event as CustomEvent<DeckCreatedDetail>).detail;
      if (detail.deckId !== payload.deckId) return;
      // the same document, saved: the address follows without a reload (SPEC 6.1) and without a
      // route change, so the editor and its undo history stay (SPEC-2 8.6)
      replaceAddress(editAddress(detail.deckId));
    };
    window.addEventListener(DECK_CREATED_EVENT, onCreated);
    return () => window.removeEventListener(DECK_CREATED_EVENT, onCreated);
  });

  const onDeckCreated = (deckId: string) => {
    router.push(`/edit/${encodeURIComponent(deckId)}`);
  };

  return (
    <EditorRoot
      key={payload.deckId}
      payload={payload}
      search={search}
      author={author}
      onSearch={onSearch}
      onDeckCreated={onDeckCreated}
    />
  );
}
