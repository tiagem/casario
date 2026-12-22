// Relevo do terreno: alturas nos nós da grelha. Debaixo das casas fica sempre plano.
import { parseMat } from './materials.js';
import { parseKey } from './store.js';
import { rng } from './geometry.js';

export const LAKE = -0.4; // cota da água nas covas
const outdoor = (m) => { const u = parseMat(m).p.use; return u.includes('x') && !u.includes('f'); };

export class Terrain {
  constructor(store) {
    this.s = store;
    this.locks = null;
  }
  get any() { return this.s.terra.size > 0; }
  relock() { this.locks = null; }

  // nós presos à cota zero por paredes, chãos e piscinas
  lockSet() {
    if (this.locks) return this.locks;
    const L = (this.locks = new Set());
    for (const [k, w] of this.s.walls) {
      if (!k.startsWith('0,') || (w.k !== 'w' && w.k !== 'h')) continue;
      const [, x, z, d] = parseKey(k);
      L.add(x + ',' + z); L.add(d ? x + ',' + (z + 1) : x + 1 + ',' + z);
    }
    for (const [k, m] of this.s.floors) {
      if (!k.startsWith('0,') || outdoor(m)) continue;
      const [, x, z] = parseKey(k);
      for (const a of [0, 1]) for (const b of [0, 1]) L.add(x + a + ',' + (z + b));
    }
    return L;
  }
  node(x, z) {
    const k = x + ',' + z, h = this.s.terra.get(k);
    return h === undefined || this.lockSet().has(k) ? 0 : h;
  }
  at(x, z) {
    if (!this.any) return 0;
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
    const A = this.node(i, j), C = this.node(i + 1, j + 1);
    if (u >= v) { const B = this.node(i + 1, j); return A + u * (B - A) + v * (C - B); }
    const D = this.node(i, j + 1);
    return A + v * (D - A) + u * (C - D);
  }

  brush(mode, x, z, r, dt, h0) {
    const s = this.s, L = this.lockSet(), todo = [];
    let free = 0;
    for (let i = Math.ceil(x - r); i <= x + r; i++) for (let j = Math.ceil(z - r); j <= z + r; j++) {
      const d = Math.hypot(i - x, j - z) / r;
      if (d >= 1) continue;
      const k = i + ',' + j;
      if (L.has(k)) continue;
      free++;
      const w = (1 - d * d) ** 2, h = s.terra.get(k) || 0, q = Math.min(1, dt * 7) * Math.min(1, w * 1.6);
      let n = h;
      if (mode === 'up') n += 2.6 * dt * w;
      else if (mode === 'down') n -= 2.6 * dt * w;
      else if (mode === 'smooth') n += ((this.node(i + 1, j) + this.node(i - 1, j) + this.node(i, j + 1) + this.node(i, j - 1)) / 4 - h) * q;
      else if (mode === 'flat') n += (h0 - h) * q;
      else n += (0 - h) * q;
      todo.push([k, n]);
    }
    for (const [k, n] of todo) this.put(k, n);
    return free;
  }
  put(k, n) {
    n = Math.round(Math.max(-6, Math.min(16, n)) * 1000) / 1000;
    this.s.set('terra', k, Math.abs(n) < 0.006 ? undefined : n);
  }

  // terrenos prontos, sempre com espaço plano à volta do que já existe
  preset(id, cx, cz, seed = Math.floor(Math.random() * 1e6)) {
    const s = this.s, L = [...this.lockSet()].map((k) => k.split(',').map(Number)), R = 44;
    for (const k of [...s.terra.keys()]) s.set('terra', k, undefined);
    if (id === 'plano') return;
    const G = rng(seed), g = Float32Array.from({ length: 4096 }, G);
    const n1 = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p, r) => g[((p & 63) + (r & 63) * 64)]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
    const near = L.length > 400 ? L.filter((_, i) => i % 3 === 0) : L;
    const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const x = Math.round(cx) + i, z = Math.round(cz) + j, d = Math.hypot(i, j);
      if (d > R) continue;
      let m = 99;
      for (const [a, b] of near) { const q = Math.abs(a - x) + Math.abs(b - z) < m * 1.5 ? Math.hypot(a - x, b - z) : 99; if (q < m) m = q; }
      const keep = sm(2.5, 9, Math.min(m, near.length ? m : Math.max(0, d - 5))), edge = 1 - sm(R - 12, R, d);
      const f = n1(x * 0.09 + 9, z * 0.09 + 5) * 0.65 + n1(x * 0.21, z * 0.21) * 0.35;
      let h = 0;
      if (id === 'colinas') h = Math.max(0, f - 0.3) * 7.5;
      if (id === 'serra') h = sm(12, 32, d) * (2 + f * 11);
      if (id === 'ilha') h = -2.4 * sm(15, 22, d + (f - 0.5) * 9) ;
      if (id === 'lago') h = -2 * (1 - sm(5, 10, Math.hypot(i - 17, j + 4) + (f - 0.5) * 7)) + Math.max(0, f - 0.5) * 2.5;
      if (id === 'rio') h = -1.7 * (1 - sm(1.6, 4.2, Math.abs(j - 15 + Math.sin(i * 0.13) * 5))) + Math.max(0, f - 0.42) * 3;
      h *= keep * edge;
      if (Math.abs(h) > 0.02) this.put(x + ',' + z, h);
    }
  }
}
