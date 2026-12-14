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

type Validate<In, Out> = (input: In) => Out | Promise<Out>;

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

/** Every registered name with its method, for the registry test. */
export function serverFnNames(): Array<{ name: string; method: ServerFnMethod }> {
  return [...registry.values()].map(({ name, method }) => ({ name, method }));
}

const NAME_PATTERN = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;

type Builder<In, Data> = {
  validator<NextIn, NextData>(validate: Validate<NextIn, NextData>): Builder<NextIn, NextData>;
  inputValidator<NextIn, NextData>(validate: Validate<NextIn, NextData>): Builder<NextIn, NextData>;
  handler<Out>(handle: (context: { data: Data }) => Out | Promise<Out>): ServerFn<In, Awaited<Out>>;
};

export function createServerFn(options: {
  name: string;
  method?: ServerFnMethod;
}): Builder<undefined, undefined> {
  const method = options.method ?? 'GET';
  if (!NAME_PATTERN.test(options.name))
    throw new TypeError(`server function name ${options.name} is not <module>.<function>`);
  const build = <In, Data>(validate: Validate<In, Data> | undefined): Builder<In, Data> => ({
    validator: (next) => build(next),
    inputValidator: (next) => build(next),
    handler<Out>(handle: (context: { data: Data }) => Out | Promise<Out>) {
      const run = async (input: unknown): Promise<Awaited<Out>> => {
        const data = (validate === undefined ? input : await validate(input as In)) as Data;
        return (await handle({ data })) as Awaited<Out>;
      };
      const existing = registry.get(options.name);
      if (existing !== undefined && existing.method !== method)
        throw new TypeError(`server function ${options.name} is registered twice`);
      registry.set(options.name, { name: options.name, method, run });
      const fn = ((call?: { data: In }) => run(call?.data)) as ServerFn<In, Awaited<Out>>;
      Object.defineProperties(fn, {
        fnName: { value: options.name },
        method: { value: method },
      });
      return fn;
    },
  });
  return build<undefined, undefined>(undefined);
}
