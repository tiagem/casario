// Tudo o que mexe: animais, máquinas, portas, fogo, água, fumo e a gravidade.
import * as T from '../vendor/three.min.js';
import { LH, FT, TH, isSolid, isPool } from './house.js';
import { ITEMS, OPENS, FENCES, rigOf } from './catalog.js';
import { LAKE } from './terrain.js';
import { wk, fk } from './store.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// parede ou vedação no caminho?
export function wallHit(s, l, x, z, r, open) {
  const cx = Math.floor(x), cz = Math.floor(z);
  for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const d of [0, 1]) {
    const k = wk(l, i, j, d), w = s.walls.get(k);
    if (!w || open?.(k, w, d ? z : x)) continue;
    const R = r + (isSolid(w) ? TH : 0.03), u = d ? z : x, v = d ? x - i : z - j, a = d ? j : i;
    if (Math.abs(v) < R && u > a - R && u < a + 1 + R) return { d, v };
  }
  return null;
}

// ---------------------------------------------------------------- partículas com gravidade (tudo na placa gráfica)
const FX = { fogo: 0, fumo: 1, vapor: 2, jato: 3, faisca: 4, bolhas: 5, po: 6 };
class Particles {
  constructor(max = 1800) {
    this.max = max;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.o = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); // origem, tipo
    this.s = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4); // sementes, escala
    g.setAttribute('org', this.o);
    g.setAttribute('sd', this.s);
    this.u = { t: { value: 0 }, r: { value: new T.Vector3() }, up: { value: new T.Vector3() }, lum: { value: new T.Color(1, 1, 1) } };
    const m = new T.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: T.NormalBlending, side: T.DoubleSide, premultipliedAlpha: true,
      vertexShader: `attribute vec4 org, sd; uniform float t; uniform vec3 r, up, lum; varying vec2 q; varying vec4 c; varying float k;
        void main(){ q = position.xy; k = org.w; float a = sd.y * 6.2832, L, S = sd.w; vec3 p = org.xyz; float sz; vec2 dir = vec2(cos(a), sin(a));
          if (k < .5) { L = fract(t * (1.3 + sd.z * .7) + sd.x); p += vec3(dir.x * .13 * (1. - L * .8), L * .62, dir.y * .13 * (1. - L * .8)) * S; p.x += sin(t * 9. + a) * .02 * S * L; sz = (.11 - L * .09) * S; float f = smoothstep(0., .12, L) * (1. - L); c = vec4(mix(vec3(6., 2.6, .5), vec3(3.2, .55, .06), L) * f, 0.); }
          else if (k < 1.5) { L = fract(t * .13 + sd.x); p += vec3(dir.x * .1 + L * L * 1.5, L * 3.1, dir.y * .1 + L * .5 + sin(t * .7 + a) * .15 * L) * S; sz = (.12 + L * .62) * S; float al = .34 * smoothstep(0., .1, L) * (1. - L); c = vec4(lum * .55 * al, al); }
          else if (k < 2.5) { L = fract(t * .34 + sd.x); p += vec3(dir.x * .55 * sd.z + sin(t + a) * .06, L * .85, dir.y * .55 * sd.z) * S; sz = (.1 + L * .3) * S; float al = .2 * smoothstep(0., .2, L) * (1. - L); c = vec4(lum * al, al); }
          else if (k < 3.5) { float T0 = .95; L = fract(t / T0 + sd.x); float y = L * T0; vec3 v = vec3(dir.x * (.45 + sd.z * .3), 2.9 + sd.z * .45, dir.y * (.45 + sd.z * .3)) * sqrt(S); p += v * y + vec3(0., -4.9, 0.) * y * y; sz = .028 * S * (1. + L * .5); float al = .75 * smoothstep(1., .85, L); c = vec4(lum * vec3(.85, .97, 1.05) * al, al * .75); }
          else if (k < 4.5) { float T0 = 1.5; L = fract(t / T0 * (.7 + sd.z * .5) + sd.x); float y = L * T0; p += vec3(dir.x * .42 * sd.z, 1.7 + sd.y * .7, dir.y * .42 * sd.z) * y * S + vec3(sin(t * 5. + a) * .05, -.62 * y * y, 0.); sz = .011 * S; float f = (1. - L) * step(.35, fract(sd.x * 7.3 + floor(t / T0 + sd.x) * .37)); c = vec4(vec3(7., 2.6, .4) * f, 0.); }
          else if (k < 5.5) { L = fract(t * 1.1 + sd.x); p += vec3(dir.x * .5 * sd.z, sin(L * 3.14) * .035, dir.y * .5 * sd.z) * S; sz = .03 * sin(L * 3.14) * S; c = vec4(lum * .85, .8) * .8; }
          else { L = fract(t * .8 + sd.x); sz = .1; c = vec4(0.); }
          gl_Position = projectionMatrix * viewMatrix * vec4(p + (r * position.x + up * position.y) * sz, 1.); }`,
      fragmentShader: `varying vec2 q; varying vec4 c; varying float k; void main(){ float d = dot(q, q); if (d > 1.) discard; float a = k > .5 && k < 2.5 ? pow(1. - d, 1.6) : k < .5 ? pow(1. - d, 1.3) : smoothstep(1., .4, d); gl_FragColor = c * a;
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new T.InstancedMesh(g, m, max);
    const id = new T.Matrix4();
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, id);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.raycast = () => {};
  }
  set(list) { // [tipo, x, y, z, n, escala]
    let n = 0;
    for (const [k, x, y, z, m, s] of list) for (let i = 0; i < m && n < this.max; i++, n++) { this.o.setXYZW(n, x, y, z, FX[k]); this.s.setXYZW(n, Math.random(), Math.random(), Math.random(), s); }
    this.o.needsUpdate = this.s.needsUpdate = true;
    this.mesh.count = n;
  }
  tick(cam, lum) { this.u.t.value = (performance.now() / 1000) % 1000; this.u.r.value.setFromMatrixColumn(cam.matrixWorld, 0); this.u.up.value.setFromMatrixColumn(cam.matrixWorld, 1); this.u.lum.value.copy(lum); }
}

// ---------------------------------------------------------------- mundo vivo
export class Life {
  constructor(world) {
    this.w = world;
    this.s = world.store;
    this.actors = new Map(); // "coll:id" -> ator
    this.root = new T.Group();
    this.fx = new Particles();
    world.scene.add(this.root, this.fx.mesh);
    this.drops = new Map(); // "coll:id" -> queda em curso
    this.last = new Map();
    this.on = true;
    this.player = null;
  }

  get busy() { return this.on && (this.actors.size > 0 || this.fx.mesh.count > 0 || this.drops.size > 0); }

  rigged(coll, v) {
    if (!this.on) return false;
    const d = coll === 'opens' ? OPENS[v.t] : ITEMS[v.t];
    return coll === 'opens' ? this.w.walking && d?.pass : !!d?.rig;
  }

  // chamado quando um piso muda: cria, atualiza ou tira atores
  level(l, want) {
    for (const [k, a] of this.actors) if (a.l === l && !want.has(k)) { this.root.remove(a.g); this.actors.delete(k); }
    for (const [k, q] of want) {
      const sig = JSON.stringify([q.v, q.colors, q.out]);
      let a = this.actors.get(k);
      if (a && a.sig === sig) { a.g.visible = q.visible; continue; }
      if (a) this.root.remove(a.g);
      const old = a;
      a = this._make(k, q);
      a.sig = sig;
      if (old && old.st && a.st && old.v.x === q.v.x && old.v.z === q.v.z) Object.assign(a.st, old.st);
      this.actors.set(k, a);
      this.root.add(a.g);
    }
  }

  _make(key, { coll, id, v, def, colors, out, visible, l }) {
    const R = rigOf(def, colors), g = new T.Group(), mats = this.w.mats, limbs = [];
    const mesh = (geo, parent) => { for (const lay of ['o', 'g', 'e']) if (geo[lay]) { const m = new T.Mesh(geo[lay], lay === 'o' && out ? mats.out : mats[lay]); m.castShadow = m.receiveShadow = lay === 'o'; if (lay === 'g') m.renderOrder = 2; m.userData = { kind: 'actor', coll, id, l }; parent.add(m); } };
    mesh(R.body, g);
    for (const L of R.limbs) { const p = new T.Group(), q = new T.Group(); p.position.set(...L.p); q.position.set(-L.p[0], -L.p[1], -L.p[2]); p.add(q); mesh(L.geo, q); g.add(p); limbs.push({ ...L, node: p }); }
    const P = this.w.place(coll, v);
    g.position.set(P.x, P.y, P.z);
    g.rotation.y = (P.r * Math.PI) / 180;
    g.visible = visible;
    const a = { g, limbs, v, def, coll, id, l, base: { ...P }, t0: Math.random() * 50, ang: 0 };
    if (def.walk) a.st = { x: P.x, z: P.z, y: P.y, yaw: g.rotation.y, mode: 'para', t: rnd(0.5, 4), ph: Math.random() * 6 };
    return a;
  }

  floorY(l, x, z, swim) {
    const f = this.s.floors.get(fk(l, Math.floor(x), Math.floor(z)));
    if (l) return f ? l * LH + FT : null;
    if (isPool(f)) return swim ? -0.16 : null;
    const h = this.w.terrain.at(x, z);
    if (this.w.lakes && h < LAKE - 0.02) return swim ? LAKE - 0.04 : null;
    return h + (f ? FT : 0);
  }

  tick(dt) {
    const w = this.w, now = performance.now() / 1000;
    if (!this.on) return;
    this._drops(dt);
    if (!this.actors.size && !this.fx.mesh.count) return;
    this.fx.tick(w.camera, w.ambient);
    const night = w.now.star > 0.5;
    for (const a of this.actors.values()) {
      if (!a.g.visible) continue;
      if (a.def.walk) this._animal(a, dt, now, night);
      for (const L of a.limbs) this._limb(a, L, dt, now);
    }
  }

  _limb(a, L, dt, now) {
    const n = L.node, t = now + a.t0;
    switch (L.t) {
      case 'spin': n.rotation[L.ax || 'y'] += (L.v || 1) * dt * (L.wind ? 0.5 + this.w.wind * 0.7 : 1); break;
      case 'swing': n.rotation[L.ax || 'x'] = Math.sin(t * (L.v || 1.6) + (L.ph || 0)) * (L.a || 0.3) * (L.wind ? this.w.wind : 1); break;
      case 'bob': n.position.y = L.p[1] + Math.sin(t * (L.v || 1.5) + (L.ph || 0)) * (L.a || 0.1); break;
      case 'breath': n.scale.setScalar(1 + Math.sin(t * 1.7) * 0.022); break;
      case 'hour': case 'minute': { const d = new Date(), m = d.getMinutes() + d.getSeconds() / 60; n.rotation.z = -(L.t === 'hour' ? ((d.getHours() % 12) + m / 60) / 12 : m / 60) * 6.28319; break; }
      case 'leg': { const s = a.st; n.rotation.x = s.sp > 0.02 ? Math.sin(s.ph + L.ph) * Math.min(0.62, 0.25 + s.sp * 0.4) : n.rotation.x * 0.85; break; }
      case 'head': { const s = a.st, g = s.mode === 'come' ? 0.75 + Math.sin(t * 5) * 0.08 : s.sp > 0.02 ? Math.sin(s.ph * 2) * 0.05 : Math.sin(t * 0.8) * 0.06; n.rotation.x += (g * (L.k ?? 1) - n.rotation.x) * Math.min(1, dt * 5); n.rotation.y = s.mode === 'para' ? Math.sin(t * 0.5) * 0.35 : 0; break; }
      case 'tail': n.rotation[L.ax || 'y'] = Math.sin(t * (a.happy ? 15 : L.v || 3)) * (L.a || 0.4); break;
      case 'wing': n.rotation.z = (a.st.mode === 'asas' ? Math.sin(t * 26) * 0.9 : 0) * (L.k || 1); break;
      case 'door': {
        let goal = 0;
        if (this.player) { const d = Math.hypot(this.player.x - a.base.x, this.player.z - a.base.z); goal = d < 1.9 && Math.abs(this.player.y - a.base.y) < 2 ? 1 : 0; }
        a.ang += (goal - a.ang) * Math.min(1, dt * (goal ? 5 : 2.4));
        n.rotation.y = (L.a * Math.PI * a.ang) / 180;
        if (L.slide) n.position.x = L.p[0] + L.slide * a.ang;
        break;
      }
    }
  }

  _animal(a, dt, now, night) {
    const s = a.st, d = a.def, P = this.player, sp0 = d.walk;
    s.t -= dt;
    let goalSp = 0;
    a.happy = false;
    // o cão segue quem o visita
    if (d.follow && P && Math.hypot(P.x - s.x, P.z - s.z) < 9 && Math.abs(P.y - s.y) < 1.6) {
      const dist = Math.hypot(P.x - s.x, P.z - s.z);
      a.happy = true;
      s.tx = P.x; s.tz = P.z;
      s.mode = dist > 1.35 ? 'anda' : 'para';
      goalSp = dist > 1.35 ? Math.min(3.2, sp0 + dist * 0.35) : 0;
      if (s.mode === 'para') { const y = Math.atan2(P.x - s.x, P.z - s.z); s.yaw += wrap(y - s.yaw) * Math.min(1, dt * 4); }
    } else if (s.t < 0) {
      const r = Math.random();
      if (s.mode !== 'anda' && r < (night ? 0.25 : 0.7)) {
        const t = Math.random() * 6.283, R = rnd(0.6, d.range || 3.2);
        s.tx = a.base.x + Math.cos(t) * R; s.tz = a.base.z + Math.sin(t) * R;
        s.mode = 'anda'; s.t = rnd(3, 8);
      } else { s.mode = d.graze && r > 0.35 && !night ? 'come' : d.wings && r > 0.86 ? 'asas' : 'para'; s.t = s.mode === 'asas' ? 0.8 : rnd(2, night ? 12 : 6); }
    } else if (s.mode === 'anda') goalSp = sp0;
    if (s.mode === 'anda') {
      const dx = s.tx - s.x, dz = s.tz - s.z, dist = Math.hypot(dx, dz);
      if (dist < 0.18) { s.mode = d.graze ? 'come' : 'para'; s.t = rnd(2, 6); goalSp = 0; } else {
        const turn = wrap(Math.atan2(dx, dz) - s.yaw);
        s.yaw += Math.max(-1, Math.min(1, turn * 3)) * dt * (d.turn || 2.6);
        goalSp *= Math.max(0.1, 1 - Math.abs(turn) * 0.75);
      }
    }
    s.sp = (s.sp || 0) + (goalSp - (s.sp || 0)) * Math.min(1, dt * 5);
    if (s.sp > 0.01) {
      const nx = s.x + Math.sin(s.yaw) * s.sp * dt, nz = s.z + Math.cos(s.yaw) * s.sp * dt, y = this.floorY(a.l, nx, nz, d.swim);
      const pass = (k, w, u) => (!isSolid(w) && FENCES[w.k]?.pass) || this.w.doorAt?.(k, u);
      if (y === null || Math.abs(y - s.y) > 0.7 || wallHit(this.s, a.l, nx + Math.sin(s.yaw) * (d.nose || 0.2), nz + Math.cos(s.yaw) * (d.nose || 0.2), 0.12, pass)) { s.mode = 'para'; s.t = rnd(0.3, 1.2); s.sp = 0; s.tx = a.base.x; s.tz = a.base.z; s.yaw += rnd(0.6, 1.6); } else { s.x = nx; s.z = nz; s.y += (y - s.y) * Math.min(1, dt * 10); s.ph += (s.sp * dt * 6.2) / (d.stride || 0.6); }
    } else { const y = this.floorY(a.l, s.x, s.z, d.swim); if (y !== null) s.y += (y - s.y) * Math.min(1, dt * 8); }
    const hop = d.hop ? Math.abs(Math.sin(s.ph)) * d.hop * Math.min(1, s.sp * 3) : 0;
    a.g.position.set(s.x, s.y + hop + (s.mode === 'asas' ? Math.abs(Math.sin(now * 9)) * 0.12 : 0), s.z);
    a.g.rotation.y = s.yaw;
  }

  // ---------------------------------------------------------------- gravidade
  // Compara a altura de cada peça com a anterior: se o apoio desapareceu, cai.
  settle() {
    const next = new Map();
    for (const [id, v] of this.s.objs) {
      const def = ITEMS[v.t];
      if (!def || def.mount || def.roof || def.stairs) continue;
      const y = this.w.place('objs', v).y, k = 'objs:' + id, o = this.last.get(k);
      next.set(k, [v.x, v.z, y]);
      if (this.on && o && o[0] === v.x && o[1] === v.z && o[2] - y > 0.12 && !this.s.tx) this.drop(k, o[2] - y);
    }
    this.last = next;
  }
  drop(key, h) {
    const [coll, id] = key.split(':'), v = this.s[coll].get(id);
    if (!v || !this.on) return;
    const def = ITEMS[v.t];
    this.drops.set(key, { h, v: 0, id, coll, soft: def?.soft || def?.cat === 'arvores' ? 0.12 : def?.ball ? 0.62 : 0.3 });
    this.w.liftKey(key, h);
  }
  _drops(dt) {
    for (const [k, d] of this.drops) {
      if (!this.s[d.coll].has(d.id)) { this.drops.delete(k); continue; }
      d.v += 9.8 * dt;
      d.h -= d.v * dt;
      if (d.h <= 0) {
        d.h = 0;
        if (d.v > 0.75) { d.v = -d.v * d.soft; if (!d.told) { d.told = 1; this.onland?.(Math.min(1, -d.v)); } } else { this.drops.delete(k); this.w.liftKey(k, 0, true); continue; }
      }
      this.w.liftKey(k, d.h);
    }
  }

  // ---------------------------------------------------------------- fontes de partículas
  emitters() {
    const L = [], w = this.w, few = w.quality === 'maximo' ? 1 : 0.6;
    if (this.on) for (const v of this.s.objs.values()) {
      const def = ITEMS[v.t];
      if (!def?.fx || v.l > w.maxShown || (def.roof && !w.roofsShown)) continue;
      const P = w.place('objs', v), a = (P.r * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
      for (const [k, x, y, z, m, s = 1] of def.fx) L.push([k, P.x + x * c + z * n, P.y + y, P.z - x * n + z * c, Math.max(3, Math.round(m * few)), s]);
    }
    this.fx.set(L);
  }
}

// ---------------------------------------------------------------- bolas para chutar durante a visita
export class Balls {
  constructor(world) { this.w = world; this.list = []; }
  start() {
    this.list = [];
    for (const [id, v] of this.w.store.objs) {
      const def = ITEMS[v.t];
      if (!def?.ball) continue;
      const P = this.w.place('objs', v), g = this.w.meshOf(def, v.c), hold = new T.Group();
      for (const m of [...g.children]) m.position.y = -def.ball;
      hold.add(g);
      hold.position.set(P.x, P.y + def.ball, P.z);
      this.w.scene.add(hold);
      this.list.push({ id, r: def.ball, g: hold, v: new T.Vector3(), l: v.l });
    }
    this.w.setHidden(this.list.map((b) => 'objs:' + b.id));
  }
  stop() { for (const b of this.list) this.w.scene.remove(b.g); this.list = []; this.w.setHidden([]); }
  tick(dt, P, walk) {
    const q = new T.Quaternion(), ax = new T.Vector3();
    for (const b of this.list) {
      const p = b.g.position, dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz), R = b.r + 0.3;
      if (d < R && Math.abs(p.y - b.r - P.y) < 1) { const k = 2.2 + P.sp * 1.7; b.v.x = (dx / (d || 1)) * k; b.v.z = (dz / (d || 1)) * k; b.v.y = Math.max(b.v.y, 1.5 + P.sp * 0.7); p.x = P.x + (dx / (d || 1)) * R; p.z = P.z + (dz / (d || 1)) * R; this.onkick?.(); }
      b.v.y -= 9.8 * dt;
      const l = Math.max(0, Math.floor((p.y - b.r + 0.4) / LH));
      for (const c of ['x', 'z']) { const n = { x: p.x, z: p.z }; n[c] += b.v[c] * dt; if (wallHit(this.w.store, l, n.x, n.z, b.r, walk.passable)) b.v[c] *= -0.62; else p[c] = n[c]; }
      p.y += b.v.y * dt;
      const g = walk.ground(p.x, p.z, p.y - b.r + 0.15) + b.r;
      if (p.y < g) {
        p.y = g;
        b.v.y = b.v.y < -0.9 ? -b.v.y * 0.6 : 0;
        const e = 0.15, sx = this.w.terrain.at(p.x - e, p.z) - this.w.terrain.at(p.x + e, p.z), sz = this.w.terrain.at(p.x, p.z - e) - this.w.terrain.at(p.x, p.z + e);
        if (l === 0) { b.v.x += (sx / (2 * e)) * 6 * dt; b.v.z += (sz / (2 * e)) * 6 * dt; } // rola encosta abaixo
        const f = Math.exp(-dt * 0.75); b.v.x *= f; b.v.z *= f;
      }
      const s = Math.hypot(b.v.x, b.v.z);
      if (s > 0.02) { ax.set(b.v.z, 0, -b.v.x).normalize(); b.g.quaternion.premultiply(q.setFromAxisAngle(ax, (s * dt) / b.r)); this.w.need = true; }
    }
  }
}
