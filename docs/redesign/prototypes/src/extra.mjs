import { createRequire } from 'node:module'; import path from 'node:path';
const { chromium } = createRequire('/Users/kevinliu/repos/Turboslide/.claude/worktrees/deps-audit/package.json')('playwright-core');
const b = await chromium.launch(), out = process.env.HOME + '/k7-rescue/turboslide-redesign/new/x-';
await Promise.all([['bar', 1440, 936], ['bar', 390, 844], ['wash', 1440, 936], ['stack', 1440, 936]].map(async ([n, w, h]) => { const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log(n, e.message)); await p.goto('file://' + path.resolve(import.meta.dirname, '..', n + '.html')); await p.waitForTimeout(400); const s = (x) => p.screenshot({ path: `${out}${n}-${w}-${x}.png` }), z = (t = 600) => p.waitForTimeout(t);
  await p.evaluate(() => ACT.open('2')); await z(); await p.keyboard.press('Meta+k'); await z(); await s('find'); await p.keyboard.press('Escape'); if (n === 'bar') { await p.evaluate(() => panel('slides')); await z(); await s('slides'); await p.evaluate(() => { panel('slides'); at(1); }); await z(60); await s('wipe'); } else { await p.evaluate(() => at(1)); await z(70); await s('wipe'); }
  await z(); await p.evaluate(() => go('show')); await z(); await p.evaluate(() => at(2)); await z(60); await s('show'); await p.evaluate(() => { go('edit'); ACT.fresh(); }); await z(); await s('new'); }));
await b.close();
