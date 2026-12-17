import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/shared/settings.js';
import { streamChat, listModels, buildMessages, httpError } from '../extension/background/ai.js';
import * as aiCache from '../extension/background/ai-cache.js';

const BASE = 'https://api.example.com/v1';
const MESSAGES = [{ role: 'user', content: 'hi' }];

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// SSE response whose body arrives in the given chunks (split mid-line on purpose).
function sseResponse(chunks) {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      for (const chunk of chunks) c.enqueue(enc.encode(chunk));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

const event = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const delta = (content, extra = {}) => event({ choices: [{ delta: { content }, ...extra }] });

const run = (fetchImpl, extra = {}) =>
  streamChat({ baseUrl: BASE, apiKey: 'k', model: 'm', messages: MESSAGES, temperature: 0.3, maxTokens: 100, fetchImpl, retryDelayMs: 0, ...extra });

test('buildMessages fills the system prompt language and the template', () => {
  const [sys, user] = buildMessages('Explain {word}', { word: '学习', language: 'Spanish' });
  assert.equal(sys.role, 'system');
  assert.match(sys.content, /Answer in Spanish/);
  assert.deepEqual(user, { role: 'user', content: 'Explain 学习' });
});

test('buildMessages adds the reader\'s question after the template, as written', () => {
  const fill = (template, question) => buildMessages(template, { word: '学习' }, question)[1].content;
  assert.equal(fill('Studying {word}.', 'why {word}?'), 'Studying 学习.\n\nwhy {word}?');
  assert.equal(fill('', 'why?'), 'why?');
  assert.equal(fill('Explain {word}', ''), 'Explain 学习');
});

test('buildMessages continues a thread with the answers and the follow-up, as written', () => {
  const turns = [{ question: 'ignored', text: 'A1' }, { question: 'Q2 {word}', text: 'A2' }];
  const messages = buildMessages('Explain {word}', { word: '学习' }, '', turns, 'Q3');
  assert.deepEqual(messages.slice(1).map((m) => [m.role, m.content]), [
    ['user', 'Explain 学习'], ['assistant', 'A1'], ['user', 'Q2 {word}'], ['assistant', 'A2'], ['user', 'Q3'],
  ]);
});

// A cache of rows { key, parent, question, text, lastUsedAt } where each key is the
// transcript itself, as aiCache.thread() sees it.
function threadCache(rows) {
  const keyFor = async (msgs) => JSON.stringify(msgs);
  const children = async (key) => rows.filter((r) => r.parent === key);
  return { keyFor, children };
}

test('thread restores the most recently used follow-ups that match the transcript', async () => {
  const root = [{ role: 'user', content: 'Explain' }];
  const key = JSON.stringify(root);
  const withA1 = [...root, { role: 'assistant', content: 'A1' }];
  const q2 = [...withA1, { role: 'user', content: 'Q2' }];
  const q2b = [...withA1, { role: 'user', content: 'Q2b' }];
  const q3 = [...q2, { role: 'assistant', content: 'A2' }, { role: 'user', content: 'Q3' }];
  const rows = [
    { key: JSON.stringify(q2b), parent: key, question: 'Q2b', text: 'A2b', lastUsedAt: 1 },
    { key: JSON.stringify(q2), parent: key, question: 'Q2', text: 'A2', lastUsedAt: 2 },
    { key: JSON.stringify(q3), parent: JSON.stringify(q2), question: 'Q3', text: 'A3', truncated: true, lastUsedAt: 3 },
  ];
  const opts = { ...threadCache(rows), max: 5 };
  assert.deepEqual(await aiCache.thread(key, withA1, opts), [
    { question: 'Q2', text: 'A2', truncated: undefined },
    { question: 'Q3', text: 'A3', truncated: true },
  ]);
  assert.equal((await aiCache.thread(key, withA1, { ...opts, max: 1 })).length, 1);
});

test('thread skips follow-ups to an answer that was regenerated since', async () => {
  const root = [{ role: 'user', content: 'Explain' }];
  const key = JSON.stringify(root);
  const oldQ2 = [...root, { role: 'assistant', content: 'old A1' }, { role: 'user', content: 'Q2' }];
  const rows = [{ key: JSON.stringify(oldQ2), parent: key, question: 'Q2', text: 'A2', lastUsedAt: 1 }];
  const restored = await aiCache.thread(key, [...root, { role: 'assistant', content: 'new A1' }], { ...threadCache(rows), max: 5 });
  assert.deepEqual(restored, []);
});

test('streams deltas, sends portable fields, ignores reasoning', async () => {
  let seen;
  const all = delta('**学') + event({ choices: [{ delta: { reasoning_content: 'hmm' } }] }) + delta('习**') +
    delta('', { finish_reason: 'stop' }) + 'data: [DONE]\n\n';
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return sseResponse([all.slice(0, 7), all.slice(7, 50), all.slice(50)]);
  };
  const deltas = [];
  let thinking = 0;
  const res = await run(fetchImpl, { onDelta: (d) => deltas.push(d), onReasoning: () => thinking++ });
  assert.equal(res.text, '**学习**');
  assert.equal(res.truncated, false);
  assert.deepEqual(deltas, ['**学', '习**']);
  assert.equal(thinking, 1);
  assert.equal(seen.url, `${BASE}/chat/completions`);
  assert.equal(seen.init.headers.Authorization, 'Bearer k');
  assert.deepEqual(JSON.parse(seen.init.body), { model: 'm', messages: MESSAGES, temperature: 0.3, max_tokens: 100, stream: true });
});

test('finish_reason length marks the answer truncated', async () => {
  const res = await run(async () => sseResponse([delta('a') + delta('b', { finish_reason: 'length' })]));
  assert.equal(res.text, 'ab');
  assert.equal(res.truncated, true);
});

test('no Authorization header without a key (local servers)', async () => {
  let headers;
  await run(async (_u, init) => {
    headers = init.headers;
    return sseResponse([delta('ok')]);
  }, { apiKey: '' });
  assert.equal(headers.Authorization, undefined);
});

test('plain JSON responses are accepted (server ignored stream)', async () => {
  const deltas = [];
  const res = await run(async () => jsonResponse(200, { choices: [{ message: { content: 'hello' }, finish_reason: 'stop' }] }), { onDelta: (d) => deltas.push(d) });
  assert.equal(res.text, 'hello');
  assert.deepEqual(deltas, ['hello']);
});

test('400 naming max_tokens / temperature retries with an adapted body', async () => {
  const bodies = [];
  const fetchImpl = async (_u, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    if ('max_tokens' in body) return jsonResponse(400, { error: { message: "Unsupported parameter: 'max_tokens'. Use 'max_completion_tokens'." } });
    if ('temperature' in body) return jsonResponse(400, { error: { message: "Unsupported value: 'temperature' does not support 0.3." } });
    return sseResponse([delta('ok')]);
  };
  const res = await run(fetchImpl);
  assert.equal(res.text, 'ok');
  assert.equal(bodies.length, 3);
  assert.equal(bodies[2].max_completion_tokens, 100);
  assert.ok(!('temperature' in bodies[2]));
});

test('429 is retried once, then reported', async () => {
  let calls = 0;
  const ok = await run(async () => (++calls === 1 ? jsonResponse(429, {}) : sseResponse([delta('ok')])));
  assert.equal(ok.text, 'ok');
  calls = 0;
  await assert.rejects(run(async () => {
    calls++;
    return jsonResponse(429, { error: { message: 'slow down' } });
  }), (err) => err.code === 'quota' && /slow down/.test(err.message));
  assert.equal(calls, 2);
});

test('HTTP errors are mapped to readable messages', async () => {
  await assert.rejects(run(async () => jsonResponse(401, { error: { message: 'bad key' } })), (e) => e.code === 'auth' && /API key/.test(e.message) && /bad key/.test(e.message));
  await assert.rejects(run(async () => jsonResponse(404, { error: { message: 'no such model' } })), (e) => e.code === 'model' && /model/i.test(e.message));
  assert.equal(httpError(402, '').code, 'quota');
  assert.equal(httpError(503, '').code, 'server');
});

test('errors inside the stream, empty answers, network failures', async () => {
  await assert.rejects(run(async () => sseResponse([event({ error: { message: 'overloaded' } })])), /overloaded/);
  await assert.rejects(run(async () => sseResponse(['data: [DONE]\n\n'])), (e) => e.code === 'empty');
  await assert.rejects(run(async () => { throw new TypeError('Failed to fetch'); }), (e) => e.code === 'network' && /api\.example\.com/.test(e.message));
});

test('missing base URL or model fails without a request', async () => {
  await assert.rejects(run(async () => assert.fail('fetched'), { baseUrl: '' }), (e) => e.code === 'config');
  await assert.rejects(run(async () => assert.fail('fetched'), { model: '' }), (e) => e.code === 'config');
});

test('abort signal cancels quietly', async () => {
  const ctrl = new AbortController();
  const p = run((_u, init) => new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))), { signal: ctrl.signal });
  ctrl.abort();
  await assert.rejects(p, (e) => e.code === 'aborted');
});

test('listModels returns sorted ids', async () => {
  let seen;
  const models = await listModels(BASE, 'k', { fetchImpl: async (url, init) => {
    seen = { url, init };
    return jsonResponse(200, { data: [{ id: 'b' }, { id: 'a' }] });
  } });
  assert.deepEqual(models, ['a', 'b']);
  assert.equal(seen.url, `${BASE}/models`);
  assert.equal(seen.init.headers.Authorization, 'Bearer k');
});
