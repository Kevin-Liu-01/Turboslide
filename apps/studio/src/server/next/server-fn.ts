import type { ServerFn, ServerFnMethod } from './server-fn-types';

/**
 * The server functions of the Next app (docs/REBUILD.md 4.3 item 1). Each one keeps the shape
 * TanStack Start's `createServerFn` gave it (a method, a validator, a handler, called as
 * `fn({ data })`), so the handlers moved without a change to their bodies. Three differences:
 *
 * - Each function carries a stable `name`, which is its address: `GET` or `POST
 *   /api/s/<name>` (app/api/s/[name]/route.ts reads the registry this module fills).
 * - This module is server only. The browser calls a function through its stub in `src/rpc/`
 *   (rpc/call.ts `rpcFn`), which names the same function and method; `fn-registry.test.ts`
 *   holds the two sides to each other.
 * - Called on the server (a page's read, another handler), the function runs its validator and
 *   handler directly in the caller's request scope, as the framework did.
 */

type Validate<TIn, TOut> = (input: TIn) => TOut | Promise<TOut>;

export type ServerFnEntry = {
  name: string;
  method: ServerFnMethod;
  /** the validator, then the handler, on an input the wire decoded */
  run: (input: unknown) => Promise<unknown>;
};

const shared = globalThis as typeof globalThis & {
  __turboslideServerFns?: Map<string, ServerFnEntry>;
};
shared.__turboslideServerFns ??= new Map<string, ServerFnEntry>();
const registry = shared.__turboslideServerFns;

/** The function a name addresses, or undefined. */
export function serverFnEntry(name: string): ServerFnEntry | undefined {
  return registry.get(name);
}

const NAME_PATTERN = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;

type Builder<TIn, TData> = {
  validator: <TNextIn, TNextData>(
    validate: Validate<TNextIn, TNextData>,
  ) => Builder<TNextIn, TNextData>;
  inputValidator: <TNextIn, TNextData>(
    validate: Validate<TNextIn, TNextData>,
  ) => Builder<TNextIn, TNextData>;
  handler: <TOut>(
    handle: (context: { data: TData }) => TOut | Promise<TOut>,
  ) => ServerFn<TIn, Awaited<TOut>>;
};

export function createServerFn(options: {
  name: string;
  method?: ServerFnMethod;
}): Builder<undefined, undefined> {
  const method = options.method ?? 'GET';
  if (!NAME_PATTERN.test(options.name))
    throw new TypeError(`server function name ${options.name} is not <module>.<function>`);
  const build = <TIn, TData>(validate: Validate<TIn, TData> | undefined): Builder<TIn, TData> => ({
    validator: (next) => build(next),
    inputValidator: (next) => build(next),
    handler: <TOut>(handle: (context: { data: TData }) => TOut | Promise<TOut>) => {
      const run = async (input: unknown): Promise<Awaited<TOut>> => {
        const data = (validate === undefined ? input : await validate(input as TIn)) as TData;
        return await handle({ data });
      };
      const existing = registry.get(options.name);
      if (existing !== undefined && existing.method !== method)
        throw new TypeError(`server function ${options.name} is registered twice`);
      registry.set(options.name, { name: options.name, method, run });
      const fn = ((call?: { data: TIn }) => run(call?.data)) as ServerFn<TIn, Awaited<TOut>>;
      Object.defineProperties(fn, {
        fnName: { value: options.name },
        method: { value: method },
      });
      return fn;
    },
  });
  return build<undefined, undefined>(undefined);
}
