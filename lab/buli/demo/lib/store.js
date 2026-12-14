// 自己拍的衣服存在本机（IndexedDB）：照片 blob、识别结果、确认后的框和尺寸。刷新后还在。
// 存储不可用（隐私模式、老浏览器）时退回内存，不报错。
// 用法：await saveMine(rec) / listMine() / removeMine(id) / clearMine()

const DB_NAME = "ply", STORE = "mine", VERSION = 1;
const mem = new Map(); // 退回内存时的替身
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((ok) => {
    try {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" }); };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => ok(null);
      req.onblocked = () => ok(null);
    } catch { ok(null); }
  });
  return dbp;
}

function run(db, mode, fn) {
  return new Promise((ok, no) => {
    const tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => no(tx.error || new Error("存储出错"));
    tx.onabort = () => no(tx.error || new Error("存储出错"));
  });
}

// rec：{ id, name, blob, knownName, knownCm, recog, confirmed, at }
export async function saveMine(rec) {
  const db = await open();
  if (!db) { mem.set(rec.id, rec); return; }
  try { await run(db, "readwrite", (s) => s.put(rec)); }
  catch { mem.set(rec.id, rec); }
}
export async function listMine() {
  const db = await open();
  if (!db) return [...mem.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
  try { const all = await run(db, "readonly", (s) => s.getAll()); return (all || []).sort((a, b) => (b.at || 0) - (a.at || 0)); }
  catch { return [...mem.values()]; }
}
export async function removeMine(id) {
  mem.delete(id);
  const db = await open();
  if (!db) return;
  try { await run(db, "readwrite", (s) => s.delete(id)); } catch {}
}
export async function clearMine() {
  mem.clear();
  const db = await open();
  if (!db) return;
  try { await run(db, "readwrite", (s) => s.clear()); } catch {}
}
