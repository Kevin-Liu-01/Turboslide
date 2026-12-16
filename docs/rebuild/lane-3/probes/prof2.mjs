// The harness's cold then warm visit of decks->new in one context: hover 300 ms, a real click,
// click to the first frame with the title row, CPU self time by script, requests after the click.
import { chromium } from 'playwright-core';
const [base, sel = '[data-control="home.blank"]'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.TURBOSLIDE_CHROME });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  addEventListener(
    'click',
    (e) => {
      const t0 = e.timeStamp;
      const tick = () => {
        const el = document.querySelector('.ts-title-row');
        if (el && el.getClientRects().length) window.__frame = performance.now() - t0;
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    true,
  );
});
for (const visit of ['cold', 'warm', 'warm2']) {
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await p.goto(base + '/decks', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1000);
  const after = [];
  p.on('request', (r) =>
    after.push(`${r.resourceType()} ${new URL(r.url()).pathname.slice(0, 60)}`),
  );
  await p.hover(sel);
  await p.waitForTimeout(300);
  after.length = 0;
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await p.click(sel);
  await p.waitForFunction(() => window.__frame !== undefined, null, { timeout: 30000 });
  const ms = await p.evaluate(() => window.__frame);
  const { profile } = await cdp.send('Profiler.stop');
  const dt = profile.timeDeltas;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const u = n.callFrame.url
      ? n.callFrame.url.replace(/^.*\/chunks\//, '') + ' ' + n.callFrame.functionName
      : `(${n.callFrame.functionName || 'native'})`;
    self.set(u, (self.get(u) ?? 0) + (dt[i] ?? 0) / 1000);
  });
  const top = [...self.entries()]
    .filter(([u]) => !u.startsWith('(('))
    .sort((x, y) => y[1] - x[1])
    .slice(0, 10)
    .map(([u, v]) => `${u} ${v.toFixed(1)}`);
  console.log(
    `${visit}: title row ${ms.toFixed(1)} ms after the click; requests: ${after.slice(0, 12).join(', ') || 'none'}\n  ${top.join('\n  ')}`,
  );
  await p.close();
}
await b.close();
