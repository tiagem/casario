// Casas guardadas no próprio telemóvel (IndexedDB).
const DB = 'casario';
let dbp;
const open = () => (dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('casas', { keyPath: 'id' }); r.result.createObjectStore('prefs'); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
const run = async (store, mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => res(q?.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
};

export const list = async () => (await run('casas', 'readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at);
export const get = (id) => run('casas', 'readonly', (s) => s.get(id));
export const put = (h) => run('casas', 'readwrite', (s) => s.put(h));
export const del = (id) => run('casas', 'readwrite', (s) => s.delete(id));
export const pref = async (k, d) => { try { return (await run('prefs', 'readonly', (s) => s.get(k))) ?? d; } catch { return d; } };
export const setPref = (k, v) => run('prefs', 'readwrite', (s) => s.put(v, k)).catch(() => {});
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
