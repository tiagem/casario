// Estado da casa. Todas as alterações passam por set(), o que dá undo/redo
// ilimitado guardando apenas as diferenças.
//
// walls : "l,x,z,d" -> {k, a, b, c?}   d=0 aresta ao longo de X, d=1 ao longo de Z
//         k = 'w' parede, 'h' meia parede, ou o id de uma vedação
//         a = material do lado negativo (norte/oeste), b = lado positivo (sul/este)
// floors: "l,x,z"   -> material
// objs  : id -> {t, l, x, y, z, r, c}
// opens : id -> {t, l, d, p, u, y, f, c}   p = linha da parede, u = centro ao longo dela
// terra : "x,z" -> altura do terreno nesse nó
// roofs : id -> {t, l, x0, z0, x1, z1, dir, h, o, m, g}

export const COLLS = ['walls', 'floors', 'objs', 'opens', 'roofs', 'terra'];

export const wk = (l, x, z, d) => l + ',' + x + ',' + z + ',' + d;
export const fk = (l, x, z) => l + ',' + x + ',' + z;
export const parseKey = (k) => k.split(',').map(Number);

export class Store {
  constructor() {
    this.listeners = new Set();
    this.clear();
  }

  clear() {
    for (const c of COLLS) this[c] = new Map();
    this.undoStack = [];
    this.redoStack = [];
    this.tx = null;
    this.nextId = 1;
    this.markAll();
  }

  markAll() {
    this.dirtyAll = true;
    this.dirty = {};
    for (const c of COLLS) this.dirty[c] = new Set();
  }

  // devolve e limpa o que mudou desde a última chamada
  takeDirty() {
    const d = this.dirty;
    const all = this.dirtyAll;
    this.dirtyAll = false;
    this.dirty = {};
    for (const c of COLLS) this.dirty[c] = new Set();
    return { all, ...d };
  }

  newId() {
    return (this.nextId++).toString(36);
  }

  _apply(coll, key, val) {
    const old = this[coll].get(key);
    if (val === undefined) this[coll].delete(key);
    else this[coll].set(key, val);
    if (coll === 'terra') this.dirty.terra.add(key);
    else if (coll === 'walls' || coll === 'floors') {
      this.dirty[coll].add(+key.slice(0, key.indexOf(',')));
    } else {
      if (old) this.dirty[coll].add(old.l);
      if (val) this.dirty[coll].add(val.l);
    }
  }

  set(coll, key, val) {
    const old = this[coll].get(key);
    if (old === val || (old && val && JSON.stringify(old) === JSON.stringify(val))) return;
    const own = !this.tx;
    if (own) this.begin();
    // várias alterações à mesma chave contam como uma só
    const ik = coll + key, i = this.txi.get(ik);
    if (i === undefined) { this.txi.set(ik, this.tx.length); this.tx.push([coll, key, old, val]); } else this.tx[i][3] = val;
    this._apply(coll, key, val);
    if (own) this.commit();
  }

  begin() {
    if (this.tx) this.commit();
    this.tx = [];
    this.txi = new Map();
  }

  commit() {
    const tx = this.tx;
    this.tx = null;
    if (!tx || !tx.length) return false;
    this.undoStack.push(tx);
    this.redoStack.length = 0;
    this.emit();
    return true;
  }

  rollback() {
    const tx = this.tx;
    this.tx = null;
    if (!tx) return;
    for (let i = tx.length - 1; i >= 0; i--) this._apply(tx[i][0], tx[i][1], tx[i][2]);
  }

  run(fn) {
    this.begin();
    try {
      fn();
    } catch (e) {
      this.rollback();
      throw e;
    }
    return this.commit();
  }

  undo() {
    if (this.tx) this.rollback();
    const tx = this.undoStack.pop();
    if (!tx) return false;
    for (let i = tx.length - 1; i >= 0; i--) this._apply(tx[i][0], tx[i][1], tx[i][2]);
    this.redoStack.push(tx);
    this.emit();
    return true;
  }

  redo() {
    if (this.tx) this.rollback();
    const tx = this.redoStack.pop();
    if (!tx) return false;
    for (const [c, k, , v] of tx) this._apply(c, k, v);
    this.undoStack.push(tx);
    this.emit();
    return true;
  }

  emit() {
    for (const f of this.listeners) f();
  }

  get empty() {
    return COLLS.every((c) => this[c].size === 0);
  }

  maxLevel() {
    let m = 0;
    for (const c of ['walls', 'floors']) for (const k of this[c].keys()) m = Math.max(m, parseInt(k));
    for (const c of ['objs', 'roofs']) for (const v of this[c].values()) m = Math.max(m, v.l);
    return m;
  }

  toJSON() {
    const o = { v: 1, nextId: this.nextId };
    for (const c of COLLS) o[c] = Object.fromEntries(this[c]);
    return o;
  }

  load(data) {
    this.clear();
    for (const c of COLLS) {
      const src = data && typeof data[c] === 'object' && data[c] ? data[c] : {};
      for (const k of Object.keys(src)) this[c].set(k, src[k]);
    }
    let max = 0;
    for (const c of ['objs', 'opens', 'roofs']) {
      for (const k of this[c].keys()) max = Math.max(max, parseInt(k, 36) || 0);
    }
    this.nextId = Math.max(max + 1, Number(data?.nextId) || 1);
    this.emit();
  }
}
