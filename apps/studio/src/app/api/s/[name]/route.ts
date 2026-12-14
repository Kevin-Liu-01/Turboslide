import { dispatchServerFn } from '../../../../server/next/dispatch';

/**
 * `GET` and `POST /api/s/<name>`: every server function the browser calls (docs/REBUILD.md 4.3
 * item 1; server/next/dispatch.ts). One route for all of them, with the heavy budget the
 * `/_serverFn/**` rule carried (800 s), because the long exports and renders are server functions.
 */
export const maxDuration = 800;

export const GET = dispatchServerFn;
export const POST = dispatchServerFn;
