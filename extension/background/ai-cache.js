// LRU cache of AI answers in IndexedDB, so asking the same prompt about the same word
// (in the same sentence, with the same model and settings) is instant and not billed.
// Rows are keyed by a hash of the request (see hash.js); the prompt itself isn't stored.
import { openDb, request, done } from './idb.js';

export const MAX_BYTES = 5 * 1024 * 1024;

export async function get(key) {
  const db = await openDb();
  const tx = db.transaction('aiCache', 'readwrite');
  const store = tx.objectStore('aiCache');
  const row = await request(store.get(key));
  if (!row) return null;
  store.put({ ...row, lastUsedAt: Date.now() });
  await done(tx);
  return row;
}

export async function put(key, { text, model, truncated = false }) {
  const db = await openDb();
  const tx = db.transaction('aiCache', 'readwrite');
  const now = Date.now();
  tx.objectStore('aiCache').put({ key, text, model, truncated, size: text.length * 2, createdAt: now, lastUsedAt: now });
  await done(tx);
  await evict();
}

// Deletes least recently used answers until the cache fits in MAX_BYTES.
async function evict() {
  const db = await openDb();
  const tx = db.transaction('aiCache', 'readwrite');
  const store = tx.objectStore('aiCache');
  const rows = await request(store.index('lastUsedAt').getAll());
  let total = rows.reduce((sum, r) => sum + r.size, 0);
  for (const r of rows) {
    if (total <= MAX_BYTES) break;
    store.delete(r.key);
    total -= r.size;
  }
  await done(tx);
}

export async function stats() {
  const db = await openDb();
  const rows = await request(db.transaction('aiCache').objectStore('aiCache').getAll());
  return { count: rows.length, bytes: rows.reduce((sum, r) => sum + r.size, 0) };
}

export async function clear() {
  const db = await openDb();
  const tx = db.transaction('aiCache', 'readwrite');
  tx.objectStore('aiCache').clear();
  await done(tx);
}
