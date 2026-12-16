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
