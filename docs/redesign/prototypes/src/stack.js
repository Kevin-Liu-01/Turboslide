// Stack: every slide is one object. It lies in its pile, in the strip or on the stage, never in
// two places, so opening, moving between slides and presenting are the same spring.
let sy = 0, stripY = 0, dragging = null, thrown = -1;
start({
  init() {
    app.append(mk('<div id="dark"></div>'));
    app.append(mk(`<div class="lay L-decks" style="z-index:200"><div class="top"><button class="home" aria-label="Turboslide">${MARK}<span class="lb">Turboslide</span></button><div class="gap"></div><label class="search">${I('find')}<span class="vh">Search presentations</span><input id="q" placeholder="Search"></label><button class="b pri" data-act="fresh">${I('plus')}<span class="lb">New Presentation</span></button></div><div class="none">No presentation has that name</div></div>`));
    app.append(mk(`<div class="lay L-edit" style="z-index:200"><div class="top"><button class="home" data-act="home" data-tip="Your presentations|Esc" aria-label="Your presentations">${MARK}</button><button class="title" data-act="panel:menu" data-tip="Every command"></button><div class="gap"></div>${faces()}<button class="b sec" data-act="panel:share"><span>Share</span></button><button class="b pri" data-act="present" data-tip="Slideshow|⌘↵" aria-label="Slideshow">${I('play')}<span class="lb">Slideshow</span></button></div>
      <div class="isl keep" id="tools" role="toolbar" aria-label="Tools">${btn('insert:text', 'Text', I('text'))}${btn('panel:pic', 'Picture', I('pic'))}${btn('insert:rect', 'Rectangle', I('rect'))}${btn('insert:oval', 'Oval', I('oval'))}${btn('insert:line', 'Line', I('line'), 'opt')}<i class="opt"></i>${btn('panel:bg', 'Background', I('bg'))}${btn('panel:notes', 'Speaker notes', I('notes'))}<i class="opt"></i>${btn('undo', 'Undo|⌘Z', I('undo'))}${btn('redo', 'Redo|⇧⌘Z', I('redo'), 'opt')}${btn('panel:find', 'Find a command|⌘K', I('find'), 'opt')}</div></div>`));
    app.append(mk(`<div class="lay L-show" style="z-index:700"><div class="isl" id="showbar">${btn('prev', 'Previous', I('left'))}<span class="n"></span>${btn('next', 'Next', I('right'))}${btn('exit', 'End slideshow|Esc', I('x'))}</div></div>`));
    app.append(mk('<div class="isl keep" id="ctx" role="toolbar" aria-label="Selection"></div>'));
    for (const [id, html] of [['share', sharePanel()], ['menu', `<div class="cats">${MENUS.map(([n], i) => `<button class="it" data-m="${i}" aria-selected="${!i}">${n}</button>`).join('')}</div><div class="cols"></div>`], ['find', '<label class="field"><span class="vh">Find a command</span><input placeholder="Find a command or a slide"></label><div class="res"></div>'], ['bg', '<div class="sws"></div>'], ['pic', `<div class="pics">${['wave', 'earth', 'light', 'cable', 'compass', 'lines'].map((p) => `<button data-act="insert:${p}" aria-label="${p}" style="background-image:var(--p-${p})"></button>`).join('')}</div>`], ['notes', '<label class="vh" for="notesbox">Speaker notes</label><textarea id="notesbox" placeholder="Speaker notes"></textarea>']])
      app.append(mk(`<div class="pop" id="p-${id}" role="dialog" aria-label="${id}">${html}</div>`));
    app.append(mk('<div id="toast" role="status"></div>'));
    this.slot = mk('<div class="slot"></div>'); app.append(this.slot);
    this.slotS = new Spring({ x: 0, y: 0, o: 0 }, (q) => { this.slot.style.transform = `translate(${q.x}px,${q.y}px)`; this.slot.style.opacity = q.o; });
    this.addB = mk(`<button class="addb" data-act="add" data-tip="New slide" aria-label="New slide">${I('plus')}</button>`); app.append(this.addB);
    this.addS = new Spring({ x: 0, y: 0, o: 0 }, (q) => { this.addB.style.transform = `translate(${q.x}px,${q.y}px)`; this.addB.style.opacity = q.o; this.addB.style.visibility = q.o < 0.02 ? 'hidden' : ''; });
    this.sheet = mk(`<div class="sheetbox"><button class="sheet" data-act="fresh" aria-label="New presentation" style="width:100%;height:100%">${I('plus')}</button></div>`); app.append(this.sheet);
    const pick = (i) => { $$('#p-menu .cats .it').forEach((b, j) => b.setAttribute('aria-selected', i === j)); $('#p-menu .cols').innerHTML = menuItems(i); };
    $('#p-menu .cats').addEventListener('pointerover', (e) => { const b = e.target.closest('[data-m]'); if (b) pick(+b.dataset.m); }); $('#p-menu .cats').addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) pick(+b.dataset.m); }); this.pick = pick;
    this.find = wireFind($('#p-find input'), $('#p-find .res'));
    $('#q').oninput = (e) => { S.q = e.target.value; sy = 0; sync('find'); };
    $('#q').onkeydown = (e) => { if (e.key === 'Enter' && found().length) { e.target.blur(); open(found()[0]); } };
    $('#notesbox').oninput = (e) => { slide().notes = e.target.value; };
    app.addEventListener('wheel', (e) => { if (S.scene === 'decks') { sy = clamp(sy + e.deltaY, 0, this.max || 0); sync('scroll'); } else if (S.scene === 'edit' && e.clientX - app.getBoundingClientRect().left < 200 && S.size !== 's') { stripY += e.deltaY; this.free = true; sync('scroll'); } }, { passive: true });
    let ty = null; app.addEventListener('touchstart', (e) => { ty = S.scene === 'decks' ? e.touches[0].clientY : null; }, { passive: true }); app.addEventListener('touchmove', (e) => { if (ty === null) return; const y = e.touches[0].clientY; if (Math.abs(ty - y) > 2) this.touched = performance.now(); sy = clamp(sy + ty - y, 0, this.max || 0); ty = y; sync('scroll'); }, { passive: true });
    app.addEventListener('pointerover', (e) => { if (S.scene !== 'decks' || e.pointerType === 'touch') return; const n = e.target.closest('.sl,.nm'); const h = n ? +n.dataset.d : -1; if (h !== S.hover) { S.hover = h; sync('hover'); } });
  },
  decks() {
    $$('.nm').forEach((n) => n.remove());
    DECKS.forEach((d, k) => { d.nm = mk(`<button class="nm" data-act="open:${k}" data-d="${k}"><b>${esc(d.name)}</b><span>${d.when}</span></button>`); d.nmS = d.nmS || new Spring({ x: S.w / 2, y: S.h, o: 0 }, () => {}); d.nmS.draw = (q) => { d.nm.style.transform = `translate(${q.x}px,${q.y}px)`; d.nm.style.opacity = q.o; d.nm.style.visibility = q.o < 0.02 ? 'hidden' : ''; }; app.append(d.nm); d.slides.forEach((s) => this.mk(s, d)); });
    DECKS.forEach((d, k) => d.slides.forEach((s) => { V.get(s.id).el.dataset.d = k; }));
  },
  mk(s, d) { if (V.has(s.id)) return V.get(s.id); const v = view(s, d); V.set(s.id, v); v.el.dataset.d = DECKS.indexOf(d); app.append(v.el); return v; },
  deck() { const d = deck(), ids = new Set(d.slides.map((s) => s.id)); for (const [id, v] of V) if (v.dk === d && !ids.has(id)) { V.delete(id); v.el.classList.remove('live'); v.el.style.zIndex = 60; v.el.style.pointerEvents = 'none'; v.sp.to({ y: v.sp.v.y + 120, o: 0, r: 5 }, { r: 0.3 }); setTimeout(() => drop(v), 350); }
    const p = slide(); d.slides.forEach((s) => { if (V.has(s.id)) return; const v = this.mk(s, d), a = this.stage(); v.sp.to({ x: a.x, y: a.y + 90, w: a.w, o: 0, r: 0 }, { now: true }); }); },
  stage() { const s = S.size; return inside(s === 's' ? { x: 12, y: 60, w: S.w - 24, h: S.h - 60 - 178 } : s === 'm' ? { x: 146, y: 76, w: S.w - 170, h: S.h - 180 } : { x: 212, y: 76, w: S.w - 252, h: S.h - 176 }, 16, 9); },
  strip(i) { const a = this.stage(); if (S.size === 's') { const w = 118; return { x: 14 + i * (w + 12) - stripY, y: S.h - 160, w }; } const w = S.size === 'm' ? 106 : 150, x = S.size === 'm' ? 18 : 28; return { x, y: 80 + i * (w * 0.5625 + 16) - stripY, w }; },
  grid() {
    const list = found(), s = S.size, m = s === 's' ? 18 : s === 'm' ? 32 : 56, cols = s === 's' ? 2 : s === 'm' ? 3 : clamp(Math.floor((S.w - 2 * m) / 300), 3, 5), g = s === 's' ? 20 : 44, cw = (S.w - 2 * m - g * (cols - 1)) / cols, nh = s === 's' ? 62 : 74, rh = cw * 0.5625 + nh + (s === 's' ? 16 : 34), top = s === 's' ? 84 : 112, out = new Map(), used = new Set(), at = (c, r, big) => ({ x: m + c * (cw + g), y: top + r * rh - sy, w: big ? cw * 2 + g : cw, big });
    let n = 0; if (list.length > 2 && !S.q) { out.set(list[0], { ...at(0, 0, true) }); for (const q of ['0,0', '1,0', '0,1', '1,1']) used.add(q); n = 1; }
    const cells = (function* () { for (let r = 0; ; r++) for (let c = 0; c < cols; c++) if (!used.has(c + ',' + r)) yield [c, r]; })();
    let maxR = 1; const nx = () => { const [c, r] = cells.next().value; maxR = Math.max(maxR, r); return at(c, r); };
    const sheet = S.q ? null : nx(); for (; n < list.length; n++) out.set(list[n], nx());
    this.max = Math.max(0, top + (maxR + 1) * rh + 20 - S.h); return { out, sheet };
  },
  sync(why) {
    const scroll = why === 'scroll' || why === 'fast' || why === 'boot' || why === 'resize', cur = S.scene !== 'decks' ? slide() : null, sc = S.scene;
    pops(); $('.title').textContent = deck().name; $('#toast').style.bottom = '';
    const { out, sheet } = this.grid(), st = this.stage(), full = inside({ x: 0, y: 0, w: S.w, h: S.h }, 16, 9);
    $('.none').style.opacity = sc === 'decks' && !out.size ? 1 : 0;
    // keep the current slot in view
    if (sc === 'edit' && why !== 'scroll') { const a = S.size === 's', len = a ? 130 : this.strip(1).y - this.strip(0).y, room = a ? S.w - 40 : S.h - 110, want = clamp(S.i * len - room / 2 + len / 2, 0, Math.max(0, (deck().slides.length + 1) * len - room)); if (why !== 'move') stripY = want; }
    else if (sc === 'edit') stripY = clamp(stripY, 0, Math.max(0, (deck().slides.length + 1) * (this.strip(1).y - this.strip(0).y) - S.h + 110));
    DECKS.forEach((d, k) => {
      const g = out.get(k), mine = k === S.d, hov = sc === 'decks' && S.hover === k;
      d.nm.className = 'nm' + (g?.big ? ' hero' : '');
      if (g) { d.nm.style.width = g.w + 'px'; d.nmS.to({ x: g.x, y: g.y + g.w * 0.5625 + 14, o: sc === 'decks' ? 1 : 0 }, { r: 0.3, now: scroll }); } else d.nmS.to({ o: 0 }, { r: 0.2 });
      d.slides.forEach((s, j) => {
        const v = V.get(s.id); if (!v) return; let t, z, o = { r: 0.38 + j * 0.018, now: scroll };
        if (mine && sc !== 'decks') {
          if (sc === 'edit') { if (s === cur) { t = { ...st, r: 0, o: 1 }; z = 40; o.r = 0.34; } else { t = { ...this.strip(j), r: 0, o: 1 }; z = 20; } if (dragging?.v === v) return; }
          else { z = 640 - j; o.r = 0.4; t = j < S.i ? { x: -S.w * 1.15, y: full.y + 40, w: full.w, r: -7, o: 1 } : j === S.i ? { ...full, r: 0, o: 1 } : j === S.i + 1 ? { x: full.x + full.w * 0.04, y: full.y + full.h * 0.04, w: full.w * 0.92, r: 0, o: 1 } : { x: full.x + full.w * 0.04, y: full.y + full.h * 0.04, w: full.w * 0.92, r: 0, o: 0 }; }
        } else if (g) {
          const f = hov ? 1 : 0, q = Math.min(j, 3), w = g.w;
          const m = g.x + w * 1.24 > S.w ? -1 : 1, rest = [[0, 0, 0], [0.018, -0.022, 1.6], [-0.016, -0.034, -1.9], [0.012, -0.05, 1.1]][q], fan = [[-0.03 * m, 0.02, -3 * m], [0.05 * m, -0.05, 2.5 * m], [0.13 * m, -0.085, 8 * m], [0.2 * m, -0.085, 13.5 * m]][q], c = f ? fan : rest;
          t = { x: g.x + c[0] * w, y: g.y + c[1] * w, w, r: c[2], o: sc === 'decks' ? (j < 4 ? 1 : 0) : 0 }; z = 10 + (hov ? 10 : 0) + (4 - q);
          if (sc !== 'decks') { t.y += 26; o.r = 0.26; }
          if (why === 'hover') o.r = 0.3;
        } else { t = { o: 0 }; o.r = 0.2; z = 5; }
        const h = t.h; delete t.h; delete t.big;
        const isLive = s === cur && sc !== 'decks'; v.el.classList.toggle('live', isLive); if (isLive) v.el.style.setProperty('--k', 1600 / t.w);
        // a slide coming down from the stage stays above the strip until it lands
        v.el.style.zIndex = z + (sc === 'edit' && why === 'slide' && s === deck().slides[S.from] ? 15 : 0);
        v.sp.to(t, o);
      });
    });
    const here = this.strip(S.i), hh = here.w * 0.5625; Object.assign(this.slot.style, { width: here.w + 'px', height: hh + 'px' }); this.slot.textContent = S.i + 1;
    this.slotS.to({ x: here.x, y: here.y, o: sc === 'edit' ? 1 : 0 }, { r: 0.3, now: scroll });
    const plus = this.strip(deck().slides.length); Object.assign(this.addB.style, { width: plus.w + 'px', height: hh + 'px' }); this.addS.to({ x: plus.x, y: plus.y, o: sc === 'edit' ? 1 : 0 }, { r: 0.3, now: scroll });
    this.sheet.style.cssText = sheet && sc === 'decks' ? `width:${sheet.w}px;height:${sheet.w * 0.5625}px;transform:translate(${sheet.x}px,${sheet.y}px);opacity:1;transition:opacity .2s` : `width:${sheet?.w || 0}px;height:${(sheet?.w || 0) * 0.5625}px;transform:translate(${sheet?.x || 0}px,${sheet?.y || 0}px);opacity:0;visibility:hidden`;
    $('#showbar .n').textContent = `${S.i + 1} of ${deck().slides.length}`;
    if (why === 'panel') { if (S.panel === 'menu') this.pick(0); if (S.panel === 'find') this.find(); if (S.panel === 'notes') $('#notesbox').focus(); if (S.panel === 'bg') $('#p-bg .sws').innerHTML = swatches().map((c) => swBtn('bg', c)).join(''); }
    if (S.scene !== 'decks') $('#notesbox').value = slide().notes;
    $$('#tools [data-act^=panel]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.act === 'panel:' + S.panel));
    this.select();
  },
  select() {
    const c = $('#ctx'), e = el(); const on = e && S.scene === 'edit' && !app.classList.contains('dragging'); c.toggleAttribute('data-open', !!on); c.inert = !on; if (!on) return;
    c.innerHTML = ctxHTML(e); if (S.size === 's') { c.style.cssText = 'left:8px;right:8px;bottom:14px;height:54px;overflow-x:auto;scrollbar-width:none;transform-origin:50% 100%'; return; } c.style.cssText = ''; const st = this.stage(), z = st.w / 1600, w = c.offsetWidth, x = clamp(st.x + (e.x + e.w / 2) * z - w / 2, 8, S.w - w - 8), top = st.y + e.y * z - 62, bot = st.y + (e.y + hOf(e)) * z + 16, y = top > 64 ? top : bot < S.h - 140 ? bot : st.y + 16;
    c.style.left = x + 'px'; c.style.top = y + 'px'; c.style.transformOrigin = top > 64 ? '50% 130%' : '50% -30%';
  },
  typed() {},
  // press a card in the strip to go to it, pull it to move it; press a pile to open it
  down(ev) {
    const c = ev.target.closest('.sl'); if (!c || S.scene === 'show' || ev.button) return false;
    if (S.scene === 'decks') { const d = +c.dataset.d, x = ev.clientX, y = ev.clientY; const up = (u) => { removeEventListener('pointerup', up); if (Math.hypot(u.clientX - x, u.clientY - y) < 8 && S.scene === 'decks') open(d); }; addEventListener('pointerup', up); return true; }
    const v = [...V.values()].find((q) => q.el === c); let i = deck().slides.indexOf(v?.s); if (i < 0) return false;
    ev.preventDefault(); finish(); const x0 = ev.clientX, y0 = ev.clientY, h = this.strip(i); let on = false;
    const mv = (m) => {
      const dx = m.clientX - x0, dy = m.clientY - y0; if (!on) { if (Math.hypot(dx, dy) < 5) return; on = true; dragging = { v }; app.classList.add('dragging'); v.el.style.zIndex = 90; mark(); }
      v.sp.to({ x: h.x + dx, y: h.y + dy, r: clamp(dx / 30, -4, 4), w: h.w * 1.08 }, { r: 0.09 });
      const p0 = this.strip(0), p1 = this.strip(1), horiz = S.size === 's', j = clamp(Math.round(horiz ? (h.x + dx - p0.x) / (p1.x - p0.x) : (h.y + dy - p0.y) / (p1.y - p0.y)), 0, deck().slides.length - 1);
      if (j !== i) { const cur = slide(), s = deck().slides; s.splice(j, 0, s.splice(i, 1)[0]); S.i = s.indexOf(cur); i = j; sync('move'); }
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); app.classList.remove('dragging'); dragging = null; if (on) sync('move'); else at(i); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); return true;
  },
  key(ev) { if (S.scene === 'decks' && ev.key === '/' && !ev.target.matches('input')) { $('#q').focus(); return true; } },
  say(t, label, fn) { const n = $('#toast'); n.toggleAttribute('data-open', !!t); if (!t) return; n.innerHTML = `<span>${t}</span><button>${label}</button>`; $('button', n).onclick = () => { fn(); n.removeAttribute('data-open'); }; },
});
