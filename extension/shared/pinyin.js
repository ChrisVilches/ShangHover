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
    const im = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs])(?=.)/.exec(s);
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

  // Returns [{ text, tone, raw }] for a CEDICT pinyin string, formatted in `style`:
  // 'marks' (nǐ hǎo), 'numbers' (ni3 hao3) or 'zhuyin' (ㄋㄧˇ ㄏㄠˇ).
  function syllables(pinyin, style = 'marks') {
    return pinyin
      .split(/\s+/)
      .filter(Boolean)
      .map((raw) => {
        const { base, tone } = parseSyllable(raw);
        let text;
        if (style === 'numbers') text = tone ? base + tone : base;
        else if (style === 'zhuyin') text = (tone && zhuyinSyllable(base, tone)) || base;
        else text = markSyllable(base, tone);
        return { text, tone, raw };
      });
  }

  function format(pinyin, style = 'marks') {
    return syllables(pinyin, style).map((s) => s.text).join(' ');
  }

  // Normalizes user-typed pinyin for searching: lowercase, no tones/spaces, ü -> v.
  function normalizeForSearch(text) {
    return text
      .normalize('NFD')
      .replace(/u:/g, 'v')
      .replace(/u\u0308/g, 'v')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[1-5\s'·-]/g, '')
      .toLowerCase();
  }

  globalThis.ZhPinyin = { parseSyllable, markSyllable, zhuyinSyllable, syllables, format, normalizeForSearch };
})();
