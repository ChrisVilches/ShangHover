// Background entry point (Chrome service worker / Firefox event page, ES module).
// Answers dictionary lookups and text-to-speech requests for content scripts and pages.
import '../shared/pinyin.js';
import '../shared/settings.js';
import { loadDictionary } from './dictionary.js';
import { synthesize, listVoices, prepareText, clampSpeed, MODEL, TtsError } from './tts.js';
import { getSecret, setSecret, secretHint } from './secrets.js';
import * as audioCache from './audio-cache.js';
import { play } from './player.js';

const SONIOX_KEY = 'sonioxApiKey';
const EXTENSION_ORIGIN = chrome.runtime.getURL('');

// Messages that touch secrets or settings data are only accepted from the extension's
// own pages (options, toolbar popup), never from content scripts running in web pages.
const fromExtensionPage = (sender) =>
  sender.id === chrome.runtime.id && typeof sender.url === 'string' && sender.url.startsWith(EXTENSION_ORIGIN);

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

// --- Text-to-speech ----------------------------------------------------------

// In-flight syntheses keyed by cache key, so double clicks share one billed request.
const inflight = new Map();

async function setTtsAvailable(available) {
  await chrome.storage.local.set({ ttsAvailable: available });
}

// Synthesizes (or loads from cache) and plays `text`. Returns { cached }.
async function speak(text) {
  const [apiKey, settings] = await Promise.all([getSecret(SONIOX_KEY), ZhSettings.load()]);
  if (!apiKey) {
    throw new TtsError('Text-to-speech is off: add a Soniox API key in the extension settings.', { code: 'no-key' });
  }
  const opts = { voice: settings.ttsVoice || 'Haoran', speed: clampSpeed(settings.ttsSpeed), style: settings.ttsStyle };
  const key = await audioCache.cacheKey([MODEL, opts.voice, opts.speed, prepareText(text, opts.style)]);
  let bytes = await audioCache.get(key).catch(() => null);
  const cached = Boolean(bytes);
  if (!bytes) {
    let pending = inflight.get(key);
    if (!pending) {
      pending = synthesize(text, { apiKey, ...opts }).finally(() => inflight.delete(key));
      inflight.set(key, pending);
    }
    bytes = await pending;
    audioCache.put(key, bytes).catch((err) => console.warn('[zh-hover] audio cache write failed', err));
  }
  await play(bytes);
  return { cached };
}

const errorResult = (err) => ({ ok: false, error: err.message, code: err.code ?? 'error' });

async function handleTts(message, sender) {
  if (message.type === 'tts-speak') {
    const text = String(message.text ?? '').trim().slice(0, 200);
    if (!text) return { ok: false, error: 'Nothing to speak.', code: 'empty' };
    try {
      return { ok: true, ...(await speak(text)) };
    } catch (err) {
      console.warn('[zh-hover] text-to-speech failed:', err.message);
      return errorResult(err);
    }
  }
  if (!fromExtensionPage(sender)) return { ok: false, error: 'Not allowed from web pages.', code: 'forbidden' };
  try {
    switch (message.type) {
      case 'tts-key-set': {
        const key = String(message.key ?? '').trim();
        await setSecret(SONIOX_KEY, key);
        await setTtsAvailable(key.length > 0);
        return { ok: true, hint: await secretHint(SONIOX_KEY) };
      }
      case 'tts-key-status':
        return { ok: true, hint: await secretHint(SONIOX_KEY) };
      case 'tts-voices': {
        // Checks a key typed in the settings before saving it, or the stored key.
        const key = String(message.key ?? '').trim() || (await getSecret(SONIOX_KEY));
        return { ok: true, voices: await listVoices(key) };
      }
      case 'tts-cache-stats':
        return { ok: true, ...(await audioCache.stats()) };
      case 'tts-cache-clear':
        await audioCache.clear();
        return { ok: true };
      default:
        return undefined;
    }
  } catch (err) {
    return errorResult(err);
  }
}

// ---------------------------------------------------------------------------

async function handle(message, sender) {
  if (message?.target === 'offscreen') return undefined;
  if (typeof message?.type === 'string' && message.type.startsWith('tts-')) return handleTts(message, sender);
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

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target === 'offscreen') return false; // handled by the offscreen document
  handle(message, sender).then(sendResponse, (err) => {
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

// Keeps the non-secret ttsAvailable flag consistent with the stored key.
async function syncTtsAvailable() {
  await setTtsAvailable(Boolean(await getSecret(SONIOX_KEY)));
}

// Each step runs independently so one failure doesn't block the others.
const logFailure = (what) => (err) => console.warn(`[zh-hover] ${what} failed:`, err);

chrome.runtime.onInstalled.addListener(({ reason }) => {
  updateBadge().catch(logFailure('badge update'));
  syncTtsAvailable().catch(logFailure('text-to-speech status check'));
  if (reason === 'install') chrome.runtime.openOptionsPage().catch(logFailure('opening settings'));
});

chrome.runtime.onStartup.addListener(() => {
  updateBadge().catch(logFailure('badge update'));
  syncTtsAvailable().catch(logFailure('text-to-speech status check'));
});
