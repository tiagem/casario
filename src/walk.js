// Modo visita: andar pela casa na primeira pessoa.
import { LH, FT, TH, isSolid, isPool, stairCells, openEdges } from './house.js';
import { ITEMS, OPENS, FENCES } from './catalog.js';
import { wk, fk } from './store.js';
import { Balls } from './life.js';
import { computeRooms, roomAt } from './rooms.js';

const EYE = 1.6, RAD = 0.24;

export class Walk {
  constructor(world, store) {
    this.w = world;
    this.s = store;
    this.on = false;
    this.stick = { x: 0, y: 0 };
    this.keys = new Set();
    this.balls = new Balls(world);
    this.passable = (k, w, u) => (!isSolid(w) && FENCES[w.k]?.pass) || this.pass?.get(k)?.some(([p, q]) => u > p + 0.16 && u < q - 0.16);
  }

  start() {
    const c = this.w.goal, b = this.w.bounds();
    this.saved = { ...c, level: this.w.level };
    // começa à frente da casa, virado para ela
    let x = c.x, z = c.z;
    if (b) { x = (b.x0 + b.x1) / 2; z = b.z1 + 4; }
    for (const o of this.s.opens.values()) if (o.l === 0 && OPENS[o.t]?.kind === 'porta' && (o.t === 'pentrada' || o.t === 'prustica')) {
      const R = computeRooms(this.s.walls, 0), u = Math.floor(o.u);
      const side = roomAt(R, o.d ? o.p : u, o.d ? u : o.p) >= 0 ? -1 : 1; // lado da rua
      if (o.d) { x = o.p + side * 3.2; z = o.u; } else { x = o.u; z = o.p + side * 3.2; }
      this.yaw = o.d ? (side > 0 ? Math.PI / 2 : -Math.PI / 2) : side > 0 ? 0 : Math.PI;
      break;
    }
    this.yaw ??= 0;
    Object.assign(this, { x, z, y: 0, pitch: -0.04, on: true });
    this._index();
    this.w.walking = true;
    this.w.life.player = { x, y: 0, z, sp: 0 };
    this.balls.start();
    this.w.camera.fov = 68;
    this.w.camera.near = 0.06;
    this.w._offset();
    this.apply();
  }

  stop() {
    this.on = false;
    this.yaw = undefined;
    this.w.walking = false;
    this.w.life.player = null;
    this.balls.stop();
    this.w.camera.fov = 32;
    this.w.camera.near = 0.3;
    Object.assign(this.w.goal, this.saved);
    Object.assign(this.w.cam, this.saved);
    this.w._offset();
    this.w.shadowKey = '';
    this.w.invalidate();
  }

  _index() {
    this.stairs = [...this.s.objs.values()].filter((o) => ITEMS[o.t]?.stairs);
    this.holes = new Map();
    this.pass = new Map(); // aresta -> [[u0,u1]]
    for (const o of this.s.opens.values()) {
      const d = OPENS[o.t];
      if (!d?.pass) continue;
      for (const k of openEdges(o)) (this.pass.get(k) || this.pass.set(k, []).get(k)).push([o.u - d.w / 2, o.u + d.w / 2]);
    }
  }

  hole(l, x, z) {
    if (!this.holes.has(l)) this.holes.set(l, stairCells(this.s.objs, l - 1));
    return this.holes.get(l).has(x + ',' + z);
  }

  // altura do chão mais alto ao alcance do passo
  ground(x, z, y) {
    let best = Math.max(this.w.terrain.at(x, z), this.w.lakes ? -1.25 : -9);
    const cx = Math.floor(x), cz = Math.floor(z);
    const max = this.s.maxLevel();
    if (isPool(this.s.floors.get(fk(0, cx, cz)))) best = -0.9;
    const can = (h) => { if (h <= y + 0.45 && h > best) best = h; };
    const base = this.w.terrain.at(x, z);
    for (let l = 0; l <= max; l++) {
      const f = this.s.floors.get(fk(l, cx, cz));
      if (f && !isPool(f) && !(l && this.hole(l, cx, cz))) can(l * LH + FT + (l ? 0 : base));
    }
    for (const o of this.stairs) {
      const d = ITEMS[o.t], a = (o.r * Math.PI) / 180, dx = x - o.x, dz = z - o.z;
      const lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
      if (Math.abs(lx) > d.s[0] / 2 || Math.abs(lz) > d.s[1] / 2) continue;
      let t;
      if (d.stairs === 'reta') t = (d.s[1] / 2 - lz) / d.s[1];
      else {
        const g = Math.atan2(lx, lz); // 0 = frente (+Z)
        t = (((-g / (2 * Math.PI)) % 1) + 1) % 1;
        t = Math.min(1, t * (360 / 345));
        if (Math.hypot(lx, lz) > 1.02) continue;
      }
      can(o.l * LH + t * (LH + FT));
    }
    return best;
  }

  blocked(x, z) {
    const l = Math.max(0, Math.floor((this.y + 0.5) / LH));
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const d of [0, 1]) {
      const k = wk(l, i, j, d), w = this.s.walls.get(k);
      if (!w || (!isSolid(w) && FENCES[w.k]?.pass)) continue;
      const R = RAD + (isSolid(w) ? TH : 0.03);
      const u = d ? z : x, v = d ? x - i : z - j, a = d ? j : i;
      if (Math.abs(v) >= R || u < a - R || u > a + 1 + R) continue;
      const ps = this.pass.get(k);
      if (ps?.some(([p, q]) => u > p + 0.16 && u < q - 0.16)) continue;
      return true;
    }
    return false;
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0052;
    this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.0045));
    this.apply();
  }

  tick(dt) {
    if (!this.on) return;
    const k = this.keys;
    let mx = this.stick.x + (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    let mz = this.stick.y + (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    const pl = this.w.life.player;
    pl.sp = Math.min(1, m) * 3;
    Object.assign(pl, { x: this.x, y: this.y, z: this.z });
    this.balls.tick(dt, pl, this);
    const g = this.ground(this.x, this.z, this.y);
    const dy = g - this.y;
    if (m < 0.05 && Math.abs(dy) < 0.002) return;
    const sp = 3 * dt, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const vx = (mx * c + mz * s) * sp, vz = (-mx * s + mz * c) * sp;
    if (!this.blocked(this.x + vx, this.z)) this.x += vx;
    if (!this.blocked(this.x, this.z + vz)) this.z += vz;
    this.y += dy * Math.min(1, dt * (dy > 0 ? 14 : 9));
    this.apply();
  }

  apply() {
    const w = this.w, cam = w.camera;
    cam.position.set(this.x, this.y + EYE, this.z);
    cam.rotation.order = 'YXZ';
    cam.rotation.set(this.pitch, this.yaw, 0);
    Object.assign(w.cam, { x: this.x, y: Math.max(0, this.y), z: this.z });
    Object.assign(w.goal, { x: this.x, y: Math.max(0, this.y), z: this.z });
    w.invalidate();
  }
}
