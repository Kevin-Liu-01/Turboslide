import type { SignInFacts } from '../components/home/sign-in-facts';
import { getRequest, setResponseHeader } from './next/request-scope';
import { createServerFn } from './next/server-fn';

/**
 * The two server functions of the pages' sign in, moved out of components/home/sign-in.tsx
 * (docs/REBUILD.md 4.3 item 1): a component module no longer defines a server function, so the
 * browser calls them through the stubs of rpc/sign-in-fns.ts at `/api/s/signInFns.<name>`, and a
 * page's server component calls `readSignInFacts` here directly.
 */

/**
 * The deployment's methods and whether the request is signed in, for a loader
 * (server/auth/sign-in-facts.ts reads them). The reading's import is inside the handler, the way
 * server/decks.ts imports the runtime, so a module that imports this one carries none of it.
 */
export const readSignInFacts = createServerFn({
  name: 'signInFns.readSignInFacts',
  method: 'GET',
}).handler(async (): Promise<SignInFacts> => {
  const { signInFactsOf } = await import('./auth/sign-in-facts');
  return signInFactsOf(getRequest());
});

/**
 * The answer to the merge question on /signin (HR-SA#2b): Add Them links this browser's anonymous
 * id to the account; Keep Them Separate sets the cookie that keeps the browser from being asked
 * again. A server function, so the request chain's CSRF check covers it (server/next/route.ts).
 */
export const answerSignInMerge = createServerFn({
  name: 'signInFns.answerSignInMerge',
  method: 'POST',
})
  .validator((input: { add: boolean }): { add: boolean } => ({ add: input.add === true }))
  .handler(async ({ data }): Promise<{ linked: boolean }> => {
    const { answerMerge, identityRuntime } = await import('./auth/identity');
    const answer = await answerMerge(identityRuntime(), getRequest(), data.add);
    if (answer?.setCookie !== undefined) setResponseHeader('set-cookie', answer.setCookie);
    return { linked: answer?.linked ?? false };
  });
