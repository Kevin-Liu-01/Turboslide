import type { RouteContext } from '../../../../../server/next/route';
import { docsDocument } from '../../../../../server/page-copy';

/** `/docs` and its pages as documents, which next.config.ts rewrites here (server/page-copy.ts). */
export async function GET(
  request: Request,
  context: RouteContext<{ path?: string[] }>,
): Promise<Response> {
  return docsDocument(request, (await context.params).path ?? []);
}
