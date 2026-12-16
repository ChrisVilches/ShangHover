# Implemented features

## Hover popup

Move the mouse over any Chinese character on a web page. The extension finds the
**longest dictionary word starting at that character** (up to 20 characters, following
text across inline elements such as `<b>`, `<a>` and `<span>`), highlights it on the page
and shows a popup under it (above it when there is no room).

The popup shows, depending on settings:

| Section | Content |
|---|---|
| Headword | Simplified and traditional forms side by side (`学习｜學習`). Characters that differ between the two scripts are highlighted. When both forms are identical the second is dimmed, or hidden with "both, only when different". |
| Pronunciation | Pinyin with tone marks, tone numbers, Zhuyin/Bopomofo, or pinyin + Zhuyin. Syllables are coloured by tone (1 red, 2 orange, 3 green, 4 blue, neutral grey). |
| Badges | HSK level (HSK 3.0 levels 1–6 and 7–9, HSK 2.0 levels 1–6, or both), frequency rank, part(s) of speech. |
| Definitions | All CC-CEDICT senses as a numbered list, or capped by a per-entry limit. Cross-references such as `傳統\|传统[chuan2 tong3]` are rewritten to the preferred script with formatted pinyin. |
| Measure words | Extracted from the `CL:` sense into their own line. |
| Multiple readings | Every CC-CEDICT entry for the word is shown (e.g. 了 *le* / *liǎo*), common words and lowercase readings first, surnames and variant references last. |
| Character breakdown | For each character: simplified → traditional glyphs, readings with short meanings, stroke count (simplified / traditional), radical with Kangxi number, components, etymology (pictographic/ideographic/pictophonetic with semantic and phonetic parts), variant characters, and optionally the Unihan definition. |
| Also contains | Shorter dictionary words starting at the same character (e.g. hovering 中华人民共和国 also lists 中华). Single characters are left out when the character breakdown is visible. |

Works with simplified and traditional text, inside ruby annotations (the `<rt>` pinyin is
skipped), in iframes, and in the browser's top layer (the popup uses the Popover API so
it shows above modal dialogs and fullscreen elements).

## Text-to-speech (Soniox)

Optional. It's off until a Soniox API key is saved in **Settings → Text-to-speech**. With
a key, speaker buttons appear next to each entry's pinyin, next to each character in the
breakdown, and on toolbar search results, and `S` reads the matched word aloud.

- Same preset as the zh web app: model `tts-rt-v2`, voice **Haoran** ("textbook
  enunciation and a placid, even keel"), speed **0.85**, and the inline audio tag
  **`[calm]`**, which sets the tone without being spoken. Voice, speed (0.7–1.3) and
  style (`calm`, `warm`, `serious`, … or none) can be changed. *Load all voices* lists
  the voices Soniox offers for the key.
- A full stop `。` is appended when the text doesn't end in punctuation. Without it,
  Soniox tends to run a lone character on into invented syllables.
- The simplified form is always sent, since Soniox reads simplified Chinese.
- **Known limitation, polyphones**: only the characters are sent, not the entry's pinyin,
  so Soniox chooses the reading. Entries with the same characters but different readings
  (行 *xíng* / *háng*, 了 *le* / *liǎo*, 长 *cháng* / *zhǎng*) play the same audio, which
  may not match the pinyin shown, and share one cached clip. The per-character buttons
  in the breakdown behave the same way.
- **Caching**: each clip is stored on the device (IndexedDB, keyed by model + voice +
  speed + exact input text), so replaying a word never calls Soniox again. Simultaneous
  requests for the same clip share one call. The cache keeps the most recently played
  clips up to 50 MB. Settings shows its size and has a *Clear* button. Changing the
  voice, speed or style creates new clips.
- **Errors** appear in the popup (and under the *Try it* button in Settings), with
  Soniox's own message: rejected key (401/403), no credit (402), rate limit (429),
  invalid request such as an unknown voice (400), server errors (5xx), network failures,
  20 s timeouts, empty audio and playback failures. The speaker button turns red and its
  tooltip repeats the error.
- **Key storage**: see [architecture.md](architecture.md#api-key-storage). In short, the
  key is encrypted in the extension's private IndexedDB, never synced, unreachable from
  web pages and content scripts, validated with Soniox before it is saved, and never
  displayed again (only `••••` plus its last 4 characters).

### Popup keyboard shortcuts

Active while a popup is visible and focus is not in a text field:

| Key | Action |
|---|---|
| `Esc` | Close the popup |
| `C` | Copy the matched word |
| `D` | Toggle the character breakdown (this page only) |
| `T` | Swap simplified/traditional order (this page only) |
| `S` | Read the matched word aloud (when text-to-speech is set up) |

Global commands (rebindable in the browser's extension shortcut settings):

| Default | Action |
|---|---|
| `Alt+Shift+Z` | Turn hover lookups on/off (the toolbar badge shows "off") |
| `Alt+Shift+X` | Open the toolbar popup |

## Trigger modes

- **Hover** (default): the popup appears after a short delay (40 ms by default).
- **Hover + modifier**: only look up while Alt, Ctrl, Shift or Meta is held. Pressing
  the key while already hovering looks up the word under the pointer.

Moving the pointer onto the popup keeps it open, so long popups can be scrolled. The
popup closes when the pointer leaves the word and the popup, on scroll, on `Esc`, or when
the window loses focus.

## Disabling on sites

In **Settings → Disabled sites**, one pattern per line:

| Pattern | Matches |
|---|---|
| `example.com` | `example.com` and all subdomains |
| `*.example.com` | subdomains only, not `example.com` |
| `example.com/docs/*` | glob against host + path + query |
| `/^https?:\/\/localhost(:\d+)?\//` | JavaScript regex against the full URL (flags allowed, e.g. `/docs\./i`) |
| `# comment` | ignored |

Invalid regexes are flagged and ignored. A "Test a URL" field shows whether a URL would
be disabled. The toolbar popup has a one-click **Disable on this site** button that adds
or removes the current hostname. Single-page apps are re-checked when the URL changes.

## Settings

All settings sync across browsers signed in to the same account (`storage.sync`). Only
values that differ from the defaults are stored. Presets:

- **Minimal**: headword (both scripts only when different), pinyin, first 3 definitions.
- **Normal** (default): everything except the Unihan definition.
- **Full**: everything, all entries, more sub-words.

Individual toggles cover every section listed above, plus theme (system/light/dark),
text size, headword size and popup width. The options page shows a live preview of any
sample word, and the content script runs on the options page too, so the sample
sentence can be hovered.

## Toolbar popup

- On/off switch for hover lookups
- Current site status with **Disable on this site** / **Enable here**
- Detail preset switcher
- Dictionary search:
  - Chinese text is segmented greedily into words (`图书馆很大` → 图书馆, 很, 大)
  - Pinyin with or without tones or spaces (`nihao`, `nǐ hǎo`, `ni3 hao3`)
  - English words matched against definitions

## Known limitations

- Text inside `<input>` and `<textarea>` is not looked up (caret hit-testing doesn't reach
  form-control text in Chrome). `contenteditable` regions work.
- Closed shadow roots and canvas-rendered text (e.g. Google Docs) can't be read.
- The word highlight needs the CSS Custom Highlight API (Chrome 105+, Firefox 140+). On
  older browsers the popup still works without the highlight.
- Words split across block elements (separate paragraphs or table cells) are not joined.
