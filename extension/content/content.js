// In-page hover detection and popup. Depends on shared/pinyin.js, shared/settings.js,
// shared/render.js and shared/popup-style.js (loaded before this file via the manifest).
(() => {
  if (globalThis.__zhHoverLoaded) return;
  globalThis.__zhHoverLoaded = true;

  const HAN = /[\p{Script=Han}〇]/u;
  const MAX_CHARS = 20; // matches Dictionary#maxKeyLength
  const BLOCK = 'p,div,li,td,th,dd,dt,h1,h2,h3,h4,h5,h6,blockquote,pre,article,section,header,footer,nav,aside,main,figcaption,caption,label,button,summary,body';
  const HIGHLIGHT = 'zh-hover-word';
  const HIDE_DELAY = 220;

  let settings = { ...ZhSettings.DEFAULTS };
  let activeHref = null;
  let active = false;
  let host = null;
  let shadow = null;
  let popupEl = null;
  let current = null; // { node, offset, result, range }
  let localOverrides = {}; // per-page toggles from keyboard shortcuts (not persisted)
  let hoverTimer = 0;
  let hideTimer = 0;
  let requestSeq = 0;
  let overPopup = false;
  const mouse = { x: -1, y: -1 };

  // ---------------------------------------------------------------------------
  // Settings / activation

  function isActive() {
    if (activeHref !== location.href) {
      activeHref = location.href;
      active = settings.enabled && !ZhSettings.isUrlDisabled(location.href, settings.disabledPatterns);
    }
    return active;
  }

  function applySettings(s) {
    settings = s;
    activeHref = null;
    if (!isActive()) hide();
    else if (current) renderCurrent();
  }

  ZhSettings.load().then(applySettings, () => {});
  ZhSettings.onChange(applySettings);

  // Whether a Soniox key is configured (speak buttons are hidden otherwise).
  let ttsAvailable = false;
  const applyTtsAvailable = (available) => {
    ttsAvailable = available;
    if (current) renderCurrent();
  };
  ZhSettings.loadTtsAvailable().then(applyTtsAvailable, () => {});
  ZhSettings.onTtsAvailableChange(applyTtsAvailable);

  const effective = () => ({ ...settings, ...localOverrides, ttsAvailable });

  // ---------------------------------------------------------------------------
  // Hit testing

  function charRange(node, offset) {
    const range = document.createRange();
    const code = node.data.charCodeAt(offset);
    const len = code >= 0xd800 && code <= 0xdbff ? 2 : 1;
    range.setStart(node, offset);
    range.setEnd(node, Math.min(node.data.length, offset + len));
    return range;
  }

  function rangeContains(range, x, y) {
    for (const r of range.getClientRects()) {
      if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1) return true;
    }
    return false;
  }

  // Text node and character offset under the point, or null when the pointer is not
  // actually over a character (caret APIs snap to the nearest position).
  function caretAt(x, y) {
    let node = null;
    let offset = 0;
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      node = p?.offsetNode;
      offset = p?.offset ?? 0;
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      node = r?.startContainer;
      offset = r?.startOffset ?? 0;
    }
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    // The caret lands after the character when the pointer is over its right half.
    for (const o of [offset, offset - 1]) {
      if (o < 0 || o >= node.data.length) continue;
      if (rangeContains(charRange(node, o), x, y)) return { node, offset: o };
    }
    return null;
  }

  const inRuby = (node) => node.parentElement?.closest('rt, rp');

  // Collects up to MAX_CHARS consecutive Han characters starting at (node, offset),
  // following text across inline element boundaries within the same block.
  function collectText(node, offset) {
    const root = node.parentElement?.closest(BLOCK) ?? document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    walker.currentNode = node;
    let text = '';
    const parts = [];
    let n = node;
    let start = offset;
    let stop = false;
    while (n && !stop && text.length < MAX_CHARS) {
      if (!inRuby(n)) {
        const data = n.data;
        let i = start;
        while (i < data.length && text.length < MAX_CHARS) {
          const ch = String.fromCodePoint(data.codePointAt(i));
          if (!HAN.test(ch)) {
            stop = true;
            break;
          }
          text += ch;
          i += ch.length;
        }
        if (i > start) parts.push({ node: n, start, end: i });
      }
      n = walker.nextNode();
      start = 0;
    }
    return { text, parts };
  }

  // Range covering the first `length` UTF-16 units of the collected parts.
  function matchRange(parts, length) {
    const range = document.createRange();
    range.setStart(parts[0].node, parts[0].start);
    let remaining = length;
    for (const p of parts) {
      const len = p.end - p.start;
      if (remaining <= len) {
        range.setEnd(p.node, p.start + remaining);
        return range;
      }
      remaining -= len;
    }
    const last = parts.at(-1);
    range.setEnd(last.node, last.end);
    return range;
  }

  // ---------------------------------------------------------------------------
  // Popup

  function ensureHost() {
    if (host?.isConnected) return;
    host = document.createElement('zh-hover-dictionary');
    host.setAttribute('popover', 'manual');
    host.style.cssText =
      'all:initial;position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;' +
      'background:transparent;overflow:visible;width:auto;height:auto;z-index:2147483647;display:none;';
    shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = ZhPopupCSS + '\n.zh-popup{position:relative}\n.zh-popup.flash{outline:2px solid var(--accent)}';
    shadow.append(style);
    host.addEventListener('mouseenter', () => {
      overPopup = true;
      cancelHide();
    });
    host.addEventListener('mouseleave', () => {
      overPopup = false;
      scheduleHide();
    });
    document.documentElement.append(host);
  }

  function renderCurrent() {
    ensureHost();
    const el = ZhRender.render(current.result, effective());
    if (popupEl) popupEl.replaceWith(el);
    else shadow.append(el);
    popupEl = el;
    ZhTts.attach(el);
    host.style.display = 'block';
    try {
      if (host.showPopover && !host.matches(':popover-open')) host.showPopover();
    } catch {
      // Popover API unavailable or element not connected; z-index fallback applies.
    }
    position(current.range.getBoundingClientRect());
  }

  function position(anchor) {
    const vw = document.documentElement.clientWidth || innerWidth;
    const vh = document.documentElement.clientHeight || innerHeight;
    const margin = 8;
    const pr = popupEl.getBoundingClientRect();
    let left = anchor.left;
    if (left + pr.width > vw - margin) left = Math.max(margin, vw - margin - pr.width);
    let top = anchor.bottom + 6;
    if (top + pr.height > vh - margin) {
      const above = anchor.top - 6 - pr.height;
      top = above >= margin ? above : Math.max(margin, vh - margin - pr.height);
    }
    host.style.left = `${Math.round(left)}px`;
    host.style.top = `${Math.round(top)}px`;
  }

  function highlight(range) {
    if (!settings.highlightWord || !globalThis.CSS?.highlights || !globalThis.Highlight) return;
    CSS.highlights.set(HIGHLIGHT, new Highlight(range));
  }

  function hide() {
    cancelHide();
    requestSeq++;
    current = null;
    overPopup = false;
    globalThis.CSS?.highlights?.delete(HIGHLIGHT);
    if (host) {
      try {
        if (host.hidePopover && host.matches(':popover-open')) host.hidePopover();
      } catch {
        // ignore
      }
      host.style.display = 'none';
    }
  }

  function scheduleHide() {
    if (!current || hideTimer) return;
    hideTimer = setTimeout(() => {
      hideTimer = 0;
      if (!overPopup) hide();
    }, HIDE_DELAY);
  }

  function cancelHide() {
    clearTimeout(hideTimer);
    hideTimer = 0;
  }

  // ---------------------------------------------------------------------------
  // Lookup flow

  async function send(message) {
    if (!chrome.runtime?.id) {
      teardown(); // extension was reloaded/removed; this script is orphaned
      return null;
    }
    try {
      return await chrome.runtime.sendMessage(message);
    } catch {
      return null;
    }
  }

  async function lookupAt(x, y) {
    const hit = caretAt(x, y);
    if (!hit || !HAN.test(hit.node.data[hit.offset]) || inRuby(hit.node)) {
      scheduleHide();
      return;
    }
    if (current && current.node === hit.node && current.offset === hit.offset) {
      cancelHide();
      return;
    }
    const { text, parts } = collectText(hit.node, hit.offset);
    if (!text) return;
    const seq = ++requestSeq;
    const result = await send({ type: 'lookup', text });
    if (seq !== requestSeq) return; // a newer lookup superseded this one
    if (!result?.matchLen) {
      scheduleHide();
      return;
    }
    cancelHide();
    current = { node: hit.node, offset: hit.offset, result, range: matchRange(parts, result.matchLen) };
    highlight(current.range);
    renderCurrent();
  }

  function triggerHeld(e) {
    switch (settings.trigger) {
      case 'alt': return e.altKey;
      case 'ctrl': return e.ctrlKey;
      case 'shift': return e.shiftKey;
      case 'meta': return e.metaKey;
      default: return true;
    }
  }

  function onMouseMove(e) {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    if (!isActive()) return;
    if (e.target === host || e.buttons) return; // inside popup, or selecting/dragging
    clearTimeout(hoverTimer);
    if (!triggerHeld(e)) {
      if (current && !rangeContains(current.range, e.clientX, e.clientY)) scheduleHide();
      return;
    }
    hoverTimer = setTimeout(() => lookupAt(mouse.x, mouse.y), settings.hoverDelay);
  }

  const TRIGGER_KEYS = { alt: 'Alt', ctrl: 'Control', shift: 'Shift', meta: 'Meta' };

  function isEditable(el) {
    return el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
  }

  function onKeyDown(e) {
    if (!isActive()) return;
    if (settings.trigger !== 'hover' && e.key === TRIGGER_KEYS[settings.trigger] && mouse.x >= 0) {
      lookupAt(mouse.x, mouse.y);
      return;
    }
    if (!current || e.ctrlKey || e.metaKey || e.altKey || isEditable(document.activeElement)) return;
    const word = current.result.groups[0]?.word;
    switch (e.key) {
      case 'Escape':
        hide();
        break;
      case 'c':
      case 'C':
        if (word) {
          navigator.clipboard?.writeText(word).catch(() => {});
          popupEl?.classList.add('flash');
          setTimeout(() => popupEl?.classList.remove('flash'), 300);
        }
        break;
      case 'd':
      case 'D':
        localOverrides.showCharacters = !effective().showCharacters;
        renderCurrent();
        break;
      case 't':
      case 'T':
        localOverrides.primaryScript = effective().primaryScript === 'traditional' ? 'simplified' : 'traditional';
        renderCurrent();
        break;
      case 's':
      case 'S': {
        if (!ttsAvailable) return;
        const entry = current.result.groups[0]?.entries[0];
        if (entry) ZhTts.speak(popupEl, entry.simp, popupEl.querySelector('[data-speak]'));
        break;
      }
      default:
        return;
    }
    e.stopPropagation();
  }

  function onScroll(e) {
    if (current && e.target !== host) hide();
  }

  function onMouseOut(e) {
    if (!e.relatedTarget) scheduleHide(); // pointer left the window
  }

  function teardown() {
    hide();
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mouseout', onMouseOut, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('blur', hide);
    host?.remove();
  }

  document.addEventListener('mousemove', onMouseMove, { capture: true, passive: true });
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mouseout', onMouseOut, { capture: true, passive: true });
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('blur', hide);
})();
