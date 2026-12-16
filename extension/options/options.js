// Options page: binds form controls named after settings keys to chrome.storage.sync.
const form = document.getElementById('form');
const statusEl = document.getElementById('status');
const preview = document.getElementById('preview');
const sample = document.getElementById('sample');
const patternErrors = document.getElementById('patternErrors');
const testUrl = document.getElementById('testUrl');
const testResult = document.getElementById('testResult');

let settings = { ...ZhSettings.DEFAULTS };
let statusTimer = 0;
let previewSeq = 0;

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
  return el.value;
}

function writeControl(el, value) {
  if (el.name === 'disabledPatterns') el.value = value.join('\n');
  else if (el.type === 'checkbox') el.checked = value;
  else el.value = value;
  const out = form.querySelector(`output[data-for="${el.name}"]`);
  if (out) out.textContent = el.name === 'hanziScale' ? `${value}×` : `${value}px`;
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
  preview.replaceChildren(ZhRender.render(result ?? { groups: [], chars: [] }, settings));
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
  if (out) out.textContent = el.name === 'hanziScale' ? `${value}×` : `${value}px`;
  if (el.name === 'disabledPatterns') {
    settings.disabledPatterns = value;
    validatePatterns();
    updateTestResult();
  }
  // Textareas and number fields save on change to avoid a write per keystroke.
  if (el.tagName === 'TEXTAREA' || el.type === 'number') return;
  save({ [el.name]: value });
});

form.addEventListener('change', (e) => {
  const el = e.target;
  if (el.name in ZhSettings.DEFAULTS && (el.tagName === 'TEXTAREA' || el.type === 'number')) {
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
  renderPreview();
  showDataInfo();
})();
