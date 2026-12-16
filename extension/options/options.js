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
let statusTimer = 0;
let previewSeq = 0;

// Text, number and textarea fields save on `change` (blur/enter), others on every input.
const savesOnChange = (el) => el.tagName === 'TEXTAREA' || el.type === 'number' || el.type === 'text';

function formatOutput(name, value) {
  if (name === 'hanziScale' || name === 'ttsSpeed') return `${value}×`;
  return `${value}px`;
}

const style = document.createElement('style');
style.textContent = ZhPopupCSS;
document.head.append(style);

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
  toggle('primaryScript', settings.scriptMode !== 'simplified' && settings.scriptMode !== 'traditional');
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
  const el = ZhRender.render(result ?? { groups: [], chars: [] }, { ...settings, ttsAvailable });
  ZhTts.attach(el);
  preview.replaceChildren(el);
}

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
  save({ [el.name]: value });
});

form.addEventListener('change', (e) => {
  const el = e.target;
  if (el.name in ZhSettings.DEFAULTS && savesOnChange(el)) {
    save({ [el.name]: readControl(el) });
  }
});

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

sample.addEventListener('input', renderPreview);
testUrl.addEventListener('input', updateTestResult);

// Reflect changes made elsewhere (toolbar popup, keyboard command, other devices).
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

function setTtsStatus(text, kind = '') {
  ttsStatus.textContent = text;
  ttsStatus.className = `tts-status ${kind}`;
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
  await initTts();
  renderPreview();
  showDataInfo();
})();
