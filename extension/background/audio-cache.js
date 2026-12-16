// LRU cache of synthesized audio in IndexedDB, so each text/voice combination is only
// generated (and billed) once. Metadata and audio live in separate stores so eviction
// can scan sizes without loading audio.
import { openDb, request, done } from './idb.js';

export const MAX_BYTES = 50 * 1024 * 1024;

export async function cacheKey(parts) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function get(key) {
  const db = await openDb();
  const tx = db.transaction(['ttsMeta', 'ttsAudio'], 'readwrite');
  const meta = await request(tx.objectStore('ttsMeta').get(key));
  if (!meta) return null;
  const row = await request(tx.objectStore('ttsAudio').get(key));
  if (!row) return null;
  tx.objectStore('ttsMeta').put({ ...meta, lastUsedAt: Date.now() });
  await done(tx);
  return new Uint8Array(row.audio);
}

export async function put(key, bytes) {
  const db = await openDb();
  const tx = db.transaction(['ttsMeta', 'ttsAudio'], 'readwrite');
  const audio = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  tx.objectStore('ttsAudio').put({ key, audio });
  tx.objectStore('ttsMeta').put({ key, size: bytes.byteLength, lastUsedAt: Date.now() });
  await done(tx);
  await evict();
}

// Deletes least recently used clips until the cache fits in MAX_BYTES.
async function evict() {
  const db = await openDb();
  const tx = db.transaction(['ttsMeta', 'ttsAudio'], 'readwrite');
  const metaStore = tx.objectStore('ttsMeta');
  const rows = await request(metaStore.index('lastUsedAt').getAll());
  let total = rows.reduce((sum, r) => sum + r.size, 0);
  for (const r of rows) {
    if (total <= MAX_BYTES) break;
    metaStore.delete(r.key);
    tx.objectStore('ttsAudio').delete(r.key);
    total -= r.size;
  }
  await done(tx);
}

export async function stats() {
  const db = await openDb();
  const rows = await request(db.transaction('ttsMeta').objectStore('ttsMeta').getAll());
  return { count: rows.length, bytes: rows.reduce((sum, r) => sum + r.size, 0) };
}

export async function clear() {
  const db = await openDb();
  const tx = db.transaction(['ttsMeta', 'ttsAudio'], 'readwrite');
  tx.objectStore('ttsMeta').clear();
  tx.objectStore('ttsAudio').clear();
  await done(tx);
}
