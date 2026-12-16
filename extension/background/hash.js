// Cache keys for the IndexedDB caches: SHA-256 (hex) of the JSON-encoded parts, so keys
// have a fixed size and the hashed inputs (e.g. page sentences in AI prompts) aren't stored.
export async function cacheKey(parts) {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
