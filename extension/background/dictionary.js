// Dictionary lookups over the bundled data files (see docs/data-format.md).
//
// The data files are kept as plain strings and searched in place: every index file is
// sorted by its first column, so a lookup is a binary search over line boundaries with
// no up-front parsing. Loading the dictionary therefore costs one fetch + UTF-8 decode
// per file, which matters because MV3 background workers are torn down when idle.

const HAN = /\p{Script=Han}/u;

// A sorted, newline-separated, tab-delimited text table searched by its first column.
export class SortedTable {
  constructor(text) {
    this.text = text;
  }

  // Returns the full line (without trailing newline) whose first column equals `key`.
  get(key) {
    const t = this.text;
    let lo = 0;
    let hi = t.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const start = mid === 0 ? 0 : t.lastIndexOf('\n', mid - 1) + 1;
      let tab = t.indexOf('\t', start);
      let end = t.indexOf('\n', start);
      if (end < 0) end = t.length;
      if (tab < 0 || tab > end) tab = end;
      const k = t.slice(start, tab);
      if (k === key) return t.slice(start, end);
      if (key < k) hi = start;
      else lo = end + 1;
    }
    return null;
  }

  getFields(key) {
    const line = this.get(key);
    return line === null ? null : line.split('\t');
  }
}

export class Dictionary {
  // words: words.txt, idx: words.idx, chars: chars.txt, hsk: hsk.txt (all as strings)
  constructor({ words, idx, chars, hsk }) {
    this.words = words;
    this.idx = new SortedTable(idx);
    this.chars = new SortedTable(chars);
    this.hsk = new SortedTable(hsk);
    this.maxKeyLength = 20;
  }

  entryAt(offset) {
    const end = this.words.indexOf('\n', offset);
    const [trad, simp, pinyin, defs] = this.words.slice(offset, end < 0 ? undefined : end).split('\t');
    return { trad, simp, pinyin, defs: defs.split('/'), hsk: this.hskInfo(simp) };
  }

  hskInfo(simp) {
    const f = this.hsk.getFields(simp);
    if (!f) return null;
    return { hsk3: f[1], hsk2: f[2], freq: f[3] ? Number(f[3]) : null, pos: f[4] ? f[4].split(',') : [] };
  }

  // All entries whose simplified or traditional headword is exactly `word`.
  entries(word) {
    const f = this.idx.getFields(word);
    if (!f) return [];
    return f[1].split(',').map((o) => this.entryAt(parseInt(o, 36)));
  }

  charInfo(ch) {
    const f = this.chars.getFields(ch);
    if (!f) return null;
    const [, strokes, radical, rs, decomposition, etymType, etymHint, etymPhonetic, etymSemantic, definition, simpVariants, tradVariants, grade] = f;
    return {
      char: ch,
      strokes: strokes ? Number(strokes) : null,
      radical,
      radicalNumber: rs ? Number(rs.split('.')[0]) : null,
      residualStrokes: rs ? Number(rs.split('.')[1]) : null,
      decomposition,
      etymology: etymType ? { type: etymType, hint: etymHint, phonetic: etymPhonetic, semantic: etymSemantic } : null,
      definition,
      simplifiedVariants: simpVariants,
      traditionalVariants: tradVariants,
      grade: grade ? Number(grade) : null,
    };
  }

  // Readings of a single character from its own CEDICT entries.
  charReadings(ch) {
    return this.entries(ch).map((e) => ({ trad: e.trad, simp: e.simp, pinyin: e.pinyin, defs: e.defs }));
  }

  // Longest-prefix lookup of the text under the cursor.
  // Returns { matchLen, groups: [{ word, entries }] } with the longest match first,
  // followed by shorter prefixes that are also dictionary words.
  lookup(text, { maxGroups = 8 } = {}) {
    const groups = [];
    const seen = new Set();
    const limit = Math.min(text.length, this.maxKeyLength);
    for (let len = limit; len > 0 && groups.length < maxGroups; len--) {
      const word = text.slice(0, len);
      const entries = this.entries(word).filter((e) => {
        const id = e.trad + '\t' + e.simp + '\t' + e.pinyin;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      if (entries.length) groups.push({ word, entries });
    }
    return { matchLen: groups.length ? groups[0].word.length : 0, groups };
  }

  // Per-character breakdown of a headword, pairing simplified/traditional forms.
  characters(entry) {
    const simp = [...entry.simp];
    const trad = [...entry.trad];
    const out = [];
    for (let i = 0; i < simp.length; i++) {
      const s = simp[i];
      const t = trad[i] ?? s;
      if (!HAN.test(s) && !HAN.test(t)) continue;
      out.push({
        simp: s,
        trad: t,
        info: this.charInfo(s),
        tradInfo: t !== s ? this.charInfo(t) : null,
        readings: this.charReadings(t !== s ? t : s).filter((r) => r.simp === s || r.trad === t),
      });
    }
    return out;
  }

  // Full result for the popup: lookup + character breakdown of the best match.
  lookupDetailed(text, opts) {
    const res = this.lookup(text, opts);
    res.chars = res.groups.length ? this.characters(res.groups[0].entries[0]) : [];
    return res;
  }

  // Free-text search used by the toolbar popup. Chinese input is segmented greedily;
  // other input is matched against pinyin (tones optional) and English definitions.
  search(query, { limit = 40 } = {}) {
    const q = query.trim();
    if (!q) return [];
    if (HAN.test(q)) {
      const results = [];
      let i = 0;
      while (i < q.length && results.length < limit) {
        const res = this.lookup(q.slice(i), { maxGroups: 1 });
        if (res.matchLen) {
          results.push(...res.groups[0].entries);
          i += res.matchLen;
        } else {
          i++;
        }
      }
      return results.slice(0, limit);
    }
    const norm = globalThis.ZhPinyin.normalizeForSearch(q);
    const english = new RegExp(`(^|[^a-z])${q.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`, 'i');
    const exactPinyin = [];
    const englishHits = [];
    const lines = this.words;
    let pos = 0;
    while (pos < lines.length && exactPinyin.length < limit) {
      let end = lines.indexOf('\n', pos);
      if (end < 0) end = lines.length;
      const line = lines.slice(pos, end);
      const t1 = line.indexOf('\t');
      const t2 = line.indexOf('\t', t1 + 1);
      const t3 = line.indexOf('\t', t2 + 1);
      const pinyin = line.slice(t2 + 1, t3);
      if (globalThis.ZhPinyin.normalizeForSearch(pinyin) === norm) exactPinyin.push(pos);
      else if (englishHits.length < limit && english.test(line.slice(t3 + 1))) englishHits.push(pos);
      pos = end + 1;
    }
    return [...exactPinyin, ...englishHits].slice(0, limit).map((o) => this.entryAt(o));
  }
}

// Loads the bundled data files. `getURL` maps a data file path to a fetchable URL.
export async function loadDictionary(getURL) {
  const files = ['words.txt', 'words.idx', 'chars.txt', 'hsk.txt'];
  const [words, idx, chars, hsk] = await Promise.all(
    files.map(async (f) => {
      const res = await fetch(getURL(`data/${f}`));
      if (!res.ok) throw new Error(`Failed to load ${f}: ${res.status}`);
      return res.text();
    }),
  );
  return new Dictionary({ words, idx, chars, hsk });
}
