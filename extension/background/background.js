// Background entry point (Chrome service worker / Firefox event page, ES module).
// Answers dictionary lookups, text-to-speech and AI requests for content scripts and pages.
import '../shared/pinyin.js';
import '../shared/settings.js';
import { loadDictionary } from './dictionary.js';
import { synthesize, listVoices, prepareText, clampSpeed, MODEL, TtsError } from './tts.js';
import { getSecret, setSecret, secretHint } from './secrets.js';
import * as audioCache from './audio-cache.js';
import * as aiCache from './ai-cache.js';
import { cacheKey } from './hash.js';
import { streamChat, listModels, buildMessages, AiError } from './ai.js';
import { play } from './player.js';

const SONIOX_KEY = 'sonioxApiKey';
const EXTENSION_ORIGIN = chrome.runtime.getURL('');

// Messages that touch secrets or settings data are only accepted from the extension's
// own pages (options), never from content scripts running in web pages.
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
  const key = await cacheKey([MODEL, opts.voice, opts.speed, prepareText(text, opts.style)]);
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

// --- AI prompts ----------------------------------------------------------------

const aiKeyName = (provider) => `aiKey:${provider}`;

// A provider is usable with a key, or, for custom servers (which may need none), once
// the base URL and model are set.
async function syncAiAvailable() {
  const settings = await ZhSettings.load();
  const { provider, baseUrl, model } = ZhSettings.aiEndpoint(settings);
  const available = provider === 'custom' ? Boolean(baseUrl && model) : Boolean(await getSecret(aiKeyName(provider)));
  const { aiAvailable } = await chrome.storage.local.get('aiAvailable');
  if (aiAvailable !== available) await chrome.storage.local.set({ aiAvailable: available });
}

const clip = (value, max) => String(value ?? '').slice(0, max);

// Longest earlier answer sent back in a follow-up (8000 tokens is the most an answer can have).
const MAX_ANSWER = 40000;

// Earlier answers of a thread as sent by the content script, or null if they don't fit.
function threadTurns(turns) {
  if (turns === undefined) return [];
  if (!Array.isArray(turns) || turns.length > ZhSettings.MAX_FOLLOWUPS) return null;
  const valid = turns.every((t, i) => typeof t?.text === 'string' && t.text.trim() && t.text.length <= MAX_ANSWER &&
    (i === 0 || (typeof t.question === 'string' && t.question.trim() && t.question.length <= ZhSettings.MAX_QUESTION)));
  return valid ? turns.map((t, i) => ({ question: i ? t.question : '', text: t.text })) : null;
}

// Answers one prompt over a port named 'ai' (one port per request). The content script
// sends { promptId, vars, question, regenerate } (question only for the "Ask" link), plus
// { turns, followUp } for a follow-up question: the thread's answers so far and the new
// question. It receives
//   { type: 'thinking' }* { type: 'delta', text }* then { type: 'done', cached, truncated, thread }
//   or { type: 'error', error, code }.
// `thread` lists the follow-ups restored from the cache after a cached answer.
// Disconnecting the port (popup closed) aborts the request.
async function runAi(port, message) {
  const ctrl = new AbortController();
  let open = true;
  port.onDisconnect.addListener(() => {
    open = false;
    ctrl.abort();
  });
  const post = (m) => {
    if (!open) return;
    try {
      port.postMessage(m);
    } catch {
      open = false;
    }
  };
  try {
    const settings = await ZhSettings.load();
    const ask = message?.promptId === ZhSettings.ASK_ID;
    const prompt = ask
      ? settings.aiAsk && { template: settings.aiAskTemplate }
      : settings.aiPrompts.find((p) => p.id === message?.promptId);
    if (!prompt) throw new AiError('This prompt no longer exists. Reopen the popup.', { code: 'config' });
    // Part of the messages, so each question gets its own cached answer.
    const question = ask ? clip(message.question, ZhSettings.MAX_QUESTION).trim() : '';
    if (ask && !question) throw new AiError('Type a question first.', { code: 'config' });
    const turns = threadTurns(message.turns);
    if (!turns) throw new AiError('This conversation is too long to continue. Start a new one.', { code: 'config' });
    const followUp = turns.length ? clip(message.followUp, ZhSettings.MAX_QUESTION).trim() : '';
    if (turns.length && !followUp) throw new AiError('Type a question first.', { code: 'config' });
    const { provider, baseUrl, model } = ZhSettings.aiEndpoint(settings);
    const apiKey = await getSecret(aiKeyName(provider));
    if (!apiKey && provider !== 'custom') {
      throw new AiError('AI is off: add an API key in the extension settings.', { code: 'no-key' });
    }
    const v = message.vars ?? {};
    const vars = {
      word: clip(v.word, 64),
      pinyin: clip(v.pinyin, 200),
      definitions: clip(v.definitions, 1500),
      sentence: clip(v.sentence, 400),
      language: settings.aiLanguage || 'English',
    };
    const messages = buildMessages(prompt.template, vars, question, turns, followUp);
    const temperature = settings.aiTemperature;
    const maxTokens = settings.aiMaxTokens;
    // The whole transcript is hashed, so a follow-up's answer is only reused after the
    // same earlier answers.
    const keyFor = (msgs) => cacheKey([baseUrl, model, temperature, maxTokens, msgs]);
    const key = await keyFor(messages);
    if (!message.regenerate) {
      const hit = await aiCache.get(key).catch(() => null);
      if (hit) {
        post({ type: 'delta', text: hit.text });
        const thread = await aiCache.thread(key, [...messages, { role: 'assistant', content: hit.text }], {
          keyFor, max: ZhSettings.MAX_FOLLOWUPS - turns.length,
        }).catch(() => []);
        post({ type: 'done', cached: true, truncated: hit.truncated, thread });
        return;
      }
    }
    // For debugging: the filled-in prompt exactly as sent, in the service worker's console.
    console.log(`[zh-hover] AI request to ${baseUrl} (model ${model}, temperature ${temperature}, max tokens ${maxTokens})` +
      messages.map((m) => `\n\n--- ${m.role} ---\n${m.content}`).join(''));
    // Posting keeps the Chrome service worker alive while a reasoning model thinks.
    let lastThinking = 0;
    const result = await streamChat({
      baseUrl, apiKey, model, messages, temperature, maxTokens, signal: ctrl.signal,
      onDelta: (text) => post({ type: 'delta', text }),
      onReasoning: () => {
        if (Date.now() - lastThinking < 1000) return;
        lastThinking = Date.now();
        post({ type: 'thinking' });
      },
    });
    // The request the previous answer was for: without that answer and the follow-up.
    const parent = turns.length ? await keyFor(messages.slice(0, -2)) : null;
    aiCache.put(key, { text: result.text, model, truncated: result.truncated, parent, question: followUp })
      .catch((err) => console.warn('[zh-hover] AI cache write failed', err));
    post({ type: 'done', cached: false, truncated: result.truncated, thread: [] });
  } catch (err) {
    if (err.code === 'aborted') return;
    console.warn('[zh-hover] AI request failed:', err.message);
    post({ type: 'error', error: err.message, code: err.code ?? 'error' });
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ai' || port.sender?.id !== chrome.runtime.id) return;
  port.onMessage.addListener((message) => runAi(port, message));
});

async function handleAi(message, sender) {
  if (!fromExtensionPage(sender)) return { ok: false, error: 'Not allowed from web pages.', code: 'forbidden' };
  const provider = message.provider in ZhSettings.AI_PROVIDERS ? message.provider : 'openai';
  try {
    switch (message.type) {
      case 'ai-key-set': {
        const key = String(message.key ?? '').trim();
        await setSecret(aiKeyName(provider), key);
        await syncAiAvailable();
        return { ok: true, hint: await secretHint(aiKeyName(provider)) };
      }
      case 'ai-key-status':
        return { ok: true, hint: await secretHint(aiKeyName(provider)) };
      case 'ai-models': {
        // Checks a key typed in the settings before saving it, or the stored key.
        const key = String(message.key ?? '').trim() || (await getSecret(aiKeyName(provider)));
        const { baseUrl } = ZhSettings.aiEndpoint({ ...ZhSettings.DEFAULTS, aiProvider: provider, aiBaseUrl: String(message.baseUrl ?? '') });
        return { ok: true, models: await listModels(baseUrl, key) };
      }
      case 'ai-cache-stats':
        return { ok: true, ...(await aiCache.stats()) };
      case 'ai-cache-clear':
        await aiCache.clear();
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
  if (typeof message?.type === 'string' && message.type.startsWith('ai-')) return handleAi(message, sender);
  switch (message?.type) {
    case 'lookup': {
      const dict = await getDictionary();
      return dict.lookupDetailed(String(message.text ?? '').slice(0, 64));
    }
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

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

// Right-click menu on the toolbar icon. The title can't name the host: reading tab URLs
// before the click would need the "tabs" permission.
async function createMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: 'toggle-site', title: 'Disable / enable on this site', contexts: ['action'] });
}

// Adds or removes the tab's hostname in the site blocklist. A page disabled by some other
// pattern is left alone; that pattern has to be edited in Settings.
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'toggle-site' || !tab?.url) return;
  const url = new URL(tab.url);
  if (!/^(https?|file):$/.test(url.protocol)) return;
  const host = url.hostname || url.protocol;
  const settings = await ZhSettings.load();
  const patterns = settings.disabledPatterns;
  if (patterns.includes(host)) await ZhSettings.save({ disabledPatterns: patterns.filter((p) => p !== host) });
  else if (!ZhSettings.isUrlDisabled(url.href, patterns)) await ZhSettings.save({ disabledPatterns: [...patterns, host] });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.settings) {
    updateBadge().catch(() => {});
    syncAiAvailable().catch(() => {}); // provider settings may have changed
  }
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
  syncAiAvailable().catch(logFailure('AI status check'));
  createMenus().catch(logFailure('menu setup'));
  if (reason === 'install') chrome.runtime.openOptionsPage().catch(logFailure('opening settings'));
});

chrome.runtime.onStartup.addListener(() => {
  updateBadge().catch(logFailure('badge update'));
  syncTtsAvailable().catch(logFailure('text-to-speech status check'));
  syncAiAvailable().catch(logFailure('AI status check'));
  createMenus().catch(logFailure('menu setup'));
});
