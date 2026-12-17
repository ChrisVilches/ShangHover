// Minimal promise wrappers around IndexedDB for the extension-origin database.
// Content scripts run with the page's origin, so they can never open this database.

const DB_NAME = 'zh-hover';
const DB_VERSION = 3;

let dbPromise = null;

export function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      // secrets: { name, ... } (see secrets.js)
      if (!db.objectStoreNames.contains('secrets')) db.createObjectStore('secrets', { keyPath: 'name' });
      // ttsMeta: { key, size, lastUsedAt } (small rows, scanned for LRU eviction)
      if (!db.objectStoreNames.contains('ttsMeta')) {
        db.createObjectStore('ttsMeta', { keyPath: 'key' }).createIndex('lastUsedAt', 'lastUsedAt');
      }
      // ttsAudio: { key, audio: ArrayBuffer }
      if (!db.objectStoreNames.contains('ttsAudio')) db.createObjectStore('ttsAudio', { keyPath: 'key' });
      // aiCache: { key, text, model, truncated, parent, question, size, createdAt, lastUsedAt }
      // (added in version 2; `parent` and `question`, for follow-up questions, in version 3)
      if (!db.objectStoreNames.contains('aiCache')) {
        db.createObjectStore('aiCache', { keyPath: 'key' }).createIndex('lastUsedAt', 'lastUsedAt');
      }
      const aiCache = req.transaction.objectStore('aiCache');
      if (!aiCache.indexNames.contains('parent')) aiCache.createIndex('parent', 'parent');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    dbPromise = null;
    throw err;
  });
  return dbPromise;
}

export function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}
