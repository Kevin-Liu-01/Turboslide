// Shots, a motion strip and frame timing of one direction: node src/check.mjs <name> [shots|perf]
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire('/Users/kevinliu/repos/Turboslide/.claude/worktrees/deps-audit/package.json')('playwright-core');
const n = process.argv[2], out = process.env.HOME + '/k7-rescue/turboslide-redesign/new/' + n; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ headless: true }); const url = 'file://' + path.resolve(import.meta.dirname, '..', n + '.html');
const mkp = async (w, h, theme) => { const c = await b.newContext({ viewport: { width: w, height: h + 36 }, colorScheme: theme, hasTouch: w < 500 }); const p = await c.newPage(); p.on('pageerror', (e) => console.log('ERR', w, theme, e.message)); await p.goto(url); await p.waitForTimeout(500); return p; };
await Promise.all([[1440, 900, 'light'], [1440, 900, 'dark'], [730, 900, 'light'], [390, 808, 'light']].map(async ([w, h, t]) => {
  const p = await mkp(w, h, t), s = (x) => p.screenshot({ path: `${out}/${w}-${t}-${x}.png` }), ev = (f) => p.evaluate(f), z = () => p.waitForTimeout(650);
  await s('1decks'); if (n === 'stack') { await ev(() => { S.hover = 1; sync('hover'); }); await z(); await s('2hover'); }
  await ev(() => ACT.open('0')); if (w === 1440 && t === 'light') for (let i = 0; i < 6; i++) { await s('m' + i); } await z(); await s('3edit');
  await ev(() => select(slide().els[1].id)); await z(); await s('4select');
  await ev(() => { select(null); panel('share'); }); await z(); await s('5share'); await ev(() => panel('share')); await ev(() => panel('menu')); await z(); await s('6menu'); await ev(() => ACT.close());
  await ev(() => at(2)); await z(); await s('7slide3'); await ev(() => ops.del()); await z(); await s('7toast'); await ev(() => undo());
  await ev(() => go('show')); await z(); await s('8show'); await ev(() => go('edit')); await z(); await ev(() => { go('decks'); }); await z(); await ev(() => ACT.open('1')); await z(); await s('9other');
}));
await b.close();
