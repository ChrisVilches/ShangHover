#!/usr/bin/env node
// Browser smoke test: loads the packaged extension in Chrome and/or Firefox, hovers
// over Chinese text in tests/e2e/fixture.html and checks that the popup appears.
//
//   npm run package && npm run test:e2e [-- chrome|firefox] [--screenshots DIR]
//
// Env: CHROME_PATH (default google-chrome-stable), FIREFOX_PATH (default firefox).
// Branded Chrome only accepts --load-extension via puppeteer's pipe transport.
import puppeteer from 'puppeteer-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const shotsIdx = args.indexOf('--screenshots');
const SHOTS = shotsIdx >= 0 ? args[shotsIdx + 1] : null;
const browsers = args.filter((a) => a === 'chrome' || a === 'firefox');
if (!browsers.length) browsers.push('chrome', 'firefox');

const which = (cmd) => {
  try {
    return execFileSync('which', [cmd]).toString().trim();
  } catch {
    return null;
  }
};

const fixture = fs.readFileSync(new URL('./fixture.html', import.meta.url));
// The same page opted in to the handshake (see "Pages that ask" in content/content.js).
const handshake = fixture.toString().replace('<head>', '<head><meta name="shanghover">');
const server = http
  .createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(req.url === '/handshake' ? handshake : fixture);
  })
  .listen(0);
const URL_ = `http://localhost:${server.address().port}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(name) {
  if (name === 'chrome') {
    const executablePath = process.env.CHROME_PATH ?? which('google-chrome-stable') ?? which('chromium');
    return puppeteer.launch({
      executablePath, headless: true, pipe: true, enableExtensions: [path.join(ROOT, 'dist', 'chrome')],
      args: ['--no-sandbox'], defaultViewport: { width: 1000, height: 800 },
    });
  }
  const browser = await puppeteer.launch({
    browser: 'firefox', executablePath: process.env.FIREFOX_PATH ?? which('firefox'), headless: true,
    defaultViewport: { width: 1000, height: 800 },
  });
  await browser.installExtension(path.join(ROOT, 'dist', 'firefox'));
  return browser;
}

// Centre-right of the i-th character of the element's text (right half exercises the
// caret-after-character correction in the content script).
function charPoint(page, selector, index) {
  return page.evaluate((selector, index) => {
    const walker = document.createTreeWalker(document.querySelector(selector), NodeFilter.SHOW_TEXT);
    let node;
    let k = index;
    while ((node = walker.nextNode())) {
      if (k < node.data.length) break;
      k -= node.data.length;
    }
    const r = document.createRange();
    r.setStart(node, k);
    r.setEnd(node, k + 1);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width * 0.7, y: b.top + b.height / 2 };
  }, selector, index);
}

const popupVisible = (page) =>
  page.evaluate(() => {
    const host = document.querySelector('shang-hover');
    return !!host && getComputedStyle(host).display !== 'none' && host.getBoundingClientRect().height > 50;
  });

const CASES = [
  { name: 'simplified-inline', selector: '#p1', index: 4, expect: true },
  { name: 'traditional', selector: '#p2', index: 2, expect: true },
  { name: 'ruby', selector: '#p3', index: 0, expect: true },
  { name: 'english', selector: '#p4', index: 2, expect: false, before: 'Escape' },
];

let failures = 0;
for (const name of browsers) {
  let browser;
  try {
    browser = await launch(name);
  } catch (err) {
    console.log(`SKIP ${name}: ${err.message.split('\n')[0]}`);
    continue;
  }
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL_);
    await sleep(1000);
    for (const c of CASES) {
      if (c.before) await page.keyboard.press(c.before);
      const p = await charPoint(page, c.selector, c.index);
      await page.mouse.move(p.x, p.y);
      await page.mouse.move(p.x + 1, p.y);
      await sleep(800);
      const visible = await popupVisible(page);
      const ok = visible === c.expect && !errors.length;
      if (!ok) failures++;
      console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${c.name}${errors.length ? ' errors: ' + errors.join('; ') : ''}`);
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        await page
          .screenshot({ path: path.join(SHOTS, `${name}-${c.name}.png`), captureBeyondViewport: false, optimizeForSpeed: true })
          .catch((e) => console.log(`  (screenshot failed: ${e.message.split('\n')[0]})`));
      }
    }

    // Only pages with <meta name="shanghover"> are told whether hover lookups are on.
    const announced = (p) => p.evaluate(() => document.documentElement.dataset.shanghover ?? null);
    const unmarked = (await announced(page)) === null;
    if (!unmarked) failures++;
    console.log(`${unmarked ? 'PASS' : 'FAIL'} ${name} page without the meta is not told about the extension`);
    const hsPage = await browser.newPage();
    await hsPage.goto(URL_ + 'handshake');
    await sleep(1000);
    const hsState = await announced(hsPage);
    if (hsState !== 'active') failures++;
    console.log(`${hsState === 'active' ? 'PASS' : 'FAIL'} ${name} page with the meta is told hover lookups are active (got ${hsState})`);
    await page.bringToFront();

    // A popup taller than the room above and below the word must not cover the mouse.
    await page.keyboard.press('Escape');
    await page.setViewport({ width: 1000, height: 260 });
    await sleep(300);
    const p = await charPoint(page, '#p2', 2);
    await page.mouse.move(p.x, p.y);
    await page.mouse.move(p.x + 1, p.y);
    await sleep(800);
    const r = await page.evaluate(() => {
      const b = document.querySelector('shang-hover').getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
    });
    const covered = p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
    const tight = await popupVisible(page) && !covered;
    if (!tight) failures++;
    console.log(`${tight ? 'PASS' : 'FAIL'} ${name} popup does not cover the mouse (mouse ${Math.round(p.y)}, popup ${Math.round(r.top)}-${Math.round(r.bottom)})`);

    // 'far' puts the popup in the other half of the window. Settings are written from the
    // service worker, which only Chrome exposes here.
    if (name === 'chrome') {
      await page.keyboard.press('Escape');
      await page.setViewport({ width: 1000, height: 800 });
      const sw = await browser.waitForTarget((t) => t.type() === 'service_worker');
      await (await sw.worker()).evaluate(() => chrome.storage.sync.set({ settings: { popupPosition: 'far' } }));
      await sleep(300);
      const q = await charPoint(page, '#p1', 4);
      await page.mouse.move(q.x, q.y);
      await page.mouse.move(q.x + 1, q.y);
      await sleep(800);
      const left = await page.evaluate(() => document.querySelector('shang-hover').getBoundingClientRect().left);
      const far = await popupVisible(page) && left > 500;
      if (!far) failures++;
      console.log(`${far ? 'PASS' : 'FAIL'} ${name} far position puts the popup on the other side (mouse x ${Math.round(q.x)}, popup left ${Math.round(left)})`);

      // 'spaced' leaves a gap of about two lines, shrinking it near the window edges
      // rather than leaving the viewport or covering the word.
      await (await sw.worker()).evaluate(() => chrome.storage.sync.set({ settings: { popupPosition: 'spaced' } }));
      // Window heights tuned to the fixture: room for the full gap, room for the popup
      // but not the full gap, and room for neither (so it goes beside the word).
      const SPACED = [
        { height: 800, expect: (g) => !g.beside && g.gap >= 24 },
        { height: 480, expect: (g) => !g.beside && g.gap >= 6 && g.gap < 24 },
        { height: 260, expect: (g) => g.beside },
      ];
      for (const { height, expect } of SPACED) {
        await page.keyboard.press('Escape');
        await page.setViewport({ width: 1000, height });
        await sleep(300);
        const s = await charPoint(page, '#p2', 2);
        await page.mouse.move(s.x, s.y);
        await page.mouse.move(s.x + 1, s.y);
        await sleep(800);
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
        const ok = await popupVisible(page) && g.inView && !g.covers && expect(g);
        if (!ok) failures++;
        console.log(`${ok ? 'PASS' : 'FAIL'} ${name} spaced position at height ${height} (${g.beside ? 'beside' : `gap ${Math.round(g.gap)}`}, in view: ${g.inView}, covers mouse: ${g.covers})`);
      }

      // Turning hover lookups off is announced to an opted-in page straight away.
      await (await sw.worker()).evaluate(() => chrome.storage.sync.set({ settings: { enabled: false } }));
      await sleep(300);
      const offState = await announced(hsPage);
      if (offState !== 'inactive') failures++;
      console.log(`${offState === 'inactive' ? 'PASS' : 'FAIL'} ${name} turning lookups off is announced as inactive (got ${offState})`);
    }
  } finally {
    await browser.close();
  }
}
server.close();
process.exit(failures ? 1 : 0);
