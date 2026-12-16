// Storage for API keys (currently the Soniox key).
//
// - Kept in the extension-origin IndexedDB, which content scripts and web pages can't
//   open (unlike chrome.storage.local, which content scripts can read). Never synced.
// - Encrypted with AES-GCM using a non-extractable CryptoKey generated on first use and
//   stored next to the data. JavaScript can't export that key, so the plaintext secret
//   never appears in storage files or backups. This is defence in depth, not protection
//   against someone with full access to the browser profile, who could run the
//   extension's own code to decrypt it.
// - Only the background reads secrets. Extension pages may set/remove them through
//   messages (checked in background.js) and only ever get back a masked hint.
import { openDb, request, done } from './idb.js';

const CRYPTO_KEY_NAME = '__aes-gcm-key';

async function getRecord(name) {
  const db = await openDb();
  return request(db.transaction('secrets').objectStore('secrets').get(name));
}

async function putRecord(record) {
  const db = await openDb();
  const tx = db.transaction('secrets', 'readwrite');
  tx.objectStore('secrets').put(record);
  await done(tx);
}

let cryptoKeyPromise = null;

function getCryptoKey() {
  cryptoKeyPromise ??= (async () => {
    const existing = await getRecord(CRYPTO_KEY_NAME);
    if (existing?.key) return existing.key;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await putRecord({ name: CRYPTO_KEY_NAME, key });
    return key;
  })().catch((err) => {
    cryptoKeyPromise = null;
    throw err;
  });
  return cryptoKeyPromise;
}

export async function setSecret(name, value) {
  const db = await openDb();
  if (!value) {
    const tx = db.transaction('secrets', 'readwrite');
    tx.objectStore('secrets').delete(name);
    await done(tx);
    return;
  }
  const key = await getCryptoKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  await putRecord({ name, iv, data, updatedAt: Date.now() });
}

export async function getSecret(name) {
  const record = await getRecord(name);
  if (!record?.data) return '';
  try {
    const key = await getCryptoKey();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.iv }, key, record.data);
    return new TextDecoder().decode(plain);
  } catch {
    return ''; // undecryptable (e.g. key store reset); treat as not set
  }
}

// Masked form for display, e.g. "••••3f9a".
export async function secretHint(name) {
  const value = await getSecret(name);
  return value ? `••••${value.slice(-4)}` : '';
}
