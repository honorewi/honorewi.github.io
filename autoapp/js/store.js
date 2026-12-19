// Stockage local des inspections (IndexedDB : les photos sont trop lourdes pour localStorage).

const DB = "autoapp";
const STORE = "inspections";
let dbPromise = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(mode, fn) {
  const base = await db();
  return new Promise((resolve, reject) => {
    const t = base.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

export const listerInspections = async () =>
  ((await tx("readonly", (s) => s.getAll())) || []).sort((a, b) => b.modifie - a.modifie);
export const lireInspection = (id) => tx("readonly", (s) => s.get(id));
export const enregistrerInspection = (insp) => {
  insp.modifie = Date.now();
  return tx("readwrite", (s) => s.put(insp));
};
export const supprimerInspection = (id) => tx("readwrite", (s) => s.delete(id));

// Réglages (petits) dans localStorage.
export const reglages = {
  get cle() { return localStorage.getItem("autoapp.cle") || ""; },
  set cle(v) { v ? localStorage.setItem("autoapp.cle", v.trim()) : localStorage.removeItem("autoapp.cle"); },
};
