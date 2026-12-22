// Superfícies das peças: veio de madeira, tecido, metal, folha, pedra e cerâmica,
// tudo num só material para manter poucas chamadas de desenho.
import * as T from '../vendor/three.min.js';
import { noiseField } from './materials.js';
import { weatherize } from './weather.js';
import { rng } from './geometry.js';

// R madeira (veio ao longo de U) · G tecido · B grão · A folha
function detailTexture() {
  const N = 256, n = noiseField(), d = new Uint8Array(N * N * 4), R = rng(3);
  const at = (x, y) => n[(((x % N) + N) % N | 0) + (((y % N) + N) % N | 0) * N];
  const rows = Float32Array.from({ length: N }, () => R());
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4;
    const warp = at(x, y * 0.5) * 26 + at(x * 2, y) * 8;
    const v = y + warp;
    const ring = 0.5 + 0.5 * Math.sin((v / N) * Math.PI * 2 * 9);
    const fine = rows[((Math.floor(v * 1) % N) + N) % N];
    const pore = at(x * 0.25, y * 3) > 0.12 ? -0.25 : 0;
    d[i] = 255 * Math.max(0, Math.min(1, 0.42 + ring * 0.3 + (fine - 0.5) * 0.42 + pore + at(x, y) * 0.4));
    const c = 32, u = (x / N) * c * Math.PI, w = (y / N) * c * Math.PI;
    const over = (Math.floor((x / N) * c) + Math.floor((y / N) * c)) % 2;
    d[i + 1] = 255 * Math.max(0, Math.min(1, 0.25 + (over ? Math.abs(Math.sin(u)) : Math.abs(Math.sin(w))) * 0.55 + at(x * 2, y * 2) * 0.45));
    d[i + 2] = 255 * Math.max(0, Math.min(1, 0.5 + at(x * 2, y * 2) * 1.5 + (R() - 0.5) * 0.22));
    d[i + 3] = 255 * Math.max(0, Math.min(1, 0.5 + at(x, y) * 1.3 + at(x * 3, y * 3) * 0.8));
  }
  const t = new T.DataTexture(d, N, N, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let detailTex;
export function pieceMaterial(outside = false) {
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const detail = { value: (detailTex ||= detailTexture()) };
  const prep = (sh) => {
    sh.uniforms.detail = detail;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 duv; attribute float kind; varying vec2 vDuv; varying float vKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDuv = duv; vKind = kind;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D detail; varying vec2 vDuv; varying float vKind;
        float dH = 0.; float dBump = 0.; float dRough = .55; float dMetal = 0.;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { int k = int(vKind + .5); vec2 u = vDuv; float amp = 0.;
          if (k == 1) { dH = texture2D(detail, u * vec2(.8, 2.6)).r; amp = .62; dBump = .0022; dRough = .5 - dH * .1; }
          else if (k == 2) { float a = texture2D(detail, u * 3.4).g; float b = texture2D(detail, u * .9).b; dH = mix(a, b, .35); amp = .42; dBump = .0042; dRough = .97; }
          else if (k == 3) { dH = texture2D(detail, u * vec2(.7, 7.)).r; amp = .12; dBump = .0003; dRough = .3; dMetal = .85; }
          else if (k == 4) { dH = texture2D(detail, u * 1.7).a; amp = .5; dBump = .004; dRough = .75; }
          else if (k == 5) { dH = texture2D(detail, u * 1.5).b; amp = .5; dBump = .006; dRough = .93; }
          else if (k == 6) { dH = texture2D(detail, u).a; amp = .05; dRough = .12; }
          else { dH = texture2D(detail, u * 1.3).b; amp = .13; dBump = .0007; dRough = .5; }
          diffuseColor.rgb *= 1. + (dH - .5) * amp; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = dRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = dMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(dH) * dBump * r1 + dFdy(dH) * dBump * r2);
          normal = normalize(abs(det) * normal - g); }`);
  };
  prep.key = 'peca';
  if (outside) return weatherize(m, { always: true, prev: prep });
  m.onBeforeCompile = prep;
  m.customProgramCacheKey = () => 'peca';
  return m;
}

// Mancha escura e difusa por baixo dos móveis
export function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d'), im = x.createImageData(64, 64);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
    const e = (v) => { const q = Math.min(v, 63 - v) / 17; const t = Math.min(1, q); return t * t * (3 - 2 * t); };
    im.data[(j * 64 + i) * 4 + 3] = 255 * e(i) * e(j);
  }
  x.putImageData(im, 0, 0);
  return new T.CanvasTexture(c);
}
export function edgeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 2;
  const x = c.getContext('2d'), im = x.createImageData(64, 2);
  for (let i = 0; i < 128; i++) im.data[i * 4 + 3] = 255 * Math.pow(1 - (i % 64) / 63, 2.2);
  x.putImageData(im, 0, 0);
  return new T.CanvasTexture(c);
}

// Folhas secas ou florinhas espalhadas pela relva, conforme a estação.
export function litterMesh(kind) {
  const R = rng(kind === 'folhas' ? 5 : 11), p = [], n = [], c = [], q = new T.Color();
  const pal = kind === 'folhas' ? ['#b5532a', '#d08a2c', '#9a4426', '#c9a23a', '#8a5a2c'] : ['#ffffff', '#f7d94c', '#e58fc0', '#b79be8', '#ffffff'];
  for (let i = 0; i < (kind === 'folhas' ? 7 : 4); i++) {
    const x = (R() - 0.5) * 0.7, z = (R() - 0.5) * 0.7, a = R() * 6.28, s = kind === 'folhas' ? 0.05 + R() * 0.045 : 0.03 + R() * 0.015, h = kind === 'folhas' ? 0.03 : 0.1 + R() * 0.09;
    q.set(pal[i % 5]);
    const k = kind === 'folhas' ? 4 : 6;
    for (let j = 1; j < k - 1; j++) for (const m of [0, j + 1, j]) {
      const t = a + (m / k) * 6.283, r = s * (kind === 'folhas' && m % 2 ? 0.55 : 1);
      p.push(x + Math.cos(t) * r, h + (kind === 'folhas' ? Math.sin(t * 2) * 0.012 : 0), z + Math.sin(t) * r); n.push(0, 1, 0); c.push(q.r, q.g, q.b);
    }
  }
  return [p, n, c];
}

// Tufos de relva à volta da câmara, sempre nos mesmos sítios do mundo.
export class Grass {
  constructor(max = 7000, litter) {
    this.max = max;
    const p = [], n = [], c = [], R = rng(8);
    for (let i = 0; i < 6; i++) {
      const a = R() * 6.28, r = R() * 0.13, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.1 + R() * 0.13, w = 0.011 + R() * 0.008, b = R() * 6.28, lx = (R() - 0.5) * 0.12, lz = (R() - 0.5) * 0.12;
      const dx = Math.cos(b) * w, dz = Math.sin(b) * w, t = 0.85 + R() * 0.3;
      p.push(x - dx, 0, z - dz, x + dx, 0, z + dz, x + lx, h, z + lz);
      for (let k = 0; k < 3; k++) { n.push(0, 1, 0); const f = k === 2 ? 1.12 * t : 0.62; c.push(0.225 * f, 0.4 * f, 0.105 * f); }
    }
    if (litter) { p.length = n.length = c.length = 0; const q = litterMesh(litter); p.push(...q[0]); n.push(...q[1]); c.push(...q[2]); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    // ilumina os dois lados como se fosse chão
    m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
    this.mesh = new T.InstancedMesh(g, m, max);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.key = '';
  }
  update(cx, cz, dist, blocked, stamp, on = true, yAt = () => 0, part = 1) {
    this.mesh.visible = on && dist < 62;
    if (!this.mesh.visible) return;
    const R = dist < 26 ? 18 : 34, st = R / 4;
    const X = Math.round(cx / st) * st, Z = Math.round(cz / st) * st, key = [R, X, Z, stamp].join();
    if (key === this.key) return;
    this.key = key;
    const s = Math.sqrt((Math.PI * R * R) / (this.max * 0.96 * part)), a = this.mesh.instanceMatrix.array;
    const h = (i, j, k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
    let n = 0;
    const i0 = Math.floor((X - R) / s), i1 = Math.ceil((X + R) / s), j0 = Math.floor((Z - R) / s), j1 = Math.ceil((Z + R) / s);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const x = (i + h(i, j, 1)) * s, z = (j + h(i, j, 2)) * s, d = Math.hypot(x - X, z - Z);
      if (d > R || n >= this.max || blocked(x, z)) continue;
      const k = (0.6 + h(i, j, 3) * 0.75) * Math.min(1, (R - d) / 5 + 0.15) * (R > 20 ? 1.5 : 1), r = h(i, j, 4) * 6.28, c = Math.cos(r) * k, q = Math.sin(r) * k;
      a.set([c, 0, -q, 0, 0, k, 0, 0, q, 0, c, 0, x, yAt(x, z), z, 1], n * 16);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
