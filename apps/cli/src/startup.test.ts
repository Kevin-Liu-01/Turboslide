// The CLI's start cost (hardening HR-N#3, RUST-6; docs/hardening/HARDENING.md 8.4): `--help` and
// `info` on the GT deck spend at most 300 ms of CPU, the process's own user and system time from
// start to exit, because each command's module loads only when it runs (cli.ts COMMANDS).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const LIMIT_MS = 300;
const CLI = fileURLToPath(new URL('./cli.ts', import.meta.url));

/**
 * The CPU the command spends in a fresh Node process, in milliseconds: the lowest of up to five
 * readings, stopping at the first within the limit. A busy machine only ever adds to a reading (a
 * shared GitHub runner read 315 and 402 where most runs pass), so the lowest is the command's own.
 */
function cpuMs(argv: string[]): number {
  const script = [
    `const { runCli } = await import(${JSON.stringify(CLI)});`,
    `const quiet = () => undefined;`,
    `await runCli(${JSON.stringify(argv)}, { cwd: ${JSON.stringify(ROOT)}, streams: { stdout: quiet, stderr: quiet } });`,
    `const { user, system } = process.cpuUsage();`,
    `process.stdout.write(String((user + system) / 1000));`,
  ].join('\n');
  // the first run fills the compile cache, the later ones are the readings
  const args = ['--input-type=module', '-e', script];
  const env = {
    ...process.env,
    NODE_COMPILE_CACHE: fileURLToPath(new URL('../.turboslide/compile-cache', import.meta.url)),
  };
  spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8' });
  let lowest = Number.POSITIVE_INFINITY;
  for (let reading = 0; reading < 5 && lowest > LIMIT_MS; reading += 1) {
    const run = spawnSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8' });
    expect(run.status, run.stderr).toBe(0);
    lowest = Math.min(lowest, Number(run.stdout));
  }
  return lowest;
}

describe('the CLI start cost', () => {
  test('--help and info spend at most 300 ms of CPU', () => {
    expect(cpuMs(['--help'])).toBeLessThanOrEqual(LIMIT_MS);
    expect(cpuMs(['info', '--deck', 'decks/gt-brand'])).toBeLessThanOrEqual(LIMIT_MS);
  }, 60_000);
});
