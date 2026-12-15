/**
 * The types both sides of a server function share (server/next/server-fn.ts on the server,
 * rpc/call.ts in the browser). Types only, so a browser module that imports them carries nothing.
 */

export type ServerFnMethod = 'GET' | 'POST';

/**
 * A server function as its callers see it: `fn({ data })`, or `fn()` when it takes no input,
 * answering a promise of its handler's value.
 */
export type ServerFn<TIn, TOut> = ([TIn] extends [undefined]
  ? (call?: { data?: undefined }) => Promise<TOut>
  : (call: { data: TIn }) => Promise<TOut>) & {
  readonly fnName: string;
  readonly method: ServerFnMethod;
};

/** The error body a refused call answers, read back into an Error by the stub. */
export type ServerFnErrorBody = {
  error: {
    name: string;
    message: string;
    status?: number;
    /** the error's own primitive fields (`retryAfter`, `code`), kept for the caller */
    fields?: Record<string, string | number | boolean | null>;
  };
};

/** The success body: `v` is absent when the handler answered undefined. */
export type ServerFnValueBody = { v?: unknown };
