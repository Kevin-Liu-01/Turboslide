import type { RouteContext } from '../../../../../server/next/route';
import { deckDocument } from '../../../../../server/page-copy';

/** `/deck/<id>` as a document, which next.config.ts rewrites here (server/page-copy.ts). */
export async function GET(
  request: Request,
  context: RouteContext<{ deckId: string }>,
): Promise<Response> {
  return deckDocument(request, (await context.params).deckId);
}
