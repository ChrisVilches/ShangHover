// Toolbar popup: global on/off, per-site toggle, detail presets and dictionary search.
const enabledEl = document.getElementById('enabled');
const siteEl = document.getElementById('site');
const siteText = document.getElementById('siteText');
const siteToggle = document.getElementById('siteToggle');
const queryEl = document.getElementById('query');
const resultsEl = document.getElementById('results');

let settings = { ...ZhSettings.DEFAULTS };
let ttsAvailable = false;
let tabUrl = null;
let searchTimer = 0;
let searchSeq = 0;

const style = document.createElement('style');
style.textContent = ZhPopupCSS;
document.head.append(style);

function presetActive(name) {
  return Object.entries(ZhSettings.PRESETS[name]).every(([k, v]) => settings[k] === v);
}

function renderState() {
  enabledEl.checked = settings.enabled;
  for (const b of document.querySelectorAll('[data-preset]')) {
    b.setAttribute('aria-pressed', String(presetActive(b.dataset.preset)));
  }
  if (!tabUrl || !/^(https?|file):/.test(tabUrl.protocol)) {
    siteEl.hidden = true;
    return;
  }
  siteEl.hidden = false;
  const host = tabUrl.hostname || tabUrl.protocol;
  const exact = settings.disabledPatterns.includes(host);
  const disabled = ZhSettings.isUrlDisabled(tabUrl.href, settings.disabledPatterns);
  if (exact) {
    siteText.textContent = `Disabled on ${host}`;
    siteToggle.textContent = 'Enable here';
    siteToggle.hidden = false;
  } else if (disabled) {
    siteText.textContent = `Disabled on this page by a pattern in Settings`;
    siteToggle.hidden = true;
  } else {
    siteText.textContent = host;
    siteToggle.textContent = 'Disable on this site';
    siteToggle.hidden = false;
  }
}

async function save(partial) {
  settings = await ZhSettings.save(partial);
  renderState();
  runSearch();
}

enabledEl.addEventListener('change', () => save({ enabled: enabledEl.checked }));

siteToggle.addEventListener('click', () => {
  const host = tabUrl.hostname || tabUrl.protocol;
  const patterns = settings.disabledPatterns.includes(host)
    ? settings.disabledPatterns.filter((p) => p !== host)
    : [...settings.disabledPatterns, host];
  save({ disabledPatterns: patterns });
});

document.querySelector('.presets').addEventListener('click', (e) => {
  const preset = e.target.closest('[data-preset]')?.dataset.preset;
  if (preset) save(ZhSettings.PRESETS[preset]);
});

ZhTts.attach(resultsEl);

document.getElementById('options').addEventListener('click', () => chrome.runtime.openOptionsPage());

async function runSearch() {
  const seq = ++searchSeq;
  const query = queryEl.value.trim();
  if (!query) {
    resultsEl.replaceChildren();
    return;
  }
  let results = [];
  try {
    results = (await chrome.runtime.sendMessage({ type: 'search', query, limit: 30 })) ?? [];
  } catch {
    // background unavailable
  }
  if (seq === searchSeq) resultsEl.replaceChildren(ZhRender.renderList(results, { ...settings, ttsAvailable }));
}

queryEl.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 150);
});

(async () => {
  [settings, ttsAvailable] = await Promise.all([ZhSettings.load(), ZhSettings.loadTtsAvailable()]);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.url) tabUrl = new URL(tab.url);
  } catch {
    // no tab access (e.g. browser pages)
  }
  renderState();
  chrome.runtime.sendMessage({ type: 'warmup' }).catch(() => {});
})();
