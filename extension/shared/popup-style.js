// Stylesheet for the dictionary popup, kept as a string so it can be injected into the
// in-page shadow root without exposing web_accessible_resources. Exposes globalThis.ZhPopupCSS.
globalThis.ZhPopupCSS = `
.zh-popup {
  --bg: #fffdf8;
  --fg: #1f1d1a;
  --muted: #6f6a62;
  --line: #e6e0d4;
  --accent: #b3261e;
  --diff-bg: #fde7c7;
  --badge-bg: #efe9dd;
  --tone1: #d7263d;
  --tone2: #e08a00;
  --tone3: #2e9e44;
  --tone4: #1f6fd1;
  --tone5: #8a8580;
  --shadow: 0 10px 30px rgb(0 0 0 / 0.18), 0 2px 6px rgb(0 0 0 / 0.12);
  --cjk: "Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --cjk-tc: "Noto Sans CJK TC", "Source Han Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif;

  all: initial;
  display: block;
  box-sizing: border-box;
  max-width: var(--max-width, 440px);
  min-width: 220px;
  max-height: min(70vh, 640px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 10px 12px;
  background: var(--bg);
  color: var(--fg);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: var(--shadow);
  font: var(--font-size, 14px)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  text-align: left;
  color-scheme: light;
}
.zh-popup * { box-sizing: border-box; }
.zh-popup.list { max-width: none; max-height: none; box-shadow: none; border: 0; padding: 0; background: transparent; }

@media (prefers-color-scheme: dark) {
  .zh-popup[data-theme="auto"] {
    --bg: #23211e; --fg: #ece7de; --muted: #a39d93; --line: #3b3833; --accent: #ff8a80;
    --diff-bg: #5a4320; --badge-bg: #34312c;
    --tone1: #ff6b7a; --tone2: #ffb347; --tone3: #6ad37f; --tone4: #6fb1ff; --tone5: #a39d93;
    color-scheme: dark;
  }
}
.zh-popup[data-theme="dark"] {
  --bg: #23211e; --fg: #ece7de; --muted: #a39d93; --line: #3b3833; --accent: #ff8a80;
  --diff-bg: #5a4320; --badge-bg: #34312c;
  --tone1: #ff6b7a; --tone2: #ffb347; --tone3: #6ad37f; --tone4: #6fb1ff; --tone5: #a39d93;
  color-scheme: dark;
}

[lang="zh"], [lang="zh-Hans"] { font-family: var(--cjk); }
[lang="zh-Hant"] { font-family: var(--cjk-tc); }

.entry { padding: 4px 0 6px; }
.entry + .entry { border-top: 1px dashed var(--line); padding-top: 8px; }
.entry-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.hw { font-size: calc(var(--font-size, 14px) * var(--hanzi-scale, 1.8)); line-height: 1.15; white-space: nowrap; }
.hw.small { font-size: calc(var(--font-size, 14px) * 1.25); }
.hw .sep { color: var(--line); margin: 0 2px; font-family: var(--cjk); }
.hw .same { color: var(--muted); }
.hw .diff { background: var(--diff-bg); border-radius: 3px; }
.hw .trad { font-family: var(--cjk-tc); }
.hw .simp { font-family: var(--cjk); }

.pinyin { font-size: calc(var(--font-size, 14px) * 1.1); font-weight: 500; }
.pinyin.inline { font-size: inherit; font-weight: inherit; }
.pinyin.zhuyin { font-family: var(--cjk-tc); }
.pinyin-pair { display: inline-flex; flex-direction: column; line-height: 1.2; }
.pinyin-pair .zhuyin { font-size: 0.9em; color: var(--muted); }
.tone1 { color: var(--tone1); }
.tone2 { color: var(--tone2); }
.tone3 { color: var(--tone3); }
.tone4 { color: var(--tone4); }
.tone5 { color: var(--tone5); }

.badges { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.badge {
  font-size: 0.75em; padding: 1px 6px; border-radius: 999px; background: var(--badge-bg);
  color: var(--muted); white-space: nowrap;
}
.badge.hsk { color: var(--fg); font-weight: 600; }
.badge.hsk1, .badge.hsk2 { background: #d9f2dd; color: #1d5e2a; }
.badge.hsk3, .badge.hsk4 { background: #dbe9fb; color: #194c8a; }
.badge.hsk5, .badge.hsk6 { background: #f8e4c8; color: #7a4a0c; }
.badge.hsk7 { background: #f6d6d6; color: #7d1f1f; }

.defs { margin: 4px 0 0; padding-left: 1.4em; }
.defs li { margin: 1px 0; }
.defs li.more, .more { list-style: none; color: var(--muted); font-size: 0.85em; }
.defs-inline { margin-top: 3px; }
.entry.compact { padding: 3px 0; }
.entry.compact .defs-inline { color: var(--muted); }
.ref { font-family: var(--cjk); }

.classifiers { margin-top: 4px; font-size: 0.92em; }
.label {
  display: inline-block; margin-right: 6px; font-size: 0.72em; letter-spacing: 0.04em;
  text-transform: uppercase; color: var(--muted); font-weight: 600;
}

section.chars, section.subwords { margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--line); }
.section-title {
  font-size: 0.72em; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted);
  font-weight: 700; margin-bottom: 4px;
}
.char { display: flex; gap: 10px; padding: 4px 0; }
.char + .char { border-top: 1px dashed var(--line); }
.glyphs { display: flex; align-items: center; gap: 2px; min-width: 2.6em; }
.glyph { font-size: calc(var(--font-size, 14px) * 2); line-height: 1.1; }
.glyph.trad { font-family: var(--cjk-tc); }
.glyph-arrow { color: var(--muted); font-size: 0.8em; }
.char-body { flex: 1; min-width: 0; font-size: 0.92em; }
.reading-defs { color: var(--fg); }
.facts { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 2px; }
.fact { white-space: nowrap; }
.etym, .unihan { margin-top: 2px; color: var(--muted); }
.empty { color: var(--muted); padding: 4px; }

.speak {
  all: unset;
  display: inline-grid;
  place-items: center;
  width: 1.7em;
  height: 1.7em;
  border-radius: 50%;
  color: var(--muted);
  cursor: pointer;
  align-self: center;
}
.speak svg { width: 1.15em; height: 1.15em; fill: currentColor; }
.speak.small { width: 1.4em; height: 1.4em; font-size: 0.85em; }
.speak:hover, .speak:focus-visible { color: var(--accent); background: var(--badge-bg); }
.speak:focus-visible { outline: 2px solid var(--accent); }
.speak[data-state="busy"] { color: var(--accent); animation: zh-pulse 0.9s ease-in-out infinite; }
.speak[data-state="error"] { color: var(--accent); }
@keyframes zh-pulse { 50% { opacity: 0.35; } }

.tts-error {
  margin: 0 0 8px;
  padding: 6px 8px;
  border-radius: 6px;
  border-left: 3px solid var(--accent);
  background: var(--badge-bg);
  font-size: 0.85em;
  overflow-wrap: anywhere;
}
`;
