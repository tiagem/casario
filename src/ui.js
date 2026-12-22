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

const RAIL = [['build', 'build', 'Construir'], ['paint', 'paint', 'Pintar'], ['furnish', 'sofa', 'Mobilar'], ['garden', 'tree', 'Exterior'], ['erase', 'erase', 'Apagar']];

// Catálogo em dois níveis: secções de categorias -> peças. O terceiro valor é a imagem da categoria.
const names = Object.fromEntries([...CATS, ...GARDEN, ...PACKS]);
const cat = (id, th, n) => [id, n || names[id], th];
const NAV = {
  build: ['Construir', [['', [cat('rooms', '#room', 'Divisões'), cat('porta', 'pentrada', 'Portas'), cat('janela', 'jportada', 'Janelas'), cat('roof', '#roof', 'Telhado'), cat('escadas', 'escada', 'Escadas'), cat('fences', 'muroseco', 'Muros')]]]],
  furnish: ['Mobilar', [
    ['', [cat('sala', 'sofa3'), cat('cozinha', 'frigoretro'), cat('quarto', 'camacasal'), cat('banho', 'banheirapes'), cat('escritorio', 'secretaria', 'Escritório'), cat('decor', 'monstera'), cat('luz', 'candeeirope')]],
    ['Temas', [cat('natal', 'arvorenatal', 'Natal'), cat('spa', 'jacuzzi', 'Spa'), cat('loft', 'ovo', 'Moderno'), cat('cafe', 'cafeprof', 'Café'), cat('jogos', 'arcade', 'Jogos'), cat('festa', 'pianocauda', 'Festa'), cat('criancas', 'foguetao'), cat('medieval', 'trono'), cat('misterio', 'aboboraluz')]],
  ]],
  garden: ['Exterior', [
    ['', [cat('terra', '!hill', 'Relevo'), cat('x', '~calcada', 'Caminhos'), cat('p', '~agua', 'Piscina'), cat('fences', 'estacas', 'Muros'), cat('arvores', 'carvalho'), cat('plantas', 'hortensia'), cat('natureza', 'cascata'), cat('exterior', 'guardasol')]],
    ['Temas', [cat('romantico', 'gazebo', 'Romântico'), cat('quinta', 'vaca'), cat('praia', 'barracaazul'), cat('rua', 'eletrico', 'Rua'), cat('estruturas', 'casaarvore', 'Estruturas')]],
  ]],
};
const SURF = [['w', 'Paredes'], ['f', 'Chão'], ['r', 'Telhado']];
const VIEWS = { full: ['house', 'Casa completa'], cut: ['cut', 'Paredes em corte'], low: ['plan', 'Paredes baixas'] };
// dicas que só aparecem na primeira vez
const TIPS = {
  rooms: 'Arrasta no terreno para desenhar.', fences: 'Arrasta no terreno para desenhar.', roof: 'Arrasta por cima das paredes.', terra: 'Mantém o dedo no terreno para o moldar.',
  x: 'Arrasta um padrão para o terreno, ou desenha a área.', p: 'Arrasta no terreno para escavar a piscina.', w: 'Arrasta um padrão para a parede, ou toca nela.', f: 'Arrasta um padrão para o chão, ou toca nele.', r: 'Arrasta um padrão para o telhado, ou toca nele.', place: 'Toca no sítio onde a queres, ou arrasta-a do catálogo.', all: 'Toca no que queres apagar, ou passa o dedo por cima.',
};
export const levelName = (l) => (l === 0 ? 'R/C' : l + '.º');

export class UI {
  constructor(world, store) {
    this.w = world;
    this.s = store;
    this.mode = 'select';
    this.page = { build: null, furnish: null, garden: null }; // categoria aberta em cada área
    this.use = 'w';
    this.seen = new Set();
    this.cur = { w: matOf('liso', '#a9cfe8'), f: matOf('espinha'), x: matOf('calcada'), r: matOf('telha'), p: matOf('agua') };
    this.slot = 0;
    this.lastC = {};
    this.queue = [];
    this.thumbs = new Map();
  }

  init(tools, app) {
    this.t = tools;
    this.app = app;
    $('#menu').innerHTML = icon('menu');
    $('#menu').addEventListener('click', () => app.menu());
    for (const [m, ic, n] of RAIL) $('#rail').append(el('button', { html: icon(ic), 'aria-label': n, title: n, on: { click: () => this.setMode(m === this.mode ? 'select' : m) }, 'data-m': m }));

    this.bUndo = ib('undo', 'Desfazer', () => { if (this.s.undo()) play('tick'); });
    this.bRedo = ib('redo', 'Refazer', () => { if (this.s.redo()) play('tick'); });
    $('#tl').append(this.bUndo, this.bRedo);

    this.bTime = ib('sun', 'Luz, estação e tempo', () => ($('#pop').hidden || !$('#pop').classList.contains('amb') ? this.pop((p) => this._ambient(p), 'amb') : this.pop(null)));
    $('#tr').append(this.bTime, ib('walk', 'Visitar a casa a pé', () => app.walk(true)));

    this.bView = ib('cut', 'Mudar a vista das paredes', () => { const o = Object.keys(VIEWS), v = o[(o.indexOf(this.w.view) + 1) % 3]; world_view(this, v); this.toast(VIEWS[v][1]); });
    this.bUp = ib('cup', 'Piso de cima', () => this.level(1));
    this.bLv = el('b');
    this.bDn = ib('cdown', 'Piso de baixo', () => this.level(-1));
    $('#floors').append(this.bView, this.bUp, this.bLv, this.bDn);

    this._orbit();
    // sinal de que o catálogo continua para baixo
    const body = $('#body'), more = () => $('#tray').classList.toggle('more', body.scrollHeight - body.scrollTop - body.clientHeight > 12);
    body.addEventListener('scroll', more, { passive: true });
    new MutationObserver(more).observe(body, { childList: true, subtree: true });
    new ResizeObserver(more).observe(body);
    $('#porticon').innerHTML = icon('phone');
    $('#walkexit').innerHTML = icon('x');
    $('#walkphoto').innerHTML = icon('camera');
    $('#walkphoto').addEventListener('click', () => app.photo());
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

  // fila de escolhas exclusivas: ícone por cima, nome por baixo
  _seg(list, cur, fn, cls = '') {
    return el('div', { className: 'seg ' + cls, role: 'group' }, ...list.map(([id, n, ic]) => el('button', { html: (ic ? icon(ic) : '') + `<span>${n}</span>`, 'aria-pressed': id === cur, on: { click: () => { fn(id); play('tick'); } } })));
  }
  _switch(n, on, fn) {
    const b = el('button', { className: 'switch', role: 'switch', 'aria-checked': on, html: `<span>${n}</span><i></i>`, on: { click: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); fn(v); play('tick'); } } });
    return b;
  }

  _ambient(p) {
    const w = this.w, S = { primavera: 'flower', verao: 'sun', outono: 'leaf', inverno: 'snow' }, W = { limpo: 'clear', petalas: 'flower', folhas: 'leaf', chuva: 'rain', neve: 'snow', pirilampos: 'spark' };
    const draw = () => {
      const row = (list, cur, fn) => this._seg(list, cur, (id) => { fn(id); this.app.touch(); this.changed(); draw(); }, 'tall');
      p.replaceChildren(
        row([['dia', 'Dia', 'sun'], ['tarde', 'Tarde', 'sunset'], ['noite', 'Noite', 'moon'], ['ciclo', 'Automático', 'cycle']], w.cycle ? 'ciclo' : w.time, (t) => { w.cycle = t === 'ciclo'; if (!w.cycle) w.setTime(t); }),
        row(Object.entries(SEASONS).map(([k, n]) => [k, n, S[k]]), w.season, (s) => w.setSeason(s)),
        row(Object.entries(WEATHER).map(([k, n]) => [k, n, W[k]]), w.weather, (x) => w.setWeather(x)),
        el('button', { className: 'line', html: icon('camera') + 'Tirar fotografia', on: { click: () => { this.pop(null); this.app.photo(); } } }),
      );
    };
    draw();
  }

  tip(k) {
    if (!TIPS[k] || this.seen.has(k)) return;
    this.seen.add(k);
    this.app.seen?.([...this.seen]);
    this.toast(TIPS[k]);
  }

  // ---------------------------------------------------------------- modos
  setMode(m) {
    this.mode = m;
    $('#toast').classList.remove('on');
    this.pop(null);
    if (m === 'select') this.t.set({ n: 'select' });
    else if (m === 'erase') { this.t.set({ n: 'erase', what: 'all' }); this.tip('all'); } else this._enter();
    this.render();
  }

  get at() { return this.mode === 'paint' ? this.use : this.page[this.mode]; }

  go(id) {
    if (this.mode === 'paint') this.use = id; else this.page[this.mode] = id;
    this._enter();
    this.render();
  }

  // escolhe logo a ferramenta certa para a página aberta
  _enter() {
    const t = this.at;
    if (t === 'rooms') this.t.set({ n: 'room' });
    else if (t === 'roof') this.t.set({ n: 'roof', t: this.roofT || 'gable' });
    else if (t === 'terra') this.t.set({ n: 'terra', mode: this.terraMode || 'up' });
    else if (['w', 'f', 'r', 'x', 'p'].includes(t)) this.t.set({ n: 'paint', use: t, mat: this.cur[t] });
    else this.t.set({ n: 'select' });
    this.tip(t);
  }

  // espaço ocupado pelo painel, para a casa ficar centrada no que sobra
  fit() {
    const open = this.mode !== 'select' && this.mode !== 'erase';
    document.documentElement.style.setProperty('--pad', open ? 'var(--open)' : 'var(--dock)');
    this.w.setPad(open ? $('#tray').getBoundingClientRect().right + 4 : 0);
  }

  render() {
    const m = this.mode;
    for (const b of document.querySelectorAll('#rail [data-m]')) b.setAttribute('aria-pressed', b.dataset.m === m);
    $('#tray').hidden = m === 'select' || m === 'erase';
    this._erasebar();
    this.fit();
    if ($('#tray').hidden) return;
    this.queue = [];
    const head = $('#head'), body = $('#body'), foot = $('#foot'), t = this.at;
    body.replaceChildren();
    foot.replaceChildren();
    body.scrollTop = 0;
    const x = ib('x', 'Fechar', () => this.setMode('select'), { className: 'hb' });
    if (m === 'paint') {
      head.replaceChildren(this._seg(SURF, t, (id) => this.go(id)), x);
      return this._paint(body, foot, t);
    }
    const [title, secs] = NAV[m];
    if (!t) {
      head.replaceChildren(el('h2', { textContent: title }), x);
      for (const [n, list] of secs) {
        if (n) body.append(el('h3', { textContent: n }));
        body.append(el('div', { className: 'grid' }, ...list.map((c) => this._tile(...c))));
      }
      if (this.scrolls?.[m]) body.scrollTop = this.scrolls[m];
      return;
    }
    const name = secs.flatMap((q) => q[1]).find((c) => c[0] === t)[1];
    head.replaceChildren(el('button', { className: 'back', html: icon('back') + `<h2>${name}</h2>`, 'aria-label': 'Voltar a ' + title, on: { click: () => this.go(null) } }), x);
    if (t === 'rooms') return this._rooms(body);
    if (t === 'roof') return this._roof(body);
    if (t === 'terra') return this._terra(body);
    if (t === 'fences') return this._cards(body, Object.values(FENCES), (d) => ({ n: 'wall', k: d.id }));
    if (t === 'porta' || t === 'janela') return this._cards(body, Object.values(OPENS).filter((d) => d.kind === t), (d) => ({ n: 'place', t: d.id }));
    if (t === 'x' || t === 'p') return this._paint(body, foot, t);
    this._cards(body, byCat(t), (d) => ({ n: 'place', t: d.id }));
  }

  _tile(id, name, th) {
    const b = el('button', { className: 'card', on: { click: () => { (this.scrolls ||= {})[this.mode] = $('#body').scrollTop; this.go(id); play('tick'); } } }, el('div', { className: 'th' }), el('span', { textContent: name }));
    const box = b.firstChild;
    if (th[0] === '~') box.append(el('i', { className: 'sw', style: { backgroundImage: `url(${swatch(matOf(th.slice(1)))})` } }));
    else if (th[0] === '!') box.innerHTML = icon(th.slice(1));
    else if (th === '#room') this._thumb(box, 'n#room', () => this._demo('room'));
    else if (th === '#roof') this._thumb(box, 'n#roof', () => this._roofDemo('hip'));
    else { const d = ITEMS[th] || OPENS[th] || FENCES[th]; this._thumb(box, 'n' + th, () => this.w.meshOf(d), d); }
    return b;
  }

  // apagar não precisa de painel: só de saber o quê
  _erasebar() {
    const b = $('#modebar');
    b.hidden = this.mode !== 'erase';
    if (b.hidden) return;
    const draw = () => b.replaceChildren(this._seg([['all', 'Peças e paredes'], ['floor', 'Chão'], ['room', 'Divisão inteira']], this.t.tool.what, (w) => { this.t.set({ n: 'erase', what: w }); draw(); }), ib('x', 'Terminar', () => this.setMode('select'), { className: 'hb' }));
    draw();
  }

  _is(t) {
    const c = this.t.tool;
    return Object.keys(t).every((k) => c[k] === t[k]);
  }

  _card(name, tool, th, piece) {
    const c = el('button', { className: 'card', 'aria-pressed': this._is(tool) }, el('div', { className: 'th' }), el('span', { textContent: name }));
    c._tool = tool;
    this._thumb(c.firstChild, ...th);
    const pick = () => {
      if (piece) tool.c = this.lastC[tool.t];
      if (this._is(tool) && piece) this.t.set({ n: 'select' });
      else { this.t.set({ ...tool }); if (piece) this.tip('place'); }
      play('tick');
      this.marks();
    };
    this._carry(c, pick, () => c.querySelector('canvas'), (e) => {
      if (!this._is(tool)) this.t.set({ ...tool });
      const d = piece ? this.t.dragNew(tool.t, this.lastC[tool.t], e) : this.t.dragStamp(tool, e);
      return { ...d, end: (ok) => { d.end(ok); if (piece && !ITEMS[tool.t]?.multi && this.t.tool.n === 'place') this.t._rest(); this.marks(); } };
    });
    return c;
  }

  // Tocar escolhe; arrastar para fora do painel (ou manter o dedo e puxar) leva a coisa na mão.
  _carry(c, tap, picture, begin, always) {
    let s = null, d = null, hold = 0, skip = false;
    const chip = $('#carry');
    const start = (e) => {
      clearTimeout(hold);
      try { c.setPointerCapture(s.id); } catch { /* já não está pousado */ }
      const pic = picture();
      chip.replaceChildren();
      chip.style.backgroundImage = typeof pic === 'string' ? pic : '';
      if (pic instanceof HTMLCanvasElement) { const k = document.createElement('canvas'); k.width = pic.width; k.height = pic.height; k.getContext('2d').drawImage(pic, 0, 0); chip.append(k); }
      d = begin(e);
      navigator.vibrate?.(8);
      move(e);
    };
    const move = (e) => {
      const inside = e.clientX < this.w.padLeft;
      d.move(e);
      chip.hidden = !(inside || (always && !d.live?.())); // já se vê na casa: a miniatura só tapava
      chip.style.transform = `translate(${Math.round(e.clientX - 28)}px, ${Math.round(e.clientY - (e.pointerType === 'mouse' ? 28 : 76))}px)`;
    };
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      s = { x: e.clientX, y: e.clientY, id: e.pointerId };
      d = null; skip = false;
      clearTimeout(hold);
      if (e.pointerType !== 'mouse') hold = setTimeout(() => { if (s && !d) start(e); }, 330);
    });
    c.addEventListener('pointermove', (e) => {
      if (!s || e.pointerId !== s.id) return;
      if (d) return move(e);
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.hypot(dx, dy) < 9) return;
      clearTimeout(hold);
      if (Math.abs(dx) > Math.abs(dy) * 0.7 || e.pointerType === 'mouse') start(e);
    });
    // enquanto leva alguma coisa, o painel não pode começar a deslizar
    c.addEventListener('touchmove', (e) => { if (d && e.cancelable) e.preventDefault(); }, { passive: false });
    const fin = (e) => {
      if (!s || e.pointerId !== s.id) return;
      clearTimeout(hold);
      if (d) { d.end(e.type === 'pointerup' && e.clientX >= this.w.padLeft); skip = true; chip.hidden = true; }
      s = d = null;
    };
    c.addEventListener('pointerup', fin);
    c.addEventListener('pointercancel', fin);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('click', () => { if (skip) { skip = false; return; } tap(); });
  }

  marks() {
    for (const c of document.querySelectorAll('#body .card')) if (c._tool) c.setAttribute('aria-pressed', this._is(c._tool));
  }

  _cards(body, defs, toolOf) {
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
    const g = el('div', { className: 'grid' });
    g.append(this._card('Divisão', { n: 'room' }, ['#room', () => this._demo('room')]), this._card('Parede', { n: 'wall', k: 'w' }, ['#wall', () => this._demo('w')]), this._card('Meia parede', { n: 'wall', k: 'h' }, ['#half', () => this._demo('h')]));
    body.append(g, el('h3', { textContent: 'Acabamentos' }), this._matBtns([['inner', 'Interior', 'w'], ['outer', 'Exterior', 'w'], ['floor', 'Chão', 'f']]));
  }

  _roofDemo(t) {
    const G = this.w.meshOf(FENCES.vidro), r = ROOFS[t];
    G.clear();
    this.w.addMeshes(G, buildRoof({ t, l: 0, x0: 0, z0: 0, x1: 5, z1: 4, dir: 0, h: r.h, o: t === 'flat' ? 0.1 : 0.4, m: matOf('telha'), g: matOf('estuque') }));
    return G;
  }

  _roof(body) {
    body.append(el('button', { className: 'wide', textContent: 'Cobrir a casa', on: { click: () => this.t.autoRoof() } }));
    const g = el('div', { className: 'grid' });
    for (const [t, r] of Object.entries(ROOFS)) {
      const c = this._card(r.n, { n: 'roof', t }, ['roof' + t, () => this._roofDemo(t)]);
      c.addEventListener('click', () => { this.roofT = t; });
      // com um telhado selecionado, o cartão muda-lhe a forma
      c.addEventListener('click', (e) => { const s = this.t.sel; if (s?.coll === 'roofs') { e.stopImmediatePropagation(); this.roofT = t; this.t.tool = { n: 'roof', t }; this.t.act('roof', { t, h: this.t.selV.t === 'flat' || t === 'flat' ? r.h : this.t.selV.h, o: t === 'flat' ? 0.1 : Math.max(0.3, this.t.selV.o) }); this.marks(); } }, true);
      g.append(c);
    }
    body.append(g, el('h3', { textContent: 'Acabamentos' }), this._matBtns([['roof', 'Cobertura', 'r'], ['outer', 'Empenas', 'w']]));
  }

  _range(n, v, min, max, step, unit, fn) {
    const f = (x) => (+x).toFixed(1).replace('.', ',') + unit, o = el('output', { textContent: f(v) });
    return el('label', { className: 'rng' }, n, el('input', { type: 'range', min, max, step, value: v, on: { input: (e) => { o.textContent = f(e.target.value); fn(+e.target.value); } } }), o);
  }

  _terra(body) {
    const M = [['up', 'Subir', 'hill'], ['down', 'Escavar', 'shovel'], ['smooth', 'Alisar', 'smooth'], ['flat', 'Nivelar', 'flat'], ['zero', 'Repor', 'reset']], box = el('div');
    const draw = () => box.replaceChildren(this._seg(M, this.t.tool.mode, (m) => { this.terraMode = m; this.t.set({ n: 'terra', mode: m }); draw(); }, 'tall'));
    draw();
    const pre = ([id, n]) => el('button', { textContent: n, on: { click: () => { const b = this.w.bounds(), c = b ? [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2] : [this.w.goal.x, this.w.goal.z]; this.s.run(() => this.w.terrain.preset(id, ...c)); this.w.frameHouse(); play('build'); } } });
    body.append(box, this._range('Tamanho', this.t.terra.r, 1.5, 9, 0.5, ' m', (v) => { this.t.terra.r = v; }), this._switch('Água nas covas', this.w.lakes, (v) => { this.w.lakes = v; this.s.markAll(); this.app.touch(); }),
      el('h3', { textContent: 'Terrenos prontos' }), el('div', { className: 'opts' }, ...[['plano', 'Plano'], ['colinas', 'Colinas'], ['serra', 'Serra'], ['lago', 'Lago'], ['rio', 'Rio'], ['ilha', 'Ilha']].map(pre)));
  }

  _paint(body, foot, use) {
    if (use === 'w' || use === 'f') {
      const row = el('div', { className: 'row' });
      const draw = () => row.replaceChildren(this._seg([[true, 'Divisão'], [false, use === 'w' ? 'Parede' : 'Quadrado']], this.t.whole, (v) => { this.t.whole = v; draw(); }), pk);
      const pk = ib('pipette', 'Copiar um acabamento da casa', () => { const on = this.t.tool.n !== 'pick'; this.t.set(on ? { n: 'pick' } : { n: 'paint', use, mat: this.cur[use] }); pk.setAttribute('aria-pressed', on); if (on) this.toast('Toca na superfície que queres copiar.'); }, { className: 'hb' });
      draw();
      foot.append(row);
    }
    this._picker(body, use, this.cur[use], (m) => { this.cur[use] = m; this.t.set({ n: 'paint', use, mat: m }); this.app.touch(); }, foot, true);
  }

  picked(mat, use) {
    this.mode = use === 'x' ? 'garden' : 'paint';
    if (use === 'x') this.page.garden = 'x'; else this.use = use;
    this.cur[use] = mat;
    this.t.set({ n: 'paint', use, mat });
    this.render();
    play('tick');
    this.toast('Copiado. Agora pinta com este acabamento.');
  }

  // escolha de padrão + cores
  _picker(host, use, mat, cb, foot, drag) {
    const { p, c } = parseMat(mat);
    let id = p.id, cols = c.slice(), slot = 0;
    const g = el('div', { className: 'sws' });
    const f = el('div');
    const emit = () => { cb(matOf(id, ...cols)); draw(); };
    const list = patternsFor(use);
    const last = new Map([[id, cols]]);
    const choose = (q) => { if (q.id !== id) { last.set(id, cols); id = q.id; cols = (last.get(id) || q.c).slice(); slot = 0; } emit(); play('tick'); };
    const btns = list.map((q) => {
      const b = el('button', { className: 'sw', title: q.n, 'aria-label': q.n });
      if (drag) this._carry(b, () => choose(q), () => b.style.backgroundImage, (e) => { choose(q); return this.t.dragPaint(this.t.tool, e); }, true);
      else b.addEventListener('click', () => choose(q));
      return b;
    });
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
    const box = el('div', { className: 'cols' });
    // padrões de duas cores: escolhe qual delas estás a mudar
    if (cols.length > 1) box.append(el('div', { className: 'slots' }, ...cols.map((c, i) => el('button', { className: 'dot', style: { background: c }, 'aria-pressed': i === slot, 'aria-label': `Mudar a cor ${i + 1}`, on: { click: () => onSlot(i) } }))));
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
    if (fill) { fill(p); $('#toast').classList.remove('on'); }
    this._selbar();
  }

  _selbar() {
    const b = $('#selbar'), sel = this.t.sel, v = this.t.selV;
    if (!sel || !v) { b.hidden = true; b._k = null; return; }
    const isR = sel.coll === 'roofs', def = isR ? null : defOf(sel.coll, v);
    const k = sel.coll + sel.id + this.popFor + this.popKind;
    b.hidden = false;
    if (b._k === k) return;
    b._k = k;
    const B = (ic, n, a, c = '') => el('button', { html: icon(ic), 'aria-label': n, title: n, className: c, on: { click: () => this.t.act(a) } });
    const P = (ic, n, kind, fill) => { const on = this.popFor === sel.id && this.popKind === kind; return el('button', { html: icon(ic), 'aria-label': n, title: n, 'aria-pressed': on, on: { click: () => { this.popKind = kind; this.pop(on ? null : fill); } } }); };
    b.replaceChildren(...[
      def?.mount === 'wall' ? null : B(sel.coll === 'opens' ? 'flip' : 'rotate', sel.coll === 'opens' ? 'Virar' : 'Rodar', 'rotate'),
      P('palette', isR ? 'Forma e acabamentos' : 'Cores', 'cor', (p) => (isR ? this._roofPop(p) : this._colPop(p))),
      B('copy', 'Duplicar', 'copy'),
      B('trash', 'Apagar', 'delete', 'del'),
      isR || def?.stairs || def?.kind === 'porta' ? null : P('more', 'Mais opções', 'mais', (p) => this._morePop(p)),
    ].filter(Boolean));
  }

  _morePop(p) {
    p.append(
      el('div', { className: 'step' }, 'Altura', ib('cdown', 'Descer', () => this.t.act('down'), { className: 'hb' }), ib('cup', 'Subir', () => this.t.act('up'), { className: 'hb' })),
      this._switch('Alinhar à grelha', !this.t.free, (v) => { this.t.free = !v; }),
    );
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
      p.replaceChildren(
        this._range('Altura', v.h, 0.1, 6, 0.1, ' m', (h) => this.t.act('roof', { h })), this._range('Beirado', v.o, 0, 1.5, 0.1, ' m', (o) => this.t.act('roof', { o })),
        this._seg([['m', 'Cobertura'], ['g', v.t === 'flat' ? 'Murete' : 'Empenas']], part, (k) => { part = k; draw(); }),
      );
      this._picker(p, part === 'm' ? 'r' : 'w', v[part], (m) => this.t.act('roof', { [part]: m }));
    };
    draw();
  }

  // ---------------------------------------------------------------- avisos vindos das ferramentas
  changed() {
    if (!this.bUndo || !this.t) return;
    // só aparece o que serve para alguma coisa neste momento
    this.bUndo.hidden = !this.s.undoStack.length;
    this.bRedo.hidden = !this.s.redoStack.length;
    this.bView.innerHTML = icon(VIEWS[this.w.view][0]);
    this.bTime.innerHTML = icon({ dia: 'sun', tarde: 'sunset', noite: 'moon' }[this.w.time]);
    const l = this.w.level, built = this.s.walls.size > 0 || this.s.floors.size > 0;
    this.bLv.textContent = levelName(l);
    this.bUp.hidden = !built || l > this.s.maxLevel();
    this.bDn.hidden = l === 0;
    this.bLv.hidden = !built;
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
