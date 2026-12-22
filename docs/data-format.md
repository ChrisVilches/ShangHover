# Bundled data

`scripts/build-data.mjs` downloads the sources into `.cache/sources/` (git-ignored) and
writes the files below into `extension/data/`. The generated files are committed so the
extension can be installed straight from the repository.

| File | Size | Rows | Source |
|---|---|---|---|
| `words.txt` | 9.3 MB | 125,591 | CC-CEDICT |
| `words.idx` | 3.0 MB | 198,952 keys | derived from CC-CEDICT |
| `chars.txt` | 1.1 MB | 14,534 | Unihan + Make Me a Hanzi |
| `hsk.txt` | 0.2 MB | 11,470 | complete-hsk-vocabulary |
| `meta.json` | small | n/a | build info (counts, CC-CEDICT release header) |

All files are UTF-8, `\n`-terminated, tab-separated.

## `words.txt`

One CC-CEDICT entry per line:

```
trad \t simp \t pinyin \t def1/def2/...
學習	学习	xue2 xi2	to learn; to study
```

Pinyin is kept in CC-CEDICT's numbered form (`lu:4`, `r5`) and formatted at render time.
The definitions are copied as they are, except that the upstream typo `nu : 3` (with
spaces) in some cross-references is written `nu:3`.
Entries are ordered so that, among entries sharing a headword, the most useful come
first. The score (lower is better) adds:
- +4 if the simplified word is not in the HSK list
- +2 if the pinyin is capitalised (proper nouns, surnames)
- +1 if the definition starts with "variant of", "see ", "used in "

## `words.idx`

Sorted by key using JavaScript's default string order (UTF-16 code units), which is the
same order `<` uses at runtime:

```
key \t offset,offset,...
學習	3kvr2
```

Each key is a simplified or a traditional headword. Offsets are **base-36 UTF-16
positions** of the entry's line in `words.txt`, so the runtime can `slice()` the line
directly out of the file string.

## `chars.txt`

Sorted by character. Columns:

| # | Field | Example (麼) |
|---|---|---|
| 0 | character | `麼` |
| 1 | total strokes (Unihan `kTotalStrokes`) | `14` |
| 2 | radical (Make Me a Hanzi, else Kangxi radical from `kRSUnicode`) | `麻` |
| 3 | Kangxi radical number . residual strokes | `200.3` |
| 4 | decomposition (Ideographic Description Sequence) | `⿸麻幺` |
| 5 | etymology type: pictographic / ideographic / pictophonetic | `pictophonetic` |
| 6 | etymology hint | `one` |
| 7 | phonetic component | `麻` |
| 8 | semantic component | `幺` |
| 9 | definition (Unihan `kDefinition`, else Make Me a Hanzi) | `interrogative final particle; …` |
| 10 | simplified variants (excluding itself) | `么` |
| 11 | traditional variants (excluding itself) | |
| 12 | Unihan grade level (HK primary school grade) | `1` |

## `hsk.txt`

```
simplified \t HSK3.0 level \t HSK2.0 level \t frequency rank \t POS tags (comma-separated)
学习	1	1	789	v,vn
```

HSK 3.0 level `7` stands for the combined levels 7–9. POS tags are ICTCLAS codes
(`n`, `v`, `vn`, `nr`, …), mapped to names in `shared/render.js`.

## Lookup algorithm

`SortedTable.get(key)` binary-searches a sorted text file without splitting it into lines:

```
lo = 0, hi = text.length
while lo < hi:
    mid   = (lo + hi) / 2
    start = start of the line containing mid      (lastIndexOf '\n')
    k     = text[start : next '\t']
    if k == key: return line
    if key < k:  hi = start
    else:        lo = end of line + 1
```

Each step strictly shrinks `[lo, hi)`, so the search finishes in about 18 string
comparisons for 200k keys.

`Dictionary.lookup(text)` tries prefixes of the hovered text from longest (20 UTF-16
units) to shortest and collects every prefix that is a key. The longest becomes the main
match (its length is what gets highlighted) and the rest become "also contains". Entries
already shown under a longer key are de-duplicated by `(trad, simp, pinyin)`.

`Dictionary.characters(entry)` pairs the simplified and traditional characters by
position (CC-CEDICT headwords have equal length in both scripts) and attaches character
data plus the single-character CC-CEDICT readings that match that pairing.

## Updating the data

```sh
npm run build:data -- --refresh   # download the latest sources and rebuild
npm test                          # sanity-check lookups against the new data
```

### What a refresh can break

The pinyin is formatted by rules in `extension/shared/pinyin.js`, so it relies on how
CC-CEDICT writes pinyin today. `npm test` doesn't run the whole dictionary through it.
After a refresh, watch for:

- **Syllables the Zhuyin converter doesn't know.** A syllable that can't be converted
  is shown as bare pinyin without its tone, in the middle of the Zhuyin (this is how
  every *weng* used to look), and is left out of the pronunciation guide. Nothing is
  logged. To check, run every pinyin field and bracketed cross-reference through
  `ZhPinyin.syllables(pinyin, 'zhuyin')` and look for toned syllables whose text still
  has Latin letters. With the current data there are none.
- **Letters followed by a digit from 1 to 5** are taken for a pinyin syllable. A future
  headword reading with a token such as `A4` or `MP3` would show as `À` and `MP`.
- **Upstream conventions the code depends on:** `xx5` for "no reading", erhua written as
  a separate `r5`, `u:` for ü, and spaces between syllables. Run-together syllables
  (`xia4zai4`) are split only when the whole token is toned pinyin.
- **The `nu : 3` typo fix** only covers that exact pattern (`u`, space, colon, space,
  digit). It does nothing once upstream fixes the typo, and other malformed
  cross-references are copied as they are.
