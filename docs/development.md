# Development

## Requirements

- Node.js 20+ (scripts and unit tests use only built-in modules)
- `unzip` (to read Unihan.zip during `build:data`) and `zip` (for `package`)
- Optional, for the browser smoke test: `npm install` (puppeteer-core), plus Google
  Chrome and/or Firefox installed locally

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
| `tests/pinyin.test.mjs` | tone mark placement, ü handling, zhuyin conversion, search normalisation |
| `tests/dictionary.test.mjs` | binary search edge cases, a sample of every ~1000th key, longest match, traditional input, HSK data, character breakdown, search |
| `tests/settings.test.mjs` | site pattern syntax (domains, wildcards, globs, regexes, comments) |
| `tests/e2e/smoke.mjs` | real Chrome + Firefox: hover over simplified, traditional and ruby text, check the popup appears, and that it closes on `Esc` and doesn't open on English |

The e2e test loads the **packaged** builds in `dist/`. Branded Google Chrome only allows
loading unpacked extensions from the command line through puppeteer's pipe transport
(`enableExtensions`). Firefox installs the add-on as a temporary extension over WebDriver
BiDi. Pass `--screenshots DIR` to save a screenshot of each step.

## Releasing

1. Bump `version` in `extension/manifest.json` (and `package.json`).
2. `npm run build:data -- --refresh` if the dictionary should be updated.
3. `npm test && npm run package && npm run test:e2e`.
4. Upload `dist/hanzi-hover-<v>-chrome.zip` to the Chrome Web Store and
   `dist/hanzi-hover-<v>-firefox.zip` to addons.mozilla.org. AMO asks for source code
   because the data files are generated; point it at this repository and
   `scripts/build-data.mjs`.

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
   character breakdown, HSK attachment, free-text search. Tested against the real data.
5. **Settings**: defaults, presets, sync storage that stores only the diff from
   defaults, and the site pattern language (domain / wildcard / glob / regex).
6. **Renderer + stylesheet**: one DOM builder shared by the page popup, toolbar popup and
   options preview. Light/dark themes, tone colours, highlighted script differences.
7. **Content script**: caret hit-testing with the "caret after character" fix, text
   collection across inline nodes (skipping `<rt>`), highlight API, shadow-DOM popover,
   modifier trigger, keyboard shortcuts, cleanup when the extension is reloaded.
8. **Background + manifest**: single manifest for both browsers, commands, badge.
9. **Icons**: dependency-free PNG encoder drawing a stylised 中.
10. **Options page** and **toolbar popup**.
11. **Browser testing** (puppeteer-core driving the system Chrome 156 with the extension
    loaded). Found and fixed:
    - IDS decomposition operators (⿰⿱…) rendered as tofu → show components as "A + B"
    - single characters listed twice (sub-words and breakdown) → filtered out
    - options page `section` styles leaking into the preview popup → scoped
    - `[hidden]` overridden by `display:flex` in the toolbar popup
12. **Packaging** (`dist/*.zip` per browser) and the **e2e smoke test**, which also passes
    in Firefox 162.

Headless Chrome screenshots were intermittently flaky in this environment
(`Page.captureScreenshot` sometimes closed the target). The extension itself raised no
errors, and the smoke test reports screenshot failures without failing the run.
