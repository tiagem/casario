// Mini-modelador: junta formas simples numa só malha com cores por vértice.
// Camadas: o = opaco, g = vidro, e = luz.
import { BufferGeometry, BufferAttribute, Color } from '../vendor/three.min.js';

const _c = new Color();
const colorCache = new Map();
export function rgb(hex) {
  let v = colorCache.get(hex);
  if (!v) {
    _c.set(hex);
    v = [_c.r, _c.g, _c.b];
    colorCache.set(hex, v);
  }
  return v;
}

// Tipo de superfície de cada cor da peça a ser modelada.
export const PAINT = 0, WOOD = 1, FABRIC = 2, METAL = 3, LEAF = 4, STONE = 5, GLOSS = 6;
export const kinds = new Map();

// clareia (f>1) ou escurece (f<1); a cor derivada herda a superfície
export function shade(hex, f) {
  const out = shadeHex(hex, f);
  if (kinds.has(hex) && !kinds.has(out)) kinds.set(out, kinds.get(hex));
  return out;
}
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) =>
    Math.round(f <= 1 ? v * f : v + (255 - v) * (f - 1)));
  return '#' + ch.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Layer {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.i = [];
    this.t = [];
    this.k = [];
  }
}

const RAD = Math.PI / 180;

export class G {
  constructor() {
    this.L = { o: new Layer(), g: new Layer(), e: new Layer() };
    this.lay = 'o';
    this.ao = true;
    this.soft = false; // almofadado: caixas muito redondas são tecido
    this.auto = PAINT;
    this.parts = 0;
    this.bare = false; // inverno: ramos em vez de folhas
    this.off = [0, 0, 0, 0]; // deslocamento e rotação Y de grupo
  }

  glass(fn) { const l = this.lay; this.lay = 'g'; fn(); this.lay = l; return this; }
  glow(fn) { const l = this.lay; this.lay = 'e'; fn(); this.lay = l; return this; }

  // parte articulada: numa peça parada desenha-se no sítio; com 'rig' fica à parte para animar
  limb(o, fn) {
    if (!this.rig) { fn(this); return this; }
    const keep = this.L, a = this.off[3] * RAD, [x, y, z] = o.p, s = Math.sin(a), c = Math.cos(a);
    this.L = { o: new Layer(), g: new Layer(), e: new Layer() };
    fn(this);
    const L = this.L;
    this.L = keep;
    this.rig.push({ ...o, p: [this.off[0] + x * c + z * s, this.off[1] + y, this.off[2] - x * s + z * c], L });
    return this;
  }

  at(x, y, z, ry, fn) {
    const old = this.off;
    const a = old[3] * RAD, s = Math.sin(a), c = Math.cos(a);
    this.off = [old[0] + x * c + z * s, old[1] + y, old[2] - x * s + z * c, old[3] + ry];
    fn();
    this.off = old;
    return this;
  }

  // verts: [[x,y,z,nx,ny,nz]...], faces: índices; transformação local -> grupo
  push(verts, faces, col, x, y, z, o = {}) {
    const L = this.L[this.lay];
    const base = L.p.length / 3;
    const [r, g, b] = rgb(col);
    const rx = (o.rx || 0) * RAD, ry = (o.ry || 0) * RAD, rz = (o.rz || 0) * RAD;
    const sx = Math.sin(rx), cx = Math.cos(rx), sy = Math.sin(ry), cy = Math.cos(ry), sz = Math.sin(rz), cz = Math.cos(rz);
    const ga = this.off[3] * RAD, gs = Math.sin(ga), gc = Math.cos(ga);
    const kind = o.k ?? kinds.get(col) ?? (o.auto ?? this.auto);
    // cada peça usa uma zona diferente do veio
    const pn = ++this.parts, du = (pn * 0.377) % 1, dv = (pn * 0.619) % 1, long = o.long ?? 1;
    const rot = (px, py, pz) => {
      let a = px * cz - py * sz, bb = px * sz + py * cz, c = pz; // Z
      let d = bb * cx - c * sx, e = bb * sx + c * cx; // X
      return [a * cy + e * sy, d, -a * sy + e * cy]; // Y
    };
    for (const v of verts) {
      const p = rot(v[0], v[1], v[2]);
      const n = rot(v[3], v[4], v[5]);
      const px = p[0] + x, py = p[1] + y, pz = p[2] + z;
      const wy = py + this.off[1];
      L.p.push(px * gc + pz * gs + this.off[0], wy, -px * gs + pz * gc + this.off[2]);
      L.n.push(n[0] * gc + n[2] * gs, n[1], -n[0] * gs + n[2] * gc);
      const f = this.ao && this.lay === 'o' ? 0.78 + 0.22 * Math.min(1, Math.max(0, wy / 0.4)) : 1;
      L.c.push(r * f, g * f, b * f);
      L.k.push(kind);
      if (v.length > 6) L.t.push(v[6] + du, v[7] + dv);
      else {
        const ax = Math.abs(v[3]), ay = Math.abs(v[4]), az = Math.abs(v[5]);
        const n0 = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
        const u0 = n0 === long ? (long + 1) % 3 : long;
        L.t.push(v[u0] + du, v[3 - n0 - u0] + dv);
      }
    }
    for (const i of faces) L.i.push(base + i);
    return this;
  }

  // caixa com arestas suaves; y é a base
  b(w, h, d, x, y, z, col, o = {}) {
    const r = Math.min(o.r ?? 0.018, w / 2.01, h / 2.01, d / 2.01);
    const a = [w / 2, h / 2, d / 2];
    const verts = [];
    const id = (sx, sy, sz, ax) => ((sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)) * 3 + ax;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      for (let ax = 0; ax < 3; ax++) {
        const s = [sx, sy, sz];
        const p = s.map((q, i) => q * (a[i] - (i === ax ? 0 : r)));
        const n = [0, 0, 0];
        n[ax] = s[ax];
        verts.push([...p, ...n]);
      }
    }
    const faces = [];
    const tri = (i, j, k, out) => {
      const A = verts[i], B = verts[j], C = verts[k];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
      const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const dot = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
      dot >= 0 ? faces.push(i, j, k) : faces.push(i, k, j);
    };
    const quad = (q, out) => { tri(q[0], q[1], q[2], out); tri(q[0], q[2], q[3], out); };
    const mk = (axes, vals) => { const s = [0, 0, 0]; axes.forEach((ax, i) => (s[ax] = vals[i])); return s; };
    for (let ax = 0; ax < 3; ax++) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3;
      for (const s of [-1, 1]) {
        const n = [0, 0, 0];
        n[ax] = s;
        quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => id(...mk([ax, u, v], [s, p, q]), ax)), n);
      }
      if (r > 0.001) {
        for (const p of [-1, 1]) for (const q of [-1, 1]) {
          const e0 = mk([ax, u, v], [-1, p, q]), e1 = mk([ax, u, v], [1, p, q]);
          quad([id(...e0, u), id(...e1, u), id(...e1, v), id(...e0, v)], mk([ax, u, v], [0, p, q]));
        }
      }
    }
    if (r > 0.001) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      tri(id(sx, sy, sz, 0), id(sx, sy, sz, 1), id(sx, sy, sz, 2), [sx, sy, sz]);
    }
    const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    return this.push(verts, faces, col, x, y + h / 2, z, { long, auto: this.soft && r >= 0.03 ? FABRIC : undefined, ...o });
  }

  // sólido de revolução: pts = [[raio, y]...] de baixo para cima
  l(pts, x, y, z, col, o = {}) {
    const seg = o.seg || 14;
    const verts = [];
    const faces = [];
    const nrm = pts.slice(1).map((p, i) => {
      const dr = p[0] - pts[i][0], dy = p[1] - pts[i][1];
      const m = Math.hypot(dr, dy) || 1;
      return [dy / m, -dr / m];
    });
    for (let i = 0; i < pts.length - 1; i++) {
      let n0 = nrm[i], n1 = nrm[i];
      if (o.smooth) {
        const avg = (p, q) => {
          if (!p || !q) return p || q;
          const a = p[0] + q[0], b = p[1] + q[1], m = Math.hypot(a, b) || 1;
          return [a / m, b / m];
        };
        n0 = avg(nrm[i - 1], nrm[i]);
        n1 = avg(nrm[i], nrm[i + 1]);
      }
      const base = verts.length;
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        const rm = Math.max(pts[i][0], pts[i + 1][0]), flat = Math.abs(pts[i + 1][1] - pts[i][1]) < 1e-4;
        const uv = (p) => (flat ? [p[0] * c, p[0] * sn] : [p[1], a * rm]);
        verts.push([pts[i][0] * c, pts[i][1], pts[i][0] * sn, n0[0] * c, n0[1], n0[0] * sn, ...uv(pts[i])]);
        verts.push([pts[i + 1][0] * c, pts[i + 1][1], pts[i + 1][0] * sn, n1[0] * c, n1[1], n1[0] * sn, ...uv(pts[i + 1])]);
      }
      for (let s = 0; s < seg; s++) {
        const k = base + s * 2;
        if (pts[i][0] > 1e-5) faces.push(k, k + 1, k + 2);
        if (pts[i + 1][0] > 1e-5) faces.push(k + 2, k + 1, k + 3);
      }
    }
    return this.push(verts, faces, col, x, y, z, o);
  }

  // cilindro/cone; y é a base
  c(rTop, rBot, h, x, y, z, col, o = {}) {
    const b = Math.min(o.bev ?? 0, h / 2, Math.max(rTop, 0.001));
    const pts = [[0, 0], [rBot, 0]];
    if (b) pts.push([rTop, h - b], [rTop - b, h], [0, h]);
    else { pts.push([rTop, h]); if (rTop > 0) pts.push([0, h]); }
    return this.l(pts, x, y, z, col, o);
  }

  // esfera (y é o centro)
  s(r, x, y, z, col, o = {}) {
    const n = o.rings || 7;
    const from = o.from ?? -90, to = o.to ?? 90;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (from + ((to - from) * i) / n) * RAD;
      pts.push([Math.max(0, Math.cos(a) * r * (o.sx || 1)), Math.sin(a) * r * (o.sy || 1)]);
    }
    return this.l(pts, x, y, z, col, { seg: 12, smooth: true, ...o });
  }

  // toro no plano XZ (y é o centro)
  t(R, r, x, y, z, col, o = {}) {
    const S = o.seg || 18, T = o.tube || 6, arc = (o.arc || 360) * RAD;
    const verts = [];
    const faces = [];
    for (let i = 0; i <= S; i++) for (let j = 0; j <= T; j++) {
      const a = (i / S) * arc, b = (j / T) * Math.PI * 2;
      const n = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      verts.push([R * Math.cos(a) + r * n[0], r * n[1], R * Math.sin(a) + r * n[2], ...n, a * R, b * r]);
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < T; j++) {
      const k = i * (T + 1) + j;
      faces.push(k, k + 1, k + T + 1, k + 1, k + T + 2, k + T + 1);
    }
    return this.push(verts, faces, col, x, y, z, o);
  }

  // copa de árvore facetada (y é o centro)
  leaf(r, x, y, z, col, o = {}) {
    if (this.bare && (o.k ?? kinds.get(col) ?? LEAF) === LEAF) return this.twigs(r, x, y, z, o);
    const R = rng(o.seed || Math.round((x * 13 + y * 7 + z * 31 + r * 17) * 100) + 7);
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
      .map((p) => { const m = Math.hypot(...p); return p.map((q) => q / m); });
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    if (o.d !== 0) {
      const mid = new Map();
      const m = (i, j) => {
        const k = i < j ? i * 999 + j : j * 999 + i;
        if (!mid.has(k)) {
          const p = v[i].map((q, n) => q + v[j][n]);
          const l = Math.hypot(...p);
          mid.set(k, v.push(p.map((q) => q / l)) - 1);
        }
        return mid.get(k);
      };
      f = f.flatMap(([a, b, c]) => { const p = m(a, b), q = m(b, c), s = m(c, a); return [[a, p, s], [b, q, p], [c, s, q], [p, q, s]]; });
    }
    const jit = o.j ?? 0.12;
    v = v.map((p) => { const k = r * (1 - jit + R() * jit * 2); return [p[0] * k * (o.sx || 1), p[1] * k * (o.sy || 1), p[2] * k * (o.sz || o.sx || 1)]; });
    const verts = [];
    const faces = [];
    for (const [a, b, c] of f) {
      const A = v[a], B = v[b], C = v[c];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], wx = C[0] - A[0], wy = C[1] - A[1], wz = C[2] - A[2];
      let n = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
      const m = Math.hypot(...n);
      n = n.map((q) => q / m);
      for (const P of [A, B, C]) {
        // mistura normal facetada com radial: aspeto fofo mas legível
        const l = Math.hypot(...P);
        const q = n.map((e, i) => e * 0.55 + (P[i] / l) * 0.45);
        verts.push([...P, ...q]);
        faces.push(faces.length);
      }
    }
    const kind = o.k ?? kinds.get(col) ?? LEAF;
    if (kind !== LEAF || r < 0.1) return this.push(verts, faces, col, x, y, z, { ...o, k: kind });
    this.push(verts, faces, shade(col, 0.8), x, y, z, { ...o, k: LEAF });
    // folhas soltas à superfície
    const sx = o.sx || 1, sy = o.sy || 1, sz = o.sz || sx;
    const n = Math.round(Math.max(o.d === 0 ? 34 : 12, Math.min(300, 12.57 * r * r * ((sx + sy + sz) / 3) * 24)));
    const pts = [];
    for (let i = 0; i < n; i++) {
      const cy = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - cy * cy), a = i * 2.39996 + R() * 0.6;
      pts.push([Math.cos(a) * q, cy, Math.sin(a) * q].map((e, k) => [e * r * [sx, sy, sz][k] * 0.97, e]));
    }
    return this.cards(pts.map((p) => [p[0][0], p[1][0], p[2][0], p[0][1], p[1][1], p[2][1]]), Math.max(0.045, Math.min(0.19, r * (o.d === 0 ? 0.62 : 0.34))), col, x, y, z, R);
  }

  twigs(r, x, y, z, o = {}) {
    const R = rng(Math.round((x * 13 + y * 7 + z * 31 + r * 17) * 100) + 7), n = r < 0.12 ? 1 : r < 0.3 ? 4 : 11, B = '#6f5a48';
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + R(), t = 12 + R() * 62, len = r * (1 + R() * 0.45), bx = x, by = y - r * 0.75 * (o.sy || 1), bz = z;
      this.c(0.002, Math.min(0.035, r * 0.045), len * 1.35, bx, by, bz, B, { rx: t, ry: (a * 180) / Math.PI, seg: 4, k: WOOD });
      if (r < 0.3) continue;
      const q = (t * Math.PI) / 180, f = len * (0.5 + R() * 0.4), px = bx + Math.sin(a) * Math.sin(q) * f, py = by + Math.cos(q) * f, pz = bz + Math.cos(a) * Math.sin(q) * f;
      for (let j = 0; j < 3; j++) this.c(0.001, 0.011, len * (0.4 + R() * 0.3), px, py, pz, B, { rx: 10 + R() * 50, ry: R() * 360, seg: 3, k: WOOD });
    }
    return this;
  }

  // polígono plano visto dos dois lados
  face(P, col, o = {}) {
    const [A, B, C] = P, u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]);
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const m = Math.hypot(...n) || 1;
    n = n.map((v) => v / m);
    const f = [], b = [];
    for (let i = 1; i < P.length - 1; i++) { f.push(0, i, i + 1); b.push(0, i + 1, i); }
    this.push(P.map((v) => [...v, ...n]), f, col, 0, 0, 0, o);
    return this.push(P.map((v) => [...v, -n[0], -n[1], -n[2]]), b, o.in || shade(col, 0.88), 0, 0, 0, o);
  }

  // tubo entre dois pontos
  tube(a, b, r, col, o = {}) {
    const d = b.map((v, i) => v - a[i]), L = Math.hypot(...d);
    return this.c(o.r2 ?? r, r, L, ...a, col, { rx: (Math.acos(d[1] / L) * 180) / Math.PI, ry: (Math.atan2(d[0], d[2]) * 180) / Math.PI, seg: 7, ...o });
  }

  // folhas: losangos dobrados virados para fora
  cards(pts, size, col, x, y, z, R) {
    const tones = [0.84, 0.95, 1.04, 1.14, 1.26].map((f) => shade(col, f));
    for (const [px, py, pz, nx, ny, nz] of pts) {
      let tx = R() - 0.5, ty = R() - 0.7, tz = R() - 0.5; // cai ligeiramente
      const d = tx * nx + ty * ny + tz * nz;
      tx -= nx * d; ty -= ny * d; tz -= nz * d;
      const m = Math.hypot(tx, ty, tz) || 1, s = size * (0.7 + R() * 0.65), up = 0.35 + R() * 0.45;
      tx = tx / m + nx * up; ty = ty / m + ny * up; tz = tz / m + nz * up;
      const bx = (ny * tz - nz * ty) * 0.36 * s, by = (nz * tx - nx * tz) * 0.36 * s, bz = (nx * ty - ny * tx) * 0.36 * s;
      const n = [nx * 0.8, ny * 0.8 + 0.25, nz * 0.8];
      const mid = 0.5 * s, l = 0.02 * s;
      const V = [[px, py, pz], [px + tx * mid + bx, py + ty * mid + by, pz + tz * mid + bz], [px + tx * s, py + ty * s, pz + tz * s], [px + tx * mid - bx, py + ty * mid - by, pz + tz * mid - bz]];
      const c = tones[Math.max(0, Math.min(4, Math.floor(R() * 3.4 + (ny + 1) * 0.8)))];
      this.push(V.map((v) => [v[0] + nx * l, v[1] + ny * l, v[2] + nz * l, ...n]), [0, 2, 1, 0, 3, 2], c, x, y, z, { k: LEAF });
    }
    return this;
  }

  // folíolo fino visto dos dois lados: base, ponta, largura
  blade2(p, q, w, side, col) {
    const m = p.map((v, i) => v + (q[i] - v) * 0.45), k = side.map((v) => v * w);
    const V = [p, m.map((v, i) => v + k[i]), q, m.map((v, i) => v - k[i])];
    this.push(V.map((v) => [...v, 0, 1, 0]), [0, 1, 2, 0, 2, 3], col, 0, 0, 0, { k: LEAF });
    return this.push(V.map((v) => [...v, 0, 0.8, 0]), [0, 2, 1, 0, 3, 2], shade(col, 0.82), 0, 0, 0, { k: LEAF });
  }

  // sebe: caixa coberta de folhas
  hedge(w, h, d, col, n, seed = 5) {
    const R = rng(seed), pts = [], A = [h * d, w * d, w * h * 2], T = A[0] + A[1] + A[2];
    this.b(w, h, d, 0, 0, 0, shade(col, 0.78), { r: 0.07, k: LEAF });
    for (let i = 0; i < n; i++) {
      const q = R() * T, u = R() - 0.5, v = R();
      if (q < A[1]) pts.push([u * w, h * 0.985, (v - 0.5) * d, 0, 1, 0]);
      else { const s = R() > 0.5 ? 1 : -1; pts.push([u * w, v * h, (s * d) / 2 * 0.98, 0, 0.15, s]); }
    }
    return this.cards(pts, 0.13, col, 0, 0, 0, R);
  }

  // quatro pernas
  legs(w, d, h, col, o = {}) {
    const t = o.t || 0.045, y = o.y || 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const X = (o.x || 0) + sx * (w / 2 - t / 2), Z = (o.z || 0) + sz * (d / 2 - t / 2);
      o.round ? this.c(t / 2, (t / 2) * 0.7, h, X, y, Z, col, { seg: 8 }) : this.b(t, h, t, X, y, Z, col, { r: 0.006 });
    }
    return this;
  }

  build(src = this.L) {
    const out = {};
    for (const k of ['o', 'g', 'e']) {
      const L = src[k];
      out[k] = L.i.length ? toGeometry(L.p, L.n, L.c, L.i) : null;
      if (out[k] && k === 'o') {
        out[k].setAttribute('duv', new BufferAttribute(new Float32Array(L.t), 2));
        out[k].setAttribute('kind', new BufferAttribute(new Float32Array(L.k), 1));
      }
    }
    return out;
  }
}

export function toGeometry(p, n, c, i, uv) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3));
  if (uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(new BufferAttribute(p.length / 3 > 65535 ? new Uint32Array(i) : new Uint16Array(i), 1));
  g.computeBoundingSphere();
  return g;
}
