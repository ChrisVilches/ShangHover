// AI prompt links in the popup: sends the clicked prompt to the background over a port
// and streams the Markdown answer into an answer panel above the prompt bar.
// Plain script exposing globalThis.ZhAi. Depends on ZhRender (h) and ZhMarkdown.
(() => {
  const STATUS_TEXT = {
    loading: 'Asking…',
    thinking: 'Thinking…',
  };

  const isBusy = (state) => state?.status === 'loading' || state?.status === 'thinking' || state?.status === 'streaming';

  // Variables for prompt templates from a lookup result and the surrounding sentence.
  function varsFor(result, sentence) {
    const group = result?.groups?.[0];
    if (!group) return null;
    const pinyins = [...new Set(group.entries.map((e) => ZhPinyin.format(e.pinyin, 'marks')))];
    const definitions = group.entries
      .map((e) => `${ZhPinyin.format(e.pinyin, 'marks')}: ${e.defs.filter((d) => !d.startsWith('CL:')).join('; ')}`)
      .join(' | ');
    return { word: group.word, pinyin: pinyins.join(' / '), definitions, sentence: sentence || group.word };
  }

  // One controller per popup host. `getVars()` returns the template variables for the
  // current word; `onActivate()` runs when a prompt is clicked (the page pins the popup);
  // `onClose()` handles the panel's close button; `onUpdate()` runs after the panel grows.
  function create({ getVars, onActivate = () => {}, onClose = () => {}, onUpdate = () => {} }) {
    let root = null;
    let state = null; // { promptId, label, text, status, cached, truncated, error }
    let port = null;
    let frame = 0;

    function disconnect() {
      try {
        port?.disconnect();
      } catch {
        // already gone
      }
      port = null;
    }

    function reset() {
      disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      state = null;
    }

    function panel() {
      const { h } = ZhRender;
      const busy = isBusy(state);
      const body = h('div', { class: `ai-body md${state.status === 'streaming' ? ' streaming' : ''}` });
      if (state.text) body.append(ZhMarkdown.render(state.text));
      const meta = [];
      if (state.status === 'done') {
        if (state.cached) meta.push('cached', ' · ');
        meta.push(h('button', { type: 'button', class: 'ai-link', 'data-ai-regenerate': '', text: 'regenerate' }));
      }
      return h('section', { class: 'ai-answer', 'aria-live': 'polite', 'aria-busy': busy ? 'true' : null },
        h('div', { class: 'ai-head' },
          ZhRender.sparkle(),
          h('span', { class: 'ai-title', text: state.label }),
          h('span', { class: 'ai-meta' }, meta),
          h('button', { type: 'button', class: 'ai-close', 'data-ai-close': '', title: 'Close (Esc)', 'aria-label': 'Close', text: '×' })),
        busy && !state.text ? h('div', { class: 'ai-status', text: STATUS_TEXT[state.status] ?? STATUS_TEXT.loading }) : null,
        body,
        state.truncated ? h('div', { class: 'ai-note', text: 'The answer was cut off. Raise "Max answer length" in the settings for longer answers.' }) : null,
        state.status === 'error' ? h('div', { class: 'tts-error ai-error', role: 'alert', text: state.error }) : null);
    }

    function update() {
      frame = 0;
      if (!root?.isConnected) return;
      // While a request runs every prompt is disabled, so another click can't start (and
      // bill) a second request.
      const busy = isBusy(state);
      for (const b of root.querySelectorAll('[data-ai-prompt]')) {
        b.setAttribute('aria-pressed', String(b.dataset.aiPrompt === state?.promptId));
        b.disabled = busy;
      }
      const old = root.querySelector('.ai-answer');
      if (!state) {
        old?.remove();
        return;
      }
      // Follow the answer as it grows while the popup is scrolled to the bottom; once the
      // reader scrolls up, leave them there. (Scroll anchoring can't do this: the panel is
      // replaced wholesale, so its anchor node is often the one removed.)
      const follow = root.scrollHeight - root.scrollTop - root.clientHeight <= 16;
      const el = panel();
      if (old) old.replaceWith(el);
      else root.querySelector('.ai-bar')?.before(el);
      onUpdate();
      if (follow) root.scrollTop = root.scrollHeight;
    }

    const scheduleUpdate = () => {
      frame ||= requestAnimationFrame(update);
    };

    function fail(message, code = 'error') {
      if (!state) return;
      state.status = 'error';
      state.error = message;
      state.code = code;
      scheduleUpdate();
    }

    function run(promptId, label, { regenerate = false } = {}) {
      const vars = getVars();
      if (!vars) return;
      disconnect();
      state = { promptId, label, text: '', status: 'loading', cached: false, truncated: false, error: '' };
      onActivate();
      update();
      const answer = root?.querySelector('.ai-answer');
      if (answer) root.scrollTop = Math.max(0, answer.offsetTop - 8);
      let p;
      try {
        p = chrome.runtime.connect({ name: 'ai' });
      } catch (err) {
        fail(`The extension could not be reached (${err.message}). Reload the page and try again.`, 'extension');
        return;
      }
      port = p;
      const mine = state;
      p.onMessage.addListener((m) => {
        if (state !== mine) return;
        if (m.type === 'delta') {
          state.text += m.text;
          state.status = 'streaming';
        } else if (m.type === 'thinking') {
          if (!state.text) state.status = 'thinking';
        } else if (m.type === 'done') {
          state.status = 'done';
          state.cached = m.cached;
          state.truncated = m.truncated;
          disconnect();
        } else if (m.type === 'error') {
          disconnect();
          fail(m.error, m.code);
          return;
        }
        scheduleUpdate();
      });
      p.onDisconnect.addListener(() => {
        if (state !== mine || port !== p) return;
        port = null;
        if (state.status !== 'done' && state.status !== 'error') {
          fail('The connection to the extension was lost. Try again.', 'extension');
        }
      });
      p.postMessage({ promptId, vars, regenerate });
    }

    function onClick(e) {
      const target = e.target.closest?.('[data-ai-prompt], [data-ai-regenerate], [data-ai-close]');
      if (!target || !root?.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (target.hasAttribute('data-ai-close')) onClose();
      else if (target.hasAttribute('data-ai-regenerate')) {
        if (state) run(state.promptId, state.label, { regenerate: true });
      } else if (isBusy(state)) {
        // A request is in progress: it has to finish (or be closed) before another starts.
      } else if (state?.promptId === target.dataset.aiPrompt && state.status !== 'error') {
        // Same prompt again: keep the answer.
      } else {
        run(target.dataset.aiPrompt, target.dataset.aiLabel);
      }
    }

    // Binds to a freshly rendered popup, restoring the answer panel if there is one.
    function attach(el) {
      root = el;
      el.addEventListener('click', onClick);
      if (state) update();
    }

    return {
      attach, run, reset,
      get active() {
        return Boolean(state);
      },
    };
  }

  globalThis.ZhAi = { create, varsFor };
})();
