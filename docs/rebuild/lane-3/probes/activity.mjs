// Activity check: the editor's room closes when /edit is hidden and opens when it shows again.
import { chromium } from 'playwright-core';
const BASE = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.TURBOSLIDE_CHROME });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const open = new Map();
const log = [];
const t0 = Date.now();
const ts = () => Date.now() - t0;
page.on('request', (r) => {
  if (
    r.resourceType() === 'fetch' ||
    r.resourceType() === 'websocket' ||
    r.resourceType() === 'eventsource'
  )
    open.set(r, ts());
});
const done = (kind) => (r) => {
  if (open.has(r)) {
    const u = new URL(r.url());
    if (ts() - open.get(r) > 2000)
      log.push(`${ts()} ${kind} after ${ts() - open.get(r)} ms ${u.pathname}`);
    open.delete(r);
  }
};
page.on('requestfinished', done('finished'));
page.on('requestfailed', done('failed'));
page.on('websocket', (ws) => {
  log.push(`${ts()} ws open ${new URL(ws.url()).pathname}`);
  ws.on('close', () => log.push(`${ts()} ws close`));
});
const ready = () =>
  page.waitForFunction(
    () =>
      Boolean(window.turboslide?.studio) &&
      Boolean(document.querySelector('.pt-viewer[data-settled]')),
    null,
    { timeout: 170000 },
  );
let id = null;
try {
  await page.goto(BASE + '/new', { waitUntil: 'commit' });
  await ready();
  await page.evaluate(async () => {
    const s = window.turboslide.studio;
    const i = await s.invoke('deck.info', {});
    await s.invoke('slide.new', { layout: 'title', baseRevision: i.revision ?? 0 });
  });
  await page.waitForURL(/\/edit\//, { timeout: 60000 });
  id = decodeURIComponent(new URL(page.url()).pathname.split('/')[2]);
  await page.waitForTimeout(4000);
  const openStreams = () =>
    [...open.entries()]
      .filter(([, at]) => ts() - at > 2000)
      .map(([r]) => new URL(r.url()).pathname);
  log.push(`${ts()} on /edit, long requests open: ${JSON.stringify(openStreams())}`);
  await page.evaluate(() => {
    window.__mark = 'kept';
  });
  await page.locator('[data-control="title.home"]').click();
  await page.waitForURL(/\/decks$/);
  await page.waitForTimeout(5000);
  log.push(
    `${ts()} on /decks, long requests open: ${JSON.stringify(openStreams())}; editor hidden in DOM: ${await page.evaluate(() => document.querySelectorAll('.ts-title-row').length)}`,
  );
  await page.locator(`[data-control="home.open.${id}"]`).click();
  await page.waitForURL(/\/edit\//);
  await page.waitForTimeout(5000);
  log.push(
    `${ts()} back on /edit, long requests open: ${JSON.stringify(openStreams())}; same document: ${await page.evaluate(() => window.__mark)}`,
  );
} finally {
  if (id) {
    const post = (action, body) =>
      fetch(`${BASE}/api/actions/${action}?deck=${id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-turboslide-author': 'agent:lane3' },
        body: JSON.stringify(body),
      }).then((r) => r.json());
    const info = await post('deck.info', {});
    const t = await post('deck.trash', { id, baseRevision: info.revision ?? 0 });
    const r = await post('deck.remove', {
      id,
      confirm: true,
      baseRevision: t.revision ?? info.revision ?? 0,
    });
    log.push(`cleanup ${id}: ${JSON.stringify(r)}`);
  }
  console.log(log.join('\n'));
  await b.close();
}
