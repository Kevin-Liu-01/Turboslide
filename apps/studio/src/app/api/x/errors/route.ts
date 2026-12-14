import { acceptClientError } from '../../../../server/client-errors';
import { route } from '../../../../server/next/route';

// POST /api/x/errors (hardening HR-O#2a, RELIABILITY-14): the browser's scrubbed error report,
// capped at 4 KB, rate limited per address and sampled past a budget per instance, logged as one
// line (server/client-errors.ts). No cookie is read and no answer body is sent: 204.
export const POST = route(async (request) => (await acceptClientError(request)).response);

export const maxDuration = 300;
