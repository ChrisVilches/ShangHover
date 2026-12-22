// Pinyin helpers shared by the background, content script and extension pages.
// Plain script (not a module) so it can be listed in content_scripts; it also works
// when imported for side effects from an ES module. Exposes globalThis.ZhPinyin.
(() => {
  const MARKS = {
    a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ',
    A: 'ĀÁǍÀ', E: 'ĒÉĚÈ', I: 'ĪÍǏÌ', O: 'ŌÓǑÒ', U: 'ŪÚǓÙ', Ü: 'ǕǗǙǛ',
  };

  // Splits a CEDICT syllable like "lu:4" into { base: "lü", tone: 4 }.
  // Tone is 0 when the syllable has no tone digit (letters, numbers, punctuation).
  // Known limitation: any letters followed by 1-5 count as a syllable, so a reading token
  // such as "A4" or "MP3" would become "À" or "MP". None is in the current data. "ê" isn't
  // accepted (CEDICT doesn't write it), so FINALS.ê is never used.
  function parseSyllable(raw) {
    const m = /^([A-Za-zü:]+?)([1-5])$/.exec(raw);
    const base = (m ? m[1] : raw).replace(/u:/g, 'ü').replace(/U:/g, 'Ü');
    return { base, tone: m ? Number(m[2]) : 0, raw };
  }

  // Applies the tone mark following standard rules: a/e take the mark, "ou" marks the o,
  // otherwise the last vowel is marked.
  function markSyllable(base, tone) {
    if (tone < 1 || tone > 4) return base;
    let idx = base.search(/[aeAE]/);
    if (idx < 0) idx = base.search(/o(?=u)|O(?=u)/i);
    if (idx < 0) {
      for (let i = base.length - 1; i >= 0; i--) {
        if (MARKS[base[i]]) { idx = i; break; }
      }
    }
    if (idx < 0) return base;
    return base.slice(0, idx) + MARKS[base[idx]][tone - 1] + base.slice(idx + 1);
  }

  // --- Zhuyin (bopomofo) -------------------------------------------------

  const INITIALS = {
    b: 'ㄅ', p: 'ㄆ', m: 'ㄇ', f: 'ㄈ', d: 'ㄉ', t: 'ㄊ', n: 'ㄋ', l: 'ㄌ', g: 'ㄍ', k: 'ㄎ', h: 'ㄏ',
    j: 'ㄐ', q: 'ㄑ', x: 'ㄒ', zh: 'ㄓ', ch: 'ㄔ', sh: 'ㄕ', r: 'ㄖ', z: 'ㄗ', c: 'ㄘ', s: 'ㄙ',
  };
  const FINALS = {
    a: 'ㄚ', o: 'ㄛ', e: 'ㄜ', ê: 'ㄝ', ai: 'ㄞ', ei: 'ㄟ', ao: 'ㄠ', ou: 'ㄡ', an: 'ㄢ', en: 'ㄣ',
    ang: 'ㄤ', eng: 'ㄥ', ong: 'ㄨㄥ', er: 'ㄦ', i: 'ㄧ', ia: 'ㄧㄚ', ie: 'ㄧㄝ', iao: 'ㄧㄠ', iu: 'ㄧㄡ',
    ian: 'ㄧㄢ', in: 'ㄧㄣ', iang: 'ㄧㄤ', ing: 'ㄧㄥ', iong: 'ㄩㄥ', u: 'ㄨ', ua: 'ㄨㄚ', uo: 'ㄨㄛ',
    uai: 'ㄨㄞ', ui: 'ㄨㄟ', uan: 'ㄨㄢ', un: 'ㄨㄣ', uang: 'ㄨㄤ', ü: 'ㄩ', üe: 'ㄩㄝ', üan: 'ㄩㄢ',
    ün: 'ㄩㄣ', r: 'ㄦ', io: 'ㄧㄛ', m: 'ㄇ', n: 'ㄋ', ng: 'ㄫ',
    // weng (翁) and yai (崖, archaic reading) once the w or y is undone
    ueng: 'ㄨㄥ', iai: 'ㄧㄞ',
  };
  const ZHUYIN_TONES = ['', '', 'ˊ', 'ˇ', 'ˋ', ''];

  function zhuyinSyllable(base, tone) {
    let s = base.toLowerCase();
    if (!/^[a-zü]+$/.test(s)) return null;
    // y/w spellings -> underlying finals
    if (s[0] === 'y') {
      s = s.slice(1);
      if (s.startsWith('u')) s = 'ü' + s.slice(1);
      else if (!s.startsWith('i')) s = 'i' + s;
      if (s === 'iou') s = 'iu';
    } else if (s[0] === 'w') {
      s = s.slice(1);
      if (!s.startsWith('u')) s = 'u' + s;
      if (s === 'uei') s = 'ui';
      if (s === 'uen') s = 'un';
    }
    let initial = '';
    // ng (嗯 ńg) is a final on its own, not n + g
    const im = s === 'ng' ? null : /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])(?=.)/.exec(s);
    if (im) {
      initial = im[1];
      s = s.slice(initial.length);
    }
    if (/^[jqx]$/.test(initial) && s.startsWith('u')) s = 'ü' + s.slice(1);
    let out = initial ? INITIALS[initial] : '';
    // zhi, chi, shi, ri, zi, ci, si have no written final in zhuyin
    if (!(s === 'i' && /^(zh|ch|sh|r|z|c|s)$/.test(initial))) {
      const fin = FINALS[s];
      if (fin === undefined) return null;
      out += fin;
    }
    if (!out) return null;
    return tone === 5 ? '˙' + out : out + (ZHUYIN_TONES[tone] ?? '');
  }

  // --- Public API ----------------------------------------------------------

  // CEDICT sometimes runs a cross-reference's syllables together ("xia4zai4",
  // "yi1mo2-yi1yang4"). Only tokens made entirely of toned syllables are split, so tokens
  // such as "4S" stay whole.
  const RUN_TOGETHER = /^(?:[A-Za-zü:]+[1-5]-?)+$/;

  function tokens(pinyin) {
    return pinyin
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((t) => (RUN_TOGETHER.test(t) ? t.split(/(?<=[1-5])-?(?=[A-Za-zü])/) : [t]));
  }

  // Returns [{ text, tone, raw }] for a CEDICT pinyin string, formatted in `style`:
  // 'marks' (nǐ hǎo), 'numbers' (ni3 hao3) or 'zhuyin' (ㄋㄧˇ ㄏㄠˇ).
  // CEDICT's "xx5" (a character with no reading, or "something" in 就…[jiu4 xx5]) becomes
  // "…". In zhuyin, erhua "r5" is joined to the syllable before it with no tone mark
  // (哪兒 ㄋㄚˇㄦ), as Taiwan's MOE dictionaries write it.
  function syllables(pinyin, style = 'marks') {
    const out = [];
    for (const raw of tokens(pinyin)) {
      const { base, tone } = parseSyllable(raw);
      const prev = out[out.length - 1];
      if (tone && /^xx$/i.test(base)) {
        out.push({ text: '…', tone: 0, raw });
      } else if (style === 'zhuyin' && raw.toLowerCase() === 'r5' && prev?.tone) {
        prev.text += 'ㄦ';
        prev.raw += ` ${raw}`;
      } else {
        let text;
        if (style === 'numbers') text = tone ? base + tone : base;
        // A syllable the rules can't convert falls back to its pinyin, without the tone
        // mark and without any warning. Rerun the check in docs/data-format.md after a
        // data refresh.
        else if (style === 'zhuyin') text = (tone && zhuyinSyllable(base, tone)) || base;
        else text = markSyllable(base, tone);
        out.push({ text, tone, raw });
      }
    }
    return out;
  }

  function format(pinyin, style = 'marks') {
    return syllables(pinyin, style).map((s) => s.text).join(' ');
  }

  globalThis.ZhPinyin = { parseSyllable, markSyllable, zhuyinSyllable, syllables, format };
})();
