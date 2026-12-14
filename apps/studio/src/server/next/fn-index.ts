/**
 * Every module that defines a server function, imported for its registration
 * (server/next/server-fn.ts), so `/api/s/<name>` (dispatch.ts) finds each one on a cold instance.
 * A module that gains its first `createServerFn` joins this list; `fn-registry.test.ts` fails on
 * a stub in src/rpc/ whose name no module here registers.
 */

import '../agent-actions';
import '../bundle';
import '../decks';
import '../download';
import '../health';
import '../lint';
import '../render';
import '../sessions';
import '../sign-in-fns';
import '../templates';
import '../warm';
import '../write';
