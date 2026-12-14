import type * as S from '../server/health';
import { rpcFn } from './call';

/**
 * The browser side of server/health.ts (docs/REBUILD.md 4.3 item 1): the stub of the health read,
 * which calls `/api/s/health.getServerHealth`. The server only marker never reaches this module.
 */
export const getServerHealth = rpcFn<typeof S.getServerHealth>('health.getServerHealth', 'GET');
