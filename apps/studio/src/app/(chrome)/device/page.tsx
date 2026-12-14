import type { Metadata } from 'next';
import { Suspense } from 'react';

import { cleanDeviceCode } from '@turboslide/chrome/auth/auth-model';

import { firstValues } from '../../../page-parts/deck-search';
import { readDeviceFacts } from '../../../page-parts/device-load';
import { DevicePage } from '../../../page-parts/device-page';

/**
 * /device (gslides-parity SPEC-3 7.7; page-parts/device-page.tsx carries the page): the
 * verification page of `turboslide login`. The server part reads the methods, the session and the
 * code's request (page-parts/device-load.ts) for `?user_code=`. Not indexed.
 */
export const metadata: Metadata = {
  title: 'Connect the command line, Turboslide',
  robots: { index: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Device({ searchParams }: { searchParams: SearchParams }) {
  const raw = firstValues(await searchParams).user_code;
  const code = typeof raw === 'string' ? cleanDeviceCode(raw) : '';
  return <DevicePage facts={await readDeviceFacts(code)} code={code} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function DeviceRoute({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={null}>
      <Device searchParams={searchParams} />
    </Suspense>
  );
}
