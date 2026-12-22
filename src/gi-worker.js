// Iluminação global: lança raios pela casa (paredes, vãos, pisos, telhados) e acumula
// a luz do céu, do sol e dos candeeiros que chega a cada ponto, com vários ressaltos.
// Corre à parte para o jogo não engasgar; cada passagem refina a anterior.
let job = 0, S = null;

onmessage = (e) => { S = e.data; const id = ++job; init(); step(id); };

let P, W, D, L, NX, NZ, NY, upA, dnA, upO, dnO, skyA, passes, flags;
const VS = 4; // sondas por piso
const PI = Math.PI;

function init() {
  ({ W, D, L } = S);
  P = S.per; // sondas por metro
  NX = W * P; NZ = D * P; NY = L * VS;
  const n = NX * NY * NZ;
  upA = new Float32Array(n * 3); dnA = new Float32Array(n * 3); skyA = new Float32Array(n);
  upO = new Float32Array(n * 3); dnO = new Float32Array(n * 3);
  passes = 0;
  // de cada sonda para as vizinhas: há parede ou piso pelo meio?
  flags = new Uint8Array(n);
  const g = 1 / P, v = LH / VS;
  for (let j = 0; j < NY; j++) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const x = (i + 0.5) / P, z = (k + 0.5) / P, y = ((j + 0.5) * LH) / VS;
    flags[j * NZ * NX + k * NX + i] = (trace(x, y, z, -1, 1e-6, 1e-6, g) ? 1 : 0) | (trace(x, y, z, 1, 1e-6, 1e-6, g) ? 2 : 0) | (trace(x, y, z, 1e-6, 1e-6, -1, g) ? 4 : 0) | (trace(x, y, z, 1e-6, 1e-6, 1, g) ? 8 : 0) | (trace(x, y, z, 1e-6, -1, 1e-6, v) ? 16 : 0) | (trace(x, y, z, 1e-6, 1, 1e-6, v) ? 32 : 0);
  }
}

// resultado do último raio
let hT = 0, hK = 0, hR = 0, hG = 0, hB = 0, hnx = 0, hny = 0, hnz = 0;
const LH = 3;

// percorre a grelha de 1 m; devolve true se bateu em alguma coisa
function trace(ox, oy, oz, dx, dy, dz, maxT) {
  let x = Math.floor(ox), z = Math.floor(oz), l = Math.floor(oy / LH);
  const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const ix = Math.abs(1 / (dx || 1e-9)), iz = Math.abs(1 / (dz || 1e-9)), iy = Math.abs(LH / (dy || 1e-9));
  let tx = (dx > 0 ? x + 1 - ox : ox - x) * ix, tz = (dz > 0 ? z + 1 - oz : oz - z) * iz, ty = (dy > 0 ? (l + 1) * LH - oy : oy - l * LH) / Math.abs(dy || 1e-9);
  const wx = S.wx, wz = S.wz, rec = S.rec, fl = S.floor;
  for (let i = 0; i < 220; i++) {
    if (tx < tz && tx < ty) { // atravessa uma linha X = const
      const t = tx, ex = dx > 0 ? x + 1 : x;
      if (t > maxT) return false;
      if (l >= 0 && l < L && ex >= 0 && ex <= W && z >= 0 && z < D) {
        const r = wz[l * (W + 1) * D + z * (W + 1) + ex];
        if (r) { const v = oy + dy * t - l * LH, u = oz + dz * t; if (solid(r, u, v)) { const o = (r - 1) * 16 + (dx > 0 ? 0 : 3); hT = t; hR = rec[o]; hG = rec[o + 1]; hB = rec[o + 2]; hnx = -sx; hny = 0; hnz = 0; hK = 1; return true; } }
      }
      x += sx; tx += ix;
      if ((x < 0 && sx < 0) || (x >= W && sx > 0)) { if (dy >= 0) return false; const g = -oy / dy; if (g > maxT) return false; hT = g; hR = S.ground[0]; hG = S.ground[1]; hB = S.ground[2]; hnx = hnz = 0; hny = 1; hK = 2; return true; }
    } else if (tz < ty) {
      const t = tz, ez = dz > 0 ? z + 1 : z;
      if (t > maxT) return false;
      if (l >= 0 && l < L && ez >= 0 && ez <= D && x >= 0 && x < W) {
        const r = wx[l * W * (D + 1) + ez * W + x];
        if (r) { const v = oy + dy * t - l * LH, u = ox + dx * t; if (solid(r, u, v)) { const o = (r - 1) * 16 + (dz > 0 ? 0 : 3); hT = t; hR = rec[o]; hG = rec[o + 1]; hB = rec[o + 2]; hnx = 0; hny = 0; hnz = -sz; hK = 1; return true; } }
      }
      z += sz; tz += iz;
      if ((z < 0 && sz < 0) || (z >= D && sz > 0)) { if (dy >= 0) return false; const g = -oy / dy; if (g > maxT) return false; hT = g; hR = S.ground[0]; hG = S.ground[1]; hB = S.ground[2]; hnx = hnz = 0; hny = 1; hK = 2; return true; }
    } else { // muda de piso
      const t = ty, b = dy > 0 ? l + 1 : l;
      if (t > maxT) return false;
      const inside = x >= 0 && x < W && z >= 0 && z < D;
      if (b === 0 && dy < 0) {
        const c = inside ? (z * W + x) * 4 : -1;
        hT = t; hK = 2; hnx = hnz = 0; hny = 1;
        if (c >= 0 && fl[c + 3]) { hR = fl[c]; hG = fl[c + 1]; hB = fl[c + 2]; } else { hR = S.ground[0]; hG = S.ground[1]; hB = S.ground[2]; }
        return true;
      }
      if (inside && b > 0 && b <= L) {
        const c = (b * W * D + z * W + x) * 4;
        if (fl[c + 3]) {
          hT = t; hK = 3; hnx = hnz = 0; hny = -sy;
          if (dy < 0) { hR = fl[c]; hG = fl[c + 1]; hB = fl[c + 2]; } else { hR = 0.83; hG = 0.82; hB = 0.79; } // teto branco
          return true;
        }
      }
      l += sy; ty += iy;
      if (l > L && dy > 0) return false;
    }
  }
  return false;
}
function solid(r, u, v) {
  const o = (r - 1) * 16, rec = S.rec;
  if (v > rec[o + 6]) return false;
  for (let k = 7; k < 15; k += 4) if (rec[o + k + 1] > rec[o + k] && u > rec[o + k] && u < rec[o + k + 1] && v > rec[o + k + 2] && v < rec[o + k + 3]) return false;
  return true;
}

function sky(y, out) {
  const t = Math.min(1, Math.max(0, y) / 0.6), a = S.skyHor, b = S.skyTop;
  out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t;
}

// luz já conhecida perto de um ponto (dos ressaltos anteriores)
function known(x, y, z, ny, out) {
  let i = Math.floor(x * P), k = Math.floor(z * P), j = Math.floor((y / LH) * VS);
  out[0] = out[1] = out[2] = 0;
  if (i < 0 || k < 0 || i >= NX || k >= NZ || j >= NY) { const e = S.outdoor; out[0] = e[0]; out[1] = e[1]; out[2] = e[2]; return; }
  if (j < 0) j = 0;
  const q = (j * NZ * NX + k * NX + i) * 3, w = ny * 0.5 + 0.5;
  for (let c = 0; c < 3; c++) out[c] = upO[q + c] * w + dnO[q + c] * (1 - w);
}

const tmp = [0, 0, 0], ind = [0, 0, 0];
function step(id) {
  if (id !== job) return;
  const RAYS = S.rays, n = NX * NY * NZ, sun = S.sun, sc = S.sunCol, la = S.lamps, nl = la.length / 6, GA = 2.399963229;
  // as três primeiras passagens só espalham ressaltos; a média a sério começa depois
  const cnt = passes < 3 ? 0 : passes - 3, frame = cnt + 1, prev = cnt / frame, now = 1 / frame;
  for (let j = 0; j < NY; j++) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const q = j * NZ * NX + k * NX + i, px = (i + 0.5) / P, pz = (k + 0.5) / P, py = ((j + 0.5) * LH) / VS;
    let ur = 0, ug = 0, ub = 0, dr = 0, dg = 0, db = 0, open = 0;
    const rot = Math.random() * 6.2832, off = Math.random();
    for (let r = 0; r < RAYS; r++) {
      const y = 1 - (2 * (r + off)) / RAYS, s = Math.sqrt(Math.max(0, 1 - y * y)), a = r * GA + rot, x = Math.cos(a) * s, z = Math.sin(a) * s;
      let R, G, B;
      if (!trace(px, py, pz, x, y, z, 90)) { sky(y, tmp); R = tmp[0]; G = tmp[1]; B = tmp[2]; open++; } else {
        const cr = hR, cg = hG, cb = hB, nx = hnx, ny = hny, nz = hnz, t = hT;
        const X = px + x * t + nx * 0.02, Y = py + y * t + ny * 0.02, Z = pz + z * t + nz * 0.02;
        known(X + nx * 0.25, Y + ny * 0.3, Z + nz * 0.25, ny, ind);
        let er = ind[0], eg = ind[1], eb = ind[2];
        const c = nx * sun[0] + ny * sun[1] + nz * sun[2];
        if (c > 0 && S.sunOn && !trace(X, Y, Z, sun[0], sun[1], sun[2], 90)) { er += sc[0] * c; eg += sc[1] * c; eb += sc[2] * c; }
        if (nl) { // um candeeiro ao acaso por ressalto
          const m = (Math.random() * nl) | 0, o = m * 6, vx = la[o] - X, vy = la[o + 1] - Y, vz = la[o + 2] - Z, d2 = vx * vx + vy * vy + vz * vz + 0.05, d = Math.sqrt(d2);
          const cc = (vx * nx + vy * ny + vz * nz) / d;
          if (cc > 0 && d < 9 && !trace(X, Y, Z, vx / d, vy / d, vz / d, d)) { const g = (cc * nl) / d2; er += la[o + 3] * g; eg += la[o + 4] * g; eb += la[o + 5] * g; }
        }
        R = (cr * er) / PI; G = (cg * eg) / PI; B = (cb * eb) / PI;
      }
      if (y > 0) { ur += R * y; ug += G * y; ub += B * y; } else { dr -= R * y; dg -= G * y; db -= B * y; }
    }
    const w = (4 * PI) / RAYS, a3 = q * 3;
    // luz direta dos candeeiros nesta sonda
    let lu = 0, lv = 0, lw = 0, mu = 0, mv = 0, mw = 0;
    for (let m = 0; m < nl; m++) {
      const o = m * 6, vx = la[o] - px, vy = la[o + 1] - py, vz = la[o + 2] - pz, d2 = vx * vx + vy * vy + vz * vz + 0.35, d = Math.sqrt(d2);
      if (d > 9 || trace(px, py, pz, vx / d, vy / d, vz / d, d - 0.05)) continue;
      const g = 0.55 / d2, up = (0.35 + 0.65 * Math.max(0, vy / d)) * g, dn = (0.35 + 0.65 * Math.max(0, -vy / d)) * g;
      lu += la[o + 3] * up; lv += la[o + 4] * up; lw += la[o + 5] * up; mu += la[o + 3] * dn; mv += la[o + 4] * dn; mw += la[o + 5] * dn;
    }
    upA[a3] = upA[a3] * prev + (ur * w + lu) * now; upA[a3 + 1] = upA[a3 + 1] * prev + (ug * w + lv) * now; upA[a3 + 2] = upA[a3 + 2] * prev + (ub * w + lw) * now;
    dnA[a3] = dnA[a3] * prev + (dr * w + mu) * now; dnA[a3 + 1] = dnA[a3 + 1] * prev + (dg * w + mv) * now; dnA[a3 + 2] = dnA[a3 + 2] * prev + (db * w + mw) * now;
    skyA[q] = skyA[q] * prev + (open / RAYS) * now;
  }
  passes++;
  upO.set(upA); dnO.set(dnA);
  // as primeiras duas passagens só têm um ou dois ressaltos: não contam para a média final
  const early = passes;
  if (early === 3 || early === 5 || early === 9 || early === S.passes) {
    const up = new Float32Array(n * 4), dn = new Float32Array(n * 4);
    for (let q = 0; q < n; q++) { for (let c = 0; c < 3; c++) { up[q * 4 + c] = upA[q * 3 + c]; dn[q * 4 + c] = dnA[q * 3 + c]; } up[q * 4 + 3] = skyA[q]; dn[q * 4 + 3] = flags[q]; }
    postMessage({ gen: S.gen, up, dn, NX, NY, NZ, x0: S.x0, z0: S.z0, W, D, L, pass: passes }, [up.buffer, dn.buffer]);
  }
  if (passes < S.passes) setTimeout(() => step(id), 0);
}
