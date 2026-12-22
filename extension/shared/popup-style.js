// Stylesheet for the dictionary popup, kept as a string so it can be injected into the
// in-page shadow root without exposing web_accessible_resources. Exposes globalThis.ZhPopupCSS
// and globalThis.ZhThemes (id + label of each colour theme, for the options page).
(() => {
  // Colour themes, listed in this order on the options page. A theme's colours fill the
  // tokens used by the stylesheet; any token it leaves out comes from LIGHT or DARK,
  // whichever matches its scheme. 'auto' (Match system) switches between LIGHT and DARK.
  // To add a theme, add an entry to THEMES. 'shadow-color' tints the popup shadow, whose
  // size is the popupShadow setting. Light themes use their ink, so the shadow shows on
  // light pages; dark themes use their text or accent colour, so it shows as a glow on
  // dark pages. On a page of the opposite brightness the popup stands out anyway.
  // 'pinned' colours the border of a pinned popup and defaults to 'accent'. Set it when
  // 'accent' is the same as, or too close to, 'border'.
  const LIGHT = {
    'bg': '#fffdf8', 'fg': '#1f1d1a', 'muted': '#6f6a62', 'line': '#e6e0d4', 'border': '#e6e0d4', 'scrollbar': '#948e84',
    'shadow-color': '#000000',
    'accent': '#b3261e', 'diff-line': '#2a8a8a', 'badge-bg': '#efe9dd', 'ai': '#7b4fd6', 'ai-bg': '#f7f3fd',
    'tone1': '#d7263d', 'tone2': '#e08a00', 'tone3': '#2e9e44', 'tone4': '#1f6fd1', 'tone5': '#8a8580',
    'hsk-low-bg': '#d9f2dd', 'hsk-low-fg': '#1d5e2a', 'hsk-mid-bg': '#dbe9fb', 'hsk-mid-fg': '#194c8a',
    'hsk-high-bg': '#f8e4c8', 'hsk-high-fg': '#7a4a0c', 'hsk-adv-bg': '#f6d6d6', 'hsk-adv-fg': '#7d1f1f',
  };
  const DARK = {
    'bg': '#23211e', 'fg': '#ece7de', 'muted': '#a39d93', 'line': '#3b3833', 'border': '#3b3833', 'scrollbar': '#726d64',
    'shadow-color': '#ece7de',
    'accent': '#ff8a80', 'diff-line': '#5cc4c4', 'badge-bg': '#34312c', 'ai': '#b79cff', 'ai-bg': '#2a2632',
    'tone1': '#ff6b7a', 'tone2': '#ffb347', 'tone3': '#6ad37f', 'tone4': '#6fb1ff', 'tone5': '#a39d93',
    'hsk-low-bg': '#1f3d27', 'hsk-low-fg': '#9be3ab', 'hsk-mid-bg': '#1d3350', 'hsk-mid-fg': '#a9cdf7',
    'hsk-high-bg': '#4a3416', 'hsk-high-fg': '#f5c98a', 'hsk-adv-bg': '#4d2222', 'hsk-adv-fg': '#f3a9a9',
  };
  const THEMES = [
    { id: 'light', label: 'Light', scheme: 'light', colors: LIGHT },
    { id: 'dark', label: 'Dark', scheme: 'dark', colors: DARK },
    {
      id: 'sepia', label: 'Sepia', scheme: 'light',
      colors: {
        'bg': '#f4ecd8', 'fg': '#3b2f1e', 'muted': '#76674f', 'line': '#ddd0b3', 'border': '#c9b68f', 'scrollbar': '#8c7c62',
        'shadow-color': '#3b2f1e',
        'accent': '#a4471d', 'diff-line': '#2f7a6e', 'badge-bg': '#e8dcc0', 'ai': '#6d4bb3', 'ai-bg': '#ede3d6',
        'tone1': '#c0392b', 'tone2': '#b06d00', 'tone3': '#2e7d32', 'tone4': '#1f5fa8', 'tone5': '#857860',
      },
    },
    {
      id: 'slate', label: 'Slate (blue-grey)', scheme: 'dark',
      colors: {
        'bg': '#2b3442', 'fg': '#e3e8ef', 'muted': '#a3aebd', 'line': '#3e4a5b', 'border': '#5a6a80', 'scrollbar': '#74839a',
        'shadow-color': '#e3e8ef',
        'accent': '#ff9e7a', 'diff-line': '#6fd0c4', 'badge-bg': '#36414f', 'ai': '#b9a4ff', 'ai-bg': '#333a52',
        'tone1': '#ff7a85', 'tone2': '#ffc163', 'tone3': '#7ddc8f', 'tone4': '#7ab8ff', 'tone5': '#a3aebd',
      },
    },
    {
      id: 'forest', label: 'Forest (dark green)', scheme: 'dark',
      colors: {
        'bg': '#1e2b24', 'fg': '#e4ede6', 'muted': '#9db0a3', 'line': '#34473b', 'border': '#4f6b5a', 'scrollbar': '#668071',
        'shadow-color': '#e4ede6',
        'accent': '#ffab76', 'diff-line': '#7fd6c8', 'badge-bg': '#2a3b31', 'ai': '#c3a8ff', 'ai-bg': '#2b3333',
        'tone1': '#ff7b84', 'tone2': '#ffc061', 'tone3': '#9be07a', 'tone4': '#7cbcff', 'tone5': '#9db0a3',
      },
    },
    {
      id: 'macaron', label: 'Midnight Macaron (pastel dark)', scheme: 'dark',
      colors: {
        'bg': '#1c1b26', 'fg': '#e8e4f2', 'muted': '#a49fb8', 'line': '#33313f', 'border': '#4a465c', 'scrollbar': '#6e6888',
        'shadow-color': '#f5a8c8',
        'accent': '#f5a8c8', 'diff-line': '#9fe0d8', 'badge-bg': '#2a2836', 'ai': '#c9b6ff', 'ai-bg': '#262338',
        'tone1': '#ff9eae', 'tone2': '#ffd59e', 'tone3': '#b4e8a8', 'tone4': '#a8cdff', 'tone5': '#a49fb8',
        'hsk-low-bg': '#243329', 'hsk-low-fg': '#bfeac8', 'hsk-mid-bg': '#232c42', 'hsk-mid-fg': '#c2d8fb',
        'hsk-high-bg': '#3d3122', 'hsk-high-fg': '#f8d9ae', 'hsk-adv-bg': '#3e2430', 'hsk-adv-fg': '#f7bccd',
      },
    },
    {
      id: 'rain', label: 'Digital Rain (retro green)', scheme: 'dark',
      colors: {
        'bg': '#020a04', 'fg': '#8cf5a2', 'muted': '#4cbb68', 'line': '#0f3d1c', 'border': '#00c83a', 'scrollbar': '#1f8a3e',
        'shadow-color': '#00ff41', 'pinned': '#ffb000',
        'accent': '#00ff41', 'diff-line': '#6dffb0', 'badge-bg': '#062b12', 'ai': '#5ef2ff', 'ai-bg': '#031a1c',
        'tone1': '#ff5f6d', 'tone2': '#ffb000', 'tone3': '#39ff14', 'tone4': '#00d8ff', 'tone5': '#4cbb68',
        'hsk-low-bg': '#0b3318', 'hsk-low-fg': '#7dff9c', 'hsk-mid-bg': '#06292e', 'hsk-mid-fg': '#6ff3ff',
        'hsk-high-bg': '#2e2606', 'hsk-high-fg': '#ffcf4d', 'hsk-adv-bg': '#33100f', 'hsk-adv-fg': '#ff7f7f',
      },
    },
    {
      id: 'studio', label: 'Studio Grey (DAW-style)', scheme: 'dark',
      colors: {
        'bg': '#363636', 'fg': '#dcdcdc', 'muted': '#9c9c9c', 'line': '#242424', 'border': '#1a1a1a', 'scrollbar': '#6e6e6e',
        'shadow-color': '#dcdcdc',
        'accent': '#ffa142', 'diff-line': '#5fd0e8', 'badge-bg': '#262626', 'ai': '#a8a0f5', 'ai-bg': '#2c2c2c',
        'tone1': '#ff6b6b', 'tone2': '#ffb84d', 'tone3': '#a3e05c', 'tone4': '#5fc1f0', 'tone5': '#9c9c9c',
        'hsk-low-bg': '#2c3a24', 'hsk-low-fg': '#bfe89b', 'hsk-mid-bg': '#223741', 'hsk-mid-fg': '#a6def0',
        'hsk-high-bg': '#46361f', 'hsk-high-fg': '#ffcf8f', 'hsk-adv-bg': '#482828', 'hsk-adv-fg': '#ffadad',
      },
    },
    {
      id: 'contrast', label: 'High contrast', scheme: 'dark',
      colors: {
        'bg': '#000000', 'fg': '#ffffff', 'muted': '#c4c4c4', 'line': '#4a4a4a', 'border': '#ffd400', 'scrollbar': '#ffd400',
        'shadow-color': '#ffd400', 'pinned': '#00e5ff',
        'accent': '#ffd400', 'diff-line': '#00e5ff', 'badge-bg': '#1f1f1f', 'ai': '#d0a8ff', 'ai-bg': '#1a1226',
        'tone1': '#ff5c6c', 'tone2': '#ffb000', 'tone3': '#4cff7a', 'tone4': '#4db2ff', 'tone5': '#bdbdbd',
      },
    },
  ];

  const tokens = (colors, scheme) => Object.entries({ ...(scheme === 'dark' ? DARK : LIGHT), ...colors })
    .map(([name, value]) => `--${name}: ${value};`).join(' ');
  const themeRules = THEMES.map((t) =>
    `.zh-popup[data-theme="${t.id}"] { ${tokens(t.colors, t.scheme)} color-scheme: ${t.scheme}; }`).join('\n');

  globalThis.ZhThemes = THEMES.map(({ id, label }) => ({ id, label }));

  globalThis.ZhPopupCSS = `
.zh-popup {
  ${tokens(LIGHT, 'light')}
  --shadow: 0 10px 30px color-mix(in srgb, var(--shadow-color) 18%, transparent),
    0 2px 6px color-mix(in srgb, var(--shadow-color) 12%, transparent);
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
  scrollbar-color: var(--scrollbar) transparent;
  padding: 16px 18px;
  background: var(--bg);
  color: var(--fg);
  border: 1px solid var(--border);
  border-radius: 10px;
  box-shadow: var(--shadow);
  font: var(--font-size, 14px)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  text-align: left;
  color-scheme: light;
}
.zh-popup * { box-sizing: border-box; }
.zh-popup.translucent {
  background: color-mix(in srgb, var(--bg) var(--bg-opacity, 80%), transparent);
  backdrop-filter: blur(var(--blur, 12px)) saturate(1.4);
}
.zh-popup.square { border-radius: 0; }
.zh-popup.shadow-small {
  --shadow: 0 3px 10px color-mix(in srgb, var(--shadow-color) 14%, transparent),
    0 1px 3px color-mix(in srgb, var(--shadow-color) 10%, transparent);
}
.zh-popup.shadow-none { --shadow: none; }
.zh-popup.translucent .ai-answer { background: color-mix(in srgb, var(--ai-bg) var(--bg-opacity, 80%), transparent); }

${themeRules}
@media (prefers-color-scheme: dark) {
  .zh-popup[data-theme="auto"] { ${tokens(DARK, 'dark')} color-scheme: dark; }
}

[lang="zh"], [lang="zh-Hans"] { font-family: var(--cjk); }
[lang="zh-Hant"] { font-family: var(--cjk-tc); }

.entry { padding: 2px 0 8px; }
.entry + .entry { border-top: 1px dashed var(--line); margin-top: 6px; padding-top: 12px; }
.entry-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.reading-line { display: inline-flex; align-items: center; gap: 4px; }
.hw { font-size: calc(var(--font-size, 14px) * var(--hanzi-scale, 1.8)); line-height: 1.15; white-space: nowrap; }
.hw.small { font-size: calc(var(--font-size, 14px) * 1.25); }
.hw .sep { color: var(--line); margin: 0 2px; font-family: var(--cjk); }
.hw .diff { text-decoration: underline dotted var(--diff-line) 2px; text-underline-offset: 0.18em; }
.hw .trad { font-family: var(--cjk-tc); }
.hw .simp { font-family: var(--cjk); }

.pinyin { font-size: calc(var(--font-size, 14px) * 1.1); font-weight: 500; }
.pinyin.inline { font-size: inherit; font-weight: inherit; }
.pinyin.zhuyin { font-family: var(--cjk-tc); }
.pinyin-pair { display: inline-flex; flex-direction: column; line-height: 1.2; }
.pinyin-pair .zhuyin { font-size: 0.9em; color: var(--muted); }
.pinyin-pair.inline { flex-direction: row; align-items: baseline; gap: 0.6em; line-height: inherit; }
.tone1 { color: var(--tone1); }
.tone2 { color: var(--tone2); }
.tone3 { color: var(--tone3); }
.tone4 { color: var(--tone4); }
.tone5 { color: var(--tone5); }

.badges { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; }
.entry.compact .badges { margin-top: 4px; }
.badge {
  font-size: 0.75em; padding: 1px 6px; border-radius: 999px; background: var(--badge-bg);
  color: var(--muted); white-space: nowrap;
}
.badge.hsk { color: var(--fg); font-weight: 600; }
.badge.hsk1, .badge.hsk2 { background: var(--hsk-low-bg); color: var(--hsk-low-fg); }
.badge.hsk3, .badge.hsk4 { background: var(--hsk-mid-bg); color: var(--hsk-mid-fg); }
.badge.hsk5, .badge.hsk6 { background: var(--hsk-high-bg); color: var(--hsk-high-fg); }
.badge.hsk7 { background: var(--hsk-adv-bg); color: var(--hsk-adv-fg); }

.defs { margin: 10px 0 0; padding-left: 1.4em; }
.defs li { margin: 4px 0; }
.defs li.more, .more { list-style: none; color: var(--muted); font-size: 0.85em; }
.defs-inline { margin-top: 8px; }
.entry.compact { padding: 6px 0; }
.entry.compact .defs-inline { margin-top: 4px; }
.entry.compact .defs-inline { color: var(--muted); }
.ref { font-family: var(--cjk); }

.classifiers { margin-top: 8px; font-size: 0.92em; }
.label {
  display: inline-block; margin-right: 6px; font-size: 0.72em; letter-spacing: 0.04em;
  text-transform: uppercase; color: var(--muted); font-weight: 600;
}

section.chars, section.subwords { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
.section-title {
  font-size: 0.72em; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted);
  font-weight: 700; margin-bottom: 8px;
}
.char { display: flex; gap: 12px; padding: 8px 0; }
.char + .char { border-top: 1px dashed var(--line); }
.glyphs { display: flex; align-items: center; gap: 2px; min-width: 2.6em; }
.glyph { font-size: calc(var(--font-size, 14px) * 2); line-height: 1.1; }
.glyph.trad { font-family: var(--cjk-tc); }
.glyph-arrow { color: var(--muted); font-size: 0.8em; }
.char-body { flex: 1; min-width: 0; font-size: 0.92em; }
.reading-defs { color: var(--fg); }
.facts { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-top: 4px; }
.fact { white-space: nowrap; }
.etym, .unihan { margin-top: 4px; color: var(--muted); }
.reading + .reading { margin-top: 2px; }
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

/* --- Bopomofo pronunciation guide --- */
.guide-open {
  all: unset; display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 100%;
  margin-top: 10px; padding: 5px 10px; border: 1px solid var(--line); border-radius: 8px;
  font-size: 0.85em; color: var(--muted); cursor: pointer;
}
.guide-open:hover, .guide-open:focus-visible { color: var(--fg); background: var(--badge-bg); }
.guide-open:focus-visible { outline: 2px solid var(--accent); }
.guide-label { font-weight: 600; }
.guide-syms { flex: 1; color: var(--fg); font-size: 1.1em; letter-spacing: 0.08em; overflow-wrap: anywhere; }
.guide-arrow { font-size: 1.3em; line-height: 1; }
.guide-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.guide-back {
  all: unset; display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px 2px 8px;
  border: 1px solid var(--line); border-radius: 999px; font-size: 0.85em; color: var(--muted); cursor: pointer;
}
.guide-back span { font-size: 1.3em; line-height: 1; }
.guide-back:hover, .guide-back:focus-visible { color: var(--fg); background: var(--badge-bg); }
.guide-back:focus-visible { outline: 2px solid var(--accent); }
.guide-title { font-size: 0.72em; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.guide-intro { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin: 0; }
.guide-word { font-size: calc(var(--font-size, 14px) * 1.5); line-height: 1.2; }
.guide-note { margin: 6px 0 4px; font-size: 0.82em; color: var(--muted); }
section.sounds { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
.sound { border-top: 1px dashed var(--line); }
section.sounds .section-title + .sound { border-top: 0; }
.sound > summary {
  display: flex; align-items: baseline; gap: 10px; padding: 6px 0; cursor: pointer; list-style: none;
}
.sound > summary::-webkit-details-marker { display: none; }
.sound > summary::after {
  content: "›"; align-self: center; margin-left: auto; padding: 0 4px; font-size: 1.4em; line-height: 1;
  color: var(--muted); transition: transform 0.15s ease;
}
.sound[open] > summary::after { transform: rotate(90deg); }
.sound > summary:hover .sound-hint { color: var(--fg); }
.sound > summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
.sound-sym { font-size: calc(var(--font-size, 14px) * 1.6); line-height: 1.1; min-width: 1.2em; color: var(--accent); }
.sound-pinyin { font-weight: 600; min-width: 2.5em; white-space: nowrap; }
.sound-hint { color: var(--muted); font-size: 0.9em; }
.sound-body { padding: 0 0 10px; font-size: 0.92em; }
.sound-body .badges { margin-top: 0; }
.badge.aspirated { background: var(--hsk-high-bg); color: var(--hsk-high-fg); }
.badge.unaspirated { background: var(--hsk-mid-bg); color: var(--hsk-mid-fg); }
.badge.ipa { font-family: "Charis SIL", "Doulos SIL", "Gentium Plus", "Noto Serif", serif; }
.sound-facts { display: grid; grid-template-columns: max-content 1fr; gap: 6px 12px; margin: 10px 0 0; }
.sound-facts dt {
  font-size: 0.72em; letter-spacing: 0.04em; text-transform: uppercase; color: var(--muted);
  font-weight: 600; padding-top: 0.25em;
}
.sound-facts dd { margin: 0; min-width: 0; }
.sound-facts ul { margin: 0; padding-left: 1.1em; }
.sound-facts li + li { margin-top: 3px; }
.sound-ref { font-weight: 600; color: var(--accent); }
.sound-example { font-size: 1.2em; margin-right: 4px; }

/* --- Search links --- */
.search-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin: 14px -4px 0; padding-top: 10px;
  border-top: 1px solid var(--line); font-size: 0.78em; color: var(--muted);
}
.search-bar + .ai-bar { margin-top: 4px; padding-top: 0; border-top: 0; }
.magnifier {
  width: 1.15em; height: 1.15em; margin: 0 2px 0 5px; flex: none;
  fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round;
}
.search-link {
  padding: 1px 6px; border-radius: 999px; color: var(--muted); white-space: nowrap;
  text-decoration: none; cursor: pointer;
}
.search-link:hover, .search-link:focus-visible { color: var(--fg); background: var(--badge-bg); }
.search-link:focus-visible { outline: 2px solid var(--accent); }
.search-sep { opacity: 0.6; }

/* --- AI prompts --- */
.zh-popup.pinned { border-color: var(--pinned, var(--accent)); }
.sparkle { width: 1em; height: 1em; fill: currentColor; flex: none; }

.ai-bar {
  display: flex; flex-wrap: wrap; gap: 2px 4px; margin: 14px -4px 0; padding-top: 10px;
  border-top: 1px solid var(--line); font-size: 0.78em;
}
.ai-prompt {
  all: unset; display: inline-flex; align-items: center; gap: 3px; padding: 1px 6px 1px 4px;
  border-radius: 999px; color: var(--muted); cursor: pointer; white-space: nowrap;
}
.ai-prompt .sparkle { width: 1.25em; height: 1.25em; color: var(--ai); opacity: 0.8; transition: transform 0.2s ease; }
.ai-prompt:hover, .ai-prompt:focus-visible, .ai-prompt[aria-pressed="true"] { color: var(--fg); background: var(--badge-bg); }
.ai-prompt:hover .sparkle { opacity: 1; transform: rotate(18deg) scale(1.15); }
.ai-prompt[aria-pressed="true"] .sparkle { opacity: 1; }
.ai-prompt:focus-visible { outline: 2px solid var(--ai); }
.ai-prompt:disabled { cursor: default; }
.ai-prompt:disabled:not([aria-pressed="true"]) { opacity: 0.45; color: var(--muted); background: none; }
.ai-prompt:disabled .sparkle { transform: none; }

.ai-answer {
  margin-top: 10px; padding: 10px 14px 14px; border-radius: 10px; background: var(--ai-bg);
  border: 1px solid var(--line); font-size: 0.95em;
}
.ai-head { display: flex; align-items: center; gap: 6px; padding-bottom: 8px; font-size: 0.8em; color: var(--muted); }
.ai-head .sparkle { color: var(--ai); }
.ai-title { font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--fg); }
.ai-spacer { flex: 1; }
.ai-turn + .ai-turn { margin-top: 16px; padding-top: 4px; border-top: 1px dashed var(--line); }
.ai-meta { margin-top: 10px; font-size: 0.8em; color: var(--muted); text-align: right; }
.ai-link, .ai-close { all: unset; cursor: pointer; color: var(--muted); }
.ai-link { text-decoration: underline; text-underline-offset: 2px; }
.ai-link:hover, .ai-close:hover, .ai-link:focus-visible, .ai-close:focus-visible { color: var(--accent); }
.ai-close { font-size: 1.5em; line-height: 1; padding: 0 2px; }
/* Loading: three dots rising in turn beside text with a light sweeping across it. */
.ai-status { display: flex; align-items: center; gap: 10px; margin-top: 12px; padding: 2px 0; }
.ai-dots { display: inline-flex; gap: 4px; }
.ai-dots i {
  width: 6px; height: 6px; border-radius: 50%;
  background: linear-gradient(135deg, var(--ai), var(--accent));
  animation: zh-ai-dot 1.2s ease-in-out infinite;
}
.ai-dots i:nth-child(2) { animation-delay: 0.15s; }
.ai-dots i:nth-child(3) { animation-delay: 0.3s; }
.ai-shimmer {
  font-weight: 600; letter-spacing: 0.02em; color: var(--muted);
  background: linear-gradient(90deg, var(--muted) 35%, var(--ai) 50%, var(--muted) 65%) 0 0 / 250% 100%;
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
  animation: zh-ai-shimmer 1.8s linear infinite;
}
@keyframes zh-ai-dot {
  0%, 60%, 100% { transform: translateY(0) scale(0.8); opacity: 0.45; }
  30% { transform: translateY(-4px) scale(1); opacity: 1; }
}
@keyframes zh-ai-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
@media (prefers-reduced-motion: reduce) {
  .ai-dots i, .ai-shimmer { animation-duration: 3s; }
}
.ai-note { margin-top: 12px; font-size: 0.85em; color: var(--muted); font-style: italic; }
.ai-error { margin: 12px 0 0; }
.ai-question { margin-top: 8px; font-size: 0.9em; color: var(--muted); font-style: italic; white-space: pre-wrap; overflow-wrap: anywhere; }
.ai-context { margin-top: 10px; font-size: 0.9em; line-height: 1.6; color: var(--muted); overflow-wrap: anywhere; }
.ai-context b { color: var(--fg); }
.ai-sentence { margin: 10px 0 0; padding: 4px 0 4px 12px; border-left: 3px solid var(--line); max-height: 7em; overflow: auto; }
.ai-input {
  all: unset; display: block; box-sizing: border-box; width: 100%; min-height: 3.4em; margin-top: 14px; padding: 8px 10px;
  border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--fg);
  font: inherit; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto; resize: vertical; cursor: text;
}
.ai-input::placeholder { color: var(--muted); }
.ai-input:focus { border-color: var(--ai); }
.ai-compose-foot { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 0.8em; color: var(--muted); }
.ai-hint { flex: 1; }
.ai-follow { display: flex; align-items: center; gap: 8px; margin-top: 14px; padding-top: 14px; border-top: 1px dashed var(--line); }
.ai-follow .ai-input { flex: 1; min-height: 0; margin: 0; padding: 5px 10px; }
.ai-follow .ai-send { padding: 4px 12px; }
.ai-send {
  all: unset; padding: 2px 12px; border-radius: 999px; background: var(--ai); color: var(--bg);
  font-weight: 600; cursor: pointer;
}
.ai-send:focus-visible { outline: 2px solid var(--ai); outline-offset: 2px; }
.ai-send:disabled { opacity: 0.45; cursor: default; }
.ai-body.streaming > :last-child::after {
  content: ""; display: inline-block; width: 0.45em; height: 1em; margin-left: 2px; vertical-align: -0.12em;
  background: var(--ai); animation: zh-pulse 0.9s ease-in-out infinite;
}

.md { overflow-wrap: anywhere; line-height: 1.6; }
.md > :first-child { margin-top: 10px; }
.md > :last-child { margin-bottom: 0; }
.md p, .md ul, .md ol, .md blockquote, .md pre, .md table { margin: 12px 0; }
.md h1, .md h2, .md h3, .md h4, .md h5, .md h6 { margin: 20px 0 8px; line-height: 1.3; font-weight: 700; }
.md :is(h1, h2, h3, h4, h5, h6) + * { margin-top: 0; }
.md h1 { font-size: 1.2em; }
.md h2 { font-size: 1.1em; }
.md h3 { font-size: 1em; }
.md h4, .md h5, .md h6 { font-size: 0.9em; color: var(--muted); }
.md ul, .md ol { padding-left: 1.5em; }
.md li { margin: 6px 0; padding-left: 2px; }
.md li > ul, .md li > ol { margin: 6px 0; }
.md strong { font-weight: 700; }
.md em { font-style: italic; }
.md del { text-decoration: line-through; }
.md a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
.md code {
  font: 0.9em/1.3 ui-monospace, "SF Mono", Menlo, Consolas, monospace; padding: 1px 4px;
  border-radius: 4px; background: var(--badge-bg);
}
.md pre { padding: 10px 12px; border-radius: 8px; background: var(--badge-bg); overflow-x: auto; }
.md pre code { padding: 0; background: none; white-space: pre; }
.md blockquote { margin-left: 0; padding: 4px 0 4px 12px; border-left: 3px solid var(--line); color: var(--muted); }
.md hr { border: 0; border-top: 1px solid var(--line); margin: 18px 0; }
.md table { border-collapse: collapse; font-size: 0.92em; display: block; overflow-x: auto; }
.md th, .md td { border: 1px solid var(--line); padding: 6px 10px; vertical-align: top; }
.md th { background: var(--badge-bg); font-weight: 700; text-align: left; }
`;
})();
