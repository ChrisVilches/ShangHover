// AI prompt links in the popup: sends the clicked prompt to the background over a port
// and streams the Markdown answer into an answer panel above the prompt bar. "Ask" first
// shows a box for the reader's question in the same panel.
// Plain script exposing globalThis.ZhAi. Depends on ZhRender (h), ZhMarkdown and ZhSettings.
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
  // `onClose()` handles the panel's close button and Esc in the question box; `onUpdate()`
  // runs after the panel grows.
  function create({ getVars, onActivate = () => {}, onClose = () => {}, onUpdate = () => {} }) {
    let root = null;
    // { promptId, label, question, text, status, cached, truncated, error }; status 'input'
    // is the question box, with the text typed so far in `draft`.
    let state = null;
    let port = null;
    let frame = 0;
    let focusInput = false; // focus the question box on the next update ('select' its text too)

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

    function head(meta = []) {
      const { h } = ZhRender;
      return h('div', { class: 'ai-head' },
        ZhRender.sparkle(),
        h('span', { class: 'ai-title', text: state.label }),
        h('span', { class: 'ai-meta' }, meta),
        h('button', { type: 'button', class: 'ai-close', 'data-ai-close': '', title: 'Close (Esc)', 'aria-label': 'Close', text: '×' }));
    }

    // What the question will be sent with, so the reader can check the sentence picked
    // up from the page before asking. The word is bolded where it occurs in it.
    function contextLine() {
      const { h } = ZhRender;
      const { word, sentence } = state.vars;
      if (!state.withSentence) return h('div', { class: 'ai-context' }, 'Asking about ', h('b', { text: word }));
      if (sentence === word) {
        return h('div', { class: 'ai-context' }, 'Asking about ', h('b', { text: word }), ' (no sentence found around it)');
      }
      const i = sentence.indexOf(word);
      const quote = i < 0 ? [sentence] : [sentence.slice(0, i), h('b', { text: word }), sentence.slice(i + word.length)];
      return h('div', { class: 'ai-context' },
        'Asking about ', h('b', { text: word }), ' found in the sentence:',
        h('blockquote', { class: 'ai-sentence' }, quote));
    }

    function questionPanel() {
      const { h } = ZhRender;
      return h('section', { class: 'ai-answer ai-compose' },
        head(),
        contextLine(),
        h('textarea', {
          class: 'ai-input', rows: '2', maxlength: String(ZhSettings.MAX_QUESTION), 'aria-label': 'Your question',
          placeholder: 'What would you like to know about this word?', text: state.draft,
        }),
        h('div', { class: 'ai-compose-foot' },
          h('span', { class: 'ai-hint', text: 'Enter to ask · Shift+Enter for a new line' }),
          h('button', { type: 'button', class: 'ai-send', 'data-ai-send': '', disabled: !state.draft.trim(), text: 'Ask' })));
    }

    function panel() {
      if (state.status === 'input') return questionPanel();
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
        head(meta),
        state.question ? h('div', { class: 'ai-question', text: state.question }) : null,
        busy && !state.text ? h('div', { class: 'ai-status' },
          h('span', { class: 'ai-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
          h('span', { class: 'ai-shimmer', text: STATUS_TEXT[state.status] ?? STATUS_TEXT.loading })) : null,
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
      const input = el.querySelector('.ai-input');
      if (input && focusInput) {
        input.focus({ preventScroll: true });
        // Just opened: a previous question is selected, easy to replace or edit.
        if (focusInput === 'select') input.select();
        else input.setSelectionRange(input.value.length, input.value.length);
      }
      focusInput = false;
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

    // Shows a fresh panel for `state` and scrolls the popup to it.
    function show() {
      onActivate();
      update();
      const answer = root?.querySelector('.ai-answer');
      if (answer) root.scrollTop = Math.max(0, answer.offsetTop - 8);
    }

    // Opens the question box for "Ask", holding the last question asked about this word.
    // The vars are taken now and sent as shown, even if the page changes while typing.
    function ask() {
      if (state?.status === 'input') {
        root?.querySelector('.ai-input')?.focus({ preventScroll: true });
        return;
      }
      const vars = getVars();
      if (!vars) return;
      const draft = state?.question ?? '';
      const withSentence = Boolean(root?.querySelector('[data-ai-ask]')?.hasAttribute('data-ai-sentence'));
      disconnect();
      state = { promptId: ZhSettings.ASK_ID, label: 'Ask', draft, vars, withSentence, status: 'input' };
      focusInput = 'select';
      show();
    }

    function send() {
      const question = state?.status === 'input' ? state.draft.trim() : '';
      if (question) run(state.promptId, state.label, { question, vars: state.vars });
    }

    function run(promptId, label, { regenerate = false, question = '', vars = getVars() } = {}) {
      if (!vars) return;
      disconnect();
      state = { promptId, label, question, vars, text: '', status: 'loading', cached: false, truncated: false, error: '' };
      show();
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
      p.postMessage({ promptId, vars, question, regenerate });
    }

    function onClick(e) {
      const target = e.target.closest?.('[data-ai-prompt], [data-ai-regenerate], [data-ai-close], [data-ai-send]');
      if (!target || !root?.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (target.hasAttribute('data-ai-close')) onClose();
      else if (target.hasAttribute('data-ai-send')) send();
      else if (target.hasAttribute('data-ai-regenerate')) {
        if (state) run(state.promptId, state.label, { regenerate: true, question: state.question, vars: state.vars });
      } else if (isBusy(state)) {
        // A request is in progress: it has to finish (or be closed) before another starts.
      } else if (target.hasAttribute('data-ai-ask')) {
        ask(); // also after an answer, to ask something else
      } else if (state?.promptId === target.dataset.aiPrompt && state.status !== 'error') {
        // Same prompt again: keep the answer.
      } else {
        run(target.dataset.aiPrompt, target.dataset.aiLabel);
      }
    }

    function onInput(e) {
      if (!e.target.matches?.('.ai-input') || state?.status !== 'input') return;
      state.draft = e.target.value;
      const button = root.querySelector('[data-ai-send]');
      if (button) button.disabled = !state.draft.trim();
    }

    // Keys typed in the question box stay there: neither the popup's shortcuts nor the
    // page's own see them.
    function onKeyDown(e) {
      if (!e.target.matches?.('.ai-input')) return;
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return; // IME composition (pinyin input)
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }

    // Binds to a freshly rendered popup, restoring the answer panel if there is one (and
    // the question box's focus, if it had it).
    function attach(el) {
      const input = root?.querySelector('.ai-input');
      if (input && input.getRootNode().activeElement === input) focusInput = true;
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('input', onInput);
      el.addEventListener('keydown', onKeyDown);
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
