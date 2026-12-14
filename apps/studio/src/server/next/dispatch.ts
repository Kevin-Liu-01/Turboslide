import './fn-index';
import { route } from './route';
import { serverFnEntry } from './server-fn';
import type { ServerFnErrorBody, ServerFnValueBody } from './server-fn-types';

/**
 * `GET` and `POST /api/s/<name>` (docs/REBUILD.md 4.3 item 1): one server function call over
 * JSON. The input travels as `?d=<json>` on a GET (so a public answer can be cached by its
 * address, decks.ts `getDeck`) and as the body `{ "d": <json> }` on a POST. The answer is
 * `{ "v": <value> }` with the status and headers the handler set, or the error body of
 * `ServerFnErrorBody` with the error's status (a 4xx or 5xx the error carries, else 500). The
 * request chain of ./route.ts runs first with the server function's CSRF rule.
 */

type Params = { name: string };

async function readInput(request: Request): Promise<unknown> {
  if (request.method === 'GET') {
    const raw = new URL(request.url).searchParams.get('d');
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  }
  const text = await request.text();
  if (text === '') return undefined;
  const body = JSON.parse(text) as { d?: unknown } | null;
  return body === null || typeof body !== 'object' ? undefined : body.d;
}

function errorStatus(error: unknown): number {
  const status = (error as { status?: unknown; statusCode?: unknown } | null)?.status;
  const code = (error as { statusCode?: unknown } | null)?.statusCode;
  const value = typeof status === 'number' ? status : typeof code === 'number' ? code : 500;
  return value >= 400 && value <= 599 ? value : 500;
}

function errorBody(error: unknown, status: number): ServerFnErrorBody {
  if (!(error instanceof Error))
    return { error: { name: 'Error', message: String(error), status } };
  const fields: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(error)) {
    if (key === 'stack' || key === 'cause') continue;
    if (value === null || ['string', 'number', 'boolean'].includes(typeof value))
      fields[key] = value as string | number | boolean | null;
  }
  return {
    error: {
      name: error.name,
      message: error.message,
      status,
      ...(Object.keys(fields).length === 0 ? {} : { fields }),
    },
  };
}

async function call(request: Request, { name }: Params): Promise<Response> {
  const entry = serverFnEntry(name);
  if (entry === undefined)
    return Response.json(
      { error: { name: 'NotFound', message: 'no such function' } },
      { status: 404 },
    );
  if (entry.method !== request.method)
    return Response.json(
      { error: { name: 'MethodNotAllowed', message: `use ${entry.method}` } },
      { status: 405, headers: { allow: entry.method } },
    );
  let input: unknown;
  try {
    input = await readInput(request);
  } catch {
    return Response.json(
      { error: { name: 'SyntaxError', message: 'the input is not JSON' } },
      { status: 400 },
    );
  }
  try {
    const value = await entry.run(input);
    const body: ServerFnValueBody = value === undefined ? {} : { v: value };
    return Response.json(body);
  } catch (error) {
    const status = errorStatus(error);
    if (status >= 500) console.error(`[turboslide] server function ${name} failed`, error);
    return Response.json(errorBody(error, status), { status });
  }
}

export const dispatchServerFn = route<Params>(call, { handlerType: 'serverFn' });
