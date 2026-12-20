<p align="center">
  <img src="extension/icons/icon-128.png" width="96" height="96" alt="ShangHover icon">
</p>

<h1 align="center">ShangHover</h1>

<p align="center">
  <b>Hover over Chinese on any web page and get a full dictionary entry.</b><br>
  Offline, fast and free. You can add AI explanations and natural speech with your own keys.
</p>

<p align="center">
  Chrome · Edge · Brave · Firefox 128+ &nbsp;|&nbsp; Manifest V3 &nbsp;|&nbsp; MIT
</p>

<p align="center">
  <img src="docs/screenshots/1-shanghai-light.png" width="800" alt="The popup for 经济 on the Chinese Wikipedia page for Shanghai, with pinyin, definitions, a character breakdown and the AI prompt links">
</p>

---

## Why ShangHover?

- **Everything works offline.** CC-CEDICT, Unihan, Make Me a Hanzi and the HSK lists are
  bundled. Lookups never leave your machine.
- **It shows more than a gloss.** You get readings, tone colours, HSK levels, frequency,
  measure words, every reading of a polyphone and a breakdown of each character with its
  etymology.
- **Simplified and traditional are equal.** Both forms are shown side by side, and the
  characters that differ are marked.
- **The extras are optional and use your own keys.** Add an LLM to explain a word *in the
  sentence you found it in* and ask follow-up questions, or add Soniox for a calm,
  teacher-like voice. Both are off until you set them up, and both cache their results
  locally so you aren't billed twice.

## Features

### 🔍 Hover popup

- Finds the **longest dictionary word** under the pointer, even across `<b>`, `<a>` and
  `<span>`, and highlights it on the page
- **Pinyin** with tone marks, tone numbers, **Zhuyin**, or both, coloured by tone
- **Simplified｜traditional** headwords, with the characters that differ underlined
- Numbered definitions, **measure words**, **HSK 2.0 / 3.0** levels, frequency rank, part of speech
- Every reading of a polyphone (了 *le* / *liǎo*), with common readings first
- **Character breakdown**: readings, stroke counts, radical, components, etymology
  (semantic and phonetic parts) and variants
- **Also contains**: shorter words that start at the same character
- **Search links**: look the word up on Google, Wiktionary or any site whose search URL
  you add with `%s` for the word, like the browser's site search
- Works in iframes, ruby text, modal dialogs and fullscreen elements (Popover API top layer)
- Three placement modes: next to the word, next to it with the nearby lines left visible,
  or on the opposite side of the window

### ✨ AI prompts (optional, bring your own key)

- **OpenAI, DeepSeek, or any OpenAI-compatible server** (Ollama, OpenRouter, Groq,
  LM Studio, vLLM, …)
- One click on *Explain*, *Examples*, *Usage*, *Similar words* or *Memory aid*, or **Ask**
  your own question. Every prompt gets the word, its definitions and the sentence from the
  page
- **Follow-up questions** under each answer (up to 5 per thread), and *regenerate* on any
  answer
- Answers stream in as formatted Markdown. The popup stays pinned while you read
- **Cached locally**: asking again is free and instant, and reopening an answer brings
  back its follow-ups
- Edit, reorder or add prompts with `{word}`, `{pinyin}`, `{definitions}`, `{sentence}`
  and `{language}` placeholders

<p align="center">
  <img src="docs/screenshots/8-ai-followup-dark.png" width="49%" alt="An Ask thread about 首都 with a follow-up question and its answer, in the dark theme">
  <img src="docs/screenshots/9-ai-examples-forest.png" width="49%" alt="The Examples prompt for 饮料, with three example sentences, in the forest theme">
</p>

### 🔊 Text-to-speech (optional, bring your own key)

- [Soniox](https://soniox.com) voices, with a calm, textbook-style voice by default. Voice,
  speed and delivery style can be changed
- Speaker buttons on each entry, on each character and on search results, and `S` to play
- Clips are cached on the device (up to 50 MB), so a repeat is never billed

### ⌨️ Keyboard-friendly

| Key | Action |
|---|---|
| `Esc` | Close the popup |
| `C` | Copy the word |
| `D` | Toggle the character breakdown |
| `T` | Swap the simplified/traditional order |
| `S` | Read the word aloud |
| `A` | Ask AI with the first prompt |
| `Alt+Shift+Z` | Turn hover lookups on/off |

The Ask box sits in an open shadow root, so keyboard-navigation extensions such as Vimium
can focus it.

### 🎨 Make it yours

- **Detail presets** (minimal, normal, full), plus a toggle for every section
- **Themes**: match system, light, dark, sepia, slate, forest, Midnight Macaron (pastel
  dark), Digital Rain (retro green), Studio Grey (DAW-style) or high contrast. Text and headword size, popup width,
  rounded or square corners, a none/small/large shadow, and an optional translucent, blurred
  background
- **Trigger** on plain hover or only while a modifier key is held. The show and hide delays
  can be changed
- **Disable on sites** with domains, globs or regexes, or with one click from the toolbar
  icon's right-click menu
- A **live preview** next to every settings tab
- Settings sync across your browsers and only store the values that differ from the
  defaults

<p align="center">
  <img src="docs/screenshots/3-greatwall-sepia.png" width="49%" alt="The popup for 游牧 in the sepia theme">
  <img src="docs/screenshots/4-panda-slate.png" width="49%" alt="The popup for 栖息 in the slate theme">
  <img src="docs/screenshots/2-beijing-dark.png" width="49%" alt="The popup for 首都 in the dark theme">
  <img src="docs/screenshots/6-dumpling-contrast.png" width="49%" alt="The popup for 食品 in the high-contrast theme">
</p>

### 🧭 Toolbar icon

Clicking the icon opens Settings. Its right-click menu disables or enables hover lookups
on the current site, and the icon shows an "off" badge while lookups are switched off.

### 🤝 Plays nicely with learning sites

A page that has its own word popups can add `<meta name="shanghover">`. On such a page,
ShangHover reports whether it is active through `<html data-shanghover>`, so the page can
hide its own popups. The [zh web app](https://github.com/ChrisVilches/zh) uses this.

## Privacy

- Dictionary lookups are local. No analytics, no tracking.
- The extension only makes network requests for the optional features, and only when you
  use them: a prompt click (to your chosen LLM provider), a speaker button (to Soniox), or
  checking a key or loading models or voices in Settings.
- API keys are encrypted in the extension's private storage. They are never synced, can't
  be reached by web pages, and are never displayed again after you save them.

Full details are in the [privacy policy](PRIVACY.md).

## Install

The built extension is committed in `extension/`, so no build step is needed.

**Chrome / Edge / Brave**

1. Open `chrome://extensions` and turn on *Developer mode*.
2. Click *Load unpacked* and select the `extension/` folder.

Chrome shows a harmless "'background.scripts' requires manifest version of 2 or lower"
warning, because the shared manifest also carries Firefox's background key. To avoid it,
run `npm run package` and load `dist/chrome/` instead.

**Firefox 128+**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click *Load Temporary Add-on…* and select `extension/manifest.json`.

A permanent install needs the zip from `npm run package` to be signed on
addons.mozilla.org. If Firefox says the extension needs permission on a site, allow
"Access your data for all websites" in the extension's *Permissions* tab.

## Development

| Command | What it does |
|---|---|
| `npm test` | Unit tests (pinyin, dictionary lookups, settings and patterns, Markdown, AI client, TTS client) |
| `npm run build:data` | Re-download the sources and rebuild `extension/data/` (`-- --refresh` forces a download) |
| `npm run build:icons` | Regenerate `extension/icons/` |
| `npm run package` | Build `dist/shanghover-<version>-{chrome,firefox}.zip` |
| `npm run test:e2e` | Load the packaged extension in real Chrome and Firefox and hover test text (needs `npm install` and `npm run package` first) |
| `npm run test:e2e:ai` | AI prompts in Chrome against a fake OpenAI-compatible server (nothing billed) |
| `npm run test:e2e:tts` | Text-to-speech in Chrome against the real Soniox API (needs `SONIOX_API_KEY` and makes a few tiny billed requests) |
| `npm run screenshots` | Retake `docs/screenshots/` on Chinese Wikipedia (needs `OPENAI_API_KEY` and `SONIOX_API_KEY`, see [the skill](skills/store-screenshots/SKILL.md)) |
| `npx skills install` | Install the agent skills from `skills-lock.json` for Claude Code, Codex and other agents |

All tests use `node:test`. Dependencies: Node only, plus `puppeteer-core` for the e2e tests.

## Documentation

- [docs/features.md](docs/features.md): every feature in detail, and the known limitations
- [docs/architecture.md](docs/architecture.md): components, message flow and design decisions
- [docs/data-format.md](docs/data-format.md): the bundled data files and the lookup algorithm
- [docs/development.md](docs/development.md): the dev workflow, testing, and a log of how this was built
- [TODO.md](TODO.md): the roadmap and the specs for planned features

## License

Code: MIT, see [LICENSE](LICENSE).

Data: CC-CEDICT (CC BY-SA 4.0), Unicode Unihan (Unicode License v3), Make Me a Hanzi
`dictionary.txt` (LGPL) and complete-hsk-vocabulary (MIT). See
[extension/data/LICENSES.md](extension/data/LICENSES.md).
