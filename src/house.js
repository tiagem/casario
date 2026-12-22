// Geometria de paredes, chãos e telhados, agrupada por material.
import { BufferAttribute } from '../vendor/three.min.js';
import { rgb, toGeometry } from './geometry.js';
import { wk, fk, parseKey } from './store.js';
import { parseMat } from './materials.js';
import { ITEMS, OPENS } from './catalog.js';

export const LH = 3;      // altura de um piso
export const TH = 0.08;   // meia espessura da parede
export const FT = 0.06;   // chão acabado acima da cota do piso
export const CUT_H = 0.22;
export const HALF_H = 1;
export const POOL_D = 1.3;

const TRIM = 'liso:#f4f2ec';
const CUT_TOP = 'liso:#3d4c66';
const TOP = 'liso:#eceae4';
export const CEIL = 'liso:#fbfaf7';
const BASE = 'liso:#c9c5bb';

export class Buckets {
  constructor() { this.m = new Map(); this.sn = 0; }
  get(mat) {
    let b = this.m.get(mat);
    if (!b) this.m.set(mat, (b = { p: [], n: [], c: [], i: [], uv: [], sn: [], s: parseMat(mat).p.s }));
    return b;
  }
  // quad com 4 cantos, normal, uv em metros e brilho por canto
  quad(mat, P, n, uv, ao) {
    const b = this.get(mat);
    const k = b.p.length / 3;
    for (let q = 0; q < 4; q++) {
      b.p.push(...P[q]);
      b.n.push(...n);
      const f = ao ? ao[q] : 1;
      b.c.push(f, f, f);
      b.sn.push(this.sn);
      b.uv.push(uv[q][0] / b.s[0], uv[q][1] / b.s[1]);
    }
    const [A, B, C] = P;
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    if (d >= 0) b.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    else b.i.push(k, k + 2, k + 1, k, k + 3, k + 2);
  }
  build() {
    const out = new Map();
    for (const [m, b] of this.m) if (b.i.length) {
      const g = toGeometry(b.p, b.n, b.c, b.i, b.uv);
      g.setAttribute('sn', new BufferAttribute(new Float32Array(b.sn), 1));
      out.set(m, g);
    }
    return out;
  }
}

export const isSolid = (w) => !!w && (w.k === 'w' || w.k === 'h');

// vãos indexados por linha de parede: "l,d,p" -> [{u0,u1,y0,y1}]
export function openIndex(opens, l) {
  const m = new Map();
  for (const [id, o] of opens) {
    if (o.l !== l) continue;
    const def = OPENS[o.t];
    if (!def) continue;
    const k = o.d + ',' + o.p;
    const w = def.w;
    const e = { id, o, def, u0: o.u - w / 2, u1: o.u + w / 2, y0: Math.max(0, def.hole[0] + (o.y || 0)), y1: Math.min(LH - 0.05, def.hole[1] + (o.y || 0)) };
    if (def.hole[0] === 0) e.y0 = 0;
    m.has(k) ? m.get(k).push(e) : m.set(k, [e]);
  }
  return m;
}

// arestas ocupadas por um vão
export function openEdges(o) {
  const w = OPENS[o.t].w;
  const out = [];
  for (let u = Math.floor(o.u - w / 2 + 1e-4); u < o.u + w / 2 - 1e-4; u++) out.push(o.d ? wk(o.l, o.p, u, 1) : wk(o.l, u, o.p, 0));
  return out;
}

const aoV = (v) => 0.88 + 0.04 * v; // linear, para os troços com vãos coincidirem

const SKIRT = 'liso:#fbfaf6';
const NO_SKIRT = /^(barra|lambrim|silhar|azulejo|metro|quadrados|pedra|tijolo|hexagonal)/;

// height(key, wall) -> altura visível da parede; ao: sombras suaves junto às paredes
export function buildWalls(store, l, height, rooms, ao) {
  const B = new Buckets();
  const { walls } = store;
  const idx = openIndex(store.opens, l);
  const pre = l + ',';
  const y0 = l * LH;
  const H = new Map();
  for (const [k, w] of walls) if (k.startsWith(pre) && isSolid(w)) H.set(k, height(k, w));
  const h = (x, z, d) => H.get(wk(l, x, z, d)) || 0;

  for (const [key, top] of H) {
    const w = walls.get(key);
    const [, x, z, d] = parseKey(key);
    const full = w.k === 'w' ? LH : HALF_H;
    const cut = top < full - 1e-3;
    // P(u,v,s): ao longo, altura, através
    const P = d ? (u, v, s) => [x + s, y0 + v, z + u] : (u, v, s) => [x + u, y0 + v, z + s];
    const along = d ? z : x;
    const nS = d ? [1, 0, 0] : [0, 0, 1];
    const nU = d ? [0, 0, 1] : [1, 0, 0];
    const neg = (n) => n.map((v) => -v);

    // extremidades: quem "ganha" o canto
    const end = (e) => {
      const nx = d ? x : x + e, nz = d ? z + e : z;
      const col = d ? h(nx, e ? nz : nz - 1, 1) : h(e ? nx : nx - 1, nz, 0);
      const perp = d ? [h(nx - 1, nz, 0), h(nx, nz, 0)] : [h(nx, nz - 1, 1), h(nx, nz, 1)];
      const pm = Math.max(...perp);
      const owns = d ? pm < top - 1e-3 : pm <= top + 1e-3;
      if (pm && !owns) return { u: -TH, cap: false };            // recua até à parede perpendicular
      if (col) return { u: 0, cap: col < top - 1e-3, from: col }; // continua em frente
      let mat = w.a;
      if (pm) {
        const pk = perp[1] ? (d ? wk(l, nx, nz, 0) : wk(l, nx, nz, 1)) : d ? wk(l, nx - 1, nz, 0) : wk(l, nx, nz - 1, 1);
        const pw = walls.get(pk);
        mat = e ? pw.b : pw.a;
      }
      return { u: TH, cap: true, from: 0, mat };
    };
    const E0 = end(0), E1 = end(1);
    const u0 = -E0.u, u1 = 1 + E1.u;

    const face = (mat, s, ua, ub, va, vb) => {
      if (ub - ua < 1e-5 || vb - va < 1e-5) return;
      B.quad(mat, [P(ua, va, s * TH), P(ub, va, s * TH), P(ub, vb, s * TH), P(ua, vb, s * TH)], s > 0 ? nS : neg(nS),
        [[along + ua, va], [along + ub, va], [along + ub, vb], [along + ua, vb]], [aoV(va), aoV(va), aoV(vb), aoV(vb)]);
    };

    const holes = (w.k === 'w' ? idx.get(d + ',' + (d ? x : z)) || [] : [])
      .map((o) => ({ a: o.u0 - along, b: o.u1 - along, y0: o.y0, y1: Math.min(o.y1, top) }))
      .filter((o) => o.b > 1e-4 && o.a < 1 - 1e-4 && o.y1 > o.y0 + 1e-4)
      .map((o) => ({ ...o, ca: Math.max(o.a, 0), cb: Math.min(o.b, 1) }));
    const cuts = [...new Set([u0, u1, ...holes.flatMap((o) => [o.ca, o.cb])])].sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2;
      const hs = holes.filter((o) => o.ca <= m && o.cb >= m).sort((p, q) => p.y0 - q.y0);
      let v = 0;
      for (const o of hs) {
        if (o.y0 > v) { face(w.a, -1, a, b, v, o.y0); face(w.b, 1, a, b, v, o.y0); }
        v = Math.max(v, o.y1);
      }
      face(w.a, -1, a, b, v, top);
      face(w.b, 1, a, b, v, top);
      if (v < top - 1e-4) {
        B.quad(cut ? CUT_TOP : TOP, [P(a, top, -TH), P(b, top, -TH), P(b, top, TH), P(a, top, TH)], [0, 1, 0], [[a, 0], [b, 0], [b, 1], [a, 1]]);
      }
    }
    // rodapé por dentro e sombra de contacto no chão, exceto à frente das portas
    const door = (m) => holes.some((o) => o.y0 === 0 && o.ca <= m && o.cb >= m);
    for (const s of [-1, 1]) {
      const cx = d ? (s > 0 ? x : x - 1) : x, cz = d ? z : s > 0 ? z : z - 1;
      const inn = rooms && rooms.cells.has(cx + ',' + cz);
      const fy = store.floors.has(fk(l, cx, cz)) ? FT : l ? 0 : 0.004;
      const skirt = inn && w.k === 'w' && !NO_SKIRT.test(s > 0 ? w.b : w.a);
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i], b = cuts[i + 1];
        if (door((a + b) / 2) || b - a < 1e-4) continue;
        const N = s > 0 ? nS : neg(nS);
        if (skirt) {
          const o = s * (TH + 0.016), t = FT + 0.1;
          B.quad(SKIRT, [P(a, 0, o), P(b, 0, o), P(b, t, o), P(a, t, o)], N, [[a, 0], [b, 0], [b, 0.1], [a, 0.1]], [0.86, 0.86, 1, 1]);
          B.quad(SKIRT, [P(a, t, s * TH), P(b, t, s * TH), P(b, t, o), P(a, t, o)], [0, 1, 0], [[a, 0], [b, 0], [b, 0.1], [a, 0.1]]);
        }
        if (ao && (fy || !l)) {
          const r = inn ? 0.5 : 0.62, y = fy + 0.006;
          ao.quad('liso', [P(a, y, s * TH), P(b, y, s * TH), P(b, y, s * (TH + r)), P(a, y, s * (TH + r))], [0, 1, 0], [[0, 0], [0, 0], [1, 0], [1, 0]]);
        }
      }
      // cantos interiores verticais
      if (ao && inn) for (const [E, u, dir] of [[E0, u0, 1], [E1, u1, -1]]) {
        const nx = d ? x : dir > 0 ? x : x + 1, nz = d ? (dir > 0 ? z : z + 1) : z;
        const ph = d ? h(s > 0 ? nx : nx - 1, nz, 0) : h(nx, s > 0 ? nz : nz - 1, 1);
        if (!ph) continue;
        const v = Math.min(ph, top), st = dir > 0 ? TH : 1 - TH, e = st + dir * 0.42, o = s * (TH + 0.003);
        if (holes.some((q) => (dir > 0 ? q.ca < e : q.cb > e))) continue;
        ao.quad('liso', [P(st, 0, o), P(e, 0, o), P(e, v, o), P(st, v, o)], s > 0 ? nS : neg(nS), [[0, 0], [1, 0], [1, 0], [0, 0]]);
      }
    }
    // aros dos vãos
    for (const o of holes) {
      if (o.y0 > 0) B.quad(TRIM, [P(o.ca, o.y0, -TH), P(o.cb, o.y0, -TH), P(o.cb, o.y0, TH), P(o.ca, o.y0, TH)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      if (o.y1 < top - 1e-3) B.quad(TRIM, [P(o.ca, o.y1, -TH), P(o.cb, o.y1, -TH), P(o.cb, o.y1, TH), P(o.ca, o.y1, TH)], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [0.85, 0.85, 0.85, 0.85]);
      for (const [u, n] of [[o.a, nU], [o.b, neg(nU)]]) {
        if (u < -1e-4 || u > 1 + 1e-4) continue;
        B.quad(TRIM, [P(u, o.y0, -TH), P(u, o.y1, -TH), P(u, o.y1, TH), P(u, o.y0, TH)], n, [[0, 0], [0, 1], [1, 1], [1, 0]], [0.93, 0.93, 0.93, 0.93]);
      }
    }
    for (const [E, u, n] of [[E0, u0, neg(nU)], [E1, u1, nU]]) {
      if (!E.cap) continue;
      const m = E.mat || w.a, f = E.from || 0, c = d ? x : z;
      B.quad(m, [P(u, f, -TH), P(u, top, -TH), P(u, top, TH), P(u, f, TH)], n, [[c - TH, f], [c - TH, top], [c + TH, top], [c + TH, f]], [aoV(f), aoV(top), aoV(top), aoV(f)]);
    }
  }
  return B.build();
}

// quadrados ocupados por escadas no piso l (abrem o chão do piso l+1)
export function stairCells(objs, l) {
  const out = new Set();
  for (const o of objs.values()) {
    if (o.l !== l) continue;
    const def = ITEMS[o.t];
    if (!def?.stairs) continue;
    const odd = Math.round(o.r / 90) % 2;
    const w = odd ? def.s[1] : def.s[0], d = odd ? def.s[0] : def.s[1];
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) out.add(Math.floor(o.x - w / 2 + i + 0.5) + ',' + Math.floor(o.z - d / 2 + j + 0.5));
  }
  return out;
}

export const isPool = (m) => typeof m === 'string' && m.startsWith('agua');

// dry(x,z): quadrado abrigado; ter: relevo (só no rés do chão)
export function buildFloors(store, l, rooms, dry = () => true, ter = null) {
  const B = new Buckets();
  const water = new Buckets();
  const mask = new Buckets();
  const ceil = new Buckets();
  const { floors, walls } = store;
  const pre = l + ',';
  const hole = l > 0 ? stairCells(store.objs, l - 1) : new Set();
  const y0 = l * LH, yt = y0 + FT, yb = l ? y0 - 0.2 : 0;
  const at = (x, z) => (hole.has(x + ',' + z) ? undefined : floors.get(fk(l, x, z)));
  const solid = (x, z, d) => isSolid(walls.get(wk(l, x, z, d)));
  const corner = (x, z) => (solid(x, z, 0) || solid(x - 1, z, 0) || solid(x, z, 1) || solid(x, z - 1, 1) ? 0.84 : 1);
  const uvs = (x, z) => [[x, -z], [x + 1, -z], [x + 1, -z - 1], [x, -z - 1]];
  const sides = [[0, -1, [0, 0, -1]], [0, 1, [0, 0, 1]], [-1, 0, [-1, 0, 0]], [1, 0, [1, 0, 0]]];
  const sideQuad = (b, mat, x, z, s, ya, yb2, flip, ao) => {
    const [dx, dz, n] = sides[s];
    const N = flip ? n.map((v) => -v) : n;
    const X = dx > 0 ? x + 1 : x, Z = dz > 0 ? z + 1 : z;
    const p = dz ? [[x, ya, Z], [x + 1, ya, Z], [x + 1, yb2, Z], [x, yb2, Z]] : [[X, ya, z], [X, ya, z + 1], [X, yb2, z + 1], [X, yb2, z]];
    const a = dz ? x : z;
    b.quad(mat, p, N, [[a, ya], [a + 1, ya], [a + 1, yb2], [a, yb2]], ao);
  };
  for (const [k, mat] of floors) {
    if (!k.startsWith(pre)) continue;
    const [, x, z] = parseKey(k);
    if (hole.has(x + ',' + z)) continue;
    B.sn = dry(x, z) ? 0 : 1;
    const sq = (y) => [[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]];
    if (isPool(mat)) {
      if (l) continue;
      B.quad(mat, sq(-POOL_D), [0, 1, 0], uvs(x, z), [0.8, 0.8, 0.8, 0.8]);
      for (let s = 0; s < 4; s++) {
        const nb = at(x + sides[s][0], z + sides[s][1]);
        if (isPool(nb)) continue;
        sideQuad(B, mat, x, z, s, -POOL_D, nb ? FT : 0, true, [0.75, 0.75, 1, 1]);
        if (!nb) { // rebordo de pedra
          const [dx, dz] = sides[s], w = 0.18;
          const X0 = dx > 0 ? x + 1 : dx < 0 ? x - w : x - w, X1 = dx > 0 ? x + 1 + w : dx < 0 ? x : x + 1 + w;
          const Z0 = dz > 0 ? z + 1 : dz < 0 ? z - w : z, Z1 = dz > 0 ? z + 1 + w : dz < 0 ? z : z + 1;
          B.quad(TOP, [[X0, 0.035, Z0], [X1, 0.035, Z0], [X1, 0.035, Z1], [X0, 0.035, Z1]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
      }
      water.quad(mat, sq(-0.12), [0, 1, 0], uvs(x, z));
      mask.quad(BASE, sq(0.001), [0, 1, 0], uvs(x, z));
      continue;
    }
    if (ter?.any && !l) { // caminhos e relvados acompanham o relevo
      const H = [ter.node(x, z), ter.node(x + 1, z), ter.node(x + 1, z + 1), ter.node(x, z + 1)];
      if (H.some((v) => v)) {
        const P = sq(yt).map((p, i) => [p[0], p[1] + H[i], p[2]]);
        let n = [(H[0] + H[3] - H[1] - H[2]) / 2, 1, (H[0] + H[1] - H[2] - H[3]) / 2];
        const m = Math.hypot(...n);
        n = n.map((v) => v / m);
        B.quad(mat, P, n, uvs(x, z));
        const E = [[0, 1], [2, 3], [3, 0], [1, 2]];
        for (let s = 0; s < 4; s++) if (!at(x + sides[s][0], z + sides[s][1])) {
          const [a, b] = E[s], dn = (p) => [p[0], p[1] - FT - 0.02, p[2]];
          B.quad(BASE, [P[a], P[b], dn(P[b]), dn(P[a])], sides[s][2], [[0, 1], [1, 1], [1, 0], [0, 0]]);
        }
        continue;
      }
    }
    B.quad(mat, sq(yt), [0, 1, 0], uvs(x, z), [corner(x, z), corner(x + 1, z), corner(x + 1, z + 1), corner(x, z + 1)]);
    if (l) B.quad(CEIL, sq(yb), [0, -1, 0], uvs(x, z));
    for (let s = 0; s < 4; s++) if (!at(x + sides[s][0], z + sides[s][1])) sideQuad(B, l ? CEIL : BASE, x, z, s, yb, yt, false);
  }
  // tetos das divisões sem piso por cima (só visíveis de baixo)
  const st = stairCells(store.objs, l);
  for (const c of rooms.cells.keys()) {
    const [x, z] = c.split(',').map(Number);
    if (floors.has(fk(l + 1, x, z)) || st.has(c)) continue;
    const y = y0 + LH - 0.03;
    ceil.quad(CEIL, [[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]], [0, -1, 0], uvs(x, z));
  }
  return { floor: B.build(), water: water.build(), mask: mask.build(), ceil: ceil.build() };
}

// ---------------------------------------------------------------- telhados
const arc = (n) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * (1 - i / n); return [(1 + Math.cos(a)) / 2, Math.sin(a)]; });
export const ROOFS = {
  gable: { n: 'Duas águas', h: 1.8, prof: [[0, 0], [0.5, 1], [1, 0]] },
  hip: { n: 'Quatro águas', h: 1.7 },
  shed: { n: 'Uma água', h: 1.2, prof: [[0, 0], [1, 1]] },
  gambrel: { n: 'Mansarda', h: 2.6, prof: [[0, 0], [0.18, 0.62], [0.5, 1], [0.82, 0.62], [1, 0]] },
  barrel: { n: 'Abóbada', h: 1.8, prof: arc(12) },
  butterfly: { n: 'Borboleta', h: 0.9, prof: [[0, 1], [0.5, 0], [1, 1]] },
  pagoda: { n: 'Pagode', h: 2.2, ring: [[1.12, 0.1], [0.78, 0.16], [0.5, 0.4], [0.24, 0.72], [0, 1]] },
  dome: { n: 'Cúpula', h: 2.4, ring: Array.from({ length: 10 }, (_, i) => [Math.cos((i / 9) * Math.PI / 2), Math.sin((i / 9) * Math.PI / 2)]) },
  onion: { n: 'Cúpula bolbosa', h: 3.4, ring: [[0.92, 0], [1.02, 0.1], [1.04, 0.22], [0.94, 0.36], [0.7, 0.5], [0.42, 0.62], [0.2, 0.74], [0.08, 0.88], [0, 1]] },
  spire: { n: 'Torre pontiaguda', h: 4.5, ring: [[1.1, -0.03], [0.86, 0.12], [0, 1]] },
  mansard: { n: 'Mansarda francesa', h: 2.4, ring: [[1.02, 0], [0.82, 0.72], [0.86, 0.75], [0, 1]] },
  saw: { n: 'Dente de serra', h: 1.4, prof: [[0, 0], [0.86, 1], [1, 0]] },
  flat: { n: 'Terraço', h: 0.5 },
};
const RT = 0.13;

export function buildRoof(r) {
  const B = new Buckets();
  B.sn = 1;
  const W = r.x1 - r.x0, D = r.z1 - r.z0;
  const y0 = (r.l + 1) * LH;
  const dir = ((r.dir % 4) + 4) % 4;
  const along = dir % 2 === 0; // cumeeira ao longo de X
  const A = along ? W : D, S = along ? D : W;
  // a: ao longo da cumeeira, b: através; dir 2/3 espelham
  const flip = dir >= 2;
  const P = (a, y, b) => {
    const q = flip ? S - b : b;
    return along ? [r.x0 + a, y0 + y, r.z0 + q] : [r.x0 + q, y0 + y, r.z0 + a];
  };
  const poly = (mat, pts, up, uv, ao) => {
    // quad com normal calculada; 'up' indica o lado
    const [p, q, s] = [pts[0], pts[1], pts[2]];
    let n = [
      (q[1] - p[1]) * (s[2] - p[2]) - (q[2] - p[2]) * (s[1] - p[1]),
      (q[2] - p[2]) * (s[0] - p[0]) - (q[0] - p[0]) * (s[2] - p[2]),
      (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]),
    ];
    const m = Math.hypot(...n) || 1;
    n = n.map((v) => v / m);
    if (n[0] * up[0] + n[1] * up[1] + n[2] * up[2] < 0) n = n.map((v) => -v);
    B.quad(mat, pts, n, uv, ao);
  };
  const dirV = (a, y, b) => { const o = P(0, 0, 0), q = P(a, y, b); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; };
  const o = r.o, H = r.h, uv4 = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const Z = [[0, 0], [0, 0], [0, 0], [0, 0]];

  if (r.t === 'flat') {
    const q = Math.min(o, 0.6) || 0.001;
    const c = [[-q, -q], [A + q, -q], [A + q, S + q], [-q, S + q]];
    poly(r.m, c.map(([a, b]) => P(a, 0.16, b)), [0, 1, 0], c);
    poly(TRIM, c.map(([a, b]) => P(a, 0, b)), [0, -1, 0], c);
    const inn = c.map(([a, b]) => [a + (a < A / 2 ? 0.16 : -0.16), b + (b < S / 2 ? 0.16 : -0.16)]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, m = [(c[i][0] + c[j][0]) / 2 - A / 2, (c[i][1] + c[j][1]) / 2 - S / 2];
      const L = Math.hypot(c[j][0] - c[i][0], c[j][1] - c[i][1]);
      const out = dirV(m[0], 0, m[1]);
      poly(r.g, [P(c[i][0], 0, c[i][1]), P(c[j][0], 0, c[j][1]), P(c[j][0], 0.16 + H, c[j][1]), P(c[i][0], 0.16 + H, c[i][1])], out, [[0, 0], [L, 0], [L, H], [0, H]]);
      if (H > 0.02) {
        poly(r.g, [P(inn[i][0], 0.16, inn[i][1]), P(inn[j][0], 0.16, inn[j][1]), P(inn[j][0], 0.16 + H, inn[j][1]), P(inn[i][0], 0.16 + H, inn[i][1])], out.map((v) => -v), [[0, 0], [L, 0], [L, H], [0, H]]);
        poly(TRIM, [P(c[i][0], 0.16 + H, c[i][1]), P(c[j][0], 0.16 + H, c[j][1]), P(inn[j][0], 0.16 + H, inn[j][1]), P(inn[i][0], 0.16 + H, inn[i][1])], [0, 1, 0], uv4);
      }
    }
    return B.build();
  }

  const ring = ROOFS[r.t]?.ring;
  if (ring) { // anéis que encolhem até ao topo, sempre assentes na planta
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], pt = ([k, y], i) => { const e = k * (1 + o / Math.min(A, S)); return P(A / 2 + (C[i][0] * A * e) / 2, y * H + RT, S / 2 + (C[i][1] * S * e) / 2); };
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, L = i % 2 ? S : A, out = dirV(C[i][0] + C[j][0], 0.6, C[i][1] + C[j][1]);
      let v = 0;
      for (let q = 0; q < ring.length - 1; q++) {
        const a = ring[q], b = ring[q + 1], sl = Math.hypot((a[0] - b[0]) * (i % 2 ? A : S) / 2, (b[1] - a[1]) * H);
        const p = [pt(a, i), pt(a, j), pt(b, j), pt(b, i)], w = (k) => [L / 2 - (L * k) / 2, L / 2 + (L * k) / 2];
        const under = b[0] > a[0]; // barriga: a face olha para baixo e para fora
        poly(r.m, p, under ? dirV(C[i][0] + C[j][0], -0.3, C[i][1] + C[j][1]) : out, [[w(a[0])[0], v], [w(a[0])[1], v], [w(b[0])[1], v + sl], [w(b[0])[0], v + sl]]);
        v += sl;
      }
      const e = ring[0];
      poly(TRIM, [pt(e, i), pt(e, j), pt([0.9, e[1] - RT / H], j), pt([0.9, e[1] - RT / H], i)], [0, -1, 0], uv4);
    }
    return B.build();
  }

  if (r.t === 'hip') {
    const swap = A < S;
    const L = swap ? S : A, N = swap ? A : S;
    const Q = swap ? (a, y, b) => P(b, y, a) : P;
    const slope = H / (N / 2), e = -slope * o;
    const c = [[-o, -o], [L + o, -o], [L + o, N + o], [-o, N + o]];
    const R0 = [N / 2, H, N / 2], R1 = [L - N / 2, H, N / 2];
    const sl = Math.hypot(N / 2 + o, H - e);
    const v = (p, y) => Q(p[0], y, p[1]);
    for (const [t, mat, up] of [[RT, r.m, [0, 1, 0]], [0, TRIM, [0, -1, 0]]]) {
      const r0 = Q(R0[0], H + t, R0[2]), r1 = Q(R1[0], H + t, R1[2]);
      poly(mat, [v(c[0], e + t), v(c[1], e + t), r1, r0], up, [[-o, 0], [L + o, 0], [R1[0], sl], [R0[0], sl]]);
      poly(mat, [v(c[3], e + t), v(c[2], e + t), r1, r0], up, [[-o, 0], [L + o, 0], [R1[0], sl], [R0[0], sl]]);
      poly(mat, [v(c[0], e + t), v(c[3], e + t), r0, r0], up, [[-o, 0], [N + o, 0], [N / 2, sl], [N / 2, sl]]);
      poly(mat, [v(c[1], e + t), v(c[2], e + t), r1, r1], up, [[-o, 0], [N + o, 0], [N / 2, sl], [N / 2, sl]]);
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const mid = Q((c[i][0] + c[j][0]) / 2, 0, (c[i][1] + c[j][1]) / 2), ct = Q(L / 2, 0, N / 2);
      poly(TRIM, [v(c[i], e), v(c[j], e), v(c[j], e + RT), v(c[i], e + RT)], [mid[0] - ct[0], 0, mid[2] - ct[2]], uv4);
    }
    return B.build();
  }

  const def = ROOFS[r.t] || ROOFS.gable;
  const wallP = def.prof.map(([b, y]) => [b * S, y * H]); // perfil sobre as paredes
  const ext = (p, q) => { // prolonga o beirado
    const m = Math.max(-1.6, Math.min(1.6, (q[1] - p[1]) / Math.max(1e-3, Math.abs(q[0] - p[0]))));
    return [p[0] + Math.sign(p[0] - q[0]) * o, p[1] - m * o];
  };
  const prof = wallP.slice();
  if (o > 0.01) {
    prof.unshift(ext(wallP[0], wallP[1]));
    prof.push(ext(wallP[wallP.length - 1], wallP[wallP.length - 2]));
  }
  const a0 = -o, a1 = A + o;
  let d = 0;
  for (let i = 0; i < prof.length - 1; i++) {
    const [b0, h0] = prof[i], [b1, h1] = prof[i + 1];
    const L = Math.hypot(b1 - b0, h1 - h0);
    // v cresce do beirado para a cumeeira
    const va = h1 >= h0 ? d : d + L, vb = h1 >= h0 ? d + L : d;
    const N = dirV(0, b1 - b0, -(h1 - h0));
    poly(r.m, [P(a0, h0 + RT, b0), P(a1, h0 + RT, b0), P(a1, h1 + RT, b1), P(a0, h1 + RT, b1)], N, [[a0, va], [a1, va], [a1, vb], [a0, vb]]);
    poly(TRIM, [P(a0, h0, b0), P(a1, h0, b0), P(a1, h1, b1), P(a0, h1, b1)], N.map((v) => -v), Z);
    for (const [a, s] of [[a0, -1], [a1, 1]]) poly(TRIM, [P(a, h0, b0), P(a, h1, b1), P(a, h1 + RT, b1), P(a, h0 + RT, b0)], dirV(s, 0, 0), uv4);
    d += L;
  }
  for (const [p, s] of [[prof[0], -1], [prof[prof.length - 1], 1]]) {
    poly(TRIM, [P(a0, p[1], p[0]), P(a1, p[1], p[0]), P(a1, p[1] + RT, p[0]), P(a0, p[1] + RT, p[0])], dirV(0, 0, s), uv4);
  }
  // empenas
  for (let i = 0; i < wallP.length - 1; i++) {
    const [b0, h0] = wallP[i], [b1, h1] = wallP[i + 1];
    for (const [a, s] of [[0, -1], [A, 1]]) for (const t of [1, -1]) {
      const x = a + s * t * TH;
      poly(r.g, [P(x, 0, b0), P(x, 0, b1), P(x, h1 + 0.01, b1), P(x, h0 + 0.01, b0)], dirV(s * t, 0, 0), [[b0, 0], [b1, 0], [b1, h1], [b0, h0]]);
    }
  }
  for (const [p, s] of [[wallP[0], -1], [wallP[wallP.length - 1], 1]]) {
    if (p[1] < 0.02) continue;
    for (const t of [1, -1]) {
      const b = p[0] + s * t * TH;
      poly(r.g, [P(-TH, 0, b), P(A + TH, 0, b), P(A + TH, p[1] + 0.02, b), P(-TH, p[1] + 0.02, b)], dirV(0, 0, s * t), [[0, 0], [A, 0], [A, p[1]], [0, p[1]]]);
    }
  }
  return B.build();
}

// Altura do telhado num ponto (para pousar chaminés e painéis)
export function roofHeight(r, x, z) {
  if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return null;
  const y0 = (r.l + 1) * LH;
  const W = r.x1 - r.x0, D = r.z1 - r.z0;
  if (r.t === 'flat') return y0 + 0.16;
  if (r.t === 'hip') {
    const m = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z), n = Math.min(W, D) / 2;
    return y0 + RT + (r.h * Math.min(m, n)) / n;
  }
  const ring = ROOFS[r.t]?.ring;
  if (ring) {
    const k = Math.max(Math.abs(x - (r.x0 + r.x1) / 2) / (W / 2), Math.abs(z - (r.z0 + r.z1) / 2) / (D / 2));
    for (let i = ring.length - 1; i > 0; i--) if (k <= ring[i - 1][0]) { const [a, b] = [ring[i], ring[i - 1]]; return y0 + RT + r.h * (a[1] + ((b[1] - a[1]) * (k - a[0])) / Math.max(1e-6, b[0] - a[0])); }
    return y0 + RT;
  }
  const along = r.dir % 2 === 0;
  let b = along ? (z - r.z0) / D : (x - r.x0) / W;
  if (r.dir >= 2) b = 1 - b;
  const p = (ROOFS[r.t] || ROOFS.gable).prof;
  for (let i = 0; i < p.length - 1; i++) {
    if (b >= p[i][0] - 1e-6 && b <= p[i + 1][0] + 1e-6) {
      const k = (b - p[i][0]) / Math.max(1e-6, p[i + 1][0] - p[i][0]);
      return y0 + RT + r.h * (p[i][1] + (p[i + 1][1] - p[i][1]) * k);
    }
  }
  return y0;
}
