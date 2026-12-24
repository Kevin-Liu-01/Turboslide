// Pieces every direction builds from. The markup carries behaviour; the direction's sheet draws it.
const btn = (act, tip, body, cls = '') => `<button class="${cls}" data-act="${act}" data-tip="${tip}" aria-label="${tip.split('|')[0]}">${body}</button>`;
const FACES = [['A', '#d9480f', 'Ana Duarte', 'Can edit'], ['J', '#0b7285', 'Jun Mori', 'Can edit'], ['C', '#5f3dc4', 'Claude', 'Agent, can edit']];
const faces = () => `<div class="faces" aria-label="Ana, Jun and Claude are here">${FACES.map(([a, c]) => `<b style="background:${c}">${a}</b>`).join('')}</div>`;
const sharePanel = () => `<h2>Share</h2><label class="field"><span class="vh">Name or email</span><input placeholder="Name or email"></label>${FACES.map(([a, c, n, r]) => `<div class="row"><b style="background:${c}">${a}</b><span>${n}</span><em>${r}</em></div>`).join('')}<button class="b pri wide" data-act="copy"><span class="lb was">Copy Link</span></button>`;
const swBtn = (act, c) => `<button class="sw" style="background:${c}" data-act="${act}:${c}" aria-label="${c}"></button>`;
const ctxHTML = (e) => (e.t === 'text' ? btn('size:-1', 'Smaller', 'A', 'sm') + `<span class="n">${e.size}</span>` + btn('size:1', 'Larger', 'A', 'lg') + btn('bold', 'Bold|⌘B', 'B') + btn(`align:${e.al === 'left' ? 'center' : e.al === 'center' ? 'right' : 'left'}`, 'Align', I({ left: 'al', center: 'ac', right: 'ar' }[e.al])) : '')
  + (e.t === 'img' ? '' : [slide().fg, deck().d.ac, slide().bg].filter((c, i, a) => a.indexOf(c) === i).map((c) => swBtn('color', c)).join(''))
  + btn('front', 'Bring to front', I('up')) + btn('eldup', 'Duplicate|⌘D', I('dup')) + btn('eldel', 'Delete|⌫', I('bin'));
const menuItems = (m) => MENUS[m][1].map(([n, a, key]) => `<button class="it" data-act="${a || 'close'}" ${avail(a) ? '' : 'disabled'}>${n}${key ? `<kbd>${key}</kbd>` : ''}</button>`).join('');
function findList(q, box) {
  const all = MENUS.flatMap(([m, it]) => it.map(([n, a, key]) => ({ n, a, key, m }))).filter((x) => avail(x.a) && x.n.toLowerCase().includes(q.toLowerCase()));
  const s = S.scene === 'edit' ? deck().slides.map((x, i) => ({ n: `${i + 1}  ${(x.els.find((e) => e.t === 'text' && e.text) || { text: 'Empty slide' }).text}`, a: 'slide:' + i })).filter((x) => q && x.n.toLowerCase().includes(q.toLowerCase())) : DECKS.map((x, i) => ({ n: x.name, a: 'open:' + i })).filter((x) => x.n.toLowerCase().includes(q.toLowerCase()));
  box.innerHTML = [...s, ...all].filter((x, i, a) => a.findIndex((y) => y.n === x.n) === i).slice(0, S.size === 's' ? 6 : 8).map((x, i) => `<button class="it" aria-selected="${!i}" data-act="${x.a}">${esc(x.n)}${x.key ? `<kbd>${x.key}</kbd>` : ''}</button>`).join('') || '<div class="it">Nothing matches</div>';
}
function wireFind(input, box) {
  const run = () => findList(input.value, box);
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    const it = $$('.it[data-act]', box), i = it.findIndex((x) => x.ariaSelected === 'true');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); it[i]?.setAttribute('aria-selected', 'false'); it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length]?.setAttribute('aria-selected', 'true'); }
    if (e.key === 'Enter') { e.preventDefault(); const a = it[i]; S.panel = null; input.blur(); a?.click(); if (S.panel === null) sync('panel'); }
  });
  return () => { input.value = ''; run(); input.focus({ preventScroll: true }); };
}
const inside = (a, bw, bh) => { const w = Math.min(a.w, (a.h * bw) / bh), h = (w * bh) / bw; return { x: a.x + (a.w - w) / 2, y: a.y + (a.h - h) / 2, w, h }; };
const relRect = (n) => { const r = n.getBoundingClientRect(), a = app.getBoundingClientRect(); return { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height }; };
// the pop panels follow S.panel; what is closed takes no pointer and no focus
const pops = () => $$('.pop').forEach((p) => { const on = p.id === 'p-' + S.panel; p.toggleAttribute('data-open', on); p.inert = !on; });

// the shared stage nodes of a direction, one per slide
const V = new Map();
const mkV = (s, d) => { if (!V.has(s.id)) { const v = view(s, d); V.set(s.id, v); app.append(v.el); } return V.get(s.id); };
const gone = (d, how) => { const ids = new Set(d.slides.map((s) => s.id)); for (const [id, v] of V) if (v.dk === d && !ids.has(id)) { V.delete(id); v.el.classList.remove('live'); v.el.style.pointerEvents = 'none'; v.sp.to(how, { r: 0.26 }); setTimeout(() => drop(v), 320); } };
const oklch = (hex) => { const c = parseInt(hex.slice(1), 16), f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, r = f(c >> 16), g = f((c >> 8) & 255), b = f(c & 255); const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b); const A = 1.978 * l - 2.4286 * m + 0.4506 * s, B = 0.0259 * l + 0.7828 * m - 0.8087 * s; return [0.2105 * l + 0.7936 * m - 0.0041 * s, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360]; };
