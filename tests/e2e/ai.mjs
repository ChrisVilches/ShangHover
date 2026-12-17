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
//
// The tests run in order and share one browser: each one continues from where the last
// left off.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import { charPoint, chromePath, launchChrome, parseArgs, screenshot, sleep, waitFor } from './helpers.mjs';

const { shots: SHOTS } = parseArgs([]);
const GOOD_KEY = 'sk-test-good-key-1234';

// --- Fake provider -------------------------------------------------------------

const ANSWER = ['## Meaning\n\n', '**学习** (xuéxí) means ', '*to study*.\n\n', '- one\n', '- two\n\n', '> 我们一起学习。'];
const requests = [];
let answerSuffix = ''; // appended to answers, to tell a regenerated answer from the old one
const fixture = fs.readFileSync(new URL('./fixture.html', import.meta.url));

const serve = () => http.createServer(async (req, res) => {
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

// --- Helpers ---------------------------------------------------------------------

const shot = (page, name) => screenshot(page, SHOTS, `ai-${name}.png`);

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

// Waits for the in-page answer to finish streaming (and not be the Ask box).
const pageAnswer = (cdp) => waitFor(async () => {
  const a = await popupQuery(cdp, '.ai-answer');
  return a && !a.html.includes('aria-busy') && !a.html.includes('ai-compose') ? a : null;
});

// --- Test ------------------------------------------------------------------------

describe('AI prompts', { skip: !chromePath() && 'chrome not found' }, () => {
  let server;
  let ORIGIN;
  let browser;
  let opt; // the settings page
  let page; // a web page with the in-page popup
  let cdp;
  let p; // 学 in the fixture's first paragraph
  const swLogs = [];
  const errors = [];
  // Settings errors are shown with a native alert.
  const alerts = [];

  before(async () => {
    server = serve();
    ORIGIN = `http://localhost:${server.address().port}`;
    browser = await launchChrome({ defaultViewport: { width: 1200, height: 900 } });
    const sw = await browser.waitForTarget((t) => t.type() === 'service_worker', { timeout: 10000 });
    (await sw.worker()).on('console', (m) => swLogs.push(m.text()));
    const base = `chrome-extension://${new URL(sw.url()).host}/`;
    opt = await browser.newPage();
    opt.on('pageerror', (e) => errors.push(e.message));
    opt.on('dialog', (d) => { alerts.push(d.message()); d.accept(); });
    await opt.goto(`${base}options/options.html#ai-prompts`);
    await sleep(800);
  });
  after(async () => {
    await browser?.close();
    server.close();
  });

  const setSample = () => opt.$eval('#sample', (el) => { el.value = '学习'; el.dispatchEvent(new Event('input')); });
  const promptCount = () => waitFor(async () => (await opt.$$('#preview .ai-prompt')).length || null);
  const idle = () => waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') ? null : true)));

  test('hash opens the AI tab', async () => {
    assert.ok(await opt.$eval('#panel-ai', (el) => !el.hidden && el.previousElementSibling.hidden));
  });

  describe('provider and key', () => {
    test('no key -> no AI links', async () => {
      await setSample();
      await sleep(500);
      assert.equal((await opt.$$('#preview .ai-bar')).length, 0);
    });

    test('no key -> key state says not set', async () => {
      assert.match(await opt.$eval('#aiKeyState', (el) => el.textContent), /Not set/);
    });

    test('custom shows the base URL field', async () => {
      await opt.select('select[name="aiProvider"]', 'custom');
      await sleep(300);
      assert.ok(await opt.$eval('#aiBaseUrlRow', (el) => !el.hidden));
    });

    test('custom server without a key -> Ask and the 5 default prompts in the preview', async () => {
      await opt.evaluate((url) => ZhSettings.save({ aiBaseUrl: url, aiModel: 'fake-1' }), `${ORIGIN}/v1`);
      await opt.reload();
      await sleep(800);
      // Headless Chrome can't answer the host permission prompt (the request never settles),
      // and the fake server allows CORS anyway, so stub it. Verify the real prompt by hand.
      await opt.evaluate(() => { chrome.permissions.request = async () => true; });
      await setSample();
      assert.equal(await promptCount(), 6);
    });

    test('bad key -> check failure reported in an alert', async () => {
      // Custom servers save anyway but report the failed check.
      await opt.type('#aiKey', 'sk-wrong');
      await opt.click('#aiKeySave');
      const bad = await waitFor(async () => alerts.shift());
      assert.match(bad ?? '', /couldn't be loaded: .*HTTP 401.*Incorrect API key/);
    });

    test('good key -> saved, models loaded', async () => {
      await opt.$eval('#aiKey', (el) => { el.value = ''; });
      await opt.type('#aiKey', GOOD_KEY);
      await opt.click('#aiKeySave');
      const status = await waitFor(async () => {
        const t = await opt.$eval('#aiStatus', (el) => el.textContent);
        return /Key saved\. 2 models/.test(t) ? t : null;
      });
      assert.match(status ?? '', /Key saved\. 2 models/);
    });

    test('only a masked hint is shown', async () => {
      assert.match(await opt.$eval('#aiKeyState', (el) => el.textContent), /••••1234/);
    });

    test('key absent from chrome.storage', async () => {
      const stored = await opt.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)) + JSON.stringify(await chrome.storage.sync.get(null)));
      assert.ok(!stored.includes('good-key'), 'API key found in chrome.storage');
    });

    test('model suggestions loaded', async () => {
      assert.deepEqual(await opt.$$eval('#aiModels option', (o) => o.map((x) => x.value)), ['fake-1', 'fake-2']);
    });
  });

  // Focusing a suggestion field empties it so every suggestion shows, and restores the
  // value unless a new one was chosen or it was cleared on purpose.
  describe('suggestion fields', () => {
    const model = () => opt.$eval('input[name="aiModel"]', (el) => ({ value: el.value, placeholder: el.placeholder }));
    const storedModel = () => opt.evaluate(async () => (await ZhSettings.load()).aiModel);
    const blur = async () => {
      await opt.click('#aiStatus');
      await sleep(300);
    };

    test('focused field is emptied, value shown as placeholder', async () => {
      await opt.click('input[name="aiModel"]');
      assert.deepEqual(await model(), { value: '', placeholder: 'fake-1' });
    });

    test('blur without a choice restores the value and placeholder', async () => {
      await blur();
      const m = await model();
      assert.equal(m.value, 'fake-1');
      assert.notEqual(m.placeholder, 'fake-1');
      assert.equal(await storedModel(), 'fake-1');
    });

    test('Esc restores the value', async () => {
      await opt.click('input[name="aiModel"]');
      await opt.keyboard.press('Escape');
      assert.equal((await model()).value, 'fake-1');
      await blur();
    });

    test('typed value is saved', async () => {
      await opt.click('input[name="aiModel"]');
      await opt.keyboard.type('fake-2');
      await blur();
      assert.equal(await storedModel(), 'fake-2');
    });

    test('Backspace then blur clears the value', async () => {
      await opt.click('input[name="aiModel"]');
      await opt.keyboard.press('Backspace');
      await blur();
      assert.equal((await model()).value, '');
      assert.equal(await storedModel(), '');
    });

    test('empty field focuses as usual and saves a typed value', async () => {
      await opt.click('input[name="aiModel"]');
      await opt.keyboard.type('fake-1');
      await blur();
      assert.equal(await storedModel(), 'fake-1');
    });
  });

  describe('answers in the settings preview', () => {
    let before;
    let done;

    test('answer panel shows while streaming, prompts disabled', async () => {
      before = requests.length;
      await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
      await sleep(250);
      const streaming = await opt.$eval('#preview .ai-answer', (el) => el.getAttribute('aria-busy')).catch(() => null);
      assert.equal(streaming, 'true');
      assert.ok(await opt.$$eval('#preview .ai-prompt', (b) => b.every((x) => x.disabled)), 'prompts disabled');
    });

    test('prompts are enabled again when done', async () => {
      await opt.click('#preview .ai-prompt[data-ai-prompt="usage"]'); // ignored: no second request
      done = await waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') ? null : el.innerHTML)));
      assert.ok(await opt.$$eval('#preview .ai-prompt', (b) => b.every((x) => !x.disabled)));
    });

    test('Markdown is rendered', () => {
      assert.match(done ?? '', /<h2>Meaning<\/h2>/);
      assert.match(done ?? '', /<strong>学习<\/strong>/);
      assert.match(done ?? '', /<em>to study<\/em>/);
      assert.match(done ?? '', /<ul><li>one<\/li><li>two<\/li><\/ul>/);
      assert.match(done ?? '', /<blockquote>/);
    });

    test('one request sent, with the key, model and settings', async () => {
      assert.equal(requests.length, before + 1);
      const req = requests.at(-1);
      assert.equal(req.auth, `Bearer ${GOOD_KEY}`);
      assert.equal(req.body.model, 'fake-1');
      assert.equal(req.body.stream, true);
      assert.equal(req.body.max_tokens, 800);
      await shot(opt, 'preview-answer');
    });

    test('prompt filled with word and senses, system prompt has the answer language', () => {
      const [system, user] = requests.at(-1).body.messages;
      assert.match(user.content, /学习 \(xué xí\)/);
      assert.match(user.content, /study/);
      assert.match(system.content, /Answer in English/);
    });

    // Clicking the same prompt keeps the answer; reopening uses the cache.
    test('second ask is served from the cache', async () => {
      await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
      await setSample();
      await promptCount();
      await opt.click('#preview .ai-prompt[data-ai-prompt="explain"]');
      const cached = await waitFor(() => opt.$eval('#preview .ai-meta', (el) => (/cached/.test(el.textContent) ? el.textContent : null)));
      assert.match(cached ?? '', /cached/);
      assert.equal(requests.length, before + 1);
    });

    test('regenerate makes a new request', async () => {
      await opt.click('#preview [data-ai-regenerate]');
      await idle();
      assert.equal(requests.length, before + 2);
    });

    test('cache holds the answer', async () => {
      const cacheInfo = await opt.evaluate(() => chrome.runtime.sendMessage({ type: 'ai-cache-stats' }));
      assert.equal(cacheInfo?.count, 1);
    });
  });

  // The transcript is sent, cached as a thread and restored on reopening.
  describe('follow-ups', () => {
    let beforeFollow;
    const turnCount = () => opt.$$eval('#preview .ai-turn', (t) => t.length);
    const reopenExplain = async () => {
      await setSample();
      await waitFor(async () => ((await opt.$$('#preview .ai-answer')).length ? null : true));
      await promptCount();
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

    test('follow-up sends the transcript', async () => {
      beforeFollow = requests.length;
      await askFollowUp('more examples?');
      assert.equal(requests.length, beforeFollow + 1);
      const messages = requests.at(-1).body.messages;
      assert.deepEqual(messages.map((m) => m.role), ['system', 'user', 'assistant', 'user']);
      assert.equal(messages[2].content, ANSWER.join(''));
      assert.equal(messages[3].content, 'more examples?');
    });

    test('follow-up shows as a second turn', async () => {
      assert.equal(await turnCount(), 2);
      assert.deepEqual(await opt.$$eval('#preview .ai-turn .ai-question', (q) => q.map((x) => x.textContent)), ['more examples?']);
      await shot(opt, 'preview-follow-up');
    });

    test('reopening restores the thread from the cache', async () => {
      await reopenExplain();
      assert.equal(await turnCount(), 2);
      assert.equal(requests.length, beforeFollow + 1);
    });

    test('restored turns are marked cached', async () => {
      assert.deepEqual(await opt.$$eval('#preview .ai-meta', (m) => m.map((x) => /cached/.test(x.textContent))), [true, true]);
    });

    test('regenerating the first answer drops the follow-up', async () => {
      answerSuffix = '\n\nv2';
      await opt.click('#preview [data-ai-regenerate="0"]');
      await idle();
      assert.equal(await turnCount(), 1);
      assert.equal(requests.length, beforeFollow + 2);
    });

    test('a follow-up to the old answer is not restored', async () => {
      await reopenExplain();
      assert.equal(await turnCount(), 1);
      assert.equal(requests.length, beforeFollow + 2);
    });

    test('the same follow-up after a new answer is a new request', async () => {
      await askFollowUp('more examples?');
      answerSuffix = '';
      assert.equal(requests.length, beforeFollow + 3);
      assert.ok(requests.at(-1).body.messages[2].content.endsWith('v2'), 'transcript has the regenerated answer');
    });

    test('cache holds the answer and both follow-ups', async () => {
      const threadInfo = await opt.evaluate(() => chrome.runtime.sendMessage({ type: 'ai-cache-stats' }));
      assert.equal(threadInfo?.count, 3);
    });
  });

  describe('in-page popup', () => {
    before(async () => {
      page = await browser.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${ORIGIN}/`);
      await sleep(1000);
      cdp = await page.createCDPSession();
      p = await charPoint(page, '#p1', 4); // 学 in 我们一起<b>学习</b>中文吧。
    });

    // Pins while answering and sends the surrounding sentence.
    test('has AI links and renders the answer', async () => {
      await page.mouse.move(p.x, p.y);
      await page.mouse.move(p.x + 1, p.y);
      const link = await waitFor(() => popupQuery(cdp, '.ai-prompt[data-ai-prompt="examples"]'));
      assert.ok(link?.center, 'AI link rendered');
      await page.mouse.move(link.center.x, link.center.y, { steps: 8 });
      await page.mouse.click(link.center.x, link.center.y);
      const answer = await pageAnswer(cdp);
      await shot(page, 'page-answer');
      assert.match(answer?.html ?? '', /<h2>Meaning<\/h2>/);
    });

    test('popup is pinned', async () => {
      assert.match((await popupQuery(cdp, '.zh-popup'))?.html ?? '', /class="zh-popup pinned"/);
    });

    test('examples prompt sent for 学习', () => {
      assert.match(requests.at(-1)?.body.messages[1].content ?? '', /using 学习/);
    });

    test('pinned popup survives hovering another word and moving away', async () => {
      const q = await charPoint(page, '#p2', 2);
      await page.mouse.move(q.x, q.y, { steps: 10 });
      await sleep(900);
      await page.mouse.move(5, 880, { steps: 5 });
      await sleep(600);
      assert.ok(await popupVisible(page), 'popup visible');
      assert.match((await popupQuery(cdp, '.ai-answer'))?.html ?? '', /Meaning/);
    });

    test('Esc closes the pinned popup', async () => {
      await page.keyboard.press('Escape');
      await sleep(300);
      assert.equal(await popupVisible(page), false);
    });

    // The A key runs the first prompt (Explain, which includes {sentence}). A short window
    // makes the answer overflow the popup, which should follow it to the end.
    test('popup follows the streamed answer', async () => {
      await page.setViewport({ width: 1200, height: 320 });
      await page.mouse.move(p.x, p.y);
      await page.mouse.move(p.x + 1, p.y);
      await waitFor(() => popupVisible(page));
      await page.keyboard.press('a');
      await pageAnswer(cdp);
      const scroll = await popupScroll(cdp);
      await page.setViewport({ width: 1200, height: 900 });
      assert.ok(scroll?.scrolls && scroll.fromBottom <= 1, JSON.stringify(scroll));
    });

    test('A key asks the first prompt with the sentence', () => {
      assert.match(requests.at(-1)?.body.messages[1].content ?? '', /我们一起学习中文吧。/);
    });

    test('click outside closes the pinned popup', async () => {
      await page.mouse.click(5, 880);
      await sleep(300);
      assert.equal(await popupVisible(page), false);
    });
  });

  describe('prompt editor', () => {
    const storedPrompts = () => opt.evaluate(async () => (await ZhSettings.load()).aiPrompts);

    test('add prompt', async () => {
      await opt.bringToFront();
      await opt.click('#aiPromptAdd');
      await sleep(400);
      assert.equal((await storedPrompts()).length, 6);
    });

    // The new label is focused and selected; Tab saves it and moves on without
    // rebuilding the rows (which would drop focus to the page).
    test('edit prompt label, Tab focuses the next control', async () => {
      await opt.keyboard.type('Tones');
      await opt.keyboard.press('Tab');
      await sleep(400);
      assert.equal((await storedPrompts()).at(-1).label, 'Tones');
      assert.ok(await opt.evaluate(() => document.activeElement.matches('#aiPrompts .prompt:last-child [data-move="-1"]')));
    });

    test('preview shows the new prompt', async () => {
      await waitFor(async () => (await opt.$$('#preview .ai-prompt')).length === 7 || null);
      assert.ok((await opt.$$eval('#preview .ai-prompt', (b) => b.map((x) => x.textContent))).includes('Tones'));
    });

    test('delete prompt', async () => {
      await opt.click('#aiPrompts .prompt:first-child [data-remove]');
      await sleep(400);
      const prompts = await storedPrompts();
      assert.equal(prompts.length, 5);
      assert.equal(prompts[0].id, 'examples');
      await opt.$eval('#aiPrompts', (el) => el.scrollIntoView());
      await shot(opt, 'prompt-editor');
    });

    test('restore default prompts', async () => {
      await opt.click('#aiPromptsReset');
      await sleep(400);
      assert.deepEqual(await storedPrompts(), await opt.evaluate(() => ZhSettings.DEFAULT_PROMPTS));
    });

    test('defaults are not stored as a diff', async () => {
      assert.ok(!(await opt.evaluate(async () => 'aiPrompts' in ((await chrome.storage.sync.get('settings')).settings ?? {}))));
    });
  });

  // The first link opens a box; the question is sent after the context template and
  // cached per question.
  describe('Ask', () => {
    let beforeAsk;
    let asked;
    const firstLink = () => opt.$eval('#preview .ai-prompt', (b) => b.dataset.aiPrompt);
    const openAsk = async () => {
      await opt.click('#preview [data-ai-ask]');
      await waitFor(async () => (await opt.$$('#preview .ai-input')).length || null);
    };
    const askDone = () => waitFor(() => opt.$eval('#preview .ai-answer', (el) => (el.getAttribute('aria-busy') || el.matches('.ai-compose') ? null : el.innerHTML)));

    test('Ask is the first link', async () => {
      await setSample();
      await promptCount();
      assert.equal(await firstLink(), 'ask');
    });

    test('Ask opens a focused question box, disabled while empty', async () => {
      beforeAsk = requests.length;
      await openAsk();
      assert.ok(await opt.evaluate(() => document.activeElement?.matches('.ai-input')), 'question box focused');
      assert.ok(await opt.$eval('#preview [data-ai-send]', (b) => b.disabled), 'send disabled');
    });

    test('Ask box says when there is no sentence around the word', async () => {
      assert.equal(await opt.$eval('#preview .ai-context', (el) => el.textContent), 'Asking about 学习 (no sentence found around it)');
    });

    test('Enter in an empty box sends nothing', async () => {
      await opt.keyboard.press('Enter');
      await sleep(300);
      assert.equal(requests.length, beforeAsk);
    });

    test('question sent after the context', async () => {
      await opt.keyboard.type('why 学 here?');
      await shot(opt, 'preview-ask');
      await opt.keyboard.press('Enter');
      asked = await askDone();
      assert.equal(requests.length, beforeAsk + 1);
      const content = requests.at(-1).body.messages[1].content;
      assert.match(content, /^I'm studying the word 学习/);
      assert.ok(content.endsWith('My question:\n\nwhy 学 here?'), JSON.stringify(content.slice(-50)));
    });

    test('filled-in prompt logged in the service worker', () => {
      const content = requests.at(-1).body.messages[1].content;
      assert.ok(swLogs.some((t) => t.includes('[zh-hover] AI request') && t.includes('--- user ---\n' + content)));
    });

    test('answer shows the question', () => {
      assert.match(asked ?? '', /class="ai-question">why 学 here\?</);
    });

    test('Ask again holds the last question', async () => {
      await openAsk();
      assert.equal(await opt.$eval('#preview .ai-input', (el) => el.value), 'why 学 here?');
    });

    test('another question is a new request', async () => {
      await opt.keyboard.type('what about 习?'); // replaces the selected question
      await opt.click('#preview [data-ai-send]');
      await askDone();
      assert.equal(requests.length, beforeAsk + 2);
      assert.ok(requests.at(-1).body.messages[1].content.endsWith('\n\nwhat about 习?'));
    });

    test('the same question is served from the cache', async () => {
      await opt.click('#preview [data-ai-ask]');
      await opt.$eval('#preview .ai-input', (el) => { el.value = 'why 学 here?'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      await opt.click('#preview [data-ai-send]');
      const cached = await waitFor(() => opt.$eval('#preview .ai-meta', (el) => (/cached/.test(el.textContent) ? true : null)));
      assert.ok(cached, 'answer marked cached');
      assert.equal(requests.length, beforeAsk + 2);
    });

    // In the page, typing in the box doesn't trigger the popup's shortcuts (c, d, s, t…).
    test('in-page Ask box shows the sentence it will send, with the word bolded', async () => {
      await page.bringToFront();
      await page.mouse.move(p.x, p.y);
      await page.mouse.move(p.x + 1, p.y);
      await waitFor(() => popupVisible(page));
      const askLink = await waitFor(async () => (await popupQuery(cdp, '[data-ai-ask]'))?.center && popupQuery(cdp, '[data-ai-ask]'));
      await page.mouse.move(askLink.center.x, askLink.center.y, { steps: 8 });
      await page.mouse.click(askLink.center.x, askLink.center.y);
      await waitFor(() => popupQuery(cdp, '.ai-input'));
      const context = (await popupQuery(cdp, '.ai-context'))?.html ?? '';
      assert.ok(context.includes('found in the sentence:'), context);
      assert.ok(context.includes('<blockquote class="ai-sentence">我们一起<b>学习</b>中文吧。</blockquote>'), context);
    });

    // Vimium's insert-mode check (mode_insert.js): follow activeElement through open shadow roots.
    test('keyboard extensions can see the focused question box', async () => {
      const deepActive = await page.evaluate(() => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        return el?.className;
      });
      assert.equal(deepActive, 'ai-input');
    });

    test('in-page question typed and sent intact, with the sentence', async () => {
      const typed = 'does it mean "study together" in this sentence?';
      await page.keyboard.type(typed);
      await page.keyboard.press('Enter');
      await pageAnswer(cdp);
      const content = requests.at(-1)?.body.messages[1].content ?? '';
      assert.ok(content.endsWith(`\n\n${typed}`), JSON.stringify(content.slice(-60)));
      assert.ok(content.includes('我们一起学习中文吧。'), 'sentence included');
    });

    test('Esc closes the popup after asking', async () => {
      await page.keyboard.press('Escape');
      await sleep(300);
      assert.equal(await popupVisible(page), false);
    });

    test('Ask off -> no Ask link, template disabled', async () => {
      await opt.bringToFront();
      await opt.click('input[name="aiAsk"]');
      await sleep(400);
      await waitFor(async () => ((await firstLink()) === 'explain') || null);
      assert.equal(await firstLink(), 'explain');
      assert.ok(await opt.$eval('textarea[name="aiAskTemplate"]', (el) => el.disabled), 'template disabled');
      await opt.click('input[name="aiAsk"]');
      await sleep(400);
    });
  });

  test('404 shown with a readable message', async () => {
    await opt.evaluate(() => ZhSettings.save({ aiModel: 'missing' }));
    await sleep(500);
    await setSample();
    await promptCount();
    await opt.click('#preview .ai-prompt[data-ai-prompt="usage"]');
    const err = await waitFor(() => opt.$eval('#preview .ai-error', (el) => el.textContent));
    await shot(opt, 'preview-error');
    assert.match(err ?? '', /Model or endpoint not found \(HTTP 404\).*does not exist/);
  });

  test('no page errors', () => {
    assert.deepEqual(errors, []);
  });
});
