// Gestos e ferramentas. Um dedo usa a ferramenta (ou arrasta o terreno),
// dois dedos movem, aproximam e rodam a câmara.
import * as T from '../vendor/three.min.js';
import { LH, FT, ROOFS, openEdges } from './house.js';
import { ITEMS, OPENS, FENCES, defOf } from './catalog.js';
import { parseMat, matOf } from './materials.js';
import { fk } from './store.js';
import * as ops from './ops.js';
import { LAKE } from './terrain.js';

const TAP = 9; // px
const ACC = '#ffc21a';
const basic = (c, o = 1, depth = false) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: depth, depthWrite: false, fog: false, toneMapped: false });
const box = new T.BoxGeometry(1, 1, 1);

export class Tools {
  constructor(world, store, ui) {
    this.w = world;
    this.s = store;
    this.ui = ui; // { changed(), toast(msg), label(text,x,y), sound(name) }
    this.tool = { n: 'select' };
    this.sel = null;
    this.free = false;
    this.whole = true;
    this.terra = { r: 3, k: 1 };
    this.mats = {
      inner: matOf('liso', '#f3efe6'), outer: matOf('estuque'), floor: matOf('soalho'), roof: matOf('telha'),
    };
    this.ptr = new Map();
    this.mPrev = basic('#2f7de0', 0.5);
    this.mBad = basic('#d8402f', 0.55);
    this.mSel = basic(ACC, 0.95);
    this.mSelD = basic(ACC, 1, true);
    this.prev = new T.Group();
    this.selG = new T.Group();
    world.overlay.add(this.prev, this.selG);
    store.listeners.add(() => this._validateSel());
    world.onlift = (h) => { this.selG.position.y = h; };
    const c = world.canvas;
    c.addEventListener('pointerdown', (e) => this.down(e));
    c.addEventListener('pointermove', (e) => this.move(e));
    c.addEventListener('pointerup', (e) => this.up(e));
    c.addEventListener('pointercancel', (e) => this.up(e, true));
    c.addEventListener('wheel', (e) => { e.preventDefault(); world.zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)), e.offsetX, e.offsetY); }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- estado
  set(tool) {
    this.cancel();
    this.select(null, true);
    this.tool = tool;
    const n = tool.n;
    this.w.forceRoofs = n === 'roof' || (n === 'place' && ITEMS[tool.t]?.roof) || (n === 'paint' && tool.use === 'r');
    const draws = ['room', 'wall', 'roof'].includes(n) || (n === 'paint' && 'fxp'.includes(tool.use)) || (n === 'erase' && tool.what === 'floor');
    this.w.grid.visible = draws || n === 'place';
    if (n === 'terra' && this.w.level) { this.w.level = 0; this.w.goal.y = 0; }
    const inside = ['room', 'wall'].includes(n) || (n === 'paint' && 'fw'.includes(tool.use)) || (n === 'place' && !ITEMS[tool.t]?.out && !ITEMS[tool.t]?.roof && !OPENS[tool.t]);
    if (inside && this.w.view === 'full' && (this.s.roofs.size || this.s.maxLevel() > this.w.level)) this.w.view = 'cut';
    this.w.invalidate();
    this.ui.changed();
  }

  setLevel(l) {
    this.select(null, true);
    this.w.level = Math.max(0, l);
    this.w.goal.y = this.w.level * LH;
    this.w.invalidate();
    this.ui.changed();
  }

  _validateSel() {
    if (this.sel && !this.s[this.sel.coll].has(this.sel.id)) this.select(null);
    else if (this.sel && !this.drag) { this.riders = null; this._draw(); }
    this.ui.changed();
  }

  get selV() { return this.sel ? this.live || this.s[this.sel.coll].get(this.sel.id) : null; }

  select(sel, quiet) {
    this.sel = sel;
    this.riders = null;
    this.live = null;
    this.fresh = false;
    this._draw();
    if (!quiet) this.ui.changed();
  }

  // ---------------------------------------------------------------- seleção desenhada
  _clear(g) { for (const c of [...g.children]) g.remove(c); }

  _frame(g, w, d, y, mat, t = 0.05) {
    for (const s of [-1, 1]) {
      const a = new T.Mesh(box, mat), b = new T.Mesh(box, mat);
      a.scale.set(w + t, 0.02, t); a.position.set(0, y, (s * d) / 2);
      b.scale.set(t, 0.02, d - t); b.position.set((s * w) / 2, y, 0);
      a.renderOrder = b.renderOrder = 10;
      g.add(a, b);
    }
  }

  _draw() {
    const w = this.w;
    this._clear(this.selG);
    if (!this.sel || !w.life.drops.has(this.sel.coll + ':' + this.sel.id)) this.selG.position.y = 0;
    w.invalidate();
    if (!this.sel) { w.setHidden([]); return; }
    const { coll, id } = this.sel;
    const v = this.selV;
    if (!v) return;
    if (coll === 'roofs') {
      w.setHidden([]);
      const g = new T.Group();
      g.position.set((v.x0 + v.x1) / 2, (v.l + 1) * LH + 0.05, (v.z0 + v.z1) / 2);
      this._frame(g, v.x1 - v.x0, v.z1 - v.z0, 0, this.mSel, 0.08);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const h = new T.Mesh(Tools.ball, this.mSel);
        h.position.set((sx * (v.x1 - v.x0)) / 2, 0, (sz * (v.z1 - v.z0)) / 2);
        h.scale.setScalar(Math.max(0.18, w.cam.dist * 0.011));
        h.renderOrder = 11;
        g.add(h);
      }
      this.selG.add(g);
      return;
    }
    const def = defOf(coll, v);
    const riders = coll === 'objs' ? this.riders || (this.riders = ops.riders(this.s, id)) : [];
    w.setHidden([coll + ':' + id, ...riders.map((k) => 'objs:' + k)]);
    const g = w.meshOf(def, v.c);
    w.matrixOf(coll, v).decompose(g.position, g.quaternion, g.scale);
    const bad = this.badPos;
    const m = bad ? this.mBad : def.mount || coll === 'opens' ? this.mSel : this.mSelD;
    if (def.mount === 'wall' || coll === 'opens') {
      const y0 = coll === 'opens' ? def.hole[0] : 0, h = coll === 'opens' ? def.hole[1] - def.hole[0] : def.h;
      const f = new T.Group();
      f.rotation.x = Math.PI / 2;
      f.position.set(0, y0 + h / 2, coll === 'opens' ? 0 : 0.05);
      this._frame(f, def.s[0] + 0.06, h + 0.06, 0, m, 0.035);
      g.add(f);
    } else {
      this._frame(g, def.s[0] + 0.1, def.s[1] + 0.1, def.mount === 'ceil' ? -0.02 : 0.02, m);
      if (!def.mount && !def.multi) {
        const a = new T.Mesh(Tools.tri, m);
        a.position.set(0, 0.03, def.s[1] / 2 + 0.24);
        a.renderOrder = 10;
        g.add(a);
      }
    }
    this.selG.add(g);
    if (riders.length) {
      const o = this.s.objs.get(id);
      for (const k of riders) {
        const q = this._riderAt(this.s.objs.get(k), o, v);
        const rg = w.meshOf(ITEMS[q.t], q.c);
        w.matrixOf('objs', q).decompose(rg.position, rg.quaternion, rg.scale);
        this.selG.add(rg);
      }
    }
  }

  _riderAt(q, from, to) {
    const a = ((to.r - from.r) * Math.PI) / 180, dx = q.x - from.x, dz = q.z - from.z;
    const r3 = (n) => Math.round(n * 1000) / 1000;
    return { ...q, l: to.l, x: r3(to.x + dx * Math.cos(a) + dz * Math.sin(a)), z: r3(to.z - dx * Math.sin(a) + dz * Math.cos(a)), r: (((q.r + to.r - from.r) % 360) + 360) % 360, y: r3((q.y || 0) + (to.y || 0) - (from.y || 0)) };
  }

  // grava a posição nova do objeto selecionado (e do que tem em cima)
  _commitObj(v) {
    const { id } = this.sel;
    const old = this.s.objs.get(id);
    this.s.run(() => {
      for (const k of this.riders || []) { const q = this.s.objs.get(k); if (q) this.s.set('objs', k, this._riderAt(q, old, v)); }
      this.s.set('objs', id, v);
    });
  }

  // ---------------------------------------------------------------- ações da seleção
  act(a, val) {
    const s = this.s, sel = this.sel, v = this.selV;
    if (!sel || !v) return;
    const { coll, id } = sel;
    this.fresh = false;
    if (a === 'done') { this.select(null); return; }
    if (a === 'delete') { s.run(() => ops.removeObj(s, coll, id)); this.ui.sound('del'); this.select(null); return; }
    if (a === 'colors') { s.set(coll, id, { ...v, c: val }); this._draw(); return; }
    if (a === 'roof') { s.set('roofs', id, { ...v, ...val }); this._draw(); return; }
    if (coll === 'roofs') {
      if (a === 'rotate') s.set(coll, id, { ...v, dir: (v.dir + 1) % 4 });
      if (a === 'copy') { const n = s.newId(); s.set(coll, n, { ...v, x0: v.x0 + 2, x1: v.x1 + 2, z0: v.z0 + 2, z1: v.z1 + 2 }); this.select({ coll, id: n }); }
      if (a === 'up' || a === 'down') s.set(coll, id, { ...v, h: Math.max(0.1, Math.min(8, Math.round((v.h + (a === 'up' ? 0.2 : -0.2)) * 10) / 10)) });
      this._draw();
      this.ui.sound('tick');
      return;
    }
    if (coll === 'opens') {
      if (a === 'rotate') s.set(coll, id, { ...v, f: v.f ? 0 : 1 });
      if (a === 'up' || a === 'down') {
        const def = OPENS[v.t];
        if (def.kind === 'porta') return this.ui.toast('As portas ficam sempre ao nível do chão.');
        const y = Math.max(0.05 - def.hole[0], Math.min(LH - 0.1 - def.hole[1], (v.y || 0) + (a === 'up' ? 0.1 : -0.1)));
        s.set(coll, id, { ...v, y: Math.round(y * 100) / 100 });
      }
      if (a === 'copy') {
        const w = OPENS[v.t].w;
        for (const d of [w + 0.5, -w - 0.5, w + 1, -w - 1, w + 2, -w - 2, w + 3, -w - 3]) {
          const n = { ...v, u: Math.round((v.u + d) * 2) / 2 };
          if (ops.openValid(s, n)) { const k = s.newId(); s.set(coll, k, n); this.select({ coll, id: k }); this.ui.sound('put'); return; }
        }
        return this.ui.toast('Não há espaço livre nesta parede para outra igual.');
      }
      this._draw();
      this.ui.sound('tick');
      return;
    }
    const def = ITEMS[v.t];
    if (a === 'rotate') {
      if (def.mount === 'wall') return this.ui.toast('Arrasta para outra parede para a virar.');
      const st = this.free && !def.stairs ? 15 : 90;
      const n = ops.snapObj(s, { ...v, r: (v.r + 360 - st) % 360 }, { free: this.free || def.multi, ignore: new Set([id, ...(this.riders || [])]) }).v;
      this._commitObj(n);
    }
    if (a === 'up' || a === 'down') {
      if (def.stairs) return this.ui.toast('As escadas ligam sempre dois pisos.');
      const y = Math.max(def.mount === 'ceil' ? 1.6 : 0, Math.min(LH + 4, (v.y || 0) + (a === 'up' ? 0.1 : -0.1)));
      this._commitObj({ ...v, y: Math.round(y * 100) / 100 });
    }
    if (a === 'copy') {
      const r = (v.r * Math.PI) / 180, w = def.s[0] + (def.bw ? 0 : def.small ? 0.05 : 0.1);
      const st = this.free || def.bw || def.mount === 'wall' ? w : Math.ceil(w * 2) / 2;
      const n = { ...v, x: Math.round((v.x + Math.cos(r) * st) * 1000) / 1000, z: Math.round((v.z - Math.sin(r) * st) * 1000) / 1000 };
      if (def.mount === 'wall' && s.walls.get(ops.backWallKey(n))?.k !== 'w') return this.ui.toast('A parede acaba aqui. Arrasta primeiro para outro sítio.');
      const from = s.objs.get(id), k = s.newId();
      s.run(() => {
        s.set('objs', k, n);
        for (const q of this.riders || []) s.set('objs', s.newId(), this._riderAt(s.objs.get(q), from, n));
      });
      this.riders = null;
      this.select({ coll, id: k });
      this.ui.sound('put');
      return;
    }
    this._draw();
    this.ui.sound('tick');
  }

  // ---------------------------------------------------------------- ponteiros
  down(e) {
    const c = this.w.canvas;
    try { c.setPointerCapture(e.pointerId); } catch { /* evento sintético */ }
    this.ui.touched?.();
    const p = { id: e.pointerId, x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY, b: e.button, mouse: e.pointerType === 'mouse' };
    this.ptr.set(e.pointerId, p);
    if (this.w.walking) return;
    if (this.ptr.size === 2) { this.cancel(); this.multi = this._two(); return; }
    if (this.ptr.size > 2) return;
    this.moved = false;
    if (this.tool.n === 'terra' && !(p.mouse && p.b)) { this.camDrag = null; this.sculpt = { p, t: performance.now() }; return; }
    this.camDrag = p.mouse && (p.b === 2 ? 'orbit' : p.b === 1 || e.shiftKey ? 'pan' : null);
    if (!this.camDrag) this.start(p);
  }

  _two() {
    const [a, b] = [...this.ptr.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  move(e) {
    const p = this.ptr.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
    p.x = e.offsetX;
    p.y = e.offsetY;
    if (this.w.walking) return this.ui.look?.(p, dx, dy);
    if (this.multi) {
      if (this.ptr.size < 2) return;
      const n = this._two(), m = this.multi;
      let da = n.a - m.a;
      if (da > Math.PI) da -= 2 * Math.PI;
      if (da < -Math.PI) da += 2 * Math.PI;
      this.w.pan(n.x - m.x, n.y - m.y);
      if (n.d > 20 && m.d > 20) this.w.zoom(m.d / n.d, n.x, n.y);
      this.w.orbit(da, 0);
      this.multi = n;
      return;
    }
    if (this.camDrag === 'orbit') return this.w.orbit(-dx * 0.006, dy * 0.005);
    if (this.camDrag === 'pan') return this.w.pan(dx, dy);
    if (this.sculpt) return;
    if (!this.moved && Math.hypot(p.x - p.x0, p.y - p.y0) < TAP) return;
    if (!this.moved) { this.moved = true; this.begin(p); }
    this.dragTo(p, dx, dy);
  }

  up(e, cancelled) {
    const p = this.ptr.get(e.pointerId);
    if (!p) return;
    this.ptr.delete(e.pointerId);
    if (this.w.walking) return;
    if (this.multi) { if (!this.ptr.size) this.multi = null; return; }
    if (this.camDrag) { this.camDrag = null; return; }
    if (cancelled) return this.cancel();
    if (this.sculpt) {
      if (!this.s.tx) this._sculpt(0.22);
      this.sculpt = null;
      this._clear(this.prev);
      if (this.s.commit()) this.ui.sound('del');
      return;
    }
    if (this.moved) this.finish(p);
    else this.tap(p);
    this.drag = null;
    this.ui.label(null);
  }

  cancel() {
    this.sculpt = null;
    if (this.s.tx) this.s.rollback();
    this.drag = null;
    this.live = null;
    this.badPos = false;
    this._clear(this.prev);
    this.ui.label(null);
    this._draw();
  }

  // chamado em cada frame: empurra a câmara quando se arrasta junto à margem
  edge(dt) {
    if (this.sculpt) { if (performance.now() - this.sculpt.t > 110) this._sculpt(dt); return; }
    if (!this.drag || !this.drag.p || !this.drag.edge) return;
    const p = this.drag.p, m = 44, L = this.w.padLeft;
    if (p.x > L + 90) this.drag.clear = 1; // só depois de sair de cima do painel
    if (this.drag.k === 'new' && !this.drag.clear) return;
    const ax = p.x < L + m ? L + m - p.x : p.x > this.w.w - m ? this.w.w - m - p.x : 0;
    const ay = p.y < m ? m - p.y : p.y > this.w.h - m ? this.w.h - m - p.y : 0;
    if (!ax && !ay) return;
    const k = dt * 7;
    this.w.pan(Math.max(-60, Math.min(60, ax)) * k, Math.max(-60, Math.min(60, ay)) * k);
    this.dragTo(p, 0, 0);
  }

  // esculpe enquanto o dedo está pousado
  _sculpt(dt) {
    const c = this.sculpt, g = this._g(c.p), T0 = this.w.terrain, { r, k } = this.terra;
    if (!g) return;
    if (!this.s.tx) { this.s.begin(); c.h = T0.at(g.x, g.z); }
    const free = T0.brush(this.tool.mode, g.x, g.z, r, dt * k, c.h);
    if (!free && !c.told) { c.told = 1; this.ui.toast('Debaixo da casa o terreno fica sempre plano.'); }
    this._ring(g.x, g.z, r);
    this.w.shadows();
  }
  _ring(x, z, r) {
    this._clear(this.prev);
    const n = 56, p = [], ix = [], T0 = this.w.terrain, y = (a, b) => Math.max(T0.at(a, b), this.w.lakes ? LAKE : -99) + 0.06;
    for (let i = 0; i <= n; i++) { const a = (i / n) * 6.28319; for (const q of [r - 0.05, r + 0.05]) { const X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; p.push(X, y(X, Z), Z); } if (i < n) { const b = i * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b, b + 2, b + 1, b + 1, b + 2, b + 3); } }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    const m = new T.Mesh(g, this.mSel);
    m.renderOrder = 9;
    this.prev.add(m);
  }

  // ---------------------------------------------------------------- gestos por ferramenta
  start(p) {
    // decide já se o dedo caiu na peça selecionada
    this.grab = null;
    if (!this.sel) return;
    const v = this.selV;
    if (this.sel.coll === 'roofs') {
      const y = (v.l + 1) * LH + 0.05;
      let best = 34;
      for (const [cx, cz] of [['x0', 'z0'], ['x1', 'z0'], ['x1', 'z1'], ['x0', 'z1']]) {
        const q = this.w.project(v[cx], y, v[cz]), d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best) { best = d; this.grab = { corner: [cx, cz] }; }
      }
      if (!this.grab) { const h = this.w.pick(p.x, p.y); if (h?.kind === 'roof' && h.id === this.sel.id) this.grab = { roof: true }; }
      return;
    }
    if (this._overSel(p)) this.grab = { item: true };
  }

  _overSel(p) {
    const ray = this.w.ray;
    const test = (x, y) => {
      ray.setFromCamera(new T.Vector2((x / this.w.w) * 2 - 1, 1 - (y / this.w.h) * 2), this.w.camera);
      return ray.intersectObjects(this.selG.children, true).length > 0;
    };
    if (test(p.x, p.y)) return true;
    for (let i = 0; i < 8; i++) if (test(p.x + Math.cos(i * 0.785) * 16, p.y + Math.sin(i * 0.785) * 16)) return true;
    const c = this.w.project(...this.selG.children[0].position.toArray());
    return Math.hypot(c.x - p.x, c.y - p.y) < 26;
  }

  _g(p, y) { return this.w.groundPoint(p.x, p.y, this.w.cam, y); }

  begin(p) {
    const n = this.tool.n;
    const p0 = { x: p.x0, y: p.y0 };
    if (this.grab) return this._beginGrab(p, p0);
    const g = this._g(p0);
    if (n === 'select' || (n === 'place')) { this.drag = { k: 'pan' }; return; }
    if (!g) { this.drag = { k: 'pan' }; return; }
    if (n === 'room' || n === 'wall' || n === 'roof') { this.drag = { k: n, a: [Math.round(g.x), Math.round(g.z)], p, edge: 1 }; return; }
    if (n === 'paint' && 'fxp'.includes(this.tool.use)) { this.drag = { k: 'floor', a: [Math.floor(g.x), Math.floor(g.z)], p, edge: 1 }; return; }
    if (n === 'erase' && this.tool.what === 'floor') { this.drag = { k: 'floor', erase: 1, a: [Math.floor(g.x), Math.floor(g.z)], p, edge: 1 }; return; }
    if (n === 'paint') { this.s.begin(); this.drag = { k: 'brush', seen: new Set() }; this._brush(p0); return; }
    if (n === 'erase' && this.tool.what === 'all') { this.s.begin(); this.drag = { k: 'erase', n: 0 }; this._erase(p0); return; }
    this.drag = { k: 'pan' };
  }

  _beginGrab(p, p0) {
    const v = this.selV, G = this.grab;
    if (this.sel.coll === 'roofs') {
      this.s.begin();
      const y = (v.l + 1) * LH, g = this._g(p0, y) || { x: 0, z: 0 };
      this.drag = { k: 'roofedit', corner: G.corner, y, g, v0: v, p, edge: 1 };
      return;
    }
    if (this.sel.coll === 'opens') { this.s.begin(); this.drag = { k: 'open', p }; return; }
    const def = ITEMS[v.t];
    const y = def.mount || (!v.l && this.w.terrain.any) ? undefined : this.w.place('objs', v).y;
    const g = this._g(p0, y);
    this.drag = { k: 'obj', off: g && !def.mount ? [v.x - g.x, v.z - g.z] : [0, 0], y, p, edge: 1 };
  }

  _placeAt(v, def, p, d) {
    let hit = null, x, z;
    const ignore = new Set(this.sel ? [this.sel.id, ...(this.riders || [])] : []);
    if (def.mount === 'wall') {
      const h = this.w.pick(p.x, p.y, { level: true, skip: (q) => q.kind !== 'wall' });
      if (h?.key && this.s.walls.get(h.key)?.k === 'w' && !this.w.isCut(h.l, h.key)) { hit = { key: h.key, side: h.side }; x = h.point.x; z = h.point.z; if (this.free) v = { ...v, y: Math.max(0, Math.min(LH - 0.3, Math.round((h.point.y - h.l * LH - def.h / 2) * 20) / 20)) }; }
    }
    if (x === undefined && def.roof) {
      const h = this.w.pick(p.x, p.y, { skip: (q) => q.kind !== 'roof' });
      if (h) { x = h.point.x; z = h.point.z; }
    }
    if (x === undefined && def.small && !d?.off) {
      const h = this.w.pick(p.x, p.y, { level: true });
      if (h?.kind === 'objs') { x = h.point.x; z = h.point.z; }
    }
    if (x === undefined) {
      const g = this._g(p, def.mount === 'ceil' ? this.w.level * LH + LH - 0.4 : d?.y);
      if (!g) return null;
      x = g.x + (d?.off?.[0] || 0);
      z = g.z + (d?.off?.[1] || 0);
    }
    return ops.snapObj(this.s, { ...v, l: this.w.level, x, z }, { free: this.free, ignore, fresh: this.fresh, wallHit: hit, only: (k) => !this.w.isCut(this.w.level, k) });
  }

  _openAt(t, p, base, ignore) {
    const h = this.w.pick(p.x, p.y, { level: true, skip: (q) => !(q.kind === 'wall') });
    let key, u;
    if (h?.key && this.s.walls.get(h.key)?.k === 'w') { key = h.key; u = key.endsWith(',1') ? h.point.z : h.point.x; }
    else { const g = this._g(p), w = g && ops.nearestWall(this.s, this.w.level, g.x, g.z, 1.5); if (w) { key = w.key; u = w.u; } }
    return key ? ops.snapOpen(this.s, t, this.w.level, key, u, this.free, ignore, base) : null;
  }

  dragTo(p, dx, dy) {
    const d = this.drag;
    if (!d) return;
    if (d.k === 'pan') return this.w.pan(dx, dy);
    if (d.k === 'new') return d.upd();
    if (d.k === 'brush') return this._brush(p);
    if (d.k === 'erase') return this._erase(p);
    if (d.k === 'obj') {
      const v = this.selV;
      const r = this._placeAt(v, ITEMS[v.t], d.lift ? { x: p.x, y: p.y - d.lift } : p, d);
      if (!r) return;
      this.badPos = !r.ok;
      if (this.live && ['x', 'z', 'y', 'r'].every((k) => this.live[k] === r.v[k])) return;
      this.live = r.v;
      this._draw();
      this.w.shadows();
      return;
    }
    if (d.k === 'open') {
      const v = this.s.opens.get(this.sel.id);
      const r = this._openAt(v.t, d.lift ? { x: p.x, y: p.y - d.lift } : p, v, this.sel.id);
      if (!r?.ok) return;
      this.s.set('opens', this.sel.id, r.v);
      this._draw();
      return;
    }
    if (d.k === 'roofedit') {
      const g = this._g(p, d.y);
      if (!g) return;
      const v = { ...d.v0 };
      if (d.corner) {
        for (const [k, q] of [[d.corner[0], Math.round(g.x)], [d.corner[1], Math.round(g.z)]]) v[k] = q;
        if (v.x1 - v.x0 < 1 || v.z1 - v.z0 < 1) return;
        this.ui.label(`${v.x1 - v.x0} × ${v.z1 - v.z0} m`, p.x, p.y);
      } else {
        const mx = Math.round(g.x - d.g.x), mz = Math.round(g.z - d.g.z);
        v.x0 += mx; v.x1 += mx; v.z0 += mz; v.z1 += mz;
      }
      this.s.set('roofs', this.sel.id, v);
      this._draw();
      return;
    }
    // desenho em retângulo ou linha
    const g = this._g(p);
    if (!g) return;
    this._clear(this.prev);
    const y = this.w.level * LH;
    const bar = (cx, cz, sx, sz, h, y0 = 0, m = this.mPrev) => { const b = new T.Mesh(box, m); b.scale.set(sx, h, sz); b.position.set(cx, y + y0 + h / 2, cz); b.renderOrder = 9; this.prev.add(b); };
    if (d.k === 'floor') {
      const b = [Math.floor(g.x), Math.floor(g.z)];
      d.r = [Math.min(d.a[0], b[0]), Math.min(d.a[1], b[1]), Math.max(d.a[0], b[0]) + 1, Math.max(d.a[1], b[1]) + 1];
      const [x0, z0, x1, z1] = d.r;
      bar((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.03, FT, d.erase ? this.mBad : this.mPrev);
      this.ui.label(`${x1 - x0} × ${z1 - z0} m`, p.x, p.y);
    } else {
      let b = [Math.round(g.x), Math.round(g.z)];
      if (d.k === 'wall') {
        if (Math.abs(b[0] - d.a[0]) >= Math.abs(b[1] - d.a[1])) b[1] = d.a[1]; else b[0] = d.a[0];
        d.b = b;
        const L = Math.abs(b[0] - d.a[0]) + Math.abs(b[1] - d.a[1]);
        const h = this.tool.k === 'w' ? LH : FENCES[this.tool.k]?.h || 1;
        bar((d.a[0] + b[0]) / 2, (d.a[1] + b[1]) / 2, Math.abs(b[0] - d.a[0]) + 0.16, Math.abs(b[1] - d.a[1]) + 0.16, h);
        this.ui.label(`${L} m`, p.x, p.y);
      } else {
        d.r = [Math.min(d.a[0], b[0]), Math.min(d.a[1], b[1]), Math.max(d.a[0], b[0]), Math.max(d.a[1], b[1])];
        const [x0, z0, x1, z1] = d.r, w = x1 - x0, q = z1 - z0;
        if (d.k === 'roof') bar((x0 + x1) / 2, (z0 + z1) / 2, w + 0.8, q + 0.8, 0.25, LH);
        else {
          for (const z of [z0, z1]) bar((x0 + x1) / 2, z, w + 0.16, 0.16, 1.2);
          for (const x of [x0, x1]) bar(x, (z0 + z1) / 2, 0.16, q, 1.2);
          bar((x0 + x1) / 2, (z0 + z1) / 2, w, q, 0.03);
        }
        this.ui.label(`${w} × ${q} m`, p.x, p.y);
      }
    }
    this.w.invalidate();
  }

  finish(p) {
    const d = this.drag, s = this.s;
    this._clear(this.prev);
    this.w.invalidate();
    if (!d || d.k === 'pan') return;
    this.drag = null;
    if (d.k === 'brush' || d.k === 'erase') { if (s.commit()) this.ui.sound(d.k === 'brush' ? 'paint' : 'del'); return; }
    if (d.k === 'obj') {
      const v = this.live;
      this.live = null;
      const bad = this.badPos;
      this.badPos = false;
      if (d.isNew) return this._dropNew(v, bad);
      if (v && !bad) { this._commitObj(v); this.ui.sound('put'); if (!ITEMS[v.t].mount && !ITEMS[v.t].stairs) this.w.life.drop('objs:' + this.sel.id, 0.14); }
      this._draw();
      return;
    }
    if (d.k === 'open' || d.k === 'roofedit') { if (s.commit()) this.ui.sound('put'); this._draw(); return; }
    if (d.k === 'floor' && d.r) {
      const [x0, z0, x1, z1] = d.r;
      if (!d.erase && this.tool.use === 'p' && this.w.level) return this.ui.toast('As piscinas só podem ficar no rés do chão.');
      s.run(() => { for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) s.set('floors', fk(this.w.level, x, z), d.erase ? undefined : this.tool.mat); if (d.erase) ops.gravity(s); });
      this.ui.sound(d.erase ? 'del' : 'paint');
      return;
    }
    if (d.k === 'wall' && d.b) {
      const e = ops.lineEdges(this.w.level, ...d.a, ...d.b);
      if (s.run(() => ops.addWallLine(s, this.tool.k, e, this.mats))) this.ui.sound('build');
      return;
    }
    if (d.r) {
      const [x0, z0, x1, z1] = d.r;
      if (x1 - x0 < 1 || z1 - z0 < 1) return this.ui.toast('Ficou sem largura. Arrasta na diagonal para abrir a área.');
      if (d.k === 'room') { s.run(() => ops.addRoom(s, this.w.level, x0, z0, x1, z1, this.mats)); this.ui.sound('build'); }
      if (d.k === 'roof') {
        const id = s.newId();
        s.set('roofs', id, ops.newRoof(s, this.w.level, this.tool.t, x0, z0, x1, z1, this.mats));
        this.ui.sound('build');
        this.select({ coll: 'roofs', id });
      }
    }
  }

  tap(p) {
    const n = this.tool.n, s = this.s, w = this.w;
    if (n === 'place') {
      if (this.grab) return;
      return this.placeNew(this.tool.t, p, this.tool.c);
    }
    if (n === 'paint') {
      if ('fxp'.includes(this.tool.use)) {
        const g = this._g(p);
        if (!g) return;
        if (this.tool.use === 'p' && w.level) return this.ui.toast('As piscinas só podem ficar no rés do chão.');
        s.run(() => ops.fillFloor(s, w.level, Math.floor(g.x), Math.floor(g.z), this.tool.mat, this.whole && this.tool.use === 'f'));
        return this.ui.sound('paint');
      }
      const h = w.pick(p.x, p.y, { fat: (q) => q.kind === 'wall' || q.kind === 'roof', skip: (q) => ['objs', 'opens', 'fence'].includes(q.kind) });
      if (h?.kind === 'wall' && h.key && this.tool.use === 'w') { s.run(() => ops.paintWall(s, h.key, h.side, this.tool.mat, this.whole)); return this.ui.sound('paint'); }
      if (h?.kind === 'roof') {
        const r = s.roofs.get(h.id);
        s.set('roofs', h.id, this.tool.use === 'r' ? { ...r, m: this.tool.mat } : { ...r, g: this.tool.mat });
        return this.ui.sound('paint');
      }
      return;
    }
    if (n === 'pick') {
      const h = w.pick(p.x, p.y);
      let mat = null, use = 'w';
      if (h?.kind === 'wall' && h.key) mat = s.walls.get(h.key)[h.side];
      else if (h?.kind === 'floor') { mat = s.floors.get(fk(h.l, Math.floor(h.point.x), Math.floor(h.point.z))); use = mat && ops.isOutdoor(mat) ? 'x' : 'f'; }
      else if (h?.kind === 'roof') { mat = s.roofs.get(h.id).m; use = 'r'; }
      if (!mat) return this.ui.toast('Toca numa parede, num chão ou num telhado.');
      return this.ui.picked(mat, use);
    }
    if (n === 'erase') {
      if (this.tool.what === 'room') {
        const g = this._g(p);
        if (g && s.run(() => { ops.removeRoom(s, w.level, Math.floor(g.x), Math.floor(g.z)); ops.gravity(s); })) this.ui.sound('del');
        else this.ui.toast('Toca dentro de uma divisão fechada.');
        return;
      }
      if (this.tool.what === 'floor') { const g = this._g(p); if (g) { s.run(() => { s.set('floors', fk(w.level, Math.floor(g.x), Math.floor(g.z)), undefined); ops.gravity(s); }); this.ui.sound('del'); } return; }
      s.begin();
      this.drag = { k: 'erase' };
      this._erase(p, true);
      this.drag = null;
      if (s.commit()) this.ui.sound('del');
      return;
    }
    if (n === 'room' || n === 'wall') return this.ui.toast(n === 'room' ? 'Arrasta na diagonal para desenhar a divisão.' : 'Arrasta para desenhar.');
    // selecionar
    const soft = (q) => ['objs', 'opens', 'roof'].includes(q.kind);
    const h = w.pick(p.x, p.y, { fat: soft });
    if (this.grab && this.sel) return;
    if (h && soft(h)) return this._selectHit(h);
    if (n === 'roof') return this.sel ? this.select(null) : this.ui.toast('Arrasta por cima das paredes para criar o telhado.');
    this.select(null);
  }

  _selectHit(h) {
    const coll = h.kind === 'roof' ? 'roofs' : h.kind;
    const v = this.s[coll].get(h.id);
    if (!v) return;
    if (v.l !== this.w.level) { this.w.level = v.l; this.w.goal.y = v.l * LH; }
    this.riders = null;
    this.select({ coll, id: h.id });
    this.ui.sound('tick');
  }

  _brush(p) {
    const h = this.w.pick(p.x, p.y, { skip: (q) => ['objs', 'opens', 'fence'].includes(q.kind) });
    if (h?.kind === 'wall' && h.key && this.tool.use === 'w') ops.paintWall(this.s, h.key, h.side, this.tool.mat, false);
  }

  _erase(p) {
    const s = this.s;
    const can = (q) => ['objs', 'opens', 'roof', 'fence'].includes(q.kind) || (q.kind === 'wall' && q.key);
    const h = this.w.pick(p.x, p.y, { fat: can });
    if (!h || !can(h)) return;
    if (h.kind === 'wall') ops.removeWall(s, h.key);
    else if (h.kind === 'fence') s.set('walls', h.id, undefined);
    else if (h.kind === 'roof') s.set('roofs', h.id, undefined);
    else ops.removeObj(s, h.kind, h.id);
  }

  // ---------------------------------------------------------------- colocar peças novas
  _new(t, colors) {
    const def = ITEMS[t] || OPENS[t];
    return { def, v: { t, l: this.w.level, x: 0, z: 0, y: def.mount === 'wall' ? def.y : 0, r: def.stairs ? 0 : this._faceCam(def), c: (colors || def.c).slice() } };
  }

  _faceCam(def) {
    if (def.multi) return Math.floor(Math.random() * 8) * 45; // árvores e plantas nunca ficam todas iguais
    return ((Math.round(this.w.goal.yaw / (Math.PI / 2)) * 90) % 360 + 360) % 360;
  }

  placeNew(t, p, colors) {
    const s = this.s;
    this.select(null, true);
    this.riders = null;
    if (OPENS[t]) {
      const r = this._openAt(t, p, { y: 0, f: 0, c: (colors || OPENS[t].c).slice() });
      if (!r) return this.ui.toast('Toca numa parede para colocar.');
      if (!r.ok) return this.ui.toast('Não cabe aqui. Experimenta um troço de parede livre.');
      const id = s.newId();
      s.set('opens', id, r.v);
      this.ui.sound('put');
      this._rest();
      return this.select({ coll: 'opens', id });
    }
    const { def, v } = this._new(t, colors);
    this.fresh = true;
    const r = this._placeAt(v, def, p);
    if (!r) return;
    if (!r.ok) return this.ui.toast('Esta peça precisa de uma parede. Toca numa parede visível.');
    this._insert(r.v);
  }

  _rest() {
    this.tool = { n: 'select' };
    this.w.grid.visible = false;
    this.w.forceRoofs = false;
  }

  _insert(v) {
    const id = this.s.newId();
    this.s.set('objs', id, v);
    this.riders = null;
    this.ui.sound('put');
    const keep = ITEMS[v.t].multi;
    if (!keep) this._rest();
    this.select(keep ? null : { coll: 'objs', id });
    if (v.l !== this.w.level) this.w.level = v.l;
    this.fresh = !keep;
    const d = ITEMS[v.t];
    if (!d.mount && !d.stairs && !d.roof) this.w.life.drop('objs:' + id, d.cat === 'arvores' || d.tree ? 0.25 : 0.55);
    this.ui.changed();
  }

  // arrastar diretamente do catálogo para a casa
  dragNew(t, colors, e) {
    this.cancel();
    this.select(null, true);
    this.riders = null;
    const lift = e.pointerType === 'mouse' ? 0 : 46;
    const c = this.w.canvas.getBoundingClientRect();
    const at = (ev) => ({ x: ev.clientX - c.left, y: ev.clientY - c.top });
    const p = { ...at(e) };
    let ghost = null, cur = null;
    const open = !!OPENS[t];
    const { def, v } = this._new(t, colors);
    const upd = () => {
      this._clear(this.prev);
      const q = { x: p.x, y: p.y - lift };
      this.fresh = true;
      const r = open ? this._openAt(t, q, { y: 0, f: 0, c: v.c }) : this._placeAt(v, def, q);
      cur = r;
      if (r) {
        ghost = ghost || this.w.meshOf(def, v.c);
        this.w.matrixOf(open ? 'opens' : 'objs', r.v).decompose(ghost.position, ghost.quaternion, ghost.scale);
        this.prev.add(ghost);
        if (!r.ok) { const f = new T.Group(); f.position.copy(ghost.position); f.quaternion.copy(ghost.quaternion); this._frame(f, def.s[0], def.s[1], 0.03, this.mBad); this.prev.add(f); }
      }
      this.w.shadows();
    };
    const mv = (ev) => { Object.assign(p, at(ev)); upd(); };
    this.drag = { k: 'new', p, edge: 1, upd };
    const end = (ok) => {
      this._clear(this.prev);
      this.drag = null;
      this.w.shadows();
      if (!ok || !cur) return;
      if (!cur.ok) return this.ui.toast(open || def.mount === 'wall' ? 'Larga em cima de uma parede livre.' : 'Não cabe aqui.');
      if (open) { const id = this.s.newId(); this.s.set('opens', id, cur.v); this.ui.sound('put'); this.select({ coll: 'opens', id }); } else this._insert(cur.v);
    };
    return { move: mv, end };
  }

  // arrasto com efeito ao vivo: experimenta em cada sítio e só fica quando se larga
  _dragLive(e, at, done) {
    this.cancel();
    this.select(null, true);
    const c = this.w.canvas.getBoundingClientRect(), lift = e.pointerType === 'mouse' ? 0 : 46, p = { x: e.clientX - c.left, y: e.clientY - c.top };
    let key = null, cur = null;
    const upd = () => {
      const r = p.x < this.w.padLeft ? null : at({ x: p.x, y: p.y - lift });
      if ((r?.key ?? null) === key) return;
      key = r?.key ?? null;
      cur = r;
      if (this.s.tx) this.s.rollback();
      if (r?.run) { this.s.begin(); r.run(); }
      this.w.shadows();
    };
    this.drag = { k: 'new', p, edge: 1, upd };
    return {
      live: () => !!cur?.run,
      move: (ev) => { p.x = ev.clientX - c.left; p.y = ev.clientY - c.top; upd(); },
      end: (ok) => {
        this.drag = null;
        if (!ok || !cur?.run) { if (this.s.tx) this.s.rollback(); this.w.shadows(); if (ok && cur?.why) this.ui.toast(cur.why); return; }
        this.s.commit();
        this.w.shadows();
        done?.(cur);
      },
    };
  }

  // padrão largado numa parede, num chão, num telhado ou no terreno
  dragPaint(tool, e) {
    const { use, mat } = tool, s = this.s, w = this.w;
    return this._dragLive(e, (q) => {
      if ('fxp'.includes(use)) {
        const g = this._g(q), l = w.level;
        if (!g) return null;
        const x = Math.floor(g.x), z = Math.floor(g.z);
        if (use === 'f') return { key: x + ',' + z, run: () => ops.fillFloor(s, l, x, z, mat, this.whole) };
        if (use === 'p' && l) return { key: 'não', why: 'As piscinas só podem ficar no rés do chão.' };
        const [a, b] = use === 'p' ? [4, 3] : [2, 2], x0 = Math.round(g.x - a / 2), z0 = Math.round(g.z - b / 2);
        // não passa por cima do chão da casa
        return { key: x0 + ',' + z0, run: () => { for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { const k = fk(l, x0 + i, z0 + j), f = s.floors.get(k); if (!f || ops.isOutdoor(f)) s.set('floors', k, mat); } } };
      }
      const h = w.pick(q.x, q.y, { fat: (v) => v.kind === 'wall' || v.kind === 'roof', skip: (v) => ['objs', 'opens', 'fence'].includes(v.kind) });
      if (h?.kind === 'wall' && h.key && use === 'w') return { key: h.key + h.side, run: () => ops.paintWall(s, h.key, h.side, mat, this.whole) };
      if (h?.kind === 'roof') { const r = s.roofs.get(h.id); return r && { key: 'r' + h.id, run: () => s.set('roofs', h.id, use === 'r' ? { ...r, m: mat } : { ...r, g: mat }) }; }
      return null;
    }, () => this.ui.sound('paint'));
  }

  // divisões, paredes, muros e telhados largados já com um tamanho de partida
  dragStamp(tool, e) {
    const s = this.s, w = this.w, l = w.level;
    let id = null;
    return this._dragLive(e, (q) => {
      const g = this._g(q, tool.n === 'roof' ? (l + 1) * LH : undefined);
      if (!g) return null;
      if (tool.n === 'room') { const x = Math.round(g.x - 2), z = Math.round(g.z - 1.5); return { key: x + ',' + z, run: () => ops.addRoom(s, l, x, z, x + 4, z + 3, this.mats) }; }
      if (tool.n === 'wall') { // ao longo do que se vê como horizontal
        const alongX = Math.abs(Math.cos(w.goal.yaw)) >= 0.7071, x = Math.round(g.x - (alongX ? 1.5 : 0)), z = Math.round(g.z - (alongX ? 0 : 1.5));
        return { key: x + ',' + z + alongX, run: () => ops.addWallLine(s, tool.k, ops.lineEdges(l, x, z, x + (alongX ? 3 : 0), z + (alongX ? 0 : 3)), this.mats) };
      }
      // telhado: ajusta-se à divisão que estiver por baixo
      const R = w.rooms.get(l), c = R?.cells.get(Math.floor(g.x) + ',' + Math.floor(g.z));
      let b;
      if (c !== undefined) { const xs = R.rooms[c].map((v) => v[0]), zs = R.rooms[c].map((v) => v[1]); b = [Math.min(...xs), Math.min(...zs), Math.max(...xs) + 1, Math.max(...zs) + 1]; } else { const x = Math.round(g.x - 2.5), z = Math.round(g.z - 2); b = [x, z, x + 5, z + 4]; }
      return { key: b.join(), run: () => { id = s.newId(); s.set('roofs', id, ops.newRoof(s, l, tool.t, ...b, this.mats)); } };
    }, () => { this.ui.sound('build'); if (tool.n === 'roof' && s.roofs.has(id)) this.select({ coll: 'roofs', id }); });
  }

  autoRoof() {
    this.select(null, true);
    let made = [];
    this.s.run(() => { made = ops.autoRoof(this.s, this.w.level, this.tool.t || 'gable', this.mats); });
    if (!made.length) return this.ui.toast('Não encontrei divisões por cobrir neste piso.');
    this.ui.sound('build');
    this.w.frameHouse();
    if (made.length === 1) this.select({ coll: 'roofs', id: made[0] });
  }
}
Tools.ball = new T.SphereGeometry(1, 14, 10);
Tools.tri = (() => {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([-0.13, 0, 0, 0.13, 0, 0, 0, 0, 0.17], 3));
  g.setIndex([0, 2, 1]);
  return g;
})();

export { ROOFS, openEdges, parseMat };
