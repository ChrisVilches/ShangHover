# Roadmap and specification

What is implemented is documented in [docs/features.md](docs/features.md).
This file specifies the planned next features. Items are roughly in priority order.

---

## Open items from v0.1.0 (couldn't be done or verified)

Things from the first iteration that were blocked, skipped or only partly verified.

### Blocked
- [ ] **Run `web-ext lint` on the Firefox build.** `npx web-ext lint -s dist/firefox` was
      blocked in the build environment (it downloads a package), so the Firefox manifest
      hasn't been checked by Mozilla's linter. Run it before submitting to AMO.
- [ ] **Sign the Firefox add-on.** Only temporary installs (`about:debugging`) were tested.
      A permanent install needs AMO signing, listed or unlisted.
- [ ] **Verify Firefox host-permission behaviour for permanent installs.** For temporary
      installs, Firefox granted content-script access to `<all_urls>` automatically.
      Check whether a signed install asks the user. If users have to opt in, show a hint
      on the options page (`chrome.permissions.contains` / `request`).

### Not tested in a real browser
The e2e smoke test (`tests/e2e/smoke.mjs`) only covers hovering, the popup appearing and
closing on `Esc`, and English text not triggering it. These have only been tested by hand
or by reading the code:
- [ ] Popup keys `C` (copy), `D` (toggle breakdown), `T` (swap script order).
- [ ] Global commands `Alt+Shift+Z` (toggle, badge shows "off") and `Alt+Shift+X`.
- [ ] Modifier trigger modes (Alt/Ctrl/Shift/Meta), including pressing the key while
      already hovering.
- [ ] Toolbar popup **Disable on this site / Enable here**. The test opened the popup as a
      normal tab, so there was no real active-tab URL.
- [ ] Options page saving (checkboxes, number fields on `change`, pattern textarea), presets,
      reset, and live sync to open tabs.
- [ ] Keeping the popup open while the pointer is over it, and scrolling a long popup.
- [ ] Dark theme. All screenshots so far were in light mode.
- [ ] Popup over modal `<dialog>`s and fullscreen elements (Popover API top layer).
- [ ] Iframes (`all_frames`), `about:blank` frames, and SPA navigation re-checking the site
      blocklist.
- [ ] Older browsers: only Chrome 156 and Firefox 162 were run. Check the declared minimum
      (Firefox 128: no Custom Highlight API before 140, so no word highlight) and older
      Chrome (`caretRangeFromPoint` fallback path).
- [ ] Extend `smoke.mjs` to cover the items above.

### Test infrastructure
- [ ] Headless Chrome screenshots (`Page.captureScreenshot`) intermittently closed the
      target in this environment. The extension logged no errors, so this looks like a
      Chrome/puppeteer issue, but it hasn't been confirmed. The smoke test reports
      screenshot failures without failing the run.

### Known limitations that may be solvable
- [ ] Text inside `<input>`/`<textarea>` isn't looked up (see §6).
- [ ] Words split across block elements (paragraphs, table cells) aren't joined. This is
      deliberate to avoid false matches, but could be made configurable.
- [ ] Text in closed shadow roots and canvas-rendered editors (e.g. Google Docs) can't be
      read. Possible workaround: the selection-based lookup from §2.
- [ ] Ideographic description characters (⿰⿱…) are hidden because many fonts render them
      as boxes, so the component *layout* (left/right, top/bottom) is lost. Consider
      describing the layout in words ("left: 氵, right: 又").

---

## 0. Shared prerequisites

These are needed by several features below.

- [ ] **Popup action bar.** Speak buttons (🔊 / `S`) already exist per entry. Add ☆
      favourite, ✨ ask AI and ↗ send to… (`F`, `A`, `G`). Clicks are handled by delegation
      as in `shared/tts-client.js`.
- [ ] **Hover context.** Have `collectText()` also return the surrounding sentence (scan
      backwards/forwards to `。！？；\n` within the block). The AI and favourites
      features use it.
- [x] **Secrets storage**: `background/secrets.js` (encrypted, extension-origin
      IndexedDB, masked hints only). Reuse it for the AI provider key with a new secret name.
- [x] **IndexedDB helper**: `background/idb.js`. Add `aiCache` and `favorites` stores by
      bumping `DB_VERSION` and extending `onupgradeneeded`.
- [ ] **Optional host permissions.** Add `optional_host_permissions: ["https://*/*"]` and
      request the specific API origin with `chrome.permissions.request()` when the user saves
      a provider (call it straight from the click handler, before any `await`).
- [ ] Settings page sections: *AI*, *Speech*, *Favourites*, *Send to…*.
- [ ] Add `CHROMEWEBSTORE.md` (listing copy, permission justifications, privacy
      disclosures) before the first store submission, since the AI/TTS features send user
      text to third parties.

## 1. AI explanations (OpenAI-compatible APIs)

Dictionaries miss context-dependent meanings, slang, names and grammar. Let the user ask an
LLM about the hovered word in context.

### Provider configuration
| Setting | Notes |
|---|---|
| Provider preset | `OpenAI`, `DeepSeek`, `Custom (OpenAI-compatible)` |
| Base URL | Prefilled: `https://api.openai.com/v1`, `https://api.deepseek.com/v1` (DeepSeek also accepts `https://api.deepseek.com`). Custom: any server exposing `POST {base}/chat/completions` (OpenRouter, Ollama `http://localhost:11434/v1`, LM Studio, vLLM, Groq, …). |
| API key | Optional for local servers. Sent as `Authorization: Bearer <key>`. |
| Model | Free text with suggestions per preset: DeepSeek `deepseek-chat`, `deepseek-reasoner`. OpenAI: list from `GET {base}/models` when available. |
| Explanation language | Default English; any language name. |
| Temperature / max tokens | Defaults 0.3 / 600. |
| Auto mode | Off (button only) / on for every popup (costly, so off by default). |

### Request
- Sent from the **background** (avoids page CSP, keeps the key out of pages), using
  `fetch` with `stream: true` and an SSE parser. Fall back to non-streaming if the server
  rejects `stream`.
- Only portable fields: `model`, `messages`, `temperature`, `max_tokens`, `stream`. Don't
  send `response_format`, since not every compatible server supports it. Ask for Markdown
  with fixed headings and parse leniently.
- `deepseek-reasoner` returns `reasoning_content`. Ignore it (or show it collapsed) and
  render only `content`.
- Prompt (versioned constant `PROMPT_VERSION`): word, pinyin, CC-CEDICT senses as
  grounding, the surrounding sentence, and instructions to give: the meaning *in this
  context*, nuance/register, 2 example sentences with pinyin and translation, and
  common collocations.
- Streamed back to the content script over a `chrome.runtime.connect` port, and rendered
  progressively in an "AI" section of the popup (Markdown → DOM with a tiny safe subset:
  headings, lists, bold, code. No raw HTML).

### Caching (to limit token spend)
- Key: `SHA-256(baseURL | model | PROMPT_VERSION | language | mode | text | contextHash)`.
  `contextHash` is empty when the "use context" setting is off, so word-only explanations
  are shared across pages. With it on, the sentence is part of the key.
- Store `{ key, text, model, createdAt, lastUsedAt, promptTokens, completionTokens }` in
  IndexedDB `aiCache`.
- LRU eviction above a configurable size (default 20 MB). Optional TTL (default never).
- Settings show cache entry count, size, total tokens spent and saved (summed from
  `usage`), with "Clear cache" and "Export cache".
- A cached answer is shown instantly with a "cached · regenerate" link.
- Coalesce in-flight requests: identical keys share one request.

### Errors
401 → "check API key". 404 model → "model not found". 429 → retry once with backoff, then
show the message. Network/CORS → explain that the base URL must allow extension origins
(local servers may need e.g. `OLLAMA_ORIGINS=*`).

## 2. AI for selected sentences

Sentences and phrases aren't in dictionaries (except idioms/chengyu), but LLMs explain them well.

- Triggers: context menu **"Explain with AI"** on a selection, a command (default
  `Alt+Shift+A`), and an ✨ button on a small floating chip shown near a selection that
  contains Han characters (setting, default on).
- First check whether the selection is a dictionary entry (chengyu, set phrase). If so,
  show the dictionary popup with the AI section.
- Otherwise open a larger **panel** (same shadow-DOM approach, draggable, closable) showing:
  1. Natural translation
  2. Word-by-word segmentation with pinyin and short glosses: segment locally with the
     greedy dictionary lookup first, so this part is instant and free, then let the LLM
     correct the segmentation and add grammar notes
  3. Grammar points / sentence patterns, idioms, cultural notes
- Same provider, caching (`mode = "sentence"`) and streaming as §1. Limit selection
  length (default 500 chars) with a warning above it.
- Optional follow-up question box (multi-turn, not cached, or cached per full transcript).

## 3. Text-to-speech (Soniox): ✅ implemented

Done: speaker buttons and the `S` key, voice/speed/style settings, encrypted key storage,
IndexedDB audio cache (repeats aren't billed), and inline errors. See
[docs/features.md](docs/features.md#text-to-speech-soniox) and
[docs/architecture.md](docs/architecture.md#text-to-speech-flow). Without a key,
text-to-speech is turned off (no browser-voice fallback, by design).

Remaining:
- [ ] **Verify in Firefox by hand**: save a key, play a word, replay it (should be
      instant, from the cache), use an invalid voice (error shown), and remove the key.
      Firefox's WebDriver BiDi can't drive extension pages (it refuses `moz-extension://`
      navigation and errors with "context is null" on tabs the extension opens), so
      `tests/e2e/tts.mjs` only runs in Chrome. In particular, check that audio plays from
      the Firefox background page and that IndexedDB + the non-extractable CryptoKey work
      there.
- [ ] "Read sentence" button in the sentence panel (§2), with a longer text limit than
      the current 200 characters.
- [ ] Streaming playback (Soniox can stream the response) to cut time-to-first-audio for
      long sentences. Words are short enough that buffering is fine.
- [ ] Optional: keep the provider behind an interface so others can be added (OpenAI
      `/audio/speech`, Azure, …).
- [ ] Optional: cache export/import, or a "pre-generate audio for favourites" action.

## 4. Favourites

- ☆ button / `F` key toggles a favourite for the current entry (identified by
  `trad|simp|pinyin`). The star shows filled when the entry is already saved.
- Stored in IndexedDB `favorites`: `{ id, trad, simp, pinyin, defs, addedAt, url, title,
  context sentence, tags[], note, aiExplanation? }`.
- **Favourites page** (`favorites/favorites.html`, linked from the toolbar popup): search,
  filter by tag/HSK/date, sort, edit note/tags, delete, open source URL, play TTS.
- Export: CSV, Anki-ready TSV (front: hanzi; back: pinyin + defs + context), JSON backup.
  Import from JSON.
- Optional: sync a compact list (ids only) via `storage.sync`, within quota limits.
- Optional: highlight favourited words on pages.

## 5. Send selection to another program

- Command (default `Alt+Shift+G`) and context-menu entries that send the current
  selection (or the hovered word if nothing is selected) to user-defined **targets**.
- Target types:
  1. **URL template** with `%s` (URL-encoded text) and optional `%S` (raw), opened in a new
     tab. Presets: Google (`https://www.google.com/search?q=%s`), Baidu, MDBG, Pleco
     (`plecoapi://x-callback-url/s?q=%s`), Wiktionary, YouGlish
     (`https://youglish.com/pronounce/%s/chinese`).
  2. **Custom protocol** (`myapp://lookup?q=%s`) for local programs that register a URL
     scheme. Same mechanism as 1; the OS opens the handler.
  3. **Native messaging** for arbitrary local commands: ship an optional native host
     (small script + host manifest for Chrome and Firefox, installed by the user) that
     receives `{ text, url }` and runs a configured command. Needs the `nativeMessaging`
     permission, requested as optional only when such a target is added.
- Multiple targets. The first is the default for the shortcut, and all of them appear in a
  context-menu submenu. Show a toast confirming the action.

## 6. Smaller improvements

- [ ] Look up text in `<input>`/`<textarea>` (mirror-div technique to map pointer → offset).
- [ ] Stroke-order animation using Make Me a Hanzi `graphics.txt` (Arphic license, ~30 MB:
      load lazily or per character).
- [ ] Cantonese (jyutping) readings: CC-Canto / Unihan `kCantonese`.
- [ ] Freeze popup with a key so the pointer can move without changing the word; `N`/`B` to
      step to the next/previous word on the page.
- [ ] Per-site settings overrides (not just on/off).
- [ ] Localised UI (`_locales/`).
- [ ] Dictionary update without a new release (download a newer CC-CEDICT into IndexedDB).
