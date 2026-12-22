# Implemented features

## Hover popup

Move the mouse over any Chinese character on a web page. The extension finds the
**longest dictionary word starting at that character** (up to 20 characters, following
text across inline elements such as `<b>`, `<a>` and `<span>`), highlights it on the page
and shows a popup under it (above it when there is no room, beside it when neither fits).
Two other **Popup position** choices (Appearance settings) keep the words around the
pointer visible:

- **Near the word, leaving nearby lines visible**: the same placement with about two
  lines of gap. Near a window edge the gap shrinks rather than push the popup off-screen.
- **Opposite side of the window**: the popup goes to the other half of the window, level
  with the word.

The popup shows, depending on settings:

| Section | Content |
|---|---|
| Headword | Simplified and traditional forms side by side (`学习｜學習`). Characters that differ between the two scripts get a dotted teal underline (distinct from the amber on-page highlight of the hovered word). When both forms are identical only one is shown. |
| Pronunciation | Pinyin with tone marks, tone numbers, Zhuyin/Bopomofo, or pinyin + Zhuyin (stacked or side by side). Syllables are coloured by tone (1 red, 2 orange, 3 green, 4 blue, neutral grey). Zhuyin joins erhua to the syllable before it, as Taiwan's dictionaries do (一下兒 ㄧ ㄒㄧㄚˋㄦ). Characters CC-CEDICT gives no reading (`xx5`, as in 々) show none. |
| Badges | HSK level (HSK 3.0 levels 1–6 and 7–9, HSK 2.0 levels 1–6, or both), frequency rank, part(s) of speech. |
| Definitions | All CC-CEDICT senses as a numbered list, or capped by a per-entry limit. Cross-references such as `傳統\|传统[chuan2 tong3]` are rewritten to the preferred script with formatted pinyin. |
| Measure words | Extracted from the `CL:` sense into their own line. |
| Multiple readings | Every CC-CEDICT entry for the word is shown (e.g. 了 *le* / *liǎo*), common words and lowercase readings first, surnames and variant references last. |
| Pronunciation guide | A button that opens an explanation of each bopomofo sound in the word, or the explanations inline, collapsed. See [Bopomofo pronunciation guide](#bopomofo-pronunciation-guide). |
| Character breakdown | For each character: simplified → traditional glyphs, readings with short meanings, stroke count (simplified / traditional), radical with Kangxi number, components, etymology (pictographic/ideographic/pictophonetic with semantic and phonetic parts), variant characters, and optionally the Unihan definition. |
| Also contains | Shorter dictionary words starting at the same character (e.g. hovering 中华人民共和国 also lists 中华). Single characters are left out when the character breakdown is visible. |
| Search links | Links that look the word up on other sites. See [Search links](#search-links). |

Works with simplified and traditional text, inside ruby annotations (the `<rt>` pinyin is
skipped), in iframes, and in the browser's top layer (the popup uses the Popover API so
it shows above modal dialogs and fullscreen elements).

## Bopomofo pronunciation guide

Explains how to pronounce each bopomofo (Zhuyin) sound in the hovered word, so readers
get used to bopomofo as they use the extension. It works with every pronunciation style,
including pinyin only. **Settings → Popup content → Bopomofo sound guide** has three
choices:

- **Button** (default): a *Pronunciation guide* button under the entries lists the
  word's symbols (`ㄋ ㄧ ㄏ ㄠ`). Clicking it, or pressing `G`, replaces the popup's
  content with the guide. *Back* (or `G` again) returns to the entry. Opening the guide
  pins the popup, as asking AI does, so it stays open while the pointer moves away. With
  text-to-speech set up, the guide's header has a speak button for the whole word, and
  `S` reads it too.
- **Section**: the sounds are listed under the entries, each one collapsed to a single
  line until it's clicked.
- **Off**.

Which sounds are listed:

- Only the 37 standard symbols (21 initials, the medials ㄧ ㄨ ㄩ and 13 finals). Tone
  marks and the rare ㄫ (in 嗯 *ńg*) are left out.
- The readings of the entries shown for the matched word, in order. Each symbol appears
  once, where it first appears: 妈妈 *māma* lists ㄇ ㄚ, and 了 (*le*, *liǎo*) lists
  ㄌ ㄜ ㄧ ㄠ.
- Erhua (哪儿 `na3 r5`) adds ㄦ. Letters in
  entries such as AA制 are skipped.

Each sound has a one-line hint and a card with:

- where it's made (lips, tongue tip, tongue curled back, …)
- whether it's aspirated (*puff of air*) or unaspirated (*no puff of air*)
- its IPA symbol and its pinyin spelling
- how to place the tongue and lips
- the closest English sound and how the Mandarin one differs
- similar sounds it's easily confused with
- an example word

Sounds are described on their own, not as they change next to other sounds. *Watch out*
notes cover the common exceptions:

- the syllables with no written vowel (zhi, chi, shi, ri, zi, ci, si)
- pinyin u that is really ㄩ after j, q, x and y
- the hidden vowels in pinyin -iu, -ui and -un
- ㄧㄢ sounding like "yen"
- bo/po/mo/fo having a w glide
- pinyin -ong being ㄨㄥ
- the neutral-tone ㄜ
- erhua
- speakers in Taiwan and southern China who don't curl the tongue back, or who merge
  ㄣ and ㄥ

The explanations are in `shared/bopomofo.js`. There is no audio for the sounds yet (see
TODO.md).

## Search links

A row at the bottom of the popup (above the AI prompts) with links that search for the
matched word on other sites, such as `🔍 Google · Images · Wiktionary`. They are set up
like the browser's site search shortcuts in **Settings → Popup content → Search links**:
a name and a URL in which `%s` is replaced with the word.

- They are plain links: a click opens the search in the same tab, a middle click or
  `Ctrl`/`⌘`+click in a new tab. In the settings preview they always open a new tab.
- The word is the matched text as it appears on the page (simplified or traditional),
  percent-encoded. Every `%s` in the URL is replaced.
- Defaults:
  - **Google**: `https://www.google.com/search?q=%s+什么意思`. "*X* 什么意思" ("what
    does *X* mean") is how native speakers look a word up, so the results lead with
    Chinese dictionaries and explanations.
  - **Images**: `https://www.google.com/search?udm=2&q=%s` (Google Images), handy for
    concrete nouns.
  - **Wiktionary**: `https://en.wiktionary.org/wiki/%s`
- Links can be renamed, reordered, deleted or added, and **Restore default links** brings
  the defaults back. With no links the row is hidden.
- A URL must start with `http://` or `https://` and contain `%s`. Other URLs are
  flagged in Settings and left out of the popup.
- The links carry no referrer, so the search site isn't told which page the word came
  from. Nothing is sent anywhere until a link is clicked.

## Text-to-speech (Soniox)

Optional. It's off until a Soniox API key is saved in **Settings → Text-to-speech**. With
a key, speaker buttons appear next to each entry's pinyin and next to each character in the
breakdown, and `S` reads the matched word aloud.

- Same preset as the zh web app: model `tts-rt-v2`, voice **Haoran** ("textbook
  enunciation and a placid, even keel"), speed **0.85**, and the inline audio tag
  **`[calm]`**, which sets the tone without being spoken. Voice, speed (0.7–1.3) and
  style (`calm`, `warm`, `serious`, … or none) can be changed. *Load all voices* lists
  the voices Soniox offers for the key.
- A full stop `。` is appended when the text doesn't end in punctuation. Without it,
  Soniox tends to run a lone character on into invented syllables.
- The simplified form is always sent, even for traditional words on the page. With
  traditional characters Soniox sometimes takes the text for Japanese and reads it with a
  Japanese pronunciation; simplified characters get Mandarin speech much more reliably.
- **Known limitation, polyphones**: only the characters are sent, not the entry's pinyin,
  so Soniox chooses the reading. Entries with the same characters but different readings
  (行 *xíng* / *háng*, 了 *le* / *liǎo*, 长 *cháng* / *zhǎng*) play the same audio, which
  may not match the pinyin shown, and share one cached clip. The per-character buttons
  in the breakdown behave the same way. Soniox has no way to request a reading; see
  [Known limitations](#known-limitations).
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

## AI prompts (OpenAI-compatible)

Optional. It's off until a provider is set up in **Settings → AI prompts**. After that, a
row of small ✨ prompt links appears at the bottom of every popup. Clicking one asks an
LLM about the hovered word and streams the answer into the popup as formatted Markdown.

- **Providers**: OpenAI (default, `https://api.openai.com/v1`), DeepSeek
  (`https://api.deepseek.com/v1`, models `deepseek-chat` / `deepseek-reasoner`), or
  **Custom**, which is any server exposing `POST {base URL}/chat/completions` (OpenRouter, Groq,
  Ollama `http://localhost:11434/v1`, LM Studio, vLLM, …). Each provider keeps its own
  key, so switching back and forth doesn't lose keys. Custom servers work without a key.
  The model field suggests models, and **Check & load models** lists the ones the key can use
  (`GET {base}/models`). An empty model field means the provider's default.
- **Default prompts** that work as soon as a key is saved: *Explain* (meaning in this
  sentence, nuance, register, translation), *Examples* (3 sentences with pinyin and
  translation), *Usage* (collocations, grammar patterns, common mistakes), *Similar
  words* (near-synonyms and how they differ), and *Memory aid* (components and a mnemonic).
- **Ask**: always the first link (it can be turned off, not moved or deleted). It opens a
  box in the popup for your own question (`Enter` asks, `Shift+Enter` adds a line, `Esc`
  closes; the popup's key shortcuts are off while typing). The question is sent after an
  editable context template (default: "I'm studying the word {word} ({pinyin}), which I
  found in this sentence: … My question:"), so the model knows what it's about. Above the
  box, the word and the sentence picked up from the page (if the template uses
  `{sentence}`) are shown as they will be sent, so a badly cut sentence can be spotted
  before asking. Each question gets its own cached answer. Clicking *Ask* again reopens the box with the last
  question selected, to replace or refine it.
- **Follow-ups**: under a finished answer, an *Ask a follow-up…* box continues the
  conversation (any prompt, including *Ask*), up to 5 follow-ups per thread. Each answer
  has its own *regenerate* link; regenerating one drops the follow-ups after it, since
  they replied to the old text. Clicking another prompt starts a new thread.
- **Prompt editor**: rename, rewrite, reorder, delete or add prompts, and **Restore
  default prompts** at any time. Placeholders: `{word}`, `{pinyin}`, `{definitions}`
  (the CC-CEDICT senses, as grounding), `{sentence}` (the sentence around the hovered
  word, found by scanning to `。！？；!?` within the block) and `{language}`. Prompts that
  haven't been edited follow future improvements to the defaults (settings store only the
  differences from the defaults). The prompts can be tried in the settings preview.
- A fixed system prompt asks for concise Markdown in the chosen **answer language**
  (default English), with pinyin after Chinese. Temperature (default 0.3) and max answer
  length (default 800 tokens) are configurable. A cut-off answer says so. While an answer
  is on its way the prompt links are disabled, so extra clicks don't start (and bill)
  more requests; closing the panel cancels it.
- **Pinning**: asking pins the popup, so it stays open while the pointer moves, other
  words are hovered or the page scrolls. `Esc`, the panel's `×` or a click outside closes it.
  `A` asks the first prompt of the list (the one after *Ask*).
- **Markdown**: headings, paragraphs, **bold**, *italic*, ~~strike~~, `code`, quotes,
  bullet/numbered lists (nested), code blocks, rules, tables and http(s) links. It is
  rendered with a small built-in parser that only creates DOM nodes (no HTML is
  inserted), and unfinished markup is shown as-is while the answer streams in.
- **Caching**: each answer is stored on the device (IndexedDB), keyed by a SHA-256 hash of
  the full request (base URL, model, temperature, max tokens, final prompt), so the
  prompt and page sentence themselves aren't stored. Asking again is instant and free, and
  shows "cached · regenerate". A follow-up's key covers the whole conversation before it,
  so its answer is only reused after the same earlier answers. Follow-up questions are
  stored with their answers, so reopening a cached answer brings back the follow-ups
  asked last time, without new requests. Up to 5 MB, least recently used first. Settings
  shows the size and has a *Clear* button.
- **Compatibility**: requests carry only portable fields. When a model rejects
  `max_tokens` (newer OpenAI models want `max_completion_tokens`) or a non-default
  `temperature`, the request is retried with the field adjusted. Servers that ignore
  `stream` are handled. Reasoning output (`reasoning_content`) is not shown; "Thinking…" is
  shown instead.
- **Errors** appear in the answer panel: rejected key (401/403), no credit (402),
  unknown model or endpoint (404), rate limit (429, retried once), server errors,
  network/CORS failures (with a hint about `OLLAMA_ORIGINS` for local servers),
  timeouts and empty answers.
- **Privacy**: the word, its dictionary senses and the surrounding sentence are sent to
  the configured provider only when a prompt is clicked. Keys are stored like the
  Soniox key (see [architecture.md](architecture.md#api-key-storage)).

### Popup keyboard shortcuts

Active while a popup is visible and focus is not in a text field:

| Key | Action |
|---|---|
| `Esc` | Close the popup |
| `C` | Copy the matched word |
| `D` | Toggle the character breakdown (this page only) |
| `T` | Swap simplified/traditional order (this page only) |
| `S` | Read the matched word aloud (when text-to-speech is set up) |
| `A` | Ask AI with the first prompt (when AI prompts are set up) |
| `G` | Open or close the bopomofo pronunciation guide (when it's set to *Button*) |

Global commands (rebindable in the browser's extension shortcut settings):

| Default | Action |
|---|---|
| `Alt+Shift+Z` | Turn hover lookups on/off (the toolbar badge shows "off") |

## Trigger modes

- **Hover** (default): the popup appears after a short delay (40 ms by default).
- **Hover + modifier**: only look up while Alt, Ctrl, Shift or Meta is held. Pressing
  the key while already hovering looks up the word under the pointer.

Moving the pointer onto the popup keeps it open, so long popups can be scrolled. The
popup closes when the pointer leaves the word and the popup, on scroll, on `Esc`, or when
the window loses focus. Leaving the word starts a separate, longer hide delay (400 ms by
default), so the popup stays open while the pointer moves into it. Both delays are in the
General settings.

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
be disabled. The toolbar icon's right-click menu has a **Disable / enable on this site**
item that adds or removes the current hostname. It does nothing on a page disabled by
some other pattern; that pattern has to be edited in Settings. Single-page apps are re-checked when the URL changes.

## Telling pages it's active

A page that has its own word popups can hide them while ShangHover is active, so the
two don't pop up together. The page opts in with `<meta name="shanghover">` in its HTML.
On such pages the extension sets `<html data-shanghover="active">` when hover lookups are
on for that URL, `"inactive"` when they are switched off or the site is disabled, and
removes the attribute when the extension is removed or reloaded. Changes apply straight
away. A page without the meta is never changed, so it can't tell from the DOM that the
extension is installed.

The [zh web app](https://github.com/ChrisVilches/zh) uses this: while ShangHover is
active there, zh hides its own word tooltips for the mouse (touch still gets them). Its
selection bar stays by default, since ShangHover does nothing with selected text; users
can set either pop-up to hide too, or to always show, in zh's settings.

## Settings

All settings sync across browsers signed in to the same account (`storage.sync`). Only
values that differ from the defaults are stored. Presets:

- **Minimal**: headword (both scripts only when different), pinyin, first 3 definitions.
- **Normal** (default): everything except the Unihan definition.
- **Full**: everything, all entries, more sub-words.

Individual toggles cover every section listed above, plus theme (match system, light,
dark, sepia, slate, forest, Midnight Macaron (pastel dark), Digital Rain (retro green), Studio Grey (DAW-style) or high contrast), text size, headword size, popup width,
rounded or square corners, popup shadow (none, small or large), an optional translucent background (opacity and blur of the page behind it) and popup
position. The options page groups its
settings into tabs (General, Popup content, Appearance, AI, Speech, About). The selected
tab is kept in the URL hash (`#general`, `#popup`, `#appearance`, `#ai-prompts`, `#speech`,
`#about`), and find-in-page still searches every tab and switches to the one with the
match. A live preview of any sample word stays visible next to every tab, and the content
script runs on the options page too, so the sample sentence can be hovered.

## Toolbar icon

- Click: opens Settings
- Right-click menu: **Disable / enable on this site** (see [Disabling on sites](#disabling-on-sites))
- Badge: "off" while hover lookups are switched off

## Known limitations

- Text inside `<input>` and `<textarea>` is not looked up (caret hit-testing doesn't reach
  form-control text in Chrome). `contenteditable` regions work.
- Closed shadow roots and canvas-rendered text (e.g. Google Docs) can't be read.
- The word highlight needs the CSS Custom Highlight API (Chrome 105+, Firefox 140+). On
  older browsers the popup still works without the highlight.
- Words split across block elements (separate paragraphs or table cells) are not joined.
- Popup placement keeps the hovered word uncovered, with these exceptions:
  - In a very small window (no room above, below or beside the word, and under 120 px
    above and below) the popup is pinned to the bottom of the window and can cover it.
  - When the popup goes beside the word (no room above or below), it is aligned to the
    bottom of the window and can cover the lines just above or below the word on that
    side.
  - A pinned popup that grows (an AI answer streaming in) moves up to stay in the
    window and can then cover the word, in every **Popup position** mode.
  - **Opposite side of the window** falls back to **Next to the word** when the window is
    too narrow to keep the popup clear of the word. It still covers text in the other
    half of the window.
  - **Near the word, leaving nearby lines visible** shrinks the gap to 6 px near a window
    edge, so the nearby lines can then be covered.
- Settings errors (an invalid key, models that can't be loaded) are shown in a native
  alert, which blocks the settings page until dismissed. Errors in the hover popup stay
  inline.
- The settings fields with suggestions (**Model**, **Answer language**, **Voice**,
  **Delivery style**) are plain text inputs with a native `<datalist>`. Their UX and
  accessibility are much weaker than a dedicated combobox library: Chrome filters the list
  by the field's text, the dropdown can't be styled, it only matches what you type (no
  fuzzy search), and screen reader support depends on the browser. As a workaround,
  focusing a filled field empties it so the whole list shows. The old value stays as
  placeholder text and comes back on blur or `Esc`. To clear a field on purpose, press
  Backspace or Delete. This is deliberate: the settings page is rarely opened (often just
  once during setup), so a dependency or a custom combobox isn't worth it.
- Text-to-speech can't choose between readings of a polyphone. Soniox picks the reading
  itself, so entries with the same characters but different pinyin (免 *miǎn* / *wèn*,
  行 *xíng* / *háng*, 了 *le* / *liǎo*) play the same clip, which may not match the
  pinyin shown. Soniox's API has no field for pinyin, phonemes, SSML or a pronunciation
  dictionary. Sending the pinyin (`wèn`, `wen4`) or bopomofo (`ㄨㄣˋ`) as the text was
  tried and was very unreliable. Caching per pinyin wouldn't help either, because
  Soniox would still get the same characters and produce the same audio.
  The problem is mostly with **stand-alone characters**. In a word or phrase the voice
  has context and usually picks the right reading (银行 *yínháng*, 行走 *xíngzǒu*). The
  planned mitigation is to speak words and phrases wherever possible and to avoid
  reading single characters on their own (see TODO.md). Rare readings that only exist as
  a single character, like 免 *wèn*, stay unfixable.
- Readings, and so the Zhuyin, are CC-CEDICT's mainland ones, even though most Zhuyin
  readers are in Taiwan. Taiwan readings only appear inside the definitions, as about 560
  "Taiwan pr. [...]" notes: 垃圾 shows ㄌㄚ ㄐㄧ (Taiwan ㄌㄜˋ ㄙㄜˋ). They aren't moved
  to the reading line because a note sometimes covers only one meaning: 和 is ㄏㄢˋ in
  Taiwan only when it means "and".
- Readings use citation tones. Tone sandhi (一, 不, two third tones in a row) isn't
  shown, as in most dictionaries.
- Zhuyin is built from the pinyin by rules, so syllables with no agreed Zhuyin spelling
  get a mechanical one: interjections (嗯 *ńg* ㄫˊ, *hm* ˙ㄏㄇ) and non-standard
  syllables (*den* ㄉㄣ, *kei* ㄎㄟ, *biang* ㄅㄧㄤ). *ê* (ㄝ on its own) can't be
  produced, since CC-CEDICT never writes it.
- In Zhuyin mode, Latin letters and punctuation in a reading (卡拉OK, `[tuh-ku]` in
  Taiwanese romanisation) are drawn as they are, in the Chinese font, between the Zhuyin.
- A cross-reference that is pinyin alone (no characters before it) and contains a
  hyphen, such as `[zhu1yun2-she2jian4]`, is shown as raw CC-CEDICT text, not formatted.
  Three definitions have one.
- With pinyin + Zhuyin, the two lines can have a different number of syllables, because
  Zhuyin joins erhua to the syllable before it (yī xià r / ㄧ ㄒㄧㄚˋㄦ).
- Search doesn't accept Zhuyin: typing ㄋㄧˇ finds nothing.
- Zhuyin text has no `lang` attribute, so screen readers may read it letter by letter.
