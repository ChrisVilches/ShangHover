#!/usr/bin/env node
// Text-to-speech end-to-end test in real Chrome/Firefox with the packaged extension.
// Makes a few real (billed, tiny) Soniox requests, so it needs SONIOX_API_KEY and is
// not part of `npm test`.
//
//   SONIOX_API_KEY=... npm run package && node tests/e2e/tts.mjs [chrome|firefox]
//
// Firefox is opt-in and currently fails to start: Firefox's WebDriver BiDi refuses to
// navigate to moz-extension:// pages and errors ("context is null") on tabs the
// extension opens itself, so the settings page can't be driven. See TODO.md.
//
// Checks: speak buttons hidden without a key; invalid keys are rejected with Soniox's
// message; a valid key is saved but never readable from chrome.storage or the page;
// playback succeeds and the second play comes from the cache; errors show in the UI.
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const KEY = process.env.SONIOX_API_KEY;
if (!KEY) {
  console.log('SKIP: SONIOX_API_KEY not set');
  process.exit(0);
}
const browsers = process.argv.slice(2).filter((a) => a === 'chrome' || a === 'firefox');
if (!browsers.length) browsers.push('chrome');
const FIREFOX_ID = 'shanghover@zh-plugin';
const FIREFOX_UUID = '0b6c7f63-3d2a-4f5e-9a51-6f5b8a1c2d3e';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const which = (cmd) => {
  try {
    return execFileSync('which', [cmd]).toString().trim();
  } catch {
    return null;
  }
};

async function launch(name) {
  if (name === 'chrome') {
    const browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH ?? which('google-chrome-stable') ?? which('chromium'),
      headless: true, pipe: true, enableExtensions: [path.join(ROOT, 'dist', 'chrome')],
      args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
    });
    const sw = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
    return { browser, base: `chrome-extension://${new URL(sw.url()).host}/` };
  }
  const browser = await puppeteer.launch({
    browser: 'firefox', executablePath: process.env.FIREFOX_PATH ?? which('firefox'), headless: true,
    extraPrefsFirefox: {
      'extensions.webextensions.uuids': JSON.stringify({ [FIREFOX_ID]: FIREFOX_UUID }),
      'media.autoplay.default': 0,
    },
  });
  await browser.installExtension(path.join(ROOT, 'dist', 'firefox'));
  return { browser, base: `moz-extension://${FIREFOX_UUID}/` };
}

// Returns the tab showing an extension page. Firefox's WebDriver BiDi refuses to navigate
// to moz-extension:// URLs, so the test uses the settings tab the extension opens on
// install and pages opened from it; Chrome can navigate directly.
async function extensionPage(browser, base, file) {
  const url = base + file;
  const start = Date.now();
  while (Date.now() - start < 10000) {
    const page = (await browser.pages()).find((p) => p.url().startsWith(url));
    if (page) return page;
    if (base.startsWith('chrome-extension:')) {
      const p = await browser.newPage();
      await p.goto(url);
      return p;
    }
    await sleep(250);
  }
  throw new Error(`extension page ${file} did not open`);
}

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}

async function waitForText(page, selector, re, timeout = 25000) {
  const start = Date.now();
  let text = '';
  while (Date.now() - start < timeout) {
    text = await page.$eval(selector, (el) => el.textContent).catch(() => '');
    if (re.test(text)) return text;
    await sleep(250);
  }
  return text;
}

for (const name of browsers) {
  let ctx;
  try {
    ctx = await launch(name);
  } catch (err) {
    console.log(`SKIP ${name}: ${err.message.split('\n')[0]}`);
    continue;
  }
  const { browser, base } = ctx;
  try {
    const opt = await extensionPage(browser, base, 'options/options.html');
    const errors = [];
    opt.on('pageerror', (e) => errors.push(e.message));
    // Settings errors are shown with a native alert.
    const alerts = [];
    opt.on('dialog', (d) => { alerts.push(d.message()); d.accept(); });
    await sleep(1000);
    await opt.click('#tab-speech');
    check(`${name}: Speech tab shows its panel`, await opt.$eval('#panel-speech', (el) => !el.hidden));

    check(`${name}: no key -> TTS off`, /Not set/.test(await opt.$eval('#ttsKeyState', (el) => el.textContent)));
    await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
    await sleep(500);
    check(`${name}: no key -> no speak buttons`, (await opt.$$('#preview [data-speak]')).length === 0);

    // Invalid key: rejected with Soniox's own message, nothing stored.
    await opt.type('#ttsKey', 'not-a-real-key');
    await opt.click('#ttsKeySave');
    const start = Date.now();
    while (!alerts.length && Date.now() - start < 25000) await sleep(250);
    const bad = alerts.shift() ?? '';
    check(`${name}: invalid key rejected`, /Key not saved: Soniox rejected the API key \(HTTP 401\)/.test(bad), bad);

    // Valid key.
    await opt.$eval('#ttsKey', (el) => { el.value = ''; });
    await opt.type('#ttsKey', KEY);
    await opt.click('#ttsKeySave');
    const good = await waitForText(opt, '#ttsStatus', /Key saved|not saved/);
    check(`${name}: valid key saved`, /Key saved\. \d+ voices/.test(good), good);
    const state = await opt.$eval('#ttsKeyState', (el) => el.textContent);
    check(`${name}: only a masked hint is shown`, state.includes(`••••${KEY.slice(-4)}`) && !state.includes(KEY.slice(0, 12)));
    check(`${name}: key field cleared`, (await opt.$eval('#ttsKey', (el) => el.value)) === '');

    // The key must not be in chrome.storage (readable by content scripts) or the DOM.
    const stored = await opt.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)) + JSON.stringify(await chrome.storage.sync.get(null)));
    check(`${name}: key absent from chrome.storage`, !stored.includes(KEY.slice(4, 20)));
    check(`${name}: ttsAvailable flag set`, JSON.parse(stored.split('}{')[0] + '}').ttsAvailable === true);
    const html = await opt.content();
    check(`${name}: key absent from the page`, !html.includes(KEY.slice(4, 20)));
    // ...and is stored encrypted in IndexedDB.
    const record = await opt.evaluate(() => new Promise((resolve) => {
      const req = indexedDB.open('zh-hover');
      req.onsuccess = () => {
        const get = req.result.transaction('secrets').objectStore('secrets').get('sonioxApiKey');
        get.onsuccess = () => resolve(new TextDecoder().decode(get.result.data));
      };
    }));
    check(`${name}: IndexedDB holds ciphertext, not the key`, !record.includes(KEY.slice(4, 20)));

    // Speak buttons appear and playback works; the second play is served from cache.
    await sleep(500);
    check(`${name}: speak buttons shown with a key`, (await opt.$$('#preview [data-speak]')).length > 0);
    await opt.click('#ttsTest');
    const played = await waitForText(opt, '#ttsStatus', /Played|failed/i, 30000);
    const ttsError = await opt.$eval('#tts', (el) => el.querySelector('.tts-error')?.textContent ?? '');
    check(`${name}: first play synthesizes`, /Played\. The clip is now cached/.test(played), played || ttsError);
    await opt.click('#ttsTest');
    const replay = await waitForText(opt, '#ttsStatus', /from the local cache/, 30000);
    check(`${name}: replay comes from cache`, /from the local cache/.test(replay), replay);
    const cache = await waitForText(opt, '#ttsCacheInfo', /clip/);
    check(`${name}: cache stats`, /^1 clip/.test(cache), cache);

    // Errors surface in the UI: an invalid voice makes Soniox return HTTP 400.
    await opt.$eval('input[name="ttsVoice"]', (el) => { el.value = 'NoSuchVoice'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await sleep(500);
    await opt.click('#ttsTest');
    const err = await waitForText(opt, "#ttsTry .tts-error", /failed/, 30000);
    check(`${name}: error shown for a failing request`, /Text-to-speech failed: Soniox request failed \(HTTP 400\)\. Invalid voice/.test(err), err);
    await opt.$eval('input[name="ttsVoice"]', (el) => { el.value = 'Haoran'; el.dispatchEvent(new Event('change', { bubbles: true })); });

    // Toolbar popup search results get speak buttons too (cached word: not billed again).
    await opt.evaluate(() => window.open('/popup/popup.html'));
    const pop = await extensionPage(browser, base, 'popup/popup.html');
    pop.on('pageerror', (e) => errors.push(e.message));
    await sleep(500);
    await pop.type('#query', '你好，欢迎');
    await sleep(1000);
    check(`${name}: toolbar popup speak buttons`, (await pop.$$('#results [data-speak]')).length > 0);

    // In-page popup: hover a word and press S. The popup lives in a closed shadow root,
    // so success is observed through the audio cache gaining a clip.
    const server = http.createServer((_req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end('<!doctype html><meta charset="utf-8"><p id="w" style="font:24px sans-serif;padding:40px">图书馆</p>');
    }).listen(0);
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://localhost:${server.address().port}/`);
    await sleep(800);
    const pt = await page.evaluate(() => {
      const n = document.getElementById('w').firstChild;
      const r = document.createRange();
      r.setStart(n, 0);
      r.setEnd(n, 1);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    });
    await page.mouse.move(pt.x, pt.y);
    await page.mouse.move(pt.x + 1, pt.y);
    await sleep(800);
    await page.keyboard.press('s');
    await opt.bringToFront();
    let clips = '';
    for (let i = 0; i < 60 && !/^2 clips/.test(clips); i++) {
      await sleep(500);
      clips = await opt.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'tts-cache-stats' })).count + ' clips');
    }
    check(`${name}: S key in the page popup speaks the word`, /^2 clips/.test(clips), clips);
    server.close();

    // Removing the key turns TTS off again.
    await opt.bringToFront();
    await opt.click('#ttsKeyRemove');
    const removed = await waitForText(opt, '#ttsStatus', /Key removed/);
    check(`${name}: key removed`, /Key removed/.test(removed), removed);
    await sleep(500);
    check(`${name}: no speak buttons after removal`, (await opt.$$('#preview [data-speak]')).length === 0);
    check(`${name}: no page errors`, errors.length === 0, errors.join('; '));
  } finally {
    await browser.close();
  }
}
process.exit(failures ? 1 : 0);
