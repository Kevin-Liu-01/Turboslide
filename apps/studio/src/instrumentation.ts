/**
 * The server's startup hook (docs/REBUILD.md 4.2 "The rest of the app", 4.3 item 14): Next calls
 * `register()` once per server instance before it answers. On the Node runtime it binds the
 * server seams (server/next/seams.ts: the hosting providers, `authorize()`'s record reader, the
 * identity hooks, the limiter) and, on a self hosted `next start`, the shutdown flush. The
 * imports are dynamic and behind the runtime check because Next also loads this file for the
 * Edge runtime, which has none of those modules. A framework file: Next reads the named export.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ ensureServerSeams }, { installShutdown }] = await Promise.all([
    import('./server/next/seams'),
    import('./server/next/shutdown-hook'),
  ]);
  await ensureServerSeams();
  installShutdown();
}
