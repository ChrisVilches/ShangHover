#!/usr/bin/env node
// Text-to-speech end-to-end test in real Chrome/Firefox with the packaged extension.
// Makes a few real (billed, tiny) Soniox requests, so it needs SONIOX_API_KEY (skipped
// without it) and is not part of `npm test`.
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
//
// The tests run in order and share one browser per suite. Assertions on text that could
// contain the key use assert.ok with a fixed message, so a failure never prints the key.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { browserPath, launchChrome, launchFirefox, parseArgs, sleep } from './helpers.mjs';

const KEY = process.env.SONIOX_API_KEY;
const { browsers } = parseArgs(['chrome']);
const FIREFOX_ID = 'shanghover@zh-plugin';
const FIREFOX_UUID = '0b6c7f63-3d2a-4f5e-9a51-6f5b8a1c2d3e';

async function launch(name) {
  if (name === 'chrome') {
    const browser = await launchChrome({ args: ['--autoplay-policy=no-user-gesture-required'] });
    const sw = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
    return { browser, base: `chrome-extension://${new URL(sw.url()).host}/` };
  }
  const browser = await launchFirefox({
    extraPrefsFirefox: {
      'extensions.webextensions.uuids': JSON.stringify({ [FIREFOX_ID]: FIREFOX_UUID }),
      'media.autoplay.default': 0,
    },
  });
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

const skipReason = (name) => (!KEY ? 'SONIOX_API_KEY not set' : !browserPath(name) && `${name} not found`);

for (const name of browsers) {
  describe(name, { skip: skipReason(name) }, () => {
    let browser;
    let base;
    let opt; // the settings page
    const errors = [];
    // Settings errors are shown with a native alert.
    const alerts = [];
    const speakButtons = () => opt.$$('#preview [data-speak]');
    const setVoice = (voice) => opt.$eval('input[name="ttsVoice"]', (el, voice) => { el.value = voice; el.dispatchEvent(new Event('change', { bubbles: true })); }, voice);

    before(async () => {
      ({ browser, base } = await launch(name));
      opt = await extensionPage(browser, base, 'options/options.html');
      opt.on('pageerror', (e) => errors.push(e.message));
      opt.on('dialog', (d) => { alerts.push(d.message()); d.accept(); });
      await sleep(1000);
    });
    after(() => browser?.close());

    test('Speech tab shows its panel', async () => {
      await opt.click('#tab-speech');
      assert.ok(await opt.$eval('#panel-speech', (el) => !el.hidden));
    });

    test('no key -> TTS off', async () => {
      assert.match(await opt.$eval('#ttsKeyState', (el) => el.textContent), /Not set/);
    });

    test('no key -> no speak buttons', async () => {
      await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
      await sleep(500);
      assert.equal((await speakButtons()).length, 0);
    });

    test("invalid key rejected with Soniox's message", async () => {
      await opt.type('#ttsKey', 'not-a-real-key');
      await opt.click('#ttsKeySave');
      const start = Date.now();
      while (!alerts.length && Date.now() - start < 25000) await sleep(250);
      assert.match(alerts.shift() ?? '', /Key not saved: Soniox rejected the API key \(HTTP 401\)/);
    });

    describe('with a valid key', () => {
      test('valid key saved', async () => {
        await opt.$eval('#ttsKey', (el) => { el.value = ''; });
        await opt.type('#ttsKey', KEY);
        await opt.click('#ttsKeySave');
        assert.match(await waitForText(opt, '#ttsStatus', /Key saved|not saved/), /Key saved\. \d+ voices/);
      });

      test('only a masked hint is shown', async () => {
        const state = await opt.$eval('#ttsKeyState', (el) => el.textContent);
        assert.ok(state.includes(`••••${KEY.slice(-4)}`), 'masked hint missing');
        assert.ok(!state.includes(KEY.slice(0, 12)), 'key shown in the key state');
      });

      test('key field cleared', async () => {
        assert.ok((await opt.$eval('#ttsKey', (el) => el.value)) === '', 'key field not cleared');
      });

      // The key must not be in chrome.storage (readable by content scripts) or the DOM.
      test('key absent from chrome.storage, ttsAvailable flag set', async () => {
        const local = await opt.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
        const sync = await opt.evaluate(async () => JSON.stringify(await chrome.storage.sync.get(null)));
        assert.ok(!(local + sync).includes(KEY.slice(4, 20)), 'API key found in chrome.storage');
        assert.equal(JSON.parse(local).ttsAvailable, true);
      });

      test('key absent from the page', async () => {
        assert.ok(!(await opt.content()).includes(KEY.slice(4, 20)), 'API key found in the page');
      });

      test('IndexedDB holds ciphertext, not the key', async () => {
        const record = await opt.evaluate(() => new Promise((resolve) => {
          const req = indexedDB.open('zh-hover');
          req.onsuccess = () => {
            const get = req.result.transaction('secrets').objectStore('secrets').get('sonioxApiKey');
            get.onsuccess = () => resolve(new TextDecoder().decode(get.result.data));
          };
        }));
        assert.ok(!record.includes(KEY.slice(4, 20)), 'API key stored in plain text');
      });

      // Speak buttons appear and playback works; the second play is served from cache.
      test('speak buttons shown', async () => {
        await sleep(500);
        assert.ok((await speakButtons()).length > 0);
      });

      test('first play synthesizes', async () => {
        await opt.click('#ttsTest');
        const played = await waitForText(opt, '#ttsStatus', /Played|failed/i, 30000);
        const ttsError = await opt.$eval('#tts', (el) => el.querySelector('.tts-error')?.textContent ?? '');
        assert.match(played, /Played\. The clip is now cached/, ttsError);
      });

      test('replay comes from the cache', async () => {
        await opt.click('#ttsTest');
        assert.match(await waitForText(opt, '#ttsStatus', /from the local cache/, 30000), /from the local cache/);
      });

      test('cache stats', async () => {
        assert.match(await waitForText(opt, '#ttsCacheInfo', /clip/), /^1 clip/);
      });

      // An invalid voice makes Soniox return HTTP 400.
      test('error shown for a failing request', async () => {
        await setVoice('NoSuchVoice');
        await sleep(500);
        await opt.click('#ttsTest');
        const err = await waitForText(opt, '#ttsTry .tts-error', /failed/, 30000);
        await setVoice('Haoran');
        assert.match(err, /Text-to-speech failed: Soniox request failed \(HTTP 400\)\. Invalid voice/);
      });

      // Cached word: not billed again.
      test('toolbar popup search results get speak buttons', async () => {
        await opt.evaluate(() => window.open('/popup/popup.html'));
        const pop = await extensionPage(browser, base, 'popup/popup.html');
        pop.on('pageerror', (e) => errors.push(e.message));
        await sleep(500);
        await pop.type('#query', '你好，欢迎');
        await sleep(1000);
        assert.ok((await pop.$$('#results [data-speak]')).length > 0);
      });

      // Hover a word and press S. The popup lives in a shadow root, so success is observed
      // through the audio cache gaining a clip.
      test('S key in the page popup speaks the word', async () => {
        const server = http.createServer((_req, res) => {
          res.setHeader('content-type', 'text/html; charset=utf-8');
          res.end('<!doctype html><meta charset="utf-8"><p id="w" style="font:24px sans-serif;padding:40px">图书馆</p>');
        }).listen(0);
        try {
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
          assert.match(clips, /^2 clips/);
        } finally {
          server.close();
        }
      });

      test('removing the key turns TTS off again', async () => {
        await opt.bringToFront();
        await opt.click('#ttsKeyRemove');
        assert.match(await waitForText(opt, '#ttsStatus', /Key removed/), /Key removed/);
        await sleep(500);
        assert.equal((await speakButtons()).length, 0);
      });
    });

    test('no page errors', () => {
      assert.deepEqual(errors, []);
    });
  });
}
