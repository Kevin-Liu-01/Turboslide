// The one gate of the agent surface (hardening H2; docs/hardening/research/auth-verify.md AUTH-1,
// AUTH-2, AV-1, AV-2). `/api/actions/:action` and `/mcp` decide every call here, for the identity
// the bearer resolves to, before the deck's dispatcher runs it:
//
// - The caller is the bearer's: an API key acts for its owner with its scopes; the bootstrap token
//   and a checkout's localhost holder are the deployment admin (SPEC-3 0.23, 7.7). Before H2 the
//   HTTP route gave every bearer the admin context and `/mcp` decided nothing.
// - `gateDeckRead` runs before the store opens the deck the transport is bound to (`?deck=`, the
//   MCP session's deck): a deck the caller cannot see answers `deckNotFound`, the answer a deck
//   that does not exist gets once the store is asked.
// - `gateAgentAction` decides one call: the bound deck at the action's capability, and the decks
//   the input names at theirs (`INPUT_DECKS`); a named deck that does not exist answers the same
//   not found. A key's scopes hold whatever its owner's role (`decide()` skips the scopes of a
//   deployment admin's key); a write needs a writing scope; `admin.*` is the deployment admin's;
//   a mutating call meets the read only switch and the writes per minute per deck quota (SPEC-3
//   8.3, 8.12), as the HTTP route applied them before.
// - A write that lands on the bound deck must name it (`writesBoundDeck`): a request or an MCP
//   session that names no deck is bound to the instance default (actions.ts DEFAULT_DECK) for its
//   reads, and its writes are refused with 400 `deck_required` (`requireNamedDeck`, which the
//   /api/actions route runs on a POST before any deck opens and `gatedDispatcher` runs on every
//   MCP tool call). Before this, a write that forgot `?deck=` changed or shared gt-brand, the open
//   seed deck (an editor link minted there on 2026-10-16 at 23:50Z).
// - A share or publish tool runs on its session's deck only (`requireBoundDeckId`, which
//   `gatedDispatcher` runs after `requireNamedDeck`): its handler acts on the bound deck whatever
//   its input's `id` says, so an `id` naming another deck is 400. An /mcp session opened with
//   ?deck=y ran a share or publish tool on y when its `id` named x.
//
// Every decision here enforces whatever `TURBOSLIDE_AUTHORIZE` says: the callers of this surface
// are the admin or a key, and a key's reach must not wait for the enforce flip.
import type { Dispatcher } from '@turboslide/agent/dispatch';
import { bearerToken } from '@turboslide/agent/http/auth';
import type { AuthContext, Capability, Decision, Scope } from '@turboslide/identity/access';
import { SCOPES_FOR } from '@turboslide/identity/access';
import { accountPrincipalId } from '@turboslide/identity/ids';
import type { KeyBinding } from '@turboslide/mcp/http';
import type { DeckSource } from '@turboslide/mcp/resources';
import { ACTIONS, isActionId } from '@turboslide/schema/actions';
import { ForbiddenError, GoneError } from '@turboslide/schema/errors';
import { SLUG_PATTERN } from '@turboslide/schema/ids';

import { DECK_ID_ACTIONS, deckMismatch, inputDeckId } from './action-deck';
import { agentAuth } from './auth';
import { ADMIN_ONLY } from './auth/actions';
import { identityRuntime, requestIdentity } from './auth/identity';
import { resolveBearerSync } from './auth/tokens';
import { authorize, bootstrapAgentContext, capabilityForAction, identityLabel } from './authorize';
import { assertFlag } from './flags';
import { checkQuota } from './ratelimit';
import { hasStoredDeck } from './root';

export type AgentTransport = 'http' | 'mcp';

/** Who calls the agent surface: an API key, or the deployment admin (the bootstrap token, a checkout's holder). */
export type AgentCaller = { kind: 'agent' | 'admin'; ctx: AuthContext };

/** One call for the gate: the action, the deck the transport is bound to, and the input. */
export type GateCall = {
  action: string;
  deckId: string;
  input: unknown;
  transport: AgentTransport;
};

/** The one not found message, for a deck that does not exist and for one the caller cannot see. */
export function deckNotFound(deckId: string): string {
  return `No deck ${deckId}`;
}

/** A 401 the gate answers; `errorStatus` reads the status it carries. */
export class UnauthorizedError extends Error {
  readonly status = 401;

  constructor() {
    super('unauthorized');
    this.name = 'UnauthorizedError';
  }
}

/** The caller of a request `requireAgentAuth` admitted; UnauthorizedError for anything else. */
export async function agentCaller(request: Request): Promise<AgentCaller> {
  const auth = agentAuth(request);
  if (!auth.ok) throw new UnauthorizedError();
  if (auth.mode === 'localhost') return { kind: 'admin', ctx: bootstrapAgentContext('localhost') };
  const identity = await requestIdentity(request, identityRuntime(), { mint: false });
  if (identity.kind === 'agent') return { kind: 'agent', ctx: identity.ctx };
  if (identity.kind === 'bootstrap') return { kind: 'admin', ctx: bootstrapAgentContext('token') };
  throw new UnauthorizedError();
}

/** The API key record a request carries, for the MCP session binding; null for the admin bearers. */
export function keyBindingOf(request: Request): KeyBinding | null {
  const runtime = identityRuntime();
  const resolved = resolveBearerSync(bearerToken(request), {
    env: runtime.env,
    keys: runtime.keys,
    checkoutToken: runtime.checkoutToken,
  });
  if (resolved.kind !== 'api-key') return null;
  const { record } = resolved;
  return {
    tokenId: record.id,
    ownerId: accountPrincipalId(record.userId),
    scopes: record.scopes,
    name: record.name,
  };
}

/**
 * A deck an action's input names, with the capability it needs. `replaces`: the action acts on
 * that deck and not on the bound one, which is then only read. `also`: an input field whose
 * presence asks one more capability of that deck.
 */
export type InputDeck = {
  field: string;
  capability: Capability;
  replaces: boolean;
  also?: { field: string; capability: Capability };
};

/**
 * The decks an action's input names. A map, because the action id comes from the request path. A
 * copy at a version (`deck.copy` with `atRevision`) is the document of an earlier revision, which
 * version.list and version.diff answer only to a holder of `history`; Viewers Can Download, on by
 * default, gives a viewer `copy` alone, so the field asks `history` as well.
 */
export const INPUT_DECKS: ReadonlyMap<string, InputDeck> = new Map<string, InputDeck>([
  [
    'deck.copy',
    {
      field: 'id',
      capability: 'copy',
      replaces: true,
      also: { field: 'atRevision', capability: 'history' },
    },
  ],
  ['deck.trash', { field: 'id', capability: 'trash', replaces: true }],
  ['deck.restore', { field: 'id', capability: 'restore', replaces: true }],
  ['deck.remove', { field: 'id', capability: 'remove', replaces: true }],
  ['template.create', { field: 'deckId', capability: 'copy', replaces: true }],
  ['template.update', { field: 'deckId', capability: 'copy', replaces: true }],
  ['slide.import', { field: 'sourceDeckId', capability: 'read', replaces: false }],
]);

/** The deckless families: no deck capability, no read only switch, no per deck quota. */
const DECKLESS = ['account.', 'notification.', 'admin.'];

/**
 * The writes outside the deckless families that land on no deck: `deck.create` makes one, and the
 * three template writes change the collection's index (actions.ts registerTemplateActions).
 */
const UNBOUND_WRITES: ReadonlySet<string> = new Set([
  'deck.create',
  'template.rename',
  'template.delete',
  'template.setDefault',
]);

/**
 * Whether an action writes the deck its request is bound to, so the request must name that deck:
 * `?deck=` on /api/actions (or the input's `id` for DECK_ID_ACTIONS), `?deck=` on the /mcp
 * initialize request. `mutates` of the action table tells a write from a read, and a read may run
 * on the instance default. An action the transport does not offer is false, so the transport's
 * own refusal answers it (404 `not_on_http` for deck.unpack or source.apply on /api/actions). A
 * write is unbound when its family is deckless (`admin.assignOwner` aside, which acts on the deck
 * its `id` names), when it is one of UNBOUND_WRITES, or when it acts on the deck its input names
 * in place of the bound one (INPUT_DECKS with `replaces`).
 */
export function writesBoundDeck(action: string, transport: AgentTransport): boolean {
  if (!isActionId(action)) return false;
  const spec = ACTIONS[action];
  if (!spec.mutates || !spec.transports.includes(transport)) return false;
  if (UNBOUND_WRITES.has(action) || INPUT_DECKS.get(action)?.replaces === true) return false;
  if (DECKLESS.some((prefix) => action.startsWith(prefix))) return DECK_ID_ACTIONS.has(action);
  return true;
}

/** A write that names no deck (`writesBoundDeck`): 400, and on /api/actions code `deck_required`. */
export class DeckRequiredError extends TypeError {
  readonly status = 400;
  readonly code = 'deck_required';

  constructor(action: string, transport: AgentTransport) {
    super(
      transport === 'mcp'
        ? `${action} writes to a deck and this session names none: open the session with ?deck=<id> on the /mcp initialize request. A write never runs on the default deck`
        : `${action} writes to a deck and this request names none: add ?deck=<id> to the URL. A write never runs on the default deck`,
    );
    this.name = 'TypeError';
  }
}

/**
 * Refuses a write that lands on the bound deck when the request did not name it. The /api/actions
 * route calls it for a POST alone (a GET reads the contract, and a PUT or a DELETE is the
 * handler's 405), and `gatedDispatcher` for every MCP tool call.
 */
export function requireNamedDeck(call: {
  action: string;
  deckNamed: boolean;
  transport: AgentTransport;
}): void {
  if (!call.deckNamed && writesBoundDeck(call.action, call.transport))
    throw new DeckRequiredError(call.action, call.transport);
}

/** A share or publish call whose input `id` names a deck other than the bound one: 400, `invalid_input`. */
class DeckMismatchError extends TypeError {
  readonly status = 400;
  readonly code = 'invalid_input';

  constructor(message: string) {
    super(message);
    this.name = 'TypeError';
  }
}

/**
 * Refuses a DECK_ID_ACTIONS call (the share and publish actions, `admin.assignOwner`) whose input
 * `id` names a deck other than the bound one, since its handler acts on the bound deck.
 * `gatedDispatcher` runs it on every MCP tool call: a session is bound at initialize, to `?deck=`
 * or the instance default, and a tool call cannot move it. /api/actions takes the bound deck from
 * `id` when `?deck=` is absent and refuses the two when they differ (action-deck.ts actionDeck),
 * so the rule holds there by construction. An `id` that is not a slug is left to the schema.
 */
export function requireBoundDeckId(call: GateCall): void {
  const named = inputDeckId(call.action, call.input);
  if (named !== undefined && named !== call.deckId)
    throw new DeckMismatchError(deckMismatch(call.action, named, call.deckId, call.transport));
}

/** The scopes that let a key write; a capability whose own scopes are read or export ones needs `write` to mutate. */
const WRITING_SCOPES: readonly Scope[] = ['write', 'comment', 'share', 'admin'];

function inputDeck(input: unknown, field: string): string | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const value = (input as Record<string, unknown>)[field];
  // anything but a slug is refused by the action's schema before a handler runs
  return typeof value === 'string' && SLUG_PATTERN.test(value) ? value : undefined;
}

/** What one call asks of the deck its input names: the entry's capability, and `also`'s when the input carries that field. */
function namedCapabilities(named: InputDeck, input: unknown): Capability[] {
  const { also } = named;
  if (also === undefined || typeof input !== 'object' || input === null) return [named.capability];
  return (input as Record<string, unknown>)[also.field] === undefined
    ? [named.capability]
    : [named.capability, also.capability];
}

function refusal(
  decision: Extract<Decision, { ok: false }>,
  deckId: string,
  capability: Capability,
) {
  switch (decision.code) {
    case 'not_found':
      return new RangeError(deckNotFound(deckId));
    case 'forbidden':
      return new ForbiddenError(`The caller may not ${capability} on this deck`, capability);
    case 'gone':
      return new GoneError('This presentation is no longer published');
    default:
      return new UnauthorizedError();
  }
}

async function decideDeck(
  caller: AgentCaller,
  deckId: string,
  capability: Capability,
  call: { action: string; transport: AgentTransport },
): Promise<void> {
  const decision = await authorize(caller.ctx, deckId, capability, {
    action: call.action,
    transport: call.transport,
    mode: 'enforce',
  });
  if (!decision.ok) throw refusal(decision, deckId, capability);
}

/**
 * The decks an input names, decided for a browser caller as the gate decides them for an agent
 * (security hotfix H3: the editor's runDeckAction decided the page's deck alone, so the owner of
 * any deck trashed, removed, copied, saved as a template or imported from any other). A deck the
 * caller cannot see and one that does not exist answer `deckNotFound`.
 */
export async function gateInputDecks(
  ctx: AuthContext,
  action: string,
  input: unknown,
): Promise<void> {
  const named = INPUT_DECKS.get(action);
  const target = named === undefined ? undefined : inputDeck(input, named.field);
  if (named === undefined || target === undefined) return;
  for (const asked of namedCapabilities(named, input))
    await decideDeck({ kind: 'agent', ctx }, target, asked, { action, transport: 'http' });
}

/** The deployment admin: the admin bearers, or a key with the admin scope of an admin account (auth/actions.ts requireAdmin). */
export function isDeploymentAdmin(caller: AgentCaller): boolean {
  if (caller.kind === 'admin') return true;
  return (
    caller.ctx.principal?.admin === true && caller.ctx.agent?.scopes.includes('admin') === true
  );
}

/**
 * Whether a key's scopes allow a call: the capability's scopes (`SCOPES_FOR`), `read` for a
 * deckless read and `write` for a deckless write, and a writing scope for any write; the `admin`
 * scope stands for every scope. The admin bearers carry no scopes to hold.
 */
export function scopesAllow(
  caller: AgentCaller,
  capability: Capability | null,
  mutates: boolean,
): boolean {
  if (caller.kind !== 'agent') return true;
  const scopes = caller.ctx.agent?.scopes ?? [];
  if (scopes.includes('admin')) return true;
  const family: readonly Scope[] =
    capability === null ? (mutates ? ['write'] : ['read']) : SCOPES_FOR[capability];
  if (!family.some((scope) => scopes.includes(scope))) return false;
  if (mutates && !family.some((scope) => WRITING_SCOPES.includes(scope)))
    return scopes.includes('write');
  return true;
}

/**
 * What a caller lacks to call an action at all, read from what it is and not from any deck: the
 * deployment admin's `admin.*`, or the scopes the gate holds a key to on every call. Those are the
 * scopes of the bound deck's capability and of a named deck's, which `decide()` checks for the key
 * of an account that is not an admin (`SCOPES_FOR`), and the acting capability's, with `write` for
 * a write, which `scopesAllow` checks. Each entry of `scopes` is met by any one of its scopes; an
 * empty entry is a cell no scope opens (transfer, follow). Null when nothing is lacking, and the
 * call can still be refused for its deck, the read only switch or the quota.
 */
type KeyShortfall = { kind: 'admin' } | { kind: 'scopes'; scopes: readonly (readonly Scope[])[] };

function keyShortfall(caller: AgentCaller, action: string): KeyShortfall | null {
  if (action.startsWith('admin.') && !isDeploymentAdmin(caller)) return { kind: 'admin' };
  if (caller.kind !== 'agent') return null;
  const scopes = caller.ctx.agent?.scopes ?? [];
  const mutates = isActionId(action) && ACTIONS[action].mutates;
  const capability = capabilityForAction(action);
  const named = INPUT_DECKS.get(action);
  const replaces = named?.replaces === true;
  const needed: (readonly Scope[])[] = [];
  // decide() answers an admin account's key `via: 'admin'` before it reads the scopes
  if (caller.ctx.principal?.admin !== true) {
    needed.push(SCOPES_FOR[capability === null || replaces ? 'read' : capability]);
    if (named !== undefined) needed.push(SCOPES_FOR[named.capability]);
  }
  // scopesAllow lets the admin scope stand for every scope
  if (!scopes.includes('admin')) {
    const acting = replaces ? named.capability : capability;
    const family: readonly Scope[] =
      acting === null ? (mutates ? ['write'] : ['read']) : SCOPES_FOR[acting];
    if (family.length === 0) needed.push(['admin']);
    else {
      needed.push(family);
      if (mutates && !family.some((scope) => WRITING_SCOPES.includes(scope)))
        needed.push(['write']);
    }
  }
  const missing = new Map<string, readonly Scope[]>();
  for (const entry of needed)
    if (!entry.some((scope) => scopes.includes(scope))) missing.set(entry.join(' '), entry);
  return missing.size === 0 ? null : { kind: 'scopes', scopes: [...missing.values()] };
}

function shortfallMessage(shortfall: KeyShortfall, tool: string): string {
  if (shortfall.kind === 'admin')
    return `this key lacks the deployment admin standing that ${tool} needs: the key of an admin account, with the admin scope`;
  if (shortfall.scopes.some((entry) => entry.length === 0))
    return `no API key scope allows ${tool}: a person does it in the editor`;
  const lacking = shortfall.scopes.map((entry) => `the ${entry.join(' or ')} scope`);
  return `this key lacks ${lacking.join(' and ')} that ${tool} needs`;
}

/**
 * The MCP server's `refuse` for a session's caller (packages/mcp/src/server.ts): a tool whose
 * action the caller's key can never call, whatever the deck (`keyShortfall`), leaves tools/list,
 * and a call to it answers 403 with the sentence naming what the key lacks, for example "this key
 * lacks the share scope that deck_set_general_access needs". The admin bearers refuse nothing.
 */
export function toolRefusalFor(
  caller: AgentCaller,
): (action: string, tool: string) => ForbiddenError | undefined {
  return (action, tool) => {
    const shortfall = keyShortfall(caller, action);
    if (shortfall === null) return undefined;
    const capability = capabilityForAction(action);
    return new ForbiddenError(
      shortfallMessage(shortfall, tool),
      capability === null ? undefined : capability,
    );
  };
}

/** The bound deck read for the caller before the store opens it: `deckNotFound` when it may not. */
export async function gateDeckRead(
  caller: AgentCaller,
  deckId: string,
  transport: AgentTransport,
  action = 'deck.open',
): Promise<void> {
  await decideDeck(caller, deckId, 'read', { action, transport });
}

/**
 * One call of the agent surface, decided for the caller. Throws what the transport answers:
 * RangeError (404, `deckNotFound`), ForbiddenError (403), GoneError (410), UnauthorizedError
 * (401), FlagOffError (503) or RateLimitedError (429).
 */
export async function gateAgentAction(caller: AgentCaller, call: GateCall): Promise<void> {
  const { action } = call;
  const mutates = isActionId(action) && ACTIONS[action].mutates;
  if (action.startsWith('admin.') && !isDeploymentAdmin(caller))
    throw new ForbiddenError(ADMIN_ONLY);
  const capability = capabilityForAction(action);
  const named = INPUT_DECKS.get(action);
  const target = named === undefined ? undefined : inputDeck(call.input, named.field);
  const replaces = named?.replaces === true;
  await decideDeck(
    caller,
    call.deckId,
    capability === null || replaces ? 'read' : capability,
    call,
  );
  if (named !== undefined && target !== undefined) {
    // a deck that does not exist answers what one the caller cannot see answers
    if (!(await hasStoredDeck(target))) throw new RangeError(deckNotFound(target));
    for (const asked of namedCapabilities(named, call.input))
      await decideDeck(caller, target, asked, call);
  }
  const acting = replaces ? named.capability : capability;
  if (!scopesAllow(caller, acting, mutates))
    throw new ForbiddenError(
      `This API key's scopes do not allow ${action}`,
      acting === null ? undefined : acting,
    );
  if (!mutates || DECKLESS.some((prefix) => action.startsWith(prefix))) return;
  // the read only switch and the writes per minute per deck quota (SPEC-3 8.3, 8.12)
  const deckId = replaces && target !== undefined ? target : call.deckId;
  const identity = identityLabel(caller.ctx) ?? `agent:${call.transport}`;
  await assertFlag('readOnly', { identity, deckId, action });
  const refused = await checkQuota('writesPerMinutePerDeck', {
    identity,
    tier: 'agent',
    deckId,
    action,
    transport: call.transport,
  });
  if (refused !== null) throw refused;
}

/**
 * The dispatcher of an MCP session: every call through the gate first, for the session's caller
 * and deck, after the deck rules (`requireNamedDeck`: a write on a session that named no deck is
 * refused before any decision; `requireBoundDeckId`: a share or publish tool whose `id` names
 * another deck is refused).
 */
export function gatedDispatcher(
  dispatcher: Dispatcher,
  caller: AgentCaller,
  bound: { deckId: string; deckNamed: boolean; transport: AgentTransport },
): Dispatcher {
  return {
    ...dispatcher,
    dispatch: async (id, input, context) => {
      requireNamedDeck({ action: id, deckNamed: bound.deckNamed, transport: bound.transport });
      const call = { action: id, deckId: bound.deckId, input, transport: bound.transport };
      requireBoundDeckId(call);
      await gateAgentAction(caller, call);
      return dispatcher.dispatch(id, input, context);
    },
  };
}

/** The resources of an MCP session: each read of the deck decided again, so a share that ends ends them. */
export function gatedSource(source: DeckSource, read: () => Promise<void>): DeckSource {
  const after =
    <TArgs extends unknown[], TOut>(run: (...args: TArgs) => Promise<TOut>) =>
    async (...args: TArgs): Promise<TOut> => {
      await read();
      return run(...args);
    };
  return {
    ...source,
    manifest: after(source.manifest),
    slides: after(source.slides),
    slide: after(source.slide),
    latestRender: after(source.latestRender),
    latestSheet: after(source.latestSheet),
  };
}
