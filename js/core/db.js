/* ==================== INDEXEDDB ==================== */
const DB = {
  db: null,
  async open() {
    if (this.db) return this.db;
    return new Promise((res, rej) => {
      const req = indexedDB.open('mia_exam_v25_pro', 1);
      req.onupgradeneeded = e => {
        const d = e.target.result;
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      };
      req.onsuccess = e => { this.db = e.target.result; res(this.db); };
      req.onerror = e => rej(e.target.error);
    });
  },
  async get(k) {
    try {
      const d = await this.open();
      return await new Promise((res, rej) => {
        const tx = d.transaction('kv', 'readonly').objectStore('kv').get(k);
        tx.onsuccess = () => res(tx.result ?? null);
        tx.onerror = () => rej(tx.error);
      });
    } catch { return null; }
  },
  async set(k, v) {
    try {
      const d = await this.open();
      return await new Promise((res, rej) => {
        const tx = d.transaction('kv', 'readwrite').objectStore('kv').put(v, k);
        tx.onsuccess = () => res(true);
        tx.onerror = () => rej(tx.error);
      });
    } catch { return false; }
  }
};
