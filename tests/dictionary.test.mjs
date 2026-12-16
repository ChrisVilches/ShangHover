import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../extension/shared/pinyin.js';
import { Dictionary, SortedTable } from '../extension/background/dictionary.js';

const read = (f) => fs.readFileSync(new URL(`../extension/data/${f}`, import.meta.url), 'utf8');
const dict = new Dictionary({ words: read('words.txt'), idx: read('words.idx'), chars: read('chars.txt'), hsk: read('hsk.txt') });

test('SortedTable binary search finds first, last and missing keys', () => {
  const t = new SortedTable('a\t1\nb\t2\nd\t4\n');
  assert.equal(t.get('a'), 'a\t1');
  assert.equal(t.get('d'), 'd\t4');
  assert.equal(t.get('c'), null);
  assert.equal(t.get(''), null);
  assert.equal(new SortedTable('').get('a'), null);
});

test('every index key resolves to an entry containing that key', () => {
  const lines = read('words.idx').split('\n').filter(Boolean);
  for (const line of lines.filter((_, i) => i % 997 === 0)) {
    const key = line.split('\t')[0];
    const entries = dict.entries(key);
    assert.ok(entries.length > 0, key);
    for (const e of entries) assert.ok(e.simp === key || e.trad === key, `${key} -> ${e.simp}`);
  }
});

test('longest match lookup returns longest word first and shorter prefixes after', () => {
  const res = dict.lookup('中华人民共和国成立了');
  assert.equal(res.groups[0].word, '中华人民共和国');
  assert.equal(res.matchLen, 7);
  assert.ok(res.groups.some((g) => g.word === '中华'));
  assert.equal(res.groups.at(-1).word, '中');
});

test('traditional text is found and paired with simplified', () => {
  const res = dict.lookup('學習中文');
  assert.equal(res.groups[0].word, '學習');
  const e = res.groups[0].entries[0];
  assert.equal(e.simp, '学习');
  assert.equal(e.trad, '學習');
  assert.equal(e.pinyin, 'xue2 xi2');
});

test('HSK info is attached', () => {
  const e = dict.entries('学习')[0];
  assert.equal(e.hsk.hsk2, '1');
  assert.ok(e.hsk.freq > 0);
});

test('detailed lookup includes character breakdown with both scripts', () => {
  const res = dict.lookupDetailed('漢字');
  assert.deepEqual(res.chars.map((c) => [c.simp, c.trad]), [['汉', '漢'], ['字', '字']]);
  assert.equal(res.chars[0].info.strokes, 5);
  assert.equal(res.chars[0].tradInfo.strokes, 14);
  assert.ok(res.chars[0].readings.some((r) => r.pinyin === 'han4'));
  assert.equal(res.chars[1].info.radical, '子');
});

test('no match returns empty result', () => {
  assert.deepEqual(dict.lookup('abc'), { matchLen: 0, groups: [] });
});

test('search handles chinese, pinyin and english', () => {
  assert.deepEqual(dict.search('图书馆很大').map((e) => e.simp).slice(0, 1), ['图书馆']);
  assert.ok(dict.search('nǐhǎo').some((e) => e.simp === '你好'));
  assert.ok(dict.search('ni3 hao3').some((e) => e.simp === '你好'));
  assert.ok(dict.search('library').some((e) => e.simp === '图书馆'));
});
