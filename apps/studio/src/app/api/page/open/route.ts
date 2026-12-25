import { openDocument } from '../../../../server/page-copy';

/** `/open` as a document, which next.config.ts rewrites here (server/page-copy.ts). */
export function GET(request: Request): Promise<Response> {
  return openDocument(request);
}
