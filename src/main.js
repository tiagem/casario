import { Store } from './store.js';
import { World } from './world.js';
import { Tools } from './tools.js';
import { UI, el } from './ui.js';
import { Walk } from './walk.js';
import { icon } from './icons.js';
import { sound, play } from './sound.js';
import './catalog2.js';
import { buildSample } from './sample.js';
import * as db from './saves.js';

const $ = (s) => document.querySelector(s);
const framed = window.self !== window.top; // dentro de outra página não há instalação nem descarregamentos
const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone;
const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const store = new Store();
let world;
try {
  world = new World($('#c'), store);
} catch (e) {
  document.body.innerHTML = '<p style="padding:2rem;max-width:40ch">Este navegador não conseguiu iniciar o 3D (WebGL). Experimenta noutro navegador ou reinicia o telemóvel.</p>';
  throw e;
}
const ui = new UI(world, store);
const tools = new Tools(world, store, ui);
const walk = new Walk(world, store);
let house = null; // {id, name}
let dirty = false, timer = 0, installEvt = null, inMenu = false;

// ---------------------------------------------------------------- guardar
const app = {
  seen: (l) => db.setPref('dicas', l),
  touch() { dirty = true; clearTimeout(timer); timer = setTimeout(save, 700); },
  menu, photo,
  walk(on) {
    if (on) { tools.set({ n: 'select' }); ui.setMode('select'); walk.start(); if (!ui.seen.has('visita')) { ui.seen.add('visita'); app.seen([...ui.seen]); ui.toast('Anda com o comando à esquerda e arrasta para olhar.'); } } else walk.stop();
    document.body.classList.toggle('walk', on);
    $('#walkui').hidden = !on;
    ui.changed();
  },
};

async function save(thumb) {
  clearTimeout(timer);
  if (store.tx) { timer = setTimeout(save, 700); return; } // a meio de um arrasto: espera
  if (!house || !dirty) return;
  if (store.empty && !house.saved) return;
  dirty = false;
  const { x, z, yaw, pitch, dist } = walk.on ? walk.saved : world.goal;
  house.saved = true;
  if (thumb || !house.thumb) house.thumb = shot();
  try {
    await db.put({ id: house.id, name: house.name, at: Date.now(), thumb: house.thumb, data: store.toJSON(), view: { x, z, yaw, pitch, dist, level: world.level, time: world.time, season: world.season, weather: world.weather, lakes: world.lakes, mats: tools.mats, cur: ui.cur } });
    db.setPref('last', house.id);
  } catch (e) {
    dirty = true;
    if (!app.warned) { app.warned = true; ui.toast('Não foi possível guardar neste navegador. Exporta a casa para não a perder.'); }
    console.warn(e);
  }
}

function shot() {
  const v = world.view, l = world.level;
  world.view = 'full';
  world.sync();
  const t = world.snapshot(356, 200, 'image/jpeg', 0.72);
  world.view = v;
  world.level = l;
  world.sync();
  return t;
}

function openHouse(h, menuBehind) {
  tools.set({ n: 'select' });
  house = { id: h.id, name: h.name, thumb: h.thumb, saved: !!h.saved };
  store.load(h.data || {});
  store.undoStack.length = 0;
  const v = h.view || {};
  world.level = 0;
  world.view = store.roofs.size ? 'full' : 'cut';
  if (v.mats) Object.assign(tools.mats, v.mats);
  if (v.cur) Object.assign(ui.cur, v.cur);
  world.lakes = v.lakes !== false;
  world.time = v.time || 'dia';
  world.setSeason(v.season || 'verao', v.weather || 'limpo', true);
  world.goal.yaw = v.yaw ?? 0.65;
  world.goal.pitch = v.pitch ?? 0.62;
  world.frameHouse();
  if (v.dist && !menuBehind) Object.assign(world.goal, { x: v.x, z: v.z, dist: v.dist });
  world.goal.y = 0;
  Object.assign(world.cam, world.goal);
  dirty = false;
}

// ---------------------------------------------------------------- início
const when = (t) => new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(t);

async function menu() {
  if (house) { tools.set({ n: 'select' }); if (dirty) await save(true); else if (house.saved && !house.fresh) { dirty = true; await save(true); } }
  ui.setMode('select');
  inMenu = true;
  document.body.classList.add('menu');
  world.setPad(0);
  if (store.roofs.size) world.view = 'full';
  world.level = 0;
  world.goal.pitch = 0.2;
  world.frameHouse();
  world.goal.dist *= 0.92;
  world.goal.y = -world.goal.dist * 0.04;
  ui.changed();
  await drawMenu();
  $('#home').hidden = false;
}

async function drawMenu() {
  let hs = [];
  try { hs = await db.list(); } catch { /* sem armazenamento */ }
  const card = (h) => el('div', { className: 'hs' },
    el('button', { on: { click: () => play('tick') || enter(h) } }, el('span', { className: 'im', style: { backgroundImage: h.thumb ? `url(${h.thumb})` : '' } }), el('span', { className: 'nm', textContent: h.name }), el('span', { className: 'dt', textContent: when(h.at) })),
    el('button', { className: 'more', html: icon('more'), 'aria-label': 'Opções de ' + h.name, on: { click: () => options(h) } }));
  const big = (cls, ic, n, d, fn) => el('div', { className: 'hs ' + cls }, el('button', { on: { click: fn } }, el('span', { className: 'im', html: icon(ic) }), el('span', { className: 'nm', textContent: n, style: { paddingRight: '12px' } }), el('span', { className: 'dt', textContent: d })));
  const set = el('div', { className: 'set' });
  if (!framed && !standalone && (installEvt || iOS)) set.append(el('button', { className: 'y', textContent: 'Instalar', on: { click: install } }));
  set.append(el('button', { className: 'ib', html: icon('gear'), 'aria-label': 'Definições', title: 'Definições', on: { click: settings } }));
  const sample = !hs.some((h) => h.id === 'exemplo');
  const list = el('div', { className: 'houses' }, big('new', 'plus', 'Nova casa', 'Terreno vazio', newHouse), ...hs.map(card), sample ? big('', 'house', 'Casa de exemplo', 'Explora à vontade', openSample) : null);
  $('#home').replaceChildren(el('header', {}, el('h1', { textContent: 'Casario' }), set), list);
}

function closeMenu() {
  inMenu = false;
  document.body.classList.remove('menu');
  $('#home').hidden = true;
  ui.setMode('select');
  world.goal.y = 0;
  world.goal.pitch = Math.max(0.6, world.goal.pitch);
  world.resize();
}
async function enter(h) {
  const full = await db.get(h.id).catch(() => h);
  openHouse({ ...(full || h), saved: true });
  closeMenu();
  db.setPref('last', h.id);
}
async function newHouse() {
  const r = await nameDialog('Nova casa', '', 'Criar', 'A minha casa');
  if (!r) return;
  openHouse({ id: db.uid(), name: r, view: { yaw: 0.35, pitch: 0.8 } });
  closeMenu();
  ui.setMode('build');
  help1();
}
function openSample() {
  openHouse({ id: 'exemplo', name: 'Casa de exemplo' });
  buildSample(store);
  world.view = 'full';
  world.frameHouse(true);
  dirty = true;
  save(true);
  closeMenu();
  help1();
}

function settings() {
  const box = el('div', { className: 'list' }), close = () => $('#dlg').close();
  const line = (n, fn) => el('button', { className: 'line', textContent: n, on: { click: () => { close(); fn(); } } });
  const draw = () => {
    const file = el('input', { type: 'file', accept: '.json,.casario,application/json', on: { change: (e) => { close(); importFile(e.target.files[0]); } } });
    box.replaceChildren(
      el('h3', { textContent: 'Gráficos' }), ui._seg(Object.entries(QUAL), world.quality, (q) => { world.setQuality(q); db.setPref('graficos', q); draw(); }),
      ui._switch('Som', sound.on, (v) => { sound.on = v; db.setPref('som', v); }),
      ...(document.fullscreenEnabled && !framed && !standalone ? [line('Ecrã inteiro', full)] : []),
      el('label', { className: 'line' }, 'Importar uma casa', file), line('Como se joga', help),
    );
  };
  draw();
  ui.dialog('Definições', [box], [['Fechar', null]]);
}

async function help1() {
  if (await db.pref('ajuda', false)) return;
  db.setPref('ajuda', true);
  help();
}
function help() {
  const rows = [['Um dedo', 'Move o terreno ou usa a ferramenta escolhida.'], ['Dois dedos', 'Aproximam, rodam e deslocam a câmara.'], ['Peças', 'Toca numa peça e depois no sítio. Também podes arrastar peças e padrões do painel para a casa.'], ['Barra', 'De cima para baixo: construir, pintar, mobilar, exterior e apagar.']];
  return ui.dialog('Como se joga', [el('dl', {}, ...rows.flatMap(([a, c]) => [el('dt', { textContent: a }), el('dd', { textContent: c })]))], [['Vamos a isso', true, 'p']]);
}

async function nameDialog(title, val, ok, ph) {
  const i = el('input', { className: 'field', value: val, maxLength: 40, placeholder: ph || '', 'aria-label': 'Nome da casa', enterKeyHint: 'done', on: { keydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#dlg .p').click(); } } } });
  const r = await ui.dialog(title, [i], [['Cancelar', null], [ok, 'ok', 'p']]);
  return r === 'ok' ? i.value.trim() || ph || val : null;
}

async function options(h) {
  const r = await ui.dialog(h.name, [], [['Mudar o nome', 'name', '', 'pencil'], ['Duplicar', 'copy', '', 'copy'], ...(framed ? [] : [['Exportar', 'exp', '', 'download']]), ['Apagar', 'del', '', 'trash']]);
  const f = r && (await db.get(h.id));
  if (!f) return;
  if (r === 'name') { const n = await nameDialog('Mudar o nome', h.name, 'Guardar'); if (n) { await db.put({ ...f, name: n }); if (house?.id === h.id) house.name = n; } }
  if (r === 'copy') await db.put({ ...f, id: db.uid(), name: (h.name + ' (cópia)').slice(0, 40), at: Date.now() });
  if (r === 'exp') return exportHouse(f);
  if (r === 'del' && (await ui.dialog(`Apagar “${h.name}”?`, [ui.text('A casa desaparece deste telemóvel e não há forma de a recuperar.')], [['Manter', null], ['Apagar', 'sim', 'd']]))) {
    await db.del(h.id);
    if (house?.id === h.id) { house = null; dirty = false; }
  }
  drawMenu();
}

const safe = (n) => n.normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'casa';
async function give(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  return true;
}
const exportHouse = (h) => give(new Blob([JSON.stringify({ app: 'casario', name: h.name, data: h.data, view: h.view })], { type: 'application/json' }), safe(h.name) + '.json');

async function importFile(f) {
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== 'casario' || typeof j.data !== 'object') throw 0;
    openHouse({ id: db.uid(), name: String(j.name || 'Casa importada').slice(0, 40), data: j.data, view: j.view }, true);
    dirty = true;
    await save(true);
    closeMenu();
  } catch {
    ui.toast('Este ficheiro não é uma casa do Casario. Escolhe um .json exportado pelo jogo.');
  }
}

async function photo() {
  tools.select(null);
  play('photo');
  const blob = await world.snapshot();
  const url = URL.createObjectURL(blob);
  await ui.dialog('Fotografia', [el('img', { className: 'photo', src: url, alt: 'Fotografia da casa' })], framed ? [['Fechar', null]] : [['Fechar', null], [navigator.canShare ? 'Partilhar ou guardar' : 'Guardar', () => give(blob, safe(house?.name || 'casa') + '.png'), 'p', 'download']]);
  URL.revokeObjectURL(url);
}

async function install() {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; return drawMenu(); }
  ui.dialog('Instalar no iPhone', [el('dl', {}, el('dt', { textContent: '1' }), el('dd', { textContent: 'Abre esta página no Safari e toca em Partilhar (o quadrado com a seta para cima).' }), el('dt', { textContent: '2' }), el('dd', { textContent: 'Escolhe “Adicionar ao ecrã principal”.' }), el('dt', { textContent: '3' }), el('dd', { textContent: 'Abre o Casario pelo ícone: fica em ecrã inteiro e funciona sem internet.' }))], [['Percebi', true, 'p']]);
}
async function full() {
  try {
    if (document.fullscreenElement) return document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* o navegador não deixa bloquear a orientação */ }
}

// ---------------------------------------------------------------- arranque
ui.init(tools, app);
store.listeners.add(() => { if (house && !inMenu) app.touch(); });
$('#walkexit').addEventListener('click', () => app.walk(false));
world.life.onland = () => play('land');
let kicked = 0;
walk.balls.onkick = () => { const n = performance.now(); if (n - kicked > 220) { kicked = n; play('kick'); } };
ui.look = (p, dx, dy) => walk.look(dx, dy);

{ // comando de andar
  const s = $('#stick'), k = s.firstElementChild;
  let id = null;
  const mv = (e) => {
    const r = s.getBoundingClientRect(), R = 46;
    let x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    const m = Math.hypot(x, y);
    if (m > R) { x *= R / m; y *= R / m; }
    k.style.transform = `translate(${x}px,${y}px)`;
    walk.stick = { x: x / R, y: y / R };
  };
  s.addEventListener('pointerdown', (e) => { id = e.pointerId; s.setPointerCapture(id); mv(e); });
  s.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); });
  const end = (e) => { if (e.pointerId !== id) return; id = null; k.style.transform = ''; walk.stick = { x: 0, y: 0 }; };
  s.addEventListener('pointerup', end);
  s.addEventListener('pointercancel', end);
}

addEventListener('keydown', (e) => {
  if (e.target.matches('input') || $('#dlg').open || inMenu) return;
  const k = e.key.toLowerCase();
  if (walk.on) { if (k === 'escape') app.walk(false); else walk.keys.add(k); return; }
  if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
  if ((e.metaKey || e.ctrlKey) && k === 'y') { e.preventDefault(); store.redo(); return; }
  if (e.metaKey || e.ctrlKey) return;
  const a = { r: 'rotate', delete: 'delete', backspace: 'delete', d: 'copy' }[k];
  if (a && tools.sel) { e.preventDefault(); tools.act(a); } else if (k === 'escape') { tools.sel ? tools.select(null) : ui.setMode('select'); } else if (k === 'q') world.orbit(-0.3, 0);
  else if (k === 'e') world.orbit(0.3, 0);
  else if (k === 'pageup') ui.level(1);
  else if (k === 'pagedown') ui.level(-1);
  else if (k.startsWith('arrow')) world.pan({ arrowleft: 60, arrowright: -60 }[k] || 0, { arrowup: 60, arrowdown: -60 }[k] || 0);
});
addEventListener('keyup', (e) => walk.keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => walk.keys.clear());

const fit = () => { world.resize(); if (!inMenu) ui.fit(); };
new ResizeObserver(fit).observe($('#c'));
addEventListener('orientationchange', () => setTimeout(fit, 250));
document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(true); });
addEventListener('pagehide', () => { if (dirty) save(); });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (inMenu) drawMenu(); });
addEventListener('appinstalled', () => { installEvt = null; if (inMenu) drawMenu(); });
$('#c').addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
$('#c').addEventListener('webglcontextrestored', () => { store.markAll(); world.shadows(); });
for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, (e) => e.preventDefault());

// cede qualidade por etapas até o telemóvel acompanhar
function lighter() {
  if (world.dpr > 1.3) { world.dpr = Math.max(1.25, world.dpr - 0.25); world.resize(); } else if (world.quality !== 'leve') { world.setQuality(world.quality === 'maximo' ? 'alto' : 'leve'); db.setPref('graficos', world.quality); }
  else if (world.dpr > 1) { world.dpr = 1; world.resize(); }
}
const QUAL = { maximo: 'Máximo', alto: 'Equilibrado', leve: 'Leve' };

let last = performance.now(), slow = 0;
function loop(t) {
  requestAnimationFrame(loop);
  const raw = t - last, dt = Math.min(0.05, raw / 1000);
  last = t;
  if (document.hidden) return;
  walk.tick(dt);
  if (world.cycle) world.setHour(world.hour + dt / 9, true); // um dia em quase quatro minutos
  tools.edge(dt);
  if (inMenu) world.orbit(dt * 0.05, 0);
  ui.tick();
  const drew = world.tick(dt);
  // baixa a resolução se o telemóvel não acompanhar
  if (drew && raw < 200) { slow = slow * 0.95 + (raw > 30 ? 1 : 0) * 0.05; if (slow > 0.6) { slow = 0; lighter(); } }
}

(async () => {
  sound.on = await db.pref('som', true);
  world.setQuality(await db.pref('graficos', 'maximo'));
  ui.seen = new Set(await db.pref('dicas', []));
  let h = null;
  try { const id = await db.pref('last'); h = id && (await db.get(id)); if (!h) h = (await db.list())[0]; } catch { /* sem armazenamento */ }
  if (h) openHouse({ ...h, saved: true }, true);
  else { buildSample(store); world.view = 'full'; world.frameHouse(true); house = null; }
  await menu();
  Object.assign(world.cam, world.goal);
  requestAnimationFrame(loop);
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator && !framed && location.protocol.startsWith('http')) {
    // versão nova descarregada: entra em vigor assim que se estiver no menu
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && inMenu) location.reload(); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();

if (new URLSearchParams(location.search).has('debug')) window.game = { store, world, tools, ui, walk, app };
