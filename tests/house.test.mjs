import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, wk, fk } from '../src/store.js';
import { computeRooms, roomAt } from '../src/rooms.js';
import * as ops from '../src/ops.js';
import { buildWalls, buildFloors, buildRoof, ROOFS, LH } from '../src/house.js';
import { ITEMS, OPENS, FENCES, geometryOf } from '../src/catalog.js';
import '../src/catalog2.js';
import { Terrain } from '../src/terrain.js';
import { buildSample } from '../src/sample.js';

const M = { inner: 'liso:#ffffff', outer: 'estuque:#eeeeee', floor: 'soalho:#c08c57', roof: 'telha:#c8623c' };
const room = (s, ...r) => s.run(() => ops.addRoom(s, 0, ...r, M));
const finite = (g, id) => { for (const a of ['position', 'normal']) for (const v of g.attributes[a].array) if (!Number.isFinite(v)) assert.fail('valor inválido em ' + id); };

test('undo e redo repõem o estado exato', () => {
  const s = new Store();
  room(s, 0, 0, 4, 3);
  const a = JSON.stringify(s.toJSON());
  s.run(() => ops.removeRoom(s, 0, 1, 1));
  assert.equal(s.walls.size, 0);
  s.undo();
  assert.deepEqual(JSON.parse(a), s.toJSON());
  s.undo();
  assert.ok(s.empty);
  s.redo();
  assert.equal(s.walls.size, 14);
});

test('divisões vizinhas partilham a parede e são detetadas em separado', () => {
  const s = new Store();
  room(s, 0, 0, 4, 3);
  room(s, 4, 0, 7, 3);
  const R = computeRooms(s.walls, 0);
  assert.equal(R.rooms.length, 2);
  assert.notEqual(roomAt(R, 1, 1), roomAt(R, 5, 1));
  assert.equal(roomAt(R, -1, 0), -1);
  const shared = s.walls.get(wk(0, 4, 1, 1));
  assert.equal(shared.a, M.inner);
  const out = s.walls.get(wk(0, 0, 0, 0));
  assert.equal(out.a, M.outer);
  assert.equal(out.b, M.inner);
});

test('fechar uma divisão com paredes soltas põe chão', () => {
  const s = new Store();
  for (const l of [[0, 0, 3, 0], [3, 0, 3, 3], [3, 3, 0, 3]]) s.run(() => ops.addWallLine(s, 'w', ops.lineEdges(0, ...l), M));
  assert.equal(s.floors.size, 0);
  s.run(() => ops.addWallLine(s, 'w', ops.lineEdges(0, 0, 3, 0, 0), M));
  assert.equal(s.floors.size, 9);
});

test('casas muito afastadas continuam a ter divisões', () => {
  const s = new Store();
  room(s, 0, 0, 3, 3);
  room(s, 90000, 90000, 90003, 90004);
  const R = computeRooms(s.walls, 0);
  assert.equal(R.rooms.length, 2);
});

test('apagar uma divisão mantém a parede partilhada', () => {
  const s = new Store();
  room(s, 0, 0, 4, 3);
  room(s, 4, 0, 7, 3);
  s.run(() => ops.removeRoom(s, 0, 5, 1));
  assert.equal(computeRooms(s.walls, 0).rooms.length, 1);
  assert.ok(s.walls.has(wk(0, 4, 1, 1)));
});

test('vãos precisam de parede e não se sobrepõem', () => {
  const s = new Store();
  room(s, 0, 0, 4, 3);
  const a = ops.snapOpen(s, 'pdupla', 0, wk(0, 1, 0, 0), 1.6, false, null, { y: 0 });
  assert.ok(a.ok);
  s.set('opens', '1', a.v);
  assert.equal(ops.openValid(s, { ...a.v }), false);
  assert.equal(ops.openValid(s, { t: 'pcorrer', l: 0, d: 0, p: 0, u: 0.5, y: 0 }), false);
  s.run(() => ops.removeWall(s, wk(0, 1, 0, 0)));
  assert.equal(s.opens.size, 0);
});

test('móveis encostam à parede e juntam-se uns aos outros', () => {
  const s = new Store();
  room(s, 0, 0, 6, 4);
  const a = ops.snapObj(s, { t: 'balcao', l: 0, x: 2.1, z: 0.5, r: 180, y: 0 }, { fresh: true }).v;
  assert.equal(a.r, 0);
  assert.ok(Math.abs(a.z - 0.315 - 0.08) < 0.002, 'costas na face da parede: ' + a.z);
  s.set('objs', '1', a);
  const b = ops.snapObj(s, { t: 'balcao', l: 0, x: a.x + 0.7, z: 0.4, r: 0, y: 0 }, { fresh: true }).v;
  assert.ok(Math.abs(b.x - a.x - 0.6) < 0.002);
});

test('peças pequenas pousam nas mesas e acompanham-nas', () => {
  const s = new Store();
  s.set('objs', '1', { t: 'mesajantar', l: 0, x: 0, z: 0, r: 0, y: 0 });
  const v = ops.snapObj(s, { t: 'jarra', l: 0, x: 0.3, z: 0.1, r: 0, y: 0 }).v;
  assert.equal(v.y, 0.75);
  s.set('objs', '2', v);
  assert.deepEqual(ops.riders(s, '1'), ['2']);
});

test('telhado automático cobre plantas em L', () => {
  const s = new Store();
  room(s, 0, 0, 8, 4);
  room(s, 0, 4, 4, 9);
  let ids;
  s.run(() => { ids = ops.autoRoof(s, 0, 'gable', M); });
  assert.equal(ids.length, 2);
  const area = [...s.roofs.values()].reduce((a, r) => a + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
  assert.equal(area, 32 + 20);
});

test('todo o catálogo gera geometria válida', () => {
  for (const d of [...Object.values(ITEMS), ...Object.values(OPENS), ...Object.values(FENCES)]) for (const open of [false, true]) {
    const g = geometryOf(d, null, open);
    assert.ok(g.o || g.g || g.e, d.id);
    let top = 0;
    for (const k of ['o', 'g', 'e']) if (g[k]) { finite(g[k], d.id); g[k].computeBoundingBox(); top = Math.max(top, g[k].boundingBox.max.y); }
    assert.ok(top < 12, d.id + ' demasiado alto');
  }
});

test('todos os telhados geram geometria válida em todas as direções', () => {
  for (const t of Object.keys(ROOFS)) for (let dir = 0; dir < 4; dir++) for (const [w, d] of [[5, 4], [4, 7], [4, 4]]) {
    for (const g of buildRoof({ t, l: 0, x0: 0, z0: 0, x1: w, z1: d, dir, h: 1.5, o: 0.4, m: M.roof, g: M.outer }).values()) finite(g, t);
  }
});

test('casa de exemplo constrói-se, guarda-se e carrega igual', () => {
  const s = new Store();
  buildSample(s);
  assert.ok(s.objs.size > 100);
  for (const l of [0, 1]) {
    assert.ok(buildWalls(s, l, () => LH).size);
    assert.ok(buildFloors(s, l, computeRooms(s.walls, l)).floor.size);
  }
  const t = new Store();
  t.load(JSON.parse(JSON.stringify(s.toJSON())));
  assert.deepEqual(t.toJSON(), s.toJSON());
  assert.ok(!s.objs.has(t.newId()));
  assert.ok(s.floors.get(fk(0, 0, 0)));
});

test('o relevo fica plano debaixo da casa e volta quando ela sai', () => {
  const s = new Store(), t = new Terrain(s);
  s.run(() => { for (let i = 0; i < 40; i++) t.brush('up', 2, 2, 5, 0.05, 0); });
  const h = t.at(2, 2);
  assert.ok(h > 2);
  assert.equal(s.undoStack.length, 1);
  room(s, 0, 0, 4, 4);
  t.relock();
  assert.equal(t.at(2, 2), 0);
  s.undo();
  t.relock();
  assert.equal(t.at(2, 2), h);
  s.undo();
  assert.equal(s.terra.size, 0);
});

test('gravidade: sem chão, as peças caem para o piso de baixo', () => {
  const s = new Store();
  room(s, 0, 0, 4, 4);
  s.run(() => ops.addRoom(s, 1, 0, 0, 4, 4, M));
  s.set('objs', '1', { t: 'poltrona', l: 1, x: 2.5, z: 2.5, r: 0, y: 0 });
  s.run(() => { s.set('floors', fk(1, 2, 2), undefined); ops.gravity(s); });
  assert.equal(s.objs.get('1').l, 0);
  s.undo();
  assert.equal(s.objs.get('1').l, 1);
});
