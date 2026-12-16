// Background entry point (Chrome service worker / Firefox event page, ES module).
// Answers dictionary lookups for content scripts and extension pages.
import '../shared/pinyin.js';
import '../shared/settings.js';
import { loadDictionary } from './dictionary.js';

// Cache of the loaded dictionary for the lifetime of this worker instance. It is a
// pure cache: when the worker is torn down it is simply rebuilt on the next lookup.
let dictionaryPromise = null;

function getDictionary() {
  dictionaryPromise ??= loadDictionary((p) => chrome.runtime.getURL(p)).catch((err) => {
    dictionaryPromise = null;
    throw err;
  });
  return dictionaryPromise;
}

async function handle(message) {
  switch (message?.type) {
    case 'lookup': {
      const dict = await getDictionary();
      return dict.lookupDetailed(String(message.text ?? '').slice(0, 64));
    }
    case 'search': {
      const dict = await getDictionary();
      return dict.search(String(message.query ?? '').slice(0, 64), { limit: message.limit ?? 40 });
    }
    case 'warmup':
      await getDictionary();
      return true;
    default:
      return undefined;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  handle(message).then(sendResponse, (err) => {
    console.error('[zh-hover]', err);
    sendResponse(null);
  });
  return true; // keep the channel open for the async response
});

async function updateBadge() {
  const settings = await ZhSettings.load();
  await chrome.action.setBadgeText({ text: settings.enabled ? '' : 'off' });
  await chrome.action.setBadgeBackgroundColor({ color: '#6f6a62' });
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-enabled') {
    const settings = await ZhSettings.load();
    await ZhSettings.save({ enabled: !settings.enabled });
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.settings) updateBadge().catch(() => {});
});

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  await updateBadge();
  if (reason === 'install') await chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => {
  updateBadge().catch(() => {});
});
