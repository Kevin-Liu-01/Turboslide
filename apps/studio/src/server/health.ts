import { createServerFn } from './next/server-fn';

// The server functions live only under apps/studio/src/server (SPEC 3.3 item 4), and the browser
// reaches them through the stubs of src/rpc/, which carry no handler (docs/REBUILD.md 4.3 item 1).
// The marker string below is the build-time proof of that: scripts/check-client-bundle.mjs asserts
// it appears in zero files of the client output and in at least one file of the server output
// (tanstack report section 5.2).
export const SERVER_ONLY_MARKER = 'TURBOSLIDE_SERVER_ONLY_MARKER_7f3a';

export const getServerHealth = createServerFn({
  name: 'health.getServerHealth',
  method: 'GET',
}).handler(async () => ({
  marker: SERVER_ONLY_MARKER,
  node: process.version,
  sheet: [1600, 900] as const,
}));
