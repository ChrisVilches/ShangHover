import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/shared/settings.js';

const S = globalThis.ZhSettings;

test('bare domain matches host and subdomains', () => {
  assert.ok(S.isUrlDisabled('https://example.com/a', ['example.com']));
  assert.ok(S.isUrlDisabled('https://www.example.com/a', ['example.com']));
  assert.ok(!S.isUrlDisabled('https://notexample.com/', ['example.com']));
});

test('wildcard subdomain excludes the apex', () => {
  assert.ok(S.isUrlDisabled('https://mail.google.com/', ['*.google.com']));
  assert.ok(!S.isUrlDisabled('https://google.com/', ['*.google.com']));
});

test('path globs and regexes', () => {
  assert.ok(S.isUrlDisabled('https://github.com/foo/bar', ['github.com/foo/*']));
  assert.ok(!S.isUrlDisabled('https://github.com/baz', ['github.com/foo/*']));
  assert.ok(S.isUrlDisabled('http://localhost:3000/x', ['/^https?:\\/\\/localhost(:\\d+)?\\//']));
  assert.ok(S.isUrlDisabled('https://DOCS.example.org/', ['/docs\\./i']));
});

test('comments, blanks and invalid regexes are ignored', () => {
  assert.ok(!S.isUrlDisabled('https://a.com/', ['# a.com', '', '/(/']));
  assert.equal(S.isPatternValid('/(/'), false);
  assert.equal(S.isPatternValid('# whatever'), true);
});

test('presets only contain known keys', () => {
  for (const preset of Object.values(S.PRESETS)) for (const k of Object.keys(preset)) assert.ok(k in S.DEFAULTS, k);
});

test('fillTemplate replaces known placeholders only', () => {
  assert.equal(S.fillTemplate('{word} ({pinyin}) {other}', { word: '学习', pinyin: 'xuéxí' }), '学习 (xuéxí) {other}');
  assert.equal(S.fillTemplate('{word}{word}', { word: 'a' }), 'aa');
  assert.equal(S.fillTemplate('{sentence}', { sentence: '' }), '');
});

test('searchUrl fills %s with the encoded word', () => {
  assert.equal(S.searchUrl('https://example.com/search?q=%s', '学习'), 'https://example.com/search?q=%E5%AD%A6%E4%B9%A0');
  assert.equal(S.searchUrl(' https://example.com/wiki/%s ', 'a/b c'), 'https://example.com/wiki/a%2Fb%20c');
  assert.equal(S.searchUrl('https://example.com/?a=%s&b=%s', '&'), 'https://example.com/?a=%26&b=%26');
  assert.equal(S.searchUrl('http://localhost:5173/?q=%s', '中'), 'http://localhost:5173/?q=%E4%B8%AD');
});

test('searchUrl rejects templates without %s or an http(s) URL', () => {
  assert.equal(S.searchUrl('https://example.com/', '学'), null);
  assert.equal(S.searchUrl('example.com/?q=%s', '学'), null);
  assert.equal(S.searchUrl('javascript:alert(%s)', '学'), null);
  assert.equal(S.searchUrl('', '学'), null);
  assert.equal(S.searchUrl(undefined, '学'), null);
});

test('default search engines are valid', () => {
  for (const e of S.DEFAULT_SEARCH_ENGINES) assert.ok(S.searchUrl(e.url, '学习'), e.name);
  assert.equal(S.searchUrl(S.DEFAULT_SEARCH_ENGINES[0].url, '学习'),
    'https://www.google.com/search?q=%E5%AD%A6%E4%B9%A0+%E4%BB%80%E4%B9%88%E6%84%8F%E6%80%9D');
});

test('default prompts are well-formed and use known placeholders', () => {
  const known = new Set(['word', 'pinyin', 'definitions', 'sentence', 'language']);
  const ids = new Set();
  for (const p of S.DEFAULT_PROMPTS) {
    assert.ok(p.id && p.label && p.template, JSON.stringify(p));
    assert.ok(!ids.has(p.id), `duplicate id ${p.id}`);
    ids.add(p.id);
    for (const [, k] of p.template.matchAll(/\{(\w+)\}/g)) assert.ok(known.has(k), `${p.id}: {${k}}`);
  }
  assert.equal(S.DEFAULTS.aiPrompts, S.DEFAULT_PROMPTS);
});

test('aiEndpoint resolves presets, custom URLs and default models', () => {
  const base = { ...S.DEFAULTS };
  assert.deepEqual(S.aiEndpoint(base), { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: S.AI_PROVIDERS.openai.models[0] });
  assert.equal(S.aiEndpoint({ ...base, aiProvider: 'deepseek' }).model, 'deepseek-chat');
  assert.deepEqual(S.aiEndpoint({ ...base, aiProvider: 'custom', aiBaseUrl: ' http://localhost:11434/v1/ ', aiModel: 'qwen3' }),
    { provider: 'custom', baseUrl: 'http://localhost:11434/v1', model: 'qwen3' });
  assert.equal(S.aiEndpoint({ ...base, aiProvider: 'bogus' }).provider, 'openai');
});

test('the Ask template uses known placeholders and its id is free', () => {
  const known = new Set(['word', 'pinyin', 'definitions', 'sentence', 'language']);
  for (const [, k] of S.DEFAULTS.aiAskTemplate.matchAll(/\{(\w+)\}/g)) assert.ok(known.has(k), `{${k}}`);
  assert.ok(!S.DEFAULT_PROMPTS.some((p) => p.id === S.ASK_ID));
});
