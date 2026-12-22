import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/shared/pinyin.js';
import '../extension/shared/bopomofo.js';

const B = globalThis.ZhBopomofo;
const syms = (...pinyins) => B.soundsOf(pinyins).map((s) => s.sym).join('');

test('covers exactly the 37 standard symbols, once each', () => {
  const all = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ';
  assert.equal(B.SOUNDS.map((s) => s.sym).join(''), all);
});

test('every sound has its fields filled in', () => {
  for (const s of B.SOUNDS) {
    for (const k of ['pinyin', 'ipa', 'place', 'hint', 'mouth', 'english', 'differs']) {
      assert.ok(typeof s[k] === 'string' && s[k], `${s.sym}.${k}`);
    }
    assert.ok([null, 'aspirated', 'unaspirated'].includes(s.aspiration), `${s.sym}.aspiration`);
    assert.ok(Array.isArray(s.notes), `${s.sym}.notes`);
    for (const [sym, why] of s.confuse) {
      assert.ok(B.SOUNDS.some((o) => o.sym === sym) && sym !== s.sym && why, `${s.sym} confuse ${sym}`);
      // The symbol is shown before the reason, so the reason doesn't repeat it.
      assert.ok(!why.startsWith(sym), `${s.sym} confuse ${sym}: ${why}`);
    }
  }
});

test("each sound's example word contains that sound", () => {
  for (const s of B.SOUNDS) {
    assert.ok(syms(s.example.pinyin).includes(s.sym), `${s.sym}: ${s.example.word} ${s.example.pinyin}`);
  }
});

test('sounds are listed once, in order of first appearance', () => {
  assert.equal(syms('ni3 hao3'), 'ㄋㄧㄏㄠ');
  assert.equal(syms('ma1 ma5'), 'ㄇㄚ');
  assert.equal(syms('xiao3 xiao3'), 'ㄒㄧㄠ');
  assert.equal(syms('zhong1 guo2'), 'ㄓㄨㄥㄍㄛ');
});

test('readings are merged in order', () => {
  assert.equal(syms('le5', 'liao3'), 'ㄌㄜㄧㄠ');
  assert.equal(syms('xing2', 'hang2'), 'ㄒㄧㄥㄏㄤ');
});

test('syllables without a written vowel and ü spellings', () => {
  assert.equal(syms('zhi1 shi5'), 'ㄓㄕ');
  assert.equal(syms('qu4'), 'ㄑㄩ');
  assert.equal(syms('nu:3'), 'ㄋㄩ');
  assert.equal(syms('yue4'), 'ㄩㄝ');
  assert.equal(syms('fu4 weng1'), 'ㄈㄨㄥ');
});

test('erhua, letters and non-standard symbols', () => {
  assert.equal(syms('na3 r5'), 'ㄋㄚㄦ');
  assert.equal(syms('wan2 r5'), 'ㄨㄢㄦ');
  assert.equal(syms('A A zhi4'), 'ㄓ');
  assert.equal(syms('ng2'), ''); // ㄫ isn't one of the 37
  assert.equal(syms(''), '');
});
