import type { ActionId } from '@turboslide/schema/actions';
import { isActionId } from '@turboslide/schema/actions';

import type * as S from '../server/agent-actions';
import type { RunDeckActionAnswer, RunDeckActionInput } from '../server/agent-actions';
import { rpcFn } from './call';

/**
 * The browser side of server/agent-actions.ts (docs/REBUILD.md 4.3 item 1): the lists of window
 * actions the editor hands to the server and the `runDeckAction` wrappers, moved here with their
 * bodies unchanged, over the stub that calls `/api/s/agentActions.runDeckAction`. The server
 * module imports the lists back for its own composition (`SERVER_SIDE_WINDOW_ACTIONS`,
 * `DRAFT_CREATING_ACTIONS`). The boundary is JSON text, as server/write.ts explains.
 */

const runDeckActionFn = rpcFn<typeof S.runDeckActionFn>('agentActions.runDeckAction', 'POST');

/**
 * Round three (gslides-parity SPEC-3 11.3; MILESTONES-3 "The seams every builder types against"):
 * the comment ids except `comment.link` (which builds a URL in the page), the notification,
 * activity, share, publish, account and admin ids, the presence read, `sync.status`, and the
 * three server side picture writes. Every one needs the store, the identity records or Node
 * (sharp, the capture browser), so its window handler runs through runDeckAction; the dispatcher
 * answers NotImplementedError (501) for an id whose handler has not landed.
 */
export const SERVER_SIDE_WINDOW_ACTIONS_GS3 = [
  'presence.list',
  'sync.status',
  'comment.add',
  'comment.reply',
  'comment.edit',
  'comment.delete',
  'comment.resolve',
  'comment.reopen',
  'comment.assign',
  'comment.done',
  'comment.react',
  'comment.list',
  'comment.get',
  'notification.list',
  'notification.markRead',
  'notification.settings',
  'activity.list',
  'version.diff',
  'share.get',
  'share.setGeneralAccess',
  'share.createLink',
  'share.revokeLink',
  'share.rotateLink',
  'share.stop',
  'share.invite',
  'share.setRole',
  'share.remove',
  'share.setExpiry',
  'share.settings',
  'share.requestAccess',
  'share.listRequests',
  'share.respond',
  'share.transferOwnership',
  'share.acceptOwnership',
  'share.declineOwnership',
  'share.claim',
  'share.emailCollaborators',
  'deck.publish',
  'deck.unpublish',
  'account.decks',
  'account.tokens.create',
  'account.tokens.list',
  'account.tokens.revoke',
  'account.me',
  'account.setName',
  'account.setAvatar',
  'account.sessions',
  'account.signOut',
  'account.forget',
  'admin.assignOwner',
  'admin.flag',
  'picture.materialize',
  'slide.setBackgroundPicture',
  'slide.setBackgroundMaterial',
] as const satisfies readonly ActionId[];

/**
 * The product round (docs/archive/rounds/PRODUCT.md 4.3; build/b5b.md R3): the template ids. A template is a
 * folder under the collection's decks/templates, so every one of them needs the store and runs
 * through runDeckAction; the studio dispatcher registers them over the collection (actions.ts
 * registerTemplateActions), the three deckless writes refusing an agent token without the admin
 * scope.
 */
export const SERVER_SIDE_WINDOW_ACTIONS_P1 = [
  'template.list',
  'template.slides',
  'template.create',
  'template.update',
  'template.rename',
  'template.delete',
  'template.setDefault',
] as const satisfies readonly ActionId[];

/**
 * The features round, ship one (docs/archive/rounds/FEATURES.md 4.11; build/b6.md R3): the logo picker's read
 * and its two writes. `logo.search` reads the server's index (the store's `system/logo-index.json`),
 * `logo.insert` fetches, sanitizes and rasterizes a mark with sharp and writes the asset, and
 * `logo.refresh` is the index route as an action; every one needs Node and the store, so the
 * window handler runs through runDeckAction. Written as strings and filtered through `isActionId`
 * (the pattern of `SERVER_SIDE_WINDOW_ACTIONS_PENDING`), so this file typechecks and answers on a
 * tree where B6's three entries in `packages/schema/src/actions.ts` are not merged yet; once they
 * are, the filter keeps all three and `agent-actions.test.ts` reads them on both lists.
 */
export const SERVER_SIDE_WINDOW_ACTIONS_F1_IDS = [
  'logo.search',
  'logo.insert',
  'logo.refresh',
] as const;
export const SERVER_SIDE_WINDOW_ACTIONS_F1: ReadonlyArray<ActionId> = (
  SERVER_SIDE_WINDOW_ACTIONS_F1_IDS as readonly string[]
).filter(isActionId);

/**
 * The features round, ship two (docs/archive/rounds/FEATURES.md 5.5, 5.8; B5's handlers, B7's registration): the
 * shader library's ids. `shader.list` reads the catalog with its thumbnails and control ranges,
 * `shader.insert` and `shader.set` write the block through the materials package (the page's
 * dispatcher carries no materials handler), `shader.frame` is the client capture's write (the
 * file to the store, the block's `/asset` and the superseded frame in one revision, server/
 * shader-frames.ts), `shader.capture` is the hosted Chromium capture, `shader.render` answers PNG
 * bytes for an agent, and `slide.setBackgroundShader` is the kit's background slot (P1). Every
 * one needs Node or the store, so the window handler runs through runDeckAction. Written as
 * strings and filtered through `isActionId`, the pattern of `SERVER_SIDE_WINDOW_ACTIONS_F1`, so
 * this file typechecks and answers on a tree where B5's entries in `packages/schema/src/actions.ts`
 * are not merged yet; `agent-actions.test.ts` reads them on both lists once they are.
 */
export const SERVER_SIDE_WINDOW_ACTIONS_F2_IDS = [
  'shader.list',
  'shader.insert',
  'shader.set',
  'shader.frame',
  'shader.capture',
  'shader.render',
  'slide.setBackgroundShader',
] as const;
export const SERVER_SIDE_WINDOW_ACTIONS_F2: ReadonlyArray<ActionId> = (
  SERVER_SIDE_WINDOW_ACTIONS_F2_IDS as readonly string[]
).filter(isActionId);

/** Runs one of the server-side window actions over a deck and returns the action's output. */
export async function runDeckAction(input: RunDeckActionInput): Promise<unknown> {
  return (await runDeckActionDetailed(input)).output;
}

/**
 * The same call with the fact that it created the deck: the editor's asset handlers on a /new
 * draft attach the room and move the address on `created`, as the first `writeDeck` does.
 */
export async function runDeckActionDetailed(
  input: RunDeckActionInput,
): Promise<RunDeckActionAnswer> {
  const parsed = JSON.parse(await runDeckActionFn({ data: JSON.stringify(input) })) as unknown;
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'output' in parsed &&
    'created' in parsed &&
    typeof (parsed as { created: unknown }).created === 'boolean'
  ) {
    return parsed as RunDeckActionAnswer;
  }
  return { output: parsed, created: false };
}
