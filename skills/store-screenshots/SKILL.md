---
name: store-screenshots
description: Take the ShangHover screenshots for the Chrome Web Store, Firefox Add-ons and the README (docs/screenshots/). Use when preparing a release or publishing a new version, when the popup's look, themes, AI prompts or speaker buttons changed, or when asked to retake, refresh or add screenshots. Needs working OpenAI and Soniox API keys; stops if the AI isn't usable.
---

# Store screenshots

`npm run screenshots` (`scripts/screenshots.mjs`) produces the screenshots in
`docs/screenshots/`. They're used in the README and in the store listings. The script loads the
packaged extension in headless Chrome, enters the API keys on the settings page, hovers
words on Chinese Wikipedia pages in different themes, asks the AI a few prompts and saves
1280×800 PNGs.

## Stop first if the keys are missing or the AI doesn't work

The screenshots exist to show the AI prompt links, AI answers and speaker buttons. These
appear only when both optional features work. **Screenshots can't be taken if the AI
isn't usable.** Don't work around this: don't remove the AI shots, don't fake keys or
answers, and don't take screenshots any other way.

Before running anything, check that both variables are set, without printing them:

```sh
for k in OPENAI_API_KEY SONIOX_API_KEY; do [ -n "$(printenv $k)" ] && echo "$k set" || echo "$k MISSING"; done
```

If either is missing, **stop and tell the user**. Say that screenshots can't be taken
until the variable is exported, for example in their shell profile or as
`OPENAI_API_KEY=... SONIOX_API_KEY=... npm run screenshots`. Then wait.

The script enforces the same rule. It exits with code 1 and a line starting with
`Screenshots not taken:` when:

- a key is missing, or the provider rejects it (OpenAI or Soniox returns 401 and so on)
- AI or speech isn't available after the key is saved
- a popup has no AI prompt links or no speaker buttons
- an AI answer fails or doesn't finish within 90 s
- `dist/chrome/` is missing or is a different version from `extension/manifest.json`
- a hover word is no longer in its Wikipedia article (see below)

When it exits like this, show the user that line and stop. If the error is about a key,
the user has to fix the key. Never "fix" a key error by editing the script. The script
writes to `docs/screenshots/` only after every shot succeeded, so a failed run leaves
the committed screenshots as they were.

## Process

1. `npm install`, if `node_modules/` is missing. `puppeteer-core` is the only
   dependency. Chrome must be installed (`google-chrome-stable`, or set `CHROME_PATH`).
2. `npm run package`. This builds `dist/chrome/` from the current `extension/`. The script
   refuses to run on an outdated build.
3. Check the keys as described above.
4. `npm run screenshots`. A full run takes about a minute.
5. **Look at every image** (with Read) before calling the run done. See the list below.
6. Commit `docs/screenshots/` with a message saying why the screenshots were retaken.

### Flags

| Command | Effect |
|---|---|
| `npm run screenshots` | All shots, written to `docs/screenshots/` |
| `npm run screenshots -- ai` | Only shots whose file name contains `ai` (any number of filters, e.g. `-- 3-greatwall 8-ai`) |
| `npm run screenshots -- --out DIR` | Write somewhere else, e.g. a scratch folder, to review shots before replacing the committed ones |

| Environment variable | Use |
|---|---|
| `OPENAI_API_KEY` | Required. Saved for the default provider (OpenAI). Answers use its default model |
| `SONIOX_API_KEY` | Required. Enables the speaker buttons |
| `CHROME_PATH` | Optional. Chrome binary, if `google-chrome-stable` isn't on `PATH` |

Each run makes a few small billed requests to both providers. Each AI shot is one request,
and the follow-up shot is two. The keys are typed into a throwaway browser profile and are
never written to disk or printed. Don't echo them and don't paste them into commands.

### Built into the script

- **Headless Chrome, 1280×800 viewport.** This is the Chrome Web Store screenshot size,
  and Firefox Add-ons accepts it too.
- **`ignoreDefaultArgs: ['--hide-scrollbars']`.** Puppeteer hides scrollbars by default,
  which made AI answers look as if they didn't scroll. Keep this.
- **Keys go through the settings page**, the same way a user enters them, so each key is
  checked against the provider. `chrome.permissions.request` is stubbed to grant
  access, because headless Chrome can't show the prompt.
- **Theme** is set with `chrome.storage.sync` from the service worker before each shot.
- **Page clean-up.** Wikipedia's night mode is switched on for dark themes. These are
  hidden or removed: link previews (`.mwe-popups`), the language-variant dialog and other
  fixed overlays, the Appearance sidebar, banners and maintenance boxes.

## The shots

They're defined in the `SHOTS` list in `scripts/screenshots.mjs`:

| File | Page · word | Theme | Shows |
|---|---|---|---|
| `1-shanghai-light.png` | 上海市 · 贸易 | Light | Full entry (the README's hero image) |
| `2-beijing-dark.png` | 北京市 · 首都 | Dark | HSK badge, measure word |
| `3-greatwall-sepia.png` | 长城 · 游牧 | Sepia | Simplified and traditional forms side by side |
| `4-panda-slate.png` | 大熊猫 · 栖息 | Slate | |
| `5-tea-forest.png` | 茶 · 饮料 | Forest | |
| `6-dumpling-contrast.png` | 饺子 · 食品 | High contrast | |
| `7-ai-explain-light.png` | 大熊猫 · 栖息 | Light | *Explain* answer |
| `8-ai-followup-dark.png` | 北京市 · 首都 | Dark | *Ask* thread with a follow-up |
| `9-ai-examples-forest.png` | 茶 · 饮料 | Forest | *Examples* answer |

The README uses 1, 2, 3, 4, 6, 8 and 9. If you rename, add or remove a file, update
`README.md` to match.

When a theme is added in `extension/shared/popup-style.js`, add a shot for it. Choose a
word from the **first two paragraphs** of a simple article (a city, a food, an animal) and
give the next number.

Each entry in `SHOTS` can set these options:

- `night: true`: use Wikipedia's dark mode, for dark themes
- `maxTop`: how far down the word may sit before the page is scrolled. Lower it when the
  popup is too tall to fit below the word
- `ai`: a list of steps. `{ prompt: 'explain' }` clicks a prompt link, `{ ask: '…' }`
  types a question in the Ask box, and `{ follow: '…' }` asks a follow-up
- `show`: a selector and an index. The popup is scrolled to that element before the
  screenshot, for example `['.ai-turn', -1]` for the last turn

## What to check in each image

Wikipedia articles and AI answers change between runs, so look at every image.

- **The whole popup is in view.** In hover shots, the row of AI prompt links at the bottom
  must be visible. If it's cut off, choose a shorter word or set a smaller `maxTop`.
- **Speaker icons** are next to the pinyin and next to each character.
- **Nothing covers the popup**: no Wikipedia card, dialog, banner or cookie notice. If
  Wikipedia added a new overlay, add its selector to the clean-up step.
- **AI answers** start at the top of the popup, or show the last turn for the follow-up
  shot. They should read well and contain no error or "cut off" note. AI answers are worded
  differently every run. If one is poor, retake only that shot (`-- 7-ai`).
- **Scrollbars** are visible, coloured by the theme, on popups that scroll.
- **The highlighted word** on the page matches the popup's headword, and the theme matches
  the file name.
- **Page layout looks normal.** The page should be at the top of the article, or scrolled
  to the word, not halfway through an unrelated section.

Retake only the shots that need it (`npm run screenshots -- <name>`), look at them again,
then commit.
