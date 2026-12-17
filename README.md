# ShangHover

A Chrome/Firefox (Manifest V3) extension: hover over Chinese text on any page to see
dictionary entries in a popup. It ships with its dictionaries and works fully offline.

- Pinyin (tone marks, tone numbers or Zhuyin) with tone colours
- Simplified and traditional headwords side by side, with differing characters highlighted
- Numbered definitions, measure words, HSK level (2.0/3.0), frequency rank, part of speech
- Character breakdown: per-character readings, stroke counts (simplified/traditional),
  radical, components, etymology (semantic + phonetic parts), variants
- Shorter words starting at the same character
- Options page: disable on sites (domains, globs or regexes), detail presets
  (minimal/normal/full) plus individual toggles, appearance, live preview
- Toolbar popup: on/off switch, disable on current site, search by Chinese, pinyin or English
- Optional text-to-speech with your own [Soniox](https://soniox.com) key: speaker buttons and `S`, a calm teacher-like voice by default, clips cached locally so repeats aren't billed, key stored encrypted
- Optional AI prompts with your own OpenAI, DeepSeek or any OpenAI-compatible key (Ollama, OpenRouter, …): small ✨ links at the bottom of the popup ask about the word in its sentence (explain, examples, usage, similar words, memory aid, or your own prompts), with streamed Markdown answers that are cached locally

## Install

The repository contains the built extension in `extension/`, so no build step is needed.

**Chrome / Edge / Brave:** open `chrome://extensions`, enable *Developer mode*, click
*Load unpacked* and select the `extension/` folder. Chrome will list a harmless
"'background.scripts' requires manifest version of 2 or lower" warning: the shared
manifest also carries Firefox's background key. To avoid it, run `npm run package`
and load `dist/chrome/` instead, which has the Firefox-only keys stripped.

**Firefox (128+):** open `about:debugging#/runtime/this-firefox`, click *Load Temporary
Add-on…* and select `extension/manifest.json`. For a permanent install, the zip from
`npm run package` needs to be signed on addons.mozilla.org. If Firefox shows the
extension as needing permission on a site, allow "Access your data for all websites"
under the extension's *Permissions* tab.

## Scripts

| Command | What it does |
|---|---|
| `npm test` | Unit tests (pinyin, dictionary lookups, settings/patterns, Markdown, AI client, TTS client) |
| `npm run build:data` | Re-download sources and rebuild `extension/data/` (`-- --refresh` forces a download) |
| `npm run build:icons` | Regenerate `extension/icons/` |
| `npm run package` | Build `dist/shanghover-<version>-{chrome,firefox}.zip` |
| `npm run test:e2e` | Load the packaged extension in real Chrome/Firefox and hover test text (needs `npm install` and `npm run package` first) |
| `npm run test:e2e:tts` | Text-to-speech test in Chrome against the real Soniox API (needs `SONIOX_API_KEY`; makes a few tiny billed requests) |
| `npm run test:e2e:ai` | AI prompts test in Chrome against a fake OpenAI-compatible server (nothing billed) |

## Documentation

- [docs/features.md](docs/features.md): what is implemented and how to use it
- [docs/architecture.md](docs/architecture.md): components, message flow, design decisions
- [docs/data-format.md](docs/data-format.md): bundled data files and the lookup algorithm
- [docs/development.md](docs/development.md): dev workflow, testing, and a log of how this was built
- [TODO.md](TODO.md): specification for planned features (sentence explanations, favourites, …)

## License

Code: MIT, see [LICENSE](LICENSE).

## Data licenses

CC-CEDICT (CC BY-SA 4.0), Unicode Unihan (Unicode License v3), Make Me a Hanzi
`dictionary.txt` (LGPL), complete-hsk-vocabulary (MIT). See
[extension/data/LICENSES.md](extension/data/LICENSES.md).
