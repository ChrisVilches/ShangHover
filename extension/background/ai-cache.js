// LRU cache of AI answers in IndexedDB, so asking the same prompt about the same word
// (in the same sentence, with the same model and settings) is instant and not billed.
// Rows are keyed by a hash of the request (see hash.js); the prompt itself isn't stored.
// Answers to follow-up questions also store the question and their parent's key (the
// answer they follow), so a thread can be restored when its first answer is reopened.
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

export async function put(key, { text, model, truncated = false, parent = null, question = '' }) {
  const db = await openDb();
  const tx = db.transaction('aiCache', 'readwrite');
  const now = Date.now();
  tx.objectStore('aiCache').put({
    key, text, model, truncated, parent, question,
    size: (text.length + question.length) * 2, createdAt: now, lastUsedAt: now,
  });
  await done(tx);
  await evict();
}

// Follow-up answers cached under the answer with this key.
export async function children(key) {
  const db = await openDb();
  return request(db.transaction('aiCache').objectStore('aiCache').index('parent').getAll(key));
}

// The follow-ups to restore after a cached answer: [{ question, text, truncated }], at most
// `max`. `messages` is the request that answer was for, followed by the answer itself.
// Several follow-ups may hang under one answer: the most recently used one wins. A row
// is only taken if its key is the hash of the transcript rebuilt from the rows above it,
// so follow-ups to an answer that was regenerated since (same key, new text) are skipped.
export async function thread(key, messages, { keyFor, max, children: childrenOf = children }) {
  const turns = [];
  while (turns.length < max) {
    const rows = (await childrenOf(key)).sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    let next = null;
    for (const row of rows) {
      const asked = [...messages, { role: 'user', content: row.question }];
      if (await keyFor(asked) === row.key) {
        next = row;
        messages = [...asked, { role: 'assistant', content: row.text }];
        break;
      }
    }
    if (!next) break;
    turns.push({ question: next.question, text: next.text, truncated: next.truncated });
    key = next.key;
  }
  return turns;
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
