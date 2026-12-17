// Toggletips: any element with a data-tip attribute gets a "?" button right after its
// text, which opens a popover with that text on hover, keyboard focus or click/tap.
// The popover always opens below the button, aligned to its left edge, and only flips
// above or shifts sideways when the window edge would cut it off.
//
//   <span data-tip="What this setting does.">Setting name</span>
//
// Content added later can be wired with ZhTooltips.attach(container).
(() => {
  const SHOW_DELAY = 350;
  const HIDE_DELAY = 200;
  const GAP = 6; // between the button and the popover
  const EDGE = 8; // minimum distance from the window edges

  // popover="hint" keeps other popovers open; browsers without it treat it as "manual",
  // which would never light-dismiss a tip opened by a click, so they get "auto" instead.
  const probe = document.createElement('div');
  probe.popover = 'hint';
  const popoverType = probe.popover === 'hint' ? 'hint' : 'auto';

  let count = 0;
  let current = null; // { button, tip, via: 'hover' | 'focus' | 'click' }
  let timer = 0;

  function attach(root = document) {
    for (const el of root.querySelectorAll('[data-tip]:not([data-tip-ready])')) wire(el);
  }

  function wire(el) {
    el.dataset.tipReady = '';
    const id = `tip-${++count}`;
    const name = el.textContent.trim();

    // A button is labelable, so a <label> without `for` would adopt the "?" as its
    // control when it comes before the field. Pin the label to the field first.
    const label = el.closest('label');
    const control = label?.control;
    if (control && !label.htmlFor) {
      control.id ||= `${id}-control`;
      label.htmlFor = control.id;
    }

    // The label text gets its own element so the field's accessible name stays the
    // text alone instead of also including the button.
    const text = document.createElement('span');
    text.id = `${id}-label`;
    text.append(...el.childNodes);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tip-button';
    button.textContent = '?';
    button.ariaLabel = `More about ${name}`;
    button.ariaExpanded = 'false';
    button.setAttribute('popovertarget', id);
    button.setAttribute('popovertargetaction', 'show');
    el.append(text, button);

    const tip = document.createElement('div');
    tip.id = id;
    tip.className = 'tip';
    tip.setAttribute('popover', popoverType);
    tip.setAttribute('role', 'tooltip');
    tip.textContent = el.dataset.tip;
    // Outside the <label>, where clicks on the tip would toggle the field.
    (el.closest('.row') ?? el).after(tip);

    if (control) {
      if (!control.hasAttribute('aria-labelledby')) control.setAttribute('aria-labelledby', text.id);
      if (!control.hasAttribute('aria-describedby')) control.setAttribute('aria-describedby', id);
    }

    const entry = { button, tip, via: 'hover' };
    button.addEventListener('pointerenter', () => schedule(() => show(entry, 'hover'), current ? 0 : SHOW_DELAY));
    tip.addEventListener('pointerenter', () => clearTimeout(timer));
    for (const target of [button, tip]) {
      target.addEventListener('pointerleave', () => {
        if (current?.tip === tip && current.via === 'hover') schedule(() => tip.hidePopover(), HIDE_DELAY);
        else if (!current) clearTimeout(timer);
      });
    }
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) show(entry, 'focus');
    });
    button.addEventListener('blur', () => {
      if (current?.tip === tip && current.via === 'focus') tip.hidePopover();
    });
    // popovertarget opens it after this runs; a click keeps it open until dismissed.
    button.addEventListener('click', () => {
      clearTimeout(timer);
      entry.via = 'click';
    });
    tip.addEventListener('toggle', (e) => {
      const open = e.newState === 'open';
      button.ariaExpanded = String(open);
      if (open) {
        if (current && current.tip !== tip) current.tip.hidePopover();
        current = entry;
        place(entry);
      } else if (current === entry) {
        current = null;
      }
    });
  }

  function schedule(fn, delay) {
    clearTimeout(timer);
    timer = setTimeout(fn, delay);
  }

  function show(entry, via) {
    clearTimeout(timer);
    if (entry.tip.matches(':popover-open')) return;
    entry.via = via;
    entry.tip.showPopover();
  }

  function place({ button, tip }) {
    const b = button.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const below = b.bottom + GAP;
    const top = below + height > innerHeight - EDGE && b.top - GAP - height >= EDGE ? b.top - GAP - height : below;
    const left = Math.max(EDGE, Math.min(b.left, innerWidth - EDGE - width));
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }

  const follow = () => current && place(current);
  addEventListener('scroll', follow, { capture: true, passive: true });
  addEventListener('resize', follow);

  attach();
  globalThis.ZhTooltips = { attach };
})();
