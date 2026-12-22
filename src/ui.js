// Interface: barra de ferramentas, catálogo, barra de seleção e menus.
import { icon } from './icons.js';
import { ITEMS, OPENS, FENCES, CATS, GARDEN, byCat, defOf } from './catalog.js';
import { PALETTE, patternsFor, matOf, parseMat, swatch } from './materials.js';
import { ROOFS, buildRoof, buildWalls, buildFloors, LH, HALF_H } from './house.js';
import { PACKS } from './catalog2.js';
import { SEASONS, WEATHER } from './weather.js';
import { computeRooms } from './rooms.js';
import { Store, wk, fk } from './store.js';
import { play } from './sound.js';

const $ = (s) => document.querySelector(s);
export const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'on') for (const [n, f] of Object.entries(v)) e.addEventListener(n, f);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k in e && !k.startsWith('aria')) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.filter((k) => k !== null && k !== undefined));
  return e;
};
const ib = (ic, label, fn, o = {}) => el('button', { className: 'ib', html: icon(ic), 'aria-label': label, title: label, on: { click: fn }, ...o });

const RAIL = [
  ['select', 'cursor', 'Mover'], ['build', 'build', 'Construir'], ['paint', 'paint', 'Pintar'],
  ['furnish', 'sofa', 'Mobilar'], ['garden', 'tree', 'Terreno'], ['packs', 'gift', 'Coleções'], ['erase', 'erase', 'Apagar'],
];
const TABS = {
  build: [['rooms', 'Divisões'], ['porta', 'Portas'], ['janela', 'Janelas'], ['roof', 'Telhado'], ['escadas', 'Escadas'], ['fences', 'Vedações']],
  paint: [['w', 'Paredes'], ['f', 'Chão'], ['r', 'Telhado']],
  furnish: CATS,
  garden: [['terra', 'Relevo'], ...GARDEN, ['fences', 'Muros e vedações'], ['x', 'Caminhos e relva'], ['p', 'Piscina']],
  packs: PACKS,
  erase: [],
};
export const levelName = (l) => (l === 0 ? 'R/C' : l + '.º');

export class UI {
  constructor(world, store) {
    this.w = world;
    this.s = store;
    this.mode = 'select';
    this.tab = { build: 'rooms', paint: 'w', furnish: 'sala', garden: 'terra', packs: PACKS[0][0] };
    this.cur = { w: matOf('liso', '#a9cfe8'), f: matOf('espinha'), x: matOf('calcada'), r: matOf('telha'), p: matOf('agua') };
    this.slot = 0;
    this.lastC = {};
    this.queue = [];
    this.thumbs = new Map();
  }

  init(tools, app) {
    this.t = tools;
    this.app = app;
    const rail = $('#rail');
    rail.append(el('button', { className: 'home', html: icon('menu') + '<span>Casas</span>', on: { click: () => app.menu() } }));
    for (const [m, ic, n] of RAIL) rail.append(el('button', { html: icon(ic) + `<span>${n}</span>`, on: { click: () => this.setMode(m === this.mode && m !== 'select' ? 'select' : m) }, 'data-m': m }));

    this.bUndo = ib('undo', 'Desfazer', () => { if (this.s.undo()) play('tick'); });
    this.bRedo = ib('redo', 'Refazer', () => { if (this.s.redo()) play('tick'); });
    this.bFree = ib('magnet', 'Alinhar à grelha', () => {
      tools.free = !tools.free;
      this.toast(tools.free ? 'Posição livre: move ao pormenor e roda 15° de cada vez.' : 'Peças alinhadas à grelha e às paredes.');
      this.changed();
    });
    $('#tl').append(this.bUndo, this.bRedo, this.bFree);

    this.seg = el('div', { className: 'seg', role: 'group', 'aria-label': 'Vista' });
    for (const [v, ic, n] of [['full', 'house', 'Casa completa'], ['cut', 'cut', 'Paredes em corte'], ['low', 'plan', 'Paredes baixas']]) {
      this.seg.append(el('button', { html: icon(ic), title: n, 'aria-label': n, 'data-v': v, on: { click: () => { world_view(this, v); this.toast(n); } } }));
    }
    this.bTime = ib('sun', 'Hora, estação e tempo', () => ($('#pop').hidden || !$('#pop').classList.contains('amb') ? this.pop((p) => this._ambient(p), 'amb') : this.pop(null)));
    $('#tr').append(this.seg, this.bTime, ib('camera', 'Tirar fotografia', () => app.photo()), ib('walk', 'Visitar a casa a pé', () => app.walk(true)));

    this.bUp = el('button', { html: icon('cup'), 'aria-label': 'Piso de cima', on: { click: () => this.level(1) } });
    this.bLv = el('b');
    this.bDn = el('button', { html: icon('cdown'), 'aria-label': 'Piso de baixo', on: { click: () => this.level(-1) } });
    $('#floors').append(this.bUp, this.bLv, this.bDn);

    this._orbit();
    $('#porticon').innerHTML = icon('phone');
    $('#walkexit').innerHTML = icon('exit') + 'Voltar a construir';
    addEventListener('pointerdown', (e) => { if (!$('#pop').hidden && !e.target.closest('#pop, #selbar, .mats, #tr')) this.pop(null); }, true);
    this.changed();
  }

  _orbit() {
    const o = $('#orbit');
    o.innerHTML = icon('orbit');
    let p = null;
    o.addEventListener('pointerdown', (e) => { o.setPointerCapture(e.pointerId); p = { x: e.clientX, y: e.clientY, m: 0 }; o.classList.add('on'); });
    o.addEventListener('pointermove', (e) => {
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.m += Math.abs(dx) + Math.abs(dy);
      p.x = e.clientX; p.y = e.clientY;
      if (p.m > 5) this.w.orbit(-dx * 0.012, dy * 0.009);
    });
    const quarter = () => { const q = Math.PI / 2, y = this.w.goal.yaw; this.w.orbit((Math.floor((y - 0.65) / q + 0.02) + 1) * q + 0.65 - y, 0); };
    const end = (e) => { if (p && p.m <= 5 && e.type === 'pointerup') quarter(); p = null; o.classList.remove('on'); };
    o.addEventListener('pointerup', end);
    o.addEventListener('pointercancel', end);
    o.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); quarter(); } });
  }

  level(d) {
    const l = this.w.level + d;
    if (l < 0) return;
    if (l > this.s.maxLevel() + 1) return this.toast('Constrói primeiro neste piso.');
    if (this.w.view === 'full') this.w.view = 'cut';
    this.t.setLevel(l);
    play('tick');
  }

  _ambient(p) {
    const w = this.w;
    const draw = () => {
      const row = (title, list, cur, fn) => el('div', { className: 'amb-row' }, el('span', { textContent: title }), el('div', { className: 'opts' }, ...list.map(([id, n, ic]) => el('button', { html: icon(ic) + n, 'aria-pressed': id === cur, on: { click: () => { fn(id); play('tick'); this.app.touch(); this.changed(); draw(); } } }))));
      const S = { primavera: 'flower', verao: 'sun', outono: 'leaf', inverno: 'snow' }, Wi = { limpo: 'clear', petalas: 'flower', folhas: 'leaf', chuva: 'rain', neve: 'snow', pirilampos: 'spark' };
      p.replaceChildren(
        row('Hora', [['dia', 'Dia', 'sun'], ['tarde', 'Fim de tarde', 'sunset'], ['noite', 'Noite', 'moon']], w.cycle ? '' : w.time, (t) => { w.cycle = false; w.setTime(t); }),
        el('button', { className: 'tog', style: { width: '100%', marginBottom: '8px' }, 'aria-pressed': !!w.cycle, html: icon('cycle') + 'O dia passa sozinho', on: { click: () => { w.cycle = !w.cycle; if (!w.cycle) w.setTime(w.time); play('tick'); this.app.touch(); draw(); } } }),
        row('Estação', Object.entries(SEASONS).map(([k, n]) => [k, n, S[k]]), w.season, (s) => w.setSeason(s)),
        row('Tempo', Object.entries(WEATHER).map(([k, n]) => [k, n, Wi[k]]), w.weather, (x) => w.setWeather(x)),
      );
    };
    draw();
  }

  // ---------------------------------------------------------------- modos
  setMode(m) {
    this.mode = m;
    this.pop(null);
    if (m === 'select') this.t.set({ n: 'select' });
    else if (m === 'erase') this.t.set({ n: 'erase', what: 'all' });
    else this._enterTab();
    this.render();
  }

  _enterTab() {
    const t = this.tab[this.mode];
    if (this.mode === 'build' && t === 'rooms') this.t.set({ n: 'room' });
    else if (t === 'roof') this.t.set({ n: 'roof', t: this.roofT || 'gable' });
    else if (this.mode === 'garden' && t === 'terra') this.t.set({ n: 'terra', mode: this.terraMode || 'up' });
    else if (['w', 'f', 'r', 'x', 'p'].includes(t)) this.t.set({ n: 'paint', use: t, mat: this.cur[t] });
    else this.t.set({ n: 'select' });
  }

  render() {
    const m = this.mode;
    for (const b of document.querySelectorAll('#rail [data-m]')) b.setAttribute('aria-pressed', b.dataset.m === m);
    const tray = $('#tray'), open = m !== 'select';
    tray.hidden = !open;
    document.documentElement.style.setProperty('--pad', open ? 'calc(var(--rail) + var(--tray))' : 'var(--rail)');
    this.w.setPad(open ? tray.getBoundingClientRect().right : $('#rail').offsetWidth);
    if (!open) return;
    const chips = $('#chips');
    chips.hidden = !TABS[m].length;
    chips.replaceChildren(...TABS[m].map(([id, n]) => el('button', {
      role: 'tab', textContent: n, 'aria-selected': this.tab[m] === id,
      on: { click: () => { this.tab[m] = id; this._enterTab(); this.render(); } },
    })));
    chips.querySelector('[aria-selected=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    this.queue = [];
    const body = $('#body'), foot = $('#foot');
    body.replaceChildren();
    foot.replaceChildren();
    body.scrollTop = 0;
    const t = this.tab[m];
    if (m === 'erase') return this._erase(body);
    if (t === 'rooms') return this._rooms(body);
    if (t === 'roof') return this._roof(body);
    if (t === 'terra') return this._terra(body);
    if (t === 'fences') return this._cards(body, Object.values(FENCES), (d) => ({ n: 'wall', k: d.id }), 'Arrasta no terreno para desenhar.');
    if (t === 'porta' || t === 'janela') return this._cards(body, Object.values(OPENS).filter((d) => d.kind === t), (d) => ({ n: 'place', t: d.id }));
    if (['w', 'f', 'r', 'x', 'p'].includes(t)) return this._paint(body, foot, t);
    this._cards(body, byCat(t), (d) => ({ n: 'place', t: d.id }));
  }

  _is(t) {
    const c = this.t.tool;
    return Object.keys(t).every((k) => c[k] === t[k]);
  }

  _card(name, tool, th, drag) {
    const c = el('button', { className: 'card', 'aria-pressed': this._is(tool) }, el('div', { className: 'th' }), el('span', { textContent: name }));
    c._tool = tool;
    this._thumb(c.firstChild, ...th);
    const pick = () => {
      if (drag) tool.c = this.lastC[tool.t];
      if (this._is(tool) && drag) this.t.set({ n: 'select' });
      else this.t.set({ ...tool });
      play('tick');
      this.marks();
    };
    if (!drag) { c.addEventListener('click', pick); return c; }
    // tocar escolhe; arrastar para fora do painel leva a peça na mão
    let s = null, d = null;
    c.addEventListener('pointerdown', (e) => { s = { x: e.clientX, y: e.clientY, id: e.pointerId }; d = null; });
    c.addEventListener('pointermove', (e) => {
      if (!s || e.pointerId !== s.id) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (!d && Math.hypot(dx, dy) > 12 && (Math.abs(dx) > Math.abs(dy) || e.pointerType === 'mouse')) {
        c.setPointerCapture(e.pointerId);
        if (!this._is(tool)) this.t.set({ ...tool });
        d = this.t.dragNew(tool.t, this.lastC[tool.t], e);
      }
      d?.move(e);
    });
    const fin = (e) => {
      const was = d;
      if (d) { const inTray = e.clientX < this.w.padLeft; d.end(e.type === 'pointerup' && !inTray); if (!ITEMS[tool.t]?.multi && this.t.tool.n === 'place') { this.t.tool = { n: 'select' }; this.w.grid.visible = false; } this.marks(); }
      s = d = null;
      if (was) c._skip = true;
    };
    c.addEventListener('pointerup', fin);
    c.addEventListener('pointercancel', fin);
    c.addEventListener('click', () => { if (c._skip) { c._skip = false; return; } pick(); });
    return c;
  }

  marks() {
    for (const c of document.querySelectorAll('#body .card')) if (c._tool) c.setAttribute('aria-pressed', this._is(c._tool));
  }

  _cards(body, defs, toolOf, hint) {
    if (hint) body.append(el('p', { className: 'hint', textContent: hint }));
    const g = el('div', { className: 'grid' });
    for (const d of defs) { const t = toolOf(d); g.append(this._card(d.n, t, [d.id, () => this.w.meshOf(d), d], t.n === 'place')); }
    body.append(g);
  }

  // miniaturas geradas pelo próprio motor, poucas por frame
  _thumb(box, key, make, def) {
    const has = this.thumbs.get(key);
    if (has) return box.append(has);
    this.queue.push(() => { const c = this.w.thumb(make(), def); this.thumbs.set(key, c); box.replaceChildren(c); });
  }
  tick() {
    if (!this.queue.length) return;
    const t = performance.now();
    while (this.queue.length && performance.now() - t < 7) this.queue.shift()();
  }

  _demo(kind) {
    const s = new Store(), G = this.w.meshOf(FENCES.vidro);
    G.clear();
    const m = this.t.mats;
    const w = (x, z, d, k = 'w') => s.walls.set(wk(0, x, z, d), { k, a: m.inner, b: m.inner });
    if (kind === 'room') { for (let x = 0; x < 4; x++) { w(x, 0, 0); w(x, 3, 0); for (let z = 0; z < 3; z++) s.floors.set(fk(0, x, z), m.floor); } for (let z = 0; z < 3; z++) { w(0, z, 1); w(4, z, 1); } } else for (let x = 0; x < 3; x++) w(x, 0, 0, kind);
    const maps = [buildWalls(s, 0, (k) => (kind === 'h' ? HALF_H : kind === 'room' && (k.endsWith(',3,0') || k.startsWith('0,4,')) ? 0.22 : LH)), buildFloors(s, 0, computeRooms(s.walls, 0)).floor];
    for (const mp of maps) this.w.addMeshes(G, mp);
    return G;
  }

  _matBtns(list) {
    const g = el('div', { className: 'mats' });
    for (const [k, n, use] of list) {
      const i = el('i', { style: { backgroundImage: `url(${swatch(this.t.mats[k])})` } });
      g.append(el('button', { on: { click: () => this.pop((p) => this._picker(p, use, this.t.mats[k], (m) => { this.t.mats[k] = m; i.style.backgroundImage = `url(${swatch(m)})`; this.app.touch(); }), 'side') } }, i, n));
    }
    return g;
  }

  _rooms(body) {
    body.append(el('p', { className: 'hint', textContent: 'Arrasta no terreno para desenhar. As divisões podem encostar umas às outras.' }));
    const g = el('div', { className: 'grid' });
    g.append(this._card('Divisão', { n: 'room' }, ['#room', () => this._demo('room')]), this._card('Parede', { n: 'wall', k: 'w' }, ['#wall', () => this._demo('w')]), this._card('Meia parede', { n: 'wall', k: 'h' }, ['#half', () => this._demo('h')]));
    body.append(g, el('p', { className: 'hint', textContent: 'Acabamentos das paredes novas', style: { paddingTop: '12px' } }), this._matBtns([['inner', 'Por dentro', 'w'], ['outer', 'Por fora', 'w'], ['floor', 'Chão', 'f']]));
  }

  _roof(body) {
    body.append(el('button', { className: 'wide', html: icon('house') + 'Cobrir este piso', on: { click: () => this.t.autoRoof() } }));
    body.append(el('p', { className: 'hint', textContent: 'Ou arrasta por cima das paredes. Toca num telhado para o ajustar.' }));
    const g = el('div', { className: 'grid' });
    for (const [t, r] of Object.entries(ROOFS)) {
      const c = this._card(r.n, { n: 'roof', t }, ['roof' + t, () => { const G = this.w.meshOf(FENCES.vidro); G.clear(); this.w.addMeshes(G, buildRoof({ t, l: 0, x0: 0, z0: 0, x1: 5, z1: 4, dir: 0, h: r.h, o: t === 'flat' ? 0.1 : 0.4, m: matOf('telha'), g: matOf('estuque') })); return G; }]);
      c.addEventListener('click', () => { this.roofT = t; });
      // com um telhado selecionado, o cartão muda-lhe a forma
      c.addEventListener('click', (e) => { const s = this.t.sel; if (s?.coll === 'roofs') { e.stopImmediatePropagation(); this.roofT = t; this.t.tool = { n: 'roof', t }; this.t.act('roof', { t, h: this.t.selV.t === 'flat' || t === 'flat' ? r.h : this.t.selV.h, o: t === 'flat' ? 0.1 : Math.max(0.3, this.t.selV.o) }); this.marks(); } }, true);
      g.append(c);
    }
    body.append(g, el('p', { className: 'hint', textContent: 'Acabamentos do telhado novo', style: { paddingTop: '12px' } }), this._matBtns([['roof', 'Cobertura', 'r'], ['outer', 'Empenas', 'w']]));
  }

  _terra(body) {
    const M = [['up', 'hill', 'Subir'], ['down', 'shovel', 'Escavar'], ['smooth', 'smooth', 'Alisar'], ['flat', 'flat', 'Nivelar'], ['zero', 'reset', 'Repor']];
    const g = el('div', { className: 'opts' });
    const draw = () => g.replaceChildren(...M.map(([m, ic, n]) => el('button', { html: icon(ic) + n, 'aria-pressed': this.t.tool.mode === m, on: { click: () => { this.terraMode = m; this.t.set({ n: 'terra', mode: m }); play('tick'); draw(); } } })));
    draw();
    const rng = (n, k, min, max, st, f) => { const o = el('output', { textContent: f(this.t.terra[k]) }); return el('label', { className: 'rng' }, n, el('input', { type: 'range', min, max, step: st, value: this.t.terra[k], on: { input: (e) => { this.t.terra[k] = +e.target.value; o.textContent = f(+e.target.value); } } }), o); };
    const lake = el('button', { className: 'tog', style: { width: '100%', margin: '4px 0 12px' }, 'aria-pressed': this.w.lakes, html: icon('waves') + 'Encher as covas com água', on: { click: () => { this.w.lakes = !this.w.lakes; lake.setAttribute('aria-pressed', this.w.lakes); this.s.markAll(); this.app.touch(); } } });
    const pre = (id, n) => el('button', { textContent: n, on: { click: () => { const b = this.w.bounds(), c = b ? [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2] : [this.w.goal.x, this.w.goal.z]; this.s.run(() => this.w.terrain.preset(id, ...c)); this.w.frameHouse(); play('build'); } } });
    body.append(el('p', { className: 'hint', textContent: 'Mantém o dedo no terreno para o moldar.' }), g, rng('Tamanho', 'r', 1.5, 9, 0.5, (v) => v.toFixed(1) + ' m'), rng('Força', 'k', 0.3, 3, 0.1, (v) => Math.round(v * 100) + '%'), lake,
      el('p', { className: 'hint', textContent: 'Terrenos prontos (a casa fica como está)' }), el('div', { className: 'opts' }, pre('plano', 'Plano'), pre('colinas', 'Colinas'), pre('serra', 'Serra'), pre('lago', 'Lago'), pre('rio', 'Rio'), pre('ilha', 'Ilha')));
  }

  _erase(body) {
    const opts = [['all', 'erase', 'Tudo o que tocar', 'Toca ou passa o dedo por peças, paredes e telhados.'], ['floor', 'bucket', 'Chão', 'Arrasta uma área para tirar o chão.'], ['room', 'plan', 'Divisão inteira', 'Toca dentro da divisão: saem as paredes, o chão e a mobília.']];
    const p = el('p', { className: 'hint', textContent: opts[0][3] });
    body.append(...opts.map(([w, ic, n, h]) => el('button', {
      className: 'wide' + (this.t.tool.what === w ? '' : ' soft'), html: icon(ic) + n,
      on: { click: (e) => { this.t.set({ n: 'erase', what: w }); p.textContent = h; for (const b of body.querySelectorAll('.wide')) b.classList.toggle('soft', b !== e.currentTarget); } },
    })), p);
  }

  _paint(body, foot, use) {
    const hint = { x: 'Arrasta para cobrir uma área do terreno.', p: 'Arrasta no terreno para escavar a piscina.' }[use];
    if (hint) body.append(el('p', { className: 'hint', textContent: hint }));
    if (use === 'w' || use === 'f' || use === 'r') {
      const row = el('div', { className: 'row' });
      if (use !== 'r') row.append(el('button', { className: 'tog', 'aria-pressed': this.t.whole, textContent: 'Divisão inteira', on: { click: (e) => { this.t.whole = !this.t.whole; e.target.setAttribute('aria-pressed', this.t.whole); } } }));
      const pk = el('button', { className: 'tog', 'aria-pressed': false, html: icon('pipette') + 'Copiar', on: { click: () => { const on = this.t.tool.n !== 'pick'; this.t.set(on ? { n: 'pick' } : { n: 'paint', use, mat: this.cur[use] }); pk.setAttribute('aria-pressed', on); if (on) this.toast('Toca na superfície que queres copiar.'); } } });
      row.append(pk);
      foot.append(row);
    }
    this._picker(body, use, this.cur[use], (m) => { this.cur[use] = m; this.t.set({ n: 'paint', use, mat: m }); this.app.touch(); }, foot);
  }

  picked(mat, use) {
    this.mode = use === 'x' ? 'garden' : 'paint';
    this.tab[this.mode] = use;
    this.cur[use] = mat;
    this.t.set({ n: 'paint', use, mat });
    this.render();
    play('tick');
    this.toast('Copiado. Agora pinta com este acabamento.');
  }

  // escolha de padrão + cores
  _picker(host, use, mat, cb, foot) {
    const { p, c } = parseMat(mat);
    let id = p.id, cols = c.slice(), slot = 0;
    const g = el('div', { className: 'sws' });
    const f = el('div');
    const emit = () => { cb(matOf(id, ...cols)); draw(); };
    const list = patternsFor(use);
    const last = new Map([[id, cols]]);
    const btns = list.map((q) => el('button', { className: 'sw', title: q.n, 'aria-label': q.n, on: { click: () => { last.set(id, cols); id = q.id; cols = (last.get(id) || q.c).slice(); slot = 0; emit(); play('tick'); } } }));
    g.append(...btns);
    const draw = () => {
      btns.forEach((b, i) => {
        const on = list[i].id === id;
        b.setAttribute('aria-pressed', on);
        b.style.backgroundImage = `url(${swatch(on ? matOf(id, ...cols) : matOf(list[i].id, ...(last.get(list[i].id) || [])))})`;
      });
      f.replaceChildren(this._colors(cols, slot, (s) => { slot = s; draw(); }, (col) => { cols[slot] = col; emit(); }));
    };
    draw();
    host.append(g);
    (foot || host).append(f);
  }

  _colors(cols, slot, onSlot, onCol) {
    const box = el('div');
    if (cols.length > 1) {
      const s = el('div', { className: 'slots' });
      cols.forEach((c, i) => s.append(el('button', { 'aria-pressed': i === slot, on: { click: () => onSlot(i) } }, el('i', { style: { background: c } }), `Cor ${i + 1}`)));
      box.append(s);
    }
    const pal = el('div', { className: 'pal' });
    const any = el('label', { className: 'dot any', title: 'Outra cor' }, el('input', { type: 'color', value: cols[slot], 'aria-label': 'Escolher outra cor', on: { change: (e) => onCol(e.target.value) } }));
    pal.append(any, ...PALETTE.map((c) => el('button', { className: 'dot', style: { background: c }, 'aria-label': 'Cor ' + c, 'aria-pressed': c === cols[slot], on: { click: () => { this.palX = pal.scrollLeft; onCol(c); play('tick'); } } })));
    box.append(pal);
    const x = this.palX;
    if (x) requestAnimationFrame(() => { pal.scrollLeft = x; });
    return box;
  }

  // ---------------------------------------------------------------- seleção
  pop(fill, cls = '') {
    const p = $('#pop');
    p.replaceChildren();
    p.hidden = !fill;
    p.className = cls;
    this.popFor = fill ? this.t.sel?.id : null;
    if (fill) fill(p);
    this._selbar();
  }

  _selbar() {
    const b = $('#selbar'), sel = this.t.sel, v = this.t.selV;
    if (!sel || !v) { b.hidden = true; b._k = null; return; }
    const isR = sel.coll === 'roofs', def = isR ? null : defOf(sel.coll, v);
    const k = sel.coll + sel.id + (this.popFor === sel.id);
    b.hidden = false;
    if (b._k === k) return;
    b._k = k;
    const B = (ic, n, a, c = '') => el('button', { html: icon(ic), 'aria-label': n, title: n, className: c, on: { click: () => this.t.act(a) } });
    const can = isR || def.c.length > 0;
    const pal = el('button', { html: icon('palette'), 'aria-label': 'Cores e acabamentos', title: 'Cores e acabamentos', 'aria-pressed': this.popFor === sel.id, on: { click: () => (this.popFor === sel.id ? this.pop(null) : isR ? this.pop((p) => this._roofPop(p)) : this.pop((p) => this._colPop(p))) } });
    const up = isR ? 'Mais alto' : 'Subir', dn = isR ? 'Mais baixo' : 'Descer';
    b.replaceChildren(...[
      def?.mount === 'wall' ? null : B(sel.coll === 'opens' ? 'flip' : 'rotate', sel.coll === 'opens' ? 'Virar' : 'Rodar', 'rotate'),
      can ? pal : null, B('copy', 'Duplicar', 'copy'),
      def?.stairs || def?.kind === 'porta' ? null : B('up', up, 'up'), def?.stairs || def?.kind === 'porta' ? null : B('down', dn, 'down'),
      B('trash', 'Apagar', 'delete', 'del'), B('check', 'Concluir', 'done', 'ok'),
    ].filter(Boolean));
  }

  _colPop(p) {
    let slot = 0;
    const draw = () => {
      const v = this.t.selV;
      if (!v) return this.pop(null);
      const def = defOf(this.t.sel.coll, v);
      const cols = def.c.map((d, i) => v.c?.[i] || d);
      p.replaceChildren(this._colors(cols, slot, (s) => { slot = s; draw(); }, (c) => { cols[slot] = c; this.lastC[v.t] = cols; this.t.act('colors', cols); draw(); }));
    };
    draw();
  }

  _roofPop(p) {
    let part = 'm';
    const draw = () => {
      const v = this.t.selV;
      const tabs = el('div', { className: 'row' }, ...[['m', 'Cobertura'], ['g', v.t === 'flat' ? 'Murete' : 'Empenas']].map(([k, n]) => el('button', { className: 'tog', textContent: n, 'aria-pressed': k === part, on: { click: () => { part = k; draw(); } } })));
      const rng = (n, k, min, max) => {
        const out = el('output', { textContent: v[k].toFixed(1) + ' m' });
        return el('label', { className: 'rng' }, n, el('input', { type: 'range', min, max, step: 0.1, value: v[k], on: { input: (e) => { out.textContent = (+e.target.value).toFixed(1) + ' m'; this.t.act('roof', { [k]: +e.target.value }); } } }), out);
      };
      p.replaceChildren(rng('Altura', 'h', 0.1, 6), rng('Beirado', 'o', 0, 1.5), tabs);
      this._picker(p, part === 'm' ? 'r' : 'w', v[part], (m) => this.t.act('roof', { [part]: m }));
    };
    draw();
  }

  // ---------------------------------------------------------------- avisos vindos das ferramentas
  changed() {
    if (!this.bUndo || !this.t) return;
    this.bUndo.disabled = !this.s.undoStack.length;
    this.bRedo.disabled = !this.s.redoStack.length;
    this.bFree.setAttribute('aria-pressed', this.t.free);
    for (const b of this.seg.children) b.setAttribute('aria-pressed', b.dataset.v === this.w.view);
    this.bTime.innerHTML = icon({ dia: 'sun', tarde: 'sunset', noite: 'moon' }[this.w.time]);
    this.bLv.textContent = levelName(this.w.level);
    this.bDn.disabled = this.w.level === 0;
    if (this.popFor && this.popFor !== this.t.sel?.id) this.pop(null);
    this._selbar();
    this.marks();
  }
  sound(n) { play(n); }
  label(text, x, y) {
    const l = $('#label');
    l.hidden = !text;
    if (text) { l.textContent = text; l.style.transform = `translate(${Math.round(Math.min(this.w.w - 90, x + 14))}px, ${Math.round(Math.max(8, y - 58))}px)`; }
  }
  toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(this.tt);
    this.tt = setTimeout(() => t.classList.remove('on'), Math.max(1700, msg.length * 52));
  }

  // ---------------------------------------------------------------- caixas de diálogo
  dialog(title, kids, btns = []) {
    const d = $('#dlg');
    return new Promise((res) => {
      let out = null;
      d.replaceChildren(el('h2', { textContent: title }), ...kids, el('div', { className: 'btns' }, ...btns.map(([n, v, c, ic]) => el('button', { className: c || '', html: (ic ? icon(ic) : '') + `<span>${n}</span>`, on: { click: async () => { if (typeof v === 'function') { if ((await v()) !== true) return; out = true; } else out = v; d.close(); } } }))));
      d.onclose = () => res(out);
      d.onclick = (e) => { if (e.target === d) d.close(); };
      d.showModal();
    });
  }
  text(s) { return el('p', { textContent: s }); }
}

function world_view(ui, v) {
  ui.w.view = v;
  if (v !== 'full' && ui.w.level > ui.s.maxLevel()) ui.w.level = ui.s.maxLevel();
  ui.w.invalidate();
  ui.changed();
  play('tick');
}
