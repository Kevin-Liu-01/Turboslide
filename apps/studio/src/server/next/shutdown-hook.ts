import { flushRooms } from '../room';
import { settleDerivedSweep } from '../root';
import { createShutdown } from '../shutdown';

/**
 * A self hosted server's SIGTERM and SIGINT (PERF-18, hardening HR-O#8; docs/REBUILD.md 4.3 item
 * 14): commit the open rooms, let the derived sweep in flight settle, and exit within 10 s
 * (server/shutdown.ts says how). `instrumentation.ts` installs it on `next start` alone, where
 * `NEXT_MANUAL_SIG_HANDLE=true` hands the signals to the app (Next's self-hosting guide); it does
 * nothing on Vercel, whose functions the platform starts and stops, nor under `next dev`.
 */
export function installShutdown(env: Record<string, string | undefined> = process.env): void {
  if (env.VERCEL !== undefined) return;
  if (env.NEXT_MANUAL_SIG_HANDLE !== 'true') return;
  const shutdown = createShutdown({
    flush: async () => {
      await settleDerivedSweep();
      await flushRooms();
    },
    exit: (code) => process.exit(code),
    log: (line) => console.error(line),
    /* under manual signal handling `next start` closes no listener, so no `close` hook comes and
       the wait for one would only delay the flush */
    closeWaitMs: 0,
  });
  for (const name of ['SIGTERM', 'SIGINT'] as const)
    process.once(name, () => shutdown.signal(name));
}
