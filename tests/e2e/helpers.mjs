// Shared helpers for the browser e2e tests.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const which = (cmd) => {
  try {
    return execFileSync('which', [cmd]).toString().trim();
  } catch {
    return null;
  }
};

const existing = (p) => (p && fs.existsSync(p) ? p : null);
export const chromePath = () => existing(process.env.CHROME_PATH ?? which('google-chrome-stable') ?? which('chromium'));
export const firefoxPath = () => existing(process.env.FIREFOX_PATH ?? which('firefox'));
export const browserPath = (name) => (name === 'chrome' ? chromePath() : firefoxPath());

// `[chrome|firefox ...] [--screenshots DIR]`; browsers defaults to the given list.
export function parseArgs(defaultBrowsers) {
  const args = process.argv.slice(2);
  const shotsIdx = args.indexOf('--screenshots');
  const browsers = args.filter((a) => a === 'chrome' || a === 'firefox');
  return {
    browsers: browsers.length ? browsers : defaultBrowsers,
    shots: shotsIdx >= 0 ? args[shotsIdx + 1] : null,
  };
}

// Branded Chrome only accepts --load-extension via puppeteer's pipe transport.
export function launchChrome({ args = [], ...opts } = {}) {
  return puppeteer.launch({
    executablePath: chromePath(), headless: true, pipe: true, enableExtensions: [path.join(ROOT, 'dist', 'chrome')],
    args: ['--no-sandbox', ...args], ...opts,
  });
}

export async function launchFirefox(opts = {}) {
  const browser = await puppeteer.launch({ browser: 'firefox', executablePath: firefoxPath(), headless: true, ...opts });
  await browser.installExtension(path.join(ROOT, 'dist', 'firefox'));
  return browser;
}

// Point inside the i-th character of the element's text, `xFraction` of the way across.
export function charPoint(page, selector, index, xFraction = 0.5) {
  return page.evaluate((selector, index, xFraction) => {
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
    return { x: b.left + b.width * xFraction, y: b.top + b.height / 2 };
  }, selector, index, xFraction);
}

// Polls fn until it returns something truthy. Returns the last value on timeout rather
// than throwing, so the assertion that follows reports what was actually there.
export async function waitFor(fn, timeout = 8000) {
  const start = Date.now();
  let value;
  while (Date.now() - start < timeout) {
    value = await fn().catch(() => undefined);
    if (value) return value;
    await sleep(150);
  }
  return value;
}

export async function screenshot(page, dir, file) {
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, file), captureBeyondViewport: false, optimizeForSpeed: true })
    .catch((e) => console.log(`  (screenshot failed: ${e.message.split('\n')[0]})`));
}
