import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareText, synthesize, listVoices, clampSpeed, TTS_URL, MODEL } from '../extension/background/tts.js';

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('prepareText appends a full stop and the style tag', () => {
  assert.equal(prepareText('厉', 'calm'), '[calm] 厉。');
  assert.equal(prepareText(' 你好 ', ''), '你好。');
  assert.equal(prepareText('你好！', 'warm'), '[warm] 你好！');
  assert.equal(prepareText('真的吗？', null), '真的吗？');
});

test('speed is clamped to the range Soniox accepts', () => {
  assert.equal(clampSpeed(0.2), 0.7);
  assert.equal(clampSpeed(2), 1.3);
  assert.equal(clampSpeed(0.85), 0.85);
  assert.equal(clampSpeed('x'), 1);
});

test('synthesize sends the expected request and returns the bytes', async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  };
  const bytes = await synthesize('学习', { apiKey: 'k', voice: 'Haoran', speed: 0.85, style: 'calm', fetchImpl });
  assert.deepEqual([...bytes], [1, 2, 3]);
  assert.equal(seen.url, TTS_URL);
  assert.equal(seen.init.headers.Authorization, 'Bearer k');
  assert.deepEqual(JSON.parse(seen.init.body), {
    model: MODEL, language: 'zh', voice: 'Haoran', audio_format: 'mp3', speed: 0.85, text: '[calm] 学习。',
  });
});

test('missing key fails without a request', async () => {
  let called = false;
  await assert.rejects(
    synthesize('学', { apiKey: '', fetchImpl: async () => { called = true; } }),
    (err) => err.code === 'no-key' && /add a Soniox API key/.test(err.message),
  );
  assert.equal(called, false);
});

test('HTTP errors map to readable messages including the Soniox detail', async () => {
  const cases = [
    [401, 'auth', /rejected the API key \(HTTP 401\).*Incorrect API key/],
    [400, 'http', /request failed \(HTTP 400\).*Invalid voice/],
    [429, 'quota', /rate limit/],
    [402, 'quota', /no remaining credit/],
    [503, 'server', /server error \(HTTP 503\)/],
  ];
  for (const [status, code, re] of cases) {
    const detail = status === 401 ? 'Incorrect API key provided.' : status === 400 ? "Invalid voice 'X'" : 'nope';
    const fetchImpl = async () => jsonResponse(status, { error_code: status, error_message: detail });
    await assert.rejects(synthesize('学', { apiKey: 'k', voice: 'X', fetchImpl }), (err) => {
      assert.equal(err.code, code);
      assert.equal(err.status, status);
      assert.match(err.message, re);
      return true;
    });
  }
});

test('network failures, timeouts and empty audio are reported', async () => {
  await assert.rejects(
    synthesize('学', { apiKey: 'k', fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }),
    (err) => err.code === 'network' && /Couldn't reach Soniox \(Failed to fetch\)/.test(err.message),
  );
  const hang = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason));
  });
  await assert.rejects(
    synthesize('学', { apiKey: 'k', fetchImpl: hang, timeoutMs: 20 }),
    (err) => err.code === 'timeout',
  );
  await assert.rejects(
    synthesize('学', { apiKey: 'k', fetchImpl: async () => new Response(new Uint8Array(), { status: 200 }) }),
    (err) => err.code === 'empty',
  );
});

test('listVoices returns the voices of the TTS model', async () => {
  const fetchImpl = async () =>
    jsonResponse(200, { models: [{ id: 'tts-rt-v1', voices: [] }, { id: MODEL, voices: [{ id: 'Haoran', description: 'calm', gender: 'male' }] }] });
  assert.deepEqual(await listVoices('k', { fetchImpl }), [{ id: 'Haoran', description: 'calm', gender: 'male' }]);
  await assert.rejects(listVoices('k', { fetchImpl: async () => jsonResponse(200, { models: [] }) }), (err) => err.code === 'model');
});
