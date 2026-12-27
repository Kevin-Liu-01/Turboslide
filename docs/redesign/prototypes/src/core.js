// The shared machine under all three directions: the decks, the one spring, direct editing of a
// slide, undo, and the scenes. A direction draws itself from S in D.sync() and owns every pixel.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mk = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const app = $('#app');
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const S = { scene: 'decks', d: 0, i: 0, sel: null, edit: false, panel: null, q: '', hover: -1, drag: null, w: 0, h: 0, size: 'l' };
const deck = () => DECKS[S.d];
const slide = () => deck().slides[S.i];
const found = () => DECKS.map((d, k) => k).filter((k) => DECKS[k].name.toLowerCase().includes(S.q.toLowerCase()));

/* ---- one spring. It starts from the value and the velocity on screen, so a new target at any
   moment bends the motion instead of restarting it. ---- */
const moving = new Set();
let raf = 0, last = 0;
const EPS = { s: 0.0004, o: 0.004, r: 0.02 };
class Spring {
  constructor(v, draw) { this.v = { ...v }; this.t = { ...v }; this.d = {}; this.draw = draw; this.w = 18; this.z = 1; }
  to(t, { r = 0.36, z = 1, now = false } = {}) {
    Object.assign(this.t, t);
    if (now || RM.matches) { Object.assign(this.v, this.t); this.d = {}; moving.delete(this); this.draw(this.v, true); return this; }
    this.w = (2 * Math.PI) / r; this.z = z;
    let far = false;
    for (const k in this.t) if (Math.abs(this.t[k] - this.v[k]) > (EPS[k] || 0.15) || Math.abs(this.d[k] || 0) > 1) far = true;
    if (far) { moving.add(this); if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
    return this;
  }
  step(dt) {
    let rest = true;
    for (const k in this.t) {
      let x = this.v[k] - this.t[k], u = this.d[k] || 0;
      for (let n = 0; n < 4; n++) { const a = -this.w * this.w * x - 2 * this.z * this.w * u; u += (a * dt) / 4; x += (u * dt) / 4; }
      if (Math.abs(x) < (EPS[k] || 0.15) && Math.abs(u) < (EPS[k] || 0.15) * 40) { x = 0; u = 0; } else rest = false;
      this.v[k] = this.t[k] + x; this.d[k] = u;
    }
    this.draw(this.v, rest);
    return rest;
  }
}
function tick(t) {
  const dt = Math.min(0.032, (t - last) / 1000 || 0.016); last = t;
  for (const s of [...moving]) if (s.step(dt)) moving.delete(s);
  raf = moving.size ? requestAnimationFrame(tick) : 0;
}

/* ---- slides ---- */
const FONT = { Inter: "'Inter'", Garamond: "'Garamond'", Bricolage: "'Bricolage'", Geist: "'Geist'" };
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
function elHTML(e, s) {
  const box = `left:${e.x}px;top:${e.y}px;width:${e.w}px;${e.h ? `height:${e.h}px;` : ''}`;
  if (e.t === 'text') return `<div class="e tx${e.text ? '' : ' ph'}" data-e="${e.id}" data-ph="${e.ph || 'Text'}" style="${box}font-size:${e.size}px;font-weight:${e.wt};text-align:${e.al};line-height:${e.lh};color:${e.color || s.fg}">${esc(e.text)}</div>`;
  if (e.t === 'img') return `<div class="e im" data-e="${e.id}" style="${box}background-image:var(--p-${e.src})"></div>`;
  return `<div class="e" data-e="${e.id}" style="${box}background:${e.color};${e.t === 'oval' ? 'border-radius:50%' : ''}"></div>`;
}
const fill = (n, s, dk) => { n.style.background = s.bg; n.style.fontFamily = FONT[dk.font] + ', Inter, sans-serif'; n.innerHTML = s.els.map((e) => elHTML(e, s)).join(''); };
const views = new Map(); // slide id -> views
function view(s, dk, cls = '') {
  const el = mk(`<div class="sl ${cls}" data-s="${s.id}"></div>`);
  fill(el, s, dk);
  const v = { el, s, dk, z: 0 };
  v.sp = new Spring({ x: 0, y: 0, w: 160, r: 0, o: 0 }, (q, rest) => {
    const k = q.w / 1600;
    el.style.transform = `translate(${q.x + q.w / 2 - 800}px,${q.y + (q.w * 9) / 32 - 450}px) rotate(${q.r}deg) scale(${k})`;
    el.style.opacity = q.o;
    el.style.visibility = q.o < 0.01 && rest ? 'hidden' : 'visible';
    el.style.willChange = rest ? '' : 'transform,opacity';
    if (rest && el.classList.contains('live')) el.style.setProperty('--k', 1 / k);
  });
  v.sp.draw(v.sp.v, true);
  if (!views.has(s.id)) views.set(s.id, new Set());
  views.get(s.id).add(v);
  return v;
}
const drop = (v) => { v.el.remove(); views.get(v.s.id)?.delete(v); };
const redraw = (s) => { for (const v of views.get(s.id) || []) fill(v.el, s, v.dk); if (s === slide()) ring(); };

/* ---- undo. A snapshot before every change; a restore springs like any other change. ---- */
const past = [], future = [];
const shot = () => JSON.stringify({ d: S.d, i: S.i, slides: deck().slides });
const mark = () => { past.push(shot()); future.length = 0; if (past.length > 80) past.shift(); };
function restore(from, into) {
  const j = from.pop(); if (!j) return;
  const o = JSON.parse(j); if (o.d !== S.d) return;
  into.push(shot()); S.sel = null; S.edit = false;
  const old = new Map(deck().slides.map((s) => [s.id, s]));
  deck().slides = o.slides.map((n) => { const s = old.get(n.id); if (!s) return n; const same = JSON.stringify(s) === JSON.stringify(n); Object.assign(s, n); if (!same) redraw(s); return s; });
  S.i = clamp(o.i, 0, deck().slides.length - 1); say(null); sync('undo');
}

/* ---- selection and direct editing on the live slide ---- */
const el = () => slide()?.els.find((e) => e.id === S.sel);
const live = () => $('.sl.live');
const node = (id = S.sel) => id && live()?.querySelector(`[data-e="${id}"]`);
const hOf = (e) => e.h || node(e.id)?.offsetHeight || 60;
function ring() {
  $$('.ring').forEach((n) => n.remove());
  const e = el(), l = live(); if (!e || !l || S.scene !== 'edit') return;
  const r = mk(`<div class="ring${S.edit ? ' typing' : ''}">${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((h) => `<i class="h h-${h}" data-h="${h}"></i>`).join('')}</div>`);
  r.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${hOf(e)}px`;
  l.append(r);
}
const k = () => { const l = live(); return l ? l.getBoundingClientRect().width / 1600 : 1; };
const select = (id) => { if (S.sel === id) return; finish(); S.sel = id; ring(); D.select?.(); };
function type(id, x, y) {
  S.sel = id; S.edit = true; ring();
  const n = node(); mark(); n.classList.remove('ph'); n.contentEditable = 'plaintext-only'; n.focus({ preventScroll: true });
  const c = x != null && document.caretPositionFromPoint?.(x, y), g = getSelection();
  if (c && n.contains(c.offsetNode)) g.collapse(c.offsetNode, c.offset); else { g.selectAllChildren(n); g.collapseToEnd(); }
  n.oninput = () => { const e = el(); if (!e) return; e.text = n.innerText.replace(/\n$/, ''); const r = $('.ring'); if (r) r.style.height = n.offsetHeight + 'px'; for (const v of views.get(slide().id)) if (!v.el.classList.contains('live')) fill(v.el, slide(), v.dk); D.typed?.(); };
  D.select?.();
}
function finish() { if (!S.edit) return; S.edit = false; const n = node(); if (n) { n.contentEditable = 'false'; n.oninput = null; n.blur(); } getSelection().removeAllRanges(); redraw(slide()); D.select?.(); }
function guide(gx, gy) {
  const l = live(); $$('.gd', l).forEach((g) => g.remove());
  if (gx != null) l.append(mk(`<b class="gd gx" style="left:${gx}px"></b>`));
  if (gy != null) l.append(mk(`<b class="gd gy" style="top:${gy}px"></b>`));
}
function snap(e, h, tol) {
  const xs = [800, 96, 1504], ys = [450, 84, 816];
  for (const o of slide().els) if (o !== e && !(o.w > 1500 && o.h > 800)) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); const oh = hOf(o); ys.push(o.y, o.y + oh / 2, o.y + oh); }
  let gx = null, gy = null, b = tol;
  for (const f of [0, 0.5, 1]) for (const v of xs) { const q = Math.abs(e.x + e.w * f - v); if (q < b) { b = q; gx = [v, v - e.w * f]; } }
  b = tol;
  for (const f of [0, 0.5, 1]) for (const v of ys) { const q = Math.abs(e.y + h * f - v); if (q < b) { b = q; gy = [v, v - h * f]; } }
  if (gx) e.x = Math.round(gx[1]); if (gy) e.y = Math.round(gy[1]);
  guide(gx?.[0], gy?.[0]);
}
function stageDown(ev) {
  const l = ev.target.closest?.('.sl.live');
  if (!l || S.scene !== 'edit' || ev.button) return false;
  const hd = ev.target.dataset.h, hit = ev.target.closest('[data-e]'), rg = ev.target.closest('.ring');
  if (S.edit && (hit?.dataset.e === S.sel)) return true;
  let id = hit?.dataset.e;
  if (rg) id = S.sel;
  const e0 = slide().els.find((x) => x.id === id);
  if (!id || (e0.t === 'img' && e0.w > 1500 && S.sel !== id)) { // the ground picture takes a second look only when nothing sits above it
    if (!id) { finish(); select(null); return true; }
  }
  const was = S.sel === id; finish(); if (!was) select(id);
  ev.preventDefault();
  const e = el(), o = { ...e, h: hOf(e) }, z = k(), sx = ev.clientX, sy = ev.clientY; let moved = false;
  const mv = (m) => {
    const dx = (m.clientX - sx) / z, dy = (m.clientY - sy) / z;
    if (!moved) { if (Math.hypot(m.clientX - sx, m.clientY - sy) < 4) return; moved = true; mark(); app.classList.add('dragging'); D.select?.(); }
    if (hd) {
      const W = hd.includes('w'), E = hd.includes('e'), N = hd.includes('n'), B = hd.includes('s');
      e.w = Math.max(40, Math.round(o.w + (E ? dx : W ? -dx : 0))); if (W) e.x = Math.round(o.x + o.w - e.w);
      if (e.t !== 'text') { e.h = Math.max(12, Math.round(o.h + (B ? dy : N ? -dy : 0))); if (N) e.y = Math.round(o.y + o.h - e.h); if (e.t === 'img' && hd.length === 2) { e.h = Math.round((e.w * o.h) / o.w); if (N) e.y = Math.round(o.y + o.h - e.h); } }
      else if (hd.length === 2) { const f = e.w / o.w; e.size = clamp(Math.round(o.size * f), 12, 400); }
    } else { e.x = Math.round(o.x + dx); e.y = Math.round(o.y + dy); if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) e.y = o.y; else e.x = o.x; } if (!m.metaKey) snap(e, o.h, 7 / z); else guide(); }
    const n = node(); n.style.left = e.x + 'px'; n.style.top = e.y + 'px'; n.style.width = e.w + 'px'; if (e.h) n.style.height = e.h + 'px'; if (e.size) n.style.fontSize = e.size + 'px';
    const r = $('.ring'); if (r) r.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${hOf(e)}px`;
  };
  const up = (u) => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); app.classList.remove('dragging');
    if (moved) { guide(); redraw(slide()); D.select?.(); } else if (was && e.t === 'text' && !hd) type(e.id, u.clientX, u.clientY);
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  return true;
}

/* ---- slides in the deck ---- */
const syncDeck = (why) => { D.deck?.(); sync(why); };
const ops = {
  add() { mark(); const d = deck().d; deck().slides.splice(S.i + 1, 0, S_(d, [T(96, 84, 1300, '', 64, { wt: d.wt, ph: 'Title' }), T(96, 260, 1100, '', 38, { wt: 400, ph: 'Text', lh: 1.35 })])); S.i++; S.sel = null; syncDeck('add'); },
  dup() { mark(); const c = JSON.parse(JSON.stringify(slide())); c.id = 's' + ++_id; c.els.forEach((e) => (e.id = 'e' + ++_id)); deck().slides.splice(S.i + 1, 0, c); S.i++; syncDeck('add'); },
  del() { if (deck().slides.length < 2) return; mark(); finish(); S.sel = null; deck().slides.splice(S.i, 1); S.i = Math.min(S.i, deck().slides.length - 1); syncDeck('del'); say('Slide deleted', 'Undo', undo); },
  move(a, b) { if (a === b) return; mark(); const cur = slide(), s = deck().slides; s.splice(b, 0, s.splice(a, 1)[0]); S.i = s.indexOf(cur); syncDeck('move'); },
};
const undo = () => { finish(); restore(past, future); D.deck?.(); sync('undo'); };
const redo = () => { finish(); restore(future, past); D.deck?.(); sync('undo'); };
let sayT = 0;
function say(text, label, fn) { clearTimeout(sayT); D.say?.(text, label, fn); if (text) sayT = setTimeout(() => D.say?.(null), 4200); }

function insert(kind) {
  mark(); const d = deck().d; let e;
  if (kind === 'text') e = T(500, 400, 600, '', 56, { wt: d.wt, ph: 'Text' });
  else if (kind === 'rect') e = R(600, 300, 400, 300, d.ac);
  else if (kind === 'oval') e = { ...R(620, 270, 360, 360, d.ac), t: 'oval' };
  else if (kind === 'line') e = R(500, 446, 600, 8, d.fg);
  else e = P(480, 270, 640, 360, kind);
  slide().els.push(e); finish(); S.sel = null; redraw(slide()); select(e.id);
  if (kind === 'text') type(e.id);
}
const setEl = (o) => { const e = el(); if (!e) return; if (!S.edit) mark(); Object.assign(e, o); if (S.edit) { const n = node(); if (o.wt) n.style.fontWeight = o.wt; if (o.size) n.style.fontSize = o.size + 'px'; if (o.color) n.style.color = o.color; if (o.al) n.style.textAlign = o.al; ring(); } else redraw(slide()); D.select?.(); };
const setBg = (bg) => { mark(); const c = parseInt(bg.slice(1), 16), L = (0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255; slide().bg = bg; slide().fg = L > 0.55 ? '#0b0b0c' : '#ffffff'; redraw(slide()); sync('bg'); };

/* ---- scenes ---- */
let D;
const sync = (why) => { app.dataset.scene = S.scene; app.dataset.panel = S.panel || ''; D.sync(why); };
function go(scene) {
  if (scene === S.scene) return;
  finish(); S.sel = null; ring(); S.panel = null; S.hover = -1; const from = S.scene; S.scene = scene; clearTimeout(idle); app.classList.remove('idle'); say(null); sync(from + '>' + scene);
}
const at = (i, fast) => { i = clamp(i, 0, deck().slides.length - 1); if (i === S.i) return; finish(); S.sel = null; ring(); const p = S.i; S.i = i; S.from = p; sync(fast ? 'fast' : 'slide'); };
const open = (d) => { if (S.d !== d) { S.d = d; S.i = 0; past.length = future.length = 0; } D.deck?.(); go('edit'); };
const panel = (p) => { S.panel = S.panel === p ? null : p; sync('panel'); };
let newN = 0;
const ACT = {
  home: () => go('decks'), open: (v) => open(+v), slide: (v) => at(+v), prev: () => at(S.i - 1), next: () => at(S.i + 1), present: () => go('show'), exit: () => go('edit'),
  add: ops.add, dup: ops.dup, del: ops.del, undo, redo, insert: (v) => { S.panel = null; sync('panel'); insert(v); }, panel, close: () => { S.panel = null; sync('panel'); },
  bold: () => setEl({ wt: el().wt >= 600 ? 400 : 700 }), size: (v) => setEl({ size: clamp(Math.round(el().size * (+v > 0 ? 1.12 : 1 / 1.12)), 12, 400) }), color: (v) => setEl({ color: v }), align: (v) => setEl({ al: v }),
  eldel: () => { mark(); finish(); slide().els = slide().els.filter((e) => e.id !== S.sel); S.sel = null; redraw(slide()); D.select?.(); },
  eldup: () => { mark(); const c = { ...el(), id: 'e' + ++_id }; c.x += 40; c.y += 40; slide().els.push(c); redraw(slide()); select(c.id); },
  front: () => { mark(); const e = el(), a = slide().els; a.splice(a.indexOf(e), 1); a.push(e); redraw(slide()); },
  back: () => { mark(); const e = el(), a = slide().els; a.splice(a.indexOf(e), 1); a.unshift(e); redraw(slide()); },
  bg: setBg, theme: () => theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'),
  copy: (v, b) => { b.dataset.done = '1'; setTimeout(() => delete b.dataset.done, 1400); },
  fresh: () => { finish(); S.sel = null; S.panel = null; const inEdit = S.scene === 'edit'; DECKS.unshift(blankDeck(++newN)); S.d++; S.d = 0; S.i = 0; past.length = 0; D.decks?.(); D.deck?.(); inEdit ? sync('new') : go('edit'); const e = slide().els[0]; if (matchMedia('(pointer:fine)').matches) requestAnimationFrame(() => S.scene === 'edit' && type(e.id)); },
};
const theme = (t) => { document.documentElement.dataset.theme = t; try { localStorage.setItem('proto-theme', t); } catch {} $('#p-theme').textContent = t === 'dark' ? 'Light' : 'Dark'; D?.theme?.(); };

document.addEventListener('pointerdown', (ev) => {
  const b = ev.target.closest('button,[data-act]');
  if (b?.closest('.keep')) ev.preventDefault();
  if (stageDown(ev)) { if (S.panel) { S.panel = null; sync('panel'); } return; }
  if (D.down?.(ev)) return;
  if (S.scene === 'edit' && !ev.target.closest('.pop,button,input,textarea,.keep') && app.contains(ev.target)) { finish(); select(null); if (S.panel) { S.panel = null; sync('panel'); } }
  if (S.scene === 'decks' && S.panel && !ev.target.closest('.pop,button')) { S.panel = null; sync('panel'); }
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]');
  if (b && !b.disabled) { const [a, v] = b.dataset.act.split(':'); ACT[a]?.(v, b); return; }
  if (S.scene === 'show' && app.contains(ev.target) && !ev.target.closest('button')) at(S.i + (ev.clientX - app.getBoundingClientRect().left < S.w * 0.25 ? -1 : 1));
});
let idle = 0;
app.addEventListener('pointermove', () => { if (S.scene !== 'show') return; app.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => app.classList.add('idle'), 1800); });
document.addEventListener('keydown', (ev) => {
  const m = ev.metaKey || ev.ctrlKey, f = ev.target.matches?.('input,textarea'), K = ev.key;
  if (m && K.toLowerCase() === 'k') { ev.preventDefault(); panel('find'); return; }
  if (m && K.toLowerCase() === 'z') { if (f) return; ev.preventDefault(); ev.shiftKey ? redo() : undo(); return; }
  if (K === 'Escape') { ev.preventDefault(); if (S.panel) { S.panel = null; sync('panel'); } else if (S.edit) { finish(); ring(); } else if (S.sel) select(null); else if (S.scene === 'show') go('edit'); else if (S.scene === 'edit') go('decks'); else if (S.q) { S.q = ''; D.decks?.(); sync('find'); } if (f) ev.target.blur(); return; }
  if (D.key?.(ev)) { ev.preventDefault(); return; }
  if (f || S.edit) return;
  if (S.scene === 'show') { if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(K)) { ev.preventDefault(); at(S.i + 1, ev.repeat); } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(K)) { ev.preventDefault(); at(S.i - 1, ev.repeat); } return; }
  if (S.scene !== 'edit') return;
  if (m && K === 'Enter') return go('show');
  if (m && K.toLowerCase() === 'd') { ev.preventDefault(); return S.sel ? ACT.eldup() : ops.dup(); }
  if (m) return;
  if (S.sel) {
    const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[K], q = ev.shiftKey ? 40 : 8;
    if (v) { ev.preventDefault(); if (!ev.repeat) mark(); el().x += v[0] * q; el().y += v[1] * q; redraw(slide()); D.select?.(); return; }
    if (K === 'Backspace' || K === 'Delete') return ACT.eldel();
    if (K === 'Enter' && el().t === 'text') { ev.preventDefault(); return type(S.sel); }
    if (K.length === 1 && el().t === 'text') { type(S.sel); getSelection().selectAllChildren(node()); return; }
    return;
  }
  if (['ArrowDown', 'ArrowRight', 'PageDown'].includes(K)) { ev.preventDefault(); at(S.i + 1, ev.repeat); }
  if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(K)) { ev.preventDefault(); at(S.i - 1, ev.repeat); }
  if (K === 'Backspace' || K === 'Delete') ops.del();
});

/* ---- a tooltip: the name and the key, at once after the first ---- */
const tip = mk('<div id="tip" aria-hidden="true"></div>'); let tipT = 0, tipAt = 0;
app.append(tip);
app.addEventListener('pointerover', (ev) => {
  if (ev.pointerType === 'touch') return; const b = ev.target.closest('[data-tip]'); clearTimeout(tipT);
  if (!b) { if (tip.dataset.open) tipAt = performance.now(); delete tip.dataset.open; return; }
  tipT = setTimeout(() => { const [n, key] = b.dataset.tip.split('|'), r = b.getBoundingClientRect(), a = app.getBoundingClientRect(); tip.innerHTML = n + (key ? `<kbd>${key}</kbd>` : ''); const up = r.top - a.top > 60, tw = tip.offsetWidth; tip.style.left = clamp(r.left - a.left + r.width / 2 - tw / 2, 6, S.w - tw - 6) + 'px'; tip.style.top = (up ? r.top - a.top - tip.offsetHeight - 8 : r.bottom - a.top + 8) + 'px'; tip.dataset.open = '1'; }, performance.now() - tipAt < 400 ? 0 : 420);
});
addEventListener('pointerdown', () => { clearTimeout(tipT); delete tip.dataset.open; }, true);

const size = () => { const r = app.getBoundingClientRect(); S.w = r.width; S.h = r.height; S.size = r.width < 560 ? 's' : r.width < 1000 ? 'm' : 'l'; app.dataset.w = S.size; };
const MARK = '<svg class="mark" viewBox="1 3.6 14 9.8" aria-hidden="true"><path fill="currentColor" d="M4.57 4L14.62 4L14.2 6L4.15 6ZM8.32 4L10.87 4L10.02 8L7.47 8ZM7.26 9L9.81 9L8.96 13L6.41 13ZM2.92 4L4.72 4L4.3 6L2.5 6ZM1.98 7L6.78 7L6.57 8L1.77 8ZM1.56 9L6.36 9L6.15 10L1.35 10ZM2.63 11L5.93 11L5.51 13L2.21 13Z"/></svg>';
const I = (n) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
const ICON = {
  text: '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>', pic: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="m4 16 4.5-4.5 4 4 2.5-2.5 5 4.5"/><circle cx="15.5" cy="9.5" r="1"/>', rect: '<rect x="4.5" y="4.5" width="15" height="15" rx="3"/>', oval: '<circle cx="12" cy="12" r="8"/>', line: '<path d="M5 19 19 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3"/>', redo: '<path d="m16 5 4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3"/>', play: '<path fill="currentColor" d="M8 5.2v13.6L19 12z"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', left: '<path d="m14.5 5-7 7 7 7"/>', right: '<path d="m9.5 5 7 7-7 7"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>', bin: '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7"/>', dup: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1"/>', al: '<path d="M4 6h16M4 12h10M4 18h13"/>', ac: '<path d="M4 6h16M7 12h10M5.500 18h13"/>', ar: '<path d="M4 6h16M10 12h10M7 18h13"/>',
  bg: '<path d="M12 3.500s6.500 6.800 6.500 11a6.500 6.500 0 0 1-13 0c0-4.200 6.500-11 6.500-11z"/>', notes: '<path d="M5 6h14M5 11h14M5 16h8"/>', chat: '<path d="M4.500 6.500a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.500 3.500v-3.500a2 2 0 0 1-2-2z"/>', check: '<path d="m5 12.500 4.500 4.500L19 7"/>', link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300"/>', more: '<circle cx="6" cy="12" r="1.200" fill="currentColor"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/><circle cx="18" cy="12" r="1.200" fill="currentColor"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>', dot: '<path d="M12 4a8 8 0 1 0 0 16z" fill="currentColor"/><circle cx="12" cy="12" r="8"/>',
};
// every command, in the names the menus use today
const MENUS = [
  ['File', [['New presentation', 'fresh'], ['Your presentations', 'home'], ['Make a copy'], ['Download as PowerPoint'], ['Download as PDF'], ['Version history'], ['Share', 'panel:share']]],
  ['Edit', [['Undo', 'undo', '⌘Z'], ['Redo', 'redo', '⇧⌘Z'], ['Duplicate slide', 'dup', '⌘D'], ['Delete slide', 'del'], ['Find and replace']]],
  ['View', [['Slideshow', 'present', '⌘↵'], ['Light or dark', 'theme'], ['Speaker notes', 'panel:notes'], ['Grid lines']]],
  ['Insert', [['Text', 'insert:text'], ['Rectangle', 'insert:rect'], ['Oval', 'insert:oval'], ['Line', 'insert:line'], ['Picture', 'insert:wave'], ['Table'], ['Chart']]],
  ['Format', [['Bold', 'bold', '⌘B'], ['Align left', 'align:left'], ['Align center', 'align:center'], ['Bring to front', 'front'], ['Send to back', 'back']]],
  ['Slide', [['New slide', 'add'], ['Duplicate slide', 'dup'], ['Delete slide', 'del'], ['Background', 'panel:bg'], ['Layout'], ['Theme']]],
  ['Tools', [['Check slides'], ['Ask an agent'], ['Keyboard shortcuts'], ['Advanced tools']]],
];
const NEEDS = /^(bold|align|front|back|color|size)/;
const avail = (a) => a && (!NEEDS.test(a) || S.sel);
const swatches = () => { const d = deck().d; return [...new Set([d.bg, d.fg, d.ac, '#ffffff', '#0b0b0c', '#17308f', '#e0342b', '#ffc91f', '#06382b'])]; };

function start(dir) {
  D = dir; let t; try { t = localStorage.getItem('proto-theme'); } catch {}
  theme(t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')); size(); D.init(); D.decks?.(); D.deck?.(); app.dataset.scene = 'decks'; D.sync('boot');
  new ResizeObserver(() => { const w = S.w, h = S.h; size(); if (w !== S.w || h !== S.h) sync('resize'); }).observe(app);
  $('#p-theme').onclick = ACT.theme;
  $('#p-phone').onclick = (e) => { const on = document.body.classList.toggle('phone'); e.target.textContent = on ? 'Desktop' : 'Phone'; };
  requestAnimationFrame(() => app.classList.add('ready'));
}
