import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { safeNext } from '@turboslide/chrome/auth/auth-model';

import { firstValues } from '../../../page-parts/deck-search';
import { SignInPage } from '../../../page-parts/signin-page';
import type { SignInSearch } from '../../../page-parts/signin-page';
import { withPageScope } from '../../../server/next/page-scope';
import { readSignInFacts } from '../../../server/sign-in-fns';

/**
 * /signin (docs/POLISH-2.md 4.3, C12 to C14, C18; page-parts/signin-page.tsx carries the page).
 * The server part reads the deployment's methods and the session once; a signed in visitor goes
 * where the page was asked to return (`next`), unless the address carries an error to read (a
 * failed link of a provider while signed in), a mail's link to confirm, or the merge question
 * (HR-SA#2b) waits for an answer. Never prerendered: the methods and the session belong to the
 * deployment and the request. Not indexed.
 */
export const metadata: Metadata = { title: 'Sign in, Turboslide', robots: { index: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function validateSignInSearch(search: Record<string, unknown>): SignInSearch {
  return {
    ...(typeof search.next === 'string' ? { next: search.next } : {}),
    ...(typeof search.error === 'string' ? { error: search.error } : {}),
    ...(typeof search.confirm === 'string' ? { confirm: search.confirm } : {}),
  };
}

async function SignIn({ searchParams }: { searchParams: SearchParams }) {
  const search = validateSignInSearch(firstValues(await searchParams));
  const facts = await withPageScope(() => readSignInFacts());
  const asking = facts.merge !== null && facts.merge !== undefined;
  if (facts.signedIn && !asking && search.error === undefined && search.confirm === undefined)
    redirect(safeNext(search.next));
  return <SignInPage facts={facts} search={search} />;
}

// a default export: the App Router requires one for a page (AGENTS.md, framework exception)
// eslint-disable-next-line no-restricted-syntax
export default function SignInRoute({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={null}>
      <SignIn searchParams={searchParams} />
    </Suspense>
  );
}
