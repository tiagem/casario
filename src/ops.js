// Operações de construção sobre o Store (sem interface nem 3D).
import { wk, fk, parseKey } from './store.js';
import { computeRooms, roomAt, roomSides, outerSides } from './rooms.js';
import { ITEMS, OPENS, FENCES, defOf } from './catalog.js';
import { parseMat } from './materials.js';
import { LH, TH, openEdges, isSolid, isPool, roofHeight, ROOFS } from './house.js';

export const isOutdoor = (m) => { const u = parseMat(m).p.use; return u.includes('x') && !u.includes('f'); };
const mod = (r) => ((r % 360) + 360) % 360;

// ---------------------------------------------------------------- paredes e divisões
// Pinta paredes novas conforme o lado (dentro/fora) e põe chão em divisões acabadas de fechar.
function finishWalls(s, l, keys, mats) {
  const R = computeRooms(s.walls, l);
  const fresh = new Set();
  for (const k of keys) {
    const [, x, z, d] = parseKey(k);
    const w = s.walls.get(k);
    if (!w || !isSolid(w)) continue;
    const ra = roomAt(R, d ? x - 1 : x, d ? z : z - 1), rb = roomAt(R, x, z);
    s.set('walls', k, { ...w, a: ra >= 0 ? mats.inner : mats.outer, b: rb >= 0 ? mats.inner : mats.outer });
    if (ra >= 0) fresh.add(ra);
    if (rb >= 0) fresh.add(rb);
  }
  for (const id of fresh) {
    const cells = R.rooms[id];
    const has = (x, z) => { const f = s.floors.get(fk(l, x, z)); return f && !isOutdoor(f); };
    if (cells.some(([x, z]) => has(x, z))) continue;
    for (const [x, z] of cells) s.set('floors', fk(l, x, z), mats.floor);
  }
  return R;
}

export function addRoom(s, l, x0, z0, x1, z1, mats) {
  const keys = [];
  const put = (k) => {
    if (s.walls.get(k)?.k === 'w') return;
    s.set('walls', k, { k: 'w', a: mats.inner, b: mats.inner });
    keys.push(k);
  };
  for (let x = x0; x < x1; x++) { put(wk(l, x, z0, 0)); put(wk(l, x, z1, 0)); }
  for (let z = z0; z < z1; z++) { put(wk(l, x0, z, 1)); put(wk(l, x1, z, 1)); }
  for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) {
    const f = s.floors.get(fk(l, x, z));
    if (!f || isOutdoor(f)) s.set('floors', fk(l, x, z), mats.floor);
  }
  finishWalls(s, l, keys, mats);
}

export function lineEdges(l, ax, az, bx, bz) {
  const out = [];
  if (Math.abs(bx - ax) >= Math.abs(bz - az)) for (let x = Math.min(ax, bx); x < Math.max(ax, bx); x++) out.push(wk(l, x, az, 0));
  else for (let z = Math.min(az, bz); z < Math.max(az, bz); z++) out.push(wk(l, ax, z, 1));
  return out;
}

export function addWallLine(s, kind, edges, mats) {
  const keys = [];
  for (const k of edges) {
    const old = s.walls.get(k);
    if (kind === 'w' && old?.k === 'w') continue;
    if (old) removeWall(s, k);
    s.set('walls', k, isSolid({ k: kind }) ? { k: kind, a: mats.outer, b: mats.outer } : { k: kind, c: FENCES[kind].c.slice() });
    keys.push(k);
  }
  if (keys.length && isSolid({ k: kind })) finishWalls(s, +keys[0].split(',')[0], keys, mats);
}

export function removeWall(s, k) {
  const l = +k.split(',')[0];
  for (const [id, o] of [...s.opens]) if (o.l === l && openEdges(o).includes(k)) s.set('opens', id, undefined);
  for (const [id, o] of [...s.objs]) if (o.l === l && ITEMS[o.t]?.mount === 'wall' && backWallKey(o) === k) s.set('objs', id, undefined);
  s.set('walls', k, undefined);
}

export function backWallKey(v) {
  const r = ((Math.round(v.r / 90) % 4) + 4) % 4;
  const [bx, bz] = [[0, -1], [-1, 0], [0, 1], [1, 0]][r];
  return bz ? wk(v.l, Math.floor(v.x), Math.round(v.z + bz * 0.15), 0) : wk(v.l, Math.round(v.x + bx * 0.15), Math.floor(v.z), 1);
}

export function removeRoom(s, l, x, z) {
  const R = computeRooms(s.walls, l);
  const id = roomAt(R, x, z);
  if (id < 0) return false;
  for (const [k, side] of roomSides(s.walls, R, l, id)) {
    const [, wx, wz, d] = parseKey(k);
    const other = side === 'b' ? roomAt(R, d ? wx - 1 : wx, d ? wz : wz - 1) : roomAt(R, wx, wz);
    if (other < 0 || other === id) removeWall(s, k);
  }
  const cells = new Set(R.rooms[id].map((c) => c.join()));
  for (const c of cells) s.set('floors', l + ',' + c, undefined);
  for (const [oid, o] of [...s.objs]) if (o.l === l && cells.has(Math.floor(o.x) + ',' + Math.floor(o.z))) s.set('objs', oid, undefined);
  return true;
}

export function paintWall(s, key, side, mat, whole) {
  const [l, x, z, d] = parseKey(key);
  let list = [[key, side]];
  if (whole && s.walls.get(key)?.k === 'w') {
    const R = computeRooms(s.walls, l);
    const id = side === 'a' ? roomAt(R, d ? x - 1 : x, d ? z : z - 1) : roomAt(R, x, z);
    list = id >= 0 ? roomSides(s.walls, R, l, id) : outerSides(s.walls, R, l, key);
  }
  for (const [k, sd] of list) {
    const w = s.walls.get(k);
    if (w && isSolid(w)) s.set('walls', k, { ...w, [sd]: mat });
  }
}

export function fillFloor(s, l, x, z, mat, whole) {
  if (whole) {
    const R = computeRooms(s.walls, l);
    const id = roomAt(R, x, z);
    if (id >= 0) { for (const [cx, cz] of R.rooms[id]) s.set('floors', fk(l, cx, cz), mat); return; }
  }
  s.set('floors', fk(l, x, z), mat);
}

// ---------------------------------------------------------------- vãos
export function openValid(s, o, ignore) {
  const def = OPENS[o.t];
  if (!openEdges(o).every((k) => s.walls.get(k)?.k === 'w')) return false;
  const [a0, a1] = [o.u - def.w / 2, o.u + def.w / 2];
  const y0 = def.hole[0] + (o.y || 0), y1 = def.hole[1] + (o.y || 0);
  for (const [id, q] of s.opens) {
    if (id === ignore || q.l !== o.l || q.d !== o.d || q.p !== o.p) continue;
    const qd = OPENS[q.t];
    if (!qd) continue;
    if (a0 < q.u + qd.w / 2 - 0.01 && a1 > q.u - qd.w / 2 + 0.01 && y0 < qd.hole[1] + (q.y || 0) && y1 > qd.hole[0] + (q.y || 0)) return false;
  }
  return true;
}

export function snapOpen(s, t, l, key, u, free, ignore, base = {}) {
  const [, x, z, d] = parseKey(key);
  const st = free ? 0.05 : 0.5;
  const mk = (q) => ({ ...base, t, l, d, p: d ? x : z, u: Math.round(q * 100) / 100 });
  const c = Math.round(u / st) * st;
  const cand = [c];
  for (let i = 1; i <= 8; i++) cand.push(c + i * 0.25, c - i * 0.25);
  cand.sort((a, b) => Math.abs(a - u) - Math.abs(b - u) + (Math.abs(a - c) - Math.abs(b - c)) * 0.5);
  for (const q of cand) { const o = mk(q); if (openValid(s, o, ignore)) return { v: o, ok: true }; }
  return { v: mk(c), ok: false };
}

export function nearestWall(s, l, x, z, max = 1.2, only) {
  let best = null, bd = max;
  const X = Math.floor(x), Z = Math.floor(z), R = Math.ceil(max) + 1;
  for (let i = X - R; i <= X + R; i++) for (let j = Z - R; j <= Z + R; j++) for (const d of [0, 1]) {
    const k = wk(l, i, j, d), w = s.walls.get(k);
    if (!w || w.k !== 'w' || (only && !only(k))) continue;
    const dx = d ? x - i : x - Math.max(i, Math.min(i + 1, x)), dz = d ? z - Math.max(j, Math.min(j + 1, z)) : z - j;
    const q = Math.hypot(dx, dz);
    if (q < bd) { bd = q; best = { key: k, side: (d ? x - i : z - j) >= 0 ? 'b' : 'a', u: d ? z : x, dist: q }; }
  }
  return best;
}

// ---------------------------------------------------------------- objetos
export const aabb = (def, r) => {
  const a = (r * Math.PI) / 180, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a));
  return [def.s[0] * c + def.s[1] * n, def.s[0] * n + def.s[1] * c];
};

const inside = (o, def, x, z) => {
  const a = (o.r * Math.PI) / 180, dx = x - o.x, dz = z - o.z;
  const lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
  return Math.abs(lx) <= def.s[0] / 2 + 0.01 && Math.abs(lz) <= def.s[1] / 2 + 0.01;
};

export function supportAt(s, l, x, z, ignore) {
  let y = 0;
  for (const [id, o] of s.objs) {
    if (o.l !== l || ignore?.has(id)) continue;
    const def = ITEMS[o.t];
    if (def?.top && !def.mount && inside(o, def, x, z)) y = Math.max(y, (o.y || 0) + def.top);
  }
  return y;
}

// peças pousadas em cima de outra
export function riders(s, id) {
  const o = s.objs.get(id);
  const def = o && ITEMS[o.t];
  if (!def?.top) return [];
  const y = (o.y || 0) + def.top;
  return [...s.objs].filter(([k, q]) => k !== id && q.l === o.l && ITEMS[q.t]?.small && Math.abs((q.y || 0) - y) < 0.06 && inside(o, def, q.x, q.z)).map(([k]) => k);
}

export const ceilingY = (s, l, x, z) => (s.floors.has(fk(l + 1, Math.floor(x), Math.floor(z))) ? LH - 0.2 : LH - 0.03);

// v: {t,l,x,z,r,y}; devolve cópia ajustada à grelha, paredes e apoios
export function snapObj(s, v, o = {}) {
  const def = ITEMS[v.t];
  const { free, ignore = new Set(), fresh, wallHit } = o;
  const q = (n, st) => Math.round(n / st) * st;
  const fix = (n) => Math.round(n * 1000) / 1000;

  if (def.mount === 'wall') {
    const w = wallHit || nearestWall(s, v.l, v.x, v.z, fresh ? 3 : 1.6, o.only);
    if (!w?.key) return { v: { ...v, x: fix(v.x), z: fix(v.z) }, ok: false };
    const [, x, z, d] = parseKey(w.key);
    const side = w.side === 'a' ? -1 : 1;
    const u = q(d ? v.z : v.x, free ? 0.05 : 0.25);
    const uc = Math.max((d ? z : x) - 0.001, Math.min((d ? z : x) + 1.001, u));
    const r = d ? (side > 0 ? 90 : 270) : side > 0 ? 0 : 180;
    const pos = d ? { x: x + side * TH, z: uc } : { x: uc, z: z + side * TH };
    return { v: { ...v, x: fix(pos.x), z: fix(pos.z), r, y: v.y ?? def.y }, ok: true };
  }
  if (def.mount === 'ceil') {
    const st = free ? 0.05 : 0.5;
    const x = fix(q(v.x, st)), z = fix(q(v.z, st));
    return { v: { ...v, x, z, y: ceilingY(s, v.l, x, z) }, ok: true };
  }
  if (def.stairs) {
    const r = mod(Math.round(v.r / 90) * 90);
    const [w, d] = aabb(def, r).map(Math.round);
    return { v: { ...v, r, x: Math.round(v.x - w / 2) + w / 2, z: Math.round(v.z - d / 2) + d / 2, y: 0 }, ok: true };
  }
  if (def.roof) {
    const x = fix(q(v.x, free ? 0.05 : 0.25)), z = fix(q(v.z, free ? 0.05 : 0.25));
    let best = null;
    for (const f of s.roofs.values()) { const h = roofHeight(f, x, z); if (h !== null && (!best || h > best.h)) best = { h, l: f.l }; }
    if (best) return { v: { ...v, x, z, l: best.l, y: fix(best.h - best.l * LH - (def.id === 'solar' ? 0.08 : 0.45)) }, ok: true };
    return { v: { ...v, x, z, y: LH }, ok: true };
  }

  let { x, z, r } = v;
  if (def.bw && fresh && !free) { // roda para encostar as costas à parede mais próxima
    const w = nearestWall(s, v.l, x, z, def.s[1] / 2 + 0.75);
    if (w) { const d = +w.key.split(',')[3]; r = d ? (w.side === 'b' ? 90 : 270) : w.side === 'b' ? 0 : 180; }
  }
  const [aw, ad] = aabb(def, r);
  const square = mod(r) % 90 === 0;
  if (free) { x = q(x, 0.05); z = q(z, 0.05); }
  else if (def.small) { x = q(x, 0.1); z = q(z, 0.1); }
  else if (def.multi || !square) { x = q(x, 0.25); z = q(z, 0.25); }
  else {
    const g = (c, w) => { const n = Math.max(1, Math.ceil(w / 0.5 - 0.15)); return q(c - n * 0.25, 0.5) + n * 0.25; };
    const rx = x, rz = z;
    x = g(x, aw); z = g(z, ad);
    if (def.bw) { // junta lado a lado com vizinhos iguais (balcões, estantes…)
      const lat = mod(r) % 180 === 0;
      let best = 0.3;
      for (const [id, n] of s.objs) {
        const nd = ITEMS[n.t];
        if (n.l !== v.l || ignore.has(id) || !nd?.bw || mod(n.r) !== mod(r)) continue;
        if (Math.abs(lat ? n.z - rz : n.x - rx) > 0.45) continue;
        const gap = (def.s[0] + nd.s[0]) / 2;
        for (const e of [-1, 1]) {
          const c = (lat ? n.x : n.z) + e * gap, dd = Math.abs(c - (lat ? rx : rz));
          if (dd < best) { best = dd; if (lat) x = c; else z = c; }
        }
      }
    }
    // encosta às faces das paredes
    const solid = (px, pz, d) => isSolid(s.walls.get(wk(v.l, px, pz, d)));
    const back = mod(r) / 90;
    const push = (c, half, line, sign, d, isBack) => {
      const e = c + sign * half, face = line - sign * TH, gap = (face - e) * sign;
      if (gap < -0.55 || gap > (isBack ? 0.35 : 0)) return c;
      return face - sign * half;
    };
    for (const sg of [-1, 1]) {
      const lz = Math.round(z + (sg * ad) / 2), lx = Math.round(x + (sg * aw) / 2);
      if (solid(Math.floor(x), lz, 0) && (lz - z) * sg > 0) z = push(z, ad / 2, lz, sg, 0, (sg < 0 && back === 0) || (sg > 0 && back === 2));
      if (solid(lx, Math.floor(z), 1) && (lx - x) * sg > 0) x = push(x, aw / 2, lx, sg, 1, (sg < 0 && back === 1) || (sg > 0 && back === 3));
    }
  }
  const y = def.small ? supportAt(s, v.l, x, z, ignore) : v.y && !fresh ? v.y : 0;
  return { v: { ...v, x: fix(x), z: fix(z), r: mod(r), y: fix(y) }, ok: true };
}

export function removeObj(s, coll, id) {
  if (coll === 'objs') for (const k of riders(s, id)) s.set('objs', k, { ...s.objs.get(k), y: 0 });
  s.set(coll, id, undefined);
}

// Peças de andares que perderam o chão caem para o piso de baixo.
export function gravity(s) {
  const has = (l, x, z) => s.floors.has(fk(l, Math.floor(x), Math.floor(z)));
  for (const [id, o] of [...s.objs]) {
    const d = ITEMS[o.t];
    if (!o.l || !d || d.mount || d.roof || d.stairs || has(o.l, o.x, o.z)) continue;
    let l = o.l - 1;
    while (l > 0 && !has(l, o.x, o.z)) l--;
    s.set('objs', id, { ...o, l, y: 0 });
  }
}

// ---------------------------------------------------------------- telhados
export function newRoof(s, l, t, x0, z0, x1, z1, mats) {
  const w = x1 - x0, d = z1 - z0;
  const span = Math.min(w, d);
  const h = t === 'flat' ? ROOFS.flat.h : Math.round(Math.max(0.6, Math.min(ROOFS[t].h, span * (ROOFS[t].ring ? 0.7 : 0.42))) * 10) / 10;
  return { t, l, x0, z0, x1, z1, dir: w >= d ? 0 : 1, h, o: t === 'flat' ? 0.1 : 0.4, m: mats.roof, g: mats.outer };
}

// Cobre as divisões do piso com telhados: decompõe a planta em retângulos.
export function autoRoof(s, l, t, mats) {
  const R = computeRooms(s.walls, l);
  const free = new Set([...R.cells.keys()].filter((c) => !s.floors.has(l + 1 + ',' + c)));
  const made = [];
  const has = (x, z) => free.has(x + ',' + z);
  let guard = 0;
  while (free.size && guard++ < 40) {
    // maior retângulo ainda por cobrir
    let best = null;
    for (const c of free) {
      const [x, z] = c.split(',').map(Number);
      if (has(x - 1, z) && has(x, z - 1) && has(x - 1, z - 1)) continue;
      let maxW = Infinity;
      for (let dz = 0; has(x, z + dz); dz++) {
        let w = 0;
        while (w < maxW && has(x + w, z + dz)) w++;
        maxW = w;
        const a = w * (dz + 1);
        if (!best || a > best.a) best = { a, x0: x, z0: z, x1: x + w, z1: z + dz + 1 };
      }
    }
    if (!best) break;
    for (let x = best.x0; x < best.x1; x++) for (let z = best.z0; z < best.z1; z++) free.delete(x + ',' + z);
    const id = s.newId();
    s.set('roofs', id, newRoof(s, l, t, best.x0, best.z0, best.x1, best.z1, mats));
    made.push(id);
  }
  return made;
}

export { isPool, defOf };
