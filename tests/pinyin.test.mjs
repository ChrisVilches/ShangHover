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
  assert.equal(P.format('fu4 weng1 Weng1', 'zhuyin'), 'ㄈㄨˋ ㄨㄥ ㄨㄥ');
  assert.equal(P.format('yai2', 'zhuyin'), 'ㄧㄞˊ');
  assert.equal(P.format('ng2 hng5', 'zhuyin'), 'ㄫˊ ˙ㄏㄫ');
});

test('zhuyin joins erhua to the syllable before it', () => {
  assert.equal(P.format('yi1 xia4 r5', 'zhuyin'), 'ㄧ ㄒㄧㄚˋㄦ');
  assert.equal(P.format('de5 r5', 'zhuyin'), '˙ㄉㄜㄦ');
  assert.equal(P.format('r5', 'zhuyin'), '˙ㄦ');
  assert.equal(P.format('yi1 xia4 r5'), 'yī xià r');
  assert.deepEqual(P.syllables('na3 r5', 'zhuyin'), [{ text: 'ㄋㄚˇㄦ', tone: 3, raw: 'na3 r5' }]);
});

test('run-together cross-references are split', () => {
  assert.equal(P.format('le4se4tong3'), 'lè sè tǒng');
  assert.equal(P.format('yi1mo2-yi1yang4', 'zhuyin'), 'ㄧ ㄇㄛˊ ㄧ ㄧㄤˋ');
  assert.equal(P.format('nu:3hai2', 'numbers'), 'nü3 hai2');
  assert.equal(P.format('ka3 la1 O K 4S tuh-ku'), 'kǎ lā O K 4S tuh-ku');
});

test('the xx5 placeholder is shown as an ellipsis', () => {
  assert.equal(P.format('jiu4 xx5'), 'jiù …');
  assert.equal(P.format('xx5 de5', 'zhuyin'), '… ˙ㄉㄜ');
  assert.deepEqual(P.syllables('xx5').map((s) => s.tone), [0]);
});

test('syllables report tones for colouring', () => {
  assert.deepEqual(P.syllables('ni3 hao5').map((s) => s.tone), [3, 5]);
  assert.deepEqual(P.syllables('A A1').map((s) => s.tone), [0, 1]);
});
