import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/shared/pinyin.js';

const P = globalThis.ZhPinyin;

test('tone marks follow placement rules', () => {
  assert.equal(P.format('ni3 hao3'), 'nǐ hǎo');
  assert.equal(P.format('lu:4 se4'), 'lǜ sè');
  assert.equal(P.format('Lu:3'), 'Lǚ');
  assert.equal(P.format('dou1 gui4'), 'dōu guì');
  assert.equal(P.format('xiu1 shui3'), 'xiū shuǐ');
  assert.equal(P.format('de5 r5'), 'de r');
  assert.equal(P.format('san1 D da3 yin4'), 'sān D dǎ yìn');
});

test('number style keeps digits and converts u:', () => {
  assert.equal(P.format('lu:4 se4', 'numbers'), 'lü4 se4');
  assert.equal(P.format('ma5', 'numbers'), 'ma5');
});

test('zhuyin conversion', () => {
  assert.equal(P.format('ni3 hao3', 'zhuyin'), 'ㄋㄧˇ ㄏㄠˇ');
  assert.equal(P.format('zhong1 wen2', 'zhuyin'), 'ㄓㄨㄥ ㄨㄣˊ');
  assert.equal(P.format('shi4 ma5', 'zhuyin'), 'ㄕˋ ˙ㄇㄚ');
  assert.equal(P.format('xue2 sheng5', 'zhuyin'), 'ㄒㄩㄝˊ ˙ㄕㄥ');
  assert.equal(P.format('yong4 you3 yi1', 'zhuyin'), 'ㄩㄥˋ ㄧㄡˇ ㄧ');
  assert.equal(P.format('wei4 wen4 lu:4', 'zhuyin'), 'ㄨㄟˋ ㄨㄣˋ ㄌㄩˋ');
  assert.equal(P.format('jiu3 qu4 juan1', 'zhuyin'), 'ㄐㄧㄡˇ ㄑㄩˋ ㄐㄩㄢ');
  assert.equal(P.format('zi4 ci2 er2', 'zhuyin'), 'ㄗˋ ㄘˊ ㄦˊ');
});

test('syllables report tones for colouring', () => {
  assert.deepEqual(P.syllables('ni3 hao5').map((s) => s.tone), [3, 5]);
  assert.deepEqual(P.syllables('A A1').map((s) => s.tone), [0, 1]);
});

test('search normalization strips tones and spacing', () => {
  assert.equal(P.normalizeForSearch('Nǐ hǎo'), 'nihao');
  assert.equal(P.normalizeForSearch('lu:4 se4'), 'lvse');
  assert.equal(P.normalizeForSearch('lǜsè'), 'lvse');
});
