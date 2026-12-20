// Options page: binds form controls named after settings keys to chrome.storage.sync.
const form = document.getElementById('form');
const statusEl = document.getElementById('status');
const preview = document.getElementById('preview');
const sample = document.getElementById('sample');
const patternErrors = document.getElementById('patternErrors');
const testUrl = document.getElementById('testUrl');
const testResult = document.getElementById('testResult');

let settings = { ...ZhSettings.DEFAULTS };
let ttsAvailable = false;
let aiAvailable = false;
let statusTimer = 0;
let previewSeq = 0;
let previewResult = null;
let previewView = null; // 'guide' while the preview shows the pronunciation guide

// --- Tabs ----------------------------------------------------------------------
// Selection follows focus. Inactive panels are hidden="until-found", so find-in-page
// still reaches every setting and switches to its tab. The selected tab is kept in the
// URL hash; the hashes differ from element IDs so the page never jumps to an anchor.

const tablist = form.querySelector('[role="tablist"]');
const tabs = [...tablist.querySelectorAll('[role="tab"]')];
const panelFor = (tab) => document.querySelector(`[role="tabpanel"][aria-labelledby="${tab.id}"]`);

function selectTab(tab, focus = false) {
  for (const t of tabs) {
    const selected = t === tab;
    t.ariaSelected = String(selected);
    t.tabIndex = selected ? 0 : -1;
    panelFor(t).hidden = selected ? false : 'until-found';
  }
  if (focus) tab.focus();
  tab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
  history.replaceState(null, '', `#${tab.dataset.hash}`);
}

tablist.addEventListener('click', (e) => {
  const tab = e.target.closest('[role="tab"]');
  if (tab) selectTab(tab);
});

tablist.addEventListener('keydown', (e) => {
  const i = tabs.indexOf(document.activeElement);
  const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (i < 0 || next === undefined) return;
  e.preventDefault();
  selectTab(tabs[(next + tabs.length) % tabs.length], true);
});

form.addEventListener('beforematch', (e) => {
  const panel = e.target.closest('[role="tabpanel"]');
  if (panel) selectTab(document.getElementById(panel.getAttribute('aria-labelledby')));
});

selectTab(tabs.find((t) => `#${t.dataset.hash}` === location.hash) ?? tabs[0]);

// Text, number and textarea fields save on `change` (blur/enter), others on every input.
const savesOnChange = (el) => el.tagName === 'TEXTAREA' || el.type === 'number' || el.type === 'text';

function formatOutput(name, value) {
  if (name === 'hanziScale' || name === 'ttsSpeed') return `${value}×`;
  if (name === 'aiTemperature') return `${value}`;
  if (name === 'popupOpacity') return `${value}%`;
  return `${value}px`;
}

const style = document.createElement('style');
style.textContent = ZhPopupCSS;
document.head.append(style);

form.elements.theme.append(...ZhThemes.map(({ id, label }) => new Option(label, id)));

function showStatus(text) {
  statusEl.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (statusEl.textContent = ''), 1500);
}

function controls() {
  return [...form.elements].filter((el) => el.name && el.name in ZhSettings.DEFAULTS);
}

function readControl(el) {
  const def = ZhSettings.DEFAULTS[el.name];
  if (el.name === 'disabledPatterns') return el.value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (el.type === 'checkbox') return el.checked;
  if (typeof def === 'number') {
    const n = Number(el.value);
    return Number.isFinite(n) ? n : def;
  }
  return el.type === 'text' ? el.value.trim() : el.value;
}

function writeControl(el, value) {
  if (el.name === 'disabledPatterns') el.value = value.join('\n');
  else if (el.type === 'checkbox') el.checked = value;
  else el.value = value;
  const out = form.querySelector(`output[data-for="${el.name}"]`);
  if (out) out.textContent = formatOutput(el.name, value);
}

function populate() {
  for (const el of controls()) writeControl(el, settings[el.name]);
  updateDependents();
  validatePatterns();
  updateTestResult();
  updateAiProvider();
  renderPrompts();
  renderSearchEngines();
}

// Greys out controls that have no effect with the current settings.
function updateDependents() {
  const toggle = (name, enabled) => {
    const el = form.elements[name];
    el.disabled = !enabled;
    el.closest('.row')?.classList.toggle('disabled', !enabled);
  };
  toggle('maxDefinitions', settings.showDefinitions);
  toggle('hskVersion', settings.showHsk);
  toggle('maxSubwords', settings.showSubwords);
  toggle('popupOpacity', settings.popupTranslucent);
  toggle('popupBlur', settings.popupTranslucent);
  toggle('aiAskTemplate', settings.aiAsk);
  toggle('primaryScript',settings.scriptMode !== 'simplified' && settings.scriptMode !== 'traditional');
  for (const k of ['charReadings', 'charStrokes', 'charRadical', 'charDecomposition', 'charEtymology', 'charVariants', 'charUnihanDefinition']) {
    toggle(k, settings.showCharacters);
  }
}

function validatePatterns() {
  patternErrors.replaceChildren();
  for (const p of settings.disabledPatterns) {
    if (!ZhSettings.isPatternValid(p)) {
      const li = document.createElement('li');
      li.textContent = `Invalid pattern (ignored): ${p}`;
      patternErrors.append(li);
    }
  }
}

function updateTestResult() {
  const url = testUrl.value.trim();
  if (!url) {
    testResult.textContent = '';
    testResult.className = 'test-result';
    return;
  }
  const disabled = ZhSettings.isUrlDisabled(/^[a-z]+:/i.test(url) ? url : `https://${url}`, settings.disabledPatterns);
  testResult.textContent = disabled ? 'disabled' : 'enabled';
  testResult.className = `test-result ${disabled ? 'off' : 'on'}`;
}

async function renderPreview() {
  const seq = ++previewSeq;
  const text = sample.value.trim();
  if (!text) {
    preview.replaceChildren();
    return;
  }
  let result = null;
  try {
    result = await chrome.runtime.sendMessage({ type: 'lookup', text });
  } catch {
    // background unavailable
  }
  if (seq !== previewSeq) return;
  previewResult = result;
  const el = ZhRender.render(result ?? { groups: [], chars: [] }, { ...settings, ttsAvailable, aiAvailable }, { view: previewView });
  ZhTts.attach(el);
  previewAi.attach(el);
  // Trying a search link shouldn't leave the settings page.
  for (const a of el.querySelectorAll('.search-link')) a.target = '_blank';
  preview.replaceChildren(el);
}

// The pronunciation guide's open and back buttons switch the preview's view.
preview.addEventListener('click', (e) => {
  const button = e.target.closest('[data-guide]');
  if (!button) return;
  previewView = button.dataset.guide === 'open' ? 'guide' : null;
  renderPreview();
});

// AI prompt links in the preview work like the in-page popup; the sample text serves
// as the sentence.
const previewAi = ZhAi.create({
  getVars: () => ZhAi.varsFor(previewResult, sample.value.trim()),
  onClose: () => {
    previewAi.reset();
    renderPreview();
  },
});

async function save(partial) {
  settings = await ZhSettings.save(partial);
  updateDependents();
  showStatus('Saved');
  renderPreview();
}

form.addEventListener('input', (e) => {
  const el = e.target;
  if (!el.name || !(el.name in ZhSettings.DEFAULTS)) return;
  const value = readControl(el);
  const out = form.querySelector(`output[data-for="${el.name}"]`);
  if (out) out.textContent = formatOutput(el.name, value);
  if (el.name === 'disabledPatterns') {
    settings.disabledPatterns = value;
    validatePatterns();
    updateTestResult();
  }
  // Text fields save on change to avoid a write per keystroke.
  if (savesOnChange(el)) return;
  // A model name only makes sense for the provider it was picked for.
  save({ [el.name]: value, ...(el.name === 'aiProvider' ? { aiModel: '' } : {}) });
});

form.addEventListener('change', (e) => {
  const el = e.target;
  if (el.name in ZhSettings.DEFAULTS && savesOnChange(el)) {
    save({ [el.name]: readControl(el) });
  }
});

// Chrome filters a datalist by the field's text, so a filled field only suggests its own
// value. Empty the field while it has focus so every suggestion shows; the old value
// stays visible as the placeholder and comes back unless something new was chosen. An
// empty value is kept only when cleared on purpose (Backspace/Delete, or typing and
// erasing), since empty means "default" or "none" for some of these fields. Native
// datalists are a poor combobox (see "Known limitations" in docs/features.md), accepted
// because this page is rarely opened.
function showAllSuggestions(input) {
  let saved = null;
  let placeholder = '';
  let cleared = false;
  const restore = () => {
    input.placeholder = placeholder;
    if (!input.value && !cleared) input.value = saved;
    saved = null;
  };
  input.addEventListener('focus', () => {
    if (!input.value) return;
    saved = input.value;
    placeholder = input.placeholder;
    cleared = false;
    input.placeholder = saved;
    input.value = '';
  });
  input.addEventListener('input', () => {
    if (saved !== null && !input.value) cleared = true;
  });
  input.addEventListener('keydown', (e) => {
    if (saved === null) return;
    if ((e.key === 'Backspace' || e.key === 'Delete') && !input.value) cleared = true;
    if (e.key === 'Escape') {
      cleared = false;
      input.value = '';
      restore();
    }
  });
  input.addEventListener('blur', () => {
    if (saved === null) return;
    const clear = cleared && !input.value;
    restore();
    // Backspace in an already empty field changes nothing, so no change event fires.
    if (clear) input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

for (const input of form.querySelectorAll('input[list]')) showAllSuggestions(input);

form.addEventListener('click', async (e) => {
  const preset = e.target.closest('[data-preset]')?.dataset.preset;
  if (preset) {
    await save(ZhSettings.PRESETS[preset]);
    populate();
  }
});

document.getElementById('reset').addEventListener('click', async () => {
  settings = await ZhSettings.reset();
  populate();
  showStatus('Defaults restored');
  renderPreview();
});

sample.addEventListener('input', () => {
  previewAi.reset();
  previewView = null;
  renderPreview();
});
testUrl.addEventListener('input', updateTestResult);

// Reflect changes made elsewhere (toolbar icon menu, keyboard command, other devices).
ZhSettings.onChange((s) => {
  settings = s;
  populate();
  renderPreview();
});

form.addEventListener('submit', (e) => e.preventDefault());

// --- Text-to-speech ------------------------------------------------------------
// The key is handed to the background, which stores it encrypted; this page only ever
// gets back a masked hint and never reads the stored key.

const ttsKeyInput = document.getElementById('ttsKey');
const ttsKeyState = document.getElementById('ttsKeyState');
const ttsStatus = document.getElementById('ttsStatus');
const ttsCacheInfo = document.getElementById('ttsCacheInfo');
const ttsVoices = document.getElementById('ttsVoices');

// Errors go to a native alert: server messages can be long, and the status line sits
// below the buttons, often out of view.
function showStatusLine(el, text, kind) {
  const error = kind === 'error';
  el.textContent = error ? '' : text;
  el.className = `tts-status ${error ? '' : kind}`;
  if (error) alert(text);
}

function setTtsStatus(text, kind = '') {
  showStatusLine(ttsStatus, text, kind);
}

async function ttsMessage(message) {
  try {
    return (await chrome.runtime.sendMessage(message)) ?? { ok: false, error: 'No response from the extension background.' };
  } catch (err) {
    return { ok: false, error: `The extension background could not be reached (${err.message}).` };
  }
}

let keyHint = '';

function showKeyState(hint) {
  keyHint = hint;
  ttsAvailable = Boolean(hint);
  ttsKeyState.textContent = hint ? `Saved (${hint}). Text-to-speech is on.` : 'Not set. Text-to-speech is off.';
  ttsKeyState.className = `key-state ${hint ? 'on' : 'off'}`;
  document.getElementById('ttsKeyRemove').hidden = !hint;
  ttsKeyInput.placeholder = hint ? 'Paste a new key to replace the saved one' : 'Paste a Soniox API key';
  for (const id of ['ttsTest', 'ttsLoadVoices']) document.getElementById(id).disabled = !hint && !ttsKeyInput.value.trim();
}

async function refreshCacheInfo() {
  const res = await ttsMessage({ type: 'tts-cache-stats' });
  ttsCacheInfo.textContent = res.ok
    ? `${res.count} clip${res.count === 1 ? '' : 's'}, ${(res.bytes / 1024 / 1024).toFixed(1)} MB (max 50 MB, least recently played removed first)`
    : `unavailable: ${res.error}`;
}

async function saveKey() {
  const key = ttsKeyInput.value.trim();
  if (!key) {
    setTtsStatus('Paste a key first.', 'error');
    return false;
  }
  // Check the key before storing it, so typos are caught immediately.
  setTtsStatus('Checking the key with Soniox…');
  const check = await ttsMessage({ type: 'tts-voices', key });
  if (!check.ok) {
    setTtsStatus(`Key not saved: ${check.error}`, 'error');
    return false;
  }
  const res = await ttsMessage({ type: 'tts-key-set', key });
  if (!res.ok) {
    setTtsStatus(`Couldn't save the key: ${res.error}`, 'error');
    return false;
  }
  ttsKeyInput.value = '';
  showKeyState(res.hint);
  setTtsStatus(`Key saved. ${check.voices.length} voices available.`, 'ok');
  renderPreview();
  return true;
}

document.getElementById('ttsKeySave').addEventListener('click', saveKey);
ttsKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveKey();
  }
});
ttsKeyInput.addEventListener('input', () => showKeyState(keyHint));

document.getElementById('ttsKeyRemove').addEventListener('click', async () => {
  const res = await ttsMessage({ type: 'tts-key-set', key: '' });
  if (!res.ok) {
    setTtsStatus(`Couldn't remove the key: ${res.error}`, 'error');
    return;
  }
  showKeyState('');
  setTtsStatus('Key removed. Text-to-speech is off.', 'ok');
  renderPreview();
});

document.getElementById('ttsLoadVoices').addEventListener('click', async () => {
  setTtsStatus('Loading voices…');
  const res = await ttsMessage({ type: 'tts-voices', key: ttsKeyInput.value.trim() });
  if (!res.ok) {
    setTtsStatus(`Couldn't load voices: ${res.error}`, 'error');
    return;
  }
  // Chinese voices first, then the rest alphabetically.
  const zh = ['Haoran', 'Zihan', 'Wei', 'Meilin'];
  const voices = [...res.voices].sort((a, b) => (zh.includes(b.id) - zh.includes(a.id)) || a.id.localeCompare(b.id));
  ttsVoices.replaceChildren(...voices.map((v) => {
    const o = document.createElement('option');
    o.value = v.id;
    o.textContent = `${v.id}${v.gender ? ` (${v.gender})` : ''}: ${v.description}`;
    return o;
  }));
  setTtsStatus(`${voices.length} voices loaded. Pick one from the Voice field's suggestions.`, 'ok');
});

document.getElementById('ttsTest').addEventListener('click', async (e) => {
  if (ttsKeyInput.value.trim() && !(await saveKey())) return;
  setTtsStatus('Generating speech…');
  const res = await ZhTts.speak(document.getElementById('ttsTry'), '你好，欢迎', e.currentTarget);
  // ZhTts shows failures under the button; mirror successes in the status line.
  if (res.ok) setTtsStatus(res.cached ? 'Played from the local cache (not billed).' : 'Played. The clip is now cached.', 'ok');
  else setTtsStatus('', '');
  refreshCacheInfo();
});

document.getElementById('ttsCacheClear').addEventListener('click', async () => {
  const res = await ttsMessage({ type: 'tts-cache-clear' });
  setTtsStatus(res.ok ? 'Audio cache cleared.' : `Couldn't clear the cache: ${res.error}`, res.ok ? 'ok' : 'error');
  refreshCacheInfo();
});

async function initTts() {
  const res = await ttsMessage({ type: 'tts-key-status' });
  showKeyState(res.ok ? res.hint : '');
  if (!res.ok) setTtsStatus(`Couldn't read the key status: ${res.error}`, 'error');
  refreshCacheInfo();
}

ZhSettings.onTtsAvailableChange((available) => {
  ttsAvailable = available;
  renderPreview();
});

// --- AI prompts ----------------------------------------------------------------
// Keys go to the background like the Soniox key (one per provider); this page only gets
// masked hints back.

const aiKeyInput = document.getElementById('aiKey');
const aiKeyState = document.getElementById('aiKeyState');
const aiStatus = document.getElementById('aiStatus');
const aiModels = document.getElementById('aiModels');
const aiPromptList = document.getElementById('aiPrompts');

function setAiStatus(text, kind = '') {
  showStatusLine(aiStatus, text, kind);
}

const aiProvider = () => ZhSettings.aiEndpoint(settings).provider;

// Base URL for the selected provider, reading the field directly so a URL typed just
// before clicking a button is used even if its change event hasn't been saved yet.
function aiBaseUrl() {
  const typed = form.elements.aiBaseUrl.value;
  return ZhSettings.aiEndpoint({ ...settings, aiBaseUrl: typed }).baseUrl;
}

function fillModels(models) {
  aiModels.replaceChildren(...models.map((id) => {
    const o = document.createElement('option');
    o.value = id;
    return o;
  }));
}

let aiShownProvider = null;

function updateAiProvider() {
  const provider = aiProvider();
  const preset = ZhSettings.AI_PROVIDERS[provider];
  const custom = provider === 'custom';
  document.getElementById('aiBaseUrlRow').hidden = !custom;
  document.getElementById('aiBaseUrlHint').hidden = !custom;
  form.elements.aiModel.placeholder = preset.models[0] ? `${preset.models[0]} (default)` : 'Model name, e.g. qwen3:8b';
  if (aiShownProvider !== provider) {
    aiShownProvider = provider;
    fillModels(preset.models);
    aiKeyInput.value = '';
    setAiStatus('');
    refreshAiKey();
  }
}

let aiKeyHint = '';

function showAiKeyState(hint) {
  aiKeyHint = hint;
  const custom = aiProvider() === 'custom';
  const name = ZhSettings.AI_PROVIDERS[aiProvider()].label;
  aiKeyState.textContent = hint
    ? `Saved for ${custom ? 'this custom server' : name} (${hint}).`
    : custom ? 'Not set (optional for local servers).' : `Not set. AI prompts are off until you add a ${name} key.`;
  aiKeyState.className = `key-state ${hint ? 'on' : 'off'}`;
  document.getElementById('aiKeyRemove').hidden = !hint;
  aiKeyInput.placeholder = hint ? 'Paste a new key to replace the saved one' : `Paste ${custom ? 'an' : `a ${name}`} API key`;
}

async function refreshAiKey() {
  const provider = aiProvider();
  const res = await ttsMessage({ type: 'ai-key-status', provider });
  if (provider !== aiProvider()) return; // switched again meanwhile
  showAiKeyState(res.ok ? res.hint : '');
  if (!res.ok) setAiStatus(`Couldn't read the key status: ${res.error}`, 'error');
}

async function refreshAiCacheInfo() {
  const res = await ttsMessage({ type: 'ai-cache-stats' });
  document.getElementById('aiCacheInfo').textContent = res.ok
    ? `${res.count} answer${res.count === 1 ? '' : 's'}, ${(res.bytes / 1024).toFixed(0)} KB (max 5 MB, least recently used removed first)`
    : `unavailable: ${res.error}`;
}

// Asks for access to the provider's site so the background can call it regardless of
// CORS. Must be called synchronously from a click handler (before any await).
function requestAccess(baseUrl) {
  let origin;
  try {
    const u = new URL(baseUrl);
    origin = `${u.protocol}//${u.hostname}/*`;
  } catch {
    return Promise.resolve(false);
  }
  try {
    return chrome.permissions.request({ origins: [origin] }).catch(() => false);
  } catch {
    return Promise.resolve(false); // origin outside optional_host_permissions
  }
}

async function loadModels(key) {
  const res = await ttsMessage({ type: 'ai-models', provider: aiProvider(), baseUrl: aiBaseUrl(), key });
  if (res.ok && res.models.length) fillModels(res.models);
  return res;
}

async function saveAiKey() {
  const key = aiKeyInput.value.trim();
  if (!key) {
    setAiStatus('Paste a key first.', 'error');
    return;
  }
  const provider = aiProvider();
  const access = requestAccess(aiBaseUrl());
  setAiStatus('Checking the key…');
  await access;
  // Check the key before storing it, so typos are caught immediately. Custom servers
  // may not implement /models, so for them a failed check is only a warning.
  const check = await loadModels(key);
  if (!check.ok && provider !== 'custom') {
    setAiStatus(`Key not saved: ${check.error}`, 'error');
    return;
  }
  const res = await ttsMessage({ type: 'ai-key-set', provider, key });
  if (!res.ok) {
    setAiStatus(`Couldn't save the key: ${res.error}`, 'error');
    return;
  }
  aiKeyInput.value = '';
  showAiKeyState(res.hint);
  setAiStatus(check.ok
    ? `Key saved. ${check.models.length} models available. Hover a word to try the prompts.`
    : `Key saved, but the model list couldn't be loaded: ${check.error}`, check.ok ? 'ok' : 'error');
}

document.getElementById('aiKeySave').addEventListener('click', saveAiKey);
aiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveAiKey();
  }
});

document.getElementById('aiKeyRemove').addEventListener('click', async () => {
  const res = await ttsMessage({ type: 'ai-key-set', provider: aiProvider(), key: '' });
  if (!res.ok) {
    setAiStatus(`Couldn't remove the key: ${res.error}`, 'error');
    return;
  }
  showAiKeyState('');
  setAiStatus('Key removed.', 'ok');
});

document.getElementById('aiLoadModels').addEventListener('click', async () => {
  const access = requestAccess(aiBaseUrl());
  setAiStatus('Connecting…');
  await access;
  const res = await loadModels(aiKeyInput.value.trim());
  if (!res.ok) setAiStatus(`Couldn't load models: ${res.error}`, 'error');
  else setAiStatus(`Connected. ${res.models.length} models available. Pick one from the Model field's suggestions.`, 'ok');
});

document.getElementById('aiCacheClear').addEventListener('click', async () => {
  const res = await ttsMessage({ type: 'ai-cache-clear' });
  setAiStatus(res.ok ? 'Answer cache cleared.' : `Couldn't clear the cache: ${res.error}`, res.ok ? 'ok' : 'error');
  refreshAiCacheInfo();
});

ZhSettings.onAiAvailableChange((available) => {
  aiAvailable = available;
  renderPreview();
});

// --- Prompt editor ---

function readPrompts() {
  return [...aiPromptList.querySelectorAll('.prompt')].map((row) => ({
    id: row.dataset.id,
    label: row.querySelector('.prompt-label').value.trim() || 'Prompt',
    template: row.querySelector('.prompt-template').value,
  }));
}

function promptRow(p, i, count) {
  const { h } = ZhRender;
  return h('div', { class: 'prompt', 'data-id': p.id },
    h('div', { class: 'prompt-head' },
      h('input', { type: 'text', class: 'prompt-label', value: p.label, maxlength: '40', 'aria-label': 'Prompt label', placeholder: 'Label shown in the popup' }),
      h('button', { type: 'button', 'data-move': '-1', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, text: '↑' }),
      h('button', { type: 'button', 'data-move': '1', title: 'Move down', 'aria-label': 'Move down', disabled: i === count - 1, text: '↓' }),
      h('button', { type: 'button', class: 'danger', 'data-remove': '', title: 'Delete', 'aria-label': 'Delete prompt', text: '×' })),
    h('textarea', { class: 'prompt-template', rows: '4', spellcheck: 'false', 'aria-label': 'Prompt text', text: p.template }));
}

// Rebuilds the editor unless it already shows the stored prompts (so saving one field
// doesn't steal focus from the next).
function renderPrompts() {
  if (JSON.stringify(readPrompts()) === JSON.stringify(settings.aiPrompts)) return;
  const list = settings.aiPrompts;
  aiPromptList.replaceChildren(...list.map((p, i) => promptRow(p, i, list.length)));
}

async function savePrompts(list) {
  try {
    await save({ aiPrompts: list });
    renderPrompts();
  } catch (err) {
    // storage.sync limits one settings item to 8 KB.
    setAiStatus(`Couldn't save the prompts (${err.message}). Try shorter prompts.`, 'error');
  }
}

aiPromptList.addEventListener('change', (e) => {
  // Show the label as saved (trimmed, or the fallback) without rebuilding the row.
  if (e.target.matches('.prompt-label')) e.target.value = e.target.value.trim() || 'Prompt';
  savePrompts(readPrompts());
});
aiPromptList.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const list = readPrompts();
  const i = [...aiPromptList.children].indexOf(button.closest('.prompt'));
  if (button.hasAttribute('data-remove')) list.splice(i, 1);
  else {
    const j = i + Number(button.dataset.move);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
  }
  savePrompts(list);
});

document.getElementById('aiPromptAdd').addEventListener('click', async () => {
  await savePrompts([...readPrompts(), { id: `p${Date.now().toString(36)}`, label: 'New prompt', template: 'Explain {word} ({pinyin}) in the sentence: {sentence}' }]);
  aiPromptList.lastElementChild?.querySelector('.prompt-label')?.select();
});

document.getElementById('aiPromptsReset').addEventListener('click', async () => {
  await savePrompts(ZhSettings.DEFAULT_PROMPTS);
  await save({ aiAskTemplate: ZhSettings.DEFAULTS.aiAskTemplate });
  writeControl(form.elements.aiAskTemplate, settings.aiAskTemplate);
  setAiStatus('Default prompts restored.', 'ok');
});

// --- Search link editor ---

const searchList = document.getElementById('searchEngines');
const searchErrors = document.getElementById('searchErrors');

function readSearchEngines() {
  return [...searchList.querySelectorAll('.engine')].map((row) => ({
    id: row.dataset.id,
    name: row.querySelector('.engine-name').value.trim() || 'Search',
    url: row.querySelector('.engine-url').value.trim(),
  }));
}

function engineRow(e, i, count) {
  const { h } = ZhRender;
  return h('div', { class: 'engine', 'data-id': e.id },
    h('input', { type: 'text', class: 'engine-name', value: e.name, maxlength: '30', 'aria-label': 'Name', placeholder: 'Name' }),
    h('input', { type: 'url', class: 'engine-url', value: e.url, spellcheck: 'false', 'aria-label': 'URL with %s for the word', placeholder: 'https://www.example.com/search?q=%s' }),
    h('button', { type: 'button', 'data-move': '-1', title: 'Move up', 'aria-label': 'Move up', disabled: i === 0, text: '↑' }),
    h('button', { type: 'button', 'data-move': '1', title: 'Move down', 'aria-label': 'Move down', disabled: i === count - 1, text: '↓' }),
    h('button', { type: 'button', class: 'danger', 'data-remove': '', title: 'Delete', 'aria-label': 'Delete search link', text: '×' }));
}

// Flags links whose URL can't be used; the popup leaves them out.
function validateSearchEngines() {
  searchErrors.replaceChildren();
  for (const row of searchList.querySelectorAll('.engine')) {
    const input = row.querySelector('.engine-url');
    const valid = ZhSettings.searchUrl(input.value, '字') !== null;
    input.setAttribute('aria-invalid', String(!valid));
    if (!valid) {
      const name = row.querySelector('.engine-name').value.trim() || 'Search';
      searchErrors.append(ZhRender.h('li', { text: `${name}: the URL must start with http:// or https:// and contain %s (hidden until fixed)` }));
    }
  }
}

// Same as renderPrompts(): only rebuilt when it doesn't show the stored list already.
function renderSearchEngines() {
  if (JSON.stringify(readSearchEngines()) !== JSON.stringify(settings.searchEngines)) {
    const list = settings.searchEngines;
    searchList.replaceChildren(...list.map((e, i) => engineRow(e, i, list.length)));
  }
  validateSearchEngines();
}

async function saveSearchEngines(list) {
  try {
    await save({ searchEngines: list });
    renderSearchEngines();
  } catch (err) {
    showStatus(`Couldn't save the search links (${err.message})`);
  }
}

searchList.addEventListener('input', validateSearchEngines);
searchList.addEventListener('change', (e) => {
  if (e.target.matches('.engine-name')) e.target.value = e.target.value.trim() || 'Search';
  saveSearchEngines(readSearchEngines());
});
searchList.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const list = readSearchEngines();
  const i = [...searchList.children].indexOf(button.closest('.engine'));
  if (button.hasAttribute('data-remove')) list.splice(i, 1);
  else {
    const j = i + Number(button.dataset.move);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
  }
  saveSearchEngines(list);
});

document.getElementById('searchEngineAdd').addEventListener('click', async () => {
  await saveSearchEngines([...readSearchEngines(), { id: `s${Date.now().toString(36)}`, name: 'Search', url: '' }]);
  searchList.lastElementChild?.querySelector('.engine-name')?.select();
});

document.getElementById('searchEnginesReset').addEventListener('click', () => saveSearchEngines(ZhSettings.DEFAULT_SEARCH_ENGINES));

async function initAi() {
  aiAvailable = await ZhSettings.loadAiAvailable();
  refreshAiCacheInfo();
}

async function showDataInfo() {
  try {
    const meta = await (await fetch(chrome.runtime.getURL('data/meta.json'))).json();
    const date = meta.cedict.header.match(/date=(\S+)/)?.[1]?.slice(0, 10) ?? 'unknown';
    document.getElementById('dataInfo').textContent =
      `${meta.cedict.entries.toLocaleString()} CC-CEDICT entries (release ${date}), ` +
      `${meta.chars.toLocaleString()} characters, ${meta.hsk.toLocaleString()} HSK words. ` +
      `Everything is bundled with the extension and works offline.`;
  } catch {
    // meta.json missing; leave blank
  }
}

(async () => {
  settings = await ZhSettings.load();
  populate();
  await Promise.all([initTts(), initAi()]);
  renderPreview();
  showDataInfo();
})();
