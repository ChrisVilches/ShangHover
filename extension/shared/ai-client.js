// AI prompt links in the popup: sends the clicked prompt to the background over a port
// and streams the Markdown answer into an answer panel above the prompt bar. "Ask" first
// shows a box for the reader's question in the same panel. Under a finished answer, a
// follow-up box continues the conversation (a thread of turns, sent whole each time).
// Plain script exposing globalThis.ZhAi. Depends on ZhRender (h), ZhMarkdown and ZhSettings.
(() => {
  const STATUS_TEXT = {
    loading: 'Asking…',
    thinking: 'Thinking…',
  };

  const isBusyStatus = (status) => status === 'loading' || status === 'thinking' || status === 'streaming';
  const isBusy = (state) => isBusyStatus(state?.turns?.at(-1)?.status);

  const newTurn = (question = '') => ({ question, text: '', status: 'loading', cached: false, truncated: false, error: '' });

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
    // { promptId, label, vars, question, turns, followDraft }: `question` is the "Ask"
    // question, `turns` the answers ({ question, text, status, cached, truncated, error };
    // a follow-up's question is its own), `followDraft` the follow-up typed so far.
    // Status 'input' (no turns) is the "Ask" question box, with its text in `draft`.
    let state = null;
    let port = null;
    let frame = 0;
    let focusInput = false; // focus the question box on the next update ('select' its text too)

    const canFollowUp = () => state.turns.length - 1 < ZhSettings.MAX_FOLLOWUPS;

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

    function head() {
      const { h } = ZhRender;
      return h('div', { class: 'ai-head' },
        ZhRender.sparkle(),
        h('span', { class: 'ai-title', text: state.label }),
        h('span', { class: 'ai-spacer' }),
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

    function turnView(turn, index, busy) {
      const { h } = ZhRender;
      const body = h('div', { class: `ai-body md${turn.status === 'streaming' ? ' streaming' : ''}` });
      if (turn.text) body.append(ZhMarkdown.render(turn.text));
      // Regenerating an answer drops the turns after it, so it waits until nothing runs.
      let meta = null;
      if (!busy && (turn.status === 'done' || turn.status === 'error')) {
        meta = h('div', { class: 'ai-meta' },
          turn.cached ? 'cached · ' : null,
          h('button', { type: 'button', class: 'ai-link', 'data-ai-regenerate': String(index), text: turn.status === 'error' ? 'retry' : 'regenerate' }));
      }
      return h('div', { class: 'ai-turn' },
        turn.question ? h('div', { class: 'ai-question', text: turn.question }) : null,
        isBusyStatus(turn.status) && !turn.text ? h('div', { class: 'ai-status' },
          h('span', { class: 'ai-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
          h('span', { class: 'ai-shimmer', text: STATUS_TEXT[turn.status] ?? STATUS_TEXT.loading })) : null,
        body,
        turn.truncated ? h('div', { class: 'ai-note', text: 'The answer was cut off. Raise "Max answer length" in the settings for longer answers.' }) : null,
        turn.status === 'error' ? h('div', { class: 'tts-error ai-error', role: 'alert', text: turn.error }) : null,
        meta);
    }

    function followUpBox() {
      const { h } = ZhRender;
      if (state.turns.at(-1).status !== 'done') return null;
      if (!canFollowUp()) return h('div', { class: 'ai-note', text: 'That\'s as long as a conversation gets. Use Ask… or a prompt to start a new one.' });
      return h('div', { class: 'ai-follow' },
        h('textarea', {
          class: 'ai-input', rows: '1', maxlength: String(ZhSettings.MAX_QUESTION), 'aria-label': 'Follow-up question',
          placeholder: 'Ask a follow-up…', text: state.followDraft,
        }),
        h('button', { type: 'button', class: 'ai-send', 'data-ai-send': '', disabled: !state.followDraft.trim(), text: 'Ask' }));
    }

    function panel() {
      if (state.status === 'input') return questionPanel();
      const { h } = ZhRender;
      const busy = isBusy(state);
      return h('section', { class: 'ai-answer', 'aria-live': 'polite', 'aria-busy': busy ? 'true' : null },
        head(),
        state.turns.map((turn, i) => turnView(turn, i, busy)),
        followUpBox());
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

    // Scrolls the popup so `el` is at its top.
    function scrollTo(el) {
      if (root && el) root.scrollTop += el.getBoundingClientRect().top - root.getBoundingClientRect().top - 8;
    }

    function fail(turn, message, code = 'error') {
      if (state?.turns?.at(-1) !== turn) return;
      turn.status = 'error';
      turn.error = message;
      turn.code = code;
      scheduleUpdate();
    }

    // Shows a fresh panel for `state` and scrolls the popup to it.
    function show() {
      onActivate();
      update();
      scrollTo(root?.querySelector('.ai-answer'));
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
      if (state?.status === 'input') {
        const question = state.draft.trim();
        if (question) run(state.promptId, state.label, { question, vars: state.vars });
      } else if (state && !isBusy(state) && state.turns.at(-1).status === 'done' && canFollowUp()) {
        const question = state.followDraft.trim();
        if (!question) return;
        state.followDraft = '';
        state.turns.push(newTurn(question));
        update();
        scrollTo([...(root?.querySelectorAll('.ai-turn') ?? [])].at(-1));
        request();
      }
    }

    // Starts a new thread with the answer to a prompt.
    function run(promptId, label, { regenerate = false, question = '', vars = getVars() } = {}) {
      if (!vars) return;
      disconnect();
      state = { promptId, label, question, vars, turns: [newTurn(question)], followDraft: '' };
      show();
      request(regenerate);
    }

    // Asks for the last turn's answer. For a follow-up, the turns before it are sent too.
    function request(regenerate = false) {
      disconnect();
      const turn = state.turns.at(-1);
      const earlier = state.turns.slice(0, -1);
      const message = { promptId: state.promptId, vars: state.vars, question: state.question, regenerate };
      if (earlier.length) {
        message.turns = earlier.map((t) => ({ question: t.question, text: t.text }));
        message.followUp = turn.question;
      }
      let p;
      try {
        p = chrome.runtime.connect({ name: 'ai' });
      } catch (err) {
        fail(turn, `The extension could not be reached (${err.message}). Reload the page and try again.`, 'extension');
        return;
      }
      port = p;
      const mine = () => state?.turns?.at(-1) === turn;
      p.onMessage.addListener((m) => {
        if (!mine()) return;
        if (m.type === 'delta') {
          turn.text += m.text;
          turn.status = 'streaming';
        } else if (m.type === 'thinking') {
          if (!turn.text) turn.status = 'thinking';
        } else if (m.type === 'done') {
          turn.status = 'done';
          turn.cached = m.cached;
          turn.truncated = m.truncated;
          // Follow-ups asked last time, from the cache.
          for (const t of m.thread ?? []) state.turns.push({ ...newTurn(t.question), text: t.text, truncated: t.truncated, status: 'done', cached: true });
          disconnect();
        } else if (m.type === 'error') {
          disconnect();
          fail(turn, m.error, m.code);
          return;
        }
        scheduleUpdate();
      });
      p.onDisconnect.addListener(() => {
        if (!mine() || port !== p) return;
        port = null;
        if (turn.status !== 'done' && turn.status !== 'error') {
          fail(turn, 'The connection to the extension was lost. Try again.', 'extension');
        }
      });
      p.postMessage(message);
    }

    // Asks for a new answer to turn `index`. The turns after it replied to the old
    // answer, so they're dropped.
    function regenerate(index) {
      const turn = state?.turns?.[index];
      if (!turn || isBusy(state)) return;
      state.turns = [...state.turns.slice(0, index), newTurn(turn.question)];
      update();
      request(true);
    }

    function onClick(e) {
      const target = e.target.closest?.('[data-ai-prompt], [data-ai-regenerate], [data-ai-close], [data-ai-send]');
      if (!target || !root?.contains(target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (target.hasAttribute('data-ai-close')) onClose();
      else if (target.hasAttribute('data-ai-send')) send();
      else if (target.hasAttribute('data-ai-regenerate')) regenerate(Number(target.dataset.aiRegenerate));
      else if (isBusy(state)) {
        // A request is in progress: it has to finish (or be closed) before another starts.
      } else if (target.hasAttribute('data-ai-ask')) {
        ask(); // also after an answer, to ask something else
      } else if (state?.promptId === target.dataset.aiPrompt && state.turns?.[0].status !== 'error') {
        // Same prompt again: keep the answer (and its follow-ups).
      } else {
        run(target.dataset.aiPrompt, target.dataset.aiLabel);
      }
    }

    function onInput(e) {
      if (!e.target.matches?.('.ai-input') || !state) return;
      if (state.status === 'input') state.draft = e.target.value;
      else state.followDraft = e.target.value;
      const button = root.querySelector('[data-ai-send]');
      if (button) button.disabled = !e.target.value.trim();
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
