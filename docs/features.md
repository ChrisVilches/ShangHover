# Implemented features (v0.1.0)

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

### Popup keyboard shortcuts

Active while a popup is visible and focus is not in a text field:

| Key | Action |
|---|---|
| `Esc` | Close the popup |
| `C` | Copy the matched word |
| `D` | Toggle the character breakdown (this page only) |
| `T` | Swap simplified/traditional order (this page only) |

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
