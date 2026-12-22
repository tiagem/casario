// Deteção de divisões: que quadrados estão fechados por paredes.
import { wk, parseKey } from './store.js';

const MAX_AREA = 1_500_000;

const isWall = (w) => !!w && w.k === 'w';

export function levelWalls(walls, l) {
  const out = [];
  const pre = l + ',';
  for (const [k, v] of walls) if (k.startsWith(pre) && isWall(v)) out.push(parseKey(k));
  return out;
}

// Agrupa paredes ligadas entre si (só necessário quando há casas muito afastadas).
function clusters(edges) {
  const byNode = new Map();
  const ends = ([, x, z, d]) => [x + ',' + z, d ? x + ',' + (z + 1) : x + 1 + ',' + z];
  edges.forEach((e, i) => {
    for (const n of ends(e)) byNode.has(n) ? byNode.get(n).push(i) : byNode.set(n, [i]);
  });
  const seen = new Uint8Array(edges.length);
  const out = [];
  for (let i = 0; i < edges.length; i++) {
    if (seen[i]) continue;
    seen[i] = 1;
    const stack = [i];
    const group = [];
    while (stack.length) {
      const e = edges[stack.pop()];
      group.push(e);
      for (const n of ends(e)) for (const j of byNode.get(n)) if (!seen[j]) (seen[j] = 1), stack.push(j);
    }
    out.push(group);
  }
  return out;
}

export function computeRooms(walls, l) {
  const cells = new Map(); // "x,z" -> índice da divisão
  const rooms = [];
  const edges = levelWalls(walls, l);
  if (edges.length < 4) return { cells, rooms };

  const fill = (group) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [, x, z, d] of group) {
      x0 = Math.min(x0, x); z0 = Math.min(z0, z);
      x1 = Math.max(x1, d ? x : x + 1); z1 = Math.max(z1, d ? z + 1 : z);
    }
    x0--; z0--;
    const W = x1 - x0 + 1;
    const H = z1 - z0 + 1;
    if (W * H > MAX_AREA) return false;
    const lab = new Int32Array(W * H).fill(-2);
    const flood = (sx, sz, id) => {
      const stack = [sx + sz * W];
      const list = [];
      lab[stack[0]] = id;
      while (stack.length) {
        const c = stack.pop();
        const cx = c % W;
        const cz = (c - cx) / W;
        const x = cx + x0;
        const z = cz + z0;
        list.push([x, z]);
        const go = (n, key) => {
          if (lab[n] === -2 && !isWall(walls.get(key))) (lab[n] = id), stack.push(n);
        };
        if (cx > 0) go(c - 1, wk(l, x, z, 1));
        if (cx < W - 1) go(c + 1, wk(l, x + 1, z, 1));
        if (cz > 0) go(c - W, wk(l, x, z, 0));
        if (cz < H - 1) go(c + W, wk(l, x, z + 1, 0));
      }
      return list;
    };
    flood(0, 0, -1);
    for (let cz = 0; cz < H; cz++) {
      for (let cx = 0; cx < W; cx++) {
        if (lab[cx + cz * W] !== -2) continue;
        const list = flood(cx, cz, rooms.length);
        const id = rooms.length;
        rooms.push(list);
        for (const [x, z] of list) cells.set(x + ',' + z, id);
      }
    }
    return true;
  };

  if (!fill(edges)) for (const g of clusters(edges)) if (g.length >= 4) fill(g);
  return { cells, rooms };
}

export const roomAt = (R, x, z) => {
  const r = R.cells.get(x + ',' + z);
  return r === undefined ? -1 : r;
};

// Lados de parede que dão para uma divisão: [chave, 'a'|'b']
export function roomSides(walls, R, l, id) {
  const out = [];
  for (const [x, z] of R.rooms[id] || []) {
    if (isWall(walls.get(wk(l, x, z, 0)))) out.push([wk(l, x, z, 0), 'b']);
    if (isWall(walls.get(wk(l, x, z + 1, 0)))) out.push([wk(l, x, z + 1, 0), 'a']);
    if (isWall(walls.get(wk(l, x, z, 1)))) out.push([wk(l, x, z, 1), 'b']);
    if (isWall(walls.get(wk(l, x + 1, z, 1)))) out.push([wk(l, x + 1, z, 1), 'a']);
  }
  return out;
}

// Lados exteriores de todas as paredes ligadas à parede indicada.
export function outerSides(walls, R, l, key) {
  const edges = levelWalls(walls, l);
  const group = clusters(edges).find((g) => g.some((e) => e.join(',') === key)) || [];
  const out = [];
  for (const [, x, z, d] of group) {
    const k = wk(l, x, z, d);
    if (roomAt(R, d ? x - 1 : x, d ? z : z - 1) < 0) out.push([k, 'a']);
    if (roomAt(R, x, z) < 0) out.push([k, 'b']);
  }
  return out;
}
