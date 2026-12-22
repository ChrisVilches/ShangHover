// In-page hover detection and popup. Depends on shared/pinyin.js, shared/settings.js,
// shared/render.js, shared/popup-style.js, shared/tts-client.js, shared/markdown.js and
// shared/ai-client.js (loaded before this file via the manifest).
(() => {
  if (globalThis.__zhHoverLoaded) return;
  globalThis.__zhHoverLoaded = true;

  const HAN = /[\p{Script=Han}〇]/u;
  const MAX_CHARS = 20; // matches Dictionary#maxKeyLength
  const BLOCK = 'p,div,li,td,th,dd,dt,h1,h2,h3,h4,h5,h6,blockquote,pre,article,section,header,footer,nav,aside,main,figcaption,caption,label,button,summary,body';
  const HIGHLIGHT = 'zh-hover-word';

  let settings = { ...ZhSettings.DEFAULTS };
  let activeHref = null;
  let active = false;
  let host = null;
  let shadow = null;
  let popupEl = null;
  let current = null; // { node, offset, result, range, pinned, view }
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
      announce();
    }
    return active;
  }

  // Pages that ask with <meta name="shanghover"> are told whether hover lookups are on
  // for them (<html data-shanghover="active|inactive">), so they can hide their own word
  // popups while ours are active (the zh web app does). Other pages are left untouched, so
  // they can't tell from the DOM that the extension is installed.
  const ANNOUNCE = !!document.querySelector('meta[name="shanghover"]');
  function announce() {
    if (ANNOUNCE) document.documentElement.dataset.shanghover = active ? 'active' : 'inactive';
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

  // Whether an AI provider is configured (prompt links are hidden otherwise).
  let aiAvailable = false;
  const applyAiAvailable = (available) => {
    aiAvailable = available;
    if (current) renderCurrent();
  };
  ZhSettings.loadAiAvailable().then(applyAiAvailable, () => {});
  ZhSettings.onAiAvailableChange(applyAiAvailable);

  const effective = () => ({ ...settings, ...localOverrides, ttsAvailable, aiAvailable });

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

  // The sentence around (node, offset) within the same block, for AI prompts: scans back
  // and forward to sentence-ending punctuation, up to ~150 characters each way.
  const SENTENCE_END = /[。！？；!?]/;
  const SENTENCE_SPAN = 150;

  function collectSentence(node, offset) {
    const root = node.parentElement?.closest(BLOCK) ?? document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let before = node.data.slice(0, offset);
    walker.currentNode = node;
    for (let n; !SENTENCE_END.test(before) && before.length < SENTENCE_SPAN && (n = walker.previousNode());) {
      if (!inRuby(n)) before = n.data + before;
    }
    let after = node.data.slice(offset);
    walker.currentNode = node;
    for (let n; !SENTENCE_END.test(after) && after.length < SENTENCE_SPAN && (n = walker.nextNode());) {
      if (!inRuby(n)) after += n.data;
    }
    const lastEnd = Math.max(...[...before.matchAll(/[。！？；!?]/g)].map((m) => m.index), -1);
    before = before.slice(lastEnd + 1).slice(-SENTENCE_SPAN);
    const firstEnd = after.search(SENTENCE_END);
    after = (firstEnd >= 0 ? after.slice(0, firstEnd + 1) : after).slice(0, SENTENCE_SPAN);
    return (before + after).replace(/\s+/g, ' ').trim();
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
    host = document.createElement('shang-hover');
    host.setAttribute('popover', 'manual');
    host.style.cssText =
      'all:initial;position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;' +
      'background:transparent;overflow:visible;width:auto;height:auto;z-index:2147483647;display:none;';
    // Open, so keyboard extensions (Vimium…) can find a focused text field inside and
    // let the keys through to it.
    shadow = host.attachShadow({ mode: 'open' });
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

  // AI answers. Asking pins the popup so the answer stays while the pointer moves away;
  // Esc, the panel's × or a click outside closes it.
  const ai = ZhAi.create({
    getVars: () => current && ZhAi.varsFor(current.result, collectSentence(current.node, current.offset)),
    onActivate: () => {
      if (current) pin();
    },
    onClose: () => hide(),
    onUpdate: () => keepInView(),
  });

  function pin() {
    current.pinned = true;
    cancelHide();
    popupEl?.classList.add('pinned');
  }

  // Switches between the entry and the bopomofo pronunciation guide. Opening the guide
  // pins the popup, like asking AI, so it can be read without keeping the pointer on it.
  function toggleGuide() {
    current.view = current.view === 'guide' ? null : 'guide';
    if (current.view) pin();
    renderCurrent();
    popupEl.scrollTop = 0;
  }

  function onPopupClick(e) {
    if (!e.target.closest?.('[data-guide]') || !current) return;
    e.preventDefault();
    e.stopPropagation();
    toggleGuide();
  }

  function renderCurrent() {
    ensureHost();
    const el = ZhRender.render(current.result, effective(), { view: current.view });
    if (popupEl) popupEl.replaceWith(el);
    else shadow.append(el);
    popupEl = el;
    el.classList.toggle('pinned', Boolean(current.pinned));
    el.addEventListener('click', onPopupClick);
    ZhTts.attach(el);
    ai.attach(el);
    host.style.display = 'block';
    try {
      if (host.showPopover && !host.matches(':popover-open')) host.showPopover();
    } catch {
      // Popover API unavailable or element not connected; z-index fallback applies.
    }
    // A pinned popup stays where it is (the word may have scrolled away).
    if (current.pinned) keepInView();
    else position(current.range.getBoundingClientRect());
  }

  // Moves the popup up when it has grown past the bottom of the viewport.
  // TODO: this can cover the word (and ignores popupPosition); see TODO.md.
  function keepInView() {
    if (!popupEl) return;
    const vh = document.documentElement.clientHeight || innerHeight;
    const r = popupEl.getBoundingClientRect();
    if (r.bottom > vh - EDGE_BOTTOM) {
      host.style.top = `${Math.round(Math.max(EDGE, vh - EDGE_BOTTOM - r.height))}px`;
    }
  }

  // Space kept between the popup and the window edges, the same in every browser.
  // EDGE: a popup closer than this to the edge looks cramped against it.
  // EDGE_BOTTOM: hovering a link shows its URL in a bar along the bottom edge (Chrome's
  // status bubble, about 20 px tall; Firefox's status panel, about 25 px, taller with
  // larger UI fonts or touch density). 40 px clears either one with room to spare, so the
  // popup never sits under it or touches it.
  const EDGE = 16;
  const EDGE_BOTTOM = 40;

  function position(anchor) {
    const vw = document.documentElement.clientWidth || innerWidth;
    const vh = document.documentElement.clientHeight || innerHeight;
    const margin = EDGE;
    const bottom = vh - EDGE_BOTTOM;
    const pr = popupEl.getBoundingClientRect();
    if (settings.popupPosition === 'far') {
      // Opposite half of the window, level with the word. Falls back to the near
      // placement when the window is too narrow to keep clear of the word.
      const onLeft = (anchor.left + anchor.right) / 2 < vw / 2;
      const farLeft = onLeft ? vw - margin - pr.width : margin;
      const farTop = Math.max(margin, Math.min(anchor.top, bottom - pr.height));
      if (onLeft ? farLeft >= anchor.right + 6 : farLeft + pr.width <= anchor.left - 6) {
        host.style.left = `${Math.round(farLeft)}px`;
        host.style.top = `${Math.round(farTop)}px`;
        return;
      }
    }
    // 'spaced' wants about two lines between word and popup so the neighbouring lines stay
    // readable; the gap shrinks (down to `gap`) rather than push the popup off-screen.
    const gap = 6;
    const want = settings.popupPosition === 'spaced' ? Math.min(80, Math.max(24, anchor.height * 2)) : gap;
    let left = anchor.left;
    if (left + pr.width > vw - margin) left = Math.max(margin, vw - margin - pr.width);
    // Space left over on each side once the popup is placed there.
    const slackBelow = bottom - anchor.bottom - pr.height;
    const slackAbove = anchor.top - margin - pr.height;
    const roomBelow = bottom - (anchor.bottom + gap);
    const roomAbove = anchor.top - gap - margin;
    const clampedTop = Math.max(margin, bottom - pr.height);
    const besideGap = (g) =>
      anchor.right + g + pr.width <= vw - margin ? anchor.right + g
        : anchor.left - g - pr.width >= margin ? anchor.left - g - pr.width : null;
    const beside = besideGap(want) ?? besideGap(gap);
    let top;
    // Below or above the word (full gap first, then the most gap there is); failing that
    // beside it; failing that on the roomier side, scrolling. Only a tiny viewport ends up
    // covering the word under the mouse.
    if (slackBelow >= want) top = anchor.bottom + want;
    else if (slackAbove >= want) top = anchor.top - want - pr.height;
    else if (Math.max(slackBelow, slackAbove) >= gap) {
      top = slackBelow >= slackAbove ? bottom - pr.height : margin;
    } else if (beside != null) {
      // TODO: bottom-aligned, so it can cover lines near the word on that side.
      left = beside;
      top = clampedTop;
    } else if (Math.max(roomBelow, roomAbove) >= 120) {
      const below = roomBelow >= roomAbove;
      popupEl.style.maxHeight = `${Math.floor(below ? roomBelow : roomAbove)}px`;
      top = below ? anchor.bottom + 6 : margin;
    } else top = clampedTop;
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
    ai.reset();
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
    if (!current || current.pinned || hideTimer) return;
    hideTimer = setTimeout(() => {
      hideTimer = 0;
      if (!overPopup) hide();
    }, settings.hideDelay);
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
    if (current?.pinned) return;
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
    if (seq !== requestSeq || current?.pinned) return; // superseded, or the popup got pinned
    if (!result?.matchLen) {
      scheduleHide();
      return;
    }
    cancelHide();
    ai.reset();
    current ={ node: hit.node, offset: hit.offset, result, range: matchRange(parts, result.matchLen) };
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
    if (!isActive() || current?.pinned) return;
    if (e.target === host || e.buttons) return; // inside popup, or selecting/dragging
    clearTimeout(hoverTimer);
    // TODO: in hover mode, leaving the word only schedules the hide once the debounce below
    // fires (from lookupAt), so the popup stays while the pointer keeps moving. See "The hide
    // delay doesn't start when the pointer leaves the word" in TODO.md.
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
    // (The popup's question box is focused inside the shadow root.)
    if (!current || e.ctrlKey || e.metaKey || e.altKey || isEditable(document.activeElement) || isEditable(shadow?.activeElement)) return;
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
      case 'a':
      case 'A': {
        const prompt = aiAvailable && settings.aiPrompts[0];
        if (!prompt) return;
        if (current.view === 'guide') toggleGuide(); // the answer goes under the entry
        if (!ai.active) ai.run(prompt.id, prompt.label);
        break;
      }
      case 'g':
      case 'G':
        if (settings.bopomofoGuide !== 'button' && current.view !== 'guide') return;
        toggleGuide();
        break;
      default:
        return;
    }
    e.stopPropagation();
  }

  function onScroll(e) {
    if (current && !current.pinned && e.target !== host) hide();
  }

  function onBlur() {
    if (!current?.pinned) hide(); // e.g. a link in the answer opened a tab
  }

  // A pinned popup closes on a click anywhere else (shadow root: clicks inside
  // are retargeted to the host).
  function onPointerDown(e) {
    if (current?.pinned && e.target !== host) hide();
  }

  function onMouseOut(e) {
    if (!e.relatedTarget) scheduleHide(); // pointer left the window
  }

  function teardown() {
    hide();
    if (ANNOUNCE) delete document.documentElement.dataset.shanghover;
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mouseout', onMouseOut, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('pointerdown', onPointerDown, true);
    host?.remove();
  }

  document.addEventListener('mousemove', onMouseMove, { capture: true, passive: true });
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mouseout', onMouseOut, { capture: true, passive: true });
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('blur', onBlur);
  document.addEventListener('pointerdown', onPointerDown, true);
})();
