// The two sides of every server function (docs/REBUILD.md 4.3 item 1; docs/rebuild/lane-1-port.md
// "Server functions"): a server module defines it with `createServerFn({ name, method })`
// (./server-fn.ts) and a browser stub in src/rpc/ calls it with `rpcFn<...>(name, method)`
// (rpc/call.ts). Nothing but the name and the method joins the two, so a renamed function or a
// changed method would answer 404 or 405 in the browser alone. The scan is static: importing
// fn-index.ts runs the top level of every server module (the store selection, the secrets, the
// realtime tier), which a unit test does not set up, and the scan reads the same source text the
// registry is filled from.
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
const SERVER = join(SRC, 'server');
const RPC = join(SRC, 'rpc');

/** The one module under src/server/ a file in src/rpc/ may import at run time. */
const RPC_SERVER_IMPORT_ALLOWED = '../server/next/server-fn-path';

type Definition = { name: string; method: string; file: string };
type Stub = { name: string; method: string; file: string };

/** Every `.ts` file under a folder, tests excluded, as absolute paths. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const at = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(at));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) out.push(at);
  }
  return out.sort();
}

/**
 * The text without its comments, strings kept. A comment may quote a call (rpc/call.ts quotes a
 * stub), and a quoted call is not a definition or a stub; a string may hold `/*` or `//` (an
 * accept header, an origin), which opens no comment.
 */
function withoutComments(text: string): string {
  let out = '';
  let quote: string | undefined;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i] ?? '';
    const next = text[i + 1];
    if (quote !== undefined) {
      out += char;
      if (char === '\\') {
        out += next ?? '';
        i += 1;
      } else if (char === quote) quote = undefined;
      continue;
    }
    if (char === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? text.length : end - 1;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') quote = char;
    out += char;
  }
  return out;
}

/** `agent-actions.ts` is `agentActions`: the module part of a name (lane-1-port.md). */
function moduleName(file: string): string {
  return basename(file, '.ts').replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

const DEFINITION = /createServerFn\(\{([^}]*)\}\)/g;
const STUB = /rpcFn<[^>]*>\(\s*'([^']+)',\s*'([A-Z]+)',?\s*\)/g;

function definitions(): Definition[] {
  const out: Definition[] = [];
  for (const file of sourceFiles(SERVER)) {
    const text = withoutComments(readFileSync(file, 'utf8'));
    for (const match of text.matchAll(DEFINITION)) {
      const options = match[1] ?? '';
      const name = /name:\s*'([^']+)'/.exec(options)?.[1];
      const method = /method:\s*'([A-Z]+)'/.exec(options)?.[1] ?? 'GET';
      if (name === undefined)
        throw new Error(`${relative(SRC, file)}: createServerFn without name`);
      out.push({ name, method, file });
    }
  }
  return out;
}

function stubs(): Stub[] {
  const out: Stub[] = [];
  for (const file of sourceFiles(RPC)) {
    const text = withoutComments(readFileSync(file, 'utf8'));
    for (const match of text.matchAll(STUB))
      out.push({ name: match[1] ?? '', method: match[2] ?? '', file });
  }
  return out;
}

/** The runtime imports of a file: static ones with a value specifier, side effect and dynamic. */
function runtimeImports(text: string): string[] {
  const out: string[] = [];
  for (const match of text.matchAll(/^(?:import|export)\s+([^';]*?)\s+from\s+'([^']+)';/gm)) {
    const clause = match[1] ?? '';
    const from = match[2] ?? '';
    if (clause.startsWith('type ')) continue;
    const braces = /^\{([\s\S]*)\}$/.exec(clause.trim());
    if (braces !== null) {
      const specifiers = (braces[1] ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part !== '');
      if (specifiers.length > 0 && specifiers.every((part) => part.startsWith('type '))) continue;
    }
    out.push(from);
  }
  for (const match of text.matchAll(/^import\s+'([^']+)';/gm)) out.push(match[1] ?? '');
  for (const match of text.matchAll(/(typeof\s+)?\bimport\(\s*'([^']+)'\s*\)/g))
    if (match[1] === undefined) out.push(match[2] ?? '');
  return out;
}

describe('the server function registry', () => {
  const defined = definitions();
  const called = stubs();

  it('finds the definitions and the stubs it holds together', () => {
    // a scan that matched nothing would pass every check below
    expect(defined.length).toBeGreaterThan(40);
    expect(called.length).toBeGreaterThan(40);
    expect(defined.map((entry) => entry.name)).toContain('write.writeDeck');
    expect(called.map((entry) => entry.name)).toContain('write.writeDeck');
  });

  it('gives every server function its own name, <module>.<function> after its file', () => {
    const seen = new Map<string, string>();
    for (const entry of defined) {
      const where = relative(SRC, entry.file);
      expect(seen.get(entry.name), `${entry.name} in ${where}`).toBeUndefined();
      seen.set(entry.name, where);
      expect(entry.name.startsWith(`${moduleName(entry.file)}.`), `${entry.name} in ${where}`).toBe(
        true,
      );
      expect(['GET', 'POST'], `${entry.name} method`).toContain(entry.method);
    }
  });

  it('answers every stub with a server function of the same name and method', () => {
    const byName = new Map(defined.map((entry) => [entry.name, entry]));
    for (const stub of called) {
      const where = relative(SRC, stub.file);
      const definition = byName.get(stub.name);
      expect(
        definition,
        `${where} calls ${stub.name}, which no server module defines`,
      ).toBeDefined();
      expect(stub.method, `${where} calls ${stub.name} as ${stub.method}`).toBe(definition?.method);
    }
  });

  it('lists every module that defines a server function in fn-index.ts', () => {
    const index = runtimeImports(readFileSync(join(SERVER, 'next', 'fn-index.ts'), 'utf8'));
    for (const file of new Set(defined.map((entry) => entry.file))) {
      const specifier = relative(join(SERVER, 'next'), file).replace(/\.ts$/, '');
      expect(index, `${relative(SRC, file)} is not imported by fn-index.ts`).toContain(specifier);
    }
  });

  it('keeps src/rpc/ free of runtime imports from src/server/', () => {
    for (const file of sourceFiles(RPC)) {
      const text = withoutComments(readFileSync(file, 'utf8'));
      for (const from of runtimeImports(text)) {
        if (!from.includes('/server/') || from === RPC_SERVER_IMPORT_ALLOWED) continue;
        expect.fail(`${relative(SRC, file)} imports ${from} at run time`);
      }
    }
  });
});
