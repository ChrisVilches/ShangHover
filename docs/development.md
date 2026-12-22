# Development

## Requirements

- Node.js 20+ (scripts and unit tests use only built-in modules)
- `unzip` (to read Unihan.zip during `build:data`) and `zip` (for `package`)
- Optional, for the browser smoke test: `npm install` (puppeteer-core), plus Google
  Chrome and/or Firefox installed locally

## Agent skills

`npx skills install` restores the agent skills listed in `skills-lock.json` into
`.agents/skills/` (read by Codex and other agents) and links them into `.claude/skills/`
(read by Claude Code). Both folders are gitignored. Two skills come from
`GoogleChrome/modern-web-guidance` on GitHub. `store-screenshots` lives in this repository
in `skills/store-screenshots/`.

After editing a skill in `skills/`, run `npx skills add ./skills/<name> -a claude-code codex -y`.
This refreshes its installed copy and its hash in `skills-lock.json`. Commit both files.

## Workflow

1. Load `extension/` unpacked (see README).
2. Edit files. Reload the extension from `chrome://extensions` (or *Reload* in
   `about:debugging`), then reload the page. Content scripts already running on open tabs
   detect that the extension is gone (`chrome.runtime.id` becomes undefined) and remove
   their listeners and popup.
3. `npm test` for unit tests. Run `npm run package && npm run test:e2e` before releasing.

## Tests

| Suite | Covers |
|---|---|
| `tests/pinyin.test.mjs` | tone mark placement, ü handling, zhuyin conversion (weng, yai, ng), erhua joined in zhuyin, run-together cross-references split, `xx5` placeholder |
| `tests/bopomofo.test.mjs` | all 37 sounds present and filled in, example words contain their sound, deduplication in order of appearance, merged readings, zhi/ü spellings, erhua, letters, ㄫ skipped |
| `tests/dictionary.test.mjs` | binary search edge cases, a sample of every ~1000th key, longest match, traditional input, HSK data, character breakdown |
| `tests/settings.test.mjs` | site pattern syntax (domains, wildcards, globs, regexes, comments), prompt templates, default prompts, AI endpoint resolution, search link URLs (`%s` encoding, rejected templates, defaults) |
| `tests/markdown.test.mjs` | Markdown parser: emphasis, code spans, unclosed markers while streaming, link safety, headings, nested quotes and lists, fences, tables |
| `tests/ai.test.mjs` | chat request body, SSE parsing across chunk boundaries, reasoning ignored, truncation, JSON fallback, retries for `max_tokens`/`temperature`/429, error mapping, abort, model listing |
| `tests/tts.test.mjs` | Soniox request body, `[calm]` tag + trailing 。, speed clamping, error mapping (401/400/402/429/5xx, network, timeout, empty audio), voice listing |
| `tests/e2e/smoke.mjs` | real Chrome + Firefox: hover over simplified, traditional and ruby text, check the popup appears, and that it closes on `Esc` and doesn't open on English; the default search links' URLs; in Chrome, a search link on a local server opened by a click (same tab) and a middle click (new tab), and no search row without links |
| `tests/e2e/ai.mjs` | real Chrome + a **fake OpenAI-compatible server** on localhost (`npm run test:e2e:ai`, nothing billed): links hidden without a provider, key check and masked storage, suggestion fields emptied on focus and restored on blur, streamed Markdown in the preview, cache and regenerate, in-page popup pinning, `{sentence}`, `A` key, Esc / click outside, prompt editor and restore defaults, 404 error. The host permission prompt is stubbed (headless Chrome can't answer it). |
| `tests/e2e/tts.mjs` | real Chrome + the **real Soniox API** (needs `SONIOX_API_KEY`, makes a few tiny billed requests, run with `npm run test:e2e:tts`): no key means no buttons, invalid key rejected, key absent from `chrome.storage`/DOM and encrypted in IndexedDB, playback, replay from cache, 400 error shown, `S` key on a real page, key removal |

The e2e test loads the **packaged** builds in `dist/`. Branded Google Chrome only allows
loading unpacked extensions from the command line through puppeteer's pipe transport
(`enableExtensions`). Firefox installs the add-on as a temporary extension over WebDriver
BiDi. Pass `--screenshots DIR` to save a screenshot of each step.

All tests use `node:test` and `node:assert/strict`. The e2e files are run directly
(`node tests/e2e/<file>.mjs`, not `node --test`) so they get their command-line
arguments. Their tests run in order and share one browser, each continuing from where the
last left off, so one failure can cause later ones in the same suite. A browser that
isn't installed, or a missing `SONIOX_API_KEY`, is reported as a skipped suite; a browser
that is installed but fails to launch is a failure. Shared launch, polling and screenshot
helpers live in `tests/e2e/helpers.mjs`. Hooks that close the browser and the local HTTP
server belong inside a `describe`: when a file is run directly, the root suite only ends
on `beforeExit`, which an open server never allows. Assertions on text that could contain
an API key use `assert.ok` with a fixed message, because `assert.match`/`equal` print the
actual value when they fail.

## Releasing

1. Bump `version` in `extension/manifest.json` (and `package.json`).
2. `npm run build:data -- --refresh` if the dictionary should be updated.
3. `npm test && npm run package && npm run test:e2e`.
4. If the popup changed, retake the screenshots with `npm run screenshots`. This needs
   `OPENAI_API_KEY` and `SONIOX_API_KEY`. See
   [skills/store-screenshots/SKILL.md](../skills/store-screenshots/SKILL.md) for the
   steps and what to check.
5. Upload `dist/shanghover-<v>-chrome.zip` to the Chrome Web Store and
   `dist/shanghover-<v>-firefox.zip` to addons.mozilla.org. AMO asks for source code
   because the data files are generated; point it at this repository and
   `scripts/build-data.mjs`.
6. If features changed, update [store-listing.txt](store-listing.txt) and paste it into the
   Chrome Web Store's detailed description (Store listing → Description). The Store
   doesn't take it from the package.

---

## Build log (first iteration)

How v0.1.0 was built, in commit order. Every step is a separate commit.

1. **Project skeleton**: `package.json` with npm scripts, `.gitignore`.
2. **Data pipeline**: looked at the upstream formats first (CC-CEDICT text, Unihan
   tab files inside a zip, Make Me a Hanzi JSON lines, the HSK JSON with HSK 2.0/3.0
   levels, frequency and POS), then wrote `build-data.mjs`. Chose a "searchable without
   parsing" layout (sorted index + offsets into the entry file) so the ephemeral MV3
   worker never pays a parse cost. Measured: about 50 ms to load, about 0.1 ms per
   detailed lookup.
3. **Pinyin library**: tone-mark placement rules (a/e first, then the o in "ou", then the
   last vowel), `u:` → ü, Zhuyin conversion including y/w spellings, j/q/x + u → ü, and
   zhi/chi/shi/ri/zi/ci/si without a written final.
4. **Dictionary engine**: `SortedTable` binary search, longest-prefix lookup,
   character breakdown, HSK attachment. Tested against the real data.
5. **Settings**: defaults, presets, sync storage that stores only the diff from
   defaults, and the site pattern language (domain / wildcard / glob / regex).
6. **Renderer + stylesheet**: one DOM builder shared by the page popup and the options
   preview. Light/dark themes, tone colours, highlighted script differences.
7. **Content script**: caret hit-testing with the "caret after character" fix, text
   collection across inline nodes (skipping `<rt>`), highlight API, shadow-DOM popover,
   modifier trigger, keyboard shortcuts, cleanup when the extension is reloaded.
8. **Background + manifest**: single manifest for both browsers, commands, badge.
9. **Icons**: dependency-free PNG encoder drawing a stylised 中.
10. **Options page**. (A toolbar popup with an on/off switch, site toggle, detail presets
    and dictionary search was later replaced by the toolbar icon opening Settings and a
    right-click menu item for the site toggle.)
11. **Browser testing** (puppeteer-core driving the system Chrome 156 with the extension
    loaded). Found and fixed:
    - IDS decomposition operators (⿰⿱…) rendered as tofu → show components as "A + B"
    - single characters listed twice (sub-words and breakdown) → filtered out
    - options page `section` styles leaking into the preview popup → scoped
12. **Packaging** (`dist/*.zip` per browser) and the **e2e smoke test**, which also passes
    in Firefox 162.

Headless Chrome screenshots were intermittently flaky in this environment
(`Page.captureScreenshot` sometimes closed the target). The extension itself raised no
errors, and the smoke test reports screenshot failures without failing the run.

## Build log (second iteration: Soniox text-to-speech)

1. Read how a separate zh web app uses Soniox: the
   `@soniox/node` SDK with `tts-rt-v2`, voice Haoran, speed 0.85, an inline `[calm]`
   audio tag, a `。` appended so short inputs don't run on, and an on-disk cache.
2. Read the SDK source to find the REST calls it wraps (`POST
   https://tts-rt.soniox.com/tts`, `GET https://api.soniox.com/v1/tts-models`), then
   checked them with curl: both send `Access-Control-Allow-Origin: *` (so no host
   permissions), and errors are JSON `{ error_code, error_message, error_type }`.
3. Key storage: the user asked for the key to be stored safely. `chrome.storage.local`
   is readable by content scripts, so the key went to the extension-origin IndexedDB,
   encrypted with a non-extractable AES-GCM key. Key messages are restricted to
   extension pages, and only a masked hint is ever returned.
4. Background: Soniox client with error mapping, IndexedDB LRU audio cache with
   in-flight de-duplication (repeat plays are free), playback through the Firefox
   background page or a Chrome offscreen document.
5. UI: speak buttons and the `S` key, inline errors, and a settings section that checks
   the key with Soniox before saving.
6. Verified against the real API in Chrome (`tests/e2e/tts.mjs`, 20 checks). Found and
   fixed: the install handler could skip opening Settings if another step failed.
   Firefox can't be driven for this test (see TODO.md). The Firefox hover smoke test
   still passes with the new background modules.

## Build log (third iteration: AI prompts)

1. Spec from TODO.md §1, simplified at the user's request: user-defined prompts shown as
   small links at the bottom of the popup instead of one fixed explanation. Decisions
   made with the user: asking pins the popup, answers are cached, and providers are a
   preset (OpenAI / DeepSeek / custom) with one key per provider.
2. Markdown renderer first (`shared/markdown.js`), split into a pure parser (unit-tested
   in Node) and a DOM builder that never touches `innerHTML`.
3. Settings: provider presets, five default prompts aimed at average learners, template
   placeholders, and an `aiAvailable` flag mirroring `ttsAvailable`.
4. Background: chat client with SSE streaming and adaptive retries (newer OpenAI models
   reject `max_tokens` and custom temperatures), an IndexedDB answer cache keyed by a
   SHA-256 of the whole request (so prompts and page sentences aren't stored), a
   streaming port per request, and per-provider key messages. `cacheKey()` moved to
   `background/hash.js` and is shared with the audio cache.
5. Popup: prompt bar, answer panel, pinning, sentence collection, `A` key. Settings: the
   provider/key/model section and a prompt editor. The preview's links work too.
6. Verified with `tests/e2e/ai.mjs` against a fake server (36 checks). Found and fixed:
   `[hidden]` overridden by `.row { display: flex }` on the settings page. Learned that
   `chrome.permissions.request` never settles in headless Chrome, so the test stubs it.
   Not yet verified against the real OpenAI/DeepSeek APIs or in Firefox (see TODO.md).
