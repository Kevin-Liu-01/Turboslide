'use client';

import { useState } from 'react';

import { LINK_PANEL_ATTRIBUTE } from '@turboslide/chrome/look';

import { EditorSkeleton } from '../components/EditorSkeleton';
import { useMountEffect } from '../components/useMountEffect';
import { readEditorDeck } from '../rpc/write';
import type { LinkOpened } from '../server/link-exchange';
import type { EditorDeck } from '../server/write';
import { AccessPage } from './access-page';
import { EditPage } from './edit-page';
import { LINK_GLOBAL, LINK_SHOW_ID, LINK_STAGE_ID, LINK_STORAGE_KEY } from './link-boot';
import type { FollowedLink } from './link-boot';
import { RouterLinkSlot } from './link-slot';
import { LINK_REFUSED, NOT_AVAILABLE } from './link-words';
import { RefusedPage } from './refused-page';
import { replaceAddress } from './search-writer';

import './open-page.css';

type Opened =
  | { kind: 'opening' }
  | { kind: 'deck'; payload: EditorDeck }
  | { kind: 'no-access'; deckId: string }
  | { kind: 'refused'; sentence: string };

/** The link is spent: the grant is this browser's, and the tab needs the token no more. */
function forgetLink(): void {
  Reflect.deleteProperty(window, LINK_GLOBAL);
  try {
    sessionStorage.removeItem(LINK_STORAGE_KEY);
  } catch {
    // a tab without storage kept nothing
  }
}

/**
 * Trades the link's token for this browser's own grant and the deck as the editor's page reads it,
 * in one answer. Null when the browser is on its way to another page: the show a Present link
 * opens, or the question a signed in person answers first.
 */
async function openLink(link: FollowedLink | null): Promise<Opened | null> {
  if (link === null) return { kind: 'refused', sentence: NOT_AVAILABLE };
  const answer = await fetch('/s/open', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(link),
  });
  if (answer.status >= 500) throw new Error(`the link's exchange answered ${answer.status}`);
  const opened = (await answer.json()) as LinkOpened;
  if ('refused' in opened) {
    forgetLink();
    return { kind: 'refused', sentence: opened.refused };
  }
  const { deckId, location } = opened;
  if (location !== `/edit/${deckId}`) {
    forgetLink();
    window.location.replace(location);
    return null;
  }
  const payload = opened.deck === undefined ? await readEditorDeck({ deckId }) : opened.deck;
  forgetLink();
  replaceAddress(location);
  return payload === null ? { kind: 'no-access', deckId } : { kind: 'deck', payload };
}

/**
 * The client part of the page a share link opens in (app/(slides)/open/page.tsx; docs/SPEED.md
 * "Decks shared by link"). The page's first script has taken the link out of the address and draws
 * the deck's first slide into the skeleton's stage, or over the whole page for a Present link
 * (link-boot.ts), while this part opens the deck: the server's exchange, then the deck as this
 * person may read it. The editor takes the skeleton's place and the address becomes the deck's. A
 * failed read is the route group's error page, whose Reload opens the link again.
 */
export function OpenPage() {
  const [opened, setOpened] = useState<Opened>({ kind: 'opening' });
  const [failure, setFailure] = useState<unknown>(null);
  useMountEffect(() => {
    let live = true;
    const link = (Reflect.get(window, LINK_GLOBAL) ?? null) as FollowedLink | null;
    openLink(link).then(
      (next) => {
        if (live && next !== null) setOpened(next);
      },
      (error: unknown) => {
        if (live) setFailure(error instanceof Error ? error : new Error(String(error)));
      },
    );
    return () => {
      live = false;
      /* the next editor of this tab opens as the person's own look says */
      document.documentElement.removeAttribute(LINK_PANEL_ATTRIBUTE);
    };
  });
  if (failure !== null) throw failure;
  switch (opened.kind) {
    case 'opening':
      return (
        <>
          <EditorSkeleton stage={<LinkBox id={LINK_STAGE_ID} />} />
          <LinkBox id={LINK_SHOW_ID} />
        </>
      );
    case 'deck':
      return <EditPage payload={opened.payload} />;
    case 'no-access':
      return <AccessPage deckId={opened.deckId} />;
    case 'refused':
      return (
        <RefusedPage
          heading={LINK_REFUSED}
          sentence={opened.sentence}
          linkComponent={RouterLinkSlot}
        >
          <RouterLinkSlot to="/decks" className="pt-ib is-solid" data-control="refused.decks">
            Your Presentations
          </RouterLinkSlot>
        </RefusedPage>
      );
  }
}

/** A box the first script fills, often before React reads the page; React leaves its content alone. */
function LinkBox({ id }: { id: string }) {
  return <div id={id} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: '' }} />;
}
