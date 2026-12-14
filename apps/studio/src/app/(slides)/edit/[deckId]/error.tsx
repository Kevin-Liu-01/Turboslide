'use client';

import { REFUSED_PAGE, RouteRefused } from '../../../../page-parts/refused-page';
import type { ErrorPageProps } from '../../../../page-parts/refused-page';

/**
 * The route's refusal (C3-F3): an error while the server read the deck could not open the
 * presentation; an error the browser threw while the editor stood has stopped it. Reload renders
 * the page again in place (RouteRefused).
 */
// eslint-disable-next-line no-restricted-syntax
export default function EditRefused({ error, reset }: ErrorPageProps) {
  return (
    <RouteRefused
      error={error}
      reset={reset}
      loaderHeading={REFUSED_PAGE.notOpened}
      renderHeading={REFUSED_PAGE.editorStopped}
    />
  );
}
