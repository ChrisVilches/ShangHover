// Builds the dictionary popup DOM from a lookup result. Shared by the in-page popup
// (rendered inside a shadow root) and the options preview. Plain script exposing
// globalThis.ZhRender. All text is inserted with textContent; no HTML strings.
(() => {
  const HAN_RUN = '[\\p{Script=Han}\\u3007\\u00b7\\uff0c·]+';
  // "傳統|传统[chuan2 tong3]", "字[zi4]" or a bare "[pin1 yin1]" inside a definition.
  // A bare reference with a hyphen ("[zhu1yun2-she2jian4]", three in the data) isn't
  // matched and stays raw text.
  const REF = new RegExp(`(${HAN_RUN})(?:\\|(${HAN_RUN}))?\\[([^\\]]+)\\]|\\[([a-zA-Z:1-5 ]+)\\]`, 'gu');

  const POS = {
    n: 'noun', nr: 'person name', ns: 'place name', nt: 'organisation', nz: 'proper noun', nx: 'noun',
    v: 'verb', vd: 'verb', vn: 'verbal noun', a: 'adjective', ad: 'adverbial adj.', an: 'nominal adj.',
    d: 'adverb', m: 'numeral', q: 'measure word', r: 'pronoun', p: 'preposition', c: 'conjunction',
    u: 'particle', y: 'modal particle', e: 'interjection', o: 'onomatopoeia', t: 'time word',
    f: 'locative', s: 'place word', i: 'idiom', l: 'set phrase', j: 'abbreviation', b: 'attributive',
    z: 'descriptive', k: 'suffix', h: 'prefix', x: 'other', g: 'morpheme', w: 'punctuation',
  };

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  // Speaker icon button; ZhTts.attach() handles the clicks. Soniox reads simplified text.
  function speakButton(simp, s, cls = 'speak') {
    if (!s.ttsAvailable) return null;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z');
    svg.append(path);
    return h('button', { type: 'button', class: cls, 'data-speak': simp, title: `Play pronunciation (${simp})`, 'aria-label': `Play pronunciation of ${simp}` }, svg);
  }

  function sparkle() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'sparkle');
    for (const d of ['M10 3l1.9 5.1L17 10l-5.1 1.9L10 17l-1.9-5.1L3 10l5.1-1.9z', 'M18.5 13l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z']) {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  // Prompt links at the bottom of the popup, after "Ask" (a question typed by the
  // reader); ZhAi handles the clicks.
  function aiBar(s) {
    if (!s.aiAvailable || !(s.aiAsk || s.aiPrompts?.length)) return null;
    return h('footer', { class: 'ai-bar' },
      s.aiAsk ? h('button', {
        type: 'button', class: 'ai-prompt', 'data-ai-prompt': ZhSettings.ASK_ID, 'data-ai-label': 'Ask', 'data-ai-ask': '',
        // The question box shows the sentence only when the template sends it.
        'data-ai-sentence': String(s.aiAskTemplate ?? '').includes('{sentence}'),
        title: 'Ask AI your own question about this word',
      }, sparkle(), h('span', { text: 'Ask' })) : null,
      s.aiPrompts.map((p) => h('button', {
        type: 'button', class: 'ai-prompt', 'data-ai-prompt': p.id, 'data-ai-label': p.label, title: `Ask AI: ${p.label}`,
      }, sparkle(), h('span', { text: p.label }))));
  }

  function magnifier() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'magnifier');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3 20 20');
    svg.append(path);
    return svg;
  }

  // Links that search the web for the word (settings.searchEngines). They are plain links,
  // so a click opens the search in this tab and a middle or Ctrl click in a new one. No
  // referrer, so the search site isn't told which page the word came from.
  function searchBar(word, s) {
    const links = (s.searchEngines ?? [])
      .map((e) => ({ name: e.name, href: ZhSettings.searchUrl(e.url, word) }))
      .filter((l) => l.href);
    if (!links.length) return null;
    return h('nav', { class: 'search-bar', 'aria-label': `Search for ${word}` },
      magnifier(),
      links.flatMap((l, i) => [
        i ? h('span', { class: 'search-sep', 'aria-hidden': 'true', text: '·' }) : null,
        h('a', { class: 'search-link', href: l.href, rel: 'noreferrer', title: `Search for ${word} on ${l.name}`, text: l.name }),
      ]));
  }

  // ---------------------------------------------------------------------------
  // Pieces

  function pinyinEl(pinyin, s, cls = 'pinyin') {
    const make = (style) =>
      h('span', { class: `${cls} ${style === 'zhuyin' ? 'zhuyin' : ''}` },
        ZhPinyin.syllables(pinyin, style).flatMap((syl, i) => [
          i ? ' ' : null,
          h('span', { class: s.toneColors && syl.tone ? `tone tone${syl.tone}` : 'tone', text: syl.text }),
        ]));
    if (s.pinyinStyle === 'marks+zhuyin') return h('span', { class: 'pinyin-pair' }, make('marks'), make('zhuyin'));
    if (s.pinyinStyle === 'marks+zhuyin-inline') return h('span', { class: 'pinyin-pair inline' }, make('marks'), make('zhuyin'));
    return make(s.pinyinStyle);
  }

  // The reading of a headword or character, or null when CEDICT gives it none ("xx5" for
  // 々 or 働), rather than a row of "…".
  function readingEl(pinyin, s) {
    return /^(xx5\s*)+$/i.test(pinyin.trim()) ? null : pinyinEl(pinyin, s);
  }

  // Headword characters; characters that differ between scripts get the "diff" class.
  function scriptSpan(text, other, lang, cls) {
    const a = [...text];
    const b = [...other];
    return h('span', { class: cls, lang },
      a.map((ch, i) => h('span', { class: ch !== b[i] ? 'diff' : null, text: ch })));
  }

  // Both scripts are shown only when they differ.
  function headwordEl(entry, s, cls = 'hw') {
    const simp = () => scriptSpan(entry.simp, entry.trad, 'zh-Hans', 'simp');
    const trad = () => scriptSpan(entry.trad, entry.simp, 'zh-Hant', 'trad');
    let parts;
    if (s.scriptMode === 'simplified') parts = [simp()];
    else if (s.scriptMode === 'traditional') parts = [trad()];
    else if (entry.simp === entry.trad) parts = [s.primaryScript === 'traditional' ? trad() : simp()];
    else {
      parts = s.primaryScript === 'traditional' ? [trad(), simp()] : [simp(), trad()];
      parts.splice(1, 0, h('span', { class: 'sep', text: '｜' }));
    }
    return h('span', { class: cls }, parts);
  }

  // Formats inline references like 传统|傳統[chuan2 tong3] according to settings.
  function richText(text, s) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(REF)) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[4]) {
        out.push('[', pinyinEl(m[4], s, 'pinyin inline'), ']');
      } else {
        const trad = m[1];
        const simp = m[2] ?? m[1];
        const word =
          s.scriptMode === 'traditional' ? trad
          : s.scriptMode === 'simplified' ? simp
          : trad === simp ? trad
          : s.primaryScript === 'traditional' ? `${trad}|${simp}` : `${simp}|${trad}`;
        out.push(h('span', { class: 'ref', lang: 'zh', text: word }), ' [', pinyinEl(m[3], s, 'pinyin inline'), ']');
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }

  // Splits CEDICT definitions into meanings and classifiers ("CL:個|个[ge4],隻|只[zhi1]").
  function splitDefs(defs) {
    const meanings = [];
    const classifiers = [];
    for (const d of defs) {
      if (d.startsWith('CL:')) classifiers.push(...d.slice(3).split(/,(?![^[]*\])/));
      else if (d) meanings.push(d);
    }
    return { meanings, classifiers };
  }

  // Components of an Ideographic Description Sequence such as "⿱⺍冖子". The IDS
  // operators (U+2FF0–U+2FFF) and the "？" placeholder for unknown parts are dropped
  // because many fonts lack glyphs for them.
  function componentsOf(ids) {
    return [...ids].filter((ch) => !/[⿰-⿿？?]/.test(ch));
  }

  function badgesEl(entry, s) {
    const b = [];
    const info = entry.hsk;
    if (info && s.showHsk) {
      if ((s.hskVersion === '3' || s.hskVersion === 'both') && info.hsk3) {
        b.push(h('span', { class: `badge hsk hsk${info.hsk3}`, title: 'HSK 3.0 level', text: `HSK ${info.hsk3 === '7' ? '7–9' : info.hsk3}` }));
      }
      if ((s.hskVersion === '2' || s.hskVersion === 'both') && info.hsk2) {
        b.push(h('span', { class: `badge hsk hsk${info.hsk2}`, title: 'HSK 2.0 level', text: `HSK2 ${info.hsk2}` }));
      }
    }
    if (info && s.showFrequency && info.freq && info.freq < 1000000) {
      b.push(h('span', { class: 'badge freq', title: 'Frequency rank (lower is more common)', text: `#${info.freq}` }));
    }
    if (info && s.showPartOfSpeech && info.pos.length) {
      const names = [...new Set(info.pos.map((p) => POS[p] ?? p))];
      b.push(h('span', { class: 'badge pos', text: names.join(', ') }));
    }
    return b.length ? h('div', { class: 'badges' }, b) : null;
  }

  function entryEl(entry, s, { compact = false } = {}) {
    const { meanings, classifiers } = splitDefs(entry.defs);
    const shown = s.maxDefinitions > 0 ? meanings.slice(0, s.maxDefinitions) : meanings;
    const more = meanings.length - shown.length;
    // The speak button is centred on the pinyin; the pair sits on the headword's baseline.
    const head = h('div', { class: 'entry-head' },
      headwordEl(entry, s, compact ? 'hw small' : 'hw'),
      h('span', { class: 'reading-line' }, readingEl(entry.pinyin, s), speakButton(entry.simp, s)));
    let defs = null;
    if (s.showDefinitions && shown.length) {
      defs = compact || shown.length === 1
        ? h('div', { class: 'defs-inline' }, shown.flatMap((d, i) => [i ? '; ' : null, ...richText(d, s)]), more > 0 ? ` (+${more})` : null)
        : h('ol', { class: 'defs' }, shown.map((d) => h('li', null, richText(d, s))), more > 0 ? h('li', { class: 'more', text: `+${more} more` }) : null);
    }
    const cl = s.showClassifiers && classifiers.length
      ? h('div', { class: 'classifiers' }, h('span', { class: 'label', text: 'Measure word' }),
        classifiers.flatMap((c, i) => [i ? ', ' : null, ...richText(c, s)]))
      : null;
    return h('div', { class: compact ? 'entry compact' : 'entry' }, head, badgesEl(entry, s), defs, cl);
  }

  function charEl(c, s, isSingle) {
    const info = c.info;
    const tradInfo = c.tradInfo;
    const showTrad = c.trad !== c.simp && s.scriptMode !== 'simplified';
    const showSimp = c.trad === c.simp || s.scriptMode !== 'traditional';
    const glyphs = h('div', { class: 'glyphs' },
      showSimp ? h('span', { class: 'glyph', lang: 'zh-Hans', title: c.trad !== c.simp ? 'Simplified' : null, text: c.simp }) : null,
      showSimp && showTrad ? h('span', { class: 'glyph-arrow', text: '→' }) : null,
      showTrad ? h('span', { class: 'glyph trad', lang: 'zh-Hant', title: 'Traditional', text: c.trad }) : null,
      isSingle ? null : speakButton(c.simp, s, 'speak small'));

    const facts = [];
    const strokeText = (i) => (i?.strokes ? `${i.strokes}` : '?');
    if (s.charStrokes && (info?.strokes || tradInfo?.strokes)) {
      facts.push(h('span', { class: 'fact' }, h('span', { class: 'label', text: 'Strokes' }),
        showSimp && showTrad && tradInfo ? `${strokeText(info)} / ${strokeText(tradInfo)}` : strokeText(showTrad && tradInfo ? tradInfo : info)));
    }
    const main = showTrad && !showSimp && tradInfo ? tradInfo : info;
    if (s.charRadical && main?.radical) {
      facts.push(h('span', { class: 'fact' }, h('span', { class: 'label', text: 'Radical' }),
        h('span', { lang: 'zh', text: main.radical }), main.radicalNumber ? ` (#${main.radicalNumber})` : null));
    }
    const parts = s.charDecomposition && main?.decomposition ? componentsOf(main.decomposition) : [];
    if (parts.length > 1) {
      facts.push(h('span', { class: 'fact' }, h('span', { class: 'label', text: 'Parts' }), h('span', { lang: 'zh', text: parts.join(' + ') })));
    }
    if (s.charVariants && main) {
      const v = [];
      if (main.traditionalVariants && !showTrad) v.push(`trad. ${main.traditionalVariants}`);
      if (main.simplifiedVariants && main.simplifiedVariants !== c.simp) v.push(`simp. ${main.simplifiedVariants}`);
      if (v.length) facts.push(h('span', { class: 'fact' }, h('span', { class: 'label', text: 'Variants' }), h('span', { lang: 'zh', text: v.join(' · ') })));
    }

    const etym = s.charEtymology && (main?.etymology ?? info?.etymology);
    const etymEl = etym
      ? h('div', { class: 'etym' }, h('span', { class: 'label', text: etym.type }),
        etym.type === 'pictophonetic' && (etym.semantic || etym.phonetic)
          ? [etym.semantic ? h('span', null, h('span', { lang: 'zh', text: etym.semantic }), ' meaning') : null,
            etym.semantic && etym.phonetic ? ' + ' : null,
            etym.phonetic ? h('span', null, h('span', { lang: 'zh', text: etym.phonetic }), ' sound') : null,
            etym.hint ? ` — ${etym.hint}` : null]
          : etym.hint)
      : null;

    const readings = s.charReadings && !isSingle && c.readings.length
      ? h('div', { class: 'readings' }, c.readings.slice(0, 3).map((r) => {
        const { meanings } = splitDefs(r.defs);
        return h('div', { class: 'reading' }, readingEl(r.pinyin, s), ' ',
          h('span', { class: 'reading-defs' }, richText(meanings.slice(0, 3).join('; '), s)));
      }))
      : null;
    const unihan = s.charUnihanDefinition && main?.definition
      ? h('div', { class: 'unihan' }, h('span', { class: 'label', text: 'Unihan' }), main.definition)
      : null;

    return h('div', { class: 'char' }, glyphs,
      h('div', { class: 'char-body' }, readings, facts.length ? h('div', { class: 'facts' }, facts) : null, etymEl, unihan));
  }

  // --- Bopomofo pronunciation guide --------------------------------------------

  // The sounds of the entries shown for the main word, each once (ZhBopomofo.soundsOf).
  function guideSounds(entries) {
    return ZhBopomofo.soundsOf([...new Set(entries.map((e) => e.pinyin))]);
  }

  const ASPIRATION = {
    aspirated: { text: 'puff of air', title: 'Aspirated: released with a strong puff of air' },
    unaspirated: { text: 'no puff of air', title: 'Unaspirated: released without a puff of air' },
  };

  // One sound as a disclosure card: the summary is the symbol, its pinyin spelling and a
  // one-line hint; the body explains how to make it.
  // TODO: a speak button with a curated recording of the sound (see shared/bopomofo.js).
  function soundCard(sound, s, open) {
    const asp = ASPIRATION[sound.aspiration];
    const row = (label, ...content) => [h('dt', { text: label }), h('dd', null, ...content)];
    const list = (items) => (items.length === 1 ? items[0] : h('ul', null, items.map((i) => h('li', null, i))));
    const example = sound.example;
    return h('details', { class: 'sound', open },
      h('summary', null,
        h('span', { class: 'sound-sym', lang: 'zh-Hant', text: sound.sym }),
        h('span', { class: 'sound-pinyin', title: 'Pinyin spelling', text: sound.pinyin }),
        h('span', { class: 'sound-hint', text: sound.hint })),
      h('div', { class: 'sound-body' },
        h('div', { class: 'badges' },
          h('span', { class: 'badge', text: sound.place }),
          asp ? h('span', { class: `badge ${sound.aspiration}`, title: asp.title, text: asp.text }) : null,
          h('span', { class: 'badge ipa', title: 'International Phonetic Alphabet', text: `[${sound.ipa}]` })),
        h('dl', { class: 'sound-facts' },
          row('Mouth', sound.mouth),
          row('In English', sound.english),
          row('Difference', sound.differs),
          sound.confuse.length ? row('Similar', list(sound.confuse.map(([sym, why]) =>
            h('span', null, h('span', { class: 'sound-ref', lang: 'zh-Hant', text: sym }), ` ${why}`)))) : null,
          sound.notes.length ? row('Watch out', list(sound.notes)) : null,
          row('Example', h('span', { class: 'sound-example', lang: 'zh', text: example.word }), ' ',
            pinyinEl(example.pinyin, { ...s, pinyinStyle: 'marks+zhuyin-inline' })))));
  }

  // Main view, 'section' mode: the sounds inline, collapsed.
  function guideSection(sounds, s) {
    return h('section', { class: 'sounds' },
      h('div', { class: 'section-title', text: 'Bopomofo sounds' }),
      sounds.map((sound) => soundCard(sound, s, false)));
  }

  // Main view, 'button' mode: a button listing the word's sounds that opens the guide view.
  function guideButton(sounds) {
    return h('button', {
      type: 'button', class: 'guide-open', 'data-guide': 'open',
      title: 'How to pronounce each bopomofo sound in this word (G)',
    },
    h('span', { class: 'guide-label', text: 'Pronunciation guide' }),
    h('span', { class: 'guide-syms', lang: 'zh-Hant', text: sounds.map((x) => x.sym).join(' ') }),
    h('span', { class: 'guide-arrow', 'aria-hidden': 'true', text: '›' }));
  }

  // The guide view, which replaces the popup's content until "Back" is clicked.
  function guideView(root, group, entries, s) {
    const sounds = guideSounds(entries);
    const pinyins = [...new Set(entries.map((e) => e.pinyin))];
    root.classList.add('guide');
    root.append(
      h('header', { class: 'guide-head' },
        h('button', { type: 'button', class: 'guide-back', 'data-guide': 'back', title: 'Back to the dictionary entry (G)' },
          h('span', { 'aria-hidden': 'true', text: '‹' }), 'Back'),
        h('span', { class: 'guide-title', text: 'Pronunciation guide' })),
      h('p', { class: 'guide-intro' },
        h('span', { class: 'guide-word', lang: 'zh', text: group.word }),
        h('span', { class: 'reading-line' },
          pinyins.flatMap((p, i) => [i ? ' / ' : null, pinyinEl(p, { ...s, pinyinStyle: 'marks+zhuyin-inline' })]),
          speakButton(entries[0].simp, s))),
      h('p', { class: 'guide-note', text: sounds.length
        ? 'Each sound is listed once, in the order it first appears, and described on its own. Next to other sounds some of them shift a little; see “Watch out”.'
        : 'This word has no bopomofo sounds to explain.' }),
      ...sounds.map((sound) => soundCard(sound, s, true)));
    return root;
  }

  // ---------------------------------------------------------------------------

  // result: { groups: [{ word, entries }], chars: [...] } from Dictionary#lookupDetailed.
  // view: 'guide' shows the bopomofo pronunciation guide instead of the entries.
  function render(result, s, { view } = {}) {
    const cls = ['zh-popup', s.popupTranslucent && 'translucent', !s.popupRounded && 'square', `shadow-${s.popupShadow}`]
      .filter(Boolean).join(' ');
    const root = h('div', { class: cls, 'data-theme': s.theme });
    root.style.setProperty('--font-size', `${s.fontSize}px`);
    root.style.setProperty('--hanzi-scale', s.hanziScale);
    root.style.setProperty('--max-width', `${s.popupMaxWidth}px`);
    root.style.setProperty('--bg-opacity', `${s.popupOpacity}%`);
    root.style.setProperty('--blur', `${s.popupBlur}px`);
    if (!result.groups.length) {
      root.append(h('div', { class: 'empty', text: 'No dictionary entry found.' }));
      return root;
    }
    const [main, ...rest] = result.groups;
    const entries = s.maxEntries > 0 ? main.entries.slice(0, s.maxEntries) : main.entries;
    if (view === 'guide') return guideView(root, main, entries, s);
    root.append(h('section', { class: 'main' }, entries.map((e) => entryEl(e, s))));
    if (main.entries.length > entries.length) {
      root.append(h('div', { class: 'more', text: `+${main.entries.length - entries.length} more entries` }));
    }
    const sounds = s.bopomofoGuide === 'off' ? [] : guideSounds(entries);
    if (sounds.length) root.append(s.bopomofoGuide === 'section' ? guideSection(sounds, s) : guideButton(sounds));

    if (s.showCharacters && result.chars?.length) {
      const isSingle = result.chars.length === 1;
      root.append(h('section', { class: 'chars' },
        h('div', { class: 'section-title', text: isSingle ? 'Character' : 'Characters' }),
        result.chars.map((c) => charEl(c, s, isSingle))));
    }

    // Single characters are already covered by the character breakdown when it is shown.
    const subwords = s.showCharacters && result.chars?.length ? rest.filter((g) => [...g.word].length > 1) : rest;
    if (s.showSubwords && subwords.length) {
      const groups = subwords.slice(0, s.maxSubwords);
      root.append(h('section', { class: 'subwords' },
        h('div', { class: 'section-title', text: 'Also contains' }),
        groups.flatMap((g) => g.entries.slice(0, 2).map((e) => entryEl(e, s, { compact: true })))));
    }
    const search = searchBar(main.word, s);
    if (search) root.append(search);
    const bar = aiBar(s);
    if (bar) root.append(bar);
    return root;
  }

  globalThis.ZhRender = { render, splitDefs, h, sparkle };
})();
