import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

import type { RenderRecord } from '@turboslide/schema/render';

import { createWorkerClient } from './client.ts';
import { cliPackagePath, turboslideBin } from './cli.ts';
import { exportJobArgs, exportJobInput, verifySkippedNote, verifyToolsFor } from './jobs/export.ts';
import type { RenderJobResult } from './jobs/render.ts';
import { cacheFiles } from './jobs/render.ts';
import { cacheDir, defaultPaths, deckDirOf, readDeckHead } from './paths.ts';
import type { WorkerPaths } from './paths.ts';
import { EXPORT_AHEAD_OF, createQueue, queuePosition } from './queue.ts';
import type { JobContext } from './queue.ts';
import { LOCAL_FLAG, WORKER_TOKEN_MIN_LENGTH, createWorkerServer, workerStart } from './server.ts';
import type { Runners } from './server.ts';

const tmp = mkdtempSync(join(tmpdir(), 'turboslide-worker-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

/** A 1 by 1 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function record(
  deckId: string,
  slideId: string,
  theme: 'light' | 'dark',
  image: string,
): RenderRecord {
  return {
    deckId,
    slideId,
    revision: 7,
    theme,
    scale: 1,
    image,
    renderer: 'test',
    pageErrors: [],
    consoleErrors: [],
    overflow: [],
    blocks: {},
    fonts: { status: 'loaded', faces: [] },
    anchors: [],
    rasters: [],
    timing: { readyMs: 1, screenshotMs: 1 },
  };
}

function fakePaths(dir: string): WorkerPaths {
  const decksDir = join(dir, 'decks');
  mkdirSync(join(decksDir, 'demo'), { recursive: true });
  writeFileSync(
    join(decksDir, 'demo', 'deck.json'),
    JSON.stringify({
      id: 'demo',
      revision: 7,
      sections: [{ id: 's', slideIds: ['content-rule', 'thesis', 'why'] }],
    }),
  );
  return { decksDir, workerDir: join(dir, 'work'), env: {} };
}

/** Runners that write a PNG into the cache and return a record, no CLI, no browser. */
function fakeRunners(paths: WorkerPaths): Partial<Runners> {
  return {
    render: async (input: unknown, ctx: JobContext) => {
      const { deckId, slideIds, themes } = input as {
        deckId: string;
        slideIds: string[];
        themes: ('light' | 'dark')[];
      };
      ctx.log('fake render');
      const records: RenderRecord[] = [];
      for (const theme of themes) {
        const dir = cacheDir(paths, deckId, 7, theme, 1);
        await mkdir(dir, { recursive: true });
        for (const slideId of slideIds) {
          const image = join(dir, `${slideId}.png`);
          writeFileSync(image, PNG);
          records.push(record(deckId, slideId, theme, image));
        }
      }
      const result: RenderJobResult = {
        deckId,
        revision: 7,
        renderer: 'test',
        records,
        images: records.map((r) => r.image),
        cached: 0,
        rendered: records.length,
        ms: 1,
      };
      return result;
    },
    export: async (input: unknown) => ({ echoed: input }),
    measure: async (input: unknown) => ({ echoed: input }),
  };
}

describe('queue', () => {
  it('runs jobs one at a time in order and records the outcome', async () => {
    const queue = createQueue({ dir: join(tmp, 'q') });
    const order: string[] = [];
    const a = queue.submit('render', { n: 1 }, async (_i, ctx) => {
      ctx.log('a starts');
      await new Promise((r) => setTimeout(r, 30));
      order.push('a');
      return 'A';
    });
    const b = queue.submit('sheet', { n: 2 }, async () => {
      order.push('b');
      return 'B';
    });
    const c = queue.submit('export', { n: 3 }, async () => {
      throw new Error('boom');
    });
    expect(queue.stats().total).toBe(3);
    const doneA = await queue.wait(a.id);
    expect(doneA.status).toBe('done');
    expect(doneA.result).toBe('A');
    expect(doneA.log).toEqual(['a starts']);
    const doneB = await queue.wait(b.id);
    expect(doneB.result).toBe('B');
    expect(order).toEqual(['a', 'b']);
    const doneC = await queue.wait(c.id);
    expect(doneC.status).toBe('failed');
    expect(doneC.error?.message).toBe('boom');
    expect(queue.list('export')).toHaveLength(1);
    expect(queue.get('nope')).toBeUndefined();
    await expect(queue.wait('nope')).rejects.toThrow(RangeError);
    queue.close();
  });

  it('queues an export ahead of the pending renders and behind everything else (VERIFICATION C3T-F6)', () => {
    expect([...EXPORT_AHEAD_OF]).toEqual(['render']);
    // nothing pending: last, which is first
    expect(queuePosition('export', [])).toBe(0);
    // before the first pending render, behind an earlier export and a pending sheet
    expect(queuePosition('export', ['render', 'render'])).toBe(0);
    expect(queuePosition('export', ['export', 'render'])).toBe(1);
    expect(queuePosition('export', ['sheet', 'render', 'render'])).toBe(1);
    expect(queuePosition('export', ['measure', 'verify'])).toBe(2);
    // every other kind keeps submission order, renders included
    expect(queuePosition('render', ['export', 'render'])).toBe(2);
    expect(queuePosition('sheet', ['render'])).toBe(1);
    expect(queuePosition('measure', ['render', 'export'])).toBe(2);
    expect(queuePosition('verify', [])).toBe(0);
  });

  it('runs a download ahead of the thumbnail renders queued before it, never ahead of the running job or another export', async () => {
    const queue = createQueue({ dir: join(tmp, 'q-export-first') });
    const order: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    // the running job: a render the queue never interrupts (the pump is a microtask, so the
    // submits below wait a tick the way the studio's awaited submits do)
    const a = queue.submit('render', { n: 1 }, async () => {
      await gate;
      order.push('render a');
      return 'A';
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(queue.get(a.id)?.status).toBe('running');
    const b = queue.submit('render', { n: 2 }, async () => {
      order.push('render b');
      return 'B';
    });
    const c = queue.submit('sheet', { n: 3 }, async () => {
      order.push('sheet c');
      return 'C';
    });
    const d = queue.submit('render', { n: 4 }, async () => {
      order.push('render d');
      return 'D';
    });
    const e = queue.submit('export', { n: 5 }, async () => {
      order.push('export e');
      return 'E';
    });
    const f = queue.submit('export', { n: 6 }, async () => {
      order.push('export f');
      return 'F';
    });
    // the pending list before anything past `a` runs: e and f before b (the first render),
    // in their own order; c stays where it was submitted, behind b
    await new Promise((r) => setTimeout(r, 10));
    expect(queue.get(a.id)?.status).toBe('running');
    expect(
      queue
        .list()
        .filter((r) => r.status === 'queued')
        .map((r) => r.id)
        .sort(),
    ).toEqual([b.id, c.id, d.id, e.id, f.id].sort());
    release();
    await Promise.all([a, b, c, d, e, f].map((job) => queue.wait(job.id)));
    expect(order).toEqual(['render a', 'export e', 'export f', 'render b', 'sheet c', 'render d']);
    queue.close();
  });
});

describe('export job (gslides-parity SPEC 7.2.1, 7.3, 7.6)', () => {
  it('passes the parity round flags and the PDF format to the CLI', () => {
    const input = exportJobInput.parse({
      deckId: 'demo',
      format: 'pdf',
      appearance: 'light',
      includeSkipped: true,
      verify: true,
    });
    expect(exportJobArgs(input, '/decks/demo', '/work/out', true)).toEqual([
      'export',
      'pdf',
      '--deck',
      '/decks/demo',
      '--appearance',
      'light',
      '--include-skipped',
      '--verify',
      '--out',
      '/work/out',
      '--json',
    ]);
    const native = exportJobInput.parse({
      deckId: 'demo',
      format: 'pptx',
      mode: 'native',
      theme: ['light', 'dark'],
      tables: 'rows',
      includeNotes: true,
      slideIds: ['title', 'table'],
    });
    const args = exportJobArgs(native, '/decks/demo', '/work/out', false);
    expect(args.slice(0, 4)).toEqual(['export', 'pptx', 'title', 'table']);
    expect(args).toContain('--tables');
    expect(args[args.indexOf('--tables') + 1]).toBe('rows');
    expect(args).toContain('--include-notes');
    expect(args).not.toContain('--verify');
    expect(args).not.toContain('--include-skipped');
  });

  it('gates the verify pass on the tools its format needs', () => {
    const none = { soffice: null, pdftocairo: null, pdftoppm: null };
    expect(verifyToolsFor('pptx', { ...none, soffice: 'LibreOffice 25.2' })).toBe(true);
    expect(verifyToolsFor('pptx', { ...none, pdftoppm: 'pdftoppm 26.08' })).toBe(false);
    expect(verifyToolsFor('pdf', { ...none, pdftoppm: 'pdftoppm 26.08' })).toBe(true);
    expect(verifyToolsFor('pdf', { ...none, pdftocairo: 'pdftocairo 26.08' })).toBe(true);
    expect(verifyToolsFor('pdf', { ...none, soffice: 'LibreOffice 25.2' })).toBe(false);
    expect(verifySkippedNote(undefined, none, 'pdf')).toContain('the page count is the gate');
    expect(verifySkippedNote('native', none, 'pptx')).toContain(
      'native text placement is unverified',
    );
  });

  it('builds the read only slide measure command for a measure job (gslides-parity SPEC-2 1.3)', async () => {
    const { measureJobArgs, measureJobInput } = await import('./jobs/measure.ts');
    const input = measureJobInput.parse({ deckId: 'demo', slideIds: ['title', 'opener-brand'] });
    expect(measureJobArgs(input, '/decks/demo')).toEqual([
      'slide',
      'measure',
      'title',
      'opener-brand',
      '--deck',
      '/decks/demo',
      '--json',
    ]);
    expect(() => measureJobInput.parse({ deckId: 'demo', slideIds: [] })).toThrow();
  });

  it('keeps JPEG renders in their own cache folder with the .jpg extension', () => {
    const paths: WorkerPaths = { decksDir: '/d', workerDir: '/w', env: {} };
    expect(cacheDir(paths, 'demo', 7, 'light', 1)).toBe('/w/cache/demo/7/light@1x');
    expect(cacheDir(paths, 'demo', 7, 'dark', 2, 'jpg')).toBe('/w/cache/demo/7/dark@2x-jpg');
    expect(cacheFiles('/c', 'thesis', 'jpg').png).toBe('/c/thesis.jpg');
    expect(cacheFiles('/c', 'thesis').png).toBe('/c/thesis.png');
  });
});

describe('paths', () => {
  it('resolves decks by slug and reads the manifest head', () => {
    const dir = join(tmp, 'paths');
    const deck = join(dir, 'decks', 'demo');
    const paths: WorkerPaths = {
      decksDir: join(dir, 'decks'),
      workerDir: join(dir, 'work'),
      env: {},
    };
    expect(() => deckDirOf(paths, '../etc')).toThrow(RangeError);
    expect(() => deckDirOf(paths, 'demo')).toThrow(RangeError);
    mkdirSync(deck, { recursive: true });
    writeFileSync(
      join(deck, 'deck.json'),
      JSON.stringify({ id: 'demo', revision: 3, sections: [{ id: 's', slideIds: ['a', 'b'] }] }),
    );
    expect(deckDirOf(paths, 'demo')).toBe(deck);
    expect(readDeckHead(deck)).toEqual({ id: 'demo', revision: 3, order: ['a', 'b'] });
    expect(cacheDir(paths, 'demo', 3, 'dark', 2)).toBe(
      join(dir, 'work', 'cache', 'demo', '3', 'dark@2x'),
    );
    const defaults = defaultPaths({
      TURBOSLIDE_ROOT: '/r',
      TURBOSLIDE_DECKS_DIR: '/d',
      TURBOSLIDE_WORKER_DIR: '/w',
    });
    expect(defaults.decksDir).toBe('/d');
    expect(defaults.workerDir).toBe('/w');
    const bin = turboslideBin({});
    expect(bin.args[0]).toMatch(/apps\/cli\/bin\/turboslide\.mjs$/);
    expect(turboslideBin({ TURBOSLIDE_BIN: '/usr/local/bin/turboslide' })).toEqual({
      command: '/usr/local/bin/turboslide',
      args: [],
    });
    /* a server bundle without import.meta.resolve (Next's Turbopack build) finds the checkout's
       CLI from TURBOSLIDE_ROOT, so a checkout's studio still spawns it (SPEC 3.3 item 7) */
    const checkout = join(dir, 'checkout');
    mkdirSync(join(checkout, 'apps', 'cli'), { recursive: true });
    mkdirSync(join(checkout, 'apps', 'studio'), { recursive: true });
    writeFileSync(join(checkout, 'pnpm-workspace.yaml'), 'packages: []\n');
    writeFileSync(join(checkout, 'apps', 'cli', 'package.json'), '{"name":"@turboslide/cli"}\n');
    const studio = { TURBOSLIDE_ROOT: join(checkout, 'apps', 'studio') };
    expect(cliPackagePath(studio, null)).toBe(join(checkout, 'apps', 'cli', 'package.json'));
    expect(cliPackagePath({ TURBOSLIDE_ROOT: join(dir, 'work') }, null)).toBeNull();
  });
});

describe('server and clients', () => {
  it('serves health, jobs, files and one slide render over HTTP, with the token when set', async () => {
    const dir = join(tmp, 'server');
    const paths = fakePaths(dir);
    const queue = createQueue({ dir: paths.workerDir });
    const server = createWorkerServer({
      queue,
      paths,
      token: 'secret',
      runners: fakeRunners(paths),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      // /healthz answers ok alone, with no bearer and no version (HR-PS#11a, CRIT-M8); the
      // versions, the paths and the queue are /status, behind the bearer
      const healthz = await fetch(`${base}/healthz`);
      expect(healthz.status).toBe(200);
      expect(await healthz.json()).toEqual({ ok: true });
      expect((await fetch(`${base}/status`)).status).toBe(401);
      const status = (await (
        await fetch(`${base}/status`, { headers: { authorization: 'Bearer secret' } })
      ).json()) as { ok: boolean; node: string; tools: unknown; queue: { total: number } };
      expect(status.ok).toBe(true);
      expect(status.node).toBe(process.version);
      expect(status.queue.total).toBe(0);
      expect((await fetch(`${base}/jobs`)).status).toBe(401);
      for (const path of ['/cache/demo/7/light@1x/x.png', '/render/demo/x', '/jobs/zzz'])
        expect((await fetch(`${base}${path}`)).status).toBe(401);
      // wrong bearers of the right length in characters and in bytes (HR-SA#1)
      for (const wrong of ['Bearer secreT', 'Bearer s\u00e9cret', 'Bearer s\u00e9cre'])
        expect((await fetch(`${base}/jobs`, { headers: { authorization: wrong } })).status).toBe(
          401,
        );
      const auth = { authorization: 'Bearer secret' };
      const bad = await fetch(`${base}/jobs`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'nope' }),
      });
      expect(bad.status).toBe(400);
      const submitted = await fetch(`${base}/jobs`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'export', deckId: 'demo', format: 'pptx' }),
      });
      expect(submitted.status).toBe(202);
      const job = (await submitted.json()) as { id: string; status: string; files: string };
      expect(job.status).toBe('queued');
      const done = (await (
        await fetch(`${base}/jobs/${job.id}/wait`, { headers: auth })
      ).json()) as { status: string; result: unknown };
      expect(done.status).toBe('done');
      expect(done.result).toEqual({ echoed: { deckId: 'demo', format: 'pptx' } });
      expect((await fetch(`${base}/jobs/zzz`, { headers: auth })).status).toBe(404);
      expect(
        (await fetch(`${base}/jobs/${job.id}/files/../../../etc/passwd`, { headers: auth })).status,
      ).toBe(404);

      const png = await fetch(`${base}/render/demo/content-rule?theme=dark`, { headers: auth });
      expect(png.status).toBe(200);
      expect(png.headers.get('content-type')).toBe('image/png');
      const header = JSON.parse(png.headers.get('x-turboslide-record') ?? '{}') as RenderRecord;
      expect(header.slideId).toBe('content-rule');
      expect(header.theme).toBe('dark');
      expect(Buffer.from(await png.arrayBuffer()).equals(PNG)).toBe(true);
      const asJson = (await (
        await fetch(`${base}/render/demo/content-rule?format=json`, { headers: auth })
      ).json()) as { imageUrl: string; record: RenderRecord };
      expect(asJson.imageUrl).toBe('/cache/demo/7/light@1x/content-rule.png');
      const cached = await fetch(`${base}${asJson.imageUrl}`, { headers: auth });
      expect(cached.status).toBe(200);
      expect((await fetch(`${base}/render/demo/..x`, { headers: auth })).status).toBe(400);

      // the HTTP client speaks the same protocol
      const client = createWorkerClient({
        env: { TURBOSLIDE_WORKER_URL: base, TURBOSLIDE_WORKER_TOKEN: 'secret' },
      });
      expect(client.mode).toBe('http');
      expect(((await client.health()) as { node?: string }).node).toBe(process.version);
      const rendered = await client.renderSlide({
        deckId: 'demo',
        slideId: 'thesis',
        theme: 'light',
        scale: 1,
      });
      expect(rendered.record.slideId).toBe('thesis');
      expect(Buffer.from(rendered.png).equals(PNG)).toBe(true);
      const listed = await client.list('render');
      expect(listed.length).toBeGreaterThanOrEqual(3);
      expect(await client.job('missing')).toBeNull();
    } finally {
      queue.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('runs the same jobs in process when no worker URL is set', async () => {
    const dir = join(tmp, 'local');
    const paths = fakePaths(dir);
    const client = createWorkerClient({ env: {}, paths, runners: fakeRunners(paths) });
    expect(client.mode).toBe('local');
    const job = await client.submit('export', { deckId: 'demo' });
    const done = await client.wait(job.id);
    expect(done.status).toBe('done');
    expect((await client.job(job.id))?.id).toBe(job.id);
    const rendered = await client.renderSlide({
      deckId: 'demo',
      slideId: 'why',
      theme: 'light',
      scale: 1,
    });
    expect(rendered.record.image).toMatch(/why\.png$/);
    expect(Buffer.from(rendered.png).equals(PNG)).toBe(true);
    const health = (await client.health()) as { mode: string };
    expect(health.mode).toBe('local');
  });
});

describe('hardening HR-PS#11a: the worker starts with its token or on 127.0.0.1 alone (CRIT-M8)', () => {
  const token = 'w'.repeat(WORKER_TOKEN_MIN_LENGTH);

  it('refuses to start without the token unless --local, which binds 127.0.0.1', () => {
    // origin/main 8c9465b6: a worker with no TURBOSLIDE_WORKER_TOKEN served every route to
    // whoever reached its port, on the host the variable named (the image sets 0.0.0.0)
    expect(() => workerStart([], { TURBOSLIDE_WORKER_HOST: '0.0.0.0' })).toThrow(
      /needs TURBOSLIDE_WORKER_TOKEN/,
    );
    expect(() => workerStart([], { TURBOSLIDE_WORKER_TOKEN: 'short' })).toThrow(
      /at least 32 characters/,
    );
    expect(workerStart([LOCAL_FLAG], { TURBOSLIDE_WORKER_HOST: '0.0.0.0' })).toEqual({
      host: '127.0.0.1',
      port: 4322,
      token: undefined,
      local: true,
    });
    expect(
      workerStart([], {
        TURBOSLIDE_WORKER_TOKEN: token,
        TURBOSLIDE_WORKER_HOST: '0.0.0.0',
        TURBOSLIDE_WORKER_PORT: '4400',
      }),
    ).toEqual({ host: '0.0.0.0', port: 4400, token, local: false });
    expect(() =>
      workerStart([], { TURBOSLIDE_WORKER_TOKEN: token, TURBOSLIDE_WORKER_PORT: 'x' }),
    ).toThrow(/must be a port number/);
    const paths = fakePaths(join(tmp, 'no-token'));
    const queue = createQueue({ dir: paths.workerDir });
    try {
      expect(() => createWorkerServer({ queue, paths })).toThrow(/needs a bearer token/);
      expect(() => createWorkerServer({ queue, paths, local: true }).close()).not.toThrow();
    } finally {
      queue.close();
    }
  });

  it('the process exits 1 without the token, naming the variable and not the value', () => {
    const main = join(dirname(fileURLToPath(import.meta.url)), 'main.ts');
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env))
      if (value !== undefined && !key.startsWith('TURBOSLIDE_')) env[key] = value;
    const refused = spawnSync(process.execPath, [main], {
      env: { ...env, TURBOSLIDE_WORKER_DIR: join(tmp, 'refused') },
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toMatch(
      /refuses to start: The render worker needs TURBOSLIDE_WORKER_TOKEN/,
    );
  });

  it('a wrong bearer as long as the token is 401 on every route but /healthz', async () => {
    const paths = fakePaths(join(tmp, 'bearer'));
    const queue = createQueue({ dir: paths.workerDir });
    const server = createWorkerServer({ queue, paths, token, runners: fakeRunners(paths) });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    const wrong = { authorization: `Bearer ${'x'.repeat(WORKER_TOKEN_MIN_LENGTH)}` };
    try {
      for (const path of [
        '/status',
        '/jobs',
        '/jobs/zzz/files/a.png',
        '/cache/a.png',
        '/render/demo/x',
      ])
        expect((await fetch(`${base}${path}`, { headers: wrong })).status).toBe(401);
      const posted = await fetch(`${base}/jobs`, {
        method: 'POST',
        headers: { ...wrong, 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'export', deckId: 'demo' }),
      });
      expect(posted.status).toBe(401);
      expect(queue.list()).toHaveLength(0);
      const health = await fetch(`${base}/healthz`, { headers: wrong });
      const text = await health.text();
      expect(health.status).toBe(200);
      expect(JSON.parse(text)).toEqual({ ok: true });
      expect(text).not.toMatch(/version|node|tools|soffice|pdftoppm|chrome|queue|decks/i);
    } finally {
      queue.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
