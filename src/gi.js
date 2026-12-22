// Prepara a casa para o traçador de raios e entrega o resultado à placa gráfica (texturas 3D).
import * as T from '../vendor/three.min.js';
import { LH, HALF_H, openIndex, isSolid, isPool } from './house.js';
import { fk, parseKey } from './store.js';
import { parseMat } from './materials.js';
import { rgb } from './geometry.js';
import { ITEMS } from './catalog.js';
import { ENV, GI } from './shading.js';

// cor média de um acabamento
const albedo = (m) => { const { p, c } = parseMat(m), a = rgb(c[0]), b = c[1] ? rgb(c[1]) : a, k = { barra: 0.2, silhar: 0.25, lambrim: 0.3, azulejo: 0.35, xadrez: 0.5, hidraulico: 0.4, calcada: 0.4 }[p.id] ?? 0.12; return a.map((v, i) => v * (1 - k) + b[i] * k); };

export class Tracer {
  constructor(world) {
    this.w = world;
    this.gen = 0;
    this.enabled = true;
    try {
      this.worker = new Worker(new URL('./gi-worker.js', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e) => this.receive(e.data);
      this.worker.onerror = () => { this.worker = null; GI.on.value = 0; };
    } catch { this.worker = null; }
  }

  later(ms = 260) { clearTimeout(this.t); this.t = setTimeout(() => this.bake(), ms); }

  bake() {
    const w = this.w, s = w.store;
    if (!this.worker || !this.enabled) { GI.on.value = 0; return; }
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const add = (x, z) => { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x + 1); z1 = Math.max(z1, z + 1); };
    for (const [k, v] of s.walls) if (isSolid(v)) { const [, x, z] = parseKey(k); add(x, z); }
    if (x0 === Infinity) { GI.on.value = 0; w.invalidate(); return; }
    x0 -= 3; z0 -= 3; x1 += 3; z1 += 3;
    // casas enormes: só a zona à volta da câmara
    const cap = 56, cx = Math.round(w.goal.x), cz = Math.round(w.goal.z);
    if (x1 - x0 > cap) { const m = Math.max(x0 + cap / 2, Math.min(x1 - cap / 2, cx)); x0 = Math.round(m - cap / 2); x1 = x0 + cap; }
    if (z1 - z0 > cap) { const m = Math.max(z0 + cap / 2, Math.min(z1 - cap / 2, cz)); z0 = Math.round(m - cap / 2); z1 = z0 + cap; }
    const W = x1 - x0, D = z1 - z0, top = Math.min(s.maxLevel(), w.maxShown), L = Math.min(5, top + 1);
    const wx = new Uint16Array(L * W * (D + 1)), wz = new Uint16Array(L * (W + 1) * D), floor = new Float32Array((L + 1) * W * D * 4), rec = [];
    const idx = Array.from({ length: L }, (_, l) => openIndex(s.opens, l)), cache = new Map(), alb = (m) => { let a = cache.get(m); if (!a) cache.set(m, (a = albedo(m))); return a; };
    for (const [k, v] of s.walls) {
      if (!isSolid(v)) continue;
      const [l, x, z, d] = parseKey(k), X = x - x0, Z = z - z0;
      if (l >= L || X < 0 || Z < 0 || X >= W || Z >= D || rec.length > 65000 * 16) continue;
      const h = v.k === 'w' ? LH : HALF_H, al = d ? z : x, sh = d ? z0 : x0, holes = (idx[l].get(d + ',' + (d ? x : z)) || []).filter((o) => o.u1 > al && o.u0 < al + 1).slice(0, 2);
      const q = [0, 0, 0, 0].flatMap((_, i) => { const o = holes[i >> 1]; return i % 2 ? [] : o ? [o.u0 - sh, o.u1 - sh, o.y0, o.y1] : [0, 0, 0, 0]; });
      rec.push(...alb(v.a), ...alb(v.b), h, ...q, 0);
      const r = rec.length / 16;
      if (d) wz[l * (W + 1) * D + Z * (W + 1) + X] = r; else wx[l * W * (D + 1) + Z * W + X] = r;
    }
    const put = (l, X, Z, c) => { const o = (l * W * D + Z * W + X) * 4; floor[o] = c[0]; floor[o + 1] = c[1]; floor[o + 2] = c[2]; floor[o + 3] = 1; };
    const snow = ENV.snow.value > 0.5 || w.snowT > 0.5 ? [0.8, 0.84, 0.9] : null;
    for (const [k, m] of s.floors) {
      const [l, x, z] = parseKey(k), X = x - x0, Z = z - z0;
      if (l > L || (l === L && l > w.maxShown) || X < 0 || Z < 0 || X >= W || Z >= D) continue;
      if (l && w.levels.get(l)?.holes?.has(x + ',' + z)) continue;
      put(l, X, Z, snow && !w.dry(l, x, z) ? snow : isPool(m) ? [0.2, 0.5, 0.6] : alb(m));
    }
    const roofs = w.roofsShown && !w.forceRoofs;
    if (roofs) for (const r of s.roofs.values()) if (r.l < L) { const c = snow || alb(r.m); for (let x = Math.max(r.x0, x0); x < Math.min(r.x1, x1); x++) for (let z = Math.max(r.z0, z0); z < Math.min(r.z1, z1); z++) put(r.l + 1, x - x0, z - z0, c); }
    // na visita, divisões sem nada por cima têm o teto branco do jogo
    if (w.walking) for (const [l, R] of w.rooms) if (l < L) for (const c of R.cells.keys()) { const [x, z] = c.split(',').map(Number), X = x - x0, Z = z - z0; if (X >= 0 && Z >= 0 && X < W && Z < D && !s.floors.has(fk(l + 1, x, z)) && !w.levels.get(l + 1)?.holes?.has(c)) put(l + 1, X, Z, [0.8, 0.8, 0.8]); }
    const E = w.lightState(), lamps = [];
    if (E.lamp) for (const v of s.objs.values()) {
      const li = ITEMS[v.t]?.light;
      if (!li || v.l >= L || lamps.length > 6 * 40) continue;
      const p = w.place('objs', v), a = (p.r * Math.PI) / 180, X = p.x + li[0] * Math.cos(a) + li[2] * Math.sin(a) - x0, Z = p.z - li[0] * Math.sin(a) + li[2] * Math.cos(a) - z0;
      if (X < 0 || Z < 0 || X >= W || Z >= D) continue;
      const c = rgb(li[4]), k = li[3] * 3.6 * E.lamp;
      lamps.push(X, Math.max(0.1, p.y + li[1]), Z, c[0] * k, c[1] * k, c[2] * k);
    }
    const per = W * D > 1500 ? 1 : 2;
    this.gen++;
    this.worker.postMessage({ gen: this.gen, W, D, L, per, x0, z0, wx, wz, rec: new Float32Array(rec), floor, ground: snow || [0.16, 0.27, 0.09], sun: E.sun, sunCol: E.sunCol, sunOn: E.sunOn, skyTop: E.skyTop, skyHor: E.skyHor, outdoor: E.outdoor, lamps: new Float32Array(lamps), rays: 40, passes: 17 });
  }

  // iluminância à volta de um ponto, para adaptar a exposição
  sample(p) {
    const m = this.last;
    if (!m) return 0;
    const i = Math.floor(((p.x - m.x0) / m.W) * m.NX), k = Math.floor(((p.z - m.z0) / m.D) * m.NZ), j = Math.floor((p.y / (m.L * LH)) * m.NY);
    if (i < 0 || k < 0 || j < 0 || i >= m.NX || k >= m.NZ || j >= m.NY) return 1.2;
    const q = (j * m.NZ * m.NX + k * m.NX + i) * 4;
    return (m.up[q + 1] + m.dn[q + 1]) * 0.6;
  }

  receive(m) {
    if (m.gen !== this.gen) return;
    const mk = (a) => { const h = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) h[i] = T.DataUtils.toHalfFloat(Math.min(60000, a[i])); const t = new T.Data3DTexture(h, m.NX, m.NZ, m.NY); t.format = T.RGBAFormat; t.type = T.HalfFloatType; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = t.wrapT = t.wrapR = T.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
    GI.up.value.dispose(); GI.dn.value.dispose();
    GI.up.value = mk(m.up); GI.dn.value = mk(m.dn);
    GI.lo.value.set(m.x0, 0, m.z0);
    GI.size.value.set(m.W, m.L * LH, m.D);
    GI.on.value = 1;
    this.last = m;
    this.pass = m.pass;
    this.w.need = true;
  }
}

