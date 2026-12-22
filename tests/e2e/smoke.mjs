#!/usr/bin/env node
// Browser smoke test: loads the packaged extension in Chrome and/or Firefox, hovers
// over Chinese text in tests/e2e/fixture.html and checks that the popup appears.
//
//   npm run package && npm run test:e2e [-- chrome|firefox] [--screenshots DIR]
//
// Env: CHROME_PATH (default google-chrome-stable), FIREFOX_PATH (default firefox).
// A browser that isn't installed is skipped.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { browserPath, charPoint, launchChrome, launchFirefox, parseArgs, screenshot, sleep } from './helpers.mjs';

const { browsers, shots: SHOTS } = parseArgs(['chrome', 'firefox']);

const fixture = fs.readFileSync(new URL('./fixture.html', import.meta.url));
// The same page opted in to the handshake (see "Pages that ask" in content/content.js).
const handshake = fixture.toString().replace('<head>', '<head><meta name="shanghover">');
const serve = () =>
  http
    .createServer((req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(req.url === '/handshake' ? handshake : fixture);
    })
    .listen(0);

const VIEWPORT = { width: 1000, height: 800 };
const launch = (name) => (name === 'chrome' ? launchChrome({ defaultViewport: VIEWPORT }) : launchFirefox({ defaultViewport: VIEWPORT }));

// Centre-right of the character (right half exercises the caret-after-character
// correction in the content script).
const point = (page, selector, index) => charPoint(page, selector, index, 0.7);

async function hover(page, p) {
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  await sleep(800);
}

const popupVisible = (page) =>
  page.evaluate(() => {
    const host = document.querySelector('shang-hover');
    return !!host && getComputedStyle(host).display !== 'none' && host.getBoundingClientRect().height > 50;
  });

const popupRect = (page) =>
  page.evaluate(() => {
    const b = document.querySelector('shang-hover').getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
  });

const searchLinks = (page) =>
  page.evaluate(() =>
    [...document.querySelector('shang-hover').shadowRoot.querySelectorAll('.search-link')]
      .map((a) => ({ name: a.textContent, href: a.href })));

// Centre of the popup's search link called `name`.
const searchLinkPoint = (page, name) =>
  page.evaluate((name) => {
    const a = [...document.querySelector('shang-hover').shadowRoot.querySelectorAll('.search-link')]
      .find((l) => l.textContent === name);
    const b = a.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, name);

// Only pages with <meta name="shanghover"> are told whether hover lookups are on.
const announced = (p) => p.evaluate(() => document.documentElement.dataset.shanghover ?? null);

const CASES = [
  { name: 'simplified-inline', selector: '#p1', index: 4, expect: true },
  { name: 'traditional', selector: '#p2', index: 2, expect: true },
  { name: 'ruby', selector: '#p3', index: 0, expect: true },
  { name: 'english', selector: '#p4', index: 2, expect: false, before: 'Escape' },
];

for (const name of browsers) {
  describe(name, { skip: !browserPath(name) && `${name} not found` }, () => {
    // The server belongs to the suite: a root-level after() only runs on beforeExit,
    // which a listening server never lets happen.
    let server;
    let URL_;
    let browser;
    let page;
    let hsPage;
    const errors = [];

    before(async () => {
      server = serve();
      URL_ = `http://localhost:${server.address().port}/`;
      browser = await launch(name);
      page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(URL_);
      await sleep(1000);
    });
    after(async () => {
      await browser?.close();
      server.close();
    });

    for (const c of CASES) {
      test(`popup ${c.expect ? 'shows' : 'stays hidden'}: ${c.name}`, async () => {
        if (c.before) await page.keyboard.press(c.before);
        await hover(page, await point(page, c.selector, c.index));
        const visible = await popupVisible(page);
        await screenshot(page, SHOTS, `${name}-${c.name}.png`);
        assert.equal(visible, c.expect);
        assert.deepEqual(errors, []);
      });
    }

    test('the default search links fill in the word', async () => {
      await page.keyboard.press('Escape');
      await hover(page, await point(page, '#p1', 4));
      const word = '%E5%AD%A6%E4%B9%A0'; // 学习
      assert.deepEqual(await searchLinks(page), [
        { name: 'Google', href: `https://www.google.com/search?q=${word}+%E4%BB%80%E4%B9%88%E6%84%8F%E6%80%9D` },
        { name: 'Images', href: `https://www.google.com/search?udm=2&q=${word}` },
        { name: 'Wiktionary', href: `https://en.wiktionary.org/wiki/${word}` },
      ]);
    });

    test('page without the meta is not told about the extension', async () => {
      assert.equal(await announced(page), null);
    });

    test('page with the meta is told hover lookups are active', async () => {
      hsPage = await browser.newPage();
      await hsPage.goto(URL_ + 'handshake');
      await sleep(1000);
      assert.equal(await announced(hsPage), 'active');
      await page.bringToFront();
    });

    test('a popup taller than the room above and below the word does not cover the mouse', async () => {
      await page.keyboard.press('Escape');
      await page.setViewport({ width: 1000, height: 260 });
      await sleep(300);
      const p = await point(page, '#p2', 2);
      await hover(page, p);
      assert.ok(await popupVisible(page), 'popup visible');
      const r = await popupRect(page);
      const covered = p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
      assert.ok(!covered, `mouse y ${Math.round(p.y)} is inside popup ${Math.round(r.top)}-${Math.round(r.bottom)}`);
    });

    // Settings are written from the service worker, which only Chrome exposes here.
    describe('settings', { skip: name !== 'chrome' && 'needs the Chrome service worker' }, () => {
      let sw;
      const setSettings = async (settings) => {
        sw ??= await browser.waitForTarget((t) => t.type() === 'service_worker');
        await (await sw.worker()).evaluate((s) => chrome.storage.sync.set({ settings: s }), settings);
      };

      test("'far' puts the popup in the other half of the window", async () => {
        await page.keyboard.press('Escape');
        await page.setViewport(VIEWPORT);
        await setSettings({ popupPosition: 'far' });
        await sleep(300);
        const q = await point(page, '#p1', 4);
        await hover(page, q);
        assert.ok(await popupVisible(page), 'popup visible');
        const { left } = await popupRect(page);
        assert.ok(left > 500, `mouse x ${Math.round(q.x)}, popup left ${Math.round(left)}`);
      });

      // 'spaced' leaves a gap of about two lines, shrinking it near the window edges
      // rather than leaving the viewport or covering the word. Window heights tuned to the
      // fixture: room for the full gap, room for the popup but not the full gap, and room
      // for neither (so it goes beside the word). The word's bottom is at 146 px and the
      // popup is capped at 70vh, so the gap below it is 0.3 * height - 146 - EDGE_BOTTOM
      // (content.js); 'smaller gap' needs that between 6 and 24.
      const SPACED = [
        { height: 800, label: 'full gap', expect: (g) => !g.beside && g.gap >= 24 },
        { height: 660, label: 'smaller gap', expect: (g) => !g.beside && g.gap >= 6 && g.gap < 24 },
        { height: 260, label: 'beside the word', expect: (g) => g.beside },
      ];
      for (const { height, label, expect } of SPACED) {
        test(`'spaced' at window height ${height}: ${label}`, async () => {
          await setSettings({ popupPosition: 'spaced' });
          await page.keyboard.press('Escape');
          await page.setViewport({ width: 1000, height });
          await sleep(300);
          const s = await point(page, '#p2', 2);
          await hover(page, s);
          assert.ok(await popupVisible(page), 'popup visible');
          const g = await page.evaluate((x, y) => {
            const b = document.querySelector('shang-hover').getBoundingClientRect();
            const w = document.querySelector('#p2').getBoundingClientRect();
            return {
              gap: b.top >= w.bottom ? b.top - w.bottom : w.top - b.bottom,
              inView: b.top >= 0 && b.bottom <= innerHeight,
              beside: b.top < w.bottom && b.bottom > w.top,
              covers: x >= b.left && x <= b.right && y >= b.top && y <= b.bottom,
            };
          }, s.x, s.y);
          const detail = `${g.beside ? 'beside' : `gap ${Math.round(g.gap)}`}, in view: ${g.inView}, covers mouse: ${g.covers}`;
          assert.ok(g.inView && !g.covers && expect(g), detail);
        });
      }

      // A search link on the local server, so following it doesn't reach the internet.
      const openSearchPopup = async () => {
        await page.keyboard.press('Escape');
        await setSettings({ searchEngines: [{ id: 'local', name: 'Local', url: `${URL_}search?q=%s` }] });
        await sleep(300);
        await hover(page, await point(page, '#p1', 4));
        assert.deepEqual(await searchLinks(page), [{ name: 'Local', href: `${URL_}search?q=%E5%AD%A6%E4%B9%A0` }]);
      };

      test('a middle click on a search link opens it in a new tab', async () => {
        await page.setViewport(VIEWPORT);
        await openSearchPopup();
        const opened = browser.waitForTarget((t) => t.url().includes('/search?q='), { timeout: 5000 });
        const p = await searchLinkPoint(page, 'Local');
        await page.mouse.click(p.x, p.y, { button: 'middle' });
        const target = await opened;
        assert.equal(target.url(), `${URL_}search?q=%E5%AD%A6%E4%B9%A0`);
        assert.equal(page.url(), URL_);
        await (await target.page())?.close();
      });

      test('a click on a search link opens it in the same tab', async () => {
        await page.bringToFront();
        await openSearchPopup();
        const p = await searchLinkPoint(page, 'Local');
        await Promise.all([page.waitForNavigation(), page.mouse.click(p.x, p.y)]);
        assert.equal(page.url(), `${URL_}search?q=%E5%AD%A6%E4%B9%A0`);
      });

      test('no search links means no search row', async () => {
        await page.goto(URL_);
        await setSettings({ searchEngines: [] });
        await sleep(1000);
        await hover(page, await point(page, '#p1', 4));
        assert.ok(await popupVisible(page), 'popup visible');
        assert.equal(await page.evaluate(() => document.querySelector('shang-hover').shadowRoot.querySelector('.search-bar')), null);
      });

      test('turning lookups off is announced to an opted-in page straight away', async () => {
        await setSettings({ enabled: false });
        await sleep(300);
        assert.equal(await announced(hsPage), 'inactive');
      });
    });
  });
}
