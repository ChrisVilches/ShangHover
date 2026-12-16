// Speak buttons: sends text to the background for Soniox synthesis and shows progress
// and errors in the popup. Plain script exposing globalThis.ZhTts.
(() => {
  function showError(root, message) {
    let el = root.querySelector('.tts-error');
    if (!el) {
      el = document.createElement('div');
      el.className = 'tts-error';
      el.setAttribute('role', 'alert');
      root.prepend(el);
    }
    el.textContent = message;
  }

  function clearError(root) {
    root.querySelector('.tts-error')?.remove();
  }

  // Speaks `text` (simplified Chinese). `button` (optional) shows the progress state.
  // Resolves to the background's { ok, error?, code?, cached? } result.
  async function speak(root, text, button) {
    clearError(root);
    button?.setAttribute('data-state', 'busy');
    let res;
    try {
      res = await chrome.runtime.sendMessage({ type: 'tts-speak', text });
    } catch (err) {
      res = { ok: false, error: `The extension could not be reached (${err.message}). Reload the page and try again.`, code: 'extension' };
    }
    res ??= { ok: false, error: 'No response from the extension. Reload the page and try again.', code: 'extension' };
    if (!button?.isConnected) return res;
    button.removeAttribute('data-state');
    if (!res.ok) {
      button.setAttribute('data-state', 'error');
      button.title = res.error;
      showError(root, `Text-to-speech failed: ${res.error}`);
    }
    return res;
  }

  // Handles clicks on [data-speak] buttons inside `root`.
  function attach(root) {
    root.addEventListener('click', (e) => {
      const button = e.target.closest?.('[data-speak]');
      if (!button || !root.contains(button)) return;
      e.preventDefault();
      e.stopPropagation();
      speak(root, button.dataset.speak, button);
    });
  }

  globalThis.ZhTts = { attach, speak, showError };
})();
