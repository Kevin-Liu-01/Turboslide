'use client';

import { AuthPage } from '@turboslide/chrome/auth/AuthPage';
import {
  confirmState,
  errorState,
  mergeState,
  safeNext,
  signInHref,
} from '@turboslide/chrome/auth/auth-model';

import { MoodFigure } from '../components/home/MoodFigure';
import { methodsOf, pageActions } from '../components/home/sign-in-auth';
import type { SignInFacts } from '../components/home/sign-in-facts';
import { RouterLinkSlot } from './link-slot';
import { useSearchWriter } from './search-writer';

/**
 * /signin (docs/POLISH-2.md 4.3, C12 to C14, C18): the auth plate's page host. Sign In on /home,
 * /decks and You need access is a plain link here with the page to return to (`next`), so the
 * page is a document navigation and renders on the server: the server part
 * (app/(chrome)/signin/page.tsx) reads the deployment's methods and the session once
 * (`readSignInFacts`, the one function a view runs), a signed in visitor is sent to `next`, and `error` (the code better-auth or Google sent back through
 * `errorCallbackURL`) draws its sentence with Try Again, which returns to the methods with the
 * same `next`. Never prerendered: the methods and the session belong to the deployment and the
 * request. Every social and magic link call names `/signin?next=<next>` as its error address, so
 * Cancel at Google and a used link come back here (C14). A mail's link opened in a browser that did
 * not ask for it lands here with `confirm` (the link's token, HR-SA#2a): the page asks for the
 * code the asking browser shows, and a signed in visitor is asked as well.
 */
export type SignInSearch = { next?: string; error?: string; confirm?: string };

/** The page's client part over the facts and the search the server part read. */
export function SignInPage({ facts, search }: { facts: SignInFacts; search: SignInSearch }) {
  const writeSearch = useSearchWriter();
  const next = safeNext(search.next);
  const methods = methodsOf(facts);
  const initial = errorState(search.error) ??
    mergeState(facts.merge) ??
    confirmState(search.confirm) ?? { step: 'methods' as const };
  return (
    <AuthPage
      methods={methods}
      actions={pageActions(methods, next)}
      initial={initial}
      control="page.signIn"
      linkComponent={RouterLinkSlot}
      figure={<MoodFigure size="page" control="signin.figure" />}
      /* a document navigation, so the page it lands on reads the new session on the server */
      /* a code that signed in comes back here, so the merge question is asked before `next` */
      onSignedIn={() => window.location.assign(initial.step === 'merge' ? next : signInHref(next))}
      /* Try Again drops `error` and `confirm` from the address in place, without asking the
         server again */
      onTryAgain={() => writeSearch({ error: undefined, confirm: undefined })}
    />
  );
}
