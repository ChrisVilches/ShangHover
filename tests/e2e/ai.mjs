#!/usr/bin/env node
// AI prompts end-to-end test in real Chrome with the packaged extension, against a fake
// OpenAI-compatible server on localhost (no real API calls, nothing billed).
//
//   npm run package && npm run test:e2e:ai [-- --screenshots DIR]
//
// Checks: links hidden until a provider is usable; key check and storage for a custom
// server; streaming Markdown answer in the settings preview; caching (same click, reopen,
// regenerate); suggestion fields show every option on focus; the in-page popup pins while answering, sends the sentence, survives
// hovering elsewhere and closes on Esc; HTTP errors show in the popup.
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
const GOOD_KEY = 'sk-test-good-key-1234';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const which = (cmd) => {
  try {
    return execFileSync('which', [cmd]).toString().trim();
  } catch {
    return null;
  }
};

// --- Fake provider -------------------------------------------------------------

const ANSWER = ['## Meaning\n\n', '**学习** (xuéxí) means ', '*to study*.\n\n', '- one\n', '- two\n\n', '> 我们一起学习。'];
const requests = [];
let answerSuffix = ''; // appended to answers, to tell a regenerated answer from the old one
const fixture = fs.readFileSync(new URL('./fixture.html', import.meta.url));

const server = http.createServer(async (req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'GET, POST' };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  const json = (status, body) => {
    res.writeHead(status, { ...cors, 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const authed = req.headers.authorization === `Bearer ${GOOD_KEY}`;
  if (req.url === '/v1/models') {
    if (!authed) return json(401, { error: { message: 'Incorrect API key provided.' } });
    return json(200, { data: [{ id: 'fake-1' }, { id: 'fake-2' }] });
  }
  if (req.url === '/v1/chat/completions' && req.method === 'POST') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push({ body, auth: req.headers.authorization });
    if (!authed) return json(401, { error: { message: 'Incorrect API key provided.' } });
    if (body.model === 'missing') return json(404, { error: { message: 'The model `missing` does not exist.' } });
    res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
    for (const piece of answerSuffix ? [...ANSWER, answerSuffix] : ANSWER) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
      await sleep(120);
    }
    res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(fixture);
}).listen(0);
const ORIGIN = `http://localhost:${server.address().port}`;

// --- Helpers ---------------------------------------------------------------------

let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
}

async function waitFor(fn, timeout = 8000) {
  const start = Date.now();
  let value;
  while (Date.now() - start < timeout) {
    value = await fn().catch(() => undefined);
    if (value) return value;
    await sleep(150);
  }
  return value;
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `ai-${name}.png`), optimizeForSpeed: true })
    .catch((e) => console.log(`  (screenshot failed: ${e.message.split('\n')[0]})`));
}

// The in-page popup lives in a shadow root; the DevTools protocol reaches it with
// DOM.getDocument and pierce.
async function popupQuery(cdp, selector) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = (n) => {
    if (n.localName === 'shang-hover') return n;
    for (const c of n.children ?? []) {
      const r = find(c);
      if (r) return r;
    }
    return null;
  };
  const shadow = find(root)?.shadowRoots?.[0];
  if (!shadow) return null;
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: shadow.nodeId, selector });
  if (!nodeId) return null;
  const { outerHTML } = await cdp.send('DOM.getOuterHTML', { nodeId });
  let center = null;
  try {
    const { model } = await cdp.send('DOM.getBoxModel', { nodeId });
    const q = model.border;
    center = { x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2 };
  } catch {
    // not rendered
  }
  return { html: outerHTML, center };
}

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
    return { x: b.left + b.width * 0.5, y: b.top + b.height / 2 };
  }, selector, index);
}

// How far the popup is scrolled from its bottom, in pixels, and whether it scrolls at all.
async function popupScroll(cdp) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const find = (n) => (n.localName === 'shang-hover' ? n : (n.children ?? []).map(find).find(Boolean) ?? null);
  const shadow = find(root)?.shadowRoots?.[0];
  if (!shadow) return null;
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: shadow.nodeId, selector: '.zh-popup' });
  if (!nodeId) return null;
  const { object } = await cdp.send('DOM.resolveNode', { nodeId });
  const { result } = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    returnByValue: true,
    functionDeclaration: 'function () { return { scrolls: this.scrollHeight > this.clientHeight, fromBottom: this.scrollHeight - this.scrollTop - this.clientHeight }; }',
  });
  return result.value;
}

const popupVisible = (page) => page.evaluate(() => {
  const host = document.querySelector('shang-hover');
  return !!host && getComputedStyle(host).display !== 'none';
});

// --- Test ------------------------------------------------------------------------

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? which('google-chrome-stable') ?? which('chromium'),
  headless: true, pipe: true, enableExtensions: [path.join(ROOT, 'dist', 'chrome')],
  args: ['--no-sandbox'], defaultViewport: { width: 1200, height: 900 },
});
try {
  const sw = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
  const swLogs = [];
  (await sw.worker()).on('console', (m) => swLogs.push(m.text()));
  const base = `chrome-extension://${new URL(sw.url()).host}/`;
  const opt = await browser.newPage();
  const errors = [];
  opt.on('pageerror', (e) => errors.push(e.message));
  // Settings errors are shown with a native alert.
  const alerts = [];
  opt.on('dialog', (d) => { alerts.push(d.message()); d.accept(); });
  await opt.goto(`${base}options/options.html#ai-prompts`);
  await sleep(800);
  check('hash opens the AI tab', await opt.$eval('#panel-ai', (el) => !el.hidden && el.previousElementSibling.hidden));

  // No provider usable yet: no links.
  await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
  await sleep(500);
  check('no key -> no AI links', (await opt.$$('#preview .ai-bar')).length === 0);
  check('no key -> key state says not set', /Not set/.test(await opt.$eval('#aiKeyState', (el) => el.textContent)));

  // Custom provider pointing at the fake server.
  await opt.select('select[name="aiProvider"]', 'custom');
  await sleep(300);
  check('custom shows the base URL field', await opt.$eval('#aiBaseUrlRow', (el) => !el.hidden));
  await opt.evaluate((url) => ZhSettings.save({ aiBaseUrl: url, aiModel: 'fake-1' }), `${ORIGIN}/v1`);
  await opt.reload();
  await sleep(800);
  // Headless Chrome can't answer the host permission prompt (the request never settles),
  // and the fake server allows CORS anyway, so stub it. Verify the real prompt by hand.
  await opt.evaluate(() => { chrome.permissions.request = async () => true; });

  // A custom server without a key is usable, so the links show ("Ask" and the 5 default prompts).
  await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
  const links = await waitFor(async () => {
    const n = (await opt.$$('#preview .ai-bar .ai-prompt')).length;
    return n || null;
  });
  check('custom server -> AI links in the preview', links === 6, `${links} links`);

  // Invalid key: custom servers save anyway but report the failed check.
  await opt.type('#aiKey', 'sk-wrong');
  await opt.click('#aiKeySave');
  const bad = await waitFor(async () => alerts.shift());
  check('bad key -> check failure reported in an alert',/couldn't be loaded: .*HTTP 401.*Incorrect API key/.test(bad ?? ''), bad);

  await opt.$eval('#aiKey', (el) => { el.value = ''; });
  await opt.type('#aiKey', GOOD_KEY);
  await opt.click('#aiKeySave');
  const good = await waitFor(async () => {
    const t = await opt.$eval('#aiStatus', (el) => el.textContent);
    return /Key saved\. 2 models/.test(t) ? t : null;
  });
  check('good key -> saved, models loaded', Boolean(good), good);
  check('only a masked hint is shown', (await opt.$eval('#aiKeyState', (el) => el.textContent)).includes('••••1234'));
  const stored = await opt.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)) + JSON.stringify(await chrome.storage.sync.get(null)));
  check('key absent from chrome.storage', !stored.includes('good-key'));
  check('model suggestions loaded', (await opt.$$eval('#aiModels option', (o) => o.map((x) => x.value))).join() === 'fake-1,fake-2');

  // Focusing a suggestion field empties it so every suggestion shows, and restores the
  // value unless a new one was chosen or it was cleared on purpose.
  const model = () => opt.$eval('input[name="aiModel"]', (el) => ({ value: el.value, placeholder: el.placeholder }));
  const storedModel = () => opt.evaluate(async () => (await ZhSettings.load()).aiModel);
  const blur = () => opt.click('#aiStatus');
  await opt.click('input[name="aiModel"]');
  let m = await model();
  check('focused suggestion field is emptied, value shown as placeholder', m.value === '' && m.placeholder === 'fake-1', JSON.stringify(m));
  await blur();
  await sleep(300);
  m = await model();
  check('blur without a choice restores the value and placeholder', m.value === 'fake-1' && m.placeholder !== 'fake-1' && (await storedModel()) === 'fake-1', JSON.stringify(m));
  await opt.click('input[name="aiModel"]');
  await opt.keyboard.press('Escape');
  check('Esc restores the value', (await model()).value === 'fake-1');
  await blur();
  await opt.click('input[name="aiModel"]');
  await opt.keyboard.type('fake-2');
  await blur();
  await sleep(300);
  check('typed value is saved', (await storedModel()) === 'fake-2');
  await opt.click('input[name="aiModel"]');
  await opt.keyboard.press('Backspace');
  await blur();
  await sleep(300);
  check('Backspace then blur clears the value', (await model()).value === '' && (await storedModel()) === '');
  await opt.click('input[name="aiModel"]');
  await opt.keyboard.type('fake-1');
  await blur();
  await sleep(300);
  check('empty field focuses as usual and saves a typed value', (await storedModel()) === 'fake-1');

  // Ask in the preview: streams and renders Markdown.
  const before = requests.length;
  await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
  await sleep(250);
  const streaming = await opt.$eval('#preview .ai-answer', (el) => el.getAttribute('aria-busy')).catch(() => null);
  check('answer panel shows while streaming', streaming === 'true');
  check('prompts are disabled while answering', await opt.$$eval('#preview .ai-prompt', (b) => b.every((x) => x.disabled)));
  await opt.click('#preview .ai-prompt[data-ai-prompt="usage"]'); // ignored: no second request
  const done = await waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') ? null : el.innerHTML)));
  check('prompts are enabled again when done', await opt.$$eval('#preview .ai-prompt', (b) => b.every((x) => !x.disabled)));
  check('markdown heading', /<h2>Meaning<\/h2>/.test(done ?? ''));
  check('markdown bold/italic', /<strong>学习<\/strong>/.test(done ?? '') && /<em>to study<\/em>/.test(done ?? ''));
  check('markdown list + quote', /<ul><li>one<\/li><li>two<\/li><\/ul>/.test(done ?? '') && /<blockquote>/.test(done ?? ''));
  const req = requests.at(-1);
  check('one request sent', requests.length === before + 1);
  check('request uses the key, model and settings', req?.auth === `Bearer ${GOOD_KEY}` && req.body.model === 'fake-1' && req.body.stream === true && req.body.max_tokens === 800);
  check('prompt filled with word and senses', /学习 \(xué xí\)/.test(req?.body.messages[1].content) && /study/.test(req?.body.messages[1].content));
  check('system prompt has the answer language', /Answer in English/.test(req?.body.messages[0].content));
  await shot(opt, 'preview-answer');

  // Caching: clicking the same prompt keeps the answer; reopening uses the cache.
  await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
  await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
  await waitFor(async () => (await opt.$$('#preview .ai-prompt')).length || null);
  await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
  const cached = await waitFor(() => opt.$eval('#preview .ai-meta', (el) => (/cached/.test(el.textContent) ? el.textContent : null)));
  check('second ask is served from the cache', Boolean(cached) && requests.length === before + 1, `${requests.length - before} requests`);
  await opt.click('#preview [data-ai-regenerate]');
  await waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') ? null : true)));
  check('regenerate makes a new request', requests.length === before + 2);
  const cacheInfo = await opt.evaluate(() => chrome.runtime.sendMessage({ type: 'ai-cache-stats' }));
  check('cache holds the answer', cacheInfo?.count === 1, JSON.stringify(cacheInfo));

  // Follow-ups: the transcript is sent, cached as a thread and restored on reopening.
  const idle = () => waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') ? null : true)));
  const turnCount = () => opt.$$eval('#preview .ai-turn', (t) => t.length);
  const reopenExplain = async () => {
    await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
    await waitFor(async () => ((await opt.$$('#preview .ai-answer')).length ? null : true));
    await waitFor(async () => (await opt.$$('#preview .ai-prompt')).length || null);
    await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
    await idle();
    await sleep(200);
  };
  const askFollowUp = async (text) => {
    await opt.click('#preview .ai-follow .ai-input');
    await opt.keyboard.type(text);
    await opt.keyboard.press('Enter');
    await sleep(100);
    await idle();
  };
  const beforeFollow = requests.length;
  await askFollowUp('more examples?');
  const followReq = requests.at(-1)?.body.messages ?? [];
  check('follow-up sends the transcript', requests.length === beforeFollow + 1 &&
    followReq.map((m) => m.role).join() === 'system,user,assistant,user' &&
    followReq[2].content === ANSWER.join('') && followReq[3].content === 'more examples?', followReq.map((m) => m.role).join());
  check('follow-up shows as a second turn', (await turnCount()) === 2 &&
    (await opt.$$eval('#preview .ai-turn .ai-question', (q) => q.map((x) => x.textContent))).join() === 'more examples?');
  await shot(opt, 'preview-follow-up');
  await reopenExplain();
  check('reopening restores the thread from the cache', (await turnCount()) === 2 && requests.length === beforeFollow + 1,
    `${await turnCount()} turns, ${requests.length - beforeFollow} requests`);
  check('restored turns are marked cached', (await opt.$$eval('#preview .ai-meta', (m) => m.map((x) => /cached/.test(x.textContent)))).join() === 'true,true');
  answerSuffix = '\n\nv2';
  await opt.click('#preview [data-ai-regenerate="0"]');
  await idle();
  check('regenerating the first answer drops the follow-up', (await turnCount()) === 1 && requests.length === beforeFollow + 2);
  await reopenExplain();
  check('a follow-up to the old answer is not restored', (await turnCount()) === 1 && requests.length === beforeFollow + 2);
  await askFollowUp('more examples?');
  check('the same follow-up after a new answer is a new request', requests.length === beforeFollow + 3 &&
    requests.at(-1).body.messages[2].content.endsWith('v2'));
  answerSuffix = '';
  const threadInfo = await opt.evaluate(() => chrome.runtime.sendMessage({ type: 'ai-cache-stats' }));
  check('cache holds the answer and both follow-ups', threadInfo?.count === 3, JSON.stringify(threadInfo));

  // In-page popup: pins while answering and sends the surrounding sentence.
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${ORIGIN}/`);
  await sleep(1000);
  const cdp = await page.createCDPSession();
  const p = await charPoint(page, '#p1', 4); // 学 in 我们一起<b>学习</b>中文吧。
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  const link = await waitFor(() => popupQuery(cdp, '.ai-prompt[data-ai-prompt="examples"]'));
  check('in-page popup has AI links', Boolean(link?.center));
  await page.mouse.move(link.center.x, link.center.y, { steps: 8 });
  await page.mouse.click(link.center.x, link.center.y);
  const answer = await waitFor(async () => {
    const a = await popupQuery(cdp, '.ai-answer');
    return a && !a.html.includes('aria-busy') ? a : null;
  });
  check('in-page answer rendered', /<h2>Meaning<\/h2>/.test(answer?.html ?? ''));
  check('popup is pinned', /class="zh-popup pinned"/.test((await popupQuery(cdp, '.zh-popup'))?.html ?? ''));
  await shot(page, 'page-answer');

  const sentReq = requests.at(-1);
  check('examples prompt sent for 学习', /using 学习/.test(sentReq?.body.messages[1].content ?? ''));

  // Hover another word and move away: the pinned popup keeps the answer.
  const q = await charPoint(page, '#p2', 2);
  await page.mouse.move(q.x, q.y, { steps: 10 });
  await sleep(900);
  await page.mouse.move(5, 880, { steps: 5 });
  await sleep(600);
  const still = await popupQuery(cdp, '.ai-answer');
  check('pinned popup survives hovering elsewhere', (await popupVisible(page)) && /Meaning/.test(still?.html ?? ''));

  await page.keyboard.press('Escape');
  await sleep(300);
  check('Esc closes the pinned popup', !(await popupVisible(page)));

  // The A key runs the first prompt (Explain, which includes {sentence}). A short window
  // makes the answer overflow the popup, which should follow it to the end.
  await page.setViewport({ width: 1200, height: 320 });
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  await waitFor(() => popupVisible(page));
  await page.keyboard.press('a');
  await waitFor(async () => {
    const a = await popupQuery(cdp, '.ai-answer');
    return a && !a.html.includes('aria-busy') ? a : null;
  });
  const scroll = await popupScroll(cdp);
  check('popup follows the streamed answer', scroll?.scrolls && scroll.fromBottom <= 1, JSON.stringify(scroll));
  await page.setViewport({ width: 1200, height: 900 });
  const explainReq = requests.at(-1);
  check('A key asks the first prompt with the sentence', /我们一起学习中文吧。/.test(explainReq?.body.messages[1].content ?? ''), explainReq?.body.messages[1].content.split('\n')[2]);
  await page.mouse.click(5, 880);
  await sleep(300);
  check('click outside closes the pinned popup', !(await popupVisible(page)));

  // Prompt editor: add, edit, delete, restore defaults.
  await opt.bringToFront();
  const stored2 = () => opt.evaluate(async () => (await ZhSettings.load()).aiPrompts);
  await opt.click('#aiPromptAdd');
  await sleep(400);
  check('add prompt', (await stored2()).length === 6);
  await opt.$eval('#aiPrompts .prompt:last-child .prompt-label', (el) => { el.value = 'Tones'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(400);
  check('edit prompt label', (await stored2()).at(-1).label === 'Tones');
  await waitFor(async () => (await opt.$$('#preview .ai-prompt')).length === 7 || null);
  check('preview shows the new prompt', (await opt.$$eval('#preview .ai-prompt', (b) => b.map((x) => x.textContent))).includes('Tones'));
  await opt.click('#aiPrompts .prompt:first-child [data-remove]');
  await sleep(400);
  const afterRemove = await stored2();
  check('delete prompt', afterRemove.length === 5 && afterRemove[0].id === 'examples');
  await opt.$eval('#aiPrompts', (el) => el.scrollIntoView());
  await shot(opt, 'prompt-editor');
  await opt.click('#aiPromptsReset');
  await sleep(400);
  check('restore default prompts', JSON.stringify(await stored2()) === JSON.stringify(await opt.evaluate(() => ZhSettings.DEFAULT_PROMPTS)));
  check('defaults are not stored as a diff', !(await opt.evaluate(async () => 'aiPrompts' in ((await chrome.storage.sync.get('settings')).settings ?? {}))));

  // Ask: the first link opens a box; the question is sent after the context template and
  // cached per question.
  const firstLink = () => opt.$eval('#preview .ai-prompt', (b) => b.dataset.aiPrompt);
  await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
  await waitFor(async () => (await opt.$$('#preview .ai-prompt')).length || null);
  check('Ask is the first link', (await firstLink()) === 'ask');
  const beforeAsk = requests.length;
  await opt.click('#preview [data-ai-ask]');
  await waitFor(async () => (await opt.$$('#preview .ai-input')).length || null);
  check('Ask opens a focused question box', await opt.evaluate(() => document.activeElement?.matches('.ai-input')));
  check('Ask is disabled while the box is empty', await opt.$eval('#preview [data-ai-send]', (b) => b.disabled));
  const previewContext = await opt.$eval('#preview .ai-context', (el) => el.textContent);
  check('Ask box says when there is no sentence around the word', previewContext === 'Asking about 学习 (no sentence found around it)', previewContext);
  await opt.keyboard.press('Enter');
  await sleep(300);
  check('Enter in an empty box sends nothing', requests.length === beforeAsk);
  await opt.keyboard.type('why 学 here?');
  await shot(opt, 'preview-ask');
  await opt.keyboard.press('Enter');
  const asked = await waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') || el.matches('.ai-compose') ? null : el.innerHTML)));
  const askContent = requests.at(-1)?.body.messages[1].content ?? '';
  check('question sent after the context', requests.length === beforeAsk + 1 && /^I'm studying the word 学习/.test(askContent) && askContent.endsWith('My question:\n\nwhy 学 here?'), JSON.stringify(askContent.slice(-50)));
  check('filled-in prompt logged in the service worker', swLogs.some((t) => t.includes('[zh-hover] AI request') && t.includes('--- user ---\n' + askContent)));
  check('answer shows the question', /class="ai-question">why 学 here\?</.test(asked ?? ''));
  await opt.click('#preview [data-ai-ask]');
  await waitFor(async () => (await opt.$$('#preview .ai-input')).length || null);
  check('Ask again holds the last question', (await opt.$eval('#preview .ai-input', (el) => el.value)) === 'why 学 here?');
  await opt.keyboard.type('what about 习?'); // replaces the selected question
  await opt.click('#preview [data-ai-send]');
  await waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') || el.matches('.ai-compose') ? null : true)));
  check('another question is a new request', requests.length === beforeAsk + 2 && requests.at(-1).body.messages[1].content.endsWith('\n\nwhat about 习?'));
  await opt.click('#preview [data-ai-ask]');
  await opt.$eval('#preview .ai-input', (el) => { el.value = 'why 学 here?'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await opt.click('#preview [data-ai-send]');
  const askCached = await waitFor(() => opt.$eval('#preview .ai-meta', (el) => (/cached/.test(el.textContent) ? true : null)));
  check('the same question is served from the cache', Boolean(askCached) && requests.length === beforeAsk + 2);

  // In the page, typing in the box doesn't trigger the popup's shortcuts (c, d, s, t…).
  await page.bringToFront();
  await page.mouse.move(p.x, p.y);
  await page.mouse.move(p.x + 1, p.y);
  await waitFor(() => popupVisible(page));
  const askLink = await waitFor(async () => (await popupQuery(cdp, '[data-ai-ask]'))?.center && popupQuery(cdp, '[data-ai-ask]'));
  await page.mouse.move(askLink.center.x, askLink.center.y, { steps: 8 });
  await page.mouse.click(askLink.center.x, askLink.center.y);
  await waitFor(() => popupQuery(cdp, '.ai-input'));
  const pageContext = (await popupQuery(cdp, '.ai-context'))?.html ?? '';
  check('Ask box shows the sentence it will send, with the word bolded',
    pageContext.includes('found in the sentence:') && pageContext.includes('<blockquote class="ai-sentence">我们一起<b>学习</b>中文吧。</blockquote>'), pageContext);
  // Vimium's insert-mode check (mode_insert.js): follow activeElement through open shadow roots.
  const deepActive = await page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el?.className;
  });
  check('keyboard extensions can see the focused question box', deepActive === 'ai-input', deepActive);
  const typed = 'does it mean "study together" in this sentence?';
  await page.keyboard.type(typed);
  await page.keyboard.press('Enter');
  await waitFor(async () => {
    const a = await popupQuery(cdp, '.ai-answer');
    return a && !a.html.includes('aria-busy') && !a.html.includes('ai-compose') ? a : null;
  });
  const pageAsk = requests.at(-1)?.body.messages[1].content ?? '';
  check('in-page question typed and sent intact, with the sentence', pageAsk.endsWith(`\n\n${typed}`) && pageAsk.includes('我们一起学习中文吧。'), JSON.stringify(pageAsk.slice(-60)));
  await page.keyboard.press('Escape');
  await sleep(300);
  check('Esc closes the popup after asking', !(await popupVisible(page)));

  // Ask can be turned off.
  await opt.bringToFront();
  await opt.click('input[name="aiAsk"]');
  await sleep(400);
  await waitFor(async () => ((await firstLink()) === 'explain') || null);
  check('Ask off -> no Ask link, template disabled', (await firstLink()) === 'explain' && await opt.$eval('textarea[name="aiAskTemplate"]', (el) => el.disabled));
  await opt.click('input[name="aiAsk"]');
  await sleep(400);

  // Errors are shown in the popup.
  await opt.evaluate(() => ZhSettings.save({ aiModel: 'missing' }));
  await sleep(500);
  await opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
  await waitFor(async () => (await opt.$$('#preview .ai-prompt')).length || null);
  await opt.click('#preview .ai-prompt[data-ai-prompt="usage"]');
  const err = await waitFor(() => opt.$eval('#preview .ai-error', (el) => el.textContent));
  check('404 shown with a readable message', /Model or endpoint not found \(HTTP 404\).*does not exist/.test(err ?? ''), err);
  await shot(opt, 'preview-error');

  check('no page errors', !errors.length, errors.join('; '));
} finally {
  await browser.close();
  server.close();
}
process.exit(failures ? 1 : 0);
