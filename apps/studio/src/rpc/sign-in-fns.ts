import type * as S from '../server/sign-in-fns';
import { rpcFn } from './call';

/**
 * The browser side of server/sign-in-fns.ts (docs/REBUILD.md 4.3 item 1): the stubs of the pages'
 * sign in facts and of the merge answer on /signin, which call `/api/s/signInFns.<name>`.
 */
export const readSignInFacts = rpcFn<typeof S.readSignInFacts>('signInFns.readSignInFacts', 'GET');
export const answerSignInMerge = rpcFn<typeof S.answerSignInMerge>(
  'signInFns.answerSignInMerge',
  'POST',
);
