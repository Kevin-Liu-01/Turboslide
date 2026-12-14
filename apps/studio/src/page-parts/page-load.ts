import { unstable_rethrow } from 'next/navigation';

/**
 * A load's refusal as a page's client part reads it: the error's name, its message, its status
 * and the body a `DeniedError` carries, as plain data. A server component hands this to its
 * client part as a prop instead of throwing, because Next replaces a server error's message with
 * a generic one in production before an `error.tsx` sees it, and the product's sentences
 * (editor/refusal.ts `refusalSentence`, the unpublished player, the address that is not a slug)
 * are read from the message and the status.
 */
export type LoadRefusal = { name: string; message: string; status?: number; body?: unknown };

/** What `settle` answers: the load's value, or its refusal. */
export type Settled<T> = { ok: true; value: T } | { ok: false; refusal: LoadRefusal };

function refusalOf(error: unknown): LoadRefusal {
  if (typeof error !== 'object' || error === null)
    return { name: 'Error', message: typeof error === 'string' ? error : '' };
  const fields = error as { name?: unknown; message?: unknown; status?: unknown; body?: unknown };
  const status = typeof fields.status === 'number' ? fields.status : undefined;
  return {
    name: typeof fields.name === 'string' ? fields.name : 'Error',
    message: typeof fields.message === 'string' ? fields.message : '',
    ...(status === undefined ? {} : { status }),
    ...(fields.body === undefined
      ? {}
      : { body: JSON.parse(JSON.stringify(fields.body)) as unknown }),
  };
}

/**
 * Runs a page's load and answers its value or its refusal. Next's own control flow (a
 * `notFound()`, a redirect, and the signal a prerender throws when it meets request data) passes
 * through untouched (`unstable_rethrow`), so a load inside `<Suspense>` still leaves the shell
 * static.
 */
export async function settle<T>(work: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, refusal: refusalOf(error) };
  }
}
