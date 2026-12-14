import type { SessionCommand, StudioSession } from '@turboslide/agent/http/sessions';

import type * as S from '../server/sessions';
import type { AnswerSessionInput, AttachSessionInput, PollSessionInput } from '../server/sessions';
import { rpcFn } from './call';

/**
 * The browser side of server/sessions.ts (docs/REBUILD.md 4.3 item 1): the attach, poll, answer
 * and detach wrappers components/useStudioSession.ts calls, moved here with their bodies
 * unchanged, over stubs that call the server functions at `/api/s/sessions.<name>`. The boundary
 * stays JSON text, as server/write.ts explains.
 */

const attachFn = rpcFn<typeof S.attachFn>('sessions.attach', 'POST');
const pollFn = rpcFn<typeof S.pollFn>('sessions.poll', 'POST');
const answerFn = rpcFn<typeof S.answerFn>('sessions.answer', 'POST');
const detachFn = rpcFn<typeof S.detachFn>('sessions.detach', 'POST');

/** Attaches (or re-attaches) a page; the session id comes back for the poll loop. */
export async function attachStudioSession(input: AttachSessionInput): Promise<StudioSession> {
  return JSON.parse(await attachFn({ data: JSON.stringify(input) })) as StudioSession;
}

/** The pending commands for a session, answered at once; an empty list when there are none or the session is unknown here. */
export async function pollStudioSession(input: PollSessionInput): Promise<SessionCommand[]> {
  return JSON.parse(await pollFn({ data: JSON.stringify(input) })) as SessionCommand[];
}

export async function answerStudioSession(input: AnswerSessionInput): Promise<boolean> {
  return JSON.parse(await answerFn({ data: JSON.stringify(input) })) as boolean;
}

export async function detachStudioSession(input: { id: string }): Promise<boolean> {
  return JSON.parse(await detachFn({ data: JSON.stringify(input) })) as boolean;
}
