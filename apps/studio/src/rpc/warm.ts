import type * as S from '../server/warm';
import { rpcFn } from './call';

/**
 * The browser side of server/warm.ts (docs/REBUILD.md 4.3 item 1): the editor's one thumbnail
 * warm, a stub that calls `/api/s/warm.warmThumbnails` with the server function's `{ data }` shape.
 */
export const warmThumbnails = rpcFn<typeof S.warmThumbnails>('warm.warmThumbnails', 'POST');
