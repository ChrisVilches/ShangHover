// Settings schema, defaults and site-blocklist matching. Plain script exposing
// globalThis.ZhSettings (usable from content scripts, pages and ES modules).
(() => {
  // OpenAI-compatible providers. `models` are suggestions; the first is the default.
  const AI_PROVIDERS = {
    openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o'] },
    deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', models: ['deepseek-chat', 'deepseek-reasoner'] },
    custom: { label: 'Custom (OpenAI-compatible)', baseUrl: '', models: [] },
  };

  // Prompts shown as links at the bottom of the popup. Placeholders are filled by
  // fillTemplate(): {word} {pinyin} {definitions} {sentence} {language}.
  const DEFAULT_PROMPTS = [
    {
      id: 'explain',
      label: 'Explain',
      template:
        'Explain what {word} ({pinyin}) means in this sentence:\n\n> {sentence}\n\n' +
        'Dictionary senses: {definitions}\n\n' +
        'Give the meaning in this context, its nuance and register (casual, formal, written…), ' +
        'and a natural translation of the sentence.',
    },
    {
      id: 'examples',
      label: 'Examples',
      template:
        'Give 3 short, natural example sentences using {word} ({pinyin}), from simple to ' +
        'intermediate. For each: the sentence, pinyin, and a translation. Bold {word} in each sentence.',
    },
    {
      id: 'usage',
      label: 'Usage',
      template:
        'How is {word} ({pinyin}) used? Cover common collocations, grammar patterns it appears in, ' +
        'and mistakes learners often make with it. Keep it brief.',
    },
    {
      id: 'similar',
      label: 'Similar words',
      template:
        'List words similar to {word} ({pinyin}) that learners confuse it with, and explain the ' +
        'differences with one short example each. A small table is fine.',
    },
    {
      id: 'memory',
      label: 'Memory aid',
      template:
        'Help me remember {word} ({pinyin}): break down its characters and their components, ' +
        'and suggest a short, vivid mnemonic linking the form to the meaning and the sound.',
    },
  ];

  // Search links at the bottom of the popup, like the browser's site search shortcuts:
  // %s in the URL is replaced with the matched word. "什么意思" ("what does … mean") is
  // how native speakers look a word up, so Google lists Chinese dictionaries first.
  const DEFAULT_SEARCH_ENGINES = [
    { id: 'google', name: 'Google', url: 'https://www.google.com/search?q=%s+什么意思' },
    { id: 'images', name: 'Images', url: 'https://www.google.com/search?udm=2&q=%s' },
    { id: 'wiktionary', name: 'Wiktionary', url: 'https://en.wiktionary.org/wiki/%s' },
  ];

  const DEFAULTS = {
    enabled: true,
    // 'hover' = look up on plain hover; otherwise the named modifier key must be held.
    trigger: 'hover',
    hoverDelay: 40, // ms the pointer rests on a word before the popup opens
    // ms the popup stays after the pointer leaves the word, so the pointer can reach it.
    hideDelay: 400,
    highlightWord: true,
    // One pattern per entry; see matchesPattern() for the syntax.
    disabledPatterns: [],

    // --- Popup content ---
    // Which script(s) to show for headwords: 'both' (only when they differ) | 'simplified' | 'traditional'
    scriptMode: 'both',
    primaryScript: 'simplified',
    pinyinStyle: 'marks', // 'marks' | 'numbers' | 'zhuyin' | 'marks+zhuyin' (stacked) | 'marks+zhuyin-inline' (side by side)
    toneColors: true,
    showDefinitions: true,
    maxDefinitions: 0, // 0 = all
    maxEntries: 6, // entries for the longest match
    showSubwords: true, // shorter dictionary words starting at the same position
    maxSubwords: 4,
    showClassifiers: true,
    showHsk: true,
    hskVersion: '3', // '3' (HSK 3.0, levels 1-7) | '2' (HSK 2.0, levels 1-6) | 'both'
    showFrequency: true,
    showPartOfSpeech: true,
    showCharacters: true,
    charStrokes: true,
    charRadical: true,
    charDecomposition: true,
    charEtymology: true,
    charReadings: true,
    charUnihanDefinition: false,
    charVariants: true,
    // How each bopomofo sound of the word is explained: 'button' (opens a guide view in the
    // popup) | 'section' (collapsed cards under the entries) | 'off'.
    bopomofoGuide: 'button',
    searchEngines: DEFAULT_SEARCH_ENGINES, // [{ id, name, url }]; none hides the row

    // --- Text-to-speech (Soniox) ---
    // Only active when a Soniox API key is saved (see background/secrets.js).
    ttsVoice: 'Haoran', // Soniox voice; Haoran has "textbook enunciation and a placid, even keel"
    ttsSpeed: 0.85, // 0.7–1.3; slightly slow, like a teacher
    ttsStyle: 'calm', // inline audio tag, e.g. calm, warm, serious; '' disables it

    // --- AI prompts (OpenAI-compatible chat completions) ---
    // Only active once the provider is usable (see aiAvailable below). Keys are kept by
    // the background in background/secrets.js, one per provider.
    aiProvider: 'openai', // key of AI_PROVIDERS
    aiBaseUrl: '', // custom provider only; presets use their fixed URL
    aiModel: '', // '' = the provider's first suggested model
    aiLanguage: 'English', // language the answers are written in
    aiTemperature: 0.3,
    aiMaxTokens: 800,
    aiPrompts: DEFAULT_PROMPTS,
    // The "Ask" link, always first in the prompt bar: the reader types a question, which
    // is sent after this template (same placeholders as the prompts).
    aiAsk: true,
    aiAskTemplate:
      "I'm studying the word {word} ({pinyin}), which I found in this sentence:\n\n> {sentence}\n\n" +
      'Dictionary senses: {definitions}\n\nMy question:',

    // --- Appearance ---
    theme: 'auto', // 'auto' or the id of a theme in shared/popup-style.js
    fontSize: 14,
    hanziScale: 1.8, // headword size relative to fontSize
    popupMaxWidth: 440,
    popupRounded: true, // false = square corners
    popupShadow: 'large', // 'none', 'small' or 'large'
    // See-through popup background; the page behind it is blurred by popupBlur px.
    popupTranslucent: false,
    popupOpacity: 80, // background opacity in %, when translucent
    popupBlur: 12,
    // 'near' = under/over the word; 'spaced' = the same with about two lines of gap;
    // 'far' = the opposite side of the window. The last two keep the words around the
    // pointer uncovered.
    popupPosition: 'near',
  };

  // Detail presets applied from the options page.
  const PRESETS = {
    minimal: {
      scriptMode: 'both', showSubwords: false, maxEntries: 2, maxDefinitions: 3,
      showClassifiers: false, showHsk: false, showFrequency: false, showPartOfSpeech: false, showCharacters: false,
    },
    normal: {
      scriptMode: 'both', showSubwords: true, maxEntries: 6, maxDefinitions: 0, maxSubwords: 4,
      showClassifiers: true, showHsk: true, showFrequency: true, showPartOfSpeech: true, showCharacters: true,
      charStrokes: true, charRadical: true, charDecomposition: true, charEtymology: true, charReadings: true,
      charUnihanDefinition: false, charVariants: true,
    },
    full: {
      scriptMode: 'both', showSubwords: true, maxEntries: 0, maxDefinitions: 0, maxSubwords: 8,
      showClassifiers: true, showHsk: true, showFrequency: true, showPartOfSpeech: true, showCharacters: true,
      charStrokes: true, charRadical: true, charDecomposition: true, charEtymology: true, charReadings: true,
      charUnihanDefinition: true, charVariants: true,
    },
  };

  const storage = () => globalThis.chrome?.storage?.sync;

  async function load() {
    const stored = (await storage()?.get('settings'))?.settings ?? {};
    // 'both-if-different' was merged into 'both', which now hides identical forms.
    if (stored.scriptMode === 'both-if-different') delete stored.scriptMode;
    return { ...DEFAULTS, ...stored };
  }

  async function save(partial) {
    const current = await load();
    const next = { ...current, ...partial };
    // Only persist values that differ from the defaults so new defaults reach users.
    const diff = {};
    for (const [k, v] of Object.entries(next)) {
      if (k in DEFAULTS && JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])) diff[k] = v;
    }
    await storage()?.set({ settings: diff });
    return next;
  }

  async function reset() {
    await storage()?.remove('settings');
    return { ...DEFAULTS };
  }

  // Calls `fn(settings)` whenever stored settings change.
  function onChange(fn) {
    globalThis.chrome?.storage?.onChanged.addListener((changes, area) => {
      if (area === 'sync' && changes.settings) fn({ ...DEFAULTS, ...(changes.settings.newValue ?? {}) });
    });
  }

  // --- Text-to-speech availability -------------------------------------------
  // The Soniox API key itself is kept by the background in encrypted extension-origin
  // IndexedDB (background/secrets.js), out of reach of content scripts. Only this
  // non-secret flag is shared, so pages know whether to show speak buttons.

  async function loadTtsAvailable() {
    return Boolean((await globalThis.chrome?.storage?.local?.get('ttsAvailable'))?.ttsAvailable);
  }

  function onTtsAvailableChange(fn) {
    globalThis.chrome?.storage?.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.ttsAvailable) fn(Boolean(changes.ttsAvailable.newValue));
    });
  }

  // --- AI availability ---------------------------------------------------------
  // Same idea as ttsAvailable: a non-secret flag the background keeps in sync with the
  // stored key and provider settings, so pages know whether to show the prompt links.

  async function loadAiAvailable() {
    return Boolean((await globalThis.chrome?.storage?.local?.get('aiAvailable'))?.aiAvailable);
  }

  function onAiAvailableChange(fn) {
    globalThis.chrome?.storage?.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.aiAvailable) fn(Boolean(changes.aiAvailable.newValue));
    });
  }

  // Resolved { provider, baseUrl, model } for settings `s`.
  function aiEndpoint(s) {
    const provider = s.aiProvider in AI_PROVIDERS ? s.aiProvider : 'openai';
    const preset = AI_PROVIDERS[provider];
    const baseUrl = (provider === 'custom' ? s.aiBaseUrl : preset.baseUrl).trim().replace(/\/+$/, '');
    return { provider, baseUrl, model: s.aiModel.trim() || preset.models[0] || '' };
  }

  // Prompt id of the "Ask" link (not in aiPrompts), the longest question it (or a
  // follow-up) sends, and the most follow-up questions in one thread.
  const ASK_ID = 'ask';
  const MAX_QUESTION = 500;
  const MAX_FOLLOWUPS = 5;

  // Replaces {name} placeholders with vars[name]; unknown placeholders are kept as-is.
  function fillTemplate(template, vars) {
    return String(template).replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k] ?? '') : m));
  }

  // The search URL for `word` from a template such as "https://example.com/?q=%s", or null
  // unless the template has %s and gives an http(s) URL.
  function searchUrl(template, word) {
    const t = String(template ?? '').trim();
    if (!t.includes('%s')) return null;
    try {
      const url = new URL(t.replaceAll('%s', encodeURIComponent(word)));
      return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
    } catch {
      return null;
    }
  }

  // Pattern syntax:
  //   /regex/flags        regular expression tested against the full URL
  //   example.com         that host and all of its subdomains
  //   *.example.com       subdomains of example.com only
  //   example.com/path*   glob (* = anything) tested against host + path
  //   # comment           ignored
  function compilePattern(pattern) {
    const p = pattern.trim();
    if (!p || p.startsWith('#')) return null;
    const re = /^\/(.+)\/([a-z]*)$/.exec(p);
    if (re) {
      try {
        const rx = new RegExp(re[1], re[2]);
        return (url) => rx.test(url.href);
      } catch {
        return null;
      }
    }
    const glob = (s) => new RegExp('^' + s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
    const bare = p.replace(/^[a-z]+:\/\//i, '');
    if (bare.includes('/')) {
      const rx = glob(bare);
      return (url) => rx.test(url.host + url.pathname + url.search);
    }
    if (bare.startsWith('*.')) {
      const rx = glob(bare);
      return (url) => rx.test(url.hostname);
    }
    if (bare.includes('*')) {
      const rx = glob(bare);
      return (url) => rx.test(url.hostname);
    }
    const host = bare.toLowerCase();
    return (url) => url.hostname === host || url.hostname.endsWith('.' + host);
  }

  function isPatternValid(pattern) {
    const p = pattern.trim();
    if (!p || p.startsWith('#')) return true;
    return compilePattern(p) !== null;
  }

  function isUrlDisabled(href, patterns) {
    let url;
    try {
      url = new URL(href);
    } catch {
      return false;
    }
    return patterns.some((p) => compilePattern(p)?.(url));
  }

  globalThis.ZhSettings = {
    DEFAULTS, PRESETS, load, save, reset, onChange, compilePattern, isPatternValid, isUrlDisabled,
    loadTtsAvailable, onTtsAvailableChange,
    AI_PROVIDERS, DEFAULT_PROMPTS, loadAiAvailable, onAiAvailableChange, aiEndpoint, fillTemplate,
    ASK_ID, MAX_QUESTION, MAX_FOLLOWUPS, DEFAULT_SEARCH_ENGINES, searchUrl,
  };
})();
