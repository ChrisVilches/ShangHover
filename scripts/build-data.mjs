#!/usr/bin/env node
// Builds the dictionary data files bundled in extension/data/ from upstream sources.
//
// Sources (downloaded into .cache/sources/ on first run, reused afterwards):
//   - CC-CEDICT            word dictionary                 (CC BY-SA 4.0)
//   - Unihan database      strokes, radicals, variants     (Unicode License v3)
//   - Make Me a Hanzi      decomposition, etymology        (LGPL, dictionary.txt only)
//   - complete-hsk-vocabulary  HSK levels, frequency, POS  (MIT)
//
// Outputs (see docs/data-format.md for the exact layout):
//   extension/data/words.txt   one CEDICT entry per line: trad \t simp \t pinyin \t defs
//   extension/data/words.idx   sorted "key \t offsets" lines; offsets are base-36 UTF-16
//                              positions of the entry line inside words.txt
//   extension/data/chars.txt   sorted per-character info
//   extension/data/hsk.txt     simplified \t hsk3 \t hsk2 \t frequency rank \t POS
//
// Usage: node scripts/build-data.mjs [--refresh]   (--refresh re-downloads the sources)

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'sources');
const OUT = path.join(ROOT, 'extension', 'data');
const REFRESH = process.argv.includes('--refresh');

const SOURCES = {
  cedict: 'https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz',
  unihan: 'https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip',
  mmah: 'https://raw.githubusercontent.com/skishore/makemeahanzi/master/dictionary.txt',
  hsk: 'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json',
};

// The 214 Kangxi radicals, in order (radical number = index + 1).
const KANGXI =
  '一丨丶丿乙亅二亠人儿入八冂冖冫几凵刀力勹匕匚匸十卜卩厂厶又口囗土士夂夊夕大女子宀寸小尢尸屮山巛工己巾干幺广廴廾弋弓彐彡彳' +
  '心戈戶手支攴文斗斤方无日曰月木欠止歹殳毋比毛氏气水火爪父爻爿片牙牛犬玄玉瓜瓦甘生用田疋疒癶白皮皿目矛矢石示禸禾穴立' +
  '竹米糸缶网羊羽老而耒耳聿肉臣自至臼舌舛舟艮色艸虍虫血行衣襾見角言谷豆豕豸貝赤走足身車辛辰辵邑酉釆里金長門阜隶隹雨靑' +
  '非面革韋韭音頁風飛食首香馬骨高髟鬥鬯鬲鬼魚鳥鹵鹿麥麻黃黍黑黹黽鼎鼓鼠鼻齊齒龍龜龠';

async function fetchSource(name) {
  const url = SOURCES[name];
  const file = path.join(CACHE, path.basename(new URL(url).pathname));
  if (REFRESH || !fs.existsSync(file)) {
    console.log(`Downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}

const isHan = (ch) => /\p{Script=Han}/u.test(ch);
const clean = (s) => (s ?? '').replace(/[\t\n\r]+/g, ' ').trim();

// ---------------------------------------------------------------------------
// CC-CEDICT

function parseCedict(file) {
  const text = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8');
  const header = text.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('#!')).join('\n');
  const entries = [];
  const re = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/;
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const m = re.exec(line);
    if (!m) continue;
    // Some cross-references have "nu : 3" for "nu:3" ([nu : 3 hai2]), an upstream typo.
    const defs = m[4].replace(/([uU]) : ([1-5])/g, '$1:$2');
    entries.push({ trad: m[1], simp: m[2], pinyin: m[3], defs });
  }
  return { entries, header };
}

// Lower score sorts first among entries sharing a headword.
function entryScore(e, hsk) {
  let score = 0;
  if (!hsk.has(e.simp)) score += 4;
  if (/^[A-Z]/.test(e.pinyin)) score += 2; // proper nouns / surnames
  if (/^(old )?variant of|^see |^used in /.test(e.defs)) score += 1;
  return score;
}

function buildWords(entries, hsk) {
  const order = entries
    .map((e, i) => ({ e, i, s: entryScore(e, hsk) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.e);

  const lines = [];
  const index = new Map();
  let offset = 0;
  const addKey = (key, off) => {
    let list = index.get(key);
    if (!list) index.set(key, (list = []));
    if (!list.includes(off)) list.push(off);
  };
  for (const e of order) {
    const line = `${e.trad}\t${e.simp}\t${e.pinyin}\t${e.defs}\n`;
    lines.push(line);
    addKey(e.simp, offset);
    addKey(e.trad, offset);
    offset += line.length; // UTF-16 length, which is what String#slice uses at runtime
  }
  const keys = [...index.keys()].sort(); // default sort = UTF-16 code units, matches runtime `<`
  const idx = keys.map((k) => `${k}\t${index.get(k).map((o) => o.toString(36)).join(',')}\n`);
  return { words: lines.join(''), idx: idx.join(''), keyCount: keys.length };
}

// ---------------------------------------------------------------------------
// Unihan

function parseUnihan(file) {
  const wanted = new Set([
    'kTotalStrokes', 'kRSUnicode', 'kDefinition', 'kMandarin',
    'kSimplifiedVariant', 'kTraditionalVariant', 'kFrequency', 'kGradeLevel',
  ]);
  const data = new Map();
  for (const member of ['Unihan_IRGSources.txt', 'Unihan_DictionaryLikeData.txt', 'Unihan_Readings.txt', 'Unihan_Variants.txt']) {
    const text = execFileSync('unzip', ['-p', file, member], { maxBuffer: 1 << 28 }).toString('utf8');
    for (const line of text.split('\n')) {
      if (!line.startsWith('U+')) continue;
      const [cp, field, value] = line.split('\t');
      if (!wanted.has(field)) continue;
      const ch = String.fromCodePoint(parseInt(cp.slice(2), 16));
      let rec = data.get(ch);
      if (!rec) data.set(ch, (rec = {}));
      rec[field] = value;
    }
  }
  return data;
}

const variantChars = (v, self) =>
  (v ?? '')
    .split(' ')
    .filter(Boolean)
    .map((u) => String.fromCodePoint(parseInt(u.slice(2), 16)))
    .filter((c) => c !== self)
    .join('');

// ---------------------------------------------------------------------------
// Make Me a Hanzi

function parseMmah(file) {
  const data = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const rec = JSON.parse(line);
    data.set(rec.character, rec);
  }
  return data;
}

// ---------------------------------------------------------------------------
// HSK

function parseHsk(file) {
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  const data = new Map();
  for (const w of list) {
    const lvl = (prefix) => {
      const l = w.level.find((x) => x.startsWith(prefix + '-'));
      return l ? l.slice(prefix.length + 1) : '';
    };
    data.set(w.simplified, {
      hsk3: lvl('new'),
      hsk2: lvl('old'),
      freq: w.frequency ?? '',
      pos: (w.pos ?? []).join(','),
    });
  }
  return data;
}

// ---------------------------------------------------------------------------

function buildChars(entries, unihan, mmah) {
  const chars = new Set();
  for (const e of entries) for (const ch of e.trad + e.simp) if (isHan(ch)) chars.add(ch);
  for (const ch of mmah.keys()) if (isHan(ch)) chars.add(ch);

  const rows = [];
  for (const ch of [...chars].sort()) {
    const u = unihan.get(ch) ?? {};
    const m = mmah.get(ch) ?? {};
    const rs = (u.kRSUnicode ?? '').split(' ')[0]; // e.g. "85.5" or "85'.5"
    const rsm = /^(\d+)'*\.(-?\d+)/.exec(rs);
    const kangxi = rsm ? KANGXI[Number(rsm[1]) - 1] ?? '' : '';
    const radical = m.radical ?? kangxi;
    const decomposition = m.decomposition && !/^？$/.test(m.decomposition) ? m.decomposition : '';
    const row = [
      ch,
      (u.kTotalStrokes ?? '').split(' ')[0],
      radical,
      rsm ? `${rsm[1]}.${rsm[2]}` : '', // Kangxi radical number . residual strokes
      decomposition,
      m.etymology?.type ?? '',
      clean(m.etymology?.hint),
      clean(m.etymology?.phonetic),
      clean(m.etymology?.semantic),
      clean(u.kDefinition ?? m.definition),
      variantChars(u.kSimplifiedVariant, ch),
      variantChars(u.kTraditionalVariant, ch),
      u.kGradeLevel ?? '',
    ];
    rows.push(row.join('\t'));
  }
  return rows.join('\n') + '\n';
}

function buildHsk(hsk) {
  return [...hsk.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([w, h]) => `${w}\t${h.hsk3}\t${h.hsk2}\t${h.freq}\t${h.pos}`)
    .join('\n') + '\n';
}

async function main() {
  if ([...KANGXI].length !== 214) throw new Error('Kangxi radical table must have 214 entries');
  const files = {};
  for (const name of Object.keys(SOURCES)) files[name] = await fetchSource(name);

  console.log('Parsing sources...');
  const { entries, header } = parseCedict(files.cedict);
  const unihan = parseUnihan(files.unihan);
  const mmah = parseMmah(files.mmah);
  const hsk = parseHsk(files.hsk);

  const { words, idx, keyCount } = buildWords(entries, hsk);
  const chars = buildChars(entries, unihan, mmah);

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'words.txt'), words);
  fs.writeFileSync(path.join(OUT, 'words.idx'), idx);
  fs.writeFileSync(path.join(OUT, 'chars.txt'), chars);
  fs.writeFileSync(path.join(OUT, 'hsk.txt'), buildHsk(hsk));
  fs.writeFileSync(
    path.join(OUT, 'meta.json'),
    JSON.stringify(
      {
        built: new Date().toISOString(),
        cedict: { entries: entries.length, keys: keyCount, header },
        chars: chars.split('\n').length - 1,
        hsk: hsk.size,
      },
      null,
      2,
    ) + '\n',
  );
  for (const f of fs.readdirSync(OUT)) {
    console.log(`  ${f.padEnd(10)} ${(fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(2)} MB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
