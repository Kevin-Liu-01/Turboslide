/**
 * The browser's stand-in for `node:fs`, `node:path` and `node:zlib` (next.config.ts
 * `turbopack.resolveAlias`). The editor runs the CLI's store actions on the window transport
 * (AGENTS.md, the agent surface), which import `@turboslide/lint/run`, whose rendered layer reads
 * screenshots from disk. That layer never runs in a page and touches the built-ins through
 * namespace imports at call time alone (packages/lint/src/rendered/bitmap.ts, png.ts), so each
 * member it names throws here, in place of the shim Vite gave the same imports before lane 1.
 * Turbopack checks a namespace's members against the module's exports at build time, so a member
 * those files start to read is added here.
 */

function unavailable(name: string): () => never {
  return () => {
    throw new Error(`${name} is not available in the browser`);
  };
}

export const existsSync = unavailable('fs.existsSync');
export const readFileSync = unavailable('fs.readFileSync');
export const isAbsolute = unavailable('path.isAbsolute');
export const resolve = unavailable('path.resolve');
export const crc32 = unavailable('zlib.crc32');
export const deflateSync = unavailable('zlib.deflateSync');
export const inflateSync = unavailable('zlib.inflateSync');
