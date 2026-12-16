// Small Markdown renderer for AI answers. Plain script exposing globalThis.ZhMarkdown.
// parse() turns Markdown into a tree of plain objects (testable without a DOM); render()
// builds DOM nodes from it with createElement/textContent only, never HTML strings.
//
// Supported: ATX headings, paragraphs (single newlines become line breaks), blockquotes
// (nested), bullet and numbered lists (nested by indentation), fenced code, horizontal
// rules, GFM tables, **bold**, *italic*, ~~strike~~, `code`, [links](http://...) and
// backslash escapes. Unclosed markers (common while an answer is still streaming) are
// shown as literal text.
(() => {
  const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^`\s]*)/;
  const HEADING = /^\s{0,3}(#{1,6})(?:\s+(.*?))?\s*$/;
  const HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
  const QUOTE = /^\s{0,3}>\s?/;
  const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  const ESCAPABLE = /[\\`*_~[\]()#>!|{}.+-]/;

  const indentOf = (line) => {
    let n = 0;
    for (const ch of line) {
      if (ch === ' ') n++;
      else if (ch === '\t') n += 4;
      else break;
    }
    return n;
  };
  const isBlank = (line) => !line.trim();

  // ---------------------------------------------------------------------------
  // Inline

  // Index of the closing `delim` at or after `from`, or -1. The closer must follow a
  // non-space character. For runs longer than the delimiter (`***`), the closer is
  // aligned to the end of the run so "***x***" becomes strong(em(x)).
  function findCloser(s, delim, from) {
    const ch = delim[0];
    let j = s.indexOf(delim, from);
    while (j >= 0) {
      let end = j + delim.length;
      while (s[end] === ch) end++;
      const runLen = end - j;
      // A single * or _ closer must not be part of a ** run (unless the run is odd).
      const fits = delim.length === 2 || runLen % 2 === 1;
      const at = end - delim.length;
      if (fits && at > from && !/\s/.test(s[at - 1])) return at;
      j = s.indexOf(delim, end);
    }
    return -1;
  }

  const isWordChar = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  const safeHref = (href) => (/^https?:\/\//i.test(href) ? href : null);

  function inline(s) {
    const out = [];
    let buf = '';
    const flush = () => {
      if (buf) out.push({ type: 'text', text: buf });
      buf = '';
    };
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '\\' && ESCAPABLE.test(s[i + 1] ?? '')) {
        buf += s[i + 1];
        i += 2;
        continue;
      }
      if (c === '\n') {
        flush();
        out.push({ type: 'br' });
        i++;
        continue;
      }
      if (c === '`') {
        let n = 0;
        while (s[i + n] === '`') n++;
        const tick = '`'.repeat(n);
        let j = s.indexOf(tick, i + n);
        while (j >= 0 && s[j + n] === '`') j = s.indexOf(tick, j + n + 1);
        if (j >= 0) {
          flush();
          let code = s.slice(i + n, j).replace(/\n/g, ' ');
          if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1);
          out.push({ type: 'code', text: code });
          i = j + n;
        } else {
          buf += tick;
          i += n;
        }
        continue;
      }
      if (c === '*' || c === '_' || c === '~') {
        const double = s[i + 1] === c;
        const delim = double ? c + c : c;
        const next = s[i + delim.length];
        // Openers must be followed by a non-space; `_` must not sit inside a word (snake_case).
        const canOpen = next !== undefined && !/\s/.test(next) && !(c === '_' && isWordChar(s[i - 1])) && (c !== '~' || double);
        const j = canOpen ? findCloser(s, delim, i + delim.length) : -1;
        if (j >= 0 && !(c === '_' && isWordChar(s[j + delim.length]))) {
          flush();
          const type = c === '~' ? 'del' : double ? 'strong' : 'em';
          out.push({ type, children: inline(s.slice(i + delim.length, j)) });
          i = j + delim.length;
        } else {
          buf += delim;
          i += delim.length;
        }
        continue;
      }
      if (c === '[') {
        const close = s.indexOf(']', i + 1);
        const paren = close >= 0 && s[close + 1] === '(' ? s.indexOf(')', close + 2) : -1;
        if (paren >= 0) {
          flush();
          const children = inline(s.slice(i + 1, close));
          const href = safeHref(s.slice(close + 2, paren).trim().split(/\s+/)[0] ?? '');
          if (href) out.push({ type: 'link', href, children });
          else out.push(...children);
          i = paren + 1;
          continue;
        }
      }
      buf += c;
      i++;
    }
    flush();
    return out;
  }

  // ---------------------------------------------------------------------------
  // Blocks

  function splitRow(line) {
    let t = line.trim();
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
    return t.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
  }

  function startsBlock(line, nextLine) {
    return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || LIST.test(line)
      || (line.includes('|') && nextLine !== undefined && TABLE_SEP.test(nextLine) && nextLine.includes('-'));
  }

  function parseList(lines, i) {
    const first = LIST.exec(lines[i]);
    const base = indentOf(first[1]);
    const ordered = /\d/.test(first[2]);
    const list = { type: 'list', ordered, start: ordered ? parseInt(first[2], 10) : 1, items: [] };
    let item = null;
    const finish = () => {
      if (item) list.items.push({ children: inline(item.text.join('\n')), lists: item.lists });
      item = null;
    };
    while (i < lines.length) {
      const line = lines[i];
      const m = LIST.exec(line);
      if (m && indentOf(m[1]) <= base) {
        if (indentOf(m[1]) < base || /\d/.test(m[2]) !== ordered) break;
        finish();
        item = { text: [m[3]], lists: [] };
        i++;
      } else if (m && item) {
        const [sub, next] = parseList(lines, i);
        item.lists.push(sub);
        i = next;
      } else if (isBlank(line)) {
        // A blank line continues the list only if the list (or an item body) resumes.
        let k = i + 1;
        while (k < lines.length && isBlank(lines[k])) k++;
        const nm = LIST.exec(lines[k] ?? '');
        if (k < lines.length && (nm ? indentOf(nm[1]) >= base : indentOf(lines[k]) > base)) {
          if (!nm && item) item.text.push('');
          i = k;
        } else break;
      } else if (item && indentOf(line) > base && !startsBlock(line.trim(), undefined)) {
        item.text.push(line.trim());
        i++;
      } else break;
    }
    finish();
    // Collapse blank separators inside item text into single line breaks.
    for (const it of list.items) it.children = it.children.filter((n, k, a) => !(n.type === 'br' && a[k - 1]?.type === 'br'));
    return [list, i];
  }

  function parseBlocks(lines) {
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        i++;
        continue;
      }
      const fence = FENCE.exec(line);
      if (fence) {
        const marker = fence[1];
        const body = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith(marker)) body.push(lines[i++]);
        i++; // closing fence (or past the end while streaming)
        blocks.push({ type: 'code', lang: fence[2] || '', text: body.join('\n') });
        continue;
      }
      const heading = HEADING.exec(line);
      if (heading) {
        const text = (heading[2] ?? '').replace(/\s+#+$/, '');
        blocks.push({ type: 'heading', level: heading[1].length, children: inline(text) });
        i++;
        continue;
      }
      if (HR.test(line)) {
        blocks.push({ type: 'hr' });
        i++;
        continue;
      }
      if (QUOTE.test(line)) {
        const body = [];
        while (i < lines.length && QUOTE.test(lines[i])) body.push(lines[i++].replace(QUOTE, ''));
        blocks.push({ type: 'blockquote', children: parseBlocks(body) });
        continue;
      }
      if (LIST.test(line)) {
        const [list, next] = parseList(lines, i);
        blocks.push(list);
        i = next;
        continue;
      }
      if (line.includes('|') && TABLE_SEP.test(lines[i + 1] ?? '') && lines[i + 1].includes('-')) {
        const header = splitRow(line);
        const align = splitRow(lines[i + 1]).map((c) =>
          c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : null);
        const rows = [];
        i += 2;
        while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) rows.push(splitRow(lines[i++]));
        const cells = (row) => header.map((_, k) => inline(row[k] ?? ''));
        blocks.push({ type: 'table', align: header.map((_, k) => align[k] ?? null), header: cells(header), rows: rows.map(cells) });
        continue;
      }
      const para = [line.trim()];
      i++;
      while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i], lines[i + 1])) para.push(lines[i++].trim());
      blocks.push({ type: 'paragraph', children: inline(para.join('\n')) });
    }
    return blocks;
  }

  function parse(md) {
    return parseBlocks(String(md ?? '').replace(/\r\n?/g, '\n').split('\n'));
  }

  // ---------------------------------------------------------------------------
  // DOM

  function renderInline(nodes, parent, doc) {
    for (const n of nodes) {
      switch (n.type) {
        case 'text':
          parent.append(doc.createTextNode(n.text));
          break;
        case 'br':
          parent.append(doc.createElement('br'));
          break;
        case 'code': {
          const el = doc.createElement('code');
          el.textContent = n.text;
          parent.append(el);
          break;
        }
        case 'link': {
          const el = doc.createElement('a');
          el.href = n.href;
          el.target = '_blank';
          el.rel = 'noopener noreferrer';
          renderInline(n.children, el, doc);
          parent.append(el);
          break;
        }
        default: {
          const el = doc.createElement(n.type); // strong | em | del
          renderInline(n.children, el, doc);
          parent.append(el);
        }
      }
    }
  }

  function renderBlocks(blocks, parent, doc) {
    for (const b of blocks) {
      let el;
      switch (b.type) {
        case 'heading':
          el = doc.createElement(`h${b.level}`);
          renderInline(b.children, el, doc);
          break;
        case 'paragraph':
          el = doc.createElement('p');
          renderInline(b.children, el, doc);
          break;
        case 'hr':
          el = doc.createElement('hr');
          break;
        case 'code': {
          el = doc.createElement('pre');
          const code = doc.createElement('code');
          code.textContent = b.text;
          el.append(code);
          break;
        }
        case 'blockquote':
          el = doc.createElement('blockquote');
          renderBlocks(b.children, el, doc);
          break;
        case 'list':
          el = doc.createElement(b.ordered ? 'ol' : 'ul');
          if (b.ordered && b.start !== 1) el.setAttribute('start', String(b.start));
          for (const item of b.items) {
            const li = doc.createElement('li');
            renderInline(item.children, li, doc);
            renderBlocks(item.lists, li, doc);
            el.append(li);
          }
          break;
        case 'table': {
          el = doc.createElement('table');
          const row = (cells, tag) => {
            const tr = doc.createElement('tr');
            cells.forEach((cell, k) => {
              const td = doc.createElement(tag);
              if (b.align[k]) td.style.textAlign = b.align[k];
              renderInline(cell, td, doc);
              tr.append(td);
            });
            return tr;
          };
          const thead = doc.createElement('thead');
          thead.append(row(b.header, 'th'));
          const tbody = doc.createElement('tbody');
          for (const r of b.rows) tbody.append(row(r, 'td'));
          el.append(thead, tbody);
          break;
        }
        default:
          continue;
      }
      parent.append(el);
    }
  }

  // Returns a DocumentFragment for `md`.
  function render(md, doc = document) {
    const frag = doc.createDocumentFragment();
    renderBlocks(parse(md), frag, doc);
    return frag;
  }

  globalThis.ZhMarkdown = { parse, inline, render };
})();
