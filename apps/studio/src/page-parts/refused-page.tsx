'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { startTransition, useEffect } from 'react';

import type { LinkComponent } from '@turboslide/chrome/editor-shell';
import { tipProps } from '@turboslide/chrome/Tooltip';

import { PageFrame } from '../components/home/PageFrame';
import { refusalSentence } from '../editor/refusal';
import { reportRouteError } from '../report-errors';
import { RouterLinkSlot } from './link-slot';
import type { LoadRefusal } from './page-load';
import { REFUSED_PAGE, isAddressRefusal } from './refused-words';

export { REFUSED_PAGE, isAddressRefusal };

/**
 * The product's error page, the `error.tsx` of each route group: a heading that names what the
 * reader lost, one sentence and two buttons, Reload and Your Presentations, in the page frame.
 * Reload is `router.refresh()` with the boundary's `reset()` in one transition, so the page draws
 * in place without a document reload. An error the server rendered (it carries Next's `digest`)
 * means the page could not be opened; an error the browser threw while the page stood means it has
 * stopped. The sentence is `refusalSentence`'s (editor/refusal.ts). An address whose deck id is
 * not a slug names no presentation: the page says so and draws no Reload, since the same address
 * refuses the same way.
 */
/**
 * The page's fixed part: the frame with the lockup, the heading, the sentence and the Reload
 * button when a read again can help, with the caller's other actions after it. It reads no
 * router unless the caller hands it the router's link, so a test renders it alone.
 */
export function RefusedPage({
  heading,
  sentence,
  onReload,
  children,
  linkComponent,
}: {
  heading: string;
  sentence: string;
  /** Reload's handler; without it the page draws no Reload (an address that names no presentation) */
  onReload?: () => void;
  children?: ReactNode;
  /** the router's link for the lockup; plain anchors without it (a test renders the page alone) */
  linkComponent?: LinkComponent;
}) {
  return (
    <PageFrame
      className="ts-notfound ts-refused"
      control="refused"
      {...(linkComponent === undefined ? {} : { linkComponent })}
    >
      <h1 className="ts-page-title">{heading}</h1>
      <p className="ts-page-sentence">{sentence}</p>
      <div className="ts-page-actions ts-notfound-actions">
        {onReload === undefined ? null : (
          <button
            type="button"
            className="pt-ib is-solid"
            data-control="refused.reload"
            onClick={onReload}
            {...tipProps({ name: REFUSED_PAGE.reload, doc: REFUSED_PAGE.reloadDoc })}
          >
            {REFUSED_PAGE.reload}
          </button>
        )}
        {children}
      </div>
    </PageFrame>
  );
}

/** What an `error.tsx` boundary hands its page (Next's error file convention). */
export type BoundaryError = Error & { digest?: string };

/** The props Next gives an `error.tsx` component. */
export type ErrorPageProps = { error: BoundaryError; reset: () => void };

/**
 * The error component of a route: the page over the router, with the heading chosen by how the
 * error arrived (the module comment) and the Your Presentations link beside Reload.
 */
export function RouteRefused({
  error,
  reset,
  loaderHeading,
  renderHeading,
}: {
  /**
   * the boundary's error, or a load's refusal a server part handed over as data
   * (page-load.ts `settle`), which carries its message where a boundary's server error does not
   */
  error: BoundaryError | LoadRefusal;
  /** the boundary's reset, run with the refresh; absent for a refusal a server part rendered */
  reset?: () => void;
  /** the heading when the server's render refused and nothing of the route was drawn */
  loaderHeading: string;
  /** the heading when the route's component threw while it stood */
  renderHeading: string;
}) {
  const router = useRouter();
  const params = useParams<{ deckId?: string }>();
  const address = isAddressRefusal(error, params?.deckId);
  /* a load's refusal, or a boundary's error the server rendered (it carries Next's digest) */
  const fromServer = !(error instanceof Error) || typeof error.digest === 'string';
  useEffect(() => {
    reportRouteError(error);
  }, [error]);
  const onReload = (): void => {
    startTransition(() => {
      router.refresh();
      reset?.();
    });
  };
  return (
    <RefusedPage
      heading={address ? REFUSED_PAGE.notAnAddress : fromServer ? loaderHeading : renderHeading}
      sentence={address ? REFUSED_PAGE.addressSentence : refusalSentence(error)}
      {...(address ? {} : { onReload })}
      linkComponent={RouterLinkSlot}
    >
      <Link
        href="/decks"
        className={address ? 'pt-ib is-solid' : 'pt-ib is-soft'}
        data-control="refused.decks"
        {...tipProps({ name: REFUSED_PAGE.decks, doc: REFUSED_PAGE.decksDoc })}
      >
        {REFUSED_PAGE.decks}
      </Link>
    </RefusedPage>
  );
}

/** The `error.tsx` of each route group: every route without a page of its own. */
export function PageRefused({ error, reset }: ErrorPageProps) {
  return (
    <RouteRefused
      error={error}
      reset={reset}
      loaderHeading={REFUSED_PAGE.pageNotShown}
      renderHeading={REFUSED_PAGE.pageNotShown}
    />
  );
}
