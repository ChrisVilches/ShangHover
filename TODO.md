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
closing on `Esc`, English text not triggering it, and popup placement. These have only been tested by hand
or by reading the code:
- [ ] Popup keys `C` (copy), `D` (toggle breakdown), `T` (swap script order).
- [ ] Global commands `Alt+Shift+Z` (toggle, badge shows "off").
- [ ] Modifier trigger modes (Alt/Ctrl/Shift/Meta), including pressing the key while
      already hovering.
- [ ] Toolbar icon right-click **Disable / enable on this site**. Only the handler was
      checked, by dispatching the event from the service worker; the real menu wasn't
      clicked.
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
- [ ] `tests/e2e/tts.mjs` (live Soniox) fails "key removed" and "no speak buttons after
      removal": the status line still shows the earlier "Played…" message. Other checks
      (replay from cache, error for a failing request) fail intermittently too. Seen
      before and after the settings-errors-in-alerts change, so it isn't caused by it.
      Probably a race between the play status and the remove click; not investigated.
- [ ] The **Popup position** checks in `smoke.mjs` (`far`, `spaced`) run only in Chrome:
      they write settings through the service worker, which the Firefox setup can't reach.
      Their window heights are tuned to `fixture.html` and the popup's 70vh cap, so
      changing either can make them test a different branch. The scrolling fallback
      (popup capped to the roomier side) has no test.

### Known limitations that may be solvable
- [ ] Text inside `<input>`/`<textarea>` isn't looked up (see §5).
- [ ] Words split across block elements (paragraphs, table cells) aren't joined. This is
      deliberate to avoid false matches, but could be made configurable.
- [ ] Text in closed shadow roots and canvas-rendered editors (e.g. Google Docs) can't be
      read. Possible workaround: the selection-based lookup from §2.
- [ ] Ideographic description characters (⿰⿱…) are hidden because many fonts render them
      as boxes, so the component *layout* (left/right, top/bottom) is lost. Consider
      describing the layout in words ("left: 氵, right: 又").
- [ ] Popup placement edge cases (`position()` / `keepInView()` in `content/content.js`,
      listed in docs/features.md "Known limitations"):
      - A pinned popup growing with an AI answer is moved up by `keepInView()` and can
        cover the word. Could shrink it with `max-height` (scrolling) instead, or move it
        to the side with more room.
      - The beside-the-word fallback is bottom-aligned (`clampedTop`). Aligning it to the
        word's line, clamped to the window, would cover fewer nearby lines.
      - The last fallback (tiny window) covers the word. Could cap the height to the
        roomier side even under 120 px.
- [ ] **The hide delay doesn't start when the pointer leaves the word (hover trigger).**
      With *Hide delay* set to 0 ms, `Esc` closes the popup at once, but moving the
      pointer off the word doesn't: the popup stays open until the pointer stops moving.
      - **Cause.** In hover mode, `onMouseMove()` in `content/content.js` never calls
        `scheduleHide()` itself. `triggerHeld()` is always true there, so the
        `!rangeContains(current.range, …) → scheduleHide()` branch (which only modifier
        modes reach) is skipped. Every move instead restarts `hoverTimer`, a debounce of
        `settings.hoverDelay` (40 ms by default). Only when it fires does `lookupAt()` find
        no Han character under the pointer and call `scheduleHide()`. The time to close
        is therefore *until the pointer rests* + `hoverDelay` + `hideDelay`, and a pointer
        that keeps sweeping across the page keeps the popup open indefinitely. `hideDelay`
        only controls the last part, which is why setting it to 0 seems to do nothing.
      - **Paths that already behave correctly**, for comparison: `Esc` calls `hide()`
        synchronously. Modifier modes call `scheduleHide()` straight from `onMouseMove()`
        when the pointer is outside `current.range`. Leaving the popup (`mouseleave` on
        the host) and leaving the window (`onMouseOut()`) call it directly too.
      - **Related: landing on another Chinese word** never hides. `lookupAt()` sends an
        async `lookup` message and swaps the content when the reply arrives, so the old
        word stays shown for the debounce plus the round trip to the background. This is
        intended (no flicker between neighbouring words), but it's the same kind of delay.
      - **Possible fixes:**
        1. *Recommended.* In `onMouseMove()`, run the `rangeContains()` check for every
           trigger mode, before the debounce: if `current` exists and the pointer is
           outside `current.range` (and not over the host, which is already filtered out
           earlier), call `scheduleHide()`, then still start `hoverTimer` in hover mode so
           a new word can be looked up. A pending hide doesn't block the new word:
           `lookupAt()` calls `cancelHide()` before rendering it. Downside: with
           `hideDelay` at 0, gliding from one word straight onto the next makes the popup
           blink (hidden, then reshown after `hoverDelay` + lookup). At the default
           400 ms the new lookup normally lands first, so nothing changes visibly.
        2. Variant of 1 to avoid that blink: when the hide timer fires, check whether the
           pointer is now over a Han character (`caretAt(mouse.x, mouse.y)` +
           `HAN.test`). If it is, skip the hide and let the pending lookup replace the
           content. This costs a `caretPositionFromPoint` call per hide, which is fine
           since hides are rare.
        3. Only the debounce: make `hoverTimer` a throttle instead (fire at most every
           `hoverDelay` ms while moving, not only after the pointer rests). That bounds
           the delay to about `hoverDelay` + `hideDelay` even during continuous movement,
           but it changes when popups *open* too (more lookups mid-sweep), so it's a
           bigger behaviour change than 1.
        4. Docs only: say in the *Hide delay* tooltip (`options/options.html`) and in
           docs/features.md that the delay starts once the pointer rests off the word.
           That doesn't fix it, and the "so the pointer can reach the popup" reasoning
           behind the 400 ms default already assumes the timer starts on leaving.
      - **Check after fixing:** with `hideDelay` 0 and 400 ms, move off a word onto blank
        space, onto English text and onto the popup itself. At 400 ms the popup must stay
        when the pointer reaches it (`mouseenter` → `cancelHide()`). At 0 ms it's expected
        to close on the way unless the popup touches the word. Also move from one Chinese
        word straight onto the next (flicker?), try with a modifier trigger (unchanged),
        with a pinned popup (must not hide), and with the pointer dragging a selection
        (`e.buttons`, ignored today). A `smoke.mjs` case could assert the popup is gone
        within ~`hideDelay` + a margin while synthetic `mousemove`s keep coming.
- [ ] Speak buttons send only the characters, so entries with the same characters but
      different readings (行 *xíng* / *háng*, 了 *le* / *liǎo*) play the same audio and
      share one cached clip (see §3).

---

## 0. Shared prerequisites

These are needed by several features below.

- [ ] **Popup action bar.** Speak buttons (🔊 / `S`) and the ✨ AI prompt bar (`A`) exist.
      Still to add: ☆ favourite (`F`). Clicks are handled by delegation as in
      `shared/tts-client.js` / `shared/ai-client.js`.
- [x] **Hover context**: `collectSentence()` in `content/content.js` (scans to
      `。！？；!?` within the block, ~150 chars each way). Reuse it for favourites.
- [x] **Secrets storage**: `background/secrets.js` (encrypted, extension-origin
      IndexedDB, masked hints only). AI keys use `aiKey:<provider>`.
- [x] **IndexedDB helper**: `background/idb.js` (version 2 added `aiCache`). Add a
      `favorites` store by bumping `DB_VERSION` and extending `onupgradeneeded`.
- [x] **Optional host permissions**: requested for the provider's origin from the
      settings page when a key is saved or models are checked.
- [x] Settings page sections: *AI prompts*, *Text-to-speech*. Still to add: *Favourites*.
- [ ] Add `CHROMEWEBSTORE.md` (listing copy, permission justifications, privacy
      disclosures) before the first store submission, since the AI/TTS features send user
      text to third parties.

## 1. AI prompts (OpenAI-compatible APIs): ✅ implemented

Done as user-editable prompts, which replace the single fixed explanation planned here.
Small ✨ links at the bottom of the popup, five default prompts, OpenAI / DeepSeek / custom
providers with one key each, SSE streaming over a port, a safe Markdown renderer,
pinning, an IndexedDB answer cache keyed by a request hash, and error mapping. See
[docs/features.md](docs/features.md#ai-prompts-openai-compatible) and
[docs/architecture.md](docs/architecture.md#ai-prompt-flow).

Remaining:
- [ ] **Verify against the real APIs by hand**: an OpenAI key (default model
      `gpt-4.1-mini`, check it's still offered and update `AI_PROVIDERS` suggestions if
      not) and a DeepSeek key with `deepseek-chat` and `deepseek-reasoner` ("Thinking…"
      then the answer). Also check the host permission prompt on *Save key* (headless
      Chrome can't show it, so `tests/e2e/ai.mjs` stubs it) and a local Ollama server.
- [ ] **Verify in Firefox by hand**: streaming over the port from the event page,
      `optional_host_permissions` prompt, pinning. Firefox can't drive extension pages
      for the e2e test (see §3).
- [ ] Optional: "Auto mode" (run the first prompt for every popup). Off by default
      because it spends tokens on every hover.
- [ ] Optional: per-prompt model override (cheap model for examples, reasoning model
      for grammar).
- [ ] Optional: show token usage (`usage` is parsed but unused) and totals in settings;
      cache export.
- [ ] Optional: coalesce identical in-flight requests across tabs (clicking the same
      prompt twice in one popup is already ignored).
- [x] A follow-up question box under the answer (multi-turn), cached per transcript.
- [ ] Edited prompts live in the synced settings object (8 KB per item in
      `storage.sync`). If users hit the limit, move `aiPrompts` to its own sync key or
      to `storage.local`.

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
     - Unlike the hover popup, which lists every CC-CEDICT reading, this pinyin is chosen
       from context, so it has the polyphone problems the zh web app already solved
       (还 huán/hái, 得 de/dé/děi, 地 de/dì). Port `readWords` from
       `~/dev/zh/server/src/readings.ts`, its `READING_OVERRIDES` (`readingOverrides.ts`)
       and its test sentences (`readings.cases.ts`) instead of starting over. They depend
       on pinyin-pro, so check the bundle size, or have the LLM correct the readings
       along with the segmentation.
  3. Grammar points / sentence patterns, idioms, cultural notes
- Same provider, caching (`mode = "sentence"`) and streaming as §1. Limit selection
  length (default 500 chars) with a warning above it.
- Follow-up question box, as in the popup (see "AI prompt flow" in
  docs/architecture.md for how threads are cached).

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
- [x] **Polyphone readings: won't fix, documented** in "Known limitations" in
      docs/features.md. The speak buttons send `entry.simp` only, so Soniox decides how
      免, 行, 了, 长 … are read. Checked in December 2026:
      - `tts-rt-v2` accepts no pronunciation hint (no pinyin, phoneme, SSML or lexicon
        field; inline tags only control delivery).
      - Sending pinyin (`wèn`, `wen4`) or bopomofo (`ㄨㄣˋ`) as the text gave unreliable
        audio.
      - Adding the pinyin to the cache key alone would only store identical clips twice.
      - Not tried: swapping in an unambiguous homophone (免 *wèn* → 问) for the less
        common readings.
- [ ] **Speak words and phrases, not lone characters.** A polyphone is mostly misread
      when it is sent on its own. Inside a word or phrase the voice has context
      (银行 *yínháng* vs 行走 *xíngzǒu*). Steer text-to-speech towards words and phrases:
      - Remove the per-character speak buttons in the breakdown, or limit them to
        characters with a single reading.
      - When the hovered match is a single character, prefer speaking a longer
        dictionary match or the surrounding phrase from the page (e.g. for `S`).
      - Add the planned "Read sentence" button (above), which always has context.
      - For a single-character entry with several readings, show its speak button only
        on the first (most common) reading, or label the audio "reading chosen by the
        voice".

## 3b. Bopomofo pronunciation guide: implemented, awaiting user testing

Done: an explanation of each of the 37 bopomofo sounds in the hovered word (deduplicated,
in order), shown as a button that opens a guide view in the popup, or as a section of
collapsed cards. See
[docs/features.md](docs/features.md#bopomofo-pronunciation-guide). The texts are in
`extension/shared/bopomofo.js`.

Remaining:
- [ ] **User testing and validation** of the explanations (accuracy, wording, length) and
      of which display (button, section) works better as the default.
- [ ] **Audio for each sound**: a speak button on each card, like the existing ones,
      playing a **curated, hardcoded set of recordings** shipped with the extension rather
      than clips synthesised on demand. Soniox can't produce these accurately: it already
      mangles lone syllables (see §3), and a bopomofo sound isn't a full syllable (ㄅ
      alone has no vowel), so there's nothing correct for it to read. Decide how to record
      them (a native speaker, or a vetted open-licence set; check the licence), the format
      and size (37 short clips, e.g. Opus/MP3), and how to play them: through the
      existing player (`background/player.js`, so page CSPs don't block it) with the clip
      loaded from the extension package instead of the Soniox cache. Unlike Soniox speech,
      they should work without an API key. For consonants, decide whether to record the
      sound alone, with a neutral vowel (ㄅ as "bo", the traditional way bopomofo is
      taught), or both. The places are marked with TODOs in `shared/bopomofo.js` and
      `soundCard()` in `shared/render.js`.
- [ ] Optional: a full chart of all 37 sounds (e.g. in Settings),
      not only the ones in the hovered word.

## 4. Favourites

- ☆ button / `F` key toggles a favourite for the current entry (identified by
  `trad|simp|pinyin`). The star shows filled when the entry is already saved.
- Stored in IndexedDB `favorites`: `{ id, trad, simp, pinyin, defs, addedAt, url, title,
  context sentence, tags[], note, aiExplanation? }`.
- **Favourites page** (`favorites/favorites.html`, linked from Settings): search,
  filter by tag/HSK/date, sort, edit note/tags, delete, open source URL, play TTS.
- Export: CSV, Anki-ready TSV (front: hanzi; back: pinyin + defs + context), JSON backup.
  Import from JSON.
- Optional: sync a compact list (ids only) via `storage.sync`, within quota limits.
- Optional: highlight favourited words on pages.

## 5. Smaller improvements

- [ ] Look up text in `<input>`/`<textarea>` (mirror-div technique to map pointer → offset).
- [ ] Stroke-order animation using Make Me a Hanzi `graphics.txt` (Arphic license, ~30 MB:
      load lazily or per character).
- [ ] Cantonese (jyutping) readings: CC-Canto / Unihan `kCantonese`.
- [ ] Freeze popup with a key so the pointer can move without changing the word; `N`/`B` to
      step to the next/previous word on the page.
- [ ] Per-site settings overrides (not just on/off).
- [ ] Localised UI (`_locales/`).
- [ ] Dictionary update without a new release (download a newer CC-CEDICT into IndexedDB).
