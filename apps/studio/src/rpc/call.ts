import { SERVER_FN_PREFIX } from '../server/next/server-fn-path';
import type {
  ServerFnErrorBody,
  ServerFnMethod,
  ServerFnValueBody,
} from '../server/next/server-fn-types';

/**
 * The browser side of a server function (docs/REBUILD.md 4.3 item 1): `rpcFn` answers a callable
 * with the same `fn({ data })` shape as the server's `createServerFn` (server/next/server-fn.ts),
 * which sends the input to `/api/s/<name>` and answers the handler's value. A refused call throws
 * an Error with the server's name, message, status and the error's own fields (`retryAfter`,
 * `code`), as the framework's serializer did.
 *
 * The type comes from the server module through a type only import, so the stub carries none of
 * its code: `rpcFn<typeof import('../server/write').writeDeckFn>('write.writeDeck', 'POST')`.
 * `fn-registry.test.ts` holds every stub's name and method to the server's registry.
 */

/** Any server function: one argument (never, so every input type is assignable), a promise back. */
type AnyServerFn = (call: never) => Promise<unknown>;

export function rpcFn<TFn extends AnyServerFn>(name: string, method: ServerFnMethod): TFn {
  const fn = (async (call?: { data?: unknown }) => {
    const data = call?.data;
    const address = `${SERVER_FN_PREFIX}${name}`;
    const response =
      method === 'GET'
        ? await fetch(
            data === undefined
              ? address
              : `${address}?d=${encodeURIComponent(JSON.stringify(data))}`,
            { headers: { accept: 'application/json' }, credentials: 'same-origin' },
          )
        : await fetch(address, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify(data === undefined ? {} : { d: data }),
            credentials: 'same-origin',
          });
    const text = await response.text();
    let body: (ServerFnValueBody & Partial<ServerFnErrorBody>) | null = null;
    try {
      body =
        text === '' ? {} : (JSON.parse(text) as ServerFnValueBody & Partial<ServerFnErrorBody>);
    } catch {
      body = null;
    }
    if (body?.error !== undefined && (!response.ok || !('v' in body))) {
      const { name: errorName, message, status, fields } = body.error;
      throw Object.assign(new Error(message), {
        ...fields,
        name: errorName,
        status: status ?? response.status,
      });
    }
    if (body === null)
      throw Object.assign(new Error(`The server answered ${response.status}`), {
        status: response.status,
      });
    return body.v;
  }) as unknown as TFn;
  Object.defineProperties(fn, { fnName: { value: name }, method: { value: method } });
  return fn;
}
