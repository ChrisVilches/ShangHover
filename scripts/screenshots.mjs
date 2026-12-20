#!/usr/bin/env node
// Store and README screenshots: loads the packaged Chrome extension, saves the AI and
// Soniox keys, hovers words on Chinese Wikipedia pages in each theme and asks the AI a few
// prompts. Aborts (exit 1) as soon as anything the screenshots need isn't working, and only
// overwrites the output directory once every shot succeeded.
//
//   OPENAI_API_KEY=... SONIOX_API_KEY=... npm run package && npm run screenshots [-- NAME...] [--out DIR]
//
// NAME filters shots by file name (e.g. `ai`, `3-greatwall`); DIR defaults to docs/screenshots.
// Makes a few small billed requests to OpenAI (default model) and Soniox.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, chromePath, launchChrome, sleep } from '../tests/e2e/helpers.mjs';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = path.resolve(outIdx >= 0 ? args[outIdx + 1] : path.join(ROOT, 'docs', 'screenshots'));
const filters = args.filter((a, i) => !a.startsWith('--') && (outIdx < 0 || i !== outIdx + 1));

// 1280x800 is the Chrome Web Store screenshot size.
const VIEWPORT = { width: 1280, height: 800 };

// `word` must appear in the article's first two paragraphs. `night` switches Wikipedia to
// its dark mode to match dark themes. `maxTop` is how far down the word may sit before the
// page is scrolled (lower it when the popup is too tall to fit below the word).
// AI steps: { prompt: id } clicks a prompt link, { ask } types a question in the Ask box,
// { follow } asks a follow-up under the last answer. `show` scrolls the popup to the n-th
// element matching a selector (negative counts from the end).
const SHOTS = [
  { file: '1-shanghai-light.png', page: '上海市', word: '贸易', theme: 'light', maxTop: 130 },
  { file: '2-beijing-dark.png', page: '北京市', word: '首都', theme: 'dark', night: true },
  { file: '3-greatwall-sepia.png', page: '长城', word: '游牧', theme: 'sepia' },
  { file: '4-panda-slate.png', page: '大熊猫', word: '栖息', theme: 'slate', night: true, maxTop: 130 },
  { file: '5-tea-forest.png', page: '茶', word: '饮料', theme: 'forest', night: true },
  { file: '6-dumpling-contrast.png', page: '饺子', word: '食品', theme: 'contrast', night: true },
  {
    file: '7-ai-explain-light.png', page: '大熊猫', word: '栖息', theme: 'light',
    ai: [{ prompt: 'explain' }], show: ['.ai-answer', 0],
  },
  {
    file: '8-ai-followup-dark.png', page: '北京市', word: '首都', theme: 'dark', night: true,
    ai: [{ ask: 'What is the difference between 首都 and 京城?' }, { follow: 'Which one would I use in everyday conversation?' }],
    show: ['.ai-turn', -1],
  },
  {
    file: '9-ai-examples-forest.png', page: '茶', word: '饮料', theme: 'forest', night: true,
    ai: [{ prompt: 'examples' }], show: ['.ai-answer', 0],
  },
];

function fail(message) {
  console.error(`\nScreenshots not taken: ${message}`);
  process.exit(1);
}

// --- Preconditions ----------------------------------------------------------------

const KEYS = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, SONIOX_API_KEY: process.env.SONIOX_API_KEY };
const missing = Object.keys(KEYS).filter((k) => !KEYS[k]?.trim());
if (missing.length) {
  fail(`${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} not set. The screenshots show the AI prompts ` +
    'and speaker buttons, which only appear once both keys work. Export the keys and run again.');
}
if (!chromePath()) fail('Chrome not found. Set CHROME_PATH or install google-chrome-stable.');
const manifest = (dir) => JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'manifest.json'), 'utf8'));
if (!fs.existsSync(path.join(ROOT, 'dist', 'chrome', 'manifest.json'))) fail('dist/chrome/ is missing. Run `npm run package` first.');
if (manifest('dist/chrome').version !== manifest('extension').version) {
  fail(`dist/chrome/ is version ${manifest('dist/chrome').version} but extension/ is ${manifest('extension').version}. Run \`npm run package\` first.`);
}
const shots = SHOTS.filter((s) => !filters.length || filters.some((f) => s.file.includes(f)));
if (!shots.length) fail(`no shot matches ${filters.join(', ')}.`);

// --- Browser and keys --------------------------------------------------------------

// Puppeteer hides scrollbars in headless Chrome by default; show them like a real browser.
const browser = await launchChrome({ defaultViewport: VIEWPORT, ignoreDefaultArgs: ['--hide-scrollbars'] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shanghover-shots-'));
let done = false;
process.on('exit', () => {
  fs.rmSync(tmp, { recursive: true, force: true });
  if (!done) browser.process()?.kill();
});

const sw = await browser.waitForTarget((t) => t.type() === 'service_worker');
const worker = await sw.worker();
const extId = new URL(sw.url()).host;

// Keys go through the settings page, as a user would enter them: it checks each key
// against the provider before the background stores it.
const opt = await browser.newPage();
const alerts = [];
opt.on('dialog', (d) => { alerts.push(d.message()); d.accept(); });
await opt.goto(`chrome-extension://${extId}/options/options.html`);
await sleep(800);
await opt.evaluate(() => { chrome.permissions.request = async () => true; });

async function saveKey(label, tab, input, button, status, key) {
  await opt.click(tab);
  await opt.type(input, key);
  await opt.click(button);
  const start = Date.now();
  let text = '';
  while (Date.now() - start < 30000 && !alerts.length) {
    text = await opt.$eval(status, (el) => el.textContent);
    if (/^Key saved\. \d+/.test(text) || /not saved|couldn't/i.test(text)) break;
    await sleep(250);
  }
  const result = alerts.shift() ?? text;
  if (!/^Key saved\. \d+/.test(result)) fail(`the ${label} key was not accepted: ${result || 'no answer within 30 s'}`);
  console.log(`${label}: ${result}`);
}
await saveKey('AI (OpenAI)', '#tab-ai', '#aiKey', '#aiKeySave', '#aiStatus', KEYS.OPENAI_API_KEY);
await saveKey('Soniox', '#tab-speech', '#ttsKey', '#ttsKeySave', '#ttsStatus', KEYS.SONIOX_API_KEY);
const available = await worker.evaluate(() => chrome.storage.local.get(['aiAvailable', 'ttsAvailable']));
if (!available.aiAvailable) fail('AI prompts are not usable after saving the key (aiAvailable is false).');
if (!available.ttsAvailable) fail('text-to-speech is not usable after saving the key (ttsAvailable is false).');
await opt.close();

// --- Popup helpers ---------------------------------------------------------------

const page = await browser.newPage();

// Runs `body` (a function body with `root` and `arg` in scope) in the popup's shadow root.
const inPopup = (body, arg) => page.evaluate((body, arg) => {
  const root = document.querySelector('shang-hover')?.shadowRoot;
  return root ? new Function('root', 'arg', body)(root, arg) : null;
}, body, arg);

const center = (selector) => inPopup(`
  const els = root.querySelectorAll(arg);
  const b = els[els.length - 1]?.getBoundingClientRect();
  return b && b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;`, selector);

async function click(selector) {
  const c = await center(selector);
  if (!c) fail(`${selector} is not in the popup.`);
  await page.mouse.move(c.x, c.y, { steps: 8 });
  await page.mouse.click(c.x, c.y);
}

// Waits until `turns` answers have finished streaming; fails on an error or timeout.
async function answered(turns) {
  const start = Date.now();
  while (Date.now() - start < 90000) {
    const state = await inPopup(`
      const error = root.querySelector('.ai-error');
      if (error) return { error: error.textContent };
      const finished = [...root.querySelectorAll('.ai-turn')].filter((t) => t.querySelector('.ai-meta')).length;
      return { done: !root.querySelector('[aria-busy="true"]') && finished >= arg && !!root.querySelector('.ai-follow') };`, turns);
    if (state?.error) fail(`the AI answered with an error: ${state.error}`);
    if (state?.done) return;
    await sleep(500);
  }
  fail('no AI answer within 90 s.');
}

async function runAi(steps) {
  for (const [i, step] of steps.entries()) {
    if (step.prompt) await click(`.ai-prompt[data-ai-prompt="${step.prompt}"]`);
    if (step.ask) {
      await click('[data-ai-ask]');
      await sleep(400);
      await page.keyboard.type(step.ask);
      await page.keyboard.press('Enter');
    }
    if (step.follow) {
      await click('.ai-follow .ai-input');
      await page.keyboard.type(step.follow);
      await page.keyboard.press('Enter');
    }
    await sleep(500);
    await answered(i + 1);
  }
}

// --- Shots -------------------------------------------------------------------------

for (const s of shots) {
  await worker.evaluate((theme) => chrome.storage.sync.set({ settings: { theme } }), s.theme);
  await page.goto(`https://zh.wikipedia.org/zh-cn/${encodeURIComponent(s.page)}`, { waitUntil: 'networkidle2' });
  await sleep(500);
  // Tidy the page, then point at the first character of the word in the lead paragraphs.
  const p = await page.evaluate((word, night, maxTop) => {
    const html = document.documentElement;
    html.classList.remove('skin-theme-clientpref-day', 'skin-theme-clientpref-os', 'skin-theme-clientpref-night');
    html.classList.add(night ? 'skin-theme-clientpref-night' : 'skin-theme-clientpref-day');
    // Wikipedia's own link previews.
    document.head.append(Object.assign(document.createElement('style'), { textContent: '.mwe-popups { display: none !important; }' }));
    document.querySelectorAll('#siteNotice, #centralNotice, .vector-column-end, .ambox, .hatnote, .dablink, .metadata')
      .forEach((e) => e.remove());
    // Overlays such as the language-variant picker and back-to-top buttons.
    for (const e of document.body.querySelectorAll('*')) {
      if (e.localName !== 'shang-hover' && getComputedStyle(e).position === 'fixed') e.remove();
    }
    const lead = [...document.querySelectorAll('.mw-parser-output > p')].filter((q) => q.textContent.trim()).slice(0, 2);
    for (const para of lead) {
      const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const i = node.data.indexOf(word);
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(node, i);
        r.setEnd(node, i + 1);
        if (r.getBoundingClientRect().top > maxTop) scrollTo(0, scrollY + r.getBoundingClientRect().top - Math.min(maxTop, 220));
        const b = r.getBoundingClientRect();
        return { x: b.left + b.width * 0.4, y: b.top + b.height / 2 };
      }
    }
    return null;
  }, s.word, !!s.night, s.maxTop ?? 400);
  if (!p) fail(`${s.file}: "${s.word}" is no longer in the first paragraphs of ${s.page}. Pick another word in SHOTS.`);
  await sleep(500);
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  await sleep(1000);

  const parts = await inPopup(`return { speak: root.querySelectorAll('[data-speak]').length, ai: !!root.querySelector('.ai-bar') };`);
  if (!parts) fail(`${s.file}: no popup appeared over "${s.word}".`);
  if (!parts.ai) fail(`${s.file}: the popup has no AI prompt links.`);
  if (!parts.speak) fail(`${s.file}: the popup has no speaker buttons.`);

  if (s.ai) {
    await runAi(s.ai);
    await inPopup(`
      const popup = root.querySelector('.zh-popup');
      const els = root.querySelectorAll(arg[0]);
      const el = els[arg[1] < 0 ? els.length + arg[1] : arg[1]];
      if (el) popup.scrollTop += el.getBoundingClientRect().top - popup.getBoundingClientRect().top - 12;`, s.show);
    // Park the mouse away from the popup; it stays pinned once an answer is open.
    await page.mouse.move(VIEWPORT.width - 10, VIEWPORT.height - 10, { steps: 5 });
    await sleep(600);
  }
  await page.screenshot({ path: path.join(tmp, s.file) });
  console.log(`${s.file}: ok`);
  await page.keyboard.press('Escape');
}

await browser.close();
done = true;
fs.mkdirSync(OUT, { recursive: true });
for (const s of shots) fs.copyFileSync(path.join(tmp, s.file), path.join(OUT, s.file));
console.log(`\n${shots.length} screenshot${shots.length > 1 ? 's' : ''} saved to ${OUT.startsWith(ROOT + path.sep) ? path.relative(ROOT, OUT) : OUT}/`);
