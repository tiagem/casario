// Casa de exemplo, construída com as mesmas operações que o jogador usa.
import { matOf } from './materials.js';
import { ITEMS, OPENS } from './catalog.js';
import { wk, fk } from './store.js';
import * as ops from './ops.js';

export function buildSample(s) {
  const M = {
    inner: matOf('liso', '#f3efe6'), outer: matOf('barra', '#fbfaf6', '#2456a6'), floor: matOf('soalho', '#c08c57'), roof: matOf('telha'),
  };
  const put = (l, t, x, z, r = 0, c, y) => {
    const d = ITEMS[t];
    if (!d) throw new Error(t);
    s.set('objs', s.newId(), { t, l, x, z, y: y ?? (d.mount === 'wall' ? d.y : d.mount === 'ceil' ? ops.ceilingY(s, l, x, z) : 0), r, c: c || d.c.slice() });
  };
  const on = (l, t, x, z, r, c) => put(l, t, x, z, r, c, ops.supportAt(s, l, x, z));
  const open = (l, t, d, p, u, f = 0, c) => {
    const v = { t, l, d, p, u, y: 0, f, c: c || OPENS[t].c.slice() };
    if (!ops.openValid(s, v)) throw new Error('vão ' + t + ' ' + [l, d, p, u]);
    s.set('opens', s.newId(), v);
  };
  const paintRoom = (l, x, z, mat) => ops.paintWall(s, wk(l, x, z, 0), 'b', mat, true);
  const area = (l, x0, z0, x1, z1, m) => { for (let x = x0; x < x1; x++) for (let z = z0; z < z1; z++) s.set('floors', fk(l, x, z), m); };
  const f = 0.08;

  s.run(() => {
    // rés do chão: sala, cozinha, entrada com escada e casa de banho
    ops.addRoom(s, 0, -6, -4, 1, 1, M);        // sala
    ops.addRoom(s, 0, 1, -4, 6, 1, { ...M, floor: matOf('hidraulico') }); // cozinha
    ops.addRoom(s, 0, -6, 1, 3, 4, { ...M, floor: matOf('espinha') });    // entrada
    ops.addRoom(s, 0, 3, 1, 6, 4, { ...M, floor: matOf('quadrados', '#bfdcd8', '#f4f6f4') }); // wc
    paintRoom(0, 1, -4, matOf('silhar'));
    paintRoom(0, 3, 1, matOf('metro'));
    paintRoom(0, -6, -4, matOf('liso', '#e4ebdf'));
    open(0, 'pentrada', 0, 4, -0.5, 0, ['#2456a6', '#ffffff']);
    open(0, 'parco', 0, 1, -0.5);
    open(0, 'pvao', 1, 1, -1);
    open(0, 'pinterior', 1, 3, 2.5);
    open(0, 'pcorrer', 0, -4, -2.5);
    open(0, 'jportada', 0, 4, 1.5, 0, ['#ffffff', '#2456a6']);
    open(0, 'jportada', 0, 4, -3.5, 0, ['#ffffff', '#2456a6']);
    open(0, 'jbasculante', 0, 4, 4.5);
    open(0, 'jquadricula', 0, -4, 3.5);
    open(0, 'jportada', 1, -6, -1.5, 1, ['#ffffff', '#2456a6']);
    open(0, 'jportada', 1, 6, -1.5, 0, ['#ffffff', '#2456a6']);

    // primeiro andar
    ops.addRoom(s, 1, -6, -4, 1, 1, { ...M, outer: matOf('estuque', '#fbfaf6') });
    ops.addRoom(s, 1, -6, 1, 3, 4, { ...M, outer: matOf('estuque', '#fbfaf6'), floor: matOf('soalho', '#c08c57') });
    paintRoom(1, -6, -4, matOf('floral', '#f2ebdd', '#7d9a74'));
    // terraço sobre a cozinha
    area(1, 1, -4, 6, 1, matOf('tijoleira'));
    area(1, 3, 1, 6, 4, matOf('tijoleira'));
    ops.addWallLine(s, 'balaustrada', [...ops.lineEdges(1, 1, -4, 6, -4), ...ops.lineEdges(1, 6, -4, 6, 4), ...ops.lineEdges(1, 3, 4, 6, 4)], M);
    open(1, 'pdupla', 1, 1, -1.5);
    open(1, 'pinterior', 0, 1, -0.5);
    open(1, 'jportada', 0, 4, 1.5, 0, ['#ffffff', '#2456a6']);
    open(1, 'jportada', 0, 4, -1.5, 0, ['#ffffff', '#2456a6']);
    open(1, 'jportada', 0, 4, -4.5, 0, ['#ffffff', '#2456a6']);
    open(1, 'jportada', 0, -4, -3.5, 1, ['#ffffff', '#2456a6']);
    open(1, 'jportada', 1, -6, -1.5, 1, ['#ffffff', '#2456a6']);

    // telhado
    s.set('roofs', s.newId(), { t: 'hip', l: 1, x0: -6, z0: -4, x1: 3, z1: 4, dir: 0, h: 1.9, o: 0.45, m: M.roof, g: M.outer });
  });
  s.run(() => {
    // o quarto só ocupa até x=1: fecha o canto do telhado com um pátio coberto
    ops.addWallLine(s, 'w', ops.lineEdges(1, 1, -4, 1, -4), M);
    put(1, 'coluna', 2.75, -3.75);

    // sala
    put(0, 'escada', -3, 2.5, 90); // sobe para poente
    put(0, 'sofa3', -4.5, 1 - f - 0.46, 180, ['#e3d7c3', '#b98a58']);
    put(0, 'poltrona', -5.35, -1.75, 45, ['#d9a441', '#6e4a30']);
    put(0, 'tapete', -4, -1.25);
    put(0, 'mesacentro', -4, -1.2);
    on(0, 'jarra', -3.7, -1.2);
    on(0, 'livros', -4.3, -1.15, 20);
    put(0, 'candeeirope', -5.6, 0.55);
    put(0, 'movelTV', -4.9, -4 + f + 0.21, 0);
    on(0, 'tv', -4.9, -3.75, 0);
    put(0, 'estante', 1 - f - 0.16, -3.3, 270);
    put(0, 'monstera', -0.55, 0.45);
    put(0, 'piano', -1.6, 1 - f - 0.33, 180);
    put(0, 'quadromar', -4.4, 1 - f, 180);
    put(0, 'cortinaslargas', -2.5, -4 + f, 0, ['#f3efe6', '#c9a04e']);
    put(0, 'globo', -4, -1.5);
    put(0, 'cestogato', -5.4, -2.9, 30);

    // cozinha
    const kc = ['#2f5f73', '#f3f2f0'], up = ['#f1efe9'], kz = -4 + f + 0.315;
    put(0, 'frigoretro', 1.5, -4 + f + 0.35, 0);
    put(0, 'gavetas', 2.2, kz, 0, kc);
    put(0, 'lavaloica', 3.5 - 0.35 + 0.05, kz, 0, kc);
    put(0, 'fogao', 4.1, kz, 0);
    put(0, 'balcao', 4.7, kz, 0, kc);
    put(0, 'canto', 5.32, kz, 0, kc);
    put(0, 'balcao', 6 - f - 0.315, -3.06, 270, kc);
    put(0, 'exaustor', 4.25 + 0.4, -4 + f, 0);
    put(0, 'armcima', 2.2, -4 + f, 0, up);
    on(0, 'cafe', 4.75, -3.65, 0);
    on(0, 'chaleira', 2.15, -3.6, 0);
    put(0, 'mesared', 3.6, -0.8, 0);
    for (const [x, z, r] of [[3.6, -1.65, 0], [3.6, 0.05, 180], [2.75, -0.8, 90], [4.45, -0.8, 270]]) put(0, 'cadeiramod', x, z, r);
    on(0, 'fruta', 3.6, -0.8);
    put(0, 'pendente', 3.6, -0.8, 0, ['#eeb02c']);
    put(0, 'quadrogalo', 1 + f, 0.5, 90);

    // entrada e casa de banho
    put(0, 'cabide', 1.1, 3.6);
    put(0, 'tapeteriscas', -0.5, 2.6, 90);
    put(0, 'plafon', 0.5, 2.5);
    put(0, 'mesaapoio', 2.6, 3.6);
    on(0, 'plantinha', 2.6, 3.6);
    put(0, 'banheira', 4.6, 1 + f + 0.39, 0);
    put(0, 'pedestal', 6 - f - 0.23, 2.75, 270);
    put(0, 'espelhored', 6 - f, 2.75, 270);
    put(0, 'sanita', 5.4, 4 - f - 0.34, 180);
    put(0, 'toalheiro', 3 + f, 3.55, 90);
    put(0, 'tapetewc', 4.6, 2.2);
    put(0, 'plafon', 4.5, 2.5);

    // andar de cima
    put(1, 'camacasal', -6 + f + 1.03, -1.5 + 0.5, 90, ['#5f86ad', '#b98a58']);
    put(1, 'mesacab', -6 + f + 0.2, -2.35, 90);
    put(1, 'mesacab', -6 + f + 0.2, 0.35, 90);
    on(1, 'candeeiromesa', -5.75, -2.35);
    on(1, 'candeeiromesa', -5.75, 0.35);
    put(1, 'roupeiro3', -1.2, -4 + f + 0.31, 0);
    put(1, 'tapetered', -3.2, -1);
    put(1, 'toucador', -2, 1 - f - 0.225, 180);
    put(1, 'puf', -2, 0.1);
    put(1, 'globo', -3, -1.5);
    put(1, 'secretaria', 1.2, 4 - f - 0.325, 180);
    put(1, 'cadeiraesc', 1.1, 2.95, 0);
    on(1, 'portatil', 1.3, 3.6, 180);
    on(1, 'secretarialuz', 0.8, 3.6, 180);
    put(1, 'estantelarga', 2.0, 1 + f + 0.16, 0);
    put(1, 'cavalete', 0.2, 1.75, 0);
    put(1, 'pendente', 1, 2.5, 0);
    ops.addWallLine(s, 'corrimao', [...ops.lineEdges(1, -5, 2, -1, 2), ...ops.lineEdges(1, -5, 3, -1, 3), ...ops.lineEdges(1, -1, 2, -1, 3)], M);
    put(1, 'bancojardim', 4.5, 3.55, 180);
    put(1, 'vasoext', 5.5, -3.5);
    put(1, 'vasoext', 5.5, 3.5);
    put(1, 'mesajardim', 4.2, -1.3, 90, ['#b98a58']);
    put(1, 'cadeirajardim', 3.3, -1.3, 90);
    put(1, 'cadeirajardim', 5.1, -1.3, 270);

    // jardim da frente
    area(0, -1, 4, 0, 10, matOf('calcada'));
    area(0, -7, 4, 7, 5, matOf('calcada'));
    ops.addWallLine(s, 'estacas', [...ops.lineEdges(0, -9, 10, -1, 10), ...ops.lineEdges(0, 0, 10, 9, 10), ...ops.lineEdges(0, -9, -12, -9, 10), ...ops.lineEdges(0, 9, -12, 9, 10)], M);
    ops.addWallLine(s, 'portao', ops.lineEdges(0, -1, 10, 0, 10), M);
    ops.addWallLine(s, 'sebe', ops.lineEdges(0, -9, -12, 9, -12), M);
    put(0, 'lanterna', 0.4, 4 + f, 0);
    put(0, 'lanterna', -1.4, 4 + f, 0);
    put(0, 'buganvilia', -2.3, 4.35, 0);
    put(0, 'macieira', -6, 7.5);
    put(0, 'oliveira', 5.5, 7.6, 30);
    for (const x of [-4.8, -3.8, 1.2, 2.2]) put(0, 'hortensia', x, 5.6, x * 40);
    for (const z of [5.7, 6.5, 7.3, 8.1, 8.9]) { put(0, 'lavanda', 0.45, z, z * 50); put(0, 'lavanda', -1.45, z, z * 70); }
    put(0, 'correio', 0.6, 10.5);
    put(0, 'bicicleta', 3.5, 4.55, 90);
    put(0, 'anao', -3, 6.6, 20);

    // jardim das traseiras com piscina
    area(0, -6, -7, 6, -4, matOf('tijoleira', '#d2875c', '#ead9c2'));
    area(0, -5, -11, 2, -8, matOf('agua'));
    area(0, -6, -8, 3, -7, matOf('tijoleira', '#d2875c', '#ead9c2'));
    put(0, 'espreg', 3.8, -9.5, 270);
    put(0, 'espreg', 3.8, -10.8, 270);
    put(0, 'guardasol', 5.6, -10.1);
    put(0, 'boia', -1, -9.6, 0, undefined, -0.14);
    put(0, 'piscinaescada', -4.75 + 0.2, -9.5, 270);
    put(0, 'pergola', -4, -5.6, 0);
    put(0, 'mesagrande', -4, -5.6, 0, ['#8a5a34']);
    for (const [x, z, r] of [[-4.7, -6.35, 0], [-3.3, -6.35, 0], [-4.7, -4.85, 180], [-3.3, -4.85, 180]]) put(0, 'cadeira', x, z, r);
    put(0, 'grelhador', 1.3, -5, 0);
    put(0, 'manso', 7.1, -7);
    put(0, 'cipreste', -8, -10.5);
    put(0, 'cipreste', -8, -9);
    put(0, 'cipreste', -8, -7.5);
    put(0, 'cao', 2.6, -6, 140);
    put(0, 'baliza', 2.7, -8.3);
    put(0, 'baliza', -5.7, -11.4);
    put(0, 'palmeira', 7.4, 3);
  });
  s.undoStack.length = 0;
  s.emit();
}
