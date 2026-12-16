// Browser persistence. Same model as a typical local-first editor:
//   IndexedDB  db "nameforge", object store "k"
//     idx            library index (id, name, product, style, text, thumb, updated)
//     cur            the work in progress (autosaved on every edit)
//     p:<id>         saved project document
//     f:<id>         user font { id, name, bytes }
//     orders         array of orders
//   localStorage    interface preferences only (nf.*)
// If IndexedDB is refused (private mode) everything falls back to memory and `status.persistent` is false.

const DB = 'nameforge',
  STORE = 'k';
let dbp = null;
const mem = new Map();
export const status = { persistent: false, ok: true, lastError: '' };
const listeners = new Set();
export const onStatus = (f) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const emit = () => listeners.forEach((f) => f({ ...status }));

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = rq.onblocked = () => {
        status.ok = false;
        status.lastError = String(rq.error || 'blocked');
        emit();
        resolve(null);
      };
    } catch (e) {
      status.ok = false;
      status.lastError = String(e);
      emit();
      resolve(null);
    }
  });
  return dbp;
}
const wrap = (rq) =>
  new Promise((res, rej) => {
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });

export async function get(key) {
  const db = await open();
  if (!db) return mem.get(key);
  return wrap(db.transaction(STORE).objectStore(STORE).get(key));
}
export async function set(key, value) {
  const db = await open();
  if (!db) {
    mem.set(key, value);
    return;
  }
  try {
    await wrap(db.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key));
    status.ok = true;
  } catch (e) {
    status.ok = false;
    status.lastError = String((e && e.name) || e);
    emit();
    throw e;
  }
}
export async function del(key) {
  const db = await open();
  if (!db) {
    mem.delete(key);
    return;
  }
  await wrap(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key));
}
export async function keys(prefix = '') {
  const db = await open();
  const all = db ? await wrap(db.transaction(STORE).objectStore(STORE).getAllKeys()) : [...mem.keys()];
  return all.filter((k) => typeof k === 'string' && k.startsWith(prefix));
}

/** Ask the browser not to evict our data; returns true when storage is persistent. */
export async function requestPersistence() {
  try {
    if (!navigator.storage?.persist) return false;
    status.persistent = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    status.persistent = false;
  }
  emit();
  return status.persistent;
}
export async function usage() {
  try {
    const { usage: u = 0, quota: q = 0 } = await navigator.storage.estimate();
    return { used: u, quota: q, ratio: q ? u / q : 0 };
  } catch {
    return { used: 0, quota: 0, ratio: 0 };
  }
}

// ---- preferences (small, synchronous, localStorage) ----------------------------------------------------
export const prefs = {
  get(k, d) {
    try {
      const v = localStorage.getItem('nf.' + k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('nf.' + k, JSON.stringify(v));
    } catch {
      /* quota / private mode */
    }
  },
  del(k) {
    try {
      localStorage.removeItem('nf.' + k);
    } catch {
      /* ignore */
    }
  },
};

// ---- projects library -----------------------------------------------------------------------------------
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export async function listProjects() {
  const idx = (await get('idx')) || [];
  return idx.slice().sort((a, b) => b.updated - a.updated);
}
async function writeIndex(mutator) {
  const idx = (await get('idx')) || [];
  const next = mutator(idx);
  await set('idx', next);
  return next;
}
/** doc: the job snapshot; meta: { id?, name, thumb } */
export async function saveProject(doc, { id = newId(), name, thumb = '' } = {}) {
  const updated = Date.now();
  await set('p:' + id, { v: 1, id, name, updated, doc });
  await writeIndex((idx) => {
    const rest = idx.filter((p) => p.id !== id);
    return [
      ...rest,
      { id, name, thumb, updated, product: doc.product, style: doc.selected?.[doc.product], text: doc.text },
    ];
  });
  return id;
}
export async function loadProject(id) {
  return get('p:' + id);
}
export async function deleteProject(id) {
  await del('p:' + id);
  await writeIndex((idx) => idx.filter((p) => p.id !== id));
}

// ---- user fonts -----------------------------------------------------------------------------------------
export async function saveFont(font) {
  await set('f:' + font.id, font);
}
export async function deleteFont(id) {
  await del('f:' + id);
}
export async function listFonts() {
  const out = [];
  for (const k of await keys('f:')) {
    const f = await get(k);
    if (f) out.push(f);
  }
  return out;
}

// ---- orders ---------------------------------------------------------------------------------------------
export const loadOrders = async () => (await get('orders')) || [];
export const saveOrders = (orders) => set('orders', orders);

// ---- backup / restore (everything except the autosave) -----------------------------------------------------
const b64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function exportAll(settings) {
  const projects = [];
  for (const k of await keys('p:')) projects.push(await get(k));
  const index = (await get('idx')) || [];
  const fonts = (await listFonts()).map((f) => ({ id: f.id, name: f.name, b64: b64(f.bytes) }));
  return JSON.stringify({
    app: 'nameforge',
    version: 1,
    exported: new Date().toISOString(),
    settings,
    orders: await loadOrders(),
    projects,
    index,
    fonts,
  });
}

export async function importAll(text) {
  const j = JSON.parse(text);
  if (j.app !== 'nameforge' || typeof j.version !== 'number') throw new Error('not a NameForge backup');
  if (j.version > 1) throw new Error('backup from a newer version');
  const counts = { orders: 0, projects: 0, fonts: 0 };
  if (Array.isArray(j.orders)) {
    await saveOrders(j.orders);
    counts.orders = j.orders.length;
  }
  for (const p of j.projects || []) {
    if (p && p.id && p.doc) {
      await set('p:' + p.id, p);
      counts.projects++;
    }
  }
  if (Array.isArray(j.index)) await set('idx', j.index);
  for (const f of j.fonts || []) {
    if (f.id && f.b64) {
      await saveFont({ id: f.id, name: f.name, bytes: unb64(f.b64) });
      counts.fonts++;
    }
  }
  return { settings: j.settings, counts };
}
